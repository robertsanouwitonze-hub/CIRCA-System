'use strict';

const express = require('express');
const { db, now, newId, getSetting, setSetting, allSettings, addHealthEvent } = require('../db');
const {
  requireAuth,
  requirePortal,
  requireAcademyOwner,
  requireAcademyPermission,
  randomToken,
  sha256,
  revokeSchoolSessions,
  revokeUserSessions,
  ACADEMY_PERMISSION_LABELS,
} = require('../auth');
const {
  sendMail,
  isConfigured,
  publicConfig: publicMailConfig,
  saveMailConfig,
  resetMailConfig,
  sendTestEmail,
  listDeliveries,
  deliverySummary,
} = require('../mail');
const { notifyAcademy, notifySchoolOwner } = require('../lib/notify');
const { audit, listAudit } = require('../audit');
const { clean, isEmail, missingFields, bad, paginate, appUrl, maskEmail } = require('../lib/validate');

const router = express.Router();
const ah = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

router.use(requireAuth, requirePortal('academy'));

const MONTHS = 6;
function isoDaysAgo(days) {
  return new Date(Date.now() - days * 86400000).toISOString();
}

function monthKeys(from, to) {
  const keys = [];
  const cursor = new Date(from);
  cursor.setUTCDate(1);
  const end = new Date(to);
  while (cursor <= end && keys.length < 36) {
    keys.push(cursor.toISOString().slice(0, 7));
    cursor.setUTCMonth(cursor.getUTCMonth() + 1);
  }
  return keys;
}

async function schoolCounts() {
  const rows = await db.prepare('SELECT status, COUNT(*) AS c FROM schools GROUP BY status').all();
  const counts = { pending: 0, approved: 0, active: 0, suspended: 0, rejected: 0, archived: 0 };
  for (const row of rows) counts[row.status] = row.c;
  return counts;
}

router.get('/overview', async (req, res) => {
  const counts = await schoolCounts();
  const totalSchools = Object.values(counts).reduce((a, b) => a + b, 0);
  const pendingApplications = (await db
    .prepare("SELECT COUNT(*) AS c FROM school_applications WHERE status IN ('pending','info_requested')")
    .get()).c;
  const totalAccounts = (await db.prepare('SELECT COUNT(*) AS c FROM users').get()).c;
  const activeAccounts = (await db.prepare("SELECT COUNT(*) AS c FROM users WHERE status = 'active'").get()).c;
  const recentActive = (await db.prepare('SELECT COUNT(*) AS c FROM users WHERE last_login_at >= ?').get(isoDaysAgo(7))).c;
  const activeInvitations = (await db
    .prepare('SELECT COUNT(*) AS c FROM school_invitations WHERE revoked_at IS NULL AND uses < max_uses AND expires_at > ?')
    .get(now())).c;
  const recentSchools = await db
    .prepare(
      `SELECT s.id, s.name, s.type, s.district, s.status, s.created_at,
        (SELECT COUNT(*) FROM students st WHERE st.school_id = s.id AND st.status = 'active') AS students
       FROM schools s ORDER BY s.created_at DESC LIMIT 5`
    )
    .all();
  const recentApplications = await db
    .prepare('SELECT id, school_name, district, status, contact_email, created_at FROM school_applications ORDER BY created_at DESC LIMIT 5')
    .all();
  const canReadAudit = req.user.is_academy_owner || JSON.parse(req.user.permissions || '[]').includes('audit.read');
  const recentActivity = canReadAudit
    ? await db
        .prepare('SELECT id, actor_email, action, entity, school_id, created_at FROM audit_logs ORDER BY created_at DESC LIMIT 8')
        .all()
    : [];
  const incidents = (await db
    .prepare("SELECT COUNT(*) AS c FROM platform_health_events WHERE status <> 'operational' AND created_at >= ?")
    .get(isoDaysAgo(7))).c;
  const growthFrom = new Date();
  growthFrom.setUTCMonth(growthFrom.getUTCMonth() - (MONTHS - 1));
  growthFrom.setUTCDate(1);
  const growthRows = await db
    .prepare('SELECT substr(created_at,1,7) AS month, COUNT(*) AS c FROM schools WHERE created_at >= ? GROUP BY month')
    .all(growthFrom.toISOString());
  const growthMap = Object.fromEntries(growthRows.map((r) => [r.month, r.c]));
  const growth = monthKeys(growthFrom, new Date()).map((month) => ({ month, count: growthMap[month] || 0 }));

  res.json({
    schools: { total: totalSchools, ...counts },
    applications: { pending: pendingApplications },
    accounts: { total: totalAccounts, active: activeAccounts, active_last_7_days: recentActive },
    invitations: { active: activeInvitations },
    recent_schools: recentSchools,
    recent_applications: recentApplications,
    recent_activity: recentActivity,
    growth,
    health: {
      database: 'operational',
      email: isConfigured() ? 'operational' : 'not_configured',
      incidents_last_7_days: incidents,
      uptime_seconds: Math.round(process.uptime()),
    },
  });
});

