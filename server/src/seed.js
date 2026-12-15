'use strict';

// Provisions the single CIRCA Academy owner. The owner is never created through
// public registration: it is provisioned privately from environment configuration.
const { db, now, newId, getSetting, setSetting } = require('./db');
const { hashPassword, sha256, revokeUserSessions } = require('./auth');

const FINGERPRINT_KEY = 'academy_owner_password_fingerprint';

// The configured owner identity is authoritative for the bootstrap account: a
// changed ACADEMY_OWNER_EMAIL / ACADEMY_OWNER_NAME is applied on the next start.
// A configured password is applied once per new value (tracked by a hash
// fingerprint), so a password changed inside the app is never reverted on restart.
function provisionAcademyOwner() {
  const email = (process.env.ACADEMY_OWNER_EMAIL || '').trim().toLowerCase();
  const password = process.env.ACADEMY_OWNER_PASSWORD || '';
  const name = (process.env.ACADEMY_OWNER_NAME || '').trim() || 'CIRCA Academy Owner';

  const existing = db.prepare('SELECT * FROM users WHERE is_academy_owner = 1').get();

  if (existing) {
    return reconcileOwner(existing, { email, password, name });
  }
  if (!email || !password) {
    console.warn(
      '[seed] ACADEMY_OWNER_EMAIL / ACADEMY_OWNER_PASSWORD are not configured. ' +
        'The Academy owner must be provisioned before Academy sign-in is possible.'
    );
    return { created: false, email: null };
  }
  if (password.length < 10) {
    console.warn('[seed] ACADEMY_OWNER_PASSWORD must be at least 10 characters. Academy owner not provisioned.');
    return { created: false, email: null };
  }
  const id = newId();
  db.prepare(
    `INSERT INTO users
      (id, email, password_hash, full_name, portal, role, is_academy_owner, status, permissions, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'academy', 'academy_owner', 1, 'active', '[]', ?, ?)`
  ).run(id, email, hashPassword(password), name, now(), now());
  setSetting(FINGERPRINT_KEY, sha256(password));
  console.log(`[seed] CIRCA Academy owner provisioned for ${email}`);
  return { created: true, email };
}

function reconcileOwner(existing, { email, password, name }) {
  let changed = false;

  if (email && email !== String(existing.email).toLowerCase()) {
    const clash = db.prepare('SELECT id FROM users WHERE lower(email) = lower(?) AND id <> ?').get(email, existing.id);
    if (clash) {
      console.warn(`[seed] ACADEMY_OWNER_EMAIL ${email} is already used by another account. Owner email left unchanged.`);
    } else {
      db.prepare('UPDATE users SET email = ?, updated_at = ? WHERE id = ?').run(email, now(), existing.id);
      console.log(`[seed] CIRCA Academy owner email updated to ${email}`);
      changed = true;
    }
  }

  if (name && name !== existing.full_name) {
    db.prepare('UPDATE users SET full_name = ?, updated_at = ? WHERE id = ?').run(name, now(), existing.id);
    changed = true;
  }

  if (password && password.length >= 10) {
    const fingerprint = sha256(password);
    if (getSetting(FINGERPRINT_KEY) !== fingerprint) {
      db.prepare('UPDATE users SET password_hash = ?, failed_attempts = 0, updated_at = ? WHERE id = ?').run(
        hashPassword(password),
        now(),
        existing.id
      );
      setSetting(FINGERPRINT_KEY, fingerprint);
      revokeUserSessions(existing.id);
      console.log('[seed] CIRCA Academy owner password updated from configuration');
      changed = true;
    }
  } else if (password) {
    console.warn('[seed] ACADEMY_OWNER_PASSWORD must be at least 10 characters. Owner password left unchanged.');
  }

  const current = db.prepare('SELECT email FROM users WHERE id = ?').get(existing.id);
  return { created: false, email: current ? current.email : existing.email, changed };
}

if (require.main === module) {
  provisionAcademyOwner();
}

module.exports = { provisionAcademyOwner };
