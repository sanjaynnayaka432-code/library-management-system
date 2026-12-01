const { query, getPool } = require('../config/db');
const { getSetting, calculateFine } = require('../utils/fineCalculator');
const { createNotification } = require('../services/notificationService');
const { parsePositiveInt, parsePagination, parseValidDate } = require('../utils/validators');

// POST /api/transactions/issue
const issueBook = async (req, res, next) => {
  const pool = getPool();
  const conn = await pool.getConnection();
  try {
    const { userId: reqUserId, studentId, bookId: rawBookId, customDueDate } = req.body || {};
    const userId = parsePositiveInt(reqUserId || studentId);
    const bookId = parsePositiveInt(rawBookId);

    if (!userId || !bookId) {
      return res.status(400).json({
        success: false,
        message: 'Valid student ID and book ID are required'
      });
    }

    let customDueFormatted = null;
    if (customDueDate !== undefined && customDueDate !== null && customDueDate !== '') {
      customDueFormatted = parseValidDate(customDueDate);
      if (!customDueFormatted) {
        return res.status(400).json({
          success: false,
          message: 'Invalid custom due date format (expected YYYY-MM-DD)'
        });
      }
    }

    await conn.beginTransaction();

    // 1. Lock student row and verify ACTIVE status inside transaction to serialize concurrent issues
    const [students] = await conn.query(
      'SELECT id, name, email, status FROM users WHERE id = ? FOR UPDATE',
      [userId]
    );
    if (students.length === 0) {
      await conn.rollback();
      return res.status(404).json({ success: false, message: 'Student account not found' });
    }
    const student = students[0];
    if (student.status !== 'ACTIVE') {
      await conn.rollback();
      return res.status(400).json({
        success: false,
        message: `Student "${student.name}" account is inactive or disabled`
      });
    }

    // 2. Check student's borrowing limit inside transaction
    const maxBooksStr = await getSetting('max_books_per_student', '5');
    const maxBooks = parseInt(maxBooksStr, 10) || 5;

    const [activeLoans] = await conn.query(
      `SELECT COUNT(*) as count FROM transactions WHERE user_id = ? AND status IN ('ISSUED', 'OVERDUE')`,
      [userId]
    );

    if (activeLoans[0].count >= maxBooks) {
      await conn.rollback();
      return res.status(400).json({
        success: false,
        message: `Student has reached the maximum borrowing limit of ${maxBooks} books`
      });
    }

    // 3. Check student doesn't already have the SAME book currently borrowed
    const [alreadyBorrowed] = await conn.query(
      `SELECT id FROM transactions WHERE user_id = ? AND book_id = ? AND status IN ('ISSUED', 'OVERDUE')`,
      [userId, bookId]
    );

    if (alreadyBorrowed.length > 0) {
      await conn.rollback();
      return res.status(400).json({
        success: false,
        message: `Student already has an active copy of this book on loan`
      });
    }

    // 4. Lock book row and check available copies
    const [books] = await conn.query('SELECT id, title, available_copies FROM books WHERE id = ? FOR UPDATE', [bookId]);
    if (books.length === 0) {
      await conn.rollback();
      return res.status(404).json({ success: false, message: 'Book not found' });
    }
    const book = books[0];

    if (book.available_copies <= 0) {
      await conn.rollback();
      return res.status(400).json({
        success: false,
        message: `No copies of "${book.title}" are currently available for issue`
      });
    }

    // 5. Determine due date (custom or default from settings)
    let dueDateFormatted;
    if (customDueFormatted) {
      dueDateFormatted = customDueFormatted;
    } else {
      const periodStr = await getSetting('borrowing_period_days', '14');
      const periodDays = parseInt(periodStr, 10) || 14;
      const dueDateObj = new Date();
      dueDateObj.setDate(dueDateObj.getDate() + periodDays);
      dueDateFormatted = dueDateObj.toISOString().split('T')[0];
    }
    const todayFormatted = new Date().toISOString().split('T')[0];

    // 6. Create transaction
    const [transResult] = await conn.query(
      `INSERT INTO transactions (user_id, book_id, issue_date, due_date, status, fine_amount, created_at)
       VALUES (?, ?, ?, ?, 'ISSUED', 0.00, NOW())`,
      [userId, bookId, todayFormatted, dueDateFormatted]
    );

    // 7. Decrement available copies safely
    const [updateRes] = await conn.query(
      'UPDATE books SET available_copies = available_copies - 1, updated_at = NOW() WHERE id = ? AND available_copies > 0',
      [bookId]
    );
    if (updateRes.affectedRows === 0) {
      await conn.rollback();
      return res.status(400).json({
        success: false,
        message: `No copies of "${book.title}" are currently available for issue`
      });
    }

    // 8. If student had an active WAITING reservation for this book, mark it FULFILLED
    await conn.query(
      `UPDATE reservations SET status = 'FULFILLED' 
       WHERE user_id = ? AND book_id = ? AND status = 'WAITING'`,
      [userId, bookId]
    );

    await conn.commit();

    // 9. Send notification to student
    await createNotification(
      userId,
      'Book Issued Successfully',
      `You have borrowed "${book.title}". Please return it by ${dueDateFormatted} to avoid overdue fines.`,
      'INFO'
    );

    res.status(201).json({
      success: true,
      message: `Book "${book.title}" issued to ${student.name} successfully`,
      transactionId: transResult.insertId,
      dueDate: dueDateFormatted
    });
  } catch (error) {
    await conn.rollback().catch(() => {});
    next(error);
  } finally {
    conn.release();
  }
};