router.get('/analytics', requireAcademyPermission('analytics.read'), async (req, res) => {
  const from = clean(req.query.from, 40) || isoDaysAgo(180);
  const to = clean(req.query.to, 40) || now();
  const range = [from, to];
  const schoolSeries = await db
    .prepare('SELECT substr(created_at,1,7) AS month, COUNT(*) AS c FROM schools WHERE created_at BETWEEN ? AND ? GROUP BY month')
    .all(...range);
  const approvedSeries = await db
    .prepare(
      "SELECT substr(approved_at,1,7) AS month, COUNT(*) AS c FROM schools WHERE approved_at BETWEEN ? AND ? GROUP BY month"
    )
    .all(...range);
  const accountSeries = await db
    .prepare('SELECT substr(created_at,1,7) AS month, COUNT(*) AS c FROM users WHERE created_at BETWEEN ? AND ? GROUP BY month')
    .all(...range);
  const months = monthKeys(new Date(from), new Date(to));
  const map = (rows) => Object.fromEntries(rows.map((r) => [r.month, r.c]));
  const schoolsMap = map(schoolSeries);
  const approvedMap = map(approvedSeries);
  const accountsMap = map(accountSeries);

  const applicationStatuses = await db
    .prepare('SELECT status, COUNT(*) AS c FROM school_applications WHERE created_at BETWEEN ? AND ? GROUP BY status')
    .all(...range);
  const approvedCount = applicationStatuses.find((r) => r.status === 'approved')?.c || 0;
  const rejectedCount = applicationStatuses.find((r) => r.status === 'rejected')?.c || 0;
  const decided = approvedCount + rejectedCount;
  const invitations = await db
    .prepare('SELECT COUNT(*) AS total, SUM(CASE WHEN uses > 0 THEN 1 ELSE 0 END) AS used FROM school_invitations WHERE created_at BETWEEN ? AND ?')
    .get(...range);
  const accountsByPortal = await db
    .prepare('SELECT portal, COUNT(*) AS c FROM users WHERE created_at BETWEEN ? AND ? GROUP BY portal')
    .all(...range);
  const attendance = await db
    .prepare('SELECT status, COUNT(*) AS c FROM attendance WHERE date >= ? GROUP BY status')
    .all(isoDaysAgo(30).slice(0, 10));
  const incidents = (await db
    .prepare("SELECT COUNT(*) AS c FROM platform_health_events WHERE status <> 'operational' AND created_at BETWEEN ? AND ?")
    .get(...range)).c;
  const emailDelivery = await db
    .prepare("SELECT delivery_status, COUNT(*) AS c FROM notifications WHERE created_at BETWEEN ? AND ? GROUP BY delivery_status")
    .all(...range);

  res.json({
    range: { from, to },
    series: months.map((month) => ({
      month,
      schools: schoolsMap[month] || 0,
      approved: approvedMap[month] || 0,
      accounts: accountsMap[month] || 0,
    })),
    schools_by_status: await schoolCounts(),
    applications: { by_status: applicationStatuses, approval_rate: decided ? Math.round((approvedCount / decided) * 100) : null },
    invitations: {
      total: invitations.total || 0,
      used: invitations.used || 0,
      conversion_rate: invitations.total ? Math.round(((invitations.used || 0) / invitations.total) * 100) : null,
    },
    accounts_by_portal: accountsByPortal,
    attendance_last_30_days: attendance,
    availability: {
      status: incidents === 0 ? 'operational' : 'degraded',
      incidents,
      email_service: isConfigured() ? 'operational' : 'not_configured',
      email_delivery: emailDelivery,
    },
    metrics_available: { email_delivery: isConfigured(), invitations: true, attendance: true },
  });
});

