const bcrypt = require('bcryptjs');
const { query } = require('../config/db');
const { logAudit } = require('../services/auditService');
const { parsePositiveInt, parsePagination, isValidEmail } = require('../utils/validators');

// GET /api/students
const getAllStudents = async (req, res, next) => {
  try {
    const { search = '', status = 'all', page = 1, limit = 25 } = req.query;
    const { pageNum, limitNum, offset } = parsePagination(page, limit, 25, 100);

    let whereClauses = ["u.role = 'STUDENT'"];
    let params = [];

    if (typeof search === 'string' && search.trim()) {
      whereClauses.push('(u.name LIKE ? OR u.email LIKE ? OR u.phone LIKE ?)');
      const term = `%${search.trim().slice(0, 100)}%`;
      params.push(term, term, term);
    }

    if (status && status !== 'all') {
      if (!['ACTIVE', 'INACTIVE', 'SUSPENDED'].includes(status)) {
        return res.status(400).json({ success: false, message: 'Invalid student status filter' });
      }
      whereClauses.push('u.status = ?');
      params.push(status);
    }

    const whereSql = `WHERE ${whereClauses.join(' AND ')}`;

    const [countRows] = await query(
      `SELECT COUNT(*) as total FROM users u ${whereSql}`,
      params
    );
    const total = countRows[0]?.total || 0;

    const [students] = await query(
      `SELECT 
        u.id, u.name, u.email, u.phone, u.status, u.profile_image, u.created_at,
        COUNT(DISTINCT CASE WHEN t.status = 'ISSUED' THEN t.id END) as active_loans_count,
        COUNT(DISTINCT CASE WHEN t.status = 'OVERDUE' OR (t.status = 'ISSUED' AND t.due_date < CURRENT_DATE) THEN t.id END) as overdue_loans_count,
        COUNT(DISTINCT CASE WHEN t.status = 'RETURNED' THEN t.id END) as returned_count,
        COALESCE(SUM(CASE WHEN f.status = 'PENDING' THEN f.amount ELSE 0 END), 0) as pending_fines_total,
        COUNT(DISTINCT CASE WHEN r.status = 'WAITING' THEN r.id END) as reservations_count
       FROM users u
       LEFT JOIN transactions t ON u.id = t.user_id
       LEFT JOIN fines f ON u.id = f.user_id
       LEFT JOIN reservations r ON u.id = r.user_id
       ${whereSql}
       GROUP BY u.id
       ORDER BY u.created_at DESC
       LIMIT ? OFFSET ?`,
      [...params, limitNum, offset]
    );

    res.status(200).json({
      success: true,
      students,
      pagination: {
        total,
        page: pageNum,
        limit: limitNum,
        pages: Math.ceil(total / limitNum) || 1
      }
    });
  } catch (error) {
    next(error);
  }
};