// POST /api/transactions/return
const returnBook = async (req, res, next) => {
  const pool = getPool();
  const conn = await pool.getConnection();
  try {
    const { transactionId: rawTransactionId, returnDate, customReturnDate } = req.body || {};
    const transactionId = parsePositiveInt(rawTransactionId);

    if (!transactionId) {
      return res.status(400).json({
        success: false,
        message: 'Valid Transaction ID is required'
      });
    }

    const rawRetDate = returnDate || customReturnDate;
    let retDateFormatted;
    let retDate;
    if (rawRetDate !== undefined && rawRetDate !== null && rawRetDate !== '') {
      const parsedDate = parseValidDate(rawRetDate);
      if (!parsedDate) {
        return res.status(400).json({
          success: false,
          message: 'Invalid return date format (expected YYYY-MM-DD)'
        });
      }
      retDateFormatted = parsedDate;
      retDate = new Date(`${parsedDate}T00:00:00Z`);
    } else {
      retDate = new Date();
      retDateFormatted = retDate.toISOString().split('T')[0];
    }

    await conn.beginTransaction();

    const [transactions] = await conn.query(
      `SELECT t.*, b.title as book_title, b.id as book_id, u.id as student_id, u.name as student_name
       FROM transactions t
       JOIN books b ON t.book_id = b.id
       JOIN users u ON t.user_id = u.id
       WHERE t.id = ? FOR UPDATE`,
      [transactionId]
    );

    if (transactions.length === 0) {
      await conn.rollback();
      return res.status(404).json({ success: false, message: 'Transaction not found' });
    }

    const trans = transactions[0];
    if (trans.status === 'RETURNED') {
      await conn.rollback();
      return res.status(400).json({
        success: false,
        message: 'This book has already been marked as returned'
      });
    }

    // Calculate fine if overdue
    const fineCalculation = await calculateFine(trans.due_date, retDate);
    const fineAmount = fineCalculation.amount;

    // 1. Update transaction
    await conn.query(
      `UPDATE transactions 
       SET return_date = ?, status = 'RETURNED', fine_amount = ?, updated_at = NOW()
       WHERE id = ?`,
      [retDateFormatted, fineAmount, transactionId]
    );

    // 2. Increment book available copies safely capped at total_copies
    await conn.query(
      'UPDATE books SET available_copies = LEAST(total_copies, available_copies + 1), updated_at = NOW() WHERE id = ?',
      [trans.book_id]
    );

    // 3. Create fine record if late
    let fineRecordId = null;
    if (fineAmount > 0) {
      const [fineRes] = await conn.query(
        `INSERT INTO fines (transaction_id, user_id, amount, reason, status, created_at)
         VALUES (?, ?, ?, ?, 'PENDING', NOW())`,
        [
          transactionId, 
          trans.user_id, 
          fineAmount, 
          `Returned ${fineCalculation.lateDays} day(s) late (Rate: ₹${fineCalculation.fineRate}/day)`
        ]
      );
      fineRecordId = fineRes.insertId;
    }

    await conn.commit();

    if (fineAmount > 0) {
      await createNotification(
        trans.user_id,
        'Book Returned - Overdue Fine Notice',
        `You returned "${trans.book_title}" ${fineCalculation.lateDays} day(s) late. A pending fine of ₹${fineAmount.toFixed(2)} has been recorded.`,
        'WARNING'
      );
    } else {
      await createNotification(
        trans.user_id,
        'Book Returned On Time',
        `Thank you for returning "${trans.book_title}" on time! No fines applied.`,
        'SUCCESS'
      );
    }

    // 4. Reservation Queue Check: Notify next waiting student
    const [nextReservations] = await query(
      `SELECT r.id, r.user_id, u.name, u.email 
       FROM reservations r
       JOIN users u ON r.user_id = u.id
       WHERE r.book_id = ? AND r.status = 'WAITING'
       ORDER BY r.reservation_date ASC
       LIMIT 1`,
      [trans.book_id]
    );

    let reservationNotified = null;
    if (nextReservations.length > 0) {
      const nextRes = nextReservations[0];
      await createNotification(
        nextRes.user_id,
        'Reserved Book Now Available!',
        `Good news! The book "${trans.book_title}" that you reserved is now returned and available for checkout at the library desk.`,
        'SUCCESS'
      );
      reservationNotified = {
        studentId: nextRes.user_id,
        studentName: nextRes.name
      };
    }

    res.status(200).json({
      success: true,
      message: `Book "${trans.book_title}" successfully returned`,
      fine: {
        isOverdue: fineCalculation.isOverdue,
        lateDays: fineCalculation.lateDays,
        amount: fineAmount,
        fineId: fineRecordId
      },
      reservationNotified
    });
  } catch (error) {
    await conn.rollback().catch(() => {});
    next(error);
  } finally {
    conn.release();
  }
};

