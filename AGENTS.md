# AGENTS.md

## Run and verify

- The stack is defined in the Base44 environment repo, not here. Compose runs
  `server/` (Express, port 8000) and `web/` (Vite, port 3000, proxies `/api`).
- `npm ci` runs at container start; `node --watch` and Vite provide live reload.
- Data lives in Postgres (`DATABASE_URL`); the schema and default settings are
  created on API start. Statements keep `?` placeholders and are rewritten to
  `$1..$n` by `server/src/db.js`, whose `get/all/run` calls are asynchronous.
- Tests: `docker compose ... exec -T api npm test`. The suite creates its own
  throwaway Postgres database and runs the API on port 8123 against it, so it
  never touches preview data.

## Non-obvious behaviour

- Route mounts: `/api/school/students` (student records), `/api/school` (school
  workspace), `/api/teaching` (attendance, academics, classroom rosters),
  `/api/permissions`, `/api/welfare` (health/discipline), `/api/parent`,
  `/api/academy`, and shared comms on `/api`.
- `students.read.basic` is the minimum for basic student reads; `students.read`
  additionally unlocks attendance/academics summaries. Teachers have both, so
  the lookup route works.
- `school_owner` bypasses school permission checks inside `hasPermission`, but
  still cannot cross school boundaries.
- Academy 2FA codes are per-user rate limited (60s) and single use. Automated
  scripts that log in as the owner repeatedly must wait between attempts.
- Academy sign-in is passwordless: `/login/academy` asks only for an email and
  `POST /api/auth/academy/link` mails a single-use link to `/academy/join`
  (`POST /api/auth/academy/link/consume` starts the session). The owner address
  comes from `ACADEMY_OWNER_EMAIL`, and the first link request for that address
  provisions the account if it does not exist yet.
- Mailpit is reachable from the browser at `/mailpit` through a Vite dev proxy.
  That proxy is development-only and absent from production builds.
- Outbound mail is configured at Academy → Email delivery
  (`/api/academy/email-settings`). Saved settings live in `platform_settings` with
  the password AES-256-GCM encrypted under a key beside the database
  (`mail.key`, or `MAIL_SECRET_KEY`), and they override `SMTP_*` / `MAIL_FROM`
  until "Use host environment" clears them. Every send attempt, including
  failures, is recorded in `email_deliveries` and listed on that page.
- The Academy owner is provisioned from `ACADEMY_OWNER_EMAIL` /
  `ACADEMY_OWNER_PASSWORD` at first boot. A changed owner email/name is applied on
  the next API start, and a new configured password is applied once per new value
  (hash fingerprint in `platform_settings`), so an in-app password change is not
  reverted by a restart.
- Any account holder can correct their own name, phone or sign-in email through a
  single-use emailed link at `/update-details`
  (`POST /api/auth/request-profile-link`, then `GET /api/auth/profile-link/:token`
  and `POST /api/auth/profile-update`). Changing the email revokes that user's
  sessions; tokens live in `profile_update_tokens` and expire after 60 minutes.
- Health/discipline endpoints are mounted on a school-portal router; Academy
  sessions receive 403 by design.
- Audit logs are append-only: database triggers reject UPDATE and DELETE.
