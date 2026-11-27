const express = require('express');
const router = express.Router({ mergeParams: true });
const reviewController = require('../controllers/reviewController');
const { authenticateToken, requireAdmin } = require('../middleware/auth');

// Public read
router.get('/', reviewController.getBookReviews);
router.get('/book/:bookId', reviewController.getBookReviews);

// Check review eligibility
router.get('/book/:bookId/eligibility', authenticateToken, reviewController.checkReviewEligibility);

// Authenticated write, update & delete
router.post('/', authenticateToken, reviewController.addReview);
router.post('/book/:bookId', authenticateToken, reviewController.addReview);
router.put('/:id', authenticateToken, reviewController.updateReview);
router.delete('/:id', authenticateToken, reviewController.deleteReview);

// Admin moderation
router.put('/:id/status', authenticateToken, requireAdmin, reviewController.moderateReview);
router.get('/admin/all', authenticateToken, requireAdmin, reviewController.getAllReviewsAdmin);

module.exports = router;
