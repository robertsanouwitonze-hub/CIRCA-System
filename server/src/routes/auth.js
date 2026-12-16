'use strict';

const express = require('express');
const rateLimit = require('express-rate-limit');
const crypto = require('crypto');
const { db, now, newId, getSetting } = require('../db');
const {
  SESSION_COOKIE,
  SCHOOL_ROLE_LABELS,
  hashPassword,
  verifyPassword,
  validatePassword,
  createSession,
  clearSessionCookie,
  revokeSession,
  revokeUserSessions,
  publicUser,
  requireAuth,
  sha256,
  randomToken,
} = require('../auth');
const { sendMail, isConfigured } = require('../mail');
const { audit } = require('../audit');
const { clean, isEmail, bad, appUrl, maskEmail } = require('../lib/validate');

const router = express.Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 12,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many sign-in attempts. Please try again in a few minutes.' },
});
const codeLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 15,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many verification attempts. Please try again later.' },
});
const resetLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 8,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests. Please try again later.' },
});

const PORTAL_TARGETS = {
  academy: 'academy',
  school: 'school',
  teacher: 'school',
  parent: 'parent',
};

async function findUserByEmail(email) {
  return db
    .prepare(
      `SELECT u.*, s.name AS school_name, s.status AS school_status
       FROM users u LEFT JOIN schools s ON s.id = u.school_id WHERE lower(u.email) = lower(?)`
    )
    .get(email);
}

async function academyNeedsCode(user) {
  if (user.portal !== 'academy') return false;
  return (await getSetting('academy_2fa_required')) === '1';
}

async function issueAcademyCode(user, req) {
  const recent = await db
    .prepare(
      `SELECT created_at FROM auth_codes WHERE user_id = ? AND purpose = 'academy_login'
       ORDER BY created_at DESC LIMIT 1`
    )
    .get(user.id);
  if (recent && Date.now() - new Date(recent.created_at).getTime() < 60 * 1000) {
    return { error: 'Please wait a moment before requesting another verification code.', retryAfter: 60 };
  }
  const code = String(crypto.randomInt(100000, 1000000));
  const id = newId();
  await db
    .prepare(
      `INSERT INTO auth_codes (id, user_id, code_hash, purpose, expires_at, created_at)
       VALUES (?, ?, ?, 'academy_login', ?, ?)`
    )
    .run(id, user.id, sha256(`${id}:${code}`), new Date(Date.now() + 10 * 60 * 1000).toISOString(), now());
  const result = await sendMail({
    to: user.email,
    subject: 'Your CIRCA Academy verification code',
    text: `Your CIRCA Academy verification code is ${code}. It expires in 10 minutes and can be used once.\n\nIf you did not try to sign in, secure your account immediately.`,
    html: `<p>Your CIRCA Academy verification code is:</p><p style="font-size:26px;letter-spacing:6px;font-weight:700">${code}</p><p>It expires in 10 minutes and can be used once.</p>`,
  });
  if (!result.delivered) {
    await db.prepare('DELETE FROM auth_codes WHERE id = ?').run(id);
    return { error: 'delivery_failed', status: result.status };
  }
  await audit(req, { action: 'auth.code.sent', entity: 'user', entityId: user.id, actor: user });
  return { challenge_id: id, delivery: result.status };
}

