'use strict';

const express = require('express');
const { db, now, newId } = require('../db');
const { requireAuth, requirePortal, requirePermission } = require('../auth');
const { audit } = require('../audit');
const { clean, missingFields, bad, paginate } = require('../lib/validate');

const router = express.Router();
// Health and discipline records are restricted to explicitly authorized school
// staff. Academy accounts have no access to this router at all.
router.use(requireAuth, requirePortal('school'));

const sid = (req) => req.user.school_id;

async function activeSchool(req, res, next) {
  const school = await db.prepare('SELECT * FROM schools WHERE id = ?').get(sid(req));
  if (!school) return bad(res, 404, 'School not found.');
  if (school.status !== 'active') {
    return res.status(403).json({ code: 'SCHOOL_INACTIVE', error: 'This school is not active on CIRCA.' });
  }
  next();
}
router.use(activeSchool);

router.get('/health/students', requirePermission('health.read'), async (req, res) => {
  const { page, limit, offset } = paginate(req.query);
  const search = clean(req.query.search, 120);
  const where = ["s.school_id = ?", "s.status = 'active'"];
  const params = [sid(req)];
  if (search) {
    where.push("(lower(s.first_name) LIKE lower(?) OR lower(s.last_name) LIKE lower(?) OR lower(s.student_code) LIKE lower(?) OR lower(COALESCE(s.sdms_id,'')) LIKE lower(?))");
    params.push(`%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`);
  }
  const clause = `WHERE ${where.join(' AND ')}`;
  const rows = await db
    .prepare(
      `SELECT s.id, s.student_code, s.sdms_id, s.first_name, s.last_name, c.name AS classroom_name,
        hr.id AS health_record_id, hr.blood_type, hr.allergies,
        (SELECT COUNT(*) FROM health_visits hv WHERE hv.student_id = s.id) AS visit_count,
        (SELECT MAX(visited_at) FROM health_visits hv WHERE hv.student_id = s.id) AS last_visit
       FROM students s LEFT JOIN classrooms c ON c.id = s.classroom_id
       LEFT JOIN health_records hr ON hr.student_id = s.id
       ${clause} ORDER BY s.last_name, s.first_name LIMIT ? OFFSET ?`
    )
    .all(...params, limit, offset);
  const total = (await db.prepare(`SELECT COUNT(*) AS c FROM students s ${clause}`).get(...params)).c;
  res.json({ students: rows, total, page, limit, can_write: req.user.role === 'health_officer' || req.user.role === 'school_owner' });
});

router.get('/health/students/:id', requirePermission('health.read'), async (req, res) => {
  const student = await db
    .prepare(
      `SELECT s.id, s.student_code, s.sdms_id, s.first_name, s.last_name, s.date_of_birth, s.gender, s.guardian_name, s.guardian_phone, c.name AS classroom_name
       FROM students s LEFT JOIN classrooms c ON c.id = s.classroom_id WHERE s.id = ? AND s.school_id = ?`
    )
    .get(req.params.id, sid(req));
  if (!student) return bad(res, 404, 'Student not found in this school.');
  const record = (await db.prepare('SELECT * FROM health_records WHERE student_id = ?').get(student.id)) || null;
  const visits = await db
    .prepare('SELECT * FROM health_visits WHERE student_id = ? ORDER BY visited_at DESC LIMIT 50')
    .all(student.id);
  await audit(req, { action: 'health.record.viewed', entity: 'student', entityId: student.id });
  res.json({ student, record, visits, can_write: req.user.role === 'health_officer' || req.user.role === 'school_owner' });
});

