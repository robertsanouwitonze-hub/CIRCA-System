'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { Client } = require('pg');

const PORT = 8123;
const BASE = `http://127.0.0.1:${PORT}`;
// The suite runs against its own throwaway database on the configured Postgres
// server, so it never touches preview data.
const TEST_DB = `circa_test_${Date.now()}`;
const ADMIN_URL = process.env.DATABASE_URL;
const TEST_URL = (() => {
  const url = new URL(ADMIN_URL);
  url.pathname = `/${TEST_DB}`;
  return url.toString();
})();

async function withAdminDatabase(callback) {
  const admin = new Client({ connectionString: ADMIN_URL });
  await admin.connect();
  try {
    return await callback(admin);
  } finally {
    await admin.end();
  }
}

const createTestDatabase = () => withAdminDatabase((admin) => admin.query(`CREATE DATABASE ${TEST_DB}`));
const dropTestDatabase = () => withAdminDatabase((admin) => admin.query(`DROP DATABASE IF EXISTS ${TEST_DB}`));
let server;
let ipCounter = 1;

function client() {
  const jar = new Map();
  const ip = `10.10.0.${ipCounter++}`;
  const call = async (method, url, body) => {
    const headers = { 'x-forwarded-for': ip };
    if (body !== undefined) headers['content-type'] = 'application/json';
    const cookie = [...jar.entries()].map(([key, value]) => `${key}=${value}`).join('; ');
    if (cookie) headers.cookie = cookie;
    const response = await fetch(`${BASE}${url}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const setCookies = response.headers.getSetCookie ? response.headers.getSetCookie() : [];
    for (const raw of setCookies) {
      const pair = raw.split(';')[0];
      const index = pair.indexOf('=');
      const key = pair.slice(0, index);
      const value = pair.slice(index + 1);
      if (!value) jar.delete(key);
      else jar.set(key, value);
    }
    const text = await response.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = null;
    }
    return { status: response.status, data };
  };
  return {
    get: (url) => call('GET', url),
    post: (url, body) => call('POST', url, body),
    patch: (url, body) => call('PATCH', url, body),
    put: (url, body) => call('PUT', url, body),
  };
}

const tokenFrom = (link) => new URL(link).searchParams.get('token');

async function waitForServer() {
  for (let attempt = 0; attempt < 80; attempt += 1) {
    try {
      const response = await fetch(`${BASE}/api/health`);
      if (response.ok) return;
    } catch {
      /* not ready yet */
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error('API did not start in time');
}

async function createSchool(academy, { invitationNote, schoolName, email, ownerName, ownerPassword }) {
  const invite = await academy.post('/api/academy/invitations', { expires_in_days: 7, max_uses: 1, note: invitationNote });
  assert.equal(invite.status, 201);
  const token = new URL(invite.data.link).searchParams.get('invite');
  const application = await client().post('/api/public/applications', {
    invitation_token: token,
    school_name: schoolName,
    school_type: 'combined',
    district: 'Gasabo',
    sector: 'Remera',
    address: 'KG 11 Ave',
    contact_name: ownerName,
    contact_position: 'headteacher',
    contact_email: email,
    contact_phone: '+250788000000',
  });
  assert.equal(application.status, 201, JSON.stringify(application.data));
  const approve = await academy.post(`/api/academy/applications/${application.data.id}/approve`);
  assert.equal(approve.status, 200, JSON.stringify(approve.data));
  const activationToken = tokenFrom(approve.data.activation_link);
  const activate = await client().post('/api/auth/activate', {
    token: activationToken,
    password: ownerPassword,
    confirm_password: ownerPassword,
  });
  assert.equal(activate.status, 200, JSON.stringify(activate.data));
  return { schoolId: approve.data.school_id, applicationId: application.data.id };
}

test('CIRCA security and isolation suite', async (t) => {
  await dropTestDatabase();
  await createTestDatabase();
  server = spawn(process.execPath, ['src/index.js'], {
    cwd: path.join(__dirname, '..'),
    env: {
      ...process.env,
      PORT: String(PORT),
      DATABASE_URL: TEST_URL,
      ACADEMY_OWNER_EMAIL: 'owner@circa.test',
      ACADEMY_OWNER_PASSWORD: 'OwnerPass123',
      ACADEMY_OWNER_NAME: 'Test Academy Owner',
      SMTP_HOST: '',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  server.stdout.on('data', () => {});
  server.stderr.on('data', (chunk) => process.stderr.write(chunk));

  await waitForServer();
  const db = new Client({ connectionString: TEST_URL });
  await db.connect();
  await db.query("UPDATE platform_settings SET value = '0' WHERE key = 'academy_2fa_required'");

  const academy = client();
  const anonymous = client();
  let schoolA;
  let schoolB;
  let teacherId;
  let studentAId;
  let studentBId;
  let parentClient;
  let ownerB;
  let teacherClient;
  let classroomId;

  await t.test('unauthenticated users cannot open any dashboard API', async () => {
    for (const url of ['/api/school/overview', '/api/academy/overview', '/api/parent/children', '/api/welfare/health/students']) {
      const response = await anonymous.get(url);
      assert.equal(response.status, 401, `${url} should require authentication`);
    }
  });

  await t.test('academy accounts cannot be publicly registered', async () => {
    const response = await anonymous.post('/api/public/applications', {
      school_name: 'Fake Academy',
      school_type: 'primary',
      district: 'Gasabo',
      contact_name: 'Intruder',
      contact_position: 'headteacher',
      contact_email: 'owner@circa.test',
    });
    assert.equal(response.status, 409);
    const login = await anonymous.post('/api/auth/login', {
      portal: 'academy',
      email: 'owner@circa.test',
      password: 'wrong-password',
    });
    assert.equal(login.status, 401);
  });

  await t.test('only the provisioned Academy owner can sign in and act', async () => {
    const login = await academy.post('/api/auth/login', {
      portal: 'academy',
      email: 'owner@circa.test',
      password: 'OwnerPass123',
    });
    assert.equal(login.status, 200, JSON.stringify(login.data));
    assert.equal(login.data.user.is_academy_owner, true);
    const overview = await academy.get('/api/academy/overview');
    assert.equal(overview.status, 200);
    assert.equal(overview.data.health.database, 'operational');
  });

  await t.test('revoked and expired invitations cannot be used', async () => {
    const invite = await academy.post('/api/academy/invitations', { expires_in_days: 3, max_uses: 1, note: 'revoked test' });
    const token = new URL(invite.data.link).searchParams.get('invite');
    await academy.post(`/api/academy/invitations/${invite.data.invitation.id}/revoke`);
    const revoked = await anonymous.post('/api/public/applications', {
      invitation_token: token,
      school_name: 'Revoked School',
      school_type: 'primary',
      district: 'Kicukiro',
      contact_name: 'A Person',
      contact_position: 'director',
      contact_email: 'revoked@school.test',
    });
    assert.equal(revoked.status, 410);

    const expiring = await academy.post('/api/academy/invitations', { expires_in_days: 1, max_uses: 1, note: 'expired test' });
    await db.query('UPDATE school_invitations SET expires_at = $1 WHERE id = $2', [
      new Date(Date.now() - 86400000).toISOString(),
      expiring.data.invitation.id,
    ]);
    const expiredToken = new URL(expiring.data.link).searchParams.get('invite');
    const expired = await anonymous.post('/api/public/applications', {
      invitation_token: expiredToken,
      school_name: 'Expired School',
      school_type: 'primary',
      district: 'Kicukiro',
      contact_name: 'A Person',
      contact_position: 'director',
      contact_email: 'expired@school.test',
    });
    assert.equal(expired.status, 410);
  });

  await t.test('unauthorized users cannot approve schools', async () => {
    const invite = await academy.post('/api/academy/invitations', { expires_in_days: 5, max_uses: 1, note: 'approval test' });
    const token = new URL(invite.data.link).searchParams.get('invite');
    const application = await anonymous.post('/api/public/applications', {
      invitation_token: token,
      school_name: 'Approval Test School',
      school_type: 'secondary',
      district: 'Nyarugenge',
      contact_name: 'Applicant',
      contact_position: 'representative',
      contact_email: 'applicant@school.test',
    });
    assert.equal(application.status, 201);
    const anonymousApprove = await anonymous.post(`/api/academy/applications/${application.data.id}/approve`);
    assert.equal(anonymousApprove.status, 401);
    const rejected = await academy.post(`/api/academy/applications/${application.data.id}/reject`, { reason: 'Test rejection' });
    assert.equal(rejected.status, 200);
  });

  await t.test('school registration, approval and owner activation work end to end', async () => {
    schoolA = await createSchool(academy, {
      invitationNote: 'School A',
      schoolName: 'Test Secondary School A',
      email: 'owner.a@school.test',
      ownerName: 'Owner A',
      ownerPassword: 'SchoolPass123',
    });
    const ownerA = client();
    const login = await ownerA.post('/api/auth/login', {
      portal: 'school',
      email: 'owner.a@school.test',
      password: 'SchoolPass123',
    });
    assert.equal(login.status, 200, JSON.stringify(login.data));
    assert.equal(login.data.user.role, 'school_owner');
    schoolA.client = ownerA;
    const school = await ownerA.get('/api/school/profile');
    assert.equal(school.status, 200);
    assert.equal(school.data.school.status, 'active');
  });

  await t.test('school owner manages departments, classrooms, students and staff', async () => {
    const owner = schoolA.client;
    const department = await owner.post('/api/school/departments', { name: 'Sciences', description: 'Science department' });
    assert.equal(department.status, 201);
    const classroom = await owner.post('/api/school/classrooms', {
      name: 'S1 A',
      level: 'S1',
      department_id: department.data.id,
      capacity: 40,
    });
    assert.equal(classroom.status, 201);
    classroomId = classroom.data.id;

    const student = await owner.post('/api/school/students', {
      student_code: 'STU-001',
      sdms_id: 'SDMS-0001',
      first_name: 'Aline',
      last_name: 'Uwase',
      gender: 'female',
      classroom_id: classroomId,
      guardian_name: 'Grace Uwase',
      guardian_phone: '+250788111222',
    });
    assert.equal(student.status, 201, JSON.stringify(student.data));
    studentAId = student.data.id;

    const duplicate = await owner.post('/api/school/students', {
      student_code: 'STU-001',
      first_name: 'Duplicate',
      last_name: 'Student',
    });
    assert.equal(duplicate.status, 409);

    const teacherInvite = await owner.post('/api/school/staff/invitations', {
      email: 'teacher.a@school.test',
      full_name: 'Teacher A',
      role: 'teacher',
    });
    assert.equal(teacherInvite.status, 201);
    const activate = await client().post('/api/auth/activate', {
      token: tokenFrom(teacherInvite.data.activation_link),
      password: 'TeacherPass123',
      confirm_password: 'TeacherPass123',
    });
    assert.equal(activate.status, 200, JSON.stringify(activate.data));
    teacherClient = client();
    const login = await teacherClient.post('/api/auth/login', {
      portal: 'school',
      email: 'teacher.a@school.test',
      password: 'TeacherPass123',
    });
    assert.equal(login.status, 200, JSON.stringify(login.data));
    teacherId = login.data.user.id;
    assert.equal(login.data.user.role, 'teacher');

    const assign = await owner.patch(`/api/school/classrooms/${classroomId}`, { teacher_user_id: teacherId });
    assert.equal(assign.status, 200);
  });

  await t.test('teachers can record attendance only for assigned classrooms', async () => {
    const list = await teacherClient.get(`/api/teaching/attendance?classroom_id=${classroomId}&date=2026-02-02`);
    assert.equal(list.status, 200, JSON.stringify(list.data));
    const save = await teacherClient.post('/api/teaching/attendance', {
      classroom_id: classroomId,
      date: '2026-02-02',
      entries: [{ student_id: studentAId, status: 'present' }],
    });
    assert.equal(save.status, 200, JSON.stringify(save.data));
    assert.equal(save.data.saved, 1);
  });

  await t.test('teachers cannot access health, discipline or Academy endpoints', async () => {
    assert.equal((await teacherClient.get('/api/welfare/health/students')).status, 403);
    assert.equal((await teacherClient.get('/api/welfare/discipline')).status, 403);
    assert.equal((await teacherClient.get('/api/academy/overview')).status, 403);
    assert.equal((await teacherClient.post(`/api/academy/schools/${schoolA.schoolId}/suspend`, { reason: 'x' })).status, 403);
  });

  await t.test('parents only see their verified children', async () => {
    const owner = schoolA.client;
    const guardian = await owner.post(`/api/school/students/${studentAId}/guardians`, {
      email: 'parent.a@family.test',
      full_name: 'Grace Uwase',
      relationship: 'mother',
    });
    assert.equal(guardian.status, 201, JSON.stringify(guardian.data));
    const activate = await client().post('/api/auth/activate', {
      token: tokenFrom(guardian.data.activation_link),
      password: 'ParentPass123',
      confirm_password: 'ParentPass123',
    });
    assert.equal(activate.status, 200, JSON.stringify(activate.data));
    parentClient = client();
    const login = await parentClient.post('/api/auth/login', {
      portal: 'parent',
      email: 'parent.a@family.test',
      password: 'ParentPass123',
    });
    assert.equal(login.status, 200, JSON.stringify(login.data));
    const children = await parentClient.get('/api/parent/children');
    assert.equal(children.data.children.length, 1);
    const child = await parentClient.get(`/api/parent/children/${studentAId}`);
    assert.equal(child.status, 200);
    assert.equal(child.data.student.first_name, 'Aline');
  });

  await t.test('parents can request a permission and the school decides it', async () => {
    const request = await parentClient.post('/api/parent/permissions', {
      student_id: studentAId,
      type: 'medical',
      reason: 'Dental appointment',
      start_date: '2026-02-10',
      end_date: '2026-02-10',
    });
    assert.equal(request.status, 201, JSON.stringify(request.data));
    const decide = await schoolA.client.post(`/api/permissions/${request.data.id}/decide`, {
      decision: 'approved',
      note: 'Approved by the school office.',
    });
    assert.equal(decide.status, 200, JSON.stringify(decide.data));
    const history = await parentClient.get('/api/parent/permissions');
    assert.equal(history.data.permissions[0].status, 'approved');
  });

  await t.test('school A cannot access school B records', async () => {
    schoolB = await createSchool(academy, {
      invitationNote: 'School B',
      schoolName: 'Test Primary School B',
      email: 'owner.b@school.test',
      ownerName: 'Owner B',
      ownerPassword: 'SchoolPass456',
    });
    ownerB = client();
    const login = await ownerB.post('/api/auth/login', {
      portal: 'school',
      email: 'owner.b@school.test',
      password: 'SchoolPass456',
    });
    assert.equal(login.status, 200, JSON.stringify(login.data));
    schoolB.client = ownerB;

    const foreignStudent = await ownerB.get(`/api/school/students/${studentAId}`);
    assert.equal(foreignStudent.status, 404);
    const foreignUpdate = await ownerB.patch(`/api/school/students/${studentAId}`, { first_name: 'Hacked' });
    assert.equal(foreignUpdate.status, 404);
    const foreignList = await ownerB.get('/api/school/students');
    assert.equal(foreignList.data.total, 0);

    const studentB = await ownerB.post('/api/school/students', {
      student_code: 'STU-B1',
      first_name: 'Eric',
      last_name: 'Mugisha',
    });
    assert.equal(studentB.status, 201);
    studentBId = studentB.data.id;
  });

  await t.test('parents cannot access unrelated students', async () => {
    const response = await parentClient.get(`/api/parent/children/${studentBId}`);
    assert.equal(response.status, 404);
  });

  await t.test('suspended schools lose access immediately and cannot sign in', async () => {
    const suspend = await academy.post(`/api/academy/schools/${schoolB.schoolId}/suspend`, { reason: 'Fee compliance review' });
    assert.equal(suspend.status, 200, JSON.stringify(suspend.data));
    const blocked = await ownerB.get('/api/school/overview');
    assert.ok([401, 403].includes(blocked.status), `expected blocked, got ${blocked.status}`);
    const login = await client().post('/api/auth/login', {
      portal: 'school',
      email: 'owner.b@school.test',
      password: 'SchoolPass456',
    });
    assert.equal(login.status, 403);
    assert.equal(login.data.code, 'SCHOOL_SUSPENDED');
    const restore = await academy.post(`/api/academy/schools/${schoolB.schoolId}/restore`);
    assert.equal(restore.status, 200);
    // Suspension revoked the school's sessions; sign in again after restore.
    const relogin = await ownerB.post('/api/auth/login', {
      portal: 'school',
      email: 'owner.b@school.test',
      password: 'SchoolPass456',
    });
    assert.equal(relogin.status, 200, JSON.stringify(relogin.data));
  });

  await t.test('direct API requests cannot bypass permissions', async () => {
    const foreignClassroom = await ownerB.get(`/api/teaching/attendance?classroom_id=${classroomId}&date=2026-02-02`);
    assert.equal(foreignClassroom.status, 404);
    const teacherDecide = await teacherClient.post('/api/permissions/00000000-0000-0000-0000-000000000000/decide', {
      decision: 'approved',
    });
    assert.equal(teacherDecide.status, 403);
  });

  await t.test('logout invalidates the session', async () => {
    const owner = schoolA.client;
    const logout = await owner.post('/api/auth/logout');
    assert.equal(logout.status, 200);
    const me = await owner.get('/api/auth/me');
    assert.equal(me.status, 401);
  });

  await t.test('audit logs are append-only', async () => {
    await assert.rejects(db.query("UPDATE audit_logs SET action = 'tampered'"), /append-only/);
    const count = (await db.query('SELECT COUNT(*) AS c FROM audit_logs')).rows[0].c;
    assert.ok(Number(count) > 0);
  });

  server.kill('SIGTERM');
  await db.end();
  await dropTestDatabase();
});
