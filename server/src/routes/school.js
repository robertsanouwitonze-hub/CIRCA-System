'use strict';

const express = require('express');
const { db, now, newId } = require('../db');
const {
  requireAuth,
  requirePortal,
  requirePermission,
  randomToken,
  sha256,
  revokeUserSessions,
  SCHOOL_ROLE_LABELS,
} = require('../auth');
const { sendMail, notify } = require('../mail');
const { audit } = require('../audit');
const { clean, isEmail, missingFields, bad, appUrl } = require('../lib/validate');

const router = express.Router();
const ah = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

router.use(requireAuth, requirePortal('school'));

const STAFF_ROLES = ['teacher', 'academic_staff', 'health_officer', 'discipline_officer', 'school_staff'];
const TEACHING_ROLES = ['teacher', 'academic_staff', 'school_owner'];

function schoolId(req) {
  return req.user.school_id;
}

async function activeSchool(req, res, next) {
  const school = await db.prepare('SELECT * FROM schools WHERE id = ?').get(schoolId(req));
  if (!school) return bad(res, 404, 'School not found.');
  if (school.status !== 'active') {
    return res.status(403).json({ code: 'SCHOOL_INACTIVE', error: 'This school is not active on CIRCA.' });
  }
  req.school = school;
  next();
}
router.use(activeSchool);

router.get('/profile', async (req, res) => {
  const counts = {
    students: (await db.prepare("SELECT COUNT(*) AS c FROM students WHERE school_id = ? AND status = 'active'").get(schoolId(req))).c,
    staff: (await db
      .prepare("SELECT COUNT(*) AS c FROM users WHERE school_id = ? AND role NOT IN ('parent','school_owner') AND status = 'active'")
      .get(schoolId(req))).c,
    classrooms: (await db.prepare('SELECT COUNT(*) AS c FROM classrooms WHERE school_id = ?').get(schoolId(req))).c,
    departments: (await db.prepare('SELECT COUNT(*) AS c FROM departments WHERE school_id = ?').get(schoolId(req))).c,
    parents: (await db.prepare("SELECT COUNT(*) AS c FROM users WHERE school_id = ? AND role = 'parent'").get(schoolId(req))).c,
  };
  res.json({ school: req.school, counts });
});

router.patch('/profile', requirePermission('school.manage'), async (req, res) => {
  const updates = [];
  const params = [];
  const changes = {};
  for (const field of ['name', 'phone', 'address', 'sector', 'district']) {
    if (req.body[field] === undefined) continue;
    const value = clean(req.body[field], field === 'address' ? 240 : 160);
    if (!value) return bad(res, 400, `${field} cannot be empty.`);
    updates.push(`${field} = ?`);
    params.push(value);
    changes[field] = value;
  }
  if (req.body.email !== undefined) {
    const email = clean(req.body.email, 200).toLowerCase();
    if (!isEmail(email)) return bad(res, 400, 'Enter a valid school email address.');
    updates.push('email = ?');
    params.push(email);
    changes.email = email;
  }
  if (!updates.length) return bad(res, 400, 'No changes supplied.');
  updates.push('updated_at = ?');
  params.push(now(), schoolId(req));
  await db.prepare(`UPDATE schools SET ${updates.join(', ')} WHERE id = ?`).run(...params);
  await audit(req, { action: 'school.profile.updated', entity: 'school', entityId: schoolId(req), metadata: { changes } });
  const school = await db.prepare('SELECT * FROM schools WHERE id = ?').get(schoolId(req));
  res.json({ school });
});