router.post('/login', loginLimiter, async (req, res) => {
  const target = PORTAL_TARGETS[clean(req.body.portal, 20)];
  const email = clean(req.body.email, 200).toLowerCase();
  const password = String(req.body.password || '');
  if (!target || !isEmail(email) || !password) {
    return bad(res, 400, 'Enter a valid email address and password.');
  }
  const user = await findUserByEmail(email);
  const dummyHash = '$2a$10$CwTycUXWue0Thq9StjUM0uJ8Cx0s7Wl7t7Gx9wQn6wC0m6Fq3T0zK';
  if (!user) {
    verifyPassword(password, dummyHash);
    await audit(req, { action: 'auth.login.failed', entity: 'user', metadata: { email, portal: target, reason: 'unknown_account' } });
    return bad(res, 401, 'Invalid email or password.');
  }
  if (!verifyPassword(password, user.password_hash)) {
    await db.prepare('UPDATE users SET failed_attempts = failed_attempts + 1 WHERE id = ?').run(user.id);
    await audit(req, {
      action: 'auth.login.failed',
      entity: 'user',
      entityId: user.id,
      schoolId: user.school_id,
      actor: user,
      metadata: { email, portal: target, reason: 'bad_password' },
    });
    return bad(res, 401, 'Invalid email or password.');
  }
  if (user.portal !== target) {
    await audit(req, {
      action: 'auth.login.failed',
      entity: 'user',
      entityId: user.id,
      actor: user,
      metadata: { email, portal: target, reason: 'wrong_portal' },
    });
    return bad(res, 401, 'Invalid email or password.');
  }
  if (user.status === 'invited') {
    return bad(res, 403, 'This account has not been activated yet. Use the activation link sent to your email.', 'ACCOUNT_INVITED');
  }
  if (user.status === 'suspended' || user.status === 'deactivated') {
    await audit(req, { action: 'auth.login.blocked', entity: 'user', entityId: user.id, actor: user, metadata: { reason: user.status } });
    return bad(res, 403, 'This account is not active. Contact your school administrator or CIRCA Academy.', 'ACCOUNT_INACTIVE');
  }
  if (user.portal === 'school') {
    if (user.school_status === 'suspended') {
      await audit(req, { action: 'auth.login.blocked', entity: 'user', entityId: user.id, schoolId: user.school_id, actor: user, metadata: { reason: 'school_suspended' } });
      return bad(res, 403, 'This school’s access is currently suspended. Contact CIRCA Academy.', 'SCHOOL_SUSPENDED');
    }
    if (user.school_status === 'archived' || user.school_status === 'rejected') {
      return bad(res, 403, 'This school is not active on CIRCA.', 'SCHOOL_INACTIVE');
    }
  }
  if (await academyNeedsCode(user)) {
    const issued = await issueAcademyCode(user, req);
    if (issued.error === 'delivery_failed') {
      const configured = isConfigured();
      return bad(
        res,
        503,
        configured
          ? 'The verification email could not be delivered right now. Please try again shortly.'
          : 'Verification email is not configured on this platform yet, so Academy sign-in cannot be completed. Platform administration must configure an email service.',
        'EMAIL_UNAVAILABLE'
      );
    }
    if (issued.error) return bad(res, 429, issued.error, 'CODE_RATE_LIMITED');
    return res.json({
      requires_verification: true,
      challenge_id: issued.challenge_id,
      email_masked: maskEmail(user.email),
      delivery: issued.delivery,
    });
  }
  const session = await createSession(user.id, req, res);
  await db.prepare('UPDATE users SET last_login_at = ?, failed_attempts = 0 WHERE id = ?').run(now(), user.id);
  await audit(req, { action: 'auth.login.success', entity: 'user', entityId: user.id, schoolId: user.school_id, actor: user });
  res.json({ user: publicUser({ ...user, last_login_at: now() }), expires_at: session.expires });
});

router.post('/verify-code', codeLimiter, async (req, res) => {
  const challengeId = clean(req.body.challenge_id, 60);
  const code = clean(req.body.code, 12);
  if (!challengeId || !/^\d{6}$/.test(code)) return bad(res, 400, 'Enter the 6-digit verification code.');
  const row = await db.prepare("SELECT * FROM auth_codes WHERE id = ? AND purpose = 'academy_login'").get(challengeId);
  if (!row || row.consumed_at) return bad(res, 400, 'This verification code is no longer valid. Sign in again.', 'CODE_INVALID');
  if (new Date(row.expires_at).getTime() < Date.now()) {
    return bad(res, 400, 'This verification code has expired. Sign in again to request a new one.', 'CODE_EXPIRED');
  }
  if (row.attempts >= 5) {
    await db.prepare('UPDATE auth_codes SET consumed_at = ? WHERE id = ?').run(now(), row.id);
    await audit(req, { action: 'auth.code.locked', entity: 'user', entityId: row.user_id, metadata: { reason: 'attempt_limit' } });
    return bad(res, 429, 'Too many incorrect attempts. Sign in again to request a new code.', 'CODE_LOCKED');
  }
  const expected = sha256(`${row.id}:${code}`);
  const provided = Buffer.from(row.code_hash, 'hex');
  const expectedBuf = Buffer.from(expected, 'hex');
  const matches = provided.length === expectedBuf.length && crypto.timingSafeEqual(provided, expectedBuf);
  if (!matches) {
    await db.prepare('UPDATE auth_codes SET attempts = attempts + 1 WHERE id = ?').run(row.id);
    await audit(req, { action: 'auth.code.failed', entity: 'user', entityId: row.user_id });
    return bad(res, 401, 'That verification code is incorrect.', 'CODE_INVALID');
  }
  const user = await db
    .prepare(
      `SELECT u.*, s.name AS school_name, s.status AS school_status FROM users u
       LEFT JOIN schools s ON s.id = u.school_id WHERE u.id = ?`
    )
    .get(row.user_id);
  if (!user || !['active', 'invited'].includes(user.status)) {
    return bad(res, 403, 'This account is not active.');
  }
  await db.prepare('UPDATE auth_codes SET consumed_at = ? WHERE id = ?').run(now(), row.id);
  const session = await createSession(user.id, req, res);
  await db.prepare('UPDATE users SET last_login_at = ?, failed_attempts = 0 WHERE id = ?').run(now(), user.id);
  await audit(req, { action: 'auth.login.success', entity: 'user', entityId: user.id, actor: user, metadata: { mfa: true } });
  res.json({ user: publicUser({ ...user, last_login_at: now() }), expires_at: session.expires });
});

