const { query } = require('../config/db');
const { parseValidDate } = require('../utils/validators');

/**
 * Helper to compute date range SQL clause
 */
const getDateRangeClause = (range, startDate, endDate, dateField = 'issue_date') => {
  let clause = '';
  let params = [];

  const validStart = startDate ? parseValidDate(startDate) : null;
  const validEnd = endDate ? parseValidDate(endDate) : null;

  if (range === '7d') {
    clause = `WHERE ${dateField} >= DATE_SUB(CURRENT_DATE, INTERVAL 7 DAY)`;
  } else if (range === '30d') {
    clause = `WHERE ${dateField} >= DATE_SUB(CURRENT_DATE, INTERVAL 30 DAY)`;
  } else if (range === '3m') {
    clause = `WHERE ${dateField} >= DATE_SUB(CURRENT_DATE, INTERVAL 3 MONTH)`;
  } else if (range === '6m') {
    clause = `WHERE ${dateField} >= DATE_SUB(CURRENT_DATE, INTERVAL 6 MONTH)`;
  } else if (range === '12m') {
    clause = `WHERE ${dateField} >= DATE_SUB(CURRENT_DATE, INTERVAL 12 MONTH)`;
  } else if (validStart && validEnd) {
    clause = `WHERE ${dateField} BETWEEN ? AND ?`;
    params = [validStart, validEnd];
  } else if (validStart) {
    clause = `WHERE ${dateField} >= ?`;
    params = [validStart];
  } else if (validEnd) {
    clause = `WHERE ${dateField} <= ?`;
    params = [validEnd];
  }

  return { clause, params };
};

// GET /api/reports - Summary and overview
const getReports = async (req, res, next) => {
  try {
    const { startDate, endDate, range = '6m' } = req.query;
    const { clause: transDateClause, params: transParams } = getDateRangeClause(range, startDate, endDate, 'issue_date');

    // 1. Overall stats
    const [bookCount] = await query('SELECT COUNT(*) as count, COALESCE(SUM(total_copies), 0) as copies FROM books');
    const [studentCount] = await query('SELECT COUNT(*) as count FROM users WHERE role = "STUDENT"');
    
    const [transStats] = await query(
      `SELECT 
        COUNT(*) as total_transactions,
        COUNT(CASE WHEN status = 'ISSUED' THEN 1 END) as total_issued,
        COUNT(CASE WHEN status = 'RETURNED' THEN 1 END) as total_returned,
        COUNT(CASE WHEN status = 'OVERDUE' OR (status = 'ISSUED' AND due_date < CURRENT_DATE) THEN 1 END) as total_overdue
       FROM transactions
       ${transDateClause}`,
      transParams
    );

    const [fineStats] = await query(
      `SELECT 
        COALESCE(SUM(amount), 0) as total_fines,
        COALESCE(SUM(CASE WHEN status = 'PAID' THEN amount ELSE 0 END), 0) as paid_fines,
        COALESCE(SUM(CASE WHEN status = 'PENDING' THEN amount ELSE 0 END), 0) as pending_fines
       FROM fines`
    );

    // 2. Most borrowed books
    const { clause: mbClause, params: mbParams } = getDateRangeClause(range, startDate, endDate, 't.issue_date');
    const [mostBorrowed] = await query(
      `SELECT b.id, b.title, b.isbn, b.author, c.name as category_name, COUNT(t.id) as borrow_count
       FROM books b
       LEFT JOIN categories c ON b.category_id = c.id
       JOIN transactions t ON b.id = t.book_id
       ${mbClause}
       GROUP BY b.id
       ORDER BY borrow_count DESC
       LIMIT 10`,
      mbParams
    );

    // 3. Most active students
    const [mostActiveStudents] = await query(
      `SELECT u.id, u.name, u.email, COUNT(t.id) as total_borrows,
        COUNT(CASE WHEN t.status IN ('ISSUED', 'OVERDUE') THEN 1 END) as currently_holding
       FROM users u
       JOIN transactions t ON u.id = t.user_id
       WHERE u.role = 'STUDENT'
       GROUP BY u.id
       ORDER BY total_borrows DESC
       LIMIT 10`
    );

    // 4. Books by Category
    const [categoryDistribution] = await query(
      `SELECT c.id, c.name, COUNT(b.id) as book_count, COALESCE(SUM(b.total_copies), 0) as total_copies
       FROM categories c
       LEFT JOIN books b ON c.id = b.category_id
       GROUP BY c.id
       ORDER BY book_count DESC`
    );

    const summaryObj = {
      totalBooks: bookCount[0].count || 0,
      total_books: bookCount[0].count || 0,
      totalCopies: bookCount[0].copies || 0,
      total_copies: bookCount[0].copies || 0,
      available_copies: Math.max(0, (bookCount[0].copies || 0) - (transStats[0]?.total_issued || 0)),
      totalStudents: studentCount[0].count || 0,
      total_students: studentCount[0].count || 0,
      totalTransactions: transStats[0]?.total_transactions || 0,
      total_transactions: transStats[0]?.total_transactions || 0,
      totalIssued: transStats[0]?.total_issued || 0,
      total_issued: transStats[0]?.total_issued || 0,
      totalReturned: transStats[0]?.total_returned || 0,
      total_returned: transStats[0]?.total_returned || 0,
      totalOverdue: transStats[0]?.total_overdue || 0,
      overdue_books: transStats[0]?.total_overdue || 0,
      totalFines: parseFloat(fineStats[0]?.total_fines) || 0,
      total_fines: parseFloat(fineStats[0]?.total_fines) || 0,
      paidFines: parseFloat(fineStats[0]?.paid_fines) || 0,
      paid_fines: parseFloat(fineStats[0]?.paid_fines) || 0,
      pendingFines: parseFloat(fineStats[0]?.pending_fines) || 0,
      pending_fines: parseFloat(fineStats[0]?.pending_fines) || 0
    };

    res.status(200).json({
      success: true,
      summary: summaryObj,
      booksByCategory: categoryDistribution,
      mostBorrowed,
      mostActiveStudents,
      report: {
        summary: summaryObj,
        mostBorrowed,
        mostActiveStudents,
        categoryDistribution,
        booksByCategory: categoryDistribution
      }
    });
  } catch (error) {
    next(error);
  }
};

