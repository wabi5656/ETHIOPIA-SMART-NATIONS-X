# Backend deployment and operations

## Required environment variables
- `PORT`: host-provided HTTP port (default 8080).
- `DATABASE_URL`: PostgreSQL connection string.
- `DATABASE_SSL=true`: use TLS when required by the database provider.
- `JWT_SECRET`: random secret of at least 32 characters, stored only in the hosting provider's secret manager.
- `CORS_ORIGIN`: exact comma-separated website origins allowed to call the API.

## Local run
1. Install Docker Engine/Desktop.
2. Copy `.env.example` to `.env` and replace sample values with private local values.
3. Run `docker compose up --build` from this folder.
4. Apply the schema with `psql "$DATABASE_URL" -f db/schema.sql`.
5. Check `http://localhost:8080/api/health`.

Do not expose the PostgreSQL port publicly. The compose file is for development, not production.

## Hosted deployment
1. Create managed PostgreSQL with TLS and automated backups.
2. Deploy this folder as a Docker service using `Dockerfile`.
3. Configure all environment variables in the host's private settings.
4. Apply `db/schema.sql` using the provider's secure SQL console.
5. Set `CORS_ORIGIN` to the exact production website origin.
6. Check `/api/health` and confirm the database reports connected.
7. Enter the backend HTTPS URL in the ESNX User Portal.

## First administrator
Public admin registration is intentionally disabled. After verifying the operator's account outside this chat, a trusted operator can promote it through a protected database console:

```sql
UPDATE users SET role = 'admin' WHERE email = 'verified-operator@example.org';
```

Replace the example email only after verifying account ownership. Enable MFA on hosting and database accounts. Never share passwords, database URLs, JWT secrets or signing keys in chat.

## Current scope and limitations
The API foundation provides registration/login, service requests, and moderated opportunities for business, jobs, training, education and agriculture. Public opportunities appear only after administrator approval.

This is not yet a complete national platform. Health and government workflows, payments, identity verification, uploads, notifications, admin interface, backup/restore drills, security testing, and Android-to-API integration remain to be built and validated. Do not submit sensitive medical or government identity information until those workflows have been independently reviewed.