router.post('/resend-code', codeLimiter, async (req, res) => {
  const challengeId = clean(req.body.challenge_id, 60);
  const row = await db.prepare('SELECT * FROM auth_codes WHERE id = ?').get(challengeId);
  if (!row || row.consumed_at) return bad(res, 400, 'Sign in again to request a new code.');
  const user = await db.prepare('SELECT * FROM users WHERE id = ?').get(row.user_id);
  if (!user) return bad(res, 400, 'Sign in again to request a new code.');
  const issued = await issueAcademyCode(user, req);
  if (issued.error === 'delivery_failed') {
    return bad(res, 503, 'The verification email could not be delivered right now. Please try again shortly.', 'EMAIL_UNAVAILABLE');
  }
  if (issued.error) return bad(res, 429, issued.error, 'CODE_RATE_LIMITED');
  await db.prepare('UPDATE auth_codes SET consumed_at = ? WHERE id = ?').run(now(), challengeId);
  res.json({ challenge_id: issued.challenge_id, email_masked: maskEmail(user.email), delivery: issued.delivery });
});

router.post('/logout', requireAuth, async (req, res) => {
  await revokeSession(req.cookies[SESSION_COOKIE]);
  await audit(req, { action: 'auth.logout', entity: 'user', entityId: req.user.id });
  clearSessionCookie(res);
  res.json({ ok: true });
});

router.get('/me', requireAuth, (req, res) => {
  res.json({ user: publicUser(req.user) });
});

router.get('/invitation/:token', async (req, res) => {
  const token = clean(req.params.token, 200);
  const hash = sha256(token);
  const activation = await db.prepare("SELECT * FROM account_tokens WHERE token_hash = ? AND purpose = 'activation'").get(hash);
  if (activation) {
    if (activation.consumed_at) return bad(res, 410, 'This activation link has already been used.', 'TOKEN_USED');
    if (new Date(activation.expires_at).getTime() < Date.now()) return bad(res, 410, 'This activation link has expired. Ask your administrator for a new invitation.', 'TOKEN_EXPIRED');
    const user = await db
      .prepare(
        `SELECT u.*, s.name AS school_name FROM users u LEFT JOIN schools s ON s.id = u.school_id WHERE u.id = ?`
      )
      .get(activation.user_id);
    if (!user) return bad(res, 410, 'This activation link is no longer valid.');
    if (user.password_hash) return bad(res, 410, 'This account is already activated. Please sign in.', 'ALREADY_ACTIVATED');
    return res.json({
      valid: true,
      kind: 'activation',
      email: maskEmail(user.email),
      full_name: user.full_name,
      role: user.role,
      school_name: user.school_name || null,
      expires_at: activation.expires_at,
    });
  }
  const invitation = await db.prepare('SELECT * FROM staff_invitations WHERE token_hash = ?').get(hash);
  if (invitation) {
    if (invitation.revoked_at || invitation.accepted_at) return bad(res, 410, 'This invitation is no longer available.', 'INVITATION_USED');
    if (new Date(invitation.expires_at).getTime() < Date.now()) return bad(res, 410, 'This invitation has expired.', 'INVITATION_EXPIRED');
    const school = await db.prepare('SELECT name FROM schools WHERE id = ?').get(invitation.school_id);
    return res.json({
      valid: true,
      kind: 'staff_invitation',
      email: maskEmail(invitation.email),
      full_name: invitation.full_name,
      role: invitation.role,
      school_name: school ? school.name : null,
      expires_at: invitation.expires_at,
    });
  }
  return bad(res, 404, 'This link is not valid.', 'TOKEN_INVALID');
});

