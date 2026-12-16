'use strict';

const nodemailer = require('nodemailer');
const { db, now, newId, getSetting, setSetting } = require('./db');
const { encrypt, decrypt } = require('./lib/secretBox');

// Mail settings saved in the Academy portal take precedence over the host
// environment, so the platform can be pointed at a real provider without a
// redeploy. Until they are saved, the SMTP_* environment variables apply.
const KEYS = {
  host: 'mail_smtp_host',
  port: 'mail_smtp_port',
  secure: 'mail_smtp_secure',
  user: 'mail_smtp_user',
  password: 'mail_smtp_password_enc',
  from: 'mail_from',
};
const MAIL_SETTING_KEYS = Object.values(KEYS);

function envConfig() {
  return {
    host: process.env.SMTP_HOST || '',
    port: Number(process.env.SMTP_PORT || 1025),
    secure: String(process.env.SMTP_SECURE || '') === 'true',
    user: process.env.SMTP_USER || '',
    password: process.env.SMTP_PASSWORD || '',
    from: process.env.MAIL_FROM || 'CIRCA <no-reply@circa.rw>',
    source: 'environment',
  };
}

async function storedConfig() {
  const rows = await db
    .prepare(`SELECT key, value FROM platform_settings WHERE key IN (${MAIL_SETTING_KEYS.map(() => '?').join(', ')})`)
    .all(...MAIL_SETTING_KEYS);
  const saved = Object.fromEntries(rows.map((row) => [row.key, row.value]));
  if (!saved[KEYS.host]) return null;
  return {
    host: saved[KEYS.host],
    port: Number(saved[KEYS.port] || 587),
    secure: saved[KEYS.secure] === 'true',
    user: saved[KEYS.user] || '',
    password: decrypt(saved[KEYS.password]),
    from: saved[KEYS.from] || envConfig().from,
    source: 'settings',
  };
}

let cachedConfig = null;
let cachedTransport = null;
let cachedTransportKey = '';

// The effective configuration is resolved once at startup (and again whenever it
// is saved or reset), so the rest of the server can read it synchronously.
async function loadMailConfig() {
  const stored = await storedConfig();
  const next = stored || envConfig();
  const changed = !cachedConfig || JSON.stringify(cachedConfig) !== JSON.stringify(next);
  cachedConfig = next;
  if (changed) forgetTransport();
  return cachedConfig;
}

function config() {
  if (!cachedConfig) cachedConfig = envConfig();
  return cachedConfig;
}

function transport() {
  const cfg = config();
  if (!cfg.host) return null;
  const key = `${cfg.host}:${cfg.port}:${cfg.secure}:${cfg.user}:${cfg.password}`;
  if (!cachedTransport || key !== cachedTransportKey) {
    cachedTransport = nodemailer.createTransport({
      host: cfg.host,
      port: cfg.port,
      secure: Boolean(cfg.secure),
      auth: cfg.user ? { user: cfg.user, pass: cfg.password } : undefined,
      connectionTimeout: 5000,
      greetingTimeout: 5000,
      socketTimeout: 8000,
    });
    cachedTransportKey = key;
  }
  return cachedTransport;
}

function forgetTransport() {
  cachedTransport = null;
  cachedTransportKey = '';
}

function isConfigured() {
  return Boolean(config().host);
}

async function emailEnabled() {
  return (await getSetting('email_notifications_enabled')) === '1';
}

// Never exposes the stored password: only whether one is saved.
function publicConfig() {
  const cfg = config();
  return {
    configured: Boolean(cfg.host),
    source: cfg.host ? cfg.source : 'none',
    host: cfg.host || '',
    port: cfg.port,
    secure: Boolean(cfg.secure),
    user: cfg.user || '',
    password_set: Boolean(cfg.password),
    from: cfg.from,
  };
}

async function saveMailConfig(input) {
  const host = String(input.host || '').trim();
  const port = Number(input.port);
  if (!host) throw new Error('Enter the SMTP server hostname.');
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Enter a valid SMTP port (1–65535).');
  const from = String(input.from || '').trim() || envConfig().from;
  const user = String(input.user || '').trim();
  const secure = input.secure === true || input.secure === 'true';
  const password = input.password === undefined || input.password === null ? '' : String(input.password);
  const savedPassword = (await getSetting(KEYS.password)) || '';

  await setSetting(KEYS.host, host);
  await setSetting(KEYS.port, String(port));
  await setSetting(KEYS.secure, secure ? 'true' : 'false');
  await setSetting(KEYS.user, user);
  await setSetting(KEYS.from, from);
  // An empty password field means "keep the saved one" so the form never has to
  // resend a secret it cannot display.
  if (password) await setSetting(KEYS.password, encrypt(password));
  else if (!savedPassword) await setSetting(KEYS.password, '');

  await loadMailConfig();
  return publicConfig();
}