router.put('/health/students/:id/record', requirePermission('health.write'), async (req, res) => {
  const student = await db.prepare('SELECT id FROM students WHERE id = ? AND school_id = ?').get(req.params.id, sid(req));
  if (!student) return bad(res, 404, 'Student not found in this school.');
  const existing = await db.prepare('SELECT id FROM health_records WHERE student_id = ?').get(student.id);
  const values = [
    clean(req.body.blood_type, 10) || null,
    clean(req.body.allergies, 1000) || null,
    clean(req.body.conditions, 1000) || null,
    clean(req.body.medications, 1000) || null,
    clean(req.body.emergency_contact, 200) || null,
    clean(req.body.notes, 2000) || null,
    req.user.id,
    now(),
  ];
  if (existing) {
    await db.prepare(
      'UPDATE health_records SET blood_type = ?, allergies = ?, conditions = ?, medications = ?, emergency_contact = ?, notes = ?, updated_by = ?, updated_at = ? WHERE student_id = ?'
    ).run(...values, student.id);
  } else {
    await db.prepare(
      `INSERT INTO health_records (id, school_id, student_id, blood_type, allergies, conditions, medications, emergency_contact, notes, updated_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(newId(), sid(req), student.id, ...values.slice(0, 6), req.user.id, now(), now());
  }
  await audit(req, { action: 'health.record.updated', entity: 'student', entityId: student.id });
  res.json({ ok: true });
});

router.post('/health/students/:id/visits', requirePermission('health.write'), async (req, res) => {
  const student = await db.prepare('SELECT id FROM students WHERE id = ? AND school_id = ?').get(req.params.id, sid(req));
  if (!student) return bad(res, 404, 'Student not found in this school.');
  const missing = missingFields(req.body, ['reason']);
  if (missing.length) return bad(res, 400, 'Describe the reason for the health visit.');
  const id = newId();
  await db.prepare(
    `INSERT INTO health_visits (id, school_id, student_id, visited_at, reason, notes, follow_up, follow_up_date, recorded_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    sid(req),
    student.id,
    clean(req.body.visited_at, 40) || now(),
    clean(req.body.reason, 300),
    clean(req.body.notes, 2000) || null,
    clean(req.body.follow_up, 1000) || null,
    clean(req.body.follow_up_date, 20) || null,
    req.user.id,
    now()
  );
  await audit(req, { action: 'health.visit.recorded', entity: 'student', entityId: student.id });
  res.status(201).json({ id });
});

router.get('/discipline', requirePermission('discipline.read'), async (req, res) => {
  const { page, limit, offset } = paginate(req.query);
  const where = ['d.school_id = ?'];
  const params = [sid(req)];
  const status = clean(req.query.status, 20);
  if (status && ['open', 'resolved'].includes(status)) {
    where.push('d.status = ?');
    params.push(status);
  }
  const clause = `WHERE ${where.join(' AND ')}`;
  const rows = await db
    .prepare(
      `SELECT d.*, s.first_name, s.last_name, s.student_code, c.name AS classroom_name,
        (SELECT COUNT(*) FROM discipline_actions da WHERE da.record_id = d.id) AS action_count
       FROM discipline_records d JOIN students s ON s.id = d.student_id
       LEFT JOIN classrooms c ON c.id = s.classroom_id
       ${clause} ORDER BY d.occurred_at DESC LIMIT ? OFFSET ?`
    )
    .all(...params, limit, offset);
  const total = (await db.prepare(`SELECT COUNT(*) AS c FROM discipline_records d ${clause}`).get(...params)).c;
  res.json({ records: rows, total, page, limit });
});

router.post('/discipline', requirePermission('discipline.write'), async (req, res) => {
  const missing = missingFields(req.body, ['student_id', 'category', 'description']);
  if (missing.length) return bad(res, 400, 'Select a student and describe the incident.');
  const student = await db.prepare('SELECT id FROM students WHERE id = ? AND school_id = ?').get(clean(req.body.student_id, 60), sid(req));
  if (!student) return bad(res, 404, 'Student not found in this school.');
  const severity = clean(req.body.severity, 20) || 'minor';
  if (!['minor', 'moderate', 'serious'].includes(severity)) return bad(res, 400, 'Select a valid severity.');
  const id = newId();
  await db.prepare(
    `INSERT INTO discipline_records (id, school_id, student_id, occurred_at, category, description, severity, reported_by, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    sid(req),
    student.id,
    clean(req.body.occurred_at, 40) || now(),
    clean(req.body.category, 100),
    clean(req.body.description, 3000),
    severity,
    req.user.id,
    now(),
    now()
  );
  await audit(req, { action: 'discipline.record.created', entity: 'student', entityId: student.id, metadata: { severity } });
  res.status(201).json({ id });
});

router.get('/discipline/:id', requirePermission('discipline.read'), async (req, res) => {
  const record = await db
    .prepare(
      `SELECT d.*, s.first_name, s.last_name, s.student_code FROM discipline_records d
       JOIN students s ON s.id = d.student_id WHERE d.id = ? AND d.school_id = ?`
    )
    .get(req.params.id, sid(req));
  if (!record) return bad(res, 404, 'Discipline record not found in this school.');
  const actions = await db
    .prepare('SELECT da.*, u.full_name AS recorded_by_name FROM discipline_actions da LEFT JOIN users u ON u.id = da.recorded_by WHERE da.record_id = ? ORDER BY da.created_at')
    .all(record.id);
  await audit(req, { action: 'discipline.record.viewed', entity: 'discipline_record', entityId: record.id });
  res.json({ record, actions });
});

router.post('/discipline/:id/actions', requirePermission('discipline.write'), async (req, res) => {
  const record = await db.prepare('SELECT * FROM discipline_records WHERE id = ? AND school_id = ?').get(req.params.id, sid(req));
  if (!record) return bad(res, 404, 'Discipline record not found in this school.');
  const missing = missingFields(req.body, ['action']);
  if (missing.length) return bad(res, 400, 'Describe the action taken.');
  const id = newId();
  await db.prepare(
    'INSERT INTO discipline_actions (id, school_id, record_id, action, notes, follow_up_date, recorded_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  ).run(
    id,
    sid(req),
    record.id,
    clean(req.body.action, 300),
    clean(req.body.notes, 2000) || null,
    clean(req.body.follow_up_date, 20) || null,
    req.user.id,
    now()
  );
  if (req.body.resolve === true) {
    await db.prepare("UPDATE discipline_records SET status = 'resolved', updated_at = ? WHERE id = ?").run(now(), record.id);
  }
  await audit(req, { action: 'discipline.action.recorded', entity: 'discipline_record', entityId: record.id });
  res.status(201).json({ id });
});

router.post('/discipline/:id/status', requirePermission('discipline.write'), async (req, res) => {
  const record = await db.prepare('SELECT * FROM discipline_records WHERE id = ? AND school_id = ?').get(req.params.id, sid(req));
  if (!record) return bad(res, 404, 'Discipline record not found in this school.');
  const status = clean(req.body.status, 20);
  if (!['open', 'resolved'].includes(status)) return bad(res, 400, 'Select a valid status.');
  await db.prepare('UPDATE discipline_records SET status = ?, updated_at = ? WHERE id = ?').run(status, now(), record.id);
  await audit(req, { action: 'discipline.record.status_changed', entity: 'discipline_record', entityId: record.id, metadata: { status } });
  res.json({ ok: true });
});

module.exports = router;