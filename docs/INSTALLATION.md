# Installation & Local Development Guide — ETHIOPIA SMART NATIONS X (ESN-X)

## Prerequisites
- **Node.js 22+** and **npm 10+**
- Optional (for Python FastAPI backend): **Python 3.11+**
- Optional (for Docker / Government Data Center PostgreSQL stack): **Docker Engine** and **Docker Compose**
- Optional (for Android Mobile Client & Emulator Testing): **Android Studio Ladybug+** with **JDK 17** and **Android SDK 35**

## 1. Web & Live API Setup (Port 3000)

```bash
cp .env.example .env
npm install
npm run dev
```

Open `http://localhost:3000`. The Express REST API (`/api/v1/*` and `/api/*`), authenticated WebSocket (`/ws`), and Vite React SPA share port `3000`.

### Key Environment Variables
- `GEMINI_API_KEY`: Enables live trilingual AI responses (`om`, `en`, `am`) via `POST /api/ai/assist` (returns `503` when absent).
- `UEMS_ADMIN_PASSCODE`: Optional pre-configured National Administrator passcode.
- `SESSION_SECRET`, `JWT_SECRET`, `REFRESH_SECRET`: Signing secrets for access sessions and single-use refresh token rotation.
- `UEMS_FIELD_ENCRYPTION_KEY`, `UEMS_NID_HMAC_PEPPER`: 32+ char keys for AES-256-GCM field encryption and National ID duplicate hashing.
- `FAYDA_API_URL`, `FAYDA_CLIENT_ID`: Official Fayda NID gateway coordinates (adapter stays explicitly `DEMO / TEST VERIFIED ONLY` until configured).
- `TELECOM_SIP_GATEWAY_URL`: Licensed telecom SIP gateway URL (PSTN dialing returns HTTP `501` until configured).

## 2. Optional Python FastAPI Backend (`/backend/`)

```bash
cd backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

Interactive OpenAPI docs run at `http://localhost:8000/docs`, backed by the 20-table PostgreSQL / SQLite schema in `/backend/app/core/database.py` and `/server/sql/migrations/006_esnx_phase1_unified_ecosystem.sql`.

## 3. Verification Commands

```bash
npm test                                  # Express API, WebSocket, i18n parity & Phase 1 ecosystem tests
npx tsx --test tests/i18n.test.ts         # Verifies om/en/am recursive key parity & Founder attribution
npx tsx --test tests/phase1_ecosystem.test.ts # Verifies single-account flow, Fayda test adapter, QR non-PII & privacy boundary
npm run lint                              # TypeScript type-checking (tsc --noEmit)
npm run build                             # Production Vite bundle under dist/
```

## 4. Android Kotlin Client (`/mobile/android/`)

1. Open `/mobile/android/` in Android Studio Ladybug+ (JDK 17, SDK 35).
2. `EsnxOfflineDbHelper.kt` provisions local SQLite (`esnx_offline.db`) tables: `cached_materials`, `saved_passports`, `cached_contacts`, and `message_outbox` (`pending` / `sent` / `delivered`).
3. `EncryptedSharedPreferences` protects language selection (`om` default) and encrypted local settings.
4. `BuildConfig.ESNX_API_BASE` targets `http://10.0.2.2:3000/api` for Android Emulator testing or your production HTTPS URL for physical devices.
