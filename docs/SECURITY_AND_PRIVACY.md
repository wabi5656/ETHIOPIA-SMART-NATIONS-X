# Security, Privacy & Data Governance — ETHIOPIA SMART NATIONS X (ESN-X)

## 1. Identity & Authentication Controls
- **No Raw National ID Usernames**: Registration (`POST /api/v1/auth/register` and `/api/auth/register`) rejects numeric or pattern-matched 10–16 digit Fayda/National IDs as public usernames (`400 ERR_RAW_NID_USERNAME_FORBIDDEN`).
- **Password & Token Security**:
  - Passwords hashed with per-record salt (`scrypt` on Node.js; `Argon2id` on FastAPI).
  - Short-lived access tokens paired with **single-use rotating refresh tokens** held strictly in memory on the web client (never stored in `localStorage`) and revocable on logout or replay detection.
- **Encrypted National ID Storage**: AES-256-GCM encryption at rest paired with keyed HMAC-SHA256 duplicate-prevention hashes (`UEMS_NID_HMAC_PEPPER`) and masked client hints (`ETN-****-4120`).
- **Inclusive Temporary IDs**: Learners and citizens without a National ID receive `TMP-ESN-...` / `TMP-ET-...` IDs and can upgrade later without losing historical academic records.

## 2. Owner & Administrator Privacy Boundary
- Administrators manage infrastructure, modules, budgets, backups, and account states—never private user content.
- `/api/v1/admin/private-messages` and `/api/v1/admin/private-calls` unconditionally deny access with HTTP `403 ERR_PRIVACY_BOUNDARY`.
- Direct communication routes (`/api/v1/communication/messages` and `/api/callx/messages`) restrict message visibility strictly to thread participants (`senderId` / `recipientId` / joined `groupId`).

## 3. Non-PII Global Education Passport QR Verification
- Passport QR payloads encode only non-PII verification references (`ESNX-QR-...`) and cryptographic hashes (`qrContainsPii: false`).
- Public verifier (`GET /api/v1/passport/verify/:code`) confirms credential authenticity, level, institution, and signature validity without leaking national IDs, phone numbers, emails, or private transcripts unless explicitly shared by student consent.

## 4. Offline Security & Honest Communication Boundaries
- **Android Offline Storage**: `EsnxOfflineDbHelper` stores offline materials, saved passports, contacts, and Smart Call X `message_outbox` (`pending` / `sent` / `delivered`) locally in SQLite while `EncryptedSharedPreferences` protects language and cache metadata (`android:allowBackup="false"`).
- **Web Offline Outbox**: Queues unsent text messages locally (`pending`) and transitions them via `POST /api/v1/communication/messages/sync` (`sent` -> `delivered`) upon reconnect.
- **No Misleading Offline Calling Claims**: UI and API explicitly state that WebRTC remote voice/video calls require live connectivity and SIM/PSTN calls require a licensed Telecom SIP Gateway (`501 ERR_TELECOM_NOT_CONFIGURED`).
