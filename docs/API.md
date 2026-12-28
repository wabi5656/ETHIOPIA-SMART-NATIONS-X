# Unified REST API Reference — ETHIOPIA SMART NATIONS X (ESN-X) + UEMS X

Unified v1 endpoints are served on **Node.js Express (`/api/v1/*` on port 3000)** and mirrored in **Python FastAPI (`/api/v1/*` on port 8000)**. Machine-readable OpenAPI JSON is available at `GET /api/v1/openapi.json` (and legacy connector docs at `GET /api/system/api-docs`).

## 1. Unified Auth & Single-Use Refresh Tokens (`/api/v1/auth/*`)
- `POST /api/v1/auth/register` — Registers a single ESN-X account (explicitly rejects raw 10–16 digit National/Fayda IDs as usernames with `400 ERR_RAW_NID_USERNAME_FORBIDDEN`).
- `POST /api/v1/auth/login` — Issues short-lived access JWT + rotating single-use `refreshToken`.
- `POST /api/v1/auth/refresh` — Rotates `refreshToken` once; replaying an already-rotated token revokes the chain and returns `401`.
- `POST /api/v1/auth/logout` — Revokes active session & refresh tokens.
- `GET /api/v1/users/me` & `PATCH /api/v1/users/me/consents` — Reads profile and updates explicit consent records.

## 2. National Digital Identity & Fayda Test Adapter (`/api/v1/identity/*`)
- `GET /api/v1/identity/fayda/status` — Reports honest adapter readiness (`test_adapter_only` until `FAYDA_API_URL` and `FAYDA_CLIENT_ID` are configured).
- `POST /api/v1/identity/fayda/demo-verify` — Runs simulated identity reference verification, returning `statusBadge: "TEST VERIFIED"`, `simulated: true`, masked hint, and verification log entry.
- `POST /api/v1/identity/temporary-id` — Issues `TMP-ET-...` / `TMP-ESN-...` temporary identity for citizens/students without a National ID.

## 3. UEMS X / NSID (`/api/v1/education/*`)
- `GET /api/v1/education/students` & `POST /api/v1/education/students` — Creates lifelong student profile with separate `studentUuid` and identity reference, blocking duplicate National IDs (`409`).
- `POST /api/v1/education/records` — Appends KG–PhD, TVET, professional, or online academic records.

## 4. Global Education Passport (`/api/v1/passport/*`)
- `GET /api/v1/passport/:studentUuid` — Returns full passport overview, academic records, skills/research portfolio, university directory, and sharing consents (with explicit international recognition disclaimer).
- `GET /api/v1/passport/:studentUuid/export` — Exports W3C-compatible Verifiable Credential JSON with non-PII verification code.
- `GET /api/v1/passport/verify/:code` — Public QR verification endpoint; verifies authenticity with `qrContainsPii: false` and zero private PII exposed.
- `POST /api/v1/passport/:studentUuid/portfolio` & `POST /api/v1/passport/:studentUuid/consents` — Manage portfolio artifacts and institution-specific sharing consents.

## 5. Ethiopia Smart Call X & Offline Outbox (`/api/v1/communication/*`, `/ws`)
- `GET /api/v1/communication/contacts` — Contact directory & online presence.
- `GET /api/v1/communication/messages` & `POST /api/v1/communication/messages` — Participant-scoped direct messaging (admins cannot inspect peer private messages).
- `POST /api/v1/communication/messages/sync` — Batch syncs offline outbox messages (`pending` -> `sent` -> `delivered`).
- `POST /api/v1/communication/calls` & `PATCH /api/v1/communication/calls/:callId` — Initiates and updates WebRTC calls (explicitly sets `offlineCallingSupported: false` and `pstnNotice`).
- `WS /ws?token=<jwt>` — Authenticated WebRTC signaling and chat delivery.

## 6. Owner & Admin Operations with Privacy Boundary (`/api/v1/admin/*`, `/api/v1/health`)
- `GET /api/v1/health` — Public system health probe.
- `GET /api/v1/admin/overview` — Admin server health, module activation flags, and infrastructure/subscription cost ledger.
- `PATCH /api/v1/admin/modules/:key` & `POST /api/v1/admin/costs` — Toggle modules and record infrastructure/subscription costs.
- `GET /api/v1/admin/private-messages` & `GET /api/v1/admin/private-calls` — Strictly blocked with HTTP `403 ERR_PRIVACY_BOUNDARY` to enforce owner/admin privacy restrictions.
