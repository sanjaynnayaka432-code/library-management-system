-- ========================================================
-- LibXVerse Migration: Phase 2 Circulation Upgrades & Renewal Engine
-- Safe, non-destructive migration script
-- ========================================================

USE library_management;

-- 1. Add renewal_count to transactions if not present
SET @col_exists = (
    SELECT COUNT(*) 
    FROM information_schema.COLUMNS 
    WHERE TABLE_SCHEMA = DATABASE() 
      AND TABLE_NAME = 'transactions' 
      AND COLUMN_NAME = 'renewal_count'
);
SET @sql = IF(
    @col_exists = 0, 
    'ALTER TABLE transactions ADD COLUMN renewal_count INT NOT NULL DEFAULT 0 AFTER fine_amount', 
    'SELECT "Column renewal_count already exists" AS msg'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- 2. Create loan_renewals audit ledger table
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

-- 3. Add default settings for renewal engine
INSERT INTO settings (setting_key, setting_value, description)
VALUES ('max_renewal_limit', '2', 'Maximum number of times a book loan can be renewed')
ON DUPLICATE KEY UPDATE description = VALUES(description);

INSERT INTO settings (setting_key, setting_value, description)
VALUES ('renewal_period_days', '14', 'Loan extension period in days for each renewal')
ON DUPLICATE KEY UPDATE description = VALUES(description);

