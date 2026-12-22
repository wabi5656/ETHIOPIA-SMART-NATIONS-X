# ETHIOPIA SMART NATIONS X — API foundation

This directory contains the first runnable backend foundation. It is not yet the complete national platform: business listings, job matching, school workflows, health workflows, payments, and admin management are not implemented.

## Local setup

1. Install Docker Engine and Docker Compose.
2. Copy `.env.example` to `.env` in this directory.
3. Set `POSTGRES_PASSWORD` to a strong unique value and set `JWT_SECRET` to a random secret of at least 32 characters. Never commit `.env` or share secrets in chat.
4. Run from this directory: `docker compose --env-file .env up --build`.
5. Check `http://localhost:8080/api/health`.

The database schema is loaded on first database initialization. Back up the database before upgrades. Do not expose this starter service publicly until HTTPS, rate limiting, monitoring, backups, secret management, and security review are configured.

## API

- `GET /api/health` — API and database status.
- `GET /api/modules` — current module catalogue and implementation status.
- `POST /api/auth/register` — create a member account.
- `POST /api/auth/login` — obtain a short-lived bearer token.
- `GET /api/me` — current account; requires `Authorization: Bearer <token>`.

Registration JSON: `{"name":"Example User","email":"user@example.com","password":"use-a-unique-password-12-chars-or-longer","language":"om"}`.

Supported language codes: `om`, `am`, `en`. New accounts receive the member role; public registration cannot create administrators.

## Production checklist

Use a managed PostgreSQL service, HTTPS, strict CORS allow-list, request rate limiting, email verification, account recovery, audit review, backups, vulnerability scanning, privacy policy, and an adult-controlled production operator account before real public launch.

## UEMS academic services (Phase 2)

The academic-services migration is separate so existing databases are not silently altered. After the base schema is installed, apply it once:

```sh
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f db/migrations/002_uems_academics.sql
```

This creates teacher records, class groups, assessments and assessment scores. The API routes require an authenticated `admin` or `moderator` token:

- `GET/POST /api/uems/teachers`
- `GET/POST /api/uems/classes`
- `GET/POST /api/uems/assessments`
- `POST /api/uems/assessments/:id/scores` — validates that students are active members of the assessment's institution, grade and class; scores cannot exceed the maximum.
- `GET /api/uems/assessments/:id/scores` — gradebook with percentages.

The migration must be applied before using these routes. No production database is connected by this repository yet. Do not enter real student personal data until the operator has deployed the API securely, configured backups and access controls, and completed privacy review.

## Parent / guardian portal (Phase 3)

After the base schema and Phase 2 academic migration, apply the parent-link migration:

```sh
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f db/migrations/003_parent_portal.sql
```

A parent first creates a normal member account using `POST /api/auth/register`. A school administrator then approves the relationship with `POST /api/uems/guardians/link` using the parent's account email, the student's UUID, and relationship. Only approved links are returned by `GET /api/parent/dashboard`. The parent dashboard returns only linked students' basic school details, attendance records, and assessment results. A parent cannot select arbitrary student IDs to read another student's data.

The admin linking endpoint requires an `admin` or `moderator` bearer token. The parent dashboard requires a valid bearer token and an approved guardian link. The migration is not automatically applied to an existing database. No live database is connected or verified in this repository; deploy and apply migrations only after backups, HTTPS, strict CORS, and privacy review. Keep guardian email and student UUID verification under the school's responsible administrator.


## UEMS Phase 4 — Student conduct and report cards

Apply after migrations 001, 002 and 003:

`psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f db/migrations/004_student_conduct.sql`

- `POST /api/uems/conduct`: administrator/moderator records a positive note or a factual conduct concern for a student and term.
- `GET /api/uems/conduct?institutionId=...`: administrators review school conduct records.
- `GET /api/uems/report-card/:studentId?academicYear=...&term=...`: creates a term report containing marks and conduct. If no concern is recorded, it adds a clearly labelled system-generated note: no negative conduct incident was recorded for that term.
- The parent dashboard includes conduct records for students connected through an administrator-approved guardian link.

System-generated status is an administrative record of what is in the database, not an independent assessment of a student's character. Conduct concerns should be factual, reviewed, and handled under school policy. Parents should be able to discuss or challenge an entry with the school.


## UEMS Phase 5 — Teacher conduct workspace and access control

Apply `backend/db/migrations/005_teacher_conduct_access.sql` after migration 004.
- Admin/moderator grants a staff account access to an individual student using the staff account email and student UUID.
- The teacher signs in with their own account, loads only assigned students, selects a student's name, writes a factual conduct entry, and saves it.
- `GET /api/teacher/conduct-students` and `POST /api/teacher/conduct` enforce the per-student grant server-side.
- Admins can list grants and revoke them. Every grant/revoke and teacher conduct write is audited.
- A teacher needs an existing account; the account email entered by admin must match exactly.


## Application owner — Super Admin

The application owner is designated only by the server operator through the `SUPER_ADMIN_EMAIL` environment variable. Set it to the verified owner account email (normalized to lowercase); for this deployment the intended value is `haqaf24@gmail.com`. The account must first exist and the owner must sign in using their own existing password. The API then issues the `admin` role for that exact email and `/api/me` reports `isSuperAdmin: true`. Public registration cannot grant this role, and changing the email requires operator access to the deployment environment. Do not put passwords, JWT secrets, or database credentials in source control or chat.

This is prepared in source code only. It does not grant access to a live service until the responsible deployment operator sets `SUPER_ADMIN_EMAIL` in the backend's secret/environment settings and redeploys the API. Confirm the account email is verified before enabling it. The role provides administrator permissions already implemented by the API; it does not make unfinished catalogue modules operational or bypass required database migrations.
