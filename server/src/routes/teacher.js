'use strict';

const express = require('express');
const { db, now, newId } = require('../db');
const { requireAuth, requirePortal, requirePermission, hasPermission } = require('../auth');
const { audit } = require('../audit');
const { clean, missingFields, bad, isIsoDate } = require('../lib/validate');

const router = express.Router();
router.use(requireAuth, requirePortal('school'));

const sid = (req) => req.user.school_id;
const today = () => new Date().toISOString().slice(0, 10);

async function activeSchool(req, res, next) {
  const school = await db.prepare('SELECT * FROM schools WHERE id = ?').get(sid(req));
  if (!school) return bad(res, 404, 'School not found.');
  if (school.status !== 'active') {
    return res.status(403).json({ code: 'SCHOOL_INACTIVE', error: 'This school is not active on CIRCA.' });
  }
  next();
}
router.use(activeSchool);

function isTeacherOf(req, classroom) {
  return classroom && classroom.teacher_user_id === req.user.id;
}

function canAccessClassroom(req, classroom) {
  if (!classroom || classroom.school_id !== sid(req)) return false;
  if (hasPermission(req.user, 'classrooms.manage') || hasPermission(req.user, 'students.write')) return true;
  return isTeacherOf(req, classroom);
}

async function assignedClassrooms(req) {
  if (req.user.role === 'teacher') {
    return db
      .prepare(
        `SELECT c.*, (SELECT COUNT(*) FROM students s WHERE s.classroom_id = c.id AND s.status = 'active') AS student_count
         FROM classrooms c WHERE c.school_id = ? AND c.teacher_user_id = ? ORDER BY c.name`
      )
      .all(sid(req), req.user.id);
  }
  return db
    .prepare(
      `SELECT c.*, t.full_name AS teacher_name,
        (SELECT COUNT(*) FROM students s WHERE s.classroom_id = c.id AND s.status = 'active') AS student_count
       FROM classrooms c LEFT JOIN users t ON t.id = c.teacher_user_id WHERE c.school_id = ? ORDER BY c.name`
    )
    .all(sid(req));
}

router.get('/overview', async (req, res) => {
  const rooms = await assignedClassrooms(req);
  const roomIds = rooms.map((r) => r.id);
  const placeholders = roomIds.map(() => '?').join(',') || "''";
  const students = roomIds.length
    ? (await db.prepare(`SELECT COUNT(*) AS c FROM students WHERE classroom_id IN (${placeholders}) AND status = 'active'`).get(...roomIds)).c
    : 0;
  const recorded = roomIds.length
    ? (await db
        .prepare(`SELECT COUNT(*) AS c FROM attendance WHERE classroom_id IN (${placeholders}) AND date = ?`)
        .get(...roomIds, today())).c
    : 0;
  const announcements = await db
    .prepare(
      `SELECT id, title, body, audience, author_name, created_at FROM announcements
       WHERE (school_id = ? OR school_id IS NULL) AND audience IN ('all','staff','teachers') ORDER BY created_at DESC LIMIT 5`
    )
    .all(sid(req));
  const approvedPermissions = roomIds.length
    ? await db
        .prepare(
          `SELECT pr.*, s.first_name, s.last_name FROM permission_requests pr JOIN students s ON s.id = pr.student_id
           WHERE pr.status = 'approved' AND s.classroom_id IN (${placeholders})
           ORDER BY pr.start_date DESC LIMIT 5`
        )
        .all(...roomIds)
    : [];
  res.json({
    user: { full_name: req.user.full_name, role: req.user.role },
    classrooms: rooms,
    counts: { classrooms: rooms.length, students, attendance_recorded_today: recorded },
    announcements,
    approved_permissions: approvedPermissions,
    today: today(),
  });
});

router.get('/classrooms', requirePermission('attendance.read'), async (req, res) => {
  res.json({ classrooms: await assignedClassrooms(req) });
});

router.get('/classrooms/:id/students', requirePermission('attendance.read'), async (req, res) => {
  const classroom = await db.prepare('SELECT * FROM classrooms WHERE id = ? AND school_id = ?').get(req.params.id, sid(req));
  if (!classroom) return bad(res, 404, 'Classroom not found in this school.');
  if (!canAccessClassroom(req, classroom)) {
    return bad(res, 403, 'You are not assigned to this classroom.');
  }
  const students = await db
    .prepare(
      `SELECT id, student_code, sdms_id, first_name, last_name, gender, status FROM students
       WHERE classroom_id = ? AND school_id = ? AND status = 'active' ORDER BY last_name, first_name`
    )
    .all(classroom.id, sid(req));
  res.json({ classroom, students });
});

router.get('/attendance', requirePermission('attendance.read'), async (req, res) => {
  const classroomId = clean(req.query.classroom_id, 60);
  const date = clean(req.query.date, 20) || today();
  if (!isIsoDate(date)) return bad(res, 400, 'Select a valid date.');
  const classroom = await db.prepare('SELECT * FROM classrooms WHERE id = ? AND school_id = ?').get(classroomId, sid(req));
  if (!classroom) return bad(res, 404, 'Classroom not found in this school.');
  if (!canAccessClassroom(req, classroom)) return bad(res, 403, 'You are not assigned to this classroom.');
  const students = await db
    .prepare(
      `SELECT s.id, s.student_code, s.first_name, s.last_name, a.status, a.note
       FROM students s LEFT JOIN attendance a ON a.student_id = s.id AND a.date = ?
       WHERE s.classroom_id = ? AND s.status = 'active' ORDER BY s.last_name, s.first_name`
    )
    .all(date, classroom.id);
  res.json({ classroom, date, students, can_write: hasPermission(req.user, 'attendance.write') });
});

