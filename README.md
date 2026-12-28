# ETHIOPIA SMART NATIONS X (ESN-X) + UEMS X

> **ONE NATIONAL ID – ONE EDUCATION PASSPORT – ONE COMMUNICATION SYSTEM**
> **Project Owner & Creator:** **Barsiisaa Mitiku Mamo Nagari**

Phase 1 Integrated Working Prototype uniting four national digital pillars under **one secure user account** across Web, Desktop, and Android, alongside the complete **A–Z Sector Architecture (26 sectors + Administration & Education tools)**, **Permanent Student Registration Protection**, **Source ZIP Download Center**, and **Afaan Oromoo (`om`)**, **English (`en`)**, and **Amharic (`am`)** localization.

## Four Connected Ecosystem Pillars (Single Account)

1. **National Digital Identity — Fayda Gateway & Test Adapter**
   - Blocks raw National / Fayda IDs from being used as usernames (`400 ERR_RAW_NID_USERNAME_FORBIDDEN`).
   - Supports Temporary Education IDs (`TMP-ESN-...` / `TMP-ET-...`) for learners without a National ID.
   - Interactive Test Adapter explicitly displays **`DEMO / TEST VERIFIED ONLY`** until authorized `FAYDA_API_URL` and `FAYDA_CLIENT_ID` are configured.
2. **UEMS X / National Student Identity (NSID)**
   - Separate internal `studentUuid` vs encrypted/tokenized identity reference, duplicate prevention (`409`), KG–PhD academic records, institution transfers, and explicit Demo Adapter badge.
3. **Global Education Passport (`global-passport`)**
   - Unified lifelong academic dossier covering Kindergarten through PhD, TVET, professional training, and international/online courses.
   - W3C-compatible Verifiable Credential JSON export, deterministic non-PII SVG QR verification (`qrContainsPii: false`), skills & research portfolio, international university directory, scholarship finder, and student sharing consent.
   - Explicit disclosure: *"Receiving institutions determine international recognition."*
4. **Ethiopia Smart Call X (`smart-call-x`)**
   - Contacts, online presence, private messaging, WebRTC voice/video call sessions (`/ws`), and offline message outbox (`pending` -> `sent` -> `delivered`) with automatic queue sync.
   - Explicit disclosures: **Remote voice/video calling does NOT work offline**, and **SIM/PSTN dialing requires a licensed Telecom SIP Gateway**.

## Owner & Admin Privacy Boundary
Owners and administrators manage server health, modules, backups, cost ledgers, and user account status — and are strictly forbidden from reading unrelated users' private messages, call contents, passwords, or raw National IDs (`403 ERR_PRIVACY_BOUNDARY`).

## Repository Deliverables

- **Frontend SPA (PWA)**: `/src/` (React 19 + TypeScript + Tailwind CSS + `i18next` + `vite-plugin-pwa`)
- **Live Node.js API & WebSocket Server**: `/server/` (Express `/api/v1/*`, `/api/*`, and WebSocket `/ws` on port `3000`)
- **Python FastAPI + SQLAlchemy Backend**: `/backend/` (`uvicorn app.main:app` on port `8000`)
- **PostgreSQL 20-Table Unified UUID Schema**: `/server/sql/migrations/006_esnx_phase1_unified_ecosystem.sql` & `/backend/migrations/001_initial_schema.sql`
- **Android Kotlin Client + SQLite Offline Cache**: `/mobile/android/` (`EsnxOfflineDbHelper.kt` + `EncryptedSharedPreferences`, Afaan Oromoo default)
- **Containers**: `/frontend.Dockerfile`, `/backend/Dockerfile`, `/docker-compose.yml` (PostgreSQL 16, Redis 7, MinIO, FastAPI, ESN-X Web/API)
- **Automated Tests**: `/tests/phase1.test.ts`, `/tests/i18n.test.ts`, `/tests/phase1_ecosystem.test.ts`, `/tests/student_protection_and_zip.test.ts`, `/backend/tests/test_api_v1.py`
- **Documentation**: [`/docs/INSTALLATION.md`](docs/INSTALLATION.md), [`/docs/API.md`](docs/API.md), [`/docs/ADMIN_GUIDE.md`](docs/ADMIN_GUIDE.md), [`/docs/SECURITY_AND_PRIVACY.md`](docs/SECURITY_AND_PRIVACY.md), [`/docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md)

## Quick Start & Source ZIP Download

```bash
unzip ETHIOPIA-SMART-NATIONS-X-source.zip
cd ethiopia-smart-nations-x
npm install
cp .env.example .env
npm test && npm run build
NODE_ENV=production npm start
```

Or install directly in your browser using the **Install App (PWA)** button on Android, iOS, Windows, macOS, and Linux.
