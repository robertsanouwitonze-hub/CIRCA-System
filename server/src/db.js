'use strict';

const { Pool, types } = require('pg');
const path = require('path');
const { randomUUID } = require('crypto');

// COUNT(*) and other bigint aggregates are returned as strings by default; the
// application treats counts as numbers.
types.setTypeParser(types.builtins.INT8, (value) => Number(value));

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: Number(process.env.DATABASE_POOL_SIZE || 10),
});

// Queries keep the familiar `?` placeholders; they are rewritten to the
// positional $1..$n form Postgres expects (quoted literals are left alone).
function toPgPlaceholders(sql) {
  let out = '';
  let index = 0;
  let quoted = false;
  for (let i = 0; i < sql.length; i += 1) {
    const ch = sql[i];
    if (ch === "'") {
      if (quoted && sql[i + 1] === "'") {
        out += "''";
        i += 1;
        continue;
      }
      quoted = !quoted;
      out += ch;
      continue;
    }
    if (ch === '?' && !quoted) {
      index += 1;
      out += `$${index}`;
      continue;
    }
    out += ch;
  }
  return out;
}

function makeHandle(run) {
  return {
    prepare(sql) {
      const text = toPgPlaceholders(sql);
      return {
        async get(...params) {
          const result = await run(text, params);
          return result.rows[0];
        },
        async all(...params) {
          const result = await run(text, params);
          return result.rows;
        },
        async run(...params) {
          const result = await run(text, params);
          return { changes: result.rowCount };
        },
      };
    },
  };
}

const db = makeHandle((text, params) => pool.query(text, params));

