# Installation & Deployment Guide — ETHIOPIA SMART NATIONS X (ESN-X)

See also [`docs/INSTALLATION.md`](docs/INSTALLATION.md), [`docs/DEPLOYMENT_GUIDE_EN_OM.md`](docs/DEPLOYMENT_GUIDE_EN_OM.md), and [`docs/NATIONAL_OPERATIONS_API.md`](docs/NATIONAL_OPERATIONS_API.md).

## Prerequisites
- **Node.js 22+** and **npm 10+**
- Optional: **PostgreSQL 16+** (e.g., Neon or self-hosted) for cloud `app_state` persistence
- Optional: **Python 3.11+** for standalone FastAPI backend (`backend/`)
- Optional: **Docker & Docker Compose** for multi-service deployment
- Optional: **Android Studio Ladybug+ (JDK 17, SDK 35)** for `mobile/android/`

## 1. Local Setup & Run
```bash
npm install
cp .env.example .env
# Edit .env and replace all placeholders with unique random values
npm run dev
```

## 2. Cloud PostgreSQL Persistence (Neon / Render)
Set `DATABASE_URL` in your environment (never commit real credentials):
```bash
DATABASE_URL="postgresql://..." node server/sql/run-migrations.mjs
```
Optional import from an existing local JSON store:
```bash
DATABASE_URL="postgresql://..." npx tsx server/src/scripts/importJsonToPostgres.ts
```
Verify live database mode at `GET /api/system/database-status`.

## 3. Verification & Production Build
```bash
npm test
npm run lint
npm run build
NODE_ENV=production npm start
```

## 4. Docker Compose
```bash
docker compose config
docker compose up -d --build
```
Internal ports are bound to `127.0.0.1` and Express data is persisted in `uemsx_appdata:/app/data`. Never run `docker compose down -v` when preserving data.

## 5. Android APK Build
Push to GitHub and trigger the **Build Android APK** workflow (`.github/workflows/android-apk.yml`), or follow [`BUILD-APK-AFAAN-OROMOO.md`](BUILD-APK-AFAAN-OROMOO.md).
