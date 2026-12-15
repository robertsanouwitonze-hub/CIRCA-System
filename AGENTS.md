# AGENTS.md

## Run and verify

- The stack is defined in the Base44 environment repo, not here. Compose runs
  `server/` (Express, port 8000) and `web/` (Vite, port 3000, proxies `/api`).
- `npm ci` runs at container start; `node --watch` and Vite provide live reload.
- Tests: `docker compose ... exec -T api npm test`. The suite spawns its own API
  on port 8123 with a temporary database, so it never touches preview data.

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
- Mailpit is reachable from the browser at `/mailpit` through a Vite dev proxy.
  That proxy is development-only and absent from production builds.
- The Academy owner is provisioned from `ACADEMY_OWNER_EMAIL` /
  `ACADEMY_OWNER_PASSWORD` at first boot. If a different owner email is supplied
  later, the next API start updates the owner to it.
- Health/discipline endpoints are mounted on a school-portal router; Academy
  sessions receive 403 by design.
- Audit logs are append-only: database triggers reject UPDATE and DELETE.
