# Deployment & Scaling Architecture — ETHIOPIA SMART NATIONS X

> See the complete bilingual step-by-step guide: [`docs/DEPLOYMENT_GUIDE_EN_OM.md`](DEPLOYMENT_GUIDE_EN_OM.md) (English + Afaan Oromoo).

## 1. Multi-Service Docker Stack (Cloud & Government Data Center)

```bash
cp .env.example .env
# Set strong secrets: POSTGRES_PASSWORD, MINIO_ROOT_USER, MINIO_ROOT_PASSWORD,
# SESSION_SECRET, JWT_SECRET, REFRESH_SECRET, UEMS_FIELD_ENCRYPTION_KEY, UEMS_NID_HMAC_PEPPER
docker compose config
docker compose up -d --build
```

The Compose stack provisions:
- **`postgres:16-alpine`** (`127.0.0.1:5432`, volume `uemsx_pgdata`): Auto-initialized with `schema.sql` and migrations `001` through `006_esnx_phase1_unified_ecosystem.sql` (full 20-table UUID schema).
- **`redis:7-alpine`** (`127.0.0.1:6379`, volume `uemsx_redis`): Append-only persistence for rate limiting, session caches, and WebSocket scaling.
- **`minio/minio`** (`127.0.0.1:9000` / `9001`, volume `uemsx_minio`): S3-compatible object storage for academic artifacts, encrypted backups, and certificates.
- **`fastapi-backend`** (`127.0.0.1:8000`, `/backend/Dockerfile`): Python 3.11 + FastAPI + SQLAlchemy unified `/api/v1/*` API + Argon2id + OpenAPI `/docs`.
- **`uemsx-app`** (port `3000`, `/frontend.Dockerfile`, volume **`uemsx_appdata:/app/data`**): Production Vite React bundle + Express `/api/v1/*` + `/api/*` + authenticated WebSocket (`/ws`) server with persistent `/app/data/uems-store.json` and encrypted student vault backups.

> **Persistence Warning:** PostgreSQL (`uemsx_pgdata`) and Express JSON storage (`uemsx_appdata:/app/data`) are separate storage paths and do not automatically sync with each other. Back up both when both are used, and **never run `docker compose down -v`** when preserving data.

## 2. Phased National Rollout Roadmap

| Phase | Scope | Current Status |
| :--- | :--- | :--- |
| **Phase 1** | Single Account Gateway, Fayda & NSID Test Adapters (`DEMO`), UEMS X KG–PhD + Global Education Passport (W3C + non-PII QR), Ethiopia Smart Call X (WebRTC + Offline Outbox), Owner Privacy Boundary, FastAPI + Express + 20-table PostgreSQL UUID Schema, Android SQLite Client & Hardened Docker Compose (`uemsx_appdata` + loopback DB ports) | **Implemented Working Prototype** |
| **Phase 2** | Authorized Production Fayda eSignet / National ID API (`FAYDA_API_URL`, `FAYDA_CLIENT_ID`) & Live Ministry NSID Registry Sync | Adapter Interface Ready (`test_adapter_only`) |
| **Phase 3** | Licensed Ethiopian Telecom SIP/VoIP Trunk (`TELECOM_SIP_GATEWAY_URL`) for PSTN Fallback & Carrier Integration | SIP Boundary Ready (`501` until configured) |
| **Phase 4** | Federated Regional Data Centers, Multi-Region PostgreSQL Read Replicas & Kubernetes Helm Charts | Docker & SQL Baseline Ready |
