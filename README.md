# CIRCA — Centralized Integrated Record and Campus Administration

CIRCA is a fullstack school management platform with two connected levels:

- **CIRCA Academy** — platform administration: school applications, invitations,
  approvals, suspension/restoration, platform analytics, staff, audit logs and
  settings. Exactly one Academy owner is provisioned privately.
- **School workspaces** — isolated environments for school owners, teachers,
  academic staff, health officers, discipline officers and parents. Students do
  not have accounts.

## Stack

| Layer | Technology |
| --- | --- |
| API | Node.js 22, Express, better-sqlite3 (SQLite, WAL), bcryptjs, nodemailer, SheetJS |
| Web | React 18, Vite 6, React Router 6, Tailwind CSS, Recharts, lucide-react |
| Dev infra | Docker Compose: API, Vite dev server, Mailpit (local SMTP catcher) |

The SPA calls the API through the Vite `/api` proxy, so the session cookie stays
first-party (no CORS, no cross-site cookies).

## Layout

```
server/
  src/db.js            schema, indexes, settings, append-only audit triggers
  src/auth.js          sessions, password hashing, roles and permission sets
  src/routes/          auth, public, academy, school, students, teaching,
                       welfare, parent, permissions, comms
  test/security.test.js end-to-end isolation and permission suite
web/
  src/pages/           public pages, Academy, school, teacher, parent, shared
  src/components/      app shell and UI primitives
  src/lib/             API client, auth context, formatting
```

## Authentication and roles

- Email + password (bcrypt), HttpOnly session cookie, server-side session expiry
  and revocation. Logout deletes the session row.
- Academy sign-in adds a single-use email verification code (10-minute expiry,
  5 attempts, 60-second resend cooldown).
- Accounts are created only through activation links: school owner after
  application approval, staff through school invitations, parents through a
  verified guardian link.
- Role permissions live in `server/src/auth.js`. Every protected route calls
  `requireAuth`, `requirePortal`, `requirePermission` or an Academy-specific
  guard; the UI only hides what the API already forbids.
- Health and discipline routes are school-portal only and require explicit
  `health.*` / `discipline.*` permissions. Academy accounts have no access.

## School isolation

Every school record carries `school_id`. Queries are scoped to the signed-in
user's school, and record lookups include the school in the `WHERE` clause so a
foreign id returns 404. Suspending or archiving a school revokes all of its
sessions immediately, and `requireAuth` blocks suspended/archived schools on
every request.

## Data model

Schools, school applications, school/staff invitations, users, sessions, auth
codes, activation tokens, departments, classrooms, students, parent–student
relationships, attendance, academic records, timetables, health records/visits,
discipline records/actions, permission requests, announcements, notifications,
messages, audit logs, platform settings and health events. Timestamps, status
fields and foreign keys are defined in `server/src/db.js`; audit logs are
append-only via database triggers.

## Running and testing

The Base44 sandbox runs the stack through the shared environment compose file
(see the environment's `SETUP.md`). In short:

```bash
docker compose --project-name app --project-directory "$BASE44_PROJECT_ROOT" \
  -f "$BASE44_CONFIG_ROOT/docker-compose.base44.yml" up -d
docker compose ... exec -T api npm test
```

The test suite starts an isolated API with a temporary database and covers:
unauthenticated access, Academy-only actions, invitation expiry/revocation,
school isolation, suspended-school lockout, parent isolation, restricted health
records, direct API bypass attempts, permission decisions, logout invalidation
and append-only audit logs.

## Sandbox sign-in

- **Academy owner:** `owner@circa.rw` — password in the environment defaults.
  Change it from Account after signing in.
- Verification codes and activation emails land in the bundled Mailpit mailbox,
  available in the preview at `/mailpit` (dev server proxy only).
- The verification workspace used for testing is archived under
  Academy → Schools → Archived.

## Production notes

- Set `ACADEMY_OWNER_EMAIL`, `ACADEMY_OWNER_PASSWORD` and SMTP settings through
  the platform secret store; the platform delivers them in `/run/base44/app.env`
  and they override the sandbox defaults.
- Use a managed SMTP provider for verification codes and notifications. If SMTP
  is unavailable, Academy sign-in returns a service-unavailable message instead
  of pretending a code was sent.
- SQLite runs on the `circa-data` volume. Back it up before major upgrades.