router.get('/schools', async (req, res) => {
  const { page, limit, offset } = paginate(req.query);
  const where = [];
  const params = [];
  const status = clean(req.query.status, 20);
  if (status && ['pending', 'approved', 'active', 'suspended', 'rejected', 'archived'].includes(status)) {
    where.push('s.status = ?');
    params.push(status);
  }
  const search = clean(req.query.search, 120);
  if (search) {
    where.push('(lower(s.name) LIKE lower(?) OR lower(s.email) LIKE lower(?) OR lower(s.district) LIKE lower(?))');
    params.push(`%${search}%`, `%${search}%`, `%${search}%`);
  }
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const rows = await db
    .prepare(
      `SELECT s.*, u.full_name AS owner_name, u.email AS owner_email, u.status AS owner_status,
        (SELECT COUNT(*) FROM students st WHERE st.school_id = s.id AND st.status = 'active') AS student_count,
        (SELECT COUNT(*) FROM users su WHERE su.school_id = s.id AND su.role NOT IN ('parent','school_owner') AND su.status = 'active') AS staff_count,
        (SELECT COUNT(*) FROM classrooms c WHERE c.school_id = s.id) AS classroom_count
       FROM schools s LEFT JOIN users u ON u.id = s.owner_user_id
       ${clause} ORDER BY s.created_at DESC LIMIT ? OFFSET ?`
    )
    .all(...params, limit, offset);
  const total = (await db.prepare(`SELECT COUNT(*) AS c FROM schools s ${clause}`).get(...params)).c;
  res.json({ schools: rows, total, page, limit });
});

router.get('/schools/:id', async (req, res) => {
  const school = await db
    .prepare(
      `SELECT s.*, u.full_name AS owner_name, u.email AS owner_email, u.status AS owner_status, u.last_login_at AS owner_last_login
       FROM schools s LEFT JOIN users u ON u.id = s.owner_user_id WHERE s.id = ?`
    )
    .get(req.params.id);
  if (!school) return bad(res, 404, 'School not found.');
  const application = await db
    .prepare('SELECT * FROM school_applications WHERE school_id = ? OR id = ? ORDER BY created_at DESC LIMIT 1')
    .get(school.id, school.application_id);
  const counts = {
    students: (await db.prepare("SELECT COUNT(*) AS c FROM students WHERE school_id = ? AND status = 'active'").get(school.id)).c,
    staff: (await db
      .prepare("SELECT COUNT(*) AS c FROM users WHERE school_id = ? AND role NOT IN ('parent') AND status = 'active'")
      .get(school.id)).c,
    parents: (await db.prepare("SELECT COUNT(*) AS c FROM users WHERE school_id = ? AND role = 'parent'").get(school.id)).c,
    classrooms: (await db.prepare('SELECT COUNT(*) AS c FROM classrooms WHERE school_id = ?').get(school.id)).c,
    departments: (await db.prepare('SELECT COUNT(*) AS c FROM departments WHERE school_id = ?').get(school.id)).c,
  };
  const history = (await listAudit({ schoolId: school.id, limit: 25 })).rows;
  res.json({ school, application: application || null, counts, history });
});

router.get('/applications', async (req, res) => {
  const { page, limit, offset } = paginate(req.query);
  const where = [];
  const params = [];
  const status = clean(req.query.status, 20);
  if (status) {
    where.push('a.status = ?');
    params.push(status);
  }
  const search = clean(req.query.search, 120);
  if (search) {
    where.push('(lower(a.school_name) LIKE lower(?) OR lower(a.contact_email) LIKE lower(?) OR lower(a.district) LIKE lower(?))');
    params.push(`%${search}%`, `%${search}%`, `%${search}%`);
  }
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const rows = await db
    .prepare(
      `SELECT a.*, i.token_hint AS invitation_hint FROM school_applications a
       LEFT JOIN school_invitations i ON i.id = a.invitation_id
       ${clause} ORDER BY a.created_at DESC LIMIT ? OFFSET ?`
    )
    .all(...params, limit, offset);
  const total = (await db.prepare(`SELECT COUNT(*) AS c FROM school_applications a ${clause}`).get(...params)).c;
  const counts = await db.prepare('SELECT status, COUNT(*) AS c FROM school_applications GROUP BY status').all();
  res.json({ applications: rows, total, page, limit, counts });
});