router.post('/attendance', requirePermission('attendance.write'), async (req, res) => {
  const classroomId = clean(req.body.classroom_id, 60);
  const date = clean(req.body.date, 20) || today();
  if (!isIsoDate(date)) return bad(res, 400, 'Select a valid date.');
  const entries = Array.isArray(req.body.entries) ? req.body.entries : [];
  if (!entries.length) return bad(res, 400, 'No attendance entries supplied.');
  const classroom = await db.prepare('SELECT * FROM classrooms WHERE id = ? AND school_id = ?').get(classroomId, sid(req));
  if (!classroom) return bad(res, 404, 'Classroom not found in this school.');
  if (!canAccessClassroom(req, classroom)) return bad(res, 403, 'You are not assigned to this classroom.');
  const validStudents = new Set(
    (await db.prepare('SELECT id FROM students WHERE classroom_id = ? AND school_id = ?').all(classroom.id, sid(req))).map((r) => r.id)
  );
  let saved = 0;
  const errors = [];
  await db.transaction(async (tx) => {
    const upsert = tx.prepare(
      `INSERT INTO attendance (id, school_id, student_id, classroom_id, date, status, note, recorded_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(student_id, date) DO UPDATE SET status = excluded.status, note = excluded.note,
         classroom_id = excluded.classroom_id, recorded_by = excluded.recorded_by, updated_at = excluded.updated_at`
    );
    for (const entry of entries) {
      const studentId = clean(entry.student_id, 60);
      const status = clean(entry.status, 12);
      if (!validStudents.has(studentId)) {
        errors.push({ student_id: studentId, error: 'Student is not in this classroom.' });
        continue;
      }
      if (!['present', 'absent', 'late', 'excused'].includes(status)) {
        errors.push({ student_id: studentId, error: 'Invalid attendance status.' });
        continue;
      }
      await upsert.run(newId(), sid(req), studentId, classroom.id, date, status, clean(entry.note, 300) || null, req.user.id, now(), now());
      saved += 1;
    }
  });
  await audit(req, { action: 'attendance.recorded', entity: 'classroom', entityId: classroom.id, metadata: { date, saved, errors: errors.length } });
  res.json({ saved, errors, date });
});

router.get('/academics', requirePermission('academics.read'), async (req, res) => {
  const studentId = clean(req.query.student_id, 60);
  if (studentId) {
    const student = await db.prepare('SELECT id FROM students WHERE id = ? AND school_id = ?').get(studentId, sid(req));
    if (!student) return bad(res, 404, 'Student not found in this school.');
    return res.json({
      records: await db.prepare('SELECT * FROM academic_records WHERE student_id = ? ORDER BY created_at DESC').all(studentId),
    });
  }
  const classroomId = clean(req.query.classroom_id, 60);
  if (!classroomId) return bad(res, 400, 'Select a classroom.');
  const classroom = await db.prepare('SELECT * FROM classrooms WHERE id = ? AND school_id = ?').get(classroomId, sid(req));
  if (!classroom) return bad(res, 404, 'Classroom not found in this school.');
  if (!canAccessClassroom(req, classroom)) return bad(res, 403, 'You are not assigned to this classroom.');
  const records = await db
    .prepare(
      `SELECT ar.*, s.first_name, s.last_name, s.student_code FROM academic_records ar
       JOIN students s ON s.id = ar.student_id WHERE s.classroom_id = ? ORDER BY ar.created_at DESC LIMIT 100`
    )
    .all(classroom.id);
  res.json({ records, can_write: hasPermission(req.user, 'academics.write') });
});

router.post('/academics', requirePermission('academics.write'), async (req, res) => {
  const missing = missingFields(req.body, ['student_id', 'subject_name', 'term']);
  if (missing.length) return bad(res, 400, 'Select a student, subject and term.');
  const student = await db.prepare('SELECT * FROM students WHERE id = ? AND school_id = ?').get(clean(req.body.student_id, 60), sid(req));
  if (!student) return bad(res, 404, 'Student not found in this school.');
  const score = req.body.score === undefined || req.body.score === '' ? null : Number(req.body.score);
  if (score !== null && (!Number.isFinite(score) || score < 0 || score > 100)) {
    return bad(res, 400, 'Score must be between 0 and 100.');
  }
  const id = newId();
  await db.prepare(
    `INSERT INTO academic_records (id, school_id, student_id, subject_name, term, score, grade, remarks, recorded_by, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    sid(req),
    student.id,
    clean(req.body.subject_name, 100),
    clean(req.body.term, 40),
    score,
    clean(req.body.grade, 10) || null,
    clean(req.body.remarks, 500) || null,
    req.user.id,
    now(),
    now()
  );
  await audit(req, { action: 'academic.recorded', entity: 'student', entityId: student.id, metadata: { subject: clean(req.body.subject_name, 100) } });
  res.status(201).json({ id });
});

module.exports = router;