// GET /api/transactions
const getAllTransactions = async (req, res, next) => {
  try {
    const { 
      status = 'all', 
      search = '', 
      userId = '', 
      bookId = '', 
      startDate = '',
      endDate = '',
      page = 1, 
      limit = 15 
    } = req.query;

    const { pageNum, limitNum, offset } = parsePagination(page, limit, 15, 100);

    let whereClauses = [];
    let params = [];

    // If requester is a student, strictly restrict to their own transactions
    if (req.user && req.user.role === 'STUDENT') {
      whereClauses.push('t.user_id = ?');
      params.push(req.user.id);
    } else if (userId) {
      const parsedUserId = parsePositiveInt(userId);
      if (!parsedUserId) {
        return res.status(400).json({ success: false, message: 'Invalid user ID filter' });
      }
      whereClauses.push('t.user_id = ?');
      params.push(parsedUserId);
    }

    if (bookId) {
      const parsedBookId = parsePositiveInt(bookId);
      if (!parsedBookId) {
        return res.status(400).json({ success: false, message: 'Invalid book ID filter' });
      }
      whereClauses.push('t.book_id = ?');
      params.push(parsedBookId);
    }

    if (status && status !== 'all') {
      if (!['ISSUED', 'RETURNED', 'OVERDUE'].includes(status)) {
        return res.status(400).json({ success: false, message: 'Invalid transaction status filter' });
      }
      if (status === 'OVERDUE') {
        whereClauses.push("(t.status = 'OVERDUE' OR (t.status = 'ISSUED' AND t.due_date < CURRENT_DATE))");
      } else {
        whereClauses.push('t.status = ?');
        params.push(status);
      }
    }

    if (startDate) {
      const validStart = parseValidDate(startDate);
      if (!validStart) {
        return res.status(400).json({ success: false, message: 'Invalid startDate format (expected YYYY-MM-DD)' });
      }
      whereClauses.push('t.issue_date >= ?');
      params.push(validStart);
    }

    if (endDate) {
      const validEnd = parseValidDate(endDate);
      if (!validEnd) {
        return res.status(400).json({ success: false, message: 'Invalid endDate format (expected YYYY-MM-DD)' });
      }
      whereClauses.push('t.issue_date <= ?');
      params.push(validEnd);
    }

    if (typeof search === 'string' && search.trim()) {
      whereClauses.push('(u.name LIKE ? OR u.email LIKE ? OR b.title LIKE ? OR b.author LIKE ? OR b.isbn LIKE ?)');
      const term = `%${search.trim().slice(0, 100)}%`;
      params.push(term, term, term, term, term);
    }

    const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';

    const [countRows] = await query(
      `SELECT COUNT(*) as total 
       FROM transactions t
       JOIN users u ON t.user_id = u.id
       JOIN books b ON t.book_id = b.id
       ${whereSql}`,
      params
    );
    const total = countRows[0].total;

    const [transactions] = await query(
      `SELECT 
        t.id, t.user_id, t.book_id, t.issue_date, t.due_date, t.return_date, 
        t.status, t.fine_amount, t.renewal_count, t.created_at,
        u.name as student_name, u.email as student_email, u.phone as student_phone,
        b.title as book_title, b.author, b.isbn, b.cover_image, b.shelf_location,
        c.name as category_name,
        DATEDIFF(CURRENT_DATE, t.due_date) as days_overdue,
        DATEDIFF(t.due_date, CURRENT_DATE) as days_remaining,
        DATEDIFF(COALESCE(t.return_date, CURRENT_DATE), t.issue_date) as loan_duration_days
       FROM transactions t
       JOIN users u ON t.user_id = u.id
       JOIN books b ON t.book_id = b.id
       LEFT JOIN categories c ON b.category_id = c.id
       ${whereSql}
       ORDER BY t.created_at DESC
       LIMIT ? OFFSET ?`,
      [...params, limitNum, offset]
    );

    res.status(200).json({
      success: true,
      transactions,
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

// GET /api/transactions/:id
const getTransactionById = async (req, res, next) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      return res.status(400).json({ success: false, message: 'Invalid transaction ID' });
    }

    const [transactions] = await query(
      `SELECT 
        t.*,
        u.name as student_name, u.email as student_email, u.phone as student_phone,
        b.title as book_title, b.isbn, b.author, b.cover_image, b.shelf_location,
        f.id as fine_id, f.amount as fine_record_amount, f.status as fine_status
       FROM transactions t
       JOIN users u ON t.user_id = u.id
       JOIN books b ON t.book_id = b.id
       LEFT JOIN fines f ON t.id = f.transaction_id
       WHERE t.id = ?`,
      [id]
    );

    if (transactions.length === 0) {
      return res.status(404).json({ success: false, message: 'Transaction not found' });
    }

    // Role check: student can only view their own transaction
    if (req.user.role === 'STUDENT' && transactions[0].user_id !== req.user.id) {
      return res.status(403).json({ success: false, message: 'Access denied' });
    }

    // Fetch renewal history audit trail
    const [renewals] = await query(
      `SELECT lr.id, lr.transaction_id, lr.renewed_by,
              DATE_FORMAT(lr.old_due_date, '%Y-%m-%d') as old_due_date,
              DATE_FORMAT(lr.new_due_date, '%Y-%m-%d') as new_due_date,
              lr.renewal_number, lr.created_at,
              u.name as renewed_by_name, u.role as renewed_by_role
       FROM loan_renewals lr
       JOIN users u ON lr.renewed_by = u.id
       WHERE lr.transaction_id = ?
       ORDER BY lr.created_at ASC`,
      [id]
    );

    const transactionData = {
      ...transactions[0],
      renewals: renewals || []
    };

    res.status(200).json({
      success: true,
      transaction: transactionData
    });
  } catch (error) {
    next(error);
  }
};

// POST /api/transactions/borrow (Student self-service borrow)
const borrowBook = async (req, res, next) => {
  const pool = getPool();
  const conn = await pool.getConnection();
  try {
    const userId = req.user.id;
    const bookId = parsePositiveInt((req.body || {}).bookId);

    if (!bookId) {
      return res.status(400).json({ success: false, message: 'Valid Book ID is required' });
    }

    await conn.beginTransaction();

    // 1. Lock student row and verify ACTIVE status inside transaction to prevent concurrent race conditions
    const [students] = await conn.query(
      'SELECT id, name, email, status FROM users WHERE id = ? FOR UPDATE',
      [userId]
    );
    if (students.length === 0) {
      await conn.rollback();
      return res.status(404).json({ success: false, message: 'Student account not found' });
    }
    const student = students[0];
    if (student.status !== 'ACTIVE') {
      await conn.rollback();
      return res.status(400).json({ success: false, message: 'Your student account is inactive. Please contact the librarian.' });
    }

    // 2. Check borrowing limit inside transaction
    const maxBooksStr = await getSetting('max_books_per_student', '5');
    const maxBooks = parseInt(maxBooksStr, 10) || 5;

    const [activeLoans] = await conn.query(
      `SELECT COUNT(*) as count FROM transactions WHERE user_id = ? AND status IN ('ISSUED', 'OVERDUE')`,
      [userId]
    );

    if (activeLoans[0].count >= maxBooks) {
      await conn.rollback();
      return res.status(400).json({
        success: false,
        message: `You have reached your maximum borrowing allowance of ${maxBooks} simultaneous books.`
      });
    }

    // 3. Check student doesn't already have this book borrowed
    const [alreadyBorrowed] = await conn.query(
      `SELECT id FROM transactions WHERE user_id = ? AND book_id = ? AND status IN ('ISSUED', 'OVERDUE')`,
      [userId, bookId]
    );
    if (alreadyBorrowed.length > 0) {
      await conn.rollback();
      return res.status(400).json({
        success: false,
        message: 'You currently have an active borrowed copy of this book.'
      });
    }

    // 4. Lock book row and check available copies
    const [books] = await conn.query('SELECT id, title, available_copies FROM books WHERE id = ? FOR UPDATE', [bookId]);
    if (books.length === 0) {
      await conn.rollback();
      return res.status(404).json({ success: false, message: 'Book not found in catalog' });
    }
    const book = books[0];
    if (book.available_copies <= 0) {
      await conn.rollback();
      return res.status(400).json({
        success: false,
        message: `"${book.title}" is currently out of stock. You can place a hold via Reserve Book.`
      });
    }

    // 5. Calculate due date
    const periodDaysStr = await getSetting('borrowing_period_days', '14');
    const periodDays = parseInt(periodDaysStr, 10) || 14;
    const dueDateObj = new Date();
    dueDateObj.setDate(dueDateObj.getDate() + periodDays);
    const dueDateFormatted = dueDateObj.toISOString().split('T')[0];
    const todayFormatted = new Date().toISOString().split('T')[0];

    // 6. Create transaction
    const [transResult] = await conn.query(
      `INSERT INTO transactions (user_id, book_id, issue_date, due_date, status, fine_amount, created_at)
       VALUES (?, ?, ?, ?, 'ISSUED', 0.00, NOW())`,
      [userId, bookId, todayFormatted, dueDateFormatted]
    );

    // 7. Decrement available copies safely
    const [updateRes] = await conn.query(
      'UPDATE books SET available_copies = available_copies - 1, updated_at = NOW() WHERE id = ? AND available_copies > 0',
      [bookId]
    );
    if (updateRes.affectedRows === 0) {
      await conn.rollback();
      return res.status(400).json({
        success: false,
        message: `"${book.title}" is currently out of stock. You can place a hold via Reserve Book.`
      });
    }

    // 8. Fulfill reservation if student had WAITING hold
    await conn.query(
      `UPDATE reservations SET status = 'FULFILLED' 
       WHERE user_id = ? AND book_id = ? AND status = 'WAITING'`,
      [userId, bookId]
    );

    await conn.commit();

    // 9. Send notification
    await createNotification(
      userId,
      'Book Borrowed Successfully',
      `You have borrowed "${book.title}". Please return or renew it by ${dueDateFormatted} to avoid overdue fees.`,
      'SUCCESS'
    );

    res.status(201).json({
      success: true,
      message: `"${book.title}" borrowed successfully! Return by ${dueDateFormatted}.`,
      transactionId: transResult.insertId,
      dueDate: dueDateFormatted
    });
  } catch (error) {
    await conn.rollback().catch(() => {});
    next(error);
  } finally {
    conn.release();
  }
};

// PUT /api/transactions/:id/renew
const renewBook = async (req, res, next) => {
  const pool = getPool();
  const conn = await pool.getConnection();
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      return res.status(400).json({ success: false, message: 'Invalid transaction ID' });
    }
    const { customDueDate } = req.body || {};
    const requester = req.user;

    let validatedCustomDue = null;
    if (customDueDate && requester.role === 'ADMIN') {
      validatedCustomDue = parseValidDate(customDueDate);
      if (!validatedCustomDue) {
        return res.status(400).json({ success: false, message: 'Invalid customDueDate format (expected YYYY-MM-DD)' });
      }
    }

    await conn.beginTransaction();

    // 1. Fetch transaction with row lock
    const [transactions] = await conn.query(
      `SELECT t.*, 
              DATE_FORMAT(t.due_date, '%Y-%m-%d') as due_date_str,
              DATE_FORMAT(t.issue_date, '%Y-%m-%d') as issue_date_str,
              b.title as book_title, b.id as book_id,
              u.id as student_id, u.name as student_name, u.email as student_email, u.status as student_status
       FROM transactions t
       JOIN books b ON t.book_id = b.id
       JOIN users u ON t.user_id = u.id
       WHERE t.id = ? FOR UPDATE`,
      [id]
    );

    if (transactions.length === 0) {
      await conn.rollback();
      return res.status(404).json({ success: false, message: 'Transaction not found' });
    }

    const trans = transactions[0];

    // 2. Authorization validation: Student can only renew their own loan
    if (requester.role === 'STUDENT' && trans.user_id !== requester.id) {
      await conn.rollback();
      return res.status(403).json({
        success: false,
        message: 'Access denied: You are not authorized to renew this loan'
      });
    }

    // 3. Student account status validation
    if (trans.student_status !== 'ACTIVE') {
      await conn.rollback();
      return res.status(400).json({
        success: false,
        message: `Student account for ${trans.student_name} is inactive. Cannot renew loan.`
      });
    }

    // 4. Return status validation
    if (trans.status === 'RETURNED') {
      await conn.rollback();
      return res.status(400).json({
        success: false,
        message: 'This book has already been returned and cannot be renewed'
      });
    }

    // 5. Overdue eligibility validation
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const dueDateObj = new Date(trans.due_date);
    dueDateObj.setHours(0, 0, 0, 0);

    if (trans.status === 'OVERDUE' || dueDateObj.getTime() < today.getTime()) {
      await conn.rollback();
      return res.status(400).json({
        success: false,
        message: 'Overdue loans cannot be renewed. Please return the book to the circulation desk and settle any overdue fines.'
      });
    }

    // 6. Outstanding unpaid fines check for this transaction
    const [pendingFines] = await conn.query(
      'SELECT id, amount FROM fines WHERE transaction_id = ? AND status = "PENDING"',
      [id]
    );
    if (pendingFines.length > 0) {
      await conn.rollback();
      return res.status(400).json({
        success: false,
        message: 'This loan has an outstanding fine. Please settle pending fines before renewing.'
      });
    }

    // 7. Maximum renewal limit validation
    const maxRenewalStr = await getSetting('max_renewal_limit', '2');
    const maxRenewalLimit = parseInt(maxRenewalStr, 10) || 2;
    const currentRenewalCount = parseInt(trans.renewal_count, 10) || 0;

    if (currentRenewalCount >= maxRenewalLimit) {
      await conn.rollback();
      return res.status(400).json({
        success: false,
        message: `Maximum renewal limit of ${maxRenewalLimit} reached for this loan. Book must now be returned.`
      });
    }

    // 8. Pending reservation checks
    // If another student has placed a WAITING hold on this book, renewal must be rejected to ensure queue fairness
    const [pendingReservations] = await conn.query(
      `SELECT r.id, r.user_id, u.name as queued_student_name
       FROM reservations r
       JOIN users u ON r.user_id = u.id
       WHERE r.book_id = ? AND r.status = 'WAITING' AND r.user_id != ?`,
      [trans.book_id, trans.user_id]
    );

    if (pendingReservations.length > 0) {
      await conn.rollback();
      return res.status(409).json({
        success: false,
        message: `Renewal unavailable: Another student is currently waitlisted for "${trans.book_title}".`
      });
    }

    // 9. Calculate new extended due date
    const oldDueDateFormatted = trans.due_date_str || (trans.due_date instanceof Date ? trans.due_date.toISOString().split('T')[0] : String(trans.due_date).split('T')[0]);
    let newDueDateFormatted;
    if (validatedCustomDue && requester.role === 'ADMIN') {
      newDueDateFormatted = validatedCustomDue;
    } else {
      const renewalDaysStr = await getSetting('renewal_period_days', await getSetting('borrowing_period_days', '14'));
      const renewalDays = parseInt(renewalDaysStr, 10) || 14;

      // Extend from the current due date (standard circulation policy)
      const [y, m, d] = oldDueDateFormatted.split('-').map(Number);
      const extendedDueDate = new Date(y, m - 1, d + renewalDays);
      const year = extendedDueDate.getFullYear();
      const month = String(extendedDueDate.getMonth() + 1).padStart(2, '0');
      const day = String(extendedDueDate.getDate()).padStart(2, '0');
      newDueDateFormatted = `${year}-${month}-${day}`;
    }

    const newRenewalCount = currentRenewalCount + 1;

    // 10. Persist transaction update
    await conn.query(
      `UPDATE transactions 
       SET due_date = ?, renewal_count = ?, updated_at = NOW() 
       WHERE id = ?`,
      [newDueDateFormatted, newRenewalCount, id]
    );

    // 11. Record renewal history entry in audit ledger
    await conn.query(
      `INSERT INTO loan_renewals (transaction_id, renewed_by, old_due_date, new_due_date, renewal_number, created_at)
       VALUES (?, ?, ?, ?, ?, NOW())`,
      [id, requester.id, oldDueDateFormatted, newDueDateFormatted, newRenewalCount]
    );

    await conn.commit();

    // 12. Send notification to student
    await createNotification(
      trans.user_id,
      'Book Loan Renewed Successfully',
      `Your loan for "${trans.book_title}" has been successfully renewed (${newRenewalCount}/${maxRenewalLimit}). Your new return deadline is ${newDueDateFormatted}.`,
      'SUCCESS'
    );

    res.status(200).json({
      success: true,
      message: `Loan for "${trans.book_title}" successfully renewed! New due date is ${newDueDateFormatted}.`,
      transaction: {
        id: trans.id,
        bookId: trans.book_id,
        bookTitle: trans.book_title,
        oldDueDate: oldDueDateFormatted,
        newDueDate: newDueDateFormatted,
        renewalCount: newRenewalCount,
        maxRenewalLimit
      }
    });
  } catch (error) {
    await conn.rollback().catch(() => {});
    next(error);
  } finally {
    conn.release();
  }
};

