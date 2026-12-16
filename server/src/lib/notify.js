'use strict';

const { db } = require('../db');
const { notify } = require('../mail');

async function academyOwner() {
  return db.prepare('SELECT * FROM users WHERE is_academy_owner = 1').get();
}

async function schoolOwner(schoolId) {
  return db
    .prepare("SELECT * FROM users WHERE school_id = ? AND role = 'school_owner' AND status IN ('active','invited')")
    .get(schoolId);
}

async function notifyAcademy({ type, title, body, link }) {
  const owner = await academyOwner();
  if (!owner) return { delivery: 'not_configured' };
  return notify({
    userId: owner.id,
    type,
    title,
    body,
    link,
    emailTo: owner.email,
    emailSubject: `CIRCA Academy — ${title}`,
  });
}

async function notifySchoolOwner(schoolId, { type, title, body, link }) {
  const owner = await schoolOwner(schoolId);
  if (!owner) return { delivery: 'not_configured' };
  return notify({
    userId: owner.id,
    schoolId,
    type,
    title,
    body,
    link,
    emailTo: owner.email,
    emailSubject: `CIRCA — ${title}`,
  });
}

module.exports = { academyOwner, schoolOwner, notifyAcademy, notifySchoolOwner };
