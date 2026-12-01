const { query } = require('../config/db');
const { parsePagination, parsePositiveInt, parseValidDate } = require('../utils/validators');

/**
 * Service to record administrative audit events
 */
const logAudit = async ({
  adminId,
  action,
  entityType,
  entityId = null,
  description,
  ipAddress = null
}) => {
  try {
    if (!adminId || !action || !entityType || !description) {
      console.warn('[AuditService] Missing required audit parameters', { adminId, action, entityType });
      return null;
    }

    const [res] = await query(
      `INSERT INTO audit_logs (admin_id, action, entity_type, entity_id, description, ip_address, created_at)
       VALUES (?, ?, ?, ?, ?, ?, NOW())`,
      [adminId, action, entityType, entityId, description, ipAddress]
    );

    return res.insertId;
  } catch (error) {
    console.error('[AuditService] Failed to record audit log:', error.message);
    return null;
  }
};

/**
 * Retrieve audit trail with filtering and pagination
 */
const getAuditLogs = async ({
  page = 1,
  limit = 25,
  action = '',
  entityType = '',
  adminId = '',
  search = '',
  startDate = '',
  endDate = ''
}) => {
  const { pageNum, limitNum, offset } = parsePagination(page, limit, 25, 100);

  let whereClauses = [];
  let params = [];

  if (action && action !== 'all') {
    whereClauses.push('a.action = ?');
    params.push(String(action).trim());
  }

  if (entityType && entityType !== 'all') {
    whereClauses.push('a.entity_type = ?');
    params.push(String(entityType).trim());
  }

  if (adminId) {
    const parsedAdminId = parsePositiveInt(adminId);
    if (parsedAdminId) {
      whereClauses.push('a.admin_id = ?');
      params.push(parsedAdminId);
    }
  }

  const validStart = startDate ? parseValidDate(startDate) : null;
  if (validStart) {
    whereClauses.push('a.created_at >= ?');
    params.push(`${validStart} 00:00:00`);
  }

  const validEnd = endDate ? parseValidDate(endDate) : null;
  if (validEnd) {
    whereClauses.push('a.created_at <= ?');
    params.push(`${validEnd} 23:59:59`);
  }

  if (search && search.trim()) {
    whereClauses.push('(a.description LIKE ? OR u.name LIKE ? OR u.email LIKE ?)');
    const term = `%${search.trim()}%`;
    params.push(term, term, term);
  }

  const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';

  const [countRows] = await query(
    `SELECT COUNT(*) as total 
     FROM audit_logs a
     JOIN users u ON a.admin_id = u.id
     ${whereSql}`,
    params
  );
  const total = countRows[0]?.total || 0;

  const [logs] = await query(
    `SELECT 
      a.id, a.admin_id, a.action, a.entity_type, a.entity_id, 
      a.description, a.ip_address, a.created_at,
      u.name as admin_name, u.email as admin_email, u.role as admin_role
     FROM audit_logs a
     JOIN users u ON a.admin_id = u.id
     ${whereSql}
     ORDER BY a.created_at DESC
     LIMIT ? OFFSET ?`,
    [...params, limitNum, offset]
  );

  return {
    logs,
    pagination: {
      total,
      page: pageNum,
      limit: limitNum,
      pages: Math.ceil(total / limitNum) || 1
    }
  };
};

module.exports = {
  logAudit,
  getAuditLogs
};
