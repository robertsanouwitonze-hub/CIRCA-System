'use strict';

const express = require('express');
const { db, now, newId } = require('../db');
const { requireAuth, requirePortal } = require('../auth');
const { notify } = require('../mail');
const { notifySchoolOwner } = require('../lib/notify');
const { audit } = require('../audit');
const { clean, missingFields, bad, isIsoDate } = require('../lib/validate');

const PERMISSION_TYPES = ['absence', 'early_leave', 'medical', 'family', 'other'];

const router = express.Router();
router.use(requireAuth, requirePortal('parent'));

const sid = (req) => req.user.school_id;

async function linkedChild(req, studentId) {
  return db
    .prepare(
      `SELECT s.*, c.name AS classroom_name, ps.relationship
       FROM parent_student ps JOIN students s ON s.id = ps.student_id
       LEFT JOIN classrooms c ON c.id = s.classroom_id
       WHERE ps.parent_user_id = ? AND ps.student_id = ? AND ps.verified = 1 AND s.school_id = ?`
    )
    .get(req.user.id, studentId, sid(req));
}

router.get('/overview', async (req, res) => {
  const children = await db
    .prepare(
      `SELECT s.id, s.student_code, s.first_name, s.last_name, s.status, c.name AS classroom_name, ps.relationship
       FROM parent_student ps JOIN students s ON s.id = ps.student_id
       LEFT JOIN classrooms c ON c.id = s.classroom_id
       WHERE ps.parent_user_id = ? AND ps.verified = 1 ORDER BY s.first_name`
    )
    .all(req.user.id);
  const attendance = children.length
    ? await db
        .prepare(
          `SELECT a.status, COUNT(*) AS c FROM attendance a WHERE a.student_id IN (${children.map(() => '?').join(',')})
           AND a.date >= ? GROUP BY a.status`
        )
        .all(...children.map((c) => c.id), new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10))
    : [];
  const announcements = await db
    .prepare(
      `SELECT id, title, body, author_name, created_at FROM announcements
       WHERE (school_id = ? OR school_id IS NULL) AND audience IN ('all','parents')
       ORDER BY created_at DESC LIMIT 5`
    )
    .all(sid(req));
  const pendingPermissions = children.length
    ? await db
        .prepare(
          `SELECT pr.*, s.first_name, s.last_name FROM permission_requests pr JOIN students s ON s.id = pr.student_id
           WHERE pr.requested_by = ? AND pr.status = 'pending' ORDER BY pr.created_at DESC LIMIT 5`
        )
        .all(req.user.id)
    : [];
  const unread = (await db
    .prepare('SELECT COUNT(*) AS c FROM notifications WHERE user_id = ? AND read_at IS NULL')
    .get(req.user.id)).c;
  res.json({ children, attendance_last_30_days: attendance, announcements, pending_permissions: pendingPermissions, unread_notifications: unread });
});

router.get('/children', async (req, res) => {
  const children = await db
    .prepare(
      `SELECT s.id, s.student_code, s.sdms_id, s.first_name, s.last_name, s.gender, s.date_of_birth, s.status,
        c.name AS classroom_name, ps.relationship, ps.verified
       FROM parent_student ps JOIN students s ON s.id = ps.student_id
       LEFT JOIN classrooms c ON c.id = s.classroom_id
       WHERE ps.parent_user_id = ? AND ps.verified = 1 ORDER BY s.first_name`
    )
    .all(req.user.id);
  res.json({ children });
});

router.get('/children/:id', async (req, res) => {
  const child = await linkedChild(req, req.params.id);
  if (!child) return bad(res, 404, 'This student is not linked to your account.');
  const attendance = await db
    .prepare('SELECT status, COUNT(*) AS c FROM attendance WHERE student_id = ? AND date >= ? GROUP BY status')
    .all(child.id, new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10));
  const recentAttendance = await db
    .prepare('SELECT date, status, note FROM attendance WHERE student_id = ? ORDER BY date DESC LIMIT 15')
    .all(child.id);
  const academics = await db
    .prepare('SELECT subject_name, term, score, grade, remarks, created_at FROM academic_records WHERE student_id = ? ORDER BY created_at DESC LIMIT 30')
    .all(child.id);
  const permissions = await db
    .prepare('SELECT * FROM permission_requests WHERE student_id = ? ORDER BY created_at DESC LIMIT 15')
    .all(child.id);
  const announcements = await db
    .prepare(
      `SELECT id, title, body, author_name, created_at FROM announcements
       WHERE (school_id = ? OR school_id IS NULL) AND audience IN ('all','parents') ORDER BY created_at DESC LIMIT 10`
    )
    .all(sid(req));
  await audit(req, { action: 'parent.child.viewed', entity: 'student', entityId: child.id });
  res.json({
    student: {
      id: child.id,
      student_code: child.student_code,
      sdms_id: child.sdms_id,
      first_name: child.first_name,
      last_name: child.last_name,
      gender: child.gender,
      date_of_birth: child.date_of_birth,
      classroom_name: child.classroom_name,
      status: child.status,
      relationship: child.relationship,
    },
    attendance_last_30_days: attendance,
    recent_attendance: recentAttendance,
    academics,
    permissions,
    announcements,
  });
});

