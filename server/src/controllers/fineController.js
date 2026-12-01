const { query, getPool } = require('../config/db');
const { createNotification } = require('../services/notificationService');
const { logAudit } = require('../services/auditService');
const { parsePositiveInt, parsePagination, parseValidDate } = require('../utils/validators');

// GET /api/fines
const getAllFines = async (req, res, next) => {
  try {
    const {
      status = 'all',
      search = '',
      studentId = '',
      userId = '',
      transactionId = '',
      startDate = '',
      endDate = '',
      page = 1,
      limit = 20
    } = req.query;

    const { pageNum, limitNum, offset } = parsePagination(page, limit, 20, 100);

    let whereClauses = [];
    let params = [];

    // Students only see their own fines
    if (req.user.role === 'STUDENT') {
      whereClauses.push('f.user_id = ?');
      params.push(req.user.id);
    } else if (studentId || userId) {
      const parsedStudentId = parsePositiveInt(studentId || userId);
      if (!parsedStudentId) {
        return res.status(400).json({ success: false, message: 'Invalid student ID filter' });
      }
      whereClauses.push('f.user_id = ?');
      params.push(parsedStudentId);
    }

    if (transactionId) {
      const parsedTxId = parsePositiveInt(transactionId);
      if (!parsedTxId) {
        return res.status(400).json({ success: false, message: 'Invalid transaction ID filter' });
      }
      whereClauses.push('f.transaction_id = ?');
      params.push(parsedTxId);
    }

    if (status && status !== 'all') {
      if (!['PENDING', 'PAID'].includes(status)) {
        return res.status(400).json({ success: false, message: 'Invalid fine status filter' });
      }
      whereClauses.push('f.status = ?');
      params.push(status);
    }

    if (startDate) {
      const validStart = parseValidDate(startDate);
      if (!validStart) {
        return res.status(400).json({ success: false, message: 'Invalid startDate format (expected YYYY-MM-DD)' });
      }
      whereClauses.push('f.created_at >= ?');
      params.push(`${validStart} 00:00:00`);
    }

    if (endDate) {
      const validEnd = parseValidDate(endDate);
      if (!validEnd) {
        return res.status(400).json({ success: false, message: 'Invalid endDate format (expected YYYY-MM-DD)' });
      }
      whereClauses.push('f.created_at <= ?');
      params.push(`${validEnd} 23:59:59`);
    }

    if (typeof search === 'string' && search.trim()) {
      whereClauses.push('(u.name LIKE ? OR u.email LIKE ? OR b.title LIKE ? OR b.isbn LIKE ?)');
      const term = `%${search.trim().slice(0, 100)}%`;
      params.push(term, term, term, term);
    }

    const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';

    const [countRows] = await query(
      `SELECT COUNT(*) as total 
       FROM fines f
       JOIN users u ON f.user_id = u.id
       JOIN transactions t ON f.transaction_id = t.id
       JOIN books b ON t.book_id = b.id
       ${whereSql}`,
      params
    );
    const total = countRows[0]?.total || 0;

    const [fines] = await query(
      `SELECT 
        f.id, f.transaction_id, f.user_id, f.amount, f.reason, f.status, 
        f.payment_method, f.notes, f.collected_by, f.paid_at, f.created_at,
        u.name as student_name, u.email as student_email, u.phone as student_phone,
        b.title as book_title, b.isbn,
        t.issue_date, t.due_date, t.return_date,
        admin.name as collected_by_name,
        admin.name as collector_name
       FROM fines f
       JOIN users u ON f.user_id = u.id
       JOIN transactions t ON f.transaction_id = t.id
       JOIN books b ON t.book_id = b.id
       LEFT JOIN users admin ON f.collected_by = admin.id
       ${whereSql}
       ORDER BY f.status ASC, f.created_at DESC
       LIMIT ? OFFSET ?`,
      [...params, limitNum, offset]
    );

    res.status(200).json({
      success: true,
      fines,
      pagination: {
        total,
        page: pageNum,
        limit: limitNum,
        totalPages: Math.ceil(total / limitNum) || 1
      }
    });
  } catch (error) {
    next(error);
  }
};

