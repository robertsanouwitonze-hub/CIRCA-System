'use strict';

const express = require('express');
const rateLimit = require('express-rate-limit');
const { db, now, newId } = require('../db');
const { createSession, publicUser, sha256, randomToken } = require('../auth');
const { sendMail, isConfigured } = require('../mail');
const { audit } = require('../audit');
const { provisionAcademyOwner } = require('../seed');
const { clean, isEmail, bad, appUrl, maskEmail } = require('../lib/validate');

const router = express.Router();

const linkLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many sign-in link requests. Please try again in a few minutes.' },
});

const LINK_TTL_MINUTES = 30;

async function findAcademyUser(email) {
  return db
    .prepare(
      `SELECT u.*, s.name AS school_name, s.status AS school_status
       FROM users u LEFT JOIN schools s ON s.id = u.school_id
       WHERE lower(u.email) = lower(?) AND u.portal = 'academy'`
    )
    .get(email);
}

// Academy sign-in is passwordless: the owner enters their email and receives a
// single-use link. The response never reveals whether an account exists.
router.post('/link', linkLimiter, async (req, res) => {
  const email = clean(req.body.email, 200).toLowerCase();
  if (!isEmail(email)) return bad(res, 400, 'Enter a valid email address.');

  let user = await findAcademyUser(email);

  // The configured owner may not exist yet on a fresh install: the first link
  // request for that address provisions the account so the owner can join.
  const configuredOwner = (process.env.ACADEMY_OWNER_EMAIL || '').trim().toLowerCase();
  if (!user && configuredOwner && email === configuredOwner) {
    await provisionAcademyOwner();
    user = await findAcademyUser(email);
  }

  const generic = {
    message: `If ${maskEmail(email)} belongs to a CIRCA Academy account, a sign-in link is on its way. The link expires in ${LINK_TTL_MINUTES} minutes.`,
  };

  if (!user || !['active', 'invited'].includes(user.status)) {
    await audit(req, { action: 'auth.academy.link.skipped', entity: 'user', metadata: { email: maskEmail(email) } });
    return res.json(generic);
  }

  const token = randomToken(32);
  const id = newId();
  await db
    .prepare(
      `INSERT INTO academy_login_tokens (id, user_id, token_hash, expires_at, created_at)
       VALUES (?, ?, ?, ?, ?)`
    )
    .run(id, user.id, sha256(token), new Date(Date.now() + LINK_TTL_MINUTES * 60 * 1000).toISOString(), now());

  const link = `${appUrl(req)}/academy/join?token=${token}`;
  const result = await sendMail({
    to: user.email,
    kind: 'academy_link',
    subject: 'Your CIRCA Academy sign-in link',
    text: `Use this link to sign in to CIRCA Academy: ${link}\n\nThe link can be used once and expires in ${LINK_TTL_MINUTES} minutes.`,
    html: `<p>Use this link to sign in to <strong>CIRCA Academy</strong>:</p><p><a href="${link}">Sign in to CIRCA Academy</a></p><p>The link can be used once and expires in ${LINK_TTL_MINUTES} minutes.</p>`,
  });

  if (!result.delivered) {
    await db.prepare('DELETE FROM academy_login_tokens WHERE id = ?').run(id);
    const configured = isConfigured();
    return bad(
      res,
      503,
      configured
        ? 'The sign-in email could not be delivered right now. Please try again shortly.'
        : 'Email delivery is not configured on this platform yet, so a sign-in link cannot be sent. Platform administration must configure an email service.',
      'EMAIL_UNAVAILABLE'
    );
  }

  await audit(req, { action: 'auth.academy.link.sent', entity: 'user', entityId: user.id, actor: user });
  return res.json(generic);
});

// Consumes the emailed link and starts an Academy session.
router.post('/link/consume', linkLimiter, async (req, res) => {
  const token = clean(req.body.token, 200);
  if (!token) return bad(res, 400, 'This sign-in link is incomplete.');

  const row = await db.prepare('SELECT * FROM academy_login_tokens WHERE token_hash = ?').get(sha256(token));
  if (!row || row.consumed_at) {
    return bad(res, 400, 'This sign-in link is no longer valid. Request a new one.', 'LINK_INVALID');
  }
  if (new Date(row.expires_at).getTime() < Date.now()) {
    return bad(res, 400, 'This sign-in link has expired. Request a new one.', 'LINK_EXPIRED');
  }

  const user = await db
    .prepare(
      `SELECT u.*, s.name AS school_name, s.status AS school_status
       FROM users u LEFT JOIN schools s ON s.id = u.school_id WHERE u.id = ?`
    )
    .get(row.user_id);
  if (!user || user.portal !== 'academy' || !['active', 'invited'].includes(user.status)) {
    return bad(res, 403, 'This Academy account is not active.');
  }

  await db.prepare('UPDATE academy_login_tokens SET consumed_at = ? WHERE id = ?').run(now(), row.id);
  const session = await createSession(user.id, req, res);
  await db.prepare('UPDATE users SET last_login_at = ? WHERE id = ?').run(now(), user.id);
  await audit(req, {
    action: 'auth.academy.link.used',
    entity: 'user',
    entityId: user.id,
    actor: user,
    metadata: { method: 'email_link' },
  });

  return res.json({ user: publicUser({ ...user, last_login_at: now() }), expires_at: session.expires });
});

module.exports = router;