// Runs the callback inside a single transaction. Use the handle it receives
// (`tx`) for every statement that must be part of the transaction.
db.transaction = async (callback) => {
  const client = await pool.connect();
  const tx = makeHandle((text, params) => client.query(text, params));
  try {
    await client.query('BEGIN');
    const result = await callback(tx);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
};

const SCHEMA = `
CREATE TABLE IF NOT EXISTS schools (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('primary','secondary','combined','other')),
  district TEXT NOT NULL,
  sector TEXT,
  address TEXT,
  email TEXT,
  phone TEXT,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','approved','active','suspended','rejected','archived')),
  owner_user_id TEXT,
  application_id TEXT,
  status_reason TEXT,
  approved_at TEXT,
  suspended_at TEXT,
  archived_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_schools_status ON schools(status);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT,
  full_name TEXT NOT NULL,
  phone TEXT,
  portal TEXT NOT NULL CHECK (portal IN ('academy','school','parent')),
  role TEXT NOT NULL,
  is_academy_owner INTEGER NOT NULL DEFAULT 0,
  school_id TEXT REFERENCES schools(id) ON DELETE RESTRICT,
  status TEXT NOT NULL DEFAULT 'invited'
    CHECK (status IN ('invited','active','suspended','deactivated')),
  permissions TEXT NOT NULL DEFAULT '[]',
  must_change_password INTEGER NOT NULL DEFAULT 0,
  failed_attempts INTEGER NOT NULL DEFAULT 0,
  locked_until TEXT,
  last_login_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_users_school ON users(school_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_single_academy_owner ON users(is_academy_owner) WHERE is_academy_owner = 1;
CREATE INDEX IF NOT EXISTS idx_users_portal ON users(portal, status);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  ip TEXT,
  user_agent TEXT,
  revoked_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

CREATE TABLE IF NOT EXISTS auth_codes (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code_hash TEXT NOT NULL,
  purpose TEXT NOT NULL DEFAULT 'academy_login',
  expires_at TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  consumed_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_auth_codes_user ON auth_codes(user_id, purpose);

CREATE TABLE IF NOT EXISTS account_tokens (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  purpose TEXT NOT NULL CHECK (purpose IN ('activation','password_reset')),
  expires_at TEXT NOT NULL,
  consumed_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_account_tokens_user ON account_tokens(user_id, purpose);

-- Single-use emailed links that let a user review and correct their own details.
CREATE TABLE IF NOT EXISTS profile_update_tokens (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  consumed_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_profile_update_user ON profile_update_tokens(user_id);

CREATE TABLE IF NOT EXISTS school_invitations (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  token_hint TEXT NOT NULL,
  created_by TEXT NOT NULL,
  note TEXT,
  max_uses INTEGER NOT NULL DEFAULT 1,
  uses INTEGER NOT NULL DEFAULT 0,
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS school_applications (
  id TEXT PRIMARY KEY,
  invitation_id TEXT REFERENCES school_invitations(id) ON DELETE SET NULL,
  school_name TEXT NOT NULL,
  school_type TEXT NOT NULL,
  district TEXT NOT NULL,
  sector TEXT,
  address TEXT,
  contact_name TEXT NOT NULL,
  contact_position TEXT NOT NULL,
  contact_email TEXT NOT NULL,
  contact_phone TEXT,
  additional_info TEXT,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','approved','rejected','info_requested')),
  decision_reason TEXT,
  decided_by TEXT,
  decided_at TEXT,
  school_id TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_applications_status ON school_applications(status);
CREATE INDEX IF NOT EXISTS idx_applications_email ON school_applications(contact_email);

CREATE TABLE IF NOT EXISTS staff_invitations (
  id TEXT PRIMARY KEY,
  school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  full_name TEXT NOT NULL,
  role TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  invited_by TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  accepted_at TEXT,
  revoked_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_staff_inv_school ON staff_invitations(school_id);
CREATE INDEX IF NOT EXISTS idx_staff_inv_email ON staff_invitations(email);

CREATE TABLE IF NOT EXISTS departments (
  id TEXT PRIMARY KEY,
  school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  head_user_id TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (school_id, name)
);

CREATE TABLE IF NOT EXISTS classrooms (
  id TEXT PRIMARY KEY,
  school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  level TEXT,
  department_id TEXT REFERENCES departments(id) ON DELETE SET NULL,
  teacher_user_id TEXT,
  capacity INTEGER,
  academic_year TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (school_id, name)
);
CREATE INDEX IF NOT EXISTS idx_classrooms_school ON classrooms(school_id);
CREATE INDEX IF NOT EXISTS idx_classrooms_teacher ON classrooms(teacher_user_id);

CREATE TABLE IF NOT EXISTS students (
  id TEXT PRIMARY KEY,
  school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  student_code TEXT NOT NULL,
  sdms_id TEXT,
  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL,
  gender TEXT CHECK (gender IN ('male','female','other') OR gender IS NULL),
  date_of_birth TEXT,
  classroom_id TEXT REFERENCES classrooms(id) ON DELETE SET NULL,
  guardian_name TEXT,
  guardian_phone TEXT,
  address TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive','graduated','transferred')),
  created_by TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (school_id, student_code)
);
CREATE INDEX IF NOT EXISTS idx_students_school ON students(school_id, status);
CREATE INDEX IF NOT EXISTS idx_students_classroom ON students(classroom_id);
CREATE INDEX IF NOT EXISTS idx_students_sdms ON students(sdms_id);
CREATE INDEX IF NOT EXISTS idx_students_name ON students(last_name, first_name);

CREATE TABLE IF NOT EXISTS parent_student (
  id TEXT PRIMARY KEY,
  school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  parent_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  relationship TEXT NOT NULL DEFAULT 'guardian',
  verified INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  UNIQUE (parent_user_id, student_id)
);
CREATE INDEX IF NOT EXISTS idx_parent_student_parent ON parent_student(parent_user_id);
CREATE INDEX IF NOT EXISTS idx_parent_student_student ON parent_student(student_id);

CREATE TABLE IF NOT EXISTS subjects (
  id TEXT PRIMARY KEY,
  school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  code TEXT,
  created_at TEXT NOT NULL,
  UNIQUE (school_id, name)
);

CREATE TABLE IF NOT EXISTS academic_records (
  id TEXT PRIMARY KEY,
  school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  subject_id TEXT REFERENCES subjects(id) ON DELETE SET NULL,
  subject_name TEXT,
  term TEXT NOT NULL,
  score DOUBLE PRECISION,
  grade TEXT,
  remarks TEXT,
  recorded_by TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_academic_student ON academic_records(student_id);

CREATE TABLE IF NOT EXISTS attendance (
  id TEXT PRIMARY KEY,
  school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  classroom_id TEXT REFERENCES classrooms(id) ON DELETE SET NULL,
  date TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('present','absent','late','excused')),
  note TEXT,
  recorded_by TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (student_id, date)
);
CREATE INDEX IF NOT EXISTS idx_attendance_school_date ON attendance(school_id, date);
CREATE INDEX IF NOT EXISTS idx_attendance_class_date ON attendance(classroom_id, date);

CREATE TABLE IF NOT EXISTS timetables (
  id TEXT PRIMARY KEY,
  school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  classroom_id TEXT NOT NULL REFERENCES classrooms(id) ON DELETE CASCADE,
  day_of_week INTEGER NOT NULL,
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  subject_name TEXT NOT NULL,
  teacher_user_id TEXT,
  room TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_timetable_class ON timetables(classroom_id, day_of_week);

CREATE TABLE IF NOT EXISTS health_records (
  id TEXT PRIMARY KEY,
  school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  student_id TEXT NOT NULL UNIQUE REFERENCES students(id) ON DELETE CASCADE,
  blood_type TEXT,
  allergies TEXT,
  conditions TEXT,
  medications TEXT,
  emergency_contact TEXT,
  notes TEXT,
  updated_by TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS health_visits (
  id TEXT PRIMARY KEY,
  school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  visited_at TEXT NOT NULL,
  reason TEXT NOT NULL,
  notes TEXT,
  follow_up TEXT,
  follow_up_date TEXT,
  recorded_by TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_health_visits_student ON health_visits(student_id, visited_at);

CREATE TABLE IF NOT EXISTS discipline_records (
  id TEXT PRIMARY KEY,
  school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  occurred_at TEXT NOT NULL,
  category TEXT NOT NULL,
  description TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'minor' CHECK (severity IN ('minor','moderate','serious')),
  reported_by TEXT,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','resolved')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_discipline_student ON discipline_records(student_id, occurred_at);

CREATE TABLE IF NOT EXISTS discipline_actions (
  id TEXT PRIMARY KEY,
  school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  record_id TEXT NOT NULL REFERENCES discipline_records(id) ON DELETE CASCADE,
  action TEXT NOT NULL,
  notes TEXT,
  follow_up_date TEXT,
  recorded_by TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS permission_requests (
  id TEXT PRIMARY KEY,
  school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  reason TEXT NOT NULL,
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','cancelled')),
  requested_by TEXT NOT NULL,
  requested_by_role TEXT NOT NULL,
  decided_by TEXT,
  decided_at TEXT,
  decision_note TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_permission_school ON permission_requests(school_id, status);
CREATE INDEX IF NOT EXISTS idx_permission_student ON permission_requests(student_id);

CREATE TABLE IF NOT EXISTS announcements (
  id TEXT PRIMARY KEY,
  school_id TEXT REFERENCES schools(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  audience TEXT NOT NULL DEFAULT 'all' CHECK (audience IN ('all','staff','teachers','parents')),
  author_id TEXT,
  author_name TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_announcements_school ON announcements(school_id, created_at);

CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
  school_id TEXT,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT,
  link TEXT,
  delivery_status TEXT NOT NULL DEFAULT 'in_app'
    CHECK (delivery_status IN ('in_app','queued','delivered','failed','not_configured')),
  read_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, read_at);

CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  school_id TEXT REFERENCES schools(id) ON DELETE CASCADE,
  thread_id TEXT,
  sender_id TEXT NOT NULL,
  sender_name TEXT NOT NULL,
  recipient_id TEXT NOT NULL,
  recipient_name TEXT NOT NULL,
  subject TEXT,
  body TEXT NOT NULL,
  read_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_messages_recipient ON messages(recipient_id, created_at);
CREATE INDEX IF NOT EXISTS idx_messages_thread ON messages(thread_id, created_at);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  actor_id TEXT,
  actor_email TEXT,
  actor_role TEXT,
  school_id TEXT,
  action TEXT NOT NULL,
  entity TEXT,
  entity_id TEXT,
  ip TEXT,
  user_agent TEXT,
  metadata TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at);
CREATE INDEX IF NOT EXISTS idx_audit_school ON audit_logs(school_id);
CREATE INDEX IF NOT EXISTS idx_audit_action ON audit_logs(action);

CREATE TABLE IF NOT EXISTS platform_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS platform_health_events (
  id TEXT PRIMARY KEY,
  service TEXT NOT NULL,
  status TEXT NOT NULL,
  message TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_health_created ON platform_health_events(created_at);

CREATE TABLE IF NOT EXISTS contact_messages (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  message TEXT NOT NULL,
  created_at TEXT NOT NULL
);

-- Every outbound email attempt is recorded so delivery can be inspected from the
-- Academy portal instead of guessed at.
CREATE TABLE IF NOT EXISTS email_deliveries (
  id TEXT PRIMARY KEY,
  to_email TEXT NOT NULL,
  subject TEXT,
  kind TEXT,
  status TEXT NOT NULL CHECK (status IN ('delivered','failed','not_configured')),
  detail TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_email_deliveries_created ON email_deliveries(created_at);

-- Single-use emailed links that sign an Academy user in without a password.
CREATE TABLE IF NOT EXISTS academy_login_tokens (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  consumed_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_academy_login_tokens_user ON academy_login_tokens(user_id);

CREATE OR REPLACE FUNCTION circa_audit_logs_immutable() RETURNS trigger AS $fn$
BEGIN
  RAISE EXCEPTION 'audit logs are append-only';
END;
$fn$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS audit_logs_no_update ON audit_logs;
CREATE TRIGGER audit_logs_no_update
BEFORE UPDATE ON audit_logs
FOR EACH ROW EXECUTE FUNCTION circa_audit_logs_immutable();

DROP TRIGGER IF EXISTS audit_logs_no_delete ON audit_logs;
CREATE TRIGGER audit_logs_no_delete
BEFORE DELETE ON audit_logs
FOR EACH ROW EXECUTE FUNCTION circa_audit_logs_immutable();
`;

const DEFAULT_SETTINGS = {
  platform_name: 'CIRCA',
  platform_tagline: 'Centralized Integrated Record and Campus Administration',
  support_email: 'support@circa.rw',
  public_registration_enabled: '1',
  invitation_expiry_days: '14',
  invitation_default_uses: '1',
  session_hours: '8',
  academy_2fa_required: '1',
  email_notifications_enabled: '1',
  password_min_length: '10',
  retention_note:
    'Educational and audit records are retained on archive. Permanent erasure requires an authorized, documented retention request.',
};

const now = () => new Date().toISOString();
const newId = () => randomUUID();

async function getSetting(key) {
  const row = await db.prepare('SELECT value FROM platform_settings WHERE key = ?').get(key);
  return row ? row.value : DEFAULT_SETTINGS[key];
}

async function allSettings() {
  const rows = await db.prepare('SELECT key, value FROM platform_settings').all();
  return { ...DEFAULT_SETTINGS, ...Object.fromEntries(rows.map((r) => [r.key, r.value])) };
}

async function setSetting(key, value) {
  await db
    .prepare(
      `INSERT INTO platform_settings (key, value, updated_at) VALUES (?, ?, ?)
       ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
    )
    .run(key, String(value), now());
}

async function addHealthEvent(service, status, message) {
  await db
    .prepare('INSERT INTO platform_health_events (id, service, status, message, created_at) VALUES (?, ?, ?, ?, ?)')
    .run(newId(), service, status, message || null, now());
}

async function init() {
  await pool.query(SCHEMA);
  for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
    await db
      .prepare('INSERT INTO platform_settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT (key) DO NOTHING')
      .run(key, value, now());
  }
}

async function close() {
  await pool.end();
}

module.exports = {
  db,
  pool,
  init,
  close,
  now,
  newId,
  getSetting,
  setSetting,
  allSettings,
  addHealthEvent,
  DATA_DIR,
  DEFAULT_SETTINGS,
};