router.post('/activate', loginLimiter, async (req, res) => {
  const token = clean(req.body.token, 200);
  const password = String(req.body.password || '');
  const passwordError = await validatePassword(password);
  if (passwordError) return bad(res, 400, passwordError, 'WEAK_PASSWORD');
  if (password !== String(req.body.confirm_password || '')) {
    return bad(res, 400, 'Passwords do not match.');
  }
  const hash = sha256(token);
  let userId = null;
  let invitation = null;
  const activation = await db.prepare("SELECT * FROM account_tokens WHERE token_hash = ? AND purpose = 'activation'").get(hash);
  if (activation) {
    if (activation.consumed_at || new Date(activation.expires_at).getTime() < Date.now()) {
      return bad(res, 410, 'This activation link is no longer valid.', 'TOKEN_INVALID');
    }
    userId = activation.user_id;
  } else {
    invitation = await db.prepare('SELECT * FROM staff_invitations WHERE token_hash = ?').get(hash);
    if (!invitation || invitation.revoked_at || invitation.accepted_at) {
      return bad(res, 404, 'This link is not valid.', 'TOKEN_INVALID');
    }
    if (new Date(invitation.expires_at).getTime() < Date.now()) {
      return bad(res, 410, 'This invitation has expired.', 'INVITATION_EXPIRED');
    }
    const existing = await findUserByEmail(invitation.email);
    if (existing) return bad(res, 409, 'An account with this email already exists. Please sign in.');
    const school = await db.prepare('SELECT * FROM schools WHERE id = ?').get(invitation.school_id);
    if (!school || !['active', 'approved'].includes(school.status)) {
      return bad(res, 403, 'This school is not active on CIRCA.');
    }
    const id = newId();
    await db
      .prepare(
        `INSERT INTO users
          (id, email, password_hash, full_name, portal, role, school_id, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'school', ?, ?, 'active', ?, ?)`
      )
      .run(id, invitation.email, hashPassword(password), invitation.full_name, invitation.role, invitation.school_id, now(), now());
    userId = id;
  }
  const user = await db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
  if (!user) return bad(res, 404, 'This link is not valid.');
  await db.prepare('UPDATE users SET password_hash = ?, status = ?, must_change_password = 0, updated_at = ? WHERE id = ?').run(
    hashPassword(password),
    'active',
    now(),
    user.id
  );
  if (activation) await db.prepare('UPDATE account_tokens SET consumed_at = ? WHERE id = ?').run(now(), activation.id);
  if (invitation) {
    await db.prepare('UPDATE staff_invitations SET accepted_at = ? WHERE id = ?').run(now(), invitation.id);
  }
  await db
    .prepare('UPDATE staff_invitations SET accepted_at = ? WHERE school_id = ? AND lower(email) = lower(?) AND accepted_at IS NULL')
    .run(now(), user.school_id || '', user.email);
  if (user.portal === 'school' && user.role === 'school_owner' && user.school_id) {
    const school = await db.prepare('SELECT * FROM schools WHERE id = ?').get(user.school_id);
    if (school && school.status === 'approved') {
      await db.prepare("UPDATE schools SET status = 'active', updated_at = ? WHERE id = ?").run(now(), school.id);
      await db.prepare('UPDATE schools SET owner_user_id = ? WHERE id = ?').run(user.id, school.id);
    }
    await audit(req, {
      action: 'school.owner.activated',
      entity: 'school',
      entityId: user.school_id,
      schoolId: user.school_id,
      actor: user,
    });
  }
  await audit(req, { action: 'auth.account.activated', entity: 'user', entityId: user.id, actor: user });
  res.json({ ok: true, email: user.email, portal: user.portal, role: user.role });
});