router.post('/applications/:id/approve', requireAcademyOwner, ah(async (req, res) => {
  const application = await db.prepare('SELECT * FROM school_applications WHERE id = ?').get(req.params.id);
  if (!application) return bad(res, 404, 'Application not found.');
  if (!['pending', 'info_requested'].includes(application.status)) {
    return bad(res, 409, 'This application has already been decided.');
  }
  const existingUser = await db.prepare('SELECT id FROM users WHERE lower(email) = lower(?)').get(application.contact_email);
  if (existingUser) {
    return bad(res, 409, 'An account already exists with this contact email. Resolve the account conflict before approving.');
  }
  const token = randomToken(32);
  const schoolId = newId();
  const ownerId = newId();
  const timestamp = now();

  await db.transaction(async (tx) => {
    await tx.prepare(
      `INSERT INTO schools (id, name, type, district, sector, address, email, phone, status, owner_user_id, application_id, approved_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'approved', ?, ?, ?, ?, ?)`
    ).run(
      schoolId,
      application.school_name,
      application.school_type,
      application.district,
      application.sector,
      application.address,
      application.contact_email,
      application.contact_phone,
      ownerId,
      application.id,
      timestamp,
      timestamp,
      timestamp
    );
    await tx.prepare(
      `INSERT INTO users (id, email, full_name, phone, portal, role, school_id, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'school', 'school_owner', ?, 'invited', ?, ?)`
    ).run(ownerId, application.contact_email.toLowerCase(), application.contact_name, application.contact_phone, schoolId, timestamp, timestamp);
    await tx.prepare(
      `INSERT INTO account_tokens (id, user_id, token_hash, purpose, expires_at, created_at)
       VALUES (?, ?, ?, 'activation', ?, ?)`
    ).run(newId(), ownerId, sha256(token), new Date(Date.now() + 7 * 86400000).toISOString(), timestamp);
    await tx.prepare(
      "UPDATE school_applications SET status = 'approved', decided_by = ?, decided_at = ?, school_id = ?, updated_at = ? WHERE id = ?"
    ).run(req.user.id, timestamp, schoolId, timestamp, application.id);
  });

  const link = `${appUrl(req)}/activate?token=${token}`;
  const mail = await sendMail({
    to: application.contact_email,
    subject: 'Your school has been approved on CIRCA',
    text: `Your school application for ${application.school_name} has been approved. Activate the school owner account within 7 days: ${link}`,
    html: `<p>Your school application for <strong>${application.school_name}</strong> has been approved.</p><p><a href="${link}">Activate the school owner account</a> — this link is valid for 7 days.</p>`,
  });
  await audit(req, {
    action: 'school.application.approved',
    entity: 'school_application',
    entityId: application.id,
    schoolId,
    metadata: { school_name: application.school_name, email: application.contact_email, email_delivery: mail.status },
  });
  notifyAcademy({
    type: 'school_approved',
    title: 'School application approved',
    body: `${application.school_name} was approved.`,
    link: `/academy/schools/${schoolId}`,
  }).catch(() => {});
  res.json({
    school_id: schoolId,
    owner_email: application.contact_email,
    activation_link: link,
    email_delivery: mail.status,
    message: mail.delivered
      ? 'School approved. The owner activation email has been sent.'
      : 'School approved. Email delivery is unavailable, so share the activation link with the school owner securely.',
  });
}));

router.post('/applications/:id/reject', requireAcademyOwner, ah(async (req, res) => {
  const reason = clean(req.body.reason, 1000);
  if (!reason) return bad(res, 400, 'A rejection reason is required.');
  const application = await db.prepare('SELECT * FROM school_applications WHERE id = ?').get(req.params.id);
  if (!application) return bad(res, 404, 'Application not found.');
  if (!['pending', 'info_requested'].includes(application.status)) {
    return bad(res, 409, 'This application has already been decided.');
  }
  await db.prepare(
    "UPDATE school_applications SET status = 'rejected', decision_reason = ?, decided_by = ?, decided_at = ?, updated_at = ? WHERE id = ?"
  ).run(reason, req.user.id, now(), now(), application.id);
  const mail = await sendMail({
    to: application.contact_email,
    subject: 'CIRCA school application decision',
    text: `Your school application for ${application.school_name} was not approved.\n\nReason: ${reason}`,
  });
  await audit(req, {
    action: 'school.application.rejected',
    entity: 'school_application',
    entityId: application.id,
    metadata: { reason, email_delivery: mail.status },
  });
  res.json({ ok: true, email_delivery: mail.status });
}));

