'use strict';

const express = require('express');
const { db, now, newId } = require('../db');
const { requireAuth, hasPermission, SCHOOL_ROLE_LABELS } = require('../auth');
const { notify } = require('../mail');
const { audit } = require('../audit');
const { clean, missingFields, bad, paginate } = require('../lib/validate');

const router = express.Router();
router.use(requireAuth);

function audienceFor(user) {
  if (user.portal === 'academy') return null;
  if (user.portal === 'parent' || user.role === 'parent') return ['all', 'parents'];
  if (['teacher', 'academic_staff'].includes(user.role)) return ['all', 'staff', 'teachers'];
  return ['all', 'staff'];
}

router.get('/notifications', async (req, res) => {
  const { limit } = paginate(req.query);
  const notifications = await db
    .prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT ?')
    .all(req.user.id, limit);
  const unread = (await db
    .prepare('SELECT COUNT(*) AS c FROM notifications WHERE user_id = ? AND read_at IS NULL')
    .get(req.user.id)).c;
  res.json({ notifications, unread });
});

router.post('/notifications/:id/read', async (req, res) => {
  const row = await db.prepare('SELECT id FROM notifications WHERE id = ? AND user_id = ?').get(req.params.id, req.user.id);
  if (!row) return bad(res, 404, 'Notification not found.');
  await db.prepare('UPDATE notifications SET read_at = ? WHERE id = ?').run(now(), row.id);
  res.json({ ok: true });
});

router.post('/notifications/read-all', async (req, res) => {
  await db.prepare('UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL').run(now(), req.user.id);
  res.json({ ok: true });
});

router.get('/announcements', async (req, res) => {
  const audience = audienceFor(req.user);
  if (req.user.portal === 'academy') {
    return res.json({
      announcements: await db
        .prepare('SELECT * FROM announcements WHERE school_id IS NULL ORDER BY created_at DESC LIMIT 50')
        .all(),
    });
  }
  const placeholders = audience.map(() => '?').join(',');
  const rows = await db
    .prepare(
      `SELECT a.*, s.name AS school_name FROM announcements a LEFT JOIN schools s ON s.id = a.school_id
       WHERE (a.school_id = ? OR a.school_id IS NULL) AND a.audience IN (${placeholders})
       ORDER BY a.created_at DESC LIMIT 50`
    )
    .all(req.user.school_id, ...audience);
  res.json({ announcements: rows });
});

router.post('/announcements', async (req, res) => {
  const missing = missingFields(req.body, ['title', 'body']);
  if (missing.length) return bad(res, 400, 'Enter a title and message.');
  const title = clean(req.body.title, 160);
  const body = clean(req.body.body, 4000);
  if (req.user.portal === 'academy') {
    if (!req.user.is_academy_owner) return bad(res, 403, 'Only the Academy owner can publish platform announcements.');
    const id = newId();
    await db.prepare('INSERT INTO announcements (id, school_id, title, body, audience, author_id, author_name, created_at) VALUES (?, NULL, ?, ?, ?, ?, ?, ?)').run(
      id,
      title,
      body,
      'all',
      req.user.id,
      req.user.full_name,
      now()
    );
    await audit(req, { action: 'platform.announcement.published', entity: 'announcement', entityId: id });
    return res.status(201).json({ id });
  }
  if (!hasPermission(req.user, 'announcements.manage')) {
    return bad(res, 403, 'You do not have permission to publish announcements.');
  }
  if (!req.user.school_id) return bad(res, 403, 'No school context.');
  const audience = clean(req.body.audience, 20) || 'all';
  if (!['all', 'staff', 'teachers', 'parents'].includes(audience)) return bad(res, 400, 'Select a valid audience.');
  const id = newId();
  await db.prepare('INSERT INTO announcements (id, school_id, title, body, audience, author_id, author_name, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(
    id,
    req.user.school_id,
    title,
    body,
    audience,
    req.user.id,
    req.user.full_name,
    now()
  );
  await audit(req, { action: 'school.announcement.published', entity: 'announcement', entityId: id, metadata: { audience } });
  res.status(201).json({ id });
});

router.get('/directory', async (req, res) => {
  if (req.user.portal === 'academy') {
    return res.json({
      contacts: (await db
        .prepare("SELECT id, full_name, role FROM users WHERE portal = 'academy' AND status = 'active' AND id <> ?")
        .all(req.user.id))
        .map((u) => ({ ...u, role_label: u.role === 'academy_owner' ? 'Academy Owner' : 'Platform Staff' })),
    });
  }
  const contacts = (await db
    .prepare(
      `SELECT id, full_name, role FROM users WHERE school_id = ? AND status = 'active' AND id <> ?
       AND (${req.user.portal === 'parent' ? "role IN ('school_owner','teacher','academic_staff')" : "role <> 'parent' OR role = 'parent'"})
       ORDER BY role, full_name`
    )
    .all(req.user.school_id, req.user.id))
    .map((u) => ({ ...u, role_label: SCHOOL_ROLE_LABELS[u.role] || u.role }));
  res.json({ contacts });
});

