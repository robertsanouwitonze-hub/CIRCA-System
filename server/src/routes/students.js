'use strict';

const express = require('express');
const XLSX = require('xlsx');
const { db, now, newId } = require('../db');
const {
  requireAuth,
  requirePortal,
  requirePermission,
  hasPermission,
  randomToken,
  sha256,
} = require('../auth');
const { sendMail } = require('../mail');
const { audit } = require('../audit');
const { clean, isEmail, missingFields, bad, paginate, appUrl } = require('../lib/validate');

const router = express.Router();
const ah = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

router.use(requireAuth, requirePortal('school'));

const sid = (req) => req.user.school_id;
const REQUIRED_HEADERS = ['Student ID', 'First name', 'Last name'];
const OPTIONAL_HEADERS = {
  class: 'Class / grade',
  parent_name: 'Parent / guardian name',
  parent_phone: 'Parent / guardian phone',
};
const STUDENT_STATUSES = ['active', 'inactive', 'graduated', 'transferred'];

async function activeSchool(req, res, next) {
  const school = await db.prepare('SELECT * FROM schools WHERE id = ?').get(sid(req));
  if (!school) return bad(res, 404, 'School not found.');
  if (school.status !== 'active') {
    return res.status(403).json({ code: 'SCHOOL_INACTIVE', error: 'This school is not active on CIRCA.' });
  }
  next();
}
router.use(activeSchool);

function classrooms(req) {
  return db.prepare('SELECT id, name FROM classrooms WHERE school_id = ? ORDER BY name').all(sid(req));
}

function canReadStudents(req) {
  return hasPermission(req.user, 'students.read') || hasPermission(req.user, 'students.read.basic');
}

function studentBasic(row) {
  return {
    id: row.id,
    student_code: row.student_code,
    sdms_id: row.sdms_id,
    first_name: row.first_name,
    last_name: row.last_name,
    gender: row.gender,
    date_of_birth: row.date_of_birth,
    classroom_id: row.classroom_id,
    classroom_name: row.classroom_name || null,
    status: row.status,
    guardian_name: row.guardian_name,
    guardian_phone: row.guardian_phone,
    created_at: row.created_at,
  };
}

router.get('/', requirePermission('students.read.basic'), async (req, res) => {
  const { page, limit, offset } = paginate(req.query);
  const where = ['s.school_id = ?'];
  const params = [sid(req)];
  const search = clean(req.query.search, 120);
  if (search) {
    where.push('(lower(s.first_name) LIKE lower(?) OR lower(s.last_name) LIKE lower(?) OR lower(s.student_code) LIKE lower(?) OR lower(COALESCE(s.sdms_id,\'\')) LIKE lower(?))');
    params.push(`%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`);
  }
  const classroomId = clean(req.query.classroom_id, 60);
  if (classroomId) {
    where.push('s.classroom_id = ?');
    params.push(classroomId);
  }
  const status = clean(req.query.status, 20);
  if (status && STUDENT_STATUSES.includes(status)) {
    where.push('s.status = ?');
    params.push(status);
  }
  const clause = `WHERE ${where.join(' AND ')}`;
  const rows = await db
    .prepare(
      `SELECT s.*, c.name AS classroom_name FROM students s LEFT JOIN classrooms c ON c.id = s.classroom_id
       ${clause} ORDER BY s.last_name, s.first_name LIMIT ? OFFSET ?`
    )
    .all(...params, limit, offset);
  const total = (await db.prepare(`SELECT COUNT(*) AS c FROM students s ${clause}`).get(...params)).c;
  res.json({
    students: rows.map(studentBasic),
    total,
    page,
    limit,
    classrooms: await classrooms(req),
    can_manage: hasPermission(req.user, 'students.write'),
  });
});

router.get('/lookup', requirePermission('students.read.basic'), async (req, res) => {
  const q = clean(req.query.q, 60);
  if (q.length < 4) return bad(res, 400, 'Enter at least 4 characters of the student ID, SDMS number or name.');
  const rows = await db
    .prepare(
      `SELECT s.*, c.name AS classroom_name FROM students s LEFT JOIN classrooms c ON c.id = s.classroom_id
       WHERE s.school_id = ? AND (s.student_code = ? OR s.sdms_id = ? OR lower(s.first_name || ' ' || s.last_name) LIKE lower(?))
       ORDER BY s.last_name LIMIT 10`
    )
    .all(sid(req), q, q, `%${q}%`);
  await audit(req, { action: 'student.lookup', entity: 'student', metadata: { query: q, matches: rows.length } });
  res.json({ students: rows.map(studentBasic) });
});

