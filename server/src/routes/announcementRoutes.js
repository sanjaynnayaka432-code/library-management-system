const express = require('express');
const router = express.Router();
const announcementController = require('../controllers/announcementController');
const { authenticateToken, requireAdmin } = require('../middleware/auth');

// Public/Student accessible route to read announcements
router.get('/', authenticateToken, announcementController.getAllAnnouncements);
router.get('/:id', authenticateToken, announcementController.getAnnouncementById);

// Admin-only management endpoints
router.post('/', authenticateToken, requireAdmin, announcementController.createAnnouncement);
router.put('/:id', authenticateToken, requireAdmin, announcementController.updateAnnouncement);
router.delete('/:id', authenticateToken, requireAdmin, announcementController.deleteAnnouncement);

module.exports = router;
