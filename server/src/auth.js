'use strict';

const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { db, now, getSetting } = require('./db');

const SESSION_COOKIE = 'circa_session';

const ROLES = {
  ACADEMY_OWNER: 'academy_owner',
  ACADEMY_STAFF: 'academy_staff',
  SCHOOL_OWNER: 'school_owner',
  TEACHER: 'teacher',
  ACADEMIC_STAFF: 'academic_staff',
  HEALTH_OFFICER: 'health_officer',
  DISCIPLINE_OFFICER: 'discipline_officer',
  SCHOOL_STAFF: 'school_staff',
  PARENT: 'parent',
};

const SCHOOL_ROLE_LABELS = {
  school_owner: 'School Owner / Headteacher',
  teacher: 'Teacher',
  academic_staff: 'Academic Staff',
  health_officer: 'Health Officer',
  discipline_officer: 'Discipline Officer',
  school_staff: 'School Staff',
  parent: 'Parent / Guardian',
};

// Permissions are enforced on the server for every request.
const ROLE_PERMISSIONS = {
  school_owner: [
    'school.manage',
    'staff.manage',
    'departments.manage',
    'classrooms.manage',
    'students.read',
    'students.write',
    'imports.run',
    'attendance.read',
    'attendance.write',
    'academics.read',
    'academics.write',
    'analytics.read',
    'announcements.manage',
    'permissions.read',
    'permissions.decide',
    'messages.send',
    'health.read',
    'health.write',
    'discipline.read',
    'discipline.write',
  ],
  teacher: [
    'students.read',
    'students.read.basic',
    'attendance.read',
    'attendance.write',
    'academics.read',
    'announcements.read',
    'permissions.read',
    'messages.send',
    'analytics.read',
  ],
  academic_staff: [
    'students.read',
    'students.read.basic',
    'students.write',
    'imports.run',
    'attendance.read',
    'attendance.write',
    'academics.read',
    'academics.write',
    'analytics.read',
    'announcements.read',
    'announcements.manage',
    'permissions.read',
    'permissions.decide',
    'messages.send',
  ],
  health_officer: ['students.read.basic', 'health.read', 'health.write', 'announcements.read', 'messages.send'],
  discipline_officer: [
    'students.read.basic',
    'discipline.read',
    'discipline.write',
    'announcements.read',
    'messages.send',
  ],
  school_staff: ['students.read.basic', 'announcements.read', 'messages.send'],
  parent: ['children.read', 'announcements.read', 'permissions.request', 'messages.send'],
};

const ACADEMY_PERMISSIONS = {
  academy_owner: [
    'schools.manage',
    'applications.review',
    'invitations.manage',
    'analytics.read',
    'staff.manage',
    'audit.read',
    'settings.manage',
    'platform.health',
  ],
};

const ACADEMY_PERMISSION_LABELS = {
  'schools.manage': 'Manage schools (approve, suspend, restore, archive)',
  'applications.review': 'Review school applications',
  'invitations.manage': 'Create and revoke school invitations',
  'analytics.read': 'View platform analytics',
  'staff.manage': 'Manage platform staff',
  'audit.read': 'Read audit logs',
  'settings.manage': 'Manage platform settings',
  'platform.health': 'View platform health',
};

function sha256(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex');
}

function randomToken(bytes = 32) {
  return crypto.randomBytes(bytes).toString('base64url');
}

function hashPassword(password) {
  return bcrypt.hashSync(password, 10);
}

function verifyPassword(password, hash) {
  if (!hash) return false;
  return bcrypt.compareSync(password, hash);
}

async function validatePassword(password) {
  const min = Number((await getSetting('password_min_length')) || 10);
  if (typeof password !== 'string' || password.length < min) {
    return `Password must be at least ${min} characters.`;
  }
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    return 'Password must include letters and numbers.';
  }
  return null;
}

function rolePermissions(user) {
  if (user.portal === 'academy') {
    if (user.is_academy_owner) return ACADEMY_PERMISSIONS.academy_owner;
    let extra = [];
    try {
      extra = JSON.parse(user.permissions || '[]');
    } catch {
      extra = [];
    }
    return extra.filter((p) => Object.prototype.hasOwnProperty.call(ACADEMY_PERMISSION_LABELS, p));
  }
  if (user.portal === 'parent') return ROLE_PERMISSIONS.parent;
  return ROLE_PERMISSIONS[user.role] || [];
}

function hasPermission(user, permission) {
  if (!user) return false;
  if (user.portal === 'school' && user.role === 'school_owner') return true;
  return rolePermissions(user).includes(permission);
}

