'use strict';

function clean(value, max = 500) {
  if (value === undefined || value === null) return '';
  return String(value).trim().slice(0, max);
}

function isEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(value || '').trim());
}

function isIsoDate(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(value || '')) && !Number.isNaN(new Date(value).getTime());
}

function missingFields(body, fields) {
  return fields.filter((field) => !clean(body[field], 2000));
}

function bad(res, status, error, code) {
  return res.status(status).json({ error, ...(code ? { code } : {}) });
}

function paginate(query) {
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
  return { page, limit, offset: (page - 1) * limit };
}

function appUrl(req) {
  return (process.env.APP_URL || req.headers.origin || 'http://localhost:3000').replace(/\/$/, '');
}

function maskEmail(email) {
  const value = String(email || '');
  const at = value.indexOf('@');
  if (at < 1) return value;
  return `${value[0]}***${value.slice(at)}`;
}

module.exports = { clean, isEmail, isIsoDate, missingFields, bad, paginate, appUrl, maskEmail };
