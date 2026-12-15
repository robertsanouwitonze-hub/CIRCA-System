'use strict';

const nodemailer = require('nodemailer');
const { db, now, newId, getSetting } = require('./db');

const host = process.env.SMTP_HOST || '';
const port = Number(process.env.SMTP_PORT || 1025);
const user = process.env.SMTP_USER || '';
const pass = process.env.SMTP_PASSWORD || '';
const from = process.env.MAIL_FROM || 'CIRCA <no-reply@circa.rw>';

let transporter = null;
if (host) {
  transporter = nodemailer.createTransport({
    host,
    port,
    secure: String(process.env.SMTP_SECURE || '') === 'true',
    auth: user ? { user, pass } : undefined,
    connectionTimeout: 5000,
    greetingTimeout: 5000,
    socketTimeout: 8000,
  });
}

function isConfigured() {
  return Boolean(transporter);
}

function emailEnabled() {
  return getSetting('email_notifications_enabled') === '1';
}

async function sendMail({ to, subject, text, html }) {
  if (!to) return { delivered: false, status: 'failed', reason: 'missing_recipient' };
  if (!transporter || !emailEnabled()) {
    return { delivered: false, status: 'not_configured', reason: 'email_not_configured' };
  }
  try {
    const info = await transporter.sendMail({ from, to, subject, text, html });
    const accepted = Array.isArray(info.accepted) ? info.accepted.length > 0 : true;
    return { delivered: accepted, status: accepted ? 'delivered' : 'failed', id: info.messageId };
  } catch (err) {
    db.prepare(
      'INSERT INTO platform_health_events (id, service, status, message, created_at) VALUES (?, ?, ?, ?, ?)'
    ).run(newId(), 'email', 'degraded', String(err.message || err).slice(0, 300), now());
    return { delivered: false, status: 'failed', reason: 'smtp_error' };
  }
}

// Notifications are always recorded in-app. Email delivery is only marked as
// delivered when the mail service actually accepted the message.
async function notify({ userId, schoolId, type, title, body, link, emailTo, emailSubject }) {
  const id = newId();
  db.prepare(
    `INSERT INTO notifications (id, user_id, school_id, type, title, body, link, delivery_status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(id, userId || null, schoolId || null, type, title, body || null, link || null, 'in_app', now());
  if (emailTo) {
    const result = await sendMail({
      to: emailTo,
      subject: emailSubject || title,
      text: `${body || title}\n\n— CIRCA`,
    });
    db.prepare('UPDATE notifications SET delivery_status = ? WHERE id = ?').run(
      result.delivered ? 'delivered' : result.status === 'not_configured' ? 'not_configured' : 'failed',
      id
    );
    return { id, delivery: result.status };
  }
  return { id, delivery: 'in_app' };
}

module.exports = { isConfigured, emailEnabled, sendMail, notify, mailFrom: from };