router.post('/forgot-password', resetLimiter, async (req, res) => {
  const email = clean(req.body.email, 200).toLowerCase();
  if (!isEmail(email)) return bad(res, 400, 'Enter a valid email address.');
  const user = await findUserByEmail(email);
  // Always return the same response so accounts cannot be enumerated.
  if (user && user.status !== 'deactivated') {
    const token = randomToken(32);
    await db
      .prepare(
        `INSERT INTO account_tokens (id, user_id, token_hash, purpose, expires_at, created_at)
         VALUES (?, ?, ?, 'password_reset', ?, ?)`
      )
      .run(newId(), user.id, sha256(token), new Date(Date.now() + 60 * 60 * 1000).toISOString(), now());
    const link = `${appUrl(req)}/reset-password?token=${token}`;
    await sendMail({
      to: user.email,
      subject: 'Reset your CIRCA password',
      text: `Use this link within 60 minutes to reset your CIRCA password: ${link}`,
      html: `<p>Use the link below within 60 minutes to reset your CIRCA password.</p><p><a href="${link}">Reset password</a></p>`,
    });
    await audit(req, { action: 'auth.password_reset.requested', entity: 'user', entityId: user.id, actor: user });
  }
  res.json({
    ok: true,
    message: 'If an account matches that email address, a password reset link has been sent.',
  });
});

router.post('/reset-password', resetLimiter, async (req, res) => {
  const token = clean(req.body.token, 200);
  const password = String(req.body.password || '');
  const passwordError = await validatePassword(password);
  if (passwordError) return bad(res, 400, passwordError, 'WEAK_PASSWORD');
  if (password !== String(req.body.confirm_password || '')) return bad(res, 400, 'Passwords do not match.');
  const row = await db.prepare("SELECT * FROM account_tokens WHERE token_hash = ? AND purpose = 'password_reset'").get(sha256(token));
  if (!row || row.consumed_at) return bad(res, 400, 'This reset link is not valid.', 'TOKEN_INVALID');
  if (new Date(row.expires_at).getTime() < Date.now()) return bad(res, 410, 'This reset link has expired.', 'TOKEN_EXPIRED');
  const user = await db.prepare('SELECT * FROM users WHERE id = ?').get(row.user_id);
  if (!user) return bad(res, 400, 'This reset link is not valid.');
  await db.prepare('UPDATE users SET password_hash = ?, updated_at = ?, failed_attempts = 0 WHERE id = ?').run(
    hashPassword(password),
    now(),
    user.id
  );
  await db.prepare('UPDATE account_tokens SET consumed_at = ? WHERE id = ?').run(now(), row.id);
  await revokeUserSessions(user.id);
  await audit(req, { action: 'auth.password_reset.completed', entity: 'user', entityId: user.id, actor: user });
  res.json({ ok: true });
});

// Every account holder — Academy, school staff, teacher or parent — can ask for a
// single-use link that lets them correct their own details. The link is sent to the
// address already on file, so possession of that mailbox is the proof of identity.
router.post('/request-profile-link', resetLimiter, async (req, res) => {
  const email = clean(req.body.email, 200).toLowerCase();
  if (!isEmail(email)) return bad(res, 400, 'Enter a valid email address.');
  const user = await findUserByEmail(email);
  if (user && user.status !== 'deactivated') {
    const token = randomToken(32);
    await db
      .prepare(
        `INSERT INTO profile_update_tokens (id, user_id, token_hash, expires_at, created_at)
         VALUES (?, ?, ?, ?, ?)`
      )
      .run(newId(), user.id, sha256(token), new Date(Date.now() + 60 * 60 * 1000).toISOString(), now());
    const link = `${appUrl(req)}/update-details?token=${token}`;
    await sendMail({
      to: user.email,
      subject: 'Update your CIRCA details',
      text: `Use this link within 60 minutes to review and correct the details on your CIRCA account: ${link}\n\nIf you did not ask for this, you can ignore this email.`,
      html: `<p>Use the link below within 60 minutes to review and correct the details on your CIRCA account.</p><p><a href="${link}">Update my details</a></p><p>If you did not ask for this, you can ignore this email.</p>`,
    });
    await audit(req, { action: 'auth.profile_link.requested', entity: 'user', entityId: user.id, actor: user });
  }
  res.json({
    ok: true,
    message: 'If an account matches that email address, a secure update link has been sent to it.',
  });
});