// GET /api/students/:id
const getStudentById = async (req, res, next) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      return res.status(400).json({ success: false, message: 'Invalid student ID' });
    }

    const [students] = await query(
      `SELECT id, name, email, phone, role, status, profile_image, created_at, updated_at 
       FROM users WHERE id = ? AND role = 'STUDENT'`,
      [id]
    );

    if (students.length === 0) {
      return res.status(404).json({ success: false, message: 'Student not found' });
    }

    const student = students[0];

    // Currently borrowed books
    const [activeLoans] = await query(
      `SELECT 
        t.id as transaction_id, t.issue_date, t.due_date, t.status, t.fine_amount, t.renewal_count,
        b.id as book_id, b.title, b.isbn, b.cover_image, b.shelf_location,
        DATEDIFF(t.due_date, CURRENT_DATE) as days_remaining,
        DATEDIFF(CURRENT_DATE, t.due_date) as days_overdue
       FROM transactions t
       JOIN books b ON t.book_id = b.id
       WHERE t.user_id = ? AND t.status IN ('ISSUED', 'OVERDUE')
       ORDER BY t.due_date ASC`,
      [id]
    );

    // Borrowing history (returned)
    const [history] = await query(
      `SELECT 
        t.id as transaction_id, t.issue_date, t.due_date, t.return_date, t.status, t.fine_amount, t.renewal_count,
        b.id as book_id, b.title, b.isbn, b.cover_image
       FROM transactions t
       JOIN books b ON t.book_id = b.id
       WHERE t.user_id = ? AND t.status = 'RETURNED'
       ORDER BY t.return_date DESC`,
      [id]
    );

    // Fines (both pending & paid)
    const [fines] = await query(
      `SELECT f.id, f.amount, f.reason, f.status, f.payment_method, f.paid_at, f.created_at, b.title as book_title
       FROM fines f
       JOIN transactions t ON f.transaction_id = t.id
       JOIN books b ON t.book_id = b.id
       WHERE f.user_id = ?
       ORDER BY f.created_at DESC`,
      [id]
    );

    // Pending Reservations
    const [reservations] = await query(
      `SELECT r.id, r.book_id, r.reservation_date, r.status, b.title as book_title, b.isbn, b.cover_image
       FROM reservations r
       JOIN books b ON r.book_id = b.id
       WHERE r.user_id = ?
       ORDER BY r.reservation_date DESC`,
      [id]
    );

    // Student Activity Log
    const [activity] = await query(
      `SELECT t.id, t.issue_date as event_date, 'BORROW' as type, b.title as book_title, t.status
       FROM transactions t
       JOIN books b ON t.book_id = b.id
       WHERE t.user_id = ?
       UNION ALL
       SELECT t.id, t.return_date as event_date, 'RETURN' as type, b.title as book_title, t.status
       FROM transactions t
       JOIN books b ON t.book_id = b.id
       WHERE t.user_id = ? AND t.return_date IS NOT NULL
       ORDER BY event_date DESC
       LIMIT 20`,
      [id, id]
    );

    res.status(200).json({
      success: true,
      student,
      currentLoans: activeLoans,
      activeLoans,
      history,
      fines,
      reservations,
      activity
    });
  } catch (error) {
    next(error);
  }
};

// POST /api/students
const createStudent = async (req, res, next) => {
  try {
    const { name, email, phone, password } = req.body || {};

    if (!name || typeof name !== 'string' || !email || typeof email !== 'string') {
      return res.status(400).json({
        success: false,
        message: 'Name and email are required'
      });
    }

    if (name.trim().length < 2 || name.trim().length > 100) {
      return res.status(400).json({
        success: false,
        message: 'Name must be between 2 and 100 characters'
      });
    }

    if (!isValidEmail(email)) {
      return res.status(400).json({
        success: false,
        message: 'Please provide a valid email address'
      });
    }

    if (phone !== undefined && phone !== null && String(phone).trim().length > 20) {
      return res.status(400).json({
        success: false,
        message: 'Phone number cannot exceed 20 characters'
      });
    }

    if (password !== undefined && password !== '' && (typeof password !== 'string' || password.trim().length < 6 || password.trim().length > 72)) {
      return res.status(400).json({
        success: false,
        message: 'Password must be between 6 and 72 characters'
      });
    }

    const [existing] = await query('SELECT id FROM users WHERE email = ?', [email.toLowerCase().trim()]);
    if (existing.length > 0) {
      return res.status(409).json({
        success: false,
        message: 'An account with this email already exists'
      });
    }

    const defaultPassword = password && password.trim().length >= 6 ? password.trim() : 'Student@123';
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(defaultPassword, salt);

    const [result] = await query(
      `INSERT INTO users (name, email, password, phone, role, status, created_at)
       VALUES (?, ?, ?, ?, 'STUDENT', 'ACTIVE', NOW())`,
      [name.trim(), email.toLowerCase().trim(), hashedPassword, phone ? phone.trim() : null]
    );

    const studentId = result.insertId;

    if (req.user && req.user.id) {
      await logAudit({
        adminId: req.user.id,
        action: 'STUDENT_CREATE',
        entityType: 'STUDENT',
        entityId: studentId,
        description: `Created new student account for ${name.trim()} (${email.toLowerCase().trim()})`,
        ipAddress: req.ip
      });
    }

    const [newStudent] = await query(
      'SELECT id, name, email, phone, role, status, created_at FROM users WHERE id = ?',
      [studentId]
    );

    res.status(201).json({
      success: true,
      message: 'Student account created successfully',
      student: newStudent[0],
      defaultPasswordNotice: password ? undefined : 'Default password is set to: Student@123'
    });
  } catch (error) {
    next(error);
  }
};