function canMessage(req, other) {
  if (!other || other.id === req.user.id) return false;
  if (req.user.portal === 'academy') return other.portal === 'academy';
  if (other.portal !== 'school' && other.portal !== 'parent') return false;
  if (other.school_id !== req.user.school_id) return false;
  if (req.user.portal === 'parent') return other.role !== 'parent';
  return true;
}

router.get('/messages', async (req, res) => {
  const rows = await db
    .prepare(
      `SELECT * FROM messages WHERE sender_id = ? OR recipient_id = ? ORDER BY created_at DESC LIMIT 200`
    )
    .all(req.user.id, req.user.id);
  const threads = new Map();
  for (const message of rows) {
    const key = message.thread_id || message.id;
    if (!threads.has(key)) {
      const otherId = message.sender_id === req.user.id ? message.recipient_id : message.sender_id;
      threads.set(key, {
        thread_id: key,
        subject: message.subject || '(no subject)',
        other_id: otherId,
        other_name: message.sender_id === req.user.id ? message.recipient_name : message.sender_name,
        last_message: message.body.slice(0, 160),
        last_at: message.created_at,
        unread: 0,
      });
    }
    if (message.recipient_id === req.user.id && !message.read_at) {
      threads.get(key).unread += 1;
    }
  }
  res.json({ threads: Array.from(threads.values()) });
});

router.get('/messages/thread/:threadId', async (req, res) => {
  const messages = await db
    .prepare(
      `SELECT * FROM messages WHERE thread_id = ? AND (sender_id = ? OR recipient_id = ?) ORDER BY created_at`
    )
    .all(req.params.threadId, req.user.id, req.user.id);
  if (!messages.length) return bad(res, 404, 'Conversation not found.');
  await db.prepare('UPDATE messages SET read_at = ? WHERE thread_id = ? AND recipient_id = ? AND read_at IS NULL').run(
    now(),
    req.params.threadId,
    req.user.id
  );
  res.json({ messages });
});

router.post('/messages', async (req, res) => {
  const missing = missingFields(req.body, ['recipient_id', 'body']);
  if (missing.length) return bad(res, 400, 'Choose a recipient and write a message.');
  const recipient = await db.prepare('SELECT * FROM users WHERE id = ?').get(clean(req.body.recipient_id, 60));
  if (!canMessage(req, recipient)) return bad(res, 403, 'You cannot message this account.');
  const id = newId();
  await db.prepare(
    `INSERT INTO messages (id, school_id, thread_id, sender_id, sender_name, recipient_id, recipient_name, subject, body, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    req.user.school_id || null,
    id,
    req.user.id,
    req.user.full_name,
    recipient.id,
    recipient.full_name,
    clean(req.body.subject, 200) || null,
    clean(req.body.body, 5000),
    now()
  );
  notify({
    userId: recipient.id,
    schoolId: req.user.school_id,
    type: 'message',
    title: `New message from ${req.user.full_name}`,
    body: clean(req.body.subject, 200) || clean(req.body.body, 160),
    link: `/messages?thread=${id}`,
    emailTo: recipient.email,
  }).catch(() => {});
  await audit(req, { action: 'message.sent', entity: 'message', entityId: id, metadata: { recipient: recipient.id } });
  res.status(201).json({ id, thread_id: id });
});

router.post('/messages/thread/:threadId/reply', async (req, res) => {
  const body = clean(req.body.body, 5000);
  if (!body) return bad(res, 400, 'Write a message.');
  const messages = await db
    .prepare('SELECT * FROM messages WHERE thread_id = ? AND (sender_id = ? OR recipient_id = ?) ORDER BY created_at')
    .all(req.params.threadId, req.user.id, req.user.id);
  if (!messages.length) return bad(res, 404, 'Conversation not found.');
  const otherId = messages[messages.length - 1].sender_id === req.user.id ? messages[messages.length - 1].recipient_id : messages[messages.length - 1].sender_id;
  const recipient = await db.prepare('SELECT * FROM users WHERE id = ?').get(otherId);
  if (!canMessage(req, recipient)) return bad(res, 403, 'You cannot message this account.');
  const id = newId();
  await db.prepare(
    `INSERT INTO messages (id, school_id, thread_id, sender_id, sender_name, recipient_id, recipient_name, subject, body, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    req.user.school_id || null,
    req.params.threadId,
    req.user.id,
    req.user.full_name,
    recipient.id,
    recipient.full_name,
    messages[0].subject,
    body,
    now()
  );
  notify({
    userId: recipient.id,
    schoolId: req.user.school_id,
    type: 'message',
    title: `New message from ${req.user.full_name}`,
    body: body.slice(0, 160),
    link: `/messages?thread=${req.params.threadId}`,
    emailTo: recipient.email,
  }).catch(() => {});
  res.status(201).json({ id });
});

module.exports = router;