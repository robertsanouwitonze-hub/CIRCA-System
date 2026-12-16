'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { DB_PATH } = require('../db');

// SMTP credentials are stored encrypted at rest. The key comes from the host
// environment when one is supplied, otherwise it is generated once beside the
// database file so it lives and dies with the data it protects.
const KEY_PATH = path.join(path.dirname(DB_PATH), 'mail.key');

function loadKey() {
  const fromEnv = process.env.MAIL_SECRET_KEY || '';
  if (fromEnv.length >= 32) return crypto.createHash('sha256').update(fromEnv).digest();
  try {
    const existing = fs.readFileSync(KEY_PATH);
    if (existing.length === 32) return existing;
  } catch {
    /* first run: the key is generated below */
  }
  const generated = crypto.randomBytes(32);
  fs.mkdirSync(path.dirname(KEY_PATH), { recursive: true });
  fs.writeFileSync(KEY_PATH, generated, { mode: 0o600 });
  return generated;
}

let cachedKey = null;
function key() {
  if (!cachedKey) cachedKey = loadKey();
  return cachedKey;
}

function encrypt(plain) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key(), iv);
  const data = Buffer.concat([cipher.update(String(plain), 'utf8'), cipher.final()]);
  return `v1:${iv.toString('base64')}:${cipher.getAuthTag().toString('base64')}:${data.toString('base64')}`;
}

function decrypt(payload) {
  if (!payload) return '';
  const parts = String(payload).split(':');
  if (parts.length !== 4 || parts[0] !== 'v1') return '';
  const [, ivB64, tagB64, dataB64] = parts;
  try {
    const decipher = crypto.createDecipheriv('aes-256-gcm', key(), Buffer.from(ivB64, 'base64'));
    decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
    return Buffer.concat([decipher.update(Buffer.from(dataB64, 'base64')), decipher.final()]).toString('utf8');
  } catch {
    return '';
  }
}

module.exports = { encrypt, decrypt };