router.post('/applications/:id/request-info', requireAcademyOwner, ah(async (req, res) => {
  const reason = clean(req.body.reason, 1000);
  if (!reason) return bad(res, 400, 'Describe the information you need.');
  const application = await db.prepare('SELECT * FROM school_applications WHERE id = ?').get(req.params.id);
  if (!application) return bad(res, 404, 'Application not found.');
  if (!['pending', 'info_requested'].includes(application.status)) {
    return bad(res, 409, 'This application has already been decided.');
  }
  await db.prepare(
    "UPDATE school_applications SET status = 'info_requested', decision_reason = ?, decided_by = ?, decided_at = ?, updated_at = ? WHERE id = ?"
  ).run(reason, req.user.id, now(), now(), application.id);
  const mail = await sendMail({
    to: application.contact_email,
    subject: 'Additional information needed for your CIRCA application',
    text: `CIRCA Academy needs more information about the application for ${application.school_name}.\n\n${reason}`,
  });
  await audit(req, {
    action: 'school.application.info_requested',
    entity: 'school_application',
    entityId: application.id,
    metadata: { reason, email_delivery: mail.status },
  });
  res.json({ ok: true, email_delivery: mail.status });
}));

async function transitionSchool(req, res, { from, to, action, reasonField }) {
  const school = await db.prepare('SELECT * FROM schools WHERE id = ?').get(req.params.id);
  if (!school) return bad(res, 404, 'School not found.');
  if (!from.includes(school.status)) return bad(res, 409, `This school cannot be updated from its current status (${school.status}).`);
  const reason = reasonField ? clean(req.body.reason, 1000) : '';
  if (reasonField && !reason) return bad(res, 400, 'A reason is required for this action.');
  const timestamp = now();
  const fields = ['status = ?', 'status_reason = ?', 'updated_at = ?'];
  const params = [to, reason || null, timestamp];
  if (to === 'suspended') fields.push('suspended_at = ?'), params.push(timestamp);
  if (to === 'archived') fields.push('archived_at = ?'), params.push(timestamp);
  if (to === 'active') fields.push('suspended_at = NULL');
  params.push(school.id);
  await db.prepare(`UPDATE schools SET ${fields.join(', ')} WHERE id = ?`).run(...params);
  if (to !== 'active') await revokeSchoolSessions(school.id);
  await audit(req, { action, entity: 'school', entityId: school.id, schoolId: school.id, metadata: { reason, from: school.status, to } });
  return { school, reason };
}

router.post('/schools/:id/suspend', requireAcademyOwner, ah(async (req, res) => {
  const result = await transitionSchool(req, res, { from: ['active', 'approved'], to: 'suspended', action: 'school.suspended', reasonField: true });
  if (!result.school) return;
  await sendMail({
    to: result.school.email,
    subject: 'CIRCA school access suspended',
    text: `Access for ${result.school.name} has been suspended.\n\nReason: ${result.reason}\n\nContact CIRCA Academy to resolve this.`,
  });
  res.json({ ok: true });
}));

router.post('/schools/:id/restore', requireAcademyOwner, ah(async (req, res) => {
  const result = await transitionSchool(req, res, { from: ['suspended'], to: 'active', action: 'school.restored', reasonField: false });
  if (!result.school) return;
  await sendMail({
    to: result.school.email,
    subject: 'CIRCA school access restored',
    text: `Access for ${result.school.name} has been restored. Sign in to continue.`,
  });
  res.json({ ok: true });
}));

router.post('/schools/:id/archive', requireAcademyOwner, async (req, res) => {
  const result = await transitionSchool(req, res, {
    from: ['active', 'approved', 'suspended', 'pending'],
    to: 'archived',
    action: 'school.archived',
    reasonField: true,
  });
  if (!result.school) return;
  res.json({ ok: true });
});