router.get('/:id', requirePermission('students.read.basic'), async (req, res) => {
  const row = await db
    .prepare(
      `SELECT s.*, c.name AS classroom_name FROM students s LEFT JOIN classrooms c ON c.id = s.classroom_id
       WHERE s.id = ? AND s.school_id = ?`
    )
    .get(req.params.id, sid(req));
  if (!row) return bad(res, 404, 'Student not found in this school.');
  const view = { student: studentBasic(row) };
  if (hasPermission(req.user, 'attendance.read')) {
    view.attendance = await db
      .prepare(
        `SELECT status, COUNT(*) AS c FROM attendance WHERE student_id = ? AND date >= ? GROUP BY status`
      )
      .all(row.id, new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10));
    view.recent_attendance = await db
      .prepare('SELECT date, status, note FROM attendance WHERE student_id = ? ORDER BY date DESC LIMIT 10')
      .all(row.id);
  }
  if (hasPermission(req.user, 'academics.read')) {
    view.academics = await db
      .prepare('SELECT * FROM academic_records WHERE student_id = ? ORDER BY created_at DESC LIMIT 20')
      .all(row.id);
  }
  if (hasPermission(req.user, 'permissions.read')) {
    view.permissions = await db
      .prepare('SELECT * FROM permission_requests WHERE student_id = ? ORDER BY created_at DESC LIMIT 10')
      .all(row.id);
  }
  if (hasPermission(req.user, 'health.read')) {
    view.health_record = (await db.prepare('SELECT * FROM health_records WHERE student_id = ?').get(row.id)) || null;
    view.health_visits = await db
      .prepare('SELECT * FROM health_visits WHERE student_id = ? ORDER BY visited_at DESC LIMIT 10')
      .all(row.id);
  }
  if (hasPermission(req.user, 'discipline.read')) {
    view.discipline = await db
      .prepare('SELECT * FROM discipline_records WHERE student_id = ? ORDER BY occurred_at DESC LIMIT 10')
      .all(row.id);
  }
  if (hasPermission(req.user, 'staff.manage')) {
    view.guardians = await db
      .prepare(
        `SELECT ps.id, ps.relationship, ps.verified, u.id AS user_id, u.full_name, u.email, u.status, u.phone
         FROM parent_student ps JOIN users u ON u.id = ps.parent_user_id WHERE ps.student_id = ?`
      )
      .all(row.id);
  }
  res.json(view);
});

