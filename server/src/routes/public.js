'use strict';

const express = require('express');
const rateLimit = require('express-rate-limit');
const { db, now, newId, getSetting } = require('../db');
const { sha256 } = require('../auth');
const { notifyAcademy } = require('../lib/notify');
const { audit } = require('../audit');
const { clean, isEmail, missingFields, bad, appUrl } = require('../lib/validate');

const router = express.Router();

const applicationLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many submissions. Please try again later.' },
});

const SCHOOL_TYPES = ['primary', 'secondary', 'combined', 'other'];
const POSITIONS = ['headteacher', 'director', 'representative'];

async function invitationState(rawToken) {
  const invitation = await db
    .prepare('SELECT * FROM school_invitations WHERE token_hash = ?')
    .get(sha256(String(rawToken || '')));
  if (!invitation) return { ok: false, reason: 'invalid', message: 'This registration link is not valid.' };
  if (invitation.revoked_at) return { ok: false, reason: 'revoked', message: 'This registration link has been revoked.' };
  if (new Date(invitation.expires_at).getTime() < Date.now()) {
    return { ok: false, reason: 'expired', message: 'This registration link has expired.' };
  }
  if (invitation.uses >= invitation.max_uses) {
    return { ok: false, reason: 'used', message: 'This registration link has already been used.' };
  }
  return { ok: true, invitation };
}

router.get('/config', async (req, res) => {
  res.json({
    platform_name: await getSetting('platform_name'),
    platform_tagline: await getSetting('platform_tagline'),
    support_email: await getSetting('support_email'),
    public_registration_enabled: (await getSetting('public_registration_enabled')) === '1',
    invitation_expiry_days: Number((await getSetting('invitation_expiry_days')) || 14),
  });
});

router.get('/school-invitation/:token', async (req, res) => {
  const state = await invitationState(req.params.token);
  if (!state.ok) return res.status(410).json({ valid: false, reason: state.reason, error: state.message });
  const inv = state.invitation;
  res.json({
    valid: true,
    expires_at: inv.expires_at,
    remaining_uses: inv.max_uses - inv.uses,
    note: inv.note || null,
  });
});

router.post('/applications', applicationLimiter, async (req, res) => {
  const publicEnabled = (await getSetting('public_registration_enabled')) === '1';
  const token = clean(req.body.invitation_token, 200);
  let invitation = null;
  if (token) {
    const state = await invitationState(token);
    if (!state.ok) return res.status(410).json({ error: state.message, code: 'INVITATION_INVALID' });
    invitation = state.invitation;
  } else if (!publicEnabled) {
    return bad(
      res,
      403,
      'Public school registration is currently closed. Please contact CIRCA Academy for an invitation link.',
      'REGISTRATION_CLOSED'
    );
  }

  const missing = missingFields(req.body, [
    'school_name',
    'school_type',
    'district',
    'contact_name',
    'contact_position',
    'contact_email',
  ]);
  if (missing.length) return bad(res, 400, `Please complete all required fields (${missing.join(', ')}).`);
  const schoolType = clean(req.body.school_type, 20);
  if (!SCHOOL_TYPES.includes(schoolType)) return bad(res, 400, 'Select a valid school type.');
  const position = clean(req.body.contact_position, 30);
  if (!POSITIONS.includes(position)) return bad(res, 400, 'Select a valid position.');
  const contactEmail = clean(req.body.contact_email, 200).toLowerCase();
  if (!isEmail(contactEmail)) return bad(res, 400, 'Enter a valid official email address.');

  const existing = await db
    .prepare("SELECT id FROM school_applications WHERE lower(contact_email) = ? AND status IN ('pending','info_requested')")
    .get(contactEmail);
  if (existing) {
    return bad(
      res,
      409,
      'An application with this contact email is already under review. CIRCA Academy will contact you about its progress.',
      'APPLICATION_EXISTS'
    );
  }
  const existingUser = await db.prepare('SELECT id FROM users WHERE lower(email) = ?').get(contactEmail);
  if (existingUser) {
    return bad(res, 409, 'An account already exists with this email address. Please sign in instead.');
  }

  const id = newId();
  const createdAt = now();
  try {
    await db.transaction(async (tx) => {
      if (invitation) {
        const claimed = await tx
          .prepare(
            `UPDATE school_invitations SET uses = uses + 1
             WHERE id = ? AND revoked_at IS NULL AND uses < max_uses AND expires_at > ?`
          )
          .run(invitation.id, createdAt);
        if (claimed.changes !== 1) throw Object.assign(new Error('invitation_unavailable'), { code: 'INVITATION_INVALID' });
      }
      await tx
        .prepare(
          `INSERT INTO school_applications
            (id, invitation_id, school_name, school_type, district, sector, address, contact_name, contact_position,
             contact_email, contact_phone, additional_info, status, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)`
        )
        .run(
          id,
          invitation ? invitation.id : null,
          clean(req.body.school_name, 160),
          schoolType,
          clean(req.body.district, 80),
          clean(req.body.sector, 120),
          clean(req.body.address, 240),
          clean(req.body.contact_name, 120),
          position,
          contactEmail,
          clean(req.body.contact_phone, 40),
          clean(req.body.additional_info, 2000),
          createdAt,
          createdAt
        );
    });
  } catch (err) {
    if (err.code === 'INVITATION_INVALID') {
      return res.status(410).json({ error: 'This registration link is no longer available.', code: 'INVITATION_INVALID' });
    }
    throw err;
  }

  await audit(req, {
    action: 'school.application.submitted',
    entity: 'school_application',
    entityId: id,
    metadata: { school_name: clean(req.body.school_name, 160), email: contactEmail, invitation: Boolean(invitation) },
  });
  notifyAcademy({
    type: 'school_application',
    title: 'New school application',
    body: `${clean(req.body.school_name, 160)} submitted a registration application.`,
    link: `/academy/applications`,
  }).catch(() => {});
  res.status(201).json({
    id,
    status: 'pending',
    message: 'Your application has been submitted. CIRCA Academy will review it and contact you by email.',
  });
});

router.post('/contact', applicationLimiter, async (req, res) => {
  const missing = missingFields(req.body, ['name', 'email', 'message']);
  if (missing.length) return bad(res, 400, 'Please complete your name, email and message.');
  const email = clean(req.body.email, 200).toLowerCase();
  if (!isEmail(email)) return bad(res, 400, 'Enter a valid email address.');
  const id = newId();
  await db.prepare('INSERT INTO contact_messages (id, name, email, message, created_at) VALUES (?, ?, ?, ?, ?)').run(
    id,
    clean(req.body.name, 120),
    email,
    clean(req.body.message, 3000),
    now()
  );
  await audit(req, { action: 'platform.contact.received', entity: 'contact_message', entityId: id, metadata: { email } });
  notifyAcademy({
    type: 'contact_message',
    title: 'New support message',
    body: `${clean(req.body.name, 120)} (${email}) sent a message through the CIRCA website.`,
    link: `/academy/overview`,
  }).catch(() => {});
  res.status(201).json({ ok: true, message: 'Thank you — your message has been received by CIRCA Academy.' });
});

module.exports = router;