// PUT /api/fines/:id/pay
const payFine = async (req, res, next) => {
  const pool = getPool();
  const conn = await pool.getConnection();
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      return res.status(400).json({ success: false, message: 'Invalid fine ID' });
    }

    const { paymentMethod = 'CASH', notes = '' } = req.body || {};
    const adminId = req.user.id;

    if (notes && (typeof notes !== 'string' || notes.trim().length > 255)) {
      return res.status(400).json({ success: false, message: 'Notes must be a string up to 255 characters' });
    }

    const methodUpper = typeof paymentMethod === 'string' ? paymentMethod.trim().toUpperCase() : '';
    const validPaymentMethod = ['CASH', 'ONLINE', 'UPI', 'CARD', 'WAIVED'].includes(methodUpper)
      ? methodUpper
      : 'CASH';

    await conn.beginTransaction();

    const [fines] = await conn.query(
      `SELECT f.*, u.name as student_name, b.title as book_title
       FROM fines f
       JOIN users u ON f.user_id = u.id
       JOIN transactions t ON f.transaction_id = t.id
       JOIN books b ON t.book_id = b.id
       WHERE f.id = ? FOR UPDATE`,
      [id]
    );

    if (fines.length === 0) {
      await conn.rollback();
      return res.status(404).json({ success: false, message: 'Fine record not found' });
    }

    const fine = fines[0];

    if (fine.status === 'PAID') {
      await conn.rollback();
      return res.status(400).json({
        success: false,
        message: 'This fine has already been marked as paid'
      });
    }

    const [updateRes] = await conn.query(
      `UPDATE fines 
       SET status = 'PAID', payment_method = ?, collected_by = ?, notes = ?, paid_at = NOW() 
       WHERE id = ? AND status = 'PENDING'`,
      [validPaymentMethod, adminId, notes ? notes.trim() : null, id]
    );

    if (updateRes.affectedRows === 0) {
      await conn.rollback();
      return res.status(409).json({
        success: false,
        message: 'Fine payment was already processed'
      });
    }

    await conn.commit();

    // Audit trail logging
    await logAudit({
      adminId,
      action: 'FINE_PAYMENT',
      entityType: 'FINE',
      entityId: id,
      description: `Collected fine payment of ₹${parseFloat(fine.amount).toFixed(2)} from ${fine.student_name} for "${fine.book_title}" via ${validPaymentMethod}`,
      ipAddress: req.ip
    });

    // Send receipt notification
    await createNotification(
      fine.user_id,
      'Fine Payment Acknowledged',
      `Payment of ₹${parseFloat(fine.amount).toFixed(2)} for "${fine.book_title}" has been recorded by the library desk (${validPaymentMethod}).`,
      'SUCCESS'
    );

    res.status(200).json({
      success: true,
      message: `Fine of ₹${parseFloat(fine.amount).toFixed(2)} marked as PAID for ${fine.student_name} (${validPaymentMethod})`
    });
  } catch (error) {
    await conn.rollback().catch(() => {});
    next(error);
  } finally {
    conn.release();
  }
};

// GET /api/fines/stats
const getFineStats = async (req, res, next) => {
  try {
    const [pendingRows] = await query('SELECT COALESCE(SUM(amount), 0) as total FROM fines WHERE status = "PENDING"');
    const [paidRows] = await query('SELECT COALESCE(SUM(amount), 0) as total FROM fines WHERE status = "PAID"');
    const [pendingCountRows] = await query('SELECT COUNT(*) as count FROM fines WHERE status = "PENDING"');
    const [paidCountRows] = await query('SELECT COUNT(*) as count FROM fines WHERE status = "PAID"');
    const [overdueRows] = await query('SELECT COUNT(*) as count FROM transactions WHERE status = "OVERDUE" OR (status = "ISSUED" AND due_date < CURRENT_DATE)');

    const pendingTotal = parseFloat(pendingRows[0].total) || 0;
    const paidTotal = parseFloat(paidRows[0].total) || 0;
    const overdueTotal = overdueRows[0].count || 0;
    const pendingCount = pendingCountRows[0].count || 0;
    const paidCount = paidCountRows[0].count || 0;

    res.status(200).json({
      success: true,
      stats: {
        totalPendingFines: pendingTotal,
        pendingAmount: pendingTotal,
        totalCollectedFines: paidTotal,
        collectedAmount: paidTotal,
        totalOverdueTransactions: overdueTotal,
        overdueCount: overdueTotal,
        pendingCount,
        paidCount
      }
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getAllFines,
  payFine,
  getFineStats
};
