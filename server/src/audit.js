'use strict';

const { db, now, newId } = require('./db');

// Audit records are append-only (enforced by database triggers). Callers pass the
// request so actor, IP and user agent are captured consistently.
async function audit(req, { action, entity, entityId, schoolId, metadata, actor } = {}) {
  const user = actor || req.user || null;
  await db
    .prepare(
      `INSERT INTO audit_logs
        (id, actor_id, actor_email, actor_role, school_id, action, entity, entity_id, ip, user_agent, metadata, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      newId(),
      user ? user.id || null : null,
      user ? user.email || null : null,
      user ? user.role || null : null,
      schoolId || (user && user.school_id) || null,
      action,
      entity || null,
      entityId || null,
      req ? req.ip : null,
      req ? String(req.headers['user-agent'] || '').slice(0, 300) : null,
      metadata ? JSON.stringify(metadata) : null,
      now()
    );
}

async function listAudit({ schoolId, actorId, action, from, to, limit = 50, offset = 0 } = {}) {
  const where = [];
  const params = [];
  if (schoolId) {
    where.push('school_id = ?');
    params.push(schoolId);
  }
  if (actorId) {
    where.push('actor_id = ?');
    params.push(actorId);
  }
  if (action) {
    where.push('action LIKE ?');
    params.push(`${action}%`);
  }
  if (from) {
    where.push('created_at >= ?');
    params.push(from);
  }
  if (to) {
    where.push('created_at <= ?');
    params.push(to);
  }
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const rows = await db
    .prepare(`SELECT * FROM audit_logs ${clause} ORDER BY created_at DESC LIMIT ? OFFSET ?`)
    .all(...params, Math.min(200, Number(limit) || 50), Number(offset) || 0);
  const total = (await db.prepare(`SELECT COUNT(*) AS c FROM audit_logs ${clause}`).get(...params)).c;
  return { rows, total };
}

module.exports = { audit, listAudit };