async function createSession(userId, req, res) {
  const token = randomToken(32);
  const hours = Math.max(1, Math.min(72, Number((await getSetting('session_hours')) || 8)));
  const expires = new Date(Date.now() + hours * 3600 * 1000).toISOString();
  await db
    .prepare(
      `INSERT INTO sessions (token_hash, user_id, created_at, expires_at, last_seen_at, ip, user_agent)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(sha256(token), userId, now(), expires, now(), req.ip, String(req.headers['user-agent'] || '').slice(0, 300));
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: false,
    path: '/',
    maxAge: hours * 3600 * 1000,
  });
  return { token, expires };
}

function clearSessionCookie(res) {
  res.clearCookie(SESSION_COOKIE, { httpOnly: true, sameSite: 'lax', path: '/' });
}

async function revokeSession(token) {
  if (!token) return;
  await db.prepare('UPDATE sessions SET revoked_at = ? WHERE token_hash = ?').run(now(), sha256(token));
}

async function revokeUserSessions(userId, exceptTokenHash) {
  await db
    .prepare(
      `UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL
       ${exceptTokenHash ? 'AND token_hash <> ?' : ''}`
    )
    .run(...(exceptTokenHash ? [now(), userId, exceptTokenHash] : [now(), userId]));
}

async function revokeSchoolSessions(schoolId) {
  await db
    .prepare(
      `UPDATE sessions SET revoked_at = ?
       WHERE revoked_at IS NULL AND user_id IN (SELECT id FROM users WHERE school_id = ?)`
    )
    .run(now(), schoolId);
}

function publicUser(user) {
  if (!user) return null;
  let permissions = [];
  try {
    permissions = JSON.parse(user.permissions || '[]');
  } catch {
    permissions = [];
  }
  return {
    id: user.id,
    email: user.email,
    full_name: user.full_name,
    phone: user.phone || null,
    portal: user.portal,
    role: user.role,
    role_label: SCHOOL_ROLE_LABELS[user.role] || (user.is_academy_owner ? 'Academy Owner' : 'Platform Staff'),
    is_academy_owner: Boolean(user.is_academy_owner),
    school_id: user.school_id || null,
    school_name: user.school_name || null,
    school_status: user.school_status || null,
    status: user.status,
    must_change_password: Boolean(user.must_change_password),
    permissions: rolePermissions(user),
    stored_permissions: permissions,
    last_login_at: user.last_login_at || null,
  };
}

async function loadUser(userId) {
  return db
    .prepare(
      `SELECT u.*, s.name AS school_name, s.status AS school_status
       FROM users u LEFT JOIN schools s ON s.id = u.school_id WHERE u.id = ?`
    )
    .get(userId);
}

// Attaches req.user for every authenticated request. Sessions are checked on the
// server, and school users of a suspended/archived school are cut off immediately.
async function requireAuth(req, res, next) {
  const token = req.cookies ? req.cookies[SESSION_COOKIE] : null;
  if (!token) return res.status(401).json({ error: 'Authentication required.' });
  const tokenHash = sha256(token);
  const session = await db.prepare('SELECT * FROM sessions WHERE token_hash = ?').get(tokenHash);
  if (!session || session.revoked_at) {
    clearSessionCookie(res);
    return res.status(401).json({ error: 'Your session has ended. Please sign in again.' });
  }
  if (new Date(session.expires_at).getTime() < Date.now()) {
    await db.prepare('UPDATE sessions SET revoked_at = ? WHERE token_hash = ?').run(now(), tokenHash);
    clearSessionCookie(res);
    return res.status(401).json({ error: 'Your session has expired. Please sign in again.' });
  }
  const user = await loadUser(session.user_id);
  if (!user || !['active', 'invited'].includes(user.status)) {
    clearSessionCookie(res);
    return res.status(401).json({ error: 'This account is not available.' });
  }
  if (user.portal === 'school') {
    if (!user.school_id) return res.status(403).json({ error: 'This account is not linked to a school.' });
    if (user.school_status === 'suspended') {
      return res
        .status(403)
        .json({ code: 'SCHOOL_SUSPENDED', error: 'This school’s access is currently suspended. Contact CIRCA Academy.' });
    }
    if (user.school_status === 'archived' || user.school_status === 'rejected') {
      return res.status(403).json({ code: 'SCHOOL_INACTIVE', error: 'This school is not active on CIRCA.' });
    }
  }
  await db.prepare('UPDATE sessions SET last_seen_at = ? WHERE token_hash = ?').run(now(), tokenHash);
  req.session = session;
  req.sessionTokenHash = tokenHash;
  req.user = user;
  next();
}

function requirePortal(...portals) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'Authentication required.' });
    if (!portals.includes(req.user.portal)) {
      return res.status(403).json({ error: 'You do not have access to this area.' });
    }
    next();
  };
}

function requireAcademyOwner(req, res, next) {
  if (!req.user || req.user.portal !== 'academy' || !req.user.is_academy_owner) {
    return res.status(403).json({ error: 'Only the CIRCA Academy owner can perform this action.' });
  }
  next();
}

function requirePermission(permission) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'Authentication required.' });
    if (!hasPermission(req.user, permission)) {
      return res.status(403).json({ error: 'You do not have permission to perform this action.' });
    }
    next();
  };
}

function requireAcademyPermission(permission) {
  return (req, res, next) => {
    if (!req.user || req.user.portal !== 'academy') {
      return res.status(403).json({ error: 'CIRCA Academy access required.' });
    }
    if (req.user.is_academy_owner) return next();
    let perms = [];
    try {
      perms = JSON.parse(req.user.permissions || '[]');
    } catch {
      perms = [];
    }
    if (!perms.includes(permission)) {
      return res.status(403).json({ error: 'You do not have permission to perform this action.' });
    }
    next();
  };
}

module.exports = {
  SESSION_COOKIE,
  ROLES,
  SCHOOL_ROLE_LABELS,
  ROLE_PERMISSIONS,
  ACADEMY_PERMISSIONS,
  ACADEMY_PERMISSION_LABELS,
  sha256,
  randomToken,
  hashPassword,
  verifyPassword,
  validatePassword,
  rolePermissions,
  hasPermission,
  createSession,
  clearSessionCookie,
  revokeSession,
  revokeUserSessions,
  revokeSchoolSessions,
  publicUser,
  loadUser,
  requireAuth,
  requirePortal,
  requireAcademyOwner,
  requirePermission,
  requireAcademyPermission,
};