// GET /api/transactions/:id/renewals
const getRenewalHistory = async (req, res, next) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      return res.status(400).json({ success: false, message: 'Invalid transaction ID' });
    }

    const [transactions] = await query('SELECT * FROM transactions WHERE id = ?', [id]);
    if (transactions.length === 0) {
      return res.status(404).json({ success: false, message: 'Transaction not found' });
    }

    const trans = transactions[0];
    if (req.user.role === 'STUDENT' && trans.user_id !== req.user.id) {
      return res.status(403).json({ success: false, message: 'Access denied' });
    }

    const [renewals] = await query(
      `SELECT lr.id, lr.transaction_id, lr.renewed_by,
              DATE_FORMAT(lr.old_due_date, '%Y-%m-%d') as old_due_date,
              DATE_FORMAT(lr.new_due_date, '%Y-%m-%d') as new_due_date,
              lr.renewal_number, lr.created_at,
              u.name as renewed_by_name, u.role as renewed_by_role
       FROM loan_renewals lr
       JOIN users u ON lr.renewed_by = u.id
       WHERE lr.transaction_id = ?
       ORDER BY lr.created_at ASC`,
      [id]
    );

    res.status(200).json({
      success: true,
      transactionId: parseInt(id, 10),
      renewalCount: trans.renewal_count || 0,
      renewals: renewals || []
    });
  } catch (error) {
    next(error);
  }
};

// POST /api/transactions/process-overdue (Admin only)
const triggerProcessOverdue = async (req, res, next) => {
  try {
    const { processOverdueLoans } = require('../services/circulationService');
    const result = await processOverdueLoans();
    res.status(200).json({
      success: true,
      message: `Automated overdue audit finished. Checked active loans, updated ${result.updatedCount || 0} records, dispatched ${result.notificationsSent || 0} overdue notifications.`,
      result
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  issueBook,
  borrowBook,
  returnBook,
  getAllTransactions,
  getTransactionById,
  renewBook,
  getRenewalHistory,
  triggerProcessOverdue
};