router.post('/', requirePermission('students.write'), async (req, res) => {
  const missing = missingFields(req.body, ['student_code', 'first_name', 'last_name']);
  if (missing.length) return bad(res, 400, 'Student ID, first name and last name are required.');
  const studentCode = clean(req.body.student_code, 60);
  if (await db.prepare('SELECT id FROM students WHERE school_id = ? AND lower(student_code) = lower(?)').get(sid(req), studentCode)) {
    return bad(res, 409, 'A student with this Student ID already exists in your school.');
  }
  const classroomId = clean(req.body.classroom_id, 60) || null;
  if (classroomId && !(await db.prepare('SELECT id FROM classrooms WHERE id = ? AND school_id = ?').get(classroomId, sid(req)))) {
    return bad(res, 400, 'Select a valid classroom.');
  }
  const gender = clean(req.body.gender, 10) || null;
  if (gender && !['male', 'female', 'other'].includes(gender)) return bad(res, 400, 'Select a valid gender.');
  const id = newId();
  await db.prepare(
    `INSERT INTO students (id, school_id, student_code, sdms_id, first_name, last_name, gender, date_of_birth,
      classroom_id, guardian_name, guardian_phone, address, created_by, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    sid(req),
    studentCode,
    clean(req.body.sdms_id, 60) || null,
    clean(req.body.first_name, 80),
    clean(req.body.last_name, 80),
    gender,
    clean(req.body.date_of_birth, 20) || null,
    classroomId,
    clean(req.body.guardian_name, 120) || null,
    clean(req.body.guardian_phone, 40) || null,
    clean(req.body.address, 240) || null,
    req.user.id,
    now(),
    now()
  );
  await audit(req, { action: 'student.created', entity: 'student', entityId: id, metadata: { student_code: studentCode } });
  res.status(201).json({ id });
});

router.patch('/:id', requirePermission('students.write'), async (req, res) => {
  const student = await db.prepare('SELECT * FROM students WHERE id = ? AND school_id = ?').get(req.params.id, sid(req));
  if (!student) return bad(res, 404, 'Student not found in this school.');
  const updates = [];
  const params = [];
  const changes = {};
  for (const field of ['student_code', 'sdms_id', 'first_name', 'last_name', 'date_of_birth', 'guardian_name', 'guardian_phone', 'address']) {
    if (req.body[field] === undefined) continue;
    const value = clean(req.body[field], field === 'address' ? 240 : 120);
    if (['student_code', 'first_name', 'last_name'].includes(field) && !value) {
      return bad(res, 400, `${field.replace(/_/g, ' ')} cannot be empty.`);
    }
    if (field === 'student_code') {
      const duplicate = await db
        .prepare('SELECT id FROM students WHERE school_id = ? AND lower(student_code) = lower(?) AND id <> ?')
        .get(sid(req), value, student.id);
      if (duplicate) return bad(res, 409, 'Another student already uses this Student ID.');
    }
    updates.push(`${field} = ?`);
    params.push(value || null);
    changes[field] = value;
  }
  if (req.body.gender !== undefined) {
    const gender = clean(req.body.gender, 10) || null;
    if (gender && !['male', 'female', 'other'].includes(gender)) return bad(res, 400, 'Select a valid gender.');
    updates.push('gender = ?');
    params.push(gender);
    changes.gender = gender;
  }
  if (req.body.classroom_id !== undefined) {
    const classroomId = clean(req.body.classroom_id, 60) || null;
    if (classroomId && !(await db.prepare('SELECT id FROM classrooms WHERE id = ? AND school_id = ?').get(classroomId, sid(req)))) {
      return bad(res, 400, 'Select a valid classroom.');
    }
    updates.push('classroom_id = ?');
    params.push(classroomId);
    changes.classroom_id = classroomId;
  }
  if (!updates.length) return bad(res, 400, 'No changes supplied.');
  updates.push('updated_at = ?');
  params.push(now(), student.id);
  await db.prepare(`UPDATE students SET ${updates.join(', ')} WHERE id = ?`).run(...params);
  await audit(req, { action: 'student.updated', entity: 'student', entityId: student.id, metadata: { changes: Object.keys(changes) } });
  res.json({ ok: true });
});

router.post('/:id/status', requirePermission('students.write'), async (req, res) => {
  const student = await db.prepare('SELECT * FROM students WHERE id = ? AND school_id = ?').get(req.params.id, sid(req));
  if (!student) return bad(res, 404, 'Student not found in this school.');
  const status = clean(req.body.status, 20);
  if (!STUDENT_STATUSES.includes(status)) return bad(res, 400, 'Select a valid student status.');
  await db.prepare('UPDATE students SET status = ?, updated_at = ? WHERE id = ?').run(status, now(), student.id);
  await audit(req, { action: 'student.status_changed', entity: 'student', entityId: student.id, metadata: { from: student.status, to: status } });
  res.json({ ok: true });
});

router.post('/:id/guardians', requirePermission('staff.manage'), ah(async (req, res) => {
  const student = await db.prepare('SELECT * FROM students WHERE id = ? AND school_id = ?').get(req.params.id, sid(req));
  if (!student) return bad(res, 404, 'Student not found in this school.');
  const missing = missingFields(req.body, ['email', 'full_name']);
  if (missing.length) return bad(res, 400, 'Enter the guardian’s name and email address.');
  const email = clean(req.body.email, 200).toLowerCase();
  if (!isEmail(email)) return bad(res, 400, 'Enter a valid email address.');
  const relationship = clean(req.body.relationship, 40) || 'guardian';
  let parent = await db.prepare('SELECT * FROM users WHERE lower(email) = ?').get(email);
  let activationLink = null;
  let delivery = 'existing_account';
  if (parent) {
    if (parent.school_id !== sid(req) || parent.role !== 'parent') {
      return bad(res, 409, 'This email belongs to an account that cannot be linked as a parent at this school.');
    }
  } else {
    const id = newId();
    const token = randomToken(32);
    await db.prepare(
      `INSERT INTO users (id, email, full_name, phone, portal, role, school_id, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'parent', 'parent', ?, 'invited', ?, ?)`
    ).run(id, email, clean(req.body.full_name, 120), clean(req.body.phone, 40) || null, sid(req), now(), now());
    await db.prepare(
      `INSERT INTO account_tokens (id, user_id, token_hash, purpose, expires_at, created_at)
       VALUES (?, ?, ?, 'activation', ?, ?)`
    ).run(newId(), id, sha256(token), new Date(Date.now() + 7 * 86400000).toISOString(), now());
    parent = await db.prepare('SELECT * FROM users WHERE id = ?').get(id);
    activationLink = `${appUrl(req)}/activate?token=${token}`;
    const mail = await sendMail({
      to: email,
      subject: 'CIRCA Parent Portal invitation',
      text: `You have been invited to the CIRCA Parent Portal for ${student.first_name} ${student.last_name}. Activate your account within 7 days: ${activationLink}`,
    });
    delivery = mail.status;
  }
  const existingLink = await db.prepare('SELECT id FROM parent_student WHERE parent_user_id = ? AND student_id = ?').get(parent.id, student.id);
  if (!existingLink) {
    await db.prepare('INSERT INTO parent_student (id, school_id, parent_user_id, student_id, relationship, verified, created_at) VALUES (?, ?, ?, ?, ?, 1, ?)').run(
      newId(),
      sid(req),
      parent.id,
      student.id,
      relationship,
      now()
    );
  }
  await audit(req, { action: 'student.guardian_linked', entity: 'student', entityId: student.id, metadata: { parent_user_id: parent.id, relationship } });
  res.status(201).json({ ok: true, activation_link: activationLink, email_delivery: delivery });
}));

// --- Spreadsheet import ---------------------------------------------------

function selectedHeaders(fields) {
  const headers = [...REQUIRED_HEADERS];
  for (const field of fields) {
    if (OPTIONAL_HEADERS[field]) headers.push(OPTIONAL_HEADERS[field]);
  }
  return headers;
}

router.get('/import/template', requirePermission('imports.run'), (req, res) => {
  const fields = String(req.query.fields || '')
    .split(',')
    .map((f) => f.trim())
    .filter((f) => OPTIONAL_HEADERS[f]);
  const headers = selectedHeaders(fields);
  const sheet = XLSX.utils.aoa_to_sheet([headers]);
  sheet['!cols'] = headers.map((h) => ({ wch: Math.max(14, h.length + 4) }));
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, 'Students');
  const buffer = XLSX.write(book, { type: 'buffer', bookType: 'xlsx' });
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', 'attachment; filename="circa-student-import.xlsx"');
  res.send(buffer);
});

async function classroomLookup(req) {
  const rows = await db.prepare('SELECT id, name FROM classrooms WHERE school_id = ?').all(sid(req));
  return new Map(rows.map((r) => [r.name.trim().toLowerCase(), r]));
}

async function validateRows(req, rawRows, fields) {
  const classes = await classroomLookup(req);
  const seen = new Map();
  const existing = new Set(
    (
      await db
        .prepare('SELECT lower(student_code) AS code FROM students WHERE school_id = ?')
        .all(sid(req))
    ).map((r) => r.code)
  );
  const rows = [];
  for (let i = 0; i < rawRows.length; i += 1) {
    const raw = rawRows[i] || {};
    const errors = [];
    const studentCode = clean(raw.student_code, 60);
    const firstName = clean(raw.first_name, 80);
    const lastName = clean(raw.last_name, 80);
    if (!studentCode) errors.push('Student ID is required.');
    if (!firstName) errors.push('First name is required.');
    if (!lastName) errors.push('Last name is required.');
    const key = studentCode.toLowerCase();
    if (studentCode && seen.has(key)) errors.push(`Duplicate Student ID (also on row ${seen.get(key)}).`);
    if (studentCode && existing.has(key)) errors.push('A student with this Student ID already exists.');
    if (studentCode && !seen.has(key)) seen.set(key, i + 1);
    let classroom = null;
    if (fields.includes('class') && clean(raw.class_name, 120)) {
      classroom = classes.get(clean(raw.class_name, 120).toLowerCase());
      if (!classroom) errors.push(`Unknown class “${clean(raw.class_name, 60)}”.`);
    }
    const phone = fields.includes('parent_phone') ? clean(raw.parent_phone, 40) : '';
    if (phone && !/^[+0-9()\-\s]{7,20}$/.test(phone)) errors.push('Parent phone number is not valid.');
    rows.push({
      row: i + 2,
      student_code: studentCode,
      first_name: firstName,
      last_name: lastName,
      class_name: classroom ? classroom.name : clean(raw.class_name, 120),
      classroom_id: classroom ? classroom.id : null,
      parent_name: fields.includes('parent_name') ? clean(raw.parent_name, 120) : '',
      parent_phone: phone,
      errors,
    });
  }
  return rows;
}

router.post('/import/preview', requirePermission('imports.run'), async (req, res) => {
  const file = String(req.body.file || '');
  if (!file) return bad(res, 400, 'Choose a completed spreadsheet to upload.');
  if (file.length > 8_000_000) return bad(res, 413, 'This file is too large. Import up to 1,000 students at a time.');
  const fields = (Array.isArray(req.body.fields) ? req.body.fields : []).filter((f) => OPTIONAL_HEADERS[f]);
  let sheetRows;
  try {
    const buffer = Buffer.from(file.replace(/^data:[^;]+;base64,/, ''), 'base64');
    const book = XLSX.read(buffer, { type: 'buffer' });
    const sheet = book.Sheets[book.SheetNames[0]];
    sheetRows = XLSX.utils.sheet_to_json(sheet, { header: 1, raw: false, defval: '' });
  } catch {
    return bad(res, 400, 'This file could not be read. Upload a valid .xlsx spreadsheet.');
  }
  if (!sheetRows.length) return bad(res, 400, 'The spreadsheet is empty.');
  const headers = (sheetRows[0] || []).map((h) => String(h).trim());
  const expected = selectedHeaders(fields);
  const missingHeaders = expected.filter((h) => !headers.includes(h));
  if (missingHeaders.length) {
    return res.status(422).json({
      error: `The spreadsheet is missing required columns: ${missingHeaders.join(', ')}. Download the template and try again.`,
      code: 'INVALID_STRUCTURE',
      expected_headers: expected,
    });
  }
  const dataRows = sheetRows.slice(1).filter((row) => row.some((cell) => String(cell).trim() !== ''));
  if (!dataRows.length) return bad(res, 400, 'The spreadsheet does not contain any student rows.');
  if (dataRows.length > 1000) return bad(res, 413, 'Import up to 1,000 students at a time.');
  const index = Object.fromEntries(headers.map((h, i) => [h, i]));
  const mapped = dataRows.map((row) => ({
    student_code: row[index['Student ID']],
    first_name: row[index['First name']],
    last_name: row[index['Last name']],
    class_name: fields.includes('class') ? row[index[OPTIONAL_HEADERS.class]] : '',
    parent_name: fields.includes('parent_name') ? row[index[OPTIONAL_HEADERS.parent_name]] : '',
    parent_phone: fields.includes('parent_phone') ? row[index[OPTIONAL_HEADERS.parent_phone]] : '',
  }));
  const rows = await validateRows(req, mapped, fields);
  const valid = rows.filter((r) => !r.errors.length).length;
  res.json({
    rows,
    summary: { total: rows.length, valid, invalid: rows.length - valid },
    fields,
  });
});

router.post('/import/commit', requirePermission('imports.run'), async (req, res) => {
  const fields = (Array.isArray(req.body.fields) ? req.body.fields : []).filter((f) => OPTIONAL_HEADERS[f]);
  const rawRows = Array.isArray(req.body.rows) ? req.body.rows : [];
  if (!rawRows.length) return bad(res, 400, 'There are no rows to import.');
  const rows = await validateRows(req, rawRows, fields);
  const insertSql = `INSERT INTO students (id, school_id, student_code, first_name, last_name, classroom_id, guardian_name, guardian_phone, created_by, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;
  let imported = 0;
  const failed = [];
  await db.transaction(async (tx) => {
    const insert = tx.prepare(insertSql);
    for (const row of rows) {
      if (row.errors.length) {
        failed.push({ row: row.row, errors: row.errors });
        continue;
      }
      try {
        await insert.run(
          newId(),
          sid(req),
          row.student_code,
          row.first_name,
          row.last_name,
          row.classroom_id,
          row.parent_name || null,
          row.parent_phone || null,
          req.user.id,
          now(),
          now()
        );
        imported += 1;
      } catch {
        failed.push({ row: row.row, errors: ['Could not save this row (duplicate Student ID or invalid data).'] });
      }
    }
  });
  await audit(req, { action: 'student.import', entity: 'student', metadata: { imported, failed: failed.length, total: rows.length } });
  res.json({ imported, failed, summary: { total: rows.length, imported, failed: failed.length } });
});

module.exports = router;