async function loadProfileLinkToken(token) {
  if (!token) return null;
  const row = await db.prepare('SELECT * FROM profile_update_tokens WHERE token_hash = ?').get(sha256(token));
  if (!row || row.consumed_at) return null;
  if (new Date(row.expires_at).getTime() < Date.now()) return null;
  return row;
}

router.get('/profile-link/:token', async (req, res) => {
  const row = await loadProfileLinkToken(clean(req.params.token, 200));
  if (!row) return bad(res, 410, 'This update link is not valid or has expired. Request a new one.', 'TOKEN_INVALID');
  const user = await db
    .prepare(
      `SELECT u.*, s.name AS school_name FROM users u LEFT JOIN schools s ON s.id = u.school_id WHERE u.id = ?`
    )
    .get(row.user_id);
  if (!user || !['active', 'invited'].includes(user.status)) {
    return bad(res, 403, 'This account is not available. Contact your school administrator or CIRCA Academy.');
  }
  res.json({
    valid: true,
    full_name: user.full_name,
    email: user.email,
    phone: user.phone || '',
    portal: user.portal,
    role_label: SCHOOL_ROLE_LABELS[user.role] || (user.is_academy_owner ? 'Academy Owner' : 'Platform Staff'),
    school_name: user.school_name || null,
    expires_at: row.expires_at,
  });
});

router.post('/profile-update', resetLimiter, async (req, res) => {
  const row = await loadProfileLinkToken(clean(req.body.token, 200));
  if (!row) return bad(res, 410, 'This update link is not valid or has expired. Request a new one.', 'TOKEN_INVALID');
  const user = await db.prepare('SELECT * FROM users WHERE id = ?').get(row.user_id);
  if (!user || !['active', 'invited'].includes(user.status)) {
    return bad(res, 403, 'This account is not available. Contact your school administrator or CIRCA Academy.');
  }
  const fullName = clean(req.body.full_name, 120);
  const email = clean(req.body.email, 200).toLowerCase();
  const phone = clean(req.body.phone, 40);
  if (fullName.length < 2) return bad(res, 400, 'Enter your full name.', 'INVALID_NAME');
  if (!isEmail(email)) return bad(res, 400, 'Enter a valid email address.', 'INVALID_EMAIL');
  const clash = await db.prepare('SELECT id FROM users WHERE lower(email) = lower(?) AND id <> ?').get(email, user.id);
  if (clash) return bad(res, 409, 'Another CIRCA account already uses that email address.', 'EMAIL_TAKEN');

  const emailChanged = email !== String(user.email).toLowerCase();
  await db.prepare('UPDATE users SET full_name = ?, email = ?, phone = ?, updated_at = ? WHERE id = ?').run(
    fullName,
    email,
    phone || null,
    now(),
    user.id
  );
  await db.prepare('UPDATE profile_update_tokens SET consumed_at = ? WHERE id = ?').run(now(), row.id);
  // A changed address is a change of identity, so every existing session is closed.
  if (emailChanged) await revokeUserSessions(user.id);
  await audit(req, {
    action: 'auth.profile.updated',
    entity: 'user',
    entityId: user.id,
    schoolId: user.school_id,
    actor: user,
    metadata: { email_changed: emailChanged },
  });
  res.json({ ok: true, email_changed: emailChanged, email });
});

router.post('/change-password', requireAuth, async (req, res) => {
  const current = String(req.body.current_password || '');
  const next = String(req.body.new_password || '');
  if (!verifyPassword(current, req.user.password_hash)) return bad(res, 401, 'Your current password is incorrect.');
  const passwordError = await validatePassword(next);
  if (passwordError) return bad(res, 400, passwordError, 'WEAK_PASSWORD');
  if (next !== String(req.body.confirm_password || '')) return bad(res, 400, 'Passwords do not match.');
  await db.prepare('UPDATE users SET password_hash = ?, must_change_password = 0, updated_at = ? WHERE id = ?').run(
    hashPassword(next),
    now(),
    req.user.id
  );
  await revokeUserSessions(req.user.id, req.sessionTokenHash);
  await audit(req, { action: 'auth.password.changed', entity: 'user', entityId: req.user.id });
  res.json({ ok: true });
});

module.exports = router;