const { query } = require('../config/db');
const { getSetting } = require('../utils/fineCalculator');
const { createNotification } = require('./notificationService');

/**
 * Automated Overdue Detection & Notification Engine
 * - Identifies all active loans that have passed their due date
 * - Transitions status from ISSUED to OVERDUE
 * - Consistently calculates overdue fines based on configured fine_rate_per_day
 * - Dispatches daily overdue notifications to students without spamming
 */
const processOverdueLoans = async () => {
  try {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const todayStr = today.toISOString().split('T')[0];

    // 1. Fetch fine rate setting
    const rateStr = await getSetting('fine_rate_per_day', '5.00');
    const fineRate = parseFloat(rateStr) || 5.0;

    // 2. Find all active transactions that are overdue (either status=OVERDUE or status=ISSUED with due_date < today)
    const [overdueLoans] = await query(
      `SELECT t.id, t.user_id, t.book_id, t.due_date, t.status, t.fine_amount,
              b.title as book_title, u.name as student_name, u.email as student_email
       FROM transactions t
       JOIN books b ON t.book_id = b.id
       JOIN users u ON t.user_id = u.id
       WHERE t.return_date IS NULL 
         AND (t.status = 'OVERDUE' OR (t.status = 'ISSUED' AND t.due_date < ?))`,
      [todayStr]
    );

    let updatedCount = 0;
    let notificationsSent = 0;

    for (const loan of overdueLoans) {
      const due = new Date(loan.due_date);
      due.setHours(0, 0, 0, 0);

      const diffTime = today.getTime() - due.getTime();
      const lateDays = Math.max(0, Math.ceil(diffTime / (1000 * 60 * 60 * 24)));
      const fineAmount = parseFloat((lateDays * fineRate).toFixed(2));

      // Update status and fine amount in transaction record
      await query(
        `UPDATE transactions 
         SET status = 'OVERDUE', fine_amount = ?, updated_at = NOW() 
         WHERE id = ?`,
        [fineAmount, loan.id]
      );
      updatedCount++;

      // Check if an overdue notification was already sent today for this transaction
      const [existingNotif] = await query(
        `SELECT id FROM notifications 
         WHERE user_id = ? 
           AND title = 'Book Overdue Alert' 
           AND message LIKE ? 
           AND DATE(created_at) = ?`,
        [loan.user_id, `%#${loan.id}%`, todayStr]
      );

      if (existingNotif.length === 0) {
        await createNotification(
          loan.user_id,
          'Book Overdue Alert',
          `Your borrowed book "${loan.book_title}" (Tx #${loan.id}) is overdue by ${lateDays} day(s). Current fine assessed: ₹${fineAmount.toFixed(2)}. Please return or renew your book at the library circulation desk.`,
          'WARNING'
        );
        notificationsSent++;
      }
    }

    // Also check for loans approaching due date within 2 days
    await processUpcomingDueLoans();

    return {
      success: true,
      overdueCount: overdueLoans.length,
      updatedCount,
      notificationsSent
    };
  } catch (error) {
    console.error('[CirculationService] Error processing overdue loans:', error.message);
    return {
      success: false,
      error: error.message
    };
  }
};

/**
 * Detect loans due within the next 2 days and send 'Due Date Approaching' reminder
 */
const processUpcomingDueLoans = async () => {
  try {
    const [upcomingLoans] = await query(
      `SELECT t.id, t.user_id, t.due_date, b.title as book_title
       FROM transactions t
       JOIN books b ON t.book_id = b.id
       WHERE t.return_date IS NULL
         AND t.status = 'ISSUED'
         AND t.due_date >= CURDATE()
         AND t.due_date <= DATE_ADD(CURDATE(), INTERVAL 2 DAY)`
    );

    let remindersSent = 0;
    for (const loan of upcomingLoans) {
      const dueFormatted = new Date(loan.due_date).toISOString().split('T')[0];
      const message = `Reminder: Your borrowed book "${loan.book_title}" (Tx #${loan.id}) is due on ${dueFormatted}. Please plan to return or renew it to avoid late fines.`;

      const notifId = await createNotification(
        loan.user_id,
        'Due Date Approaching',
        message,
        'WARNING'
      );
      if (notifId) remindersSent++;
    }

    return { success: true, remindersSent };
  } catch (error) {
    console.error('[CirculationService] Error processing upcoming due loans:', error.message);
    return { success: false, error: error.message };
  }
};

module.exports = {
  processOverdueLoans,
  processUpcomingDueLoans
};

