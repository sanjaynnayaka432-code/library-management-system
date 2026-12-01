const express = require('express');
const router = express.Router();
const reportController = require('../controllers/reportController');
const { authenticateToken, requireAdmin } = require('../middleware/auth');

router.use(authenticateToken, requireAdmin);

router.get('/', reportController.getReports);
router.get('/analytics', reportController.getAnalytics);
router.get('/export', reportController.exportReport);
router.get('/export/:type', reportController.exportReport);

module.exports = router;
