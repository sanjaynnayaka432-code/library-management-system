const { getAuditLogs } = require('../services/auditService');
const { query } = require('../config/db');

// GET /api/audit-logs - Admin fetch audit trails
const getAllAuditLogs = async (req, res, next) => {
  try {
    const {
      page = 1,
      limit = 25,
      action = '',
      entityType = '',
      entity_type = '',
      adminId = '',
      search = '',
      startDate = '',
      endDate = ''
    } = req.query;

    const result = await getAuditLogs({
      page,
      limit,
      action,
      entityType: entityType || entity_type,
      adminId,
      search,
      startDate,
      endDate
    });

    res.status(200).json({
      success: true,
      logs: result.logs,
      pagination: result.pagination
    });
  } catch (error) {
    next(error);
  }
};

// GET /api/audit-logs/stats - Breakdown by action and entity
const getAuditStats = async (req, res, next) => {
  try {
    const [totalRows] = await query('SELECT COUNT(*) as total FROM audit_logs');
    const [todayRows] = await query('SELECT COUNT(*) as today FROM audit_logs WHERE created_at >= CURRENT_DATE');
    const totalLogs = totalRows[0]?.total || 0;
    const logsToday = todayRows[0]?.today || 0;

    const [actionBreakdown] = await query(
      `SELECT action, COUNT(*) as count 
       FROM audit_logs 
       GROUP BY action 
       ORDER BY count DESC 
       LIMIT 10`
    );

    const [entityBreakdown] = await query(
      `SELECT entity_type, COUNT(*) as count 
       FROM audit_logs 
       GROUP BY entity_type 
       ORDER BY count DESC`
    );

    const [adminBreakdown] = await query(
      `SELECT u.name, u.email, COUNT(a.id) as actions_count
       FROM audit_logs a
       JOIN users u ON a.admin_id = u.id
       GROUP BY u.id
       ORDER BY actions_count DESC
       LIMIT 5`
    );

    const topAction = actionBreakdown[0]?.action || 'N/A';
    const monitoredEntities = entityBreakdown.length || 6;

    res.status(200).json({
      success: true,
      stats: {
        totalLogs,
        logsToday,
        topAction,
        monitoredEntities,
        actionBreakdown,
        entityBreakdown,
        adminBreakdown
      }
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getAllAuditLogs,
  getAuditStats
};