router.get('/invitations', async (req, res) => {
  const rows = await db
    .prepare(
      `SELECT i.*,
        (SELECT a.id FROM school_applications a WHERE a.invitation_id = i.id ORDER BY a.created_at DESC LIMIT 1) AS application_id,
        (SELECT a.school_name FROM school_applications a WHERE a.invitation_id = i.id ORDER BY a.created_at DESC LIMIT 1) AS school_name,
        (SELECT a.status FROM school_applications a WHERE a.invitation_id = i.id ORDER BY a.created_at DESC LIMIT 1) AS application_status,
        (SELECT s.id FROM school_applications a JOIN schools s ON s.id = a.school_id WHERE a.invitation_id = i.id LIMIT 1) AS school_id
       FROM school_invitations i ORDER BY i.created_at DESC LIMIT 100`
    )
    .all();
  const current = now();
  const invitations = rows.map((row) => ({
    ...row,
    status: row.revoked_at
      ? 'revoked'
      : new Date(row.expires_at).getTime() < Date.now()
        ? 'expired'
        : row.uses >= row.max_uses
          ? 'used'
          : 'active',
  }));
  res.json({ invitations });
});

router.post('/invitations', requireAcademyPermission('invitations.manage'), async (req, res) => {
  const days = Math.max(
    1,
    Math.min(90, Number(req.body.expires_in_days) || Number((await getSetting('invitation_expiry_days')) || 14))
  );
  const maxUses = Math.max(1, Math.min(50, Number(req.body.max_uses) || 1));
  const note = clean(req.body.note, 300);
  const token = randomToken(24);
  const id = newId();
  const expires = new Date(Date.now() + days * 86400000).toISOString();
  await db.prepare(
    `INSERT INTO school_invitations (id, token_hash, token_hint, created_by, note, max_uses, uses, expires_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)`
  ).run(id, sha256(token), token.slice(0, 6), req.user.id, note || null, maxUses, expires, now());
  await audit(req, { action: 'invitation.created', entity: 'school_invitation', entityId: id, metadata: { days, maxUses, note } });
  res.status(201).json({
    invitation: { id, expires_at: expires, max_uses: maxUses, note, token_hint: token.slice(0, 6) },
    link: `${appUrl(req)}/register?invite=${token}`,
  });
});

router.post('/invitations/:id/revoke', requireAcademyPermission('invitations.manage'), async (req, res) => {
  const invitation = await db.prepare('SELECT * FROM school_invitations WHERE id = ?').get(req.params.id);
  if (!invitation) return bad(res, 404, 'Invitation not found.');
  if (invitation.revoked_at) return bad(res, 409, 'This invitation is already revoked.');
  await db.prepare('UPDATE school_invitations SET revoked_at = ? WHERE id = ?').run(now(), invitation.id);
  await audit(req, { action: 'invitation.revoked', entity: 'school_invitation', entityId: invitation.id });
  res.json({ ok: true });
});

router.get('/staff', requireAcademyPermission('staff.manage'), async (req, res) => {
  const staff = (await db
    .prepare(
      `SELECT id, email, full_name, role, status, permissions, last_login_at, created_at
       FROM users WHERE portal = 'academy' AND is_academy_owner = 0 ORDER BY created_at DESC`
    )
    .all())
    .map((row) => {
      let permissions = [];
      try {
        permissions = JSON.parse(row.permissions || '[]');
      } catch {
        permissions = [];
      }
      return { ...row, permissions };
    });
  const owner = await db.prepare('SELECT id, email, full_name, last_login_at FROM users WHERE is_academy_owner = 1').get();
  res.json({
    staff,
    owner: owner ? { ...owner, email: maskEmail(owner.email) } : null,
    available_permissions: Object.entries(ACADEMY_PERMISSION_LABELS).map(([key, label]) => ({ key, label })),
  });
});