async function resetMailConfig() {
  await db
    .prepare(`DELETE FROM platform_settings WHERE key IN (${MAIL_SETTING_KEYS.map(() => '?').join(', ')})`)
    .run(...MAIL_SETTING_KEYS);
  await loadMailConfig();
  return publicConfig();
}

async function record({ to, subject, kind, status, detail }) {
  try {
    await db
      .prepare(
        'INSERT INTO email_deliveries (id, to_email, subject, kind, status, detail, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
      )
      .run(newId(), String(to || ''), subject || null, kind || null, status, detail ? String(detail).slice(0, 300) : null, now());
  } catch (err) {
    console.error('[mail] could not record delivery', err.message);
  }
}

async function sendMail({ to, subject, text, html, kind = 'notification' }) {
  if (!to) {
    await record({ to, subject, kind, status: 'failed', detail: 'missing_recipient' });
    return { delivered: false, status: 'failed', reason: 'missing_recipient' };
  }
  if (!isConfigured()) {
    await record({ to, subject, kind, status: 'not_configured', detail: 'no_smtp_host' });
    return { delivered: false, status: 'not_configured', reason: 'email_not_configured' };
  }
  if (!(await emailEnabled())) {
    await record({ to, subject, kind, status: 'not_configured', detail: 'email_notifications_disabled' });
    return { delivered: false, status: 'not_configured', reason: 'email_notifications_disabled' };
  }
  try {
    const info = await transport().sendMail({ from: config().from, to, subject, text, html });
    const accepted = Array.isArray(info.accepted) ? info.accepted.length > 0 : true;
    await record({
      to,
      subject,
      kind,
      status: accepted ? 'delivered' : 'failed',
      detail: accepted ? info.messageId : 'recipient_rejected',
    });
    return { delivered: accepted, status: accepted ? 'delivered' : 'failed', id: info.messageId };
  } catch (err) {
    const detail = String((err && err.message) || err).slice(0, 300);
    await db
      .prepare('INSERT INTO platform_health_events (id, service, status, message, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(newId(), 'email', 'degraded', detail, now());
    await record({ to, subject, kind, status: 'failed', detail });
    return { delivered: false, status: 'failed', reason: 'smtp_error', error: detail };
  }
}

async function sendTestEmail(to) {
  return sendMail({
    to,
    kind: 'test',
    subject: 'CIRCA email delivery test',
    text: 'This is a test message from CIRCA. If you can read it, the platform can deliver email.',
    html: '<p>This is a test message from <strong>CIRCA</strong>. If you can read it, the platform can deliver email.</p>',
  });
}

async function listDeliveries(limit = 20) {
  return db
    .prepare('SELECT id, to_email, subject, kind, status, detail, created_at FROM email_deliveries ORDER BY created_at DESC LIMIT ?')
    .all(Math.max(1, Math.min(100, Number(limit) || 20)));
}

async function deliverySummary() {
  return db.prepare('SELECT status, COUNT(*) AS count FROM email_deliveries GROUP BY status').all();
}

// Notifications are always recorded in-app. Email delivery is only marked as
// delivered when the mail service actually accepted the message.
async function notify({ userId, schoolId, type, title, body, link, emailTo, emailSubject }) {
  const id = newId();
  await db
    .prepare(
      `INSERT INTO notifications (id, user_id, school_id, type, title, body, link, delivery_status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(id, userId || null, schoolId || null, type, title, body || null, link || null, 'in_app', now());
  if (emailTo) {
    const result = await sendMail({
      to: emailTo,
      kind: 'notification',
      subject: emailSubject || title,
      text: `${body || title}\n\n— CIRCA`,
    });
    await db
      .prepare('UPDATE notifications SET delivery_status = ? WHERE id = ?')
      .run(
        result.delivered ? 'delivered' : result.status === 'not_configured' ? 'not_configured' : 'failed',
        id
      );
    return { id, delivery: result.status };
  }
  return { id, delivery: 'in_app' };
}

module.exports = {
  isConfigured,
  emailEnabled,
  loadMailConfig,
  sendMail,
  sendTestEmail,
  notify,
  publicConfig,
  saveMailConfig,
  resetMailConfig,
  listDeliveries,
  deliverySummary,
};
