'use strict';

require('./lib/asyncErrors');

const express = require('express');
const cookieParser = require('cookie-parser');
const helmet = require('helmet');
const { db, init, addHealthEvent } = require('./db');
const { loadMailConfig } = require('./mail');
const { provisionAcademyOwner } = require('./seed');

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(helmet({ contentSecurityPolicy: false, crossOriginResourcePolicy: false }));
app.use(express.json({ limit: '10mb' }));
app.use(cookieParser());

app.get('/api/health', async (req, res) => {
  try {
    await db.prepare('SELECT 1').get();
    res.json({ status: 'ok', database: 'operational', uptime_seconds: Math.round(process.uptime()) });
  } catch (err) {
    res.status(503).json({ status: 'degraded', database: 'unavailable' });
  }
});

app.use('/api/public', require('./routes/public'));
app.use('/api/auth/academy', require('./routes/academyLogin'));
app.use('/api/auth', require('./routes/auth'));
app.use('/api/academy', require('./routes/academy'));
app.use('/api/school/students', require('./routes/students'));
app.use('/api/school', require('./routes/school'));
app.use('/api/teaching', require('./routes/teacher'));
app.use('/api/permissions', require('./routes/permissions'));
app.use('/api/welfare', require('./routes/welfare'));
app.use('/api/parent', require('./routes/parent'));
app.use('/api', require('./routes/comms'));

app.use('/api', (req, res) => res.status(404).json({ error: 'Not found.' }));

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  console.error('[error]', err && err.message ? err.message : err);
  addHealthEvent('api', 'error', String((err && err.message) || err).slice(0, 300)).catch(() => {});
  if (res.headersSent) return;
  res.status(500).json({ error: 'An unexpected error occurred. Please try again.' });
});

const PORT = Number(process.env.PORT || 8000);

async function start() {
  await init();
  await loadMailConfig();
  const owner = await provisionAcademyOwner();
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[circa] API listening on 0.0.0.0:${PORT}`);
    console.log(`[circa] Academy owner: ${owner.email || 'not provisioned'}`);
  });
}

start().catch((err) => {
  console.error('[circa] failed to start:', err && err.message ? err.message : err);
  process.exitCode = 1;
});

module.exports = app;
