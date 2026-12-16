'use strict';

const express = require('express');
const { db, now, newId } = require('../db');
const { requireAuth, requirePortal, requirePermission, hasPermission, SCHOOL_ROLE_LABELS } = require('../auth');
const { notify } = require('../mail');
const { audit } = require('../audit');
const { clean, missingFields, bad, paginate } = require('../lib/validate');

const router = express.Router();
router.use(requireAuth, requirePortal('school'));

const sid = (req) => req.user.school_id;
const PERMISSION_TYPES = ['absence', 'early_leave', 'medical', 'family', 'other'];

async function activeSchool(req, res, next) {
  const school = await db.prepare('SELECT * FROM schools WHERE id = ?').get(sid(req));
  if (!school) return bad(res, 404, 'School not found.');
  if (school.status !== 'active') {
    return res.status(403).json({ code: 'SCHOOL_INACTIVE', error: 'This school is not active on CIRCA.' });
  }
  next();
}
router.use(activeSchool);

router.get('/', requirePermission('permissions.read'), async (req, res) => {
  const { page, limit, offset } = paginate(req.query);
  const where = ['pr.school_id = ?'];
  const params = [sid(req)];
  const status = clean(req.query.status, 20);
  if (status && ['pending', 'approved', 'rejected', 'cancelled'].includes(status)) {
    where.push('pr.status = ?');
    params.push(status);
  }
  const studentId = clean(req.query.student_id, 60);
  if (studentId) {
    where.push('pr.student_id = ?');
    params.push(studentId);
  }
  const clause = `WHERE ${where.join(' AND ')}`;
  const rows = await db
    .prepare(
      `SELECT pr.*, s.first_name, s.last_name, s.student_code, c.name AS classroom_name,
        ru.full_name AS requested_by_name, du.full_name AS decided_by_name
       FROM permission_requests pr JOIN students s ON s.id = pr.student_id
       LEFT JOIN classrooms c ON c.id = s.classroom_id
       LEFT JOIN users ru ON ru.id = pr.requested_by
       LEFT JOIN users du ON du.id = pr.decided_by
       ${clause} ORDER BY pr.created_at DESC LIMIT ? OFFSET ?`
    )
    .all(...params, limit, offset);
  const total = (await db.prepare(`SELECT COUNT(*) AS c FROM permission_requests pr ${clause}`).get(...params)).c;
  res.json({ permissions: rows, total, page, limit, can_decide: hasPermission(req.user, 'permissions.decide') });
});

router.post('/', async (req, res) => {
  const missing = missingFields(req.body, ['student_id', 'type', 'reason', 'start_date', 'end_date']);
  if (missing.length) return bad(res, 400, 'Complete the student, type, reason and dates.');
  const student = await db.prepare('SELECT * FROM students WHERE id = ? AND school_id = ?').get(clean(req.body.student_id, 60), sid(req));
  if (!student) return bad(res, 404, 'Student not found in this school.');
  const type = clean(req.body.type, 40);
  if (!PERMISSION_TYPES.includes(type)) return bad(res, 400, 'Select a valid permission type.');
  const start = clean(req.body.start_date, 20);
  const end = clean(req.body.end_date, 20);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || !/^\d{4}-\d{2}-\d{2}$/.test(end)) {
    return bad(res, 400, 'Select valid start and end dates.');
  }
  if (end < start) return bad(res, 400, 'The end date cannot be before the start date.');
  if (!hasPermission(req.user, 'permissions.read') && req.user.role !== 'school_owner') {
    return bad(res, 403, 'You do not have permission to request permissions for this student.');
  }
  const id = newId();
  await db.prepare(
    `INSERT INTO permission_requests (id, school_id, student_id, type, reason, start_date, end_date, status, requested_by, requested_by_role, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?)`
  ).run(id, sid(req), student.id, type, clean(req.body.reason, 2000), start, end, req.user.id, req.user.role, now(), now());
  await audit(req, { action: 'permission.requested', entity: 'permission_request', entityId: id, metadata: { student_id: student.id, type } });
  notify({
    userId: req.user.id,
    schoolId: sid(req),
    type: 'permission_requested',
    title: 'Permission request submitted',
    body: `Your request for ${student.first_name} ${student.last_name} is awaiting review.`,
    link: '/permissions',
  }).catch(() => {});
  res.status(201).json({ id });
});

router.post('/:id/decide', requirePermission('permissions.decide'), async (req, res) => {
  const request = await db
    .prepare('SELECT pr.*, s.first_name, s.last_name FROM permission_requests pr JOIN students s ON s.id = pr.student_id WHERE pr.id = ? AND pr.school_id = ?')
    .get(req.params.id, sid(req));
  if (!request) return bad(res, 404, 'Permission request not found in this school.');
  if (request.status !== 'pending') return bad(res, 409, 'This request has already been decided.');
  const decision = clean(req.body.decision, 20);
  if (!['approved', 'rejected'].includes(decision)) return bad(res, 400, 'Select approve or reject.');
  await db.prepare(
    'UPDATE permission_requests SET status = ?, decided_by = ?, decided_at = ?, decision_note = ?, updated_at = ? WHERE id = ?'
  ).run(decision, req.user.id, now(), clean(req.body.note, 1000) || null, now(), request.id);
  await audit(req, {
    action: `permission.${decision}`,
    entity: 'permission_request',
    entityId: request.id,
    metadata: { student_id: request.student_id, requester: request.requested_by },
  });
  notify({
    userId: request.requested_by,
    schoolId: sid(req),
    type: 'permission_decision',
    title: `Permission ${decision}`,
    body: `Your permission request for ${request.first_name} ${request.last_name} was ${decision}.`,
    link: '/permissions',
  }).catch(() => {});
  res.json({ ok: true });
});

router.post('/:id/cancel', async (req, res) => {
  const request = await db.prepare('SELECT * FROM permission_requests WHERE id = ? AND school_id = ?').get(req.params.id, sid(req));
  if (!request) return bad(res, 404, 'Permission request not found in this school.');
  if (request.status !== 'pending') return bad(res, 409, 'Only pending requests can be cancelled.');
  if (request.requested_by !== req.user.id && req.user.role !== 'school_owner') {
    return bad(res, 403, 'You can only cancel your own requests.');
  }
  await db.prepare("UPDATE permission_requests SET status = 'cancelled', updated_at = ? WHERE id = ?").run(now(), request.id);
  await audit(req, { action: 'permission.cancelled', entity: 'permission_request', entityId: request.id });
  res.json({ ok: true });
});

router.get('/types', (req, res) => {
  res.json({
    types: [
      { value: 'absence', label: 'Absence' },
      { value: 'early_leave', label: 'Early leave' },
      { value: 'medical', label: 'Medical appointment' },
      { value: 'family', label: 'Family matter' },
      { value: 'other', label: 'Other' },
    ],
    roles: SCHOOL_ROLE_LABELS,
  });
});

module.exports = router;