router.get('/overview', async (req, res) => {
  const sid = schoolId(req);
  const counts = {
    students: (await db.prepare("SELECT COUNT(*) AS c FROM students WHERE school_id = ? AND status = 'active'").get(sid)).c,
    staff: (await db
      .prepare("SELECT COUNT(*) AS c FROM users WHERE school_id = ? AND role NOT IN ('parent','school_owner') AND status = 'active'")
      .get(sid)).c,
    parents: (await db.prepare("SELECT COUNT(*) AS c FROM users WHERE school_id = ? AND role = 'parent' AND status = 'active'").get(sid)).c,
    classrooms: (await db.prepare('SELECT COUNT(*) AS c FROM classrooms WHERE school_id = ?').get(sid)).c,
    departments: (await db.prepare('SELECT COUNT(*) AS c FROM departments WHERE school_id = ?').get(sid)).c,
    pending_permissions: (await db.prepare("SELECT COUNT(*) AS c FROM permission_requests WHERE school_id = ? AND status = 'pending'").get(sid)).c,
    pending_invitations: (await db
      .prepare('SELECT COUNT(*) AS c FROM staff_invitations WHERE school_id = ? AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > ?')
      .get(sid, now())).c,
  };
  const byClassroom = await db
    .prepare(
      `SELECT c.id, c.name, COUNT(s.id) AS students FROM classrooms c
       LEFT JOIN students s ON s.classroom_id = c.id AND s.status = 'active'
       WHERE c.school_id = ? GROUP BY c.id ORDER BY c.name`
    )
    .all(sid);
  const attendance = await db
    .prepare(
      `SELECT date, status, COUNT(*) AS c FROM attendance
       WHERE school_id = ? AND date >= ? GROUP BY date, status ORDER BY date`
    )
    .all(sid, new Date(Date.now() - 13 * 86400000).toISOString().slice(0, 10));
  const announcements = await db
    .prepare('SELECT id, title, body, audience, author_name, created_at FROM announcements WHERE school_id = ? ORDER BY created_at DESC LIMIT 4')
    .all(sid);
  const staffByRole = await db
    .prepare("SELECT role, COUNT(*) AS c FROM users WHERE school_id = ? AND role NOT IN ('parent') AND status = 'active' GROUP BY role")
    .all(sid);
  const recentStudents = await db
    .prepare('SELECT id, first_name, last_name, student_code, created_at FROM students WHERE school_id = ? ORDER BY created_at DESC LIMIT 5')
    .all(sid);
  res.json({ school: req.school, counts, by_classroom: byClassroom, attendance, announcements, staff_by_role: staffByRole, recent_students: recentStudents });
});

router.get('/staff', requirePermission('staff.manage'), async (req, res) => {
  const sid = schoolId(req);
  const staff = await db
    .prepare(
      `SELECT id, email, full_name, phone, role, status, last_login_at, created_at FROM users
       WHERE school_id = ? AND portal = 'school' AND role <> 'parent' ORDER BY role, full_name`
    )
    .all(sid);
  const invitations = await db
    .prepare(
      `SELECT id, email, full_name, role, expires_at, accepted_at, revoked_at, created_at FROM staff_invitations
       WHERE school_id = ? ORDER BY created_at DESC`
    )
    .all(sid);
  res.json({
    staff,
    invitations,
    roles: STAFF_ROLES.map((role) => ({ value: role, label: SCHOOL_ROLE_LABELS[role] })),
  });
});

