# National Operations API — ESN-X

This addition provides an authenticated, auditable coordination register shared by national-sector teams. It records operational requests and their review state; it does not make legal, medical, financial, justice, or public-safety decisions automatically.

## Supported sectors

`education`, `health`, `agriculture`, `finance`, `trade`, `transport`, `energy`, `water`, `justice`, `public-safety`, `infrastructure`, `employment`, `tourism`, `environment`, `technology`, `public-service`, `industry`, `disaster-response`.

## Endpoints

All endpoints use the existing ESN-X session token in `Authorization: Bearer <token>`.

- `GET /api/national-operations` — list accessible records and summary. Optional query filters: `sector`, `status`.
- `POST /api/national-operations` — submit an operational record. Required JSON fields: `sector`, `title`, `description`, `region`, `location`; optional `priority` (`low`, `normal`, `high`, `critical`). New records start as `submitted`.
- `PATCH /api/national-operations/:id/status` — change review state. National, regional, zonal, and city administrators only. Accepted states: `under_review`, `approved`, `in_progress`, `completed`, `rejected`.

Every create/status change appends an entry to the existing audit log. The records use the existing app data store at `data/uems-store.json`, which is mounted as `uemsx_appdata` in Docker Compose (and mirrored to PostgreSQL `app_state` when `DATABASE_URL` is configured). Back up this volume and the database volumes before upgrades.

## Important boundary

This API is an operational coordination register, not an integrated live connection to every Ethiopian ministry, bank, hospital, utility, court, or regional system. Real integrations require authorized institutional APIs, data-sharing agreements, service-specific security review, and acceptance testing. Demo/sample data must not be treated as official national statistics.
