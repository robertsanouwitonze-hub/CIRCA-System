'use strict';

// Provisions the single CIRCA Academy owner. The owner is never created through
// public registration: it is provisioned privately from environment configuration.
const { db, now, newId } = require('./db');
const { hashPassword } = require('./auth');

function provisionAcademyOwner() {
  const email = (process.env.ACADEMY_OWNER_EMAIL || '').trim().toLowerCase();
  const password = process.env.ACADEMY_OWNER_PASSWORD || '';
  const name = process.env.ACADEMY_OWNER_NAME || 'CIRCA Academy Owner';

  const existing = db.prepare('SELECT * FROM users WHERE is_academy_owner = 1').get();
  if (existing) {
    return { created: false, email: existing.email };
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
  console.log(`[seed] CIRCA Academy owner provisioned for ${email}`);
  return { created: true, email };
}

if (require.main === module) {
  provisionAcademyOwner();
}

module.exports = { provisionAcademyOwner };