router.post('/staff/invitations', requirePermission('staff.manage'), ah(async (req, res) => {
  const missing = missingFields(req.body, ['email', 'full_name', 'role']);
  if (missing.length) return bad(res, 400, 'Enter the staff member’s name, email and role.');
  const email = clean(req.body.email, 200).toLowerCase();
  if (!isEmail(email)) return bad(res, 400, 'Enter a valid email address.');
  const role = clean(req.body.role, 40);
  if (!STAFF_ROLES.includes(role)) return bad(res, 400, 'Select a valid staff role.');
  const existingUser = await db.prepare('SELECT id FROM users WHERE lower(email) = ?').get(email);
  if (existingUser) return bad(res, 409, 'An account already exists with this email address.');
  const existingInvite = await db
    .prepare('SELECT id FROM staff_invitations WHERE school_id = ? AND lower(email) = ? AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > ?')
    .get(schoolId(req), email, now());
  if (existingInvite) return bad(res, 409, 'An active invitation already exists for this email address.');
  const token = randomToken(32);
  const id = newId();
  const expires = new Date(Date.now() + 7 * 86400000).toISOString();
  await db.prepare(
    `INSERT INTO staff_invitations (id, school_id, email, full_name, role, token_hash, invited_by, expires_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(id, schoolId(req), email, clean(req.body.full_name, 120), role, sha256(token), req.user.id, expires, now());
  const link = `${appUrl(req)}/activate?token=${token}`;
  const mail = await sendMail({
    to: email,
    subject: `You are invited to join ${req.school.name} on CIRCA`,
    text: `${req.user.full_name} invited you to join ${req.school.name} on CIRCA as ${SCHOOL_ROLE_LABELS[role]}.\n\nActivate your account within 7 days: ${link}`,
  });
  await audit(req, { action: 'school.staff.invited', entity: 'staff_invitation', entityId: id, metadata: { email, role, email_delivery: mail.status } });
  res.status(201).json({
    invitation: { id, email, full_name: clean(req.body.full_name, 120), role, expires_at: expires },
    activation_link: link,
    email_delivery: mail.status,
  });
}));

router.post('/staff/invitations/:id/revoke', requirePermission('staff.manage'), async (req, res) => {
  const invitation = await db
    .prepare('SELECT * FROM staff_invitations WHERE id = ? AND school_id = ?')
    .get(req.params.id, schoolId(req));
  if (!invitation) return bad(res, 404, 'Invitation not found.');
  if (invitation.accepted_at) return bad(res, 409, 'This invitation has already been accepted.');
  if (invitation.revoked_at) return bad(res, 409, 'This invitation is already revoked.');
  await db.prepare('UPDATE staff_invitations SET revoked_at = ? WHERE id = ?').run(now(), invitation.id);
  await audit(req, { action: 'school.staff.invitation_revoked', entity: 'staff_invitation', entityId: invitation.id });
  res.json({ ok: true });
});

router.patch('/staff/:id', requirePermission('staff.manage'), async (req, res) => {
  const staff = await db
    .prepare("SELECT * FROM users WHERE id = ? AND school_id = ? AND portal = 'school' AND role <> 'parent'")
    .get(req.params.id, schoolId(req));
  if (!staff) return bad(res, 404, 'Staff member not found.');
  if (staff.role === 'school_owner' || staff.id === req.user.id) {
    return bad(res, 403, 'The school owner account cannot be modified here.');
  }
  const updates = [];
  const params = [];
  if (req.body.role !== undefined) {
    const role = clean(req.body.role, 40);
    if (!STAFF_ROLES.includes(role)) return bad(res, 400, 'Select a valid staff role.');
    updates.push('role = ?');
    params.push(role);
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
  await audit(req, { action: 'school.staff.updated', entity: 'user', entityId: staff.id, metadata: { changes: Object.keys(req.body) } });
  res.json({ ok: true });
});

router.get('/departments', async (req, res) => {
  const rows = await db
    .prepare(
      `SELECT d.*, (SELECT COUNT(*) FROM classrooms c WHERE c.department_id = d.id) AS classroom_count,
        u.full_name AS head_name
       FROM departments d LEFT JOIN users u ON u.id = d.head_user_id
       WHERE d.school_id = ? ORDER BY d.name`
    )
    .all(schoolId(req));
  const staff = await db
    .prepare("SELECT id, full_name, role FROM users WHERE school_id = ? AND role NOT IN ('parent') AND status = 'active' ORDER BY full_name")
    .all(schoolId(req));
  res.json({ departments: rows, staff });
});

router.post('/departments', requirePermission('departments.manage'), async (req, res) => {
  const name = clean(req.body.name, 120);
  if (!name) return bad(res, 400, 'Enter a department name.');
  const duplicate = await db.prepare('SELECT id FROM departments WHERE school_id = ? AND lower(name) = lower(?)').get(schoolId(req), name);
  if (duplicate) return bad(res, 409, 'A department with this name already exists.');
  const id = newId();
  await db.prepare('INSERT INTO departments (id, school_id, name, description, head_user_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(
    id,
    schoolId(req),
    name,
    clean(req.body.description, 500) || null,
    clean(req.body.head_user_id, 60) || null,
    now(),
    now()
  );
  await audit(req, { action: 'school.department.created', entity: 'department', entityId: id, metadata: { name } });
  res.status(201).json({ id });
});

router.patch('/departments/:id', requirePermission('departments.manage'), async (req, res) => {
  const department = await db.prepare('SELECT * FROM departments WHERE id = ? AND school_id = ?').get(req.params.id, schoolId(req));
  if (!department) return bad(res, 404, 'Department not found.');
  const name = req.body.name !== undefined ? clean(req.body.name, 120) : department.name;
  if (!name) return bad(res, 400, 'Enter a department name.');
  const duplicate = await db
    .prepare('SELECT id FROM departments WHERE school_id = ? AND lower(name) = lower(?) AND id <> ?')
    .get(schoolId(req), name, department.id);
  if (duplicate) return bad(res, 409, 'A department with this name already exists.');
  await db.prepare('UPDATE departments SET name = ?, description = ?, head_user_id = ?, updated_at = ? WHERE id = ?').run(
    name,
    req.body.description !== undefined ? clean(req.body.description, 500) || null : department.description,
    req.body.head_user_id !== undefined ? clean(req.body.head_user_id, 60) || null : department.head_user_id,
    now(),
    department.id
  );
  await audit(req, { action: 'school.department.updated', entity: 'department', entityId: department.id });
  res.json({ ok: true });
});

router.delete('/departments/:id', requirePermission('departments.manage'), async (req, res) => {
  const department = await db.prepare('SELECT * FROM departments WHERE id = ? AND school_id = ?').get(req.params.id, schoolId(req));
  if (!department) return bad(res, 404, 'Department not found.');
  await db.prepare('DELETE FROM departments WHERE id = ?').run(department.id);
  await audit(req, { action: 'school.department.deleted', entity: 'department', entityId: department.id, metadata: { name: department.name } });
  res.json({ ok: true });
});

router.get('/classrooms', async (req, res) => {
  const rows = await db
    .prepare(
      `SELECT c.*, t.full_name AS teacher_name, d.name AS department_name,
        (SELECT COUNT(*) FROM students s WHERE s.classroom_id = c.id AND s.status = 'active') AS student_count
       FROM classrooms c LEFT JOIN users t ON t.id = c.teacher_user_id
       LEFT JOIN departments d ON d.id = c.department_id
       WHERE c.school_id = ? ORDER BY c.name`
    )
    .all(schoolId(req));
  const teachers = await db
    .prepare(
      `SELECT id, full_name, role FROM users WHERE school_id = ? AND role IN ('teacher','academic_staff','school_owner') AND status = 'active' ORDER BY full_name`
    )
    .all(schoolId(req));
  const departments = await db.prepare('SELECT id, name FROM departments WHERE school_id = ? ORDER BY name').all(schoolId(req));
  res.json({ classrooms: rows, teachers, departments });
});

async function validTeacher(sid, teacherId) {
  if (!teacherId) return true;
  return Boolean(
    await db.prepare('SELECT id FROM users WHERE id = ? AND school_id = ? AND role IN (?,?,?) AND status = ?').get(
      teacherId,
      sid,
      ...TEACHING_ROLES,
      'active'
    )
  );
}

router.post('/classrooms', requirePermission('classrooms.manage'), async (req, res) => {
  const name = clean(req.body.name, 120);
  if (!name) return bad(res, 400, 'Enter a classroom name.');
  const sid = schoolId(req);
  if (await db.prepare('SELECT id FROM classrooms WHERE school_id = ? AND lower(name) = lower(?)').get(sid, name)) {
    return bad(res, 409, 'A classroom with this name already exists.');
  }
  const teacherId = clean(req.body.teacher_user_id, 60) || null;
  if (!(await validTeacher(sid, teacherId))) return bad(res, 400, 'Select a valid teacher from your school.');
  const departmentId = clean(req.body.department_id, 60) || null;
  if (departmentId && !(await db.prepare('SELECT id FROM departments WHERE id = ? AND school_id = ?').get(departmentId, sid))) {
    return bad(res, 400, 'Select a valid department.');
  }
  const id = newId();
  await db.prepare(
    `INSERT INTO classrooms (id, school_id, name, level, department_id, teacher_user_id, capacity, academic_year, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    sid,
    name,
    clean(req.body.level, 40) || null,
    departmentId,
    teacherId,
    Number(req.body.capacity) || null,
    clean(req.body.academic_year, 20) || null,
    now(),
    now()
  );
  await audit(req, { action: 'school.classroom.created', entity: 'classroom', entityId: id, metadata: { name } });
  res.status(201).json({ id });
});

router.patch('/classrooms/:id', requirePermission('classrooms.manage'), async (req, res) => {
  const sid = schoolId(req);
  const classroom = await db.prepare('SELECT * FROM classrooms WHERE id = ? AND school_id = ?').get(req.params.id, sid);
  if (!classroom) return bad(res, 404, 'Classroom not found.');
  const name = req.body.name !== undefined ? clean(req.body.name, 120) : classroom.name;
  if (!name) return bad(res, 400, 'Enter a classroom name.');
  if (await db.prepare('SELECT id FROM classrooms WHERE school_id = ? AND lower(name) = lower(?) AND id <> ?').get(sid, name, classroom.id)) {
    return bad(res, 409, 'A classroom with this name already exists.');
  }
  const teacherId = req.body.teacher_user_id !== undefined ? clean(req.body.teacher_user_id, 60) || null : classroom.teacher_user_id;
  if (!(await validTeacher(sid, teacherId))) return bad(res, 400, 'Select a valid teacher from your school.');
  const departmentId =
    req.body.department_id !== undefined ? clean(req.body.department_id, 60) || null : classroom.department_id;
  if (departmentId && !(await db.prepare('SELECT id FROM departments WHERE id = ? AND school_id = ?').get(departmentId, sid))) {
    return bad(res, 400, 'Select a valid department.');
  }
  await db.prepare(
    `UPDATE classrooms SET name = ?, level = ?, department_id = ?, teacher_user_id = ?, capacity = ?, academic_year = ?, updated_at = ?
     WHERE id = ?`
  ).run(
    name,
    req.body.level !== undefined ? clean(req.body.level, 40) || null : classroom.level,
    departmentId,
    teacherId,
    req.body.capacity !== undefined ? Number(req.body.capacity) || null : classroom.capacity,
    req.body.academic_year !== undefined ? clean(req.body.academic_year, 20) || null : classroom.academic_year,
    now(),
    classroom.id
  );
  await audit(req, { action: 'school.classroom.updated', entity: 'classroom', entityId: classroom.id });
  res.json({ ok: true });
});

router.delete('/classrooms/:id', requirePermission('classrooms.manage'), async (req, res) => {
  const classroom = await db.prepare('SELECT * FROM classrooms WHERE id = ? AND school_id = ?').get(req.params.id, schoolId(req));
  if (!classroom) return bad(res, 404, 'Classroom not found.');
  await db.prepare('DELETE FROM classrooms WHERE id = ?').run(classroom.id);
  await audit(req, { action: 'school.classroom.deleted', entity: 'classroom', entityId: classroom.id, metadata: { name: classroom.name } });
  res.json({ ok: true });
});

router.get('/announcements', async (req, res) => {
  const rows = await db
    .prepare('SELECT * FROM announcements WHERE school_id = ? ORDER BY created_at DESC LIMIT 50')
    .all(schoolId(req));
  res.json({ announcements: rows });
});

router.post('/announcements', requirePermission('announcements.manage'), async (req, res) => {
  const missing = missingFields(req.body, ['title', 'body']);
  if (missing.length) return bad(res, 400, 'Enter a title and message.');
  const audience = clean(req.body.audience, 20) || 'all';
  if (!['all', 'staff', 'teachers', 'parents'].includes(audience)) return bad(res, 400, 'Select a valid audience.');
  const id = newId();
  await db.prepare('INSERT INTO announcements (id, school_id, title, body, audience, author_id, author_name, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(
    id,
    schoolId(req),
    clean(req.body.title, 160),
    clean(req.body.body, 4000),
    audience,
    req.user.id,
    req.user.full_name,
    now()
  );
  await audit(req, { action: 'school.announcement.published', entity: 'announcement', entityId: id, metadata: { audience } });
  const recipients = await db
    .prepare(
      `SELECT id, email FROM users WHERE school_id = ? AND status = 'active' AND id <> ?
       ${audience === 'parents' ? "AND role = 'parent'" : audience === 'staff' ? "AND role <> 'parent'" : audience === 'teachers' ? "AND role IN ('teacher','academic_staff','school_owner')" : ''}`
    )
    .all(schoolId(req), req.user.id);
  for (const recipient of recipients) {
    notify({
      userId: recipient.id,
      schoolId: schoolId(req),
      type: 'announcement',
      title: clean(req.body.title, 160),
      body: clean(req.body.body, 400).slice(0, 200),
      link: '/announcements',
      emailTo: recipient.email,
    }).catch(() => {});
  }
  res.status(201).json({ id });
});

router.get('/analytics', requirePermission('analytics.read'), async (req, res) => {
  const sid = schoolId(req);
  const byClassroom = await db
    .prepare(
      `SELECT c.id, c.name, COUNT(s.id) AS students FROM classrooms c
       LEFT JOIN students s ON s.classroom_id = c.id AND s.status = 'active'
       WHERE c.school_id = ? GROUP BY c.id ORDER BY students DESC`
    )
    .all(sid);
  const attendance = await db
    .prepare('SELECT status, COUNT(*) AS c FROM attendance WHERE school_id = ? AND date >= ? GROUP BY status')
    .all(sid, new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10));
  const staffByRole = await db
    .prepare("SELECT role, COUNT(*) AS c FROM users WHERE school_id = ? AND role <> 'parent' AND status = 'active' GROUP BY role")
    .all(sid);
  const growthRows = await db
    .prepare('SELECT substr(created_at,1,7) AS month, COUNT(*) AS c FROM students WHERE school_id = ? GROUP BY month ORDER BY month DESC LIMIT 6')
    .all(sid);
  const permissions = await db
    .prepare('SELECT status, COUNT(*) AS c FROM permission_requests WHERE school_id = ? GROUP BY status')
    .all(sid);
  res.json({
    by_classroom: byClassroom,
    attendance_last_30_days: attendance,
    staff_by_role: staffByRole,
    student_growth: growthRows.reverse(),
    permissions,
    totals: {
      students: (await db.prepare("SELECT COUNT(*) AS c FROM students WHERE school_id = ? AND status = 'active'").get(sid)).c,
      classrooms: (await db.prepare('SELECT COUNT(*) AS c FROM classrooms WHERE school_id = ?').get(sid)).c,
      departments: (await db.prepare('SELECT COUNT(*) AS c FROM departments WHERE school_id = ?').get(sid)).c,
    },
  });
});

module.exports = router;