router.post('/staff', requireAcademyOwner, ah(async (req, res) => {
  const missing = missingFields(req.body, ['email', 'full_name']);
  if (missing.length) return bad(res, 400, 'Enter the staff member’s name and email address.');
  const email = clean(req.body.email, 200).toLowerCase();
  if (!isEmail(email)) return bad(res, 400, 'Enter a valid email address.');
  const requested = Array.isArray(req.body.permissions) ? req.body.permissions : [];
  const permissions = requested.filter((p) => Object.prototype.hasOwnProperty.call(ACADEMY_PERMISSION_LABELS, p));
  if (!permissions.length) return bad(res, 400, 'Assign at least one permission to platform staff.');
  const existing = await db.prepare('SELECT id FROM users WHERE lower(email) = ?').get(email);
  if (existing) return bad(res, 409, 'An account already exists with this email address.');
  const id = newId();
  const token = randomToken(32);
  await db.prepare(
    `INSERT INTO users (id, email, full_name, portal, role, status, permissions, created_at, updated_at)
     VALUES (?, ?, ?, 'academy', 'academy_staff', 'invited', ?, ?, ?)`
  ).run(id, email, clean(req.body.full_name, 120), JSON.stringify(permissions), now(), now());
  await db.prepare(
    `INSERT INTO account_tokens (id, user_id, token_hash, purpose, expires_at, created_at)
     VALUES (?, ?, ?, 'activation', ?, ?)`
  ).run(newId(), id, sha256(token), new Date(Date.now() + 7 * 86400000).toISOString(), now());
  const link = `${appUrl(req)}/activate?token=${token}`;
  const mail = await sendMail({
    to: email,
    subject: 'You have been invited to CIRCA Academy',
    text: `You have been invited to CIRCA Academy platform staff. Activate your account within 7 days: ${link}`,
  });
  await audit(req, { action: 'academy_staff.created', entity: 'user', entityId: id, metadata: { email, permissions } });
  res.status(201).json({ id, activation_link: link, email_delivery: mail.status });
}));

router.patch('/staff/:id', requireAcademyOwner, async (req, res) => {
  const staff = await db.prepare("SELECT * FROM users WHERE id = ? AND portal = 'academy' AND is_academy_owner = 0").get(req.params.id);
  if (!staff) return bad(res, 404, 'Platform staff member not found.');
  const updates = [];
  const params = [];
  if (req.body.permissions !== undefined) {
    const requested = Array.isArray(req.body.permissions) ? req.body.permissions : [];
    const permissions = requested.filter((p) => Object.prototype.hasOwnProperty.call(ACADEMY_PERMISSION_LABELS, p));
    updates.push('permissions = ?');
    params.push(JSON.stringify(permissions));
  }
  if (req.body.status !== undefined) {
    const status = clean(req.body.status, 20);
    if (!['active', 'deactivated', 'suspended'].includes(status)) return bad(res, 400, 'Invalid status.');
    updates.push('status = ?');
    params.push(status);
    if (status !== 'active') await revokeUserSessions(staff.id);
  }
  if (!updates.length) return bad(res, 400, 'No changes supplied.');
  updates.push('updated_at = ?');
  params.push(now(), staff.id);
  await db.prepare(`UPDATE users SET ${updates.join(', ')} WHERE id = ?`).run(...params);
  await audit(req, { action: 'academy_staff.updated', entity: 'user', entityId: staff.id, metadata: { changes: Object.keys(req.body) } });
  res.json({ ok: true });
});

router.get('/audit', requireAcademyPermission('audit.read'), async (req, res) => {
  const result = await listAudit({
    schoolId: clean(req.query.school_id, 60) || undefined,
    actorId: clean(req.query.actor_id, 60) || undefined,
    action: clean(req.query.action, 80) || undefined,
    from: clean(req.query.from, 40) || undefined,
    to: clean(req.query.to, 40) || undefined,
    limit: req.query.limit,
    offset: req.query.offset,
  });
  res.json(result);
});

// SMTP settings live in their own endpoint and are never part of the general
// settings payload, so stored credentials cannot leak through it.
async function publicSettings() {
  const settings = await allSettings();
  for (const key of Object.keys(settings)) if (key.startsWith('mail_')) delete settings[key];
  return settings;
}

router.get('/settings', requireAcademyPermission('settings.manage'), async (req, res) => {
  const owner = await db.prepare('SELECT email FROM users WHERE is_academy_owner = 1').get();
  res.json({
    settings: await publicSettings(),
    academy_owner_email: owner ? maskEmail(owner.email) : null,
    email_service_configured: isConfigured(),
  });
});