// GET /api/reports/analytics - Advanced Analytics with Multi-Range Date Filtering
const getAnalytics = async (req, res, next) => {
  try {
    const { range = '6m', startDate = '', endDate = '' } = req.query;
    const { clause: transClause, params: transParams } = getDateRangeClause(range, startDate, endDate, 't.issue_date');

    // 1. Monthly Borrowing & Return Trends
    const [monthlyTrends] = await query(
      `SELECT 
        DATE_FORMAT(t.issue_date, '%b %Y') as period,
        DATE_FORMAT(t.issue_date, '%Y-%m') as sort_key,
        COUNT(*) as borrows,
        COUNT(CASE WHEN t.status = 'RETURNED' THEN 1 END) as returns,
        COUNT(CASE WHEN t.status = 'OVERDUE' OR (t.status = 'ISSUED' AND t.due_date < CURRENT_DATE) THEN 1 END) as overdues
       FROM transactions t
       ${transClause}
       GROUP BY DATE_FORMAT(t.issue_date, '%Y-%m'), DATE_FORMAT(t.issue_date, '%b %Y')
       ORDER BY sort_key ASC`,
      transParams
    );

    // 2. Book Popularity (Top 10 borrowed books in range)
    const [bookPopularity] = await query(
      `SELECT b.id, b.title, b.author, c.name as category_name, COUNT(t.id) as borrow_count
       FROM books b
       JOIN transactions t ON b.id = t.book_id
       LEFT JOIN categories c ON b.category_id = c.id
       ${transClause}
       GROUP BY b.id
       ORDER BY borrow_count DESC
       LIMIT 10`,
      transParams
    );

    // 3. Category Popularity (Circulation by subject in range)
    const [categoryPopularity] = await query(
      `SELECT c.id, c.name as category, COUNT(t.id) as borrow_count
       FROM categories c
       JOIN books b ON c.id = b.category_id
       JOIN transactions t ON b.id = t.book_id
       ${transClause}
       GROUP BY c.id
       ORDER BY borrow_count DESC
       LIMIT 8`,
      transParams
    );

    // 4. Most Active Students in range
    const studentWhere = transClause ? `${transClause} AND u.role = 'STUDENT'` : "WHERE u.role = 'STUDENT'";
    const [mostActiveStudents] = await query(
      `SELECT u.id, u.name, u.email, COUNT(t.id) as borrows_in_period
       FROM users u
       JOIN transactions t ON u.id = t.user_id
       ${studentWhere}
       GROUP BY u.id
       ORDER BY borrows_in_period DESC
       LIMIT 8`,
      transParams
    );

    // 5. Inventory Utilization Metric
    const [invStats] = await query(
      `SELECT 
        COALESCE(SUM(total_copies), 0) as total_inventory,
        COALESCE(SUM(available_copies), 0) as available_inventory,
        (COALESCE(SUM(total_copies), 0) - COALESCE(SUM(available_copies), 0)) as borrowed_inventory
       FROM books`
    );
    const totalInv = invStats[0]?.total_inventory || 1;
    const borrowedInv = invStats[0]?.borrowed_inventory || 0;
    const utilizationRate = parseFloat(((borrowedInv / totalInv) * 100).toFixed(1));

    // 6. Fine Collection Trends in Range
    const { clause: fineClause, params: fineParams } = getDateRangeClause(range, startDate, endDate, 'created_at');
    const [fineTrends] = await query(
      `SELECT 
        DATE_FORMAT(created_at, '%b %Y') as period,
        DATE_FORMAT(created_at, '%Y-%m') as sort_key,
        COALESCE(SUM(amount), 0) as assessed,
        COALESCE(SUM(CASE WHEN status = 'PAID' THEN amount ELSE 0 END), 0) as collected
       FROM fines
       ${fineClause}
       GROUP BY DATE_FORMAT(created_at, '%Y-%m'), DATE_FORMAT(created_at, '%b %Y')
       ORDER BY sort_key ASC`,
      fineParams
    );

    // 7. Overall Summary Counts
    const [overallSummary] = await query(
      `SELECT 
        (SELECT COUNT(*) FROM books) as totalBooks,
        (SELECT COUNT(*) FROM users WHERE role = 'STUDENT') as totalStudents,
        (SELECT COUNT(*) FROM transactions t ${transClause}) as periodTransactions,
        (SELECT COALESCE(SUM(amount), 0) FROM fines WHERE status = 'PAID') as totalCollectedFines,
        (SELECT COALESCE(SUM(amount), 0) FROM fines WHERE status = 'PENDING') as totalPendingFines`,
      transParams
    );

    res.status(200).json({
      success: true,
      range,
      filters: { startDate, endDate },
      analytics: {
        monthlyTrends,
        bookPopularity,
        categoryPopularity,
        mostActiveStudents,
        inventoryUtilization: {
          total: totalInv,
          borrowed: borrowedInv,
          available: invStats[0]?.available_inventory || 0,
          rate: utilizationRate
        },
        fineTrends,
        summary: overallSummary[0] || {}
      }
    });
  } catch (error) {
    next(error);
  }
};