// PUT /api/students/:id
const updateStudent = async (req, res, next) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      return res.status(400).json({ success: false, message: 'Invalid student ID' });
    }
    const { name, email, phone, status } = req.body || {};

    if (name !== undefined && (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 100)) {
      return res.status(400).json({ success: false, message: 'Name must be between 2 and 100 characters' });
    }

    if (email !== undefined && !isValidEmail(email)) {
      return res.status(400).json({ success: false, message: 'Please provide a valid email address' });
    }

    if (phone !== undefined && phone !== null && String(phone).trim().length > 20) {
      return res.status(400).json({ success: false, message: 'Phone number cannot exceed 20 characters' });
    }

    if (status !== undefined && !['ACTIVE', 'INACTIVE', 'SUSPENDED'].includes(status)) {
      return res.status(400).json({ success: false, message: 'Status must be ACTIVE, INACTIVE, or SUSPENDED' });
    }

    const [existing] = await query('SELECT * FROM users WHERE id = ? AND role = "STUDENT"', [id]);
    if (existing.length === 0) {
      return res.status(404).json({ success: false, message: 'Student not found' });
    }

    if (email && email.toLowerCase().trim() !== existing[0].email) {
      const [duplicate] = await query('SELECT id FROM users WHERE email = ? AND id != ?', [email.toLowerCase().trim(), id]);
      if (duplicate.length > 0) {
        return res.status(409).json({ success: false, message: 'Email is already in use by another user' });
      }
    }

    await query(
      `UPDATE users SET
        name = COALESCE(?, name),
        email = COALESCE(?, email),
        phone = COALESCE(?, phone),
        status = COALESCE(?, status),
        updated_at = NOW()
       WHERE id = ?`,
      [
        name ? name.trim() : null,
        email ? email.toLowerCase().trim() : null,
        phone !== undefined ? (phone ? phone.trim() : null) : null,
        status || null,
        id
      ]
    );

    if (req.user && req.user.id) {
      await logAudit({
        adminId: req.user.id,
        action: 'STUDENT_UPDATE',
        entityType: 'STUDENT',
        entityId: id,
        description: `Updated student details for ID #${id} (${existing[0].name})`,
        ipAddress: req.ip
      });
    }

    const [updated] = await query(
      'SELECT id, name, email, phone, role, status, created_at FROM users WHERE id = ?',
      [id]
    );

    res.status(200).json({
      success: true,
      message: 'Student updated successfully',
      student: updated[0]
    });
  } catch (error) {
    next(error);
  }
};

// PUT /api/students/:id/toggle-status
const toggleStudentStatus = async (req, res, next) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      return res.status(400).json({ success: false, message: 'Invalid student ID' });
    }
    const { status: targetStatus } = req.body || {};
    const [existing] = await query('SELECT id, name, status FROM users WHERE id = ? AND role = "STUDENT"', [id]);
    if (existing.length === 0) {
      return res.status(404).json({ success: false, message: 'Student not found' });
    }

    let newStatus = targetStatus;
    if (!newStatus || !['ACTIVE', 'INACTIVE', 'SUSPENDED'].includes(newStatus)) {
      newStatus = existing[0].status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    }

    await query('UPDATE users SET status = ?, updated_at = NOW() WHERE id = ?', [newStatus, id]);

    if (req.user && req.user.id) {
      await logAudit({
        adminId: req.user.id,
        action: 'STUDENT_STATUS_UPDATE',
        entityType: 'STUDENT',
        entityId: id,
        description: `Changed student account status to ${newStatus} for ${existing[0].name}`,
        ipAddress: req.ip
      });
    }

    res.status(200).json({
      success: true,
      message: `Student account marked as ${newStatus}`,
      status: newStatus
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getAllStudents,
  getStudentById,
  createStudent,
  updateStudent,
  toggleStudentStatus,
  updateStudentStatus: toggleStudentStatus
};
