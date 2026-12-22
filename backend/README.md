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