router.put('/settings', requireAcademyPermission('settings.manage'), async (req, res) => {
  const allowed = {
    platform_name: (v) => clean(v, 80),
    platform_tagline: (v) => clean(v, 200),
    support_email: (v) => (isEmail(v) ? clean(v, 200).toLowerCase() : null),
    public_registration_enabled: (v) => (v === true || v === '1' || v === 'true' ? '1' : '0'),
    invitation_expiry_days: (v) => {
      const n = Number(v);
      return Number.isFinite(n) && n >= 1 && n <= 90 ? String(Math.round(n)) : null;
    },
    invitation_default_uses: (v) => {
      const n = Number(v);
      return Number.isFinite(n) && n >= 1 && n <= 50 ? String(Math.round(n)) : null;
    },
    session_hours: (v) => {
      const n = Number(v);
      return Number.isFinite(n) && n >= 1 && n <= 72 ? String(Math.round(n)) : null;
    },
    academy_2fa_required: (v) => (v === true || v === '1' || v === 'true' ? '1' : '0'),
    email_notifications_enabled: (v) => (v === true || v === '1' || v === 'true' ? '1' : '0'),
    password_min_length: (v) => {
      const n = Number(v);
      return Number.isFinite(n) && n >= 8 && n <= 32 ? String(Math.round(n)) : null;
    },
  };
  const changes = {};
  for (const [key, normalise] of Object.entries(allowed)) {
    if (req.body[key] === undefined) continue;
    const value = normalise(req.body[key]);
    if (value === null) return bad(res, 400, `Invalid value for ${key.replace(/_/g, ' ')}.`);
    await setSetting(key, value);
    changes[key] = value;
  }
  if (!Object.keys(changes).length) return bad(res, 400, 'No settings supplied.');
  await audit(req, { action: 'platform.settings.updated', entity: 'platform_settings', metadata: { changes } });
  res.json({ settings: await publicSettings() });
});

router.get('/email-settings', requireAcademyPermission('settings.manage'), async (req, res) => {
  res.json({
    config: publicMailConfig(),
    deliveries: await listDeliveries(20),
    summary: await deliverySummary(),
  });
});

router.put('/email-settings', requireAcademyPermission('settings.manage'), async (req, res) => {
  if (req.body.reset === true) {
    const config = await resetMailConfig();
    await audit(req, { action: 'platform.email_settings.reset', entity: 'platform_settings' });
    return res.json({ config });
  }
  let config;
  try {
    config = await saveMailConfig(req.body);
  } catch (err) {
    return bad(res, 400, err.message);
  }
  await audit(req, {
    action: 'platform.email_settings.updated',
    entity: 'platform_settings',
    metadata: { host: config.host, port: config.port, secure: config.secure, user: config.user, from: config.from },
  });
  res.json({ config });
});

router.post(
  '/email-settings/test',
  requireAcademyPermission('settings.manage'),
  ah(async (req, res) => {
    const owner = await db.prepare('SELECT email FROM users WHERE is_academy_owner = 1').get();
    const to = clean(req.body.to, 200).toLowerCase() || (owner ? String(owner.email).toLowerCase() : '');
    if (!isEmail(to)) return bad(res, 400, 'Enter a valid email address to send the test to.');
    const result = await sendTestEmail(to);
    await audit(req, { action: 'platform.email_settings.tested', entity: 'platform_settings', metadata: { to: maskEmail(to), status: result.status } });
    if (!result.delivered) {
      return res.status(502).json({
        error:
          result.reason === 'email_notifications_disabled'
            ? 'Email notifications are switched off in platform settings, so the test was not sent.'
            : result.reason === 'email_not_configured'
              ? 'No SMTP server is configured yet. Save your mail server details first.'
              : 'The mail server did not accept the test message.',
        code: 'EMAIL_TEST_FAILED',
        detail: result.error || result.reason || null,
        config: publicMailConfig(),
      });
    }
    res.json({ ok: true, to: maskEmail(to), status: result.status });
  })
);

router.get('/health', requireAcademyPermission('platform.health'), async (req, res) => {
  let database = 'operational';
  try {
    await db.prepare('SELECT 1').get();
  } catch {
    database = 'degraded';
    await addHealthEvent('database', 'degraded', 'Database health check failed');
  }
  const events = await db
    .prepare('SELECT * FROM platform_health_events ORDER BY created_at DESC LIMIT 20')
    .all();
  const notifications = await db
    .prepare('SELECT delivery_status, COUNT(*) AS c FROM notifications GROUP BY delivery_status')
    .all();
  res.json({
    checks: {
      database,
      email_service: isConfigured() ? 'operational' : 'not_configured',
      api_uptime_seconds: Math.round(process.uptime()),
      node_version: process.version,
    },
    notification_delivery: notifications,
    events,
  });
});

module.exports = router;
