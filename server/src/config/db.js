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
          ('renewal_period_days', '14', 'Loan extension period in days for each renewal')
        ON DUPLICATE KEY UPDATE description = VALUES(description);
      `);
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
