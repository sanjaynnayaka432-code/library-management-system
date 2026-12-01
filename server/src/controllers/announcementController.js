const { query } = require('../config/db');
const { logAudit } = require('../services/auditService');
const { createNotification } = require('../services/notificationService');
const { parsePositiveInt, parsePagination, parseValidDate } = require('../utils/validators');

// GET /api/announcements - Fetch announcements (students see published; admins see all)
const getAllAnnouncements = async (req, res, next) => {
  try {
    const isStudent = req.user?.role === 'STUDENT';
    const { status = '', audience = '', search = '', limit = 25, page = 1 } = req.query;
    const { pageNum, limitNum, offset } = parsePagination(page, limit, 25, 100);

    let whereClauses = [];
    let params = [];

    if (isStudent) {
      whereClauses.push("a.status IN ('PUBLISHED', 'ACTIVE')");
      whereClauses.push("(a.publish_date IS NULL OR a.publish_date <= NOW())");
      whereClauses.push("(a.expiry_date IS NULL OR a.expiry_date >= NOW())");
      whereClauses.push("a.target_audience IN ('ALL', 'STUDENTS')");
    } else {
      if (status && status !== 'all' && status !== 'ALL') {
        if (status === 'ACTIVE') {
          whereClauses.push("a.status IN ('PUBLISHED', 'ACTIVE')");
        } else if (status === 'INACTIVE') {
          whereClauses.push("a.status IN ('ARCHIVED', 'INACTIVE', 'DRAFT')");
        } else {
          whereClauses.push('a.status = ?');
          params.push(status);
        }
      }
      if (audience && audience !== 'all' && audience !== 'ALL') {
        whereClauses.push('a.target_audience = ?');
        params.push(audience);
      }
    }

    if (search && search.trim()) {
      whereClauses.push('(a.title LIKE ? OR a.content LIKE ?)');
      const term = `%${search.trim()}%`;
      params.push(term, term);
    }

    const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';

    const [countRows] = await query(
      `SELECT COUNT(*) as total FROM announcements a ${whereSql}`,
      params
    );
    const total = countRows[0]?.total || 0;

    const [announcements] = await query(
      `SELECT 
        a.id, a.title, a.content, a.priority, a.target_audience, a.status,
        a.publish_date, a.expiry_date, a.created_by, a.created_at, a.updated_at,
        u.name as author_name, u.email as author_email
       FROM announcements a
       JOIN users u ON a.created_by = u.id
       ${whereSql}
       ORDER BY 
        CASE a.priority
          WHEN 'URGENT' THEN 1
          WHEN 'HIGH' THEN 2
          WHEN 'MEDIUM' THEN 3
          WHEN 'LOW' THEN 4
          ELSE 5
        END,
        a.created_at DESC
       LIMIT ? OFFSET ?`,
      [...params, limitNum, offset]
    );

    res.status(200).json({
      success: true,
      announcements,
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

// GET /api/announcements/:id
const getAnnouncementById = async (req, res, next) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      return res.status(400).json({ success: false, message: 'Invalid announcement ID' });
    }
    const [rows] = await query(
      `SELECT a.*, u.name as author_name FROM announcements a JOIN users u ON a.created_by = u.id WHERE a.id = ?`,
      [id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Announcement not found' });
    }

    res.status(200).json({ success: true, announcement: rows[0] });
  } catch (error) {
    next(error);
  }
};

// POST /api/announcements - Admin Create Announcement
const createAnnouncement = async (req, res, next) => {
  try {
    const {
      title,
      content,
      priority = 'MEDIUM',
      target_audience = 'ALL',
      status = 'PUBLISHED',
      publish_date = null,
      expiry_date = null,
      notifyStudents = false
    } = req.body;

    const adminId = req.user.id;

    if (!title || typeof title !== 'string' || !content || typeof content !== 'string') {
      return res.status(400).json({
        success: false,
        message: 'Title and content are required'
      });
    }

    if (title.trim().length > 255 || content.trim().length > 5000) {
      return res.status(400).json({
        success: false,
        message: 'Title (max 255 chars) or content (max 5000 chars) exceeds maximum length'
      });
    }

    if (!['LOW', 'MEDIUM', 'HIGH', 'URGENT'].includes(priority)) {
      return res.status(400).json({ success: false, message: 'Invalid priority level' });
    }

    if (!['ALL', 'STUDENTS', 'STAFF'].includes(target_audience)) {
      return res.status(400).json({ success: false, message: 'Invalid target audience' });
    }

    if (expiry_date && !parseValidDate(expiry_date)) {
      return res.status(400).json({ success: false, message: 'Invalid expiry date format (expected YYYY-MM-DD)' });
    }

    let mappedStatus = status;
    if (status === 'ACTIVE') mappedStatus = 'PUBLISHED';
    if (status === 'INACTIVE') mappedStatus = 'ARCHIVED';

    const [result] = await query(
      `INSERT INTO announcements (title, content, priority, target_audience, status, publish_date, expiry_date, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
      [
        title.trim(),
        content.trim(),
        priority,
        target_audience,
        mappedStatus,
        publish_date || null,
        expiry_date || null,
        adminId
      ]
    );

    const announcementId = result.insertId;

    // Log admin audit
    await logAudit({
      adminId,
      action: 'ANNOUNCEMENT_CREATE',
      entityType: 'ANNOUNCEMENT',
      entityId: announcementId,
      description: `Created announcement: "${title.trim()}" [${priority}]`,
      ipAddress: req.ip
    });

    // If requested and published, broadcast notification to students
    if (notifyStudents && status === 'PUBLISHED') {
      const [students] = await query('SELECT id FROM users WHERE role = "STUDENT" AND status = "ACTIVE"');
      for (const student of students) {
        await createNotification(
          student.id,
          `Announcement: ${title.trim()}`,
          content.trim().slice(0, 150) + (content.length > 150 ? '...' : ''),
          priority === 'URGENT' || priority === 'HIGH' ? 'WARNING' : 'INFO'
        );
      }
    }

    const [newRecord] = await query('SELECT * FROM announcements WHERE id = ?', [announcementId]);

    res.status(201).json({
      success: true,
      message: 'Announcement published successfully',
      announcement: newRecord[0]
    });
  } catch (error) {
    next(error);
  }
};

// PUT /api/announcements/:id - Admin Update
const updateAnnouncement = async (req, res, next) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      return res.status(400).json({ success: false, message: 'Invalid announcement ID' });
    }
    const {
      title,
      content,
      priority,
      target_audience,
      status,
      publish_date,
      expiry_date
    } = req.body;

    const adminId = req.user.id;

    let mappedStatus = status;
    if (status === 'ACTIVE') mappedStatus = 'PUBLISHED';
    if (status === 'INACTIVE') mappedStatus = 'ARCHIVED';

    const [existing] = await query('SELECT * FROM announcements WHERE id = ?', [id]);
    if (existing.length === 0) {
      return res.status(404).json({ success: false, message: 'Announcement not found' });
    }

    await query(
      `UPDATE announcements SET
        title = COALESCE(?, title),
        content = COALESCE(?, content),
        priority = COALESCE(?, priority),
        target_audience = COALESCE(?, target_audience),
        status = COALESCE(?, status),
        publish_date = ?,
        expiry_date = ?,
        updated_at = NOW()
       WHERE id = ?`,
      [
        title ? title.trim() : null,
        content ? content.trim() : null,
        priority || null,
        target_audience || null,
        mappedStatus || null,
        publish_date !== undefined ? publish_date : existing[0].publish_date,
        expiry_date !== undefined ? expiry_date : existing[0].expiry_date,
        id
      ]
    );

    // Audit log
    await logAudit({
      adminId,
      action: 'ANNOUNCEMENT_UPDATE',
      entityType: 'ANNOUNCEMENT',
      entityId: id,
      description: `Updated announcement #${id} "${existing[0].title}"`,
      ipAddress: req.ip
    });

    const [updated] = await query('SELECT * FROM announcements WHERE id = ?', [id]);

    res.status(200).json({
      success: true,
      message: 'Announcement updated successfully',
      announcement: updated[0]
    });
  } catch (error) {
    next(error);
  }
};

// DELETE /api/announcements/:id - Admin Delete
const deleteAnnouncement = async (req, res, next) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      return res.status(400).json({ success: false, message: 'Invalid announcement ID' });
    }
    const adminId = req.user.id;

    const [existing] = await query('SELECT * FROM announcements WHERE id = ?', [id]);
    if (existing.length === 0) {
      return res.status(404).json({ success: false, message: 'Announcement not found' });
    }

    await query('DELETE FROM announcements WHERE id = ?', [id]);

    await logAudit({
      adminId,
      action: 'ANNOUNCEMENT_DELETE',
      entityType: 'ANNOUNCEMENT',
      entityId: id,
      description: `Deleted announcement #${id} "${existing[0].title}"`,
      ipAddress: req.ip
    });

    res.status(200).json({
      success: true,
      message: 'Announcement deleted successfully'
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getAllAnnouncements,
  getAnnouncementById,
  createAnnouncement,
  updateAnnouncement,
  deleteAnnouncement
};