// GET /api/reports/export/:type - Comprehensive CSV, JSON, and printable exports
const exportReport = async (req, res, next) => {
  try {
    const { type = 'history' } = req.params;
    const { format = 'json', startDate = '', endDate = '', status = '' } = req.query;

    let rows = [];
    let filename = `librax_${type}_${new Date().toISOString().split('T')[0]}`;

    switch (type) {
      case 'books':
      case 'inventory': {
        const [books] = await query(
          `SELECT 
            b.id as Book_ID, b.title as Title, b.author as Author, b.isbn as ISBN,
            c.name as Category, b.publisher as Publisher, b.publication_year as Year,
            b.shelf_location as Shelf_Location, b.total_copies as Total_Copies,
            b.available_copies as Available_Copies, b.rating_avg as Average_Rating
           FROM books b
           LEFT JOIN categories c ON b.category_id = c.id
           ORDER BY b.title ASC`
        );
        rows = books;
        filename = `librax_book_inventory_${new Date().toISOString().split('T')[0]}`;
        break;
      }

      case 'students':
      case 'directory': {
        const [students] = await query(
          `SELECT 
            u.id as Student_ID, u.name as Full_Name, u.email as Email, u.phone as Phone,
            u.status as Account_Status, u.created_at as Registered_At,
            (SELECT COUNT(*) FROM transactions WHERE user_id = u.id) as Total_Borrows,
            (SELECT COUNT(*) FROM transactions WHERE user_id = u.id AND status IN ('ISSUED', 'OVERDUE')) as Active_Loans,
            (SELECT COALESCE(SUM(amount), 0) FROM fines WHERE user_id = u.id AND status = 'PENDING') as Pending_Fines
           FROM users u
           WHERE u.role = 'STUDENT'
           ORDER BY u.name ASC`
        );
        rows = students;
        filename = `librax_student_directory_${new Date().toISOString().split('T')[0]}`;
        break;
      }

      case 'active-loans': {
        const [loans] = await query(
          `SELECT 
            t.id as Tx_ID, u.name as Student_Name, u.email as Student_Email,
            b.title as Book_Title, b.isbn as ISBN, t.issue_date as Issue_Date,
            t.due_date as Due_Date, t.renewal_count as Renewals, t.status as Status,
            DATEDIFF(CURRENT_DATE, t.due_date) as Days_Overdue
           FROM transactions t
           JOIN users u ON t.user_id = u.id
           JOIN books b ON t.book_id = b.id
           WHERE t.status IN ('ISSUED', 'OVERDUE')
           ORDER BY t.due_date ASC`
        );
        rows = loans;
        filename = `librax_active_loans_${new Date().toISOString().split('T')[0]}`;
        break;
      }

      case 'overdue': {
        const [overdue] = await query(
          `SELECT 
            t.id as Tx_ID, u.name as Student_Name, u.email as Student_Email, u.phone as Student_Phone,
            b.title as Book_Title, b.isbn as ISBN, t.issue_date as Issue_Date,
            t.due_date as Due_Date, DATEDIFF(CURRENT_DATE, t.due_date) as Days_Late,
            t.fine_amount as Assessed_Fine
           FROM transactions t
           JOIN users u ON t.user_id = u.id
           JOIN books b ON t.book_id = b.id
           WHERE t.status = 'OVERDUE' OR (t.status = 'ISSUED' AND t.due_date < CURRENT_DATE)
           ORDER BY Days_Late DESC`
        );
        rows = overdue;
        filename = `librax_overdue_books_${new Date().toISOString().split('T')[0]}`;
        break;
      }

      case 'fines': {
        const [fines] = await query(
          `SELECT 
            f.id as Fine_ID, t.id as Transaction_ID, u.name as Student_Name, u.email as Student_Email,
            b.title as Book_Title, f.amount as Amount, f.reason as Reason,
            f.status as Payment_Status, f.payment_method as Payment_Method,
            f.created_at as Created_At, f.paid_at as Paid_At
           FROM fines f
           JOIN transactions t ON f.transaction_id = t.id
           JOIN users u ON f.user_id = u.id
           JOIN books b ON t.book_id = b.id
           ORDER BY f.created_at DESC`
        );
        rows = fines;
        filename = `librax_fine_records_${new Date().toISOString().split('T')[0]}`;
        break;
      }

      case 'reservations': {
        const [reservations] = await query(
          `SELECT 
            r.id as Reservation_ID, u.name as Student_Name, u.email as Student_Email,
            b.title as Book_Title, b.isbn as ISBN, r.reservation_date as Reserved_Date,
            r.status as Status, r.notified_at as Notified_At
           FROM reservations r
           JOIN users u ON r.user_id = u.id
           JOIN books b ON r.book_id = b.id
           ORDER BY r.reservation_date DESC`
        );
        rows = reservations;
        filename = `librax_reservation_records_${new Date().toISOString().split('T')[0]}`;
        break;
      }

      case 'activity':
      case 'monthly-activity': {
        const [activity] = await query(
          `SELECT 
            DATE_FORMAT(issue_date, '%Y-%m') as Month,
            COUNT(*) as Total_Borrows,
            COUNT(CASE WHEN status = 'RETURNED' THEN 1 END) as Total_Returns,
            COUNT(CASE WHEN status = 'OVERDUE' THEN 1 END) as Total_Overdues
           FROM transactions
           GROUP BY DATE_FORMAT(issue_date, '%Y-%m')
           ORDER BY Month DESC`
        );
        rows = activity;
        filename = `librax_monthly_activity_${new Date().toISOString().split('T')[0]}`;
        break;
      }

      case 'history':
      default: {
        let dateWhere = '';
        let params = [];
        if (startDate && endDate) {
          dateWhere = 'WHERE t.issue_date BETWEEN ? AND ?';
          params = [startDate, endDate];
        } else if (startDate) {
          dateWhere = 'WHERE t.issue_date >= ?';
          params = [startDate];
        } else if (endDate) {
          dateWhere = 'WHERE t.issue_date <= ?';
          params = [endDate];
        }

        const [history] = await query(
          `SELECT 
            t.id as Tx_ID, u.name as Student_Name, u.email as Student_Email,
            b.title as Book_Title, b.isbn as ISBN, t.issue_date as Issue_Date,
            t.due_date as Due_Date, t.return_date as Return_Date, t.status as Status,
            t.fine_amount as Fine_Amount, t.renewal_count as Renewals
           FROM transactions t
           JOIN users u ON t.user_id = u.id
           JOIN books b ON t.book_id = b.id
           ${dateWhere}
           ORDER BY t.created_at DESC`,
          params
        );
        rows = history;
        filename = `librax_borrowing_history_${new Date().toISOString().split('T')[0]}`;
        break;
      }
    }

    if (format === 'csv') {
      if (rows.length === 0) {
        res.setHeader('Content-Type', 'text/csv');
        res.setHeader('Content-Disposition', `attachment; filename="${filename}.csv"`);
        return res.status(200).send('No data available for export');
      }

      const headers = Object.keys(rows[0]);
      const csvRows = [
        headers.join(','),
        ...rows.map((row) =>
          headers
            .map((h) => {
              const val = row[h] === null || row[h] === undefined ? '' : String(row[h]);
              return `"${val.replace(/"/g, '""')}"`;
            })
            .join(',')
        )
      ];

      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}.csv"`);
      return res.status(200).send(csvRows.join('\r\n'));
    }

    // Default JSON response
    res.status(200).json({
      success: true,
      type,
      filename,
      count: rows.length,
      data: rows
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getReports,
  getAnalytics,
  exportReport,
  exportTransactions: exportReport
};
