const { query } = require('../config/db');

const createNotification = async (userId, title, message, type = 'INFO') => {
  try {
    // Avoid duplicate notifications sent within 12 hours with identical user, title, and message
    const [recent] = await query(
      `SELECT id FROM notifications 
       WHERE user_id = ? AND title = ? AND message = ? AND created_at >= NOW() - INTERVAL 12 HOUR
       LIMIT 1`,
      [userId, title, message]
    );

    if (recent.length > 0) {
      return recent[0].id; // Duplicate avoided, return existing id
    }

    const [result] = await query(
      `INSERT INTO notifications (user_id, title, message, type, is_read, created_at)
       VALUES (?, ?, ?, ?, FALSE, NOW())`,
      [userId, title, message, type]
    );
    return result.insertId;
  } catch (error) {
    console.error('[NotificationService] Failed to create notification:', error.message);
    return null;
  }
};

const notifyAllAdmins = async (title, message, type = 'INFO') => {
  try {
    const [admins] = await query('SELECT id FROM users WHERE role = "ADMIN"');
    for (const admin of admins) {
      await createNotification(admin.id, title, message, type);
    }
  } catch (error) {
    console.error('[NotificationService] Failed to notify admins:', error.message);
  }
};

module.exports = {
  createNotification,
  notifyAllAdmins
};
