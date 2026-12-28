# Administrator & Owner Operations Guide — ETHIOPIA SMART NATIONS X (ESN-X)

## 1. Unified Single-Account Ecosystem
- Users log in once via **Sign In / Unlock** (`AdminAuthModal`) to access all four connected pillars (`National Identity`, `UEMS X / NSID`, `Global Education Passport`, and `Ethiopia Smart Call X`) plus all A–Z national service sectors.
- Navigation groups `UEMS X Education Tools` (including `Global Education Passport`), `A–Z National Sectors (26)`, and `System Administration`.

## 2. Owner & Admin Privacy Boundary
- Project owners and national administrators have full operational visibility inside **Server Status & Administration** (`server-status`):
  - **System Health & Backups**: API Gateway, Database, Redis, MinIO/Storage readiness, active WebSocket counts, and workspace JSON backups.
  - **Module Activation (`PATCH /api/v1/admin/modules/:key`)**: Enable or pause individual ecosystem pillars or modules cleanly.
  - **Infrastructure & Subscription Cost Ledger (`POST /api/v1/admin/costs`)**: Track monthly/yearly hosting, domain, cloud database, and SIP gateway budgets.
- **Strictly Forbidden**: Owners and administrators **cannot** inspect unrelated users' private Smart Call X messages, voice/video call contents, plaintext passwords, or unmasked National IDs. Administrative probes for peer private communications return HTTP `403 ERR_PRIVACY_BOUNDARY`.

## 3. Honest Adapter Governance
- **Fayda Identity Gateway**: Displays **`DEMO / TEST VERIFIED ONLY`** in the UI and API responses until official `FAYDA_API_URL` and `FAYDA_CLIENT_ID` credentials are supplied.
- **Global Education Passport**: QR verification codes contain cryptographic lookup hashes only (`qrContainsPii: false`), and exports always disclose that receiving institutions determine international recognition.
- **Ethiopia Smart Call X**: Explicitly informs users that remote voice/video calling requires live internet (offline mode queues text messages only) and ordinary SIM/PSTN calling requires a licensed Telecom SIP Gateway (`TELECOM_SIP_GATEWAY_URL`).
