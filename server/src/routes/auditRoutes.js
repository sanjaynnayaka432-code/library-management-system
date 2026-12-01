const express = require('express');
const router = express.Router();
const auditController = require('../controllers/auditController');
const { authenticateToken, requireAdmin } = require('../middleware/auth');

router.use(authenticateToken, requireAdmin);

router.get('/', auditController.getAllAuditLogs);
router.get('/stats', auditController.getAuditStats);

module.exports = router;
