const mysql = require('mysql2/promise');
const path = require('path');
const fs = require('fs');
require('dotenv').config({ path: path.join(__dirname, '../../.env') });

const dbConfig = {
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT || '3306', 10),
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'library_management',
  waitForConnections: true,
  connectionLimit: 15,
  queueLimit: 0,
  decimalNumbers: true
};

let pool = null;

const getPool = () => {
  if (!pool) {
    pool = mysql.createPool(dbConfig);
  }
  return pool;
};

// Test and initialize connection
const initDatabase = async () => {
  try {
    const testPool = getPool();
    const connection = await testPool.getConnection();
    console.log(`[Database] Successfully connected to MySQL database: ${dbConfig.database}`);
    
    // Run safe Phase 2 migrations if needed
    try {
      const [colCheck] = await connection.query(
        `SELECT COUNT(*) as cnt FROM information_schema.COLUMNS 
         WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'transactions' AND COLUMN_NAME = 'renewal_count'`,
        [dbConfig.database]
      );
      if (colCheck[0].cnt === 0) {
        await connection.query(
          'ALTER TABLE transactions ADD COLUMN renewal_count INT NOT NULL DEFAULT 0 AFTER fine_amount'
        );
        console.log('[Database] Phase 2 migration: Added renewal_count column to transactions table.');
      }

      await connection.query(`
        CREATE TABLE IF NOT EXISTS loan_renewals (
          id INT AUTO_INCREMENT PRIMARY KEY,
          transaction_id INT NOT NULL,
          renewed_by INT NOT NULL,
          old_due_date DATE NOT NULL,
          new_due_date DATE NOT NULL,
          renewal_number INT NOT NULL DEFAULT 1,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY (transaction_id) REFERENCES transactions(id) ON DELETE CASCADE,
          FOREIGN KEY (renewed_by) REFERENCES users(id) ON DELETE CASCADE,
          INDEX idx_renew_trans (transaction_id),
          INDEX idx_renew_user (renewed_by)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
      `);

      await connection.query(`
        INSERT INTO settings (setting_key, setting_value, description)
        VALUES 
          ('max_renewal_limit', '2', 'Maximum number of times a book loan can be renewed'),
          ('renewal_period_days', '14', 'Loan extension period in days for each renewal'),
          ('max_books_per_student', '5', 'Maximum number of books a student can borrow concurrently'),
          ('borrowing_period_days', '14', 'Standard borrowing loan duration in days'),
          ('fine_rate_per_day', '5.00', 'Daily overdue penalty assessed per book in INR'),
          ('reservation_hold_days', '3', 'Hold period for reserved returned books in days'),
          ('library_contact_email', 'library@librax.edu', 'Institutional contact email for circulation and inquiries'),
          ('library_contact_phone', '+91 98765 43210', 'Circulation desk helpline phone number'),
          ('notification_email_enabled', 'true', 'Enable or disable outgoing notification alerts')
        ON DUPLICATE KEY UPDATE description = VALUES(description);
      `);

      // Phase 4 Tables: audit_logs & announcements
      await connection.query(`
        CREATE TABLE IF NOT EXISTS audit_logs (
          id INT AUTO_INCREMENT PRIMARY KEY,
          admin_id INT NOT NULL,
          action VARCHAR(100) NOT NULL,
          entity_type VARCHAR(50) NOT NULL,
          entity_id INT DEFAULT NULL,
          description TEXT NOT NULL,
          ip_address VARCHAR(45) DEFAULT NULL,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY (admin_id) REFERENCES users(id) ON DELETE CASCADE,
          INDEX idx_audit_admin (admin_id),
          INDEX idx_audit_action (action),
          INDEX idx_audit_entity (entity_type, entity_id),
          INDEX idx_audit_date (created_at)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
      `);

      await connection.query(`
        CREATE TABLE IF NOT EXISTS announcements (
          id INT AUTO_INCREMENT PRIMARY KEY,
          title VARCHAR(255) NOT NULL,
          content TEXT NOT NULL,
          priority ENUM('LOW', 'MEDIUM', 'HIGH', 'URGENT') DEFAULT 'MEDIUM',
          target_audience ENUM('ALL', 'STUDENTS', 'STAFF') DEFAULT 'ALL',
          status ENUM('DRAFT', 'PUBLISHED', 'ARCHIVED') DEFAULT 'PUBLISHED',
          publish_date DATETIME DEFAULT NULL,
          expiry_date DATETIME DEFAULT NULL,
          created_by INT NOT NULL,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE CASCADE,
          INDEX idx_ann_status (status),
          INDEX idx_ann_audience (target_audience),
          INDEX idx_ann_created (created_at)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
      `);

      // Phase 6: Ensure performance indexes exist safely
      const indexSpecs = [
        { table: 'books', name: 'idx_books_author', cols: '(author)' },
        { table: 'books', name: 'idx_books_avail', cols: '(available_copies)' },
        { table: 'books', name: 'idx_books_created', cols: '(created_at)' },
        { table: 'fines', name: 'idx_fines_trans', cols: '(transaction_id)' },
        { table: 'transactions', name: 'idx_trans_user_status', cols: '(user_id, status)' }
      ];
      for (const idx of indexSpecs) {
        const [idxRows] = await connection.query(
          `SELECT COUNT(*) as cnt FROM information_schema.STATISTICS 
           WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND INDEX_NAME = ?`,
          [dbConfig.database, idx.table, idx.name]
        );
        if (idxRows[0].cnt === 0) {
          await connection.query(`ALTER TABLE ${idx.table} ADD INDEX ${idx.name} ${idx.cols}`);
        }
      }
    } catch (migErr) {
      console.warn('[Database] Phase 2 migration warning:', migErr.message);
    }

    // Auto-update overdue transactions and fines
    try {
      const { processOverdueLoans } = require('../services/circulationService');
      const overdueResult = await processOverdueLoans();
      console.log(`[Circulation] Overdue check complete: ${overdueResult.overdueCount || 0} overdue loans tracked.`);
    } catch (e) {
      console.warn('[Database] Overdue check warning:', e.message);
    }

    connection.release();
    return true;
  } catch (err) {
    console.error('[Database] Connection failed:', err.message);
    // If database does not exist, attempt to create it and load schema
    if (err.code === 'ER_BAD_DB_ERROR') {
      console.log(`[Database] Database ${dbConfig.database} not found. Attempting to create it...`);
      try {
        const rootConn = await mysql.createConnection({
          host: dbConfig.host,
          port: dbConfig.port,
          user: dbConfig.user,
          password: dbConfig.password,
          multipleStatements: true
        });
        const schemaPath = path.join(__dirname, '../../../database/schema.sql');
        if (fs.existsSync(schemaPath)) {
          const sql = fs.readFileSync(schemaPath, 'utf8');
          await rootConn.query(sql);
          console.log('[Database] Database and schema created successfully!');
          await rootConn.end();
          return true;
        }
      } catch (createErr) {
        console.error('[Database] Failed to auto-create database:', createErr.message);
      }
    }
    return false;
  }
};

module.exports = {
  getPool,
  query: (sql, params) => getPool().query(sql, params),
  initDatabase
};
