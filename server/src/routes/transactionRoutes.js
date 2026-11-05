const express = require('express');
const router = express.Router();
const transactionController = require('../controllers/transactionController');
const { authenticateToken, requireAdmin } = require('../middleware/auth');

router.use(authenticateToken);

// Student and Admin can view transactions (filtered appropriately)
router.get('/', transactionController.getAllTransactions);

// Automated overdue detection trigger (Admin only)
router.post('/process-overdue', requireAdmin, transactionController.triggerProcessOverdue);

// Student borrow route
router.post('/borrow', transactionController.borrowBook);

// Issue and Return actions require Admin privileges
router.post('/issue', requireAdmin, transactionController.issueBook);
router.post('/return', requireAdmin, transactionController.returnBook);

// Loan Renewal Engine (Phase 2): Student self-renewal and Admin circulation renewal
router.put('/:id/renew', transactionController.renewBook);

// Renewal Audit History
router.get('/:id/renewals', transactionController.getRenewalHistory);

// Transaction detail by ID
router.get('/:id', transactionController.getTransactionById);

module.exports = router;