router.get('/children/:id/attendance', async (req, res) => {
  const child = await linkedChild(req, req.params.id);
  if (!child) return bad(res, 404, 'This student is not linked to your account.');
  const from = clean(req.query.from, 20);
  if (from && !isIsoDate(from)) return bad(res, 400, 'Select a valid date.');
  const rows = await db
    .prepare('SELECT date, status, note FROM attendance WHERE student_id = ? AND date >= ? ORDER BY date DESC LIMIT 120')
    .all(child.id, from || '0000-01-01');
  res.json({ student: { id: child.id, first_name: child.first_name, last_name: child.last_name }, attendance: rows });
});

router.patch('/profile', async (req, res) => {
  const updates = [];
  const params = [];
  if (req.body.full_name !== undefined) {
    const name = clean(req.body.full_name, 120);
    if (!name) return bad(res, 400, 'Your name cannot be empty.');
    updates.push('full_name = ?');
    params.push(name);
  }
  if (req.body.phone !== undefined) {
    const phone = clean(req.body.phone, 40);
    if (phone && !/^[+0-9()\-\s]{7,20}$/.test(phone)) return bad(res, 400, 'Enter a valid phone number.');
    updates.push('phone = ?');
    params.push(phone || null);
  }
  if (!updates.length) return bad(res, 400, 'No changes supplied.');
  updates.push('updated_at = ?');
  params.push(now(), req.user.id);
  await db.prepare(`UPDATE users SET ${updates.join(', ')} WHERE id = ?`).run(...params);
  await audit(req, { action: 'parent.profile.updated', entity: 'user', entityId: req.user.id });
  res.json({ ok: true });
});

router.get('/announcements', async (req, res) => {
  const announcements = await db
    .prepare(
      `SELECT a.*, s.name AS school_name FROM announcements a LEFT JOIN schools s ON s.id = a.school_id
       WHERE (a.school_id = ? OR a.school_id IS NULL) AND a.audience IN ('all','parents')
       ORDER BY a.created_at DESC LIMIT 50`
    )
    .all(sid(req));
  res.json({ announcements });
});

router.get('/permissions', async (req, res) => {
  const rows = await db
    .prepare(
      `SELECT pr.*, s.first_name, s.last_name, s.student_code, du.full_name AS decided_by_name
       FROM permission_requests pr JOIN students s ON s.id = pr.student_id
       LEFT JOIN users du ON du.id = pr.decided_by
       WHERE pr.requested_by = ? ORDER BY pr.created_at DESC LIMIT 100`
    )
    .all(req.user.id);
  res.json({ permissions: rows, types: PERMISSION_TYPES });
});

router.post('/permissions', async (req, res) => {
  const missing = missingFields(req.body, ['student_id', 'type', 'reason', 'start_date', 'end_date']);
  if (missing.length) return bad(res, 400, 'Complete the child, type, reason and dates.');
  const child = await linkedChild(req, clean(req.body.student_id, 60));
  if (!child) return bad(res, 404, 'This student is not linked to your account.');
  const type = clean(req.body.type, 40);
  if (!PERMISSION_TYPES.includes(type)) return bad(res, 400, 'Select a valid permission type.');
  const start = clean(req.body.start_date, 20);
  const end = clean(req.body.end_date, 20);
  if (!isIsoDate(start) || !isIsoDate(end)) return bad(res, 400, 'Select valid start and end dates.');
  if (end < start) return bad(res, 400, 'The end date cannot be before the start date.');
  const id = newId();
  await db.prepare(
    `INSERT INTO permission_requests (id, school_id, student_id, type, reason, start_date, end_date, status, requested_by, requested_by_role, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?, 'parent', ?, ?)`
  ).run(id, sid(req), child.id, type, clean(req.body.reason, 2000), start, end, req.user.id, now(), now());
  await audit(req, { action: 'permission.requested', entity: 'permission_request', entityId: id, metadata: { student_id: child.id, type } });
  notifySchoolOwner(sid(req), {
    type: 'permission_requested',
    title: 'New permission request',
    body: `${req.user.full_name} requested ${type.replace(/_/g, ' ')} for ${child.first_name} ${child.last_name}.`,
    link: '/permissions',
  }).catch(() => {});
  notify({
    userId: req.user.id,
    schoolId: sid(req),
    type: 'permission_requested',
    title: 'Permission request submitted',
    body: `Your request for ${child.first_name} ${child.last_name} is awaiting review.`,
    link: '/permissions',
  }).catch(() => {});
  res.status(201).json({ id });
});

router.post('/permissions/:id/cancel', async (req, res) => {
  const request = await db
    .prepare('SELECT * FROM permission_requests WHERE id = ? AND school_id = ? AND requested_by = ?')
    .get(req.params.id, sid(req), req.user.id);
  if (!request) return bad(res, 404, 'Permission request not found.');
  if (request.status !== 'pending') return bad(res, 409, 'Only pending requests can be cancelled.');
  await db.prepare("UPDATE permission_requests SET status = 'cancelled', updated_at = ? WHERE id = ?").run(now(), request.id);
  await audit(req, { action: 'permission.cancelled', entity: 'permission_request', entityId: request.id });
  res.json({ ok: true });
});

module.exports = router;