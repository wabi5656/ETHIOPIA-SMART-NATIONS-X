# ETHIOPIA SMART NATIONS X (ESN-X)
## Complete Source Package & Architecture Documentation

Generated: 2026-12-28T07:22:24.181Z
Included Source Files: 354
Uncompressed Size: 14.72 MB

---

## 1. System Overview
**ETHIOPIA SMART NATIONS X (ESN-X)** is a production-oriented, cross-platform Progressive Web Application (PWA) combining:
- **UEMS X Education Management System**: Student registration, grades, mark lists, rosters, report cards, transcripts, certificates, character & behaviour integration, smart attendance, and multi-school governance.
- **National Digital Sectors (A–Z) & FAYIDA KOO Hub**: 26 national digital sector modules, multilingual UI (English, Afaan Oromoo, Amharic), X-BUSINESS 2.0, Ethiopia 2050, and FAYIDA KOO social/learning hub.
- **Permanent Student Registration Protection & Admin Authorization System**: Server-enforced permanent storage, soft-archiving, unauthorized deletion blocking & alerting, SHA-256 tamper detection, AES-256-GCM encrypted backups, restore verification, and two-step Global Super Admin deletion approval (password + TOTP MFA + confirmation phrase).
- **Online Data Storage System (Firebase Firestore + Auth)**: Super Admin / Authorized Admin RBAC cloud records with transactional backup-before-delete and immutable audit logs.
- **ZIP Source & Toolkit Center**: Full application source archive download plus offline JSZip compression, extraction, and local ZIP Code Menu.

---

## 2. Package Contents Breakdown
- **Frontend (React + TypeScript + Tailwind)**: 143 files
- **Backend (Express + Security + APIs)**: 81 files
- **Platform Extensions**: 53 files
- **Automated Test Suites**: 33 files
- **Root Config & Infrastructure**: 26 files
- **Documentation**: 10 files
- **PWA Assets & Icons**: 8 files

### Excluded for Security
The following directories and files are automatically excluded from this ZIP archive:
- `node_modules/`, `dist/`, `dev-dist/`, `.git/`
- `data/` (live local databases & encrypted backup files)
- `.env`, `.env.local`, `.env.production`, private keys (`*.key`, `*.pem`), and service account files

---

## 3. Core Technologies & Dependencies
- **Frontend**: React 19, TypeScript, Vite 8, Tailwind CSS 4, Lucide Icons, i18next, JSZip, vite-plugin-pwa (Workbox)
- **Backend**: Node.js 20+, Express 4, WebSocket (`ws`), `scrypt` password hashing, HMAC-SHA256 tokens, TOTP MFA (RFC 6238), AES-256-GCM field & backup encryption
- **Standalone Python API**: FastAPI + SQLAlchemy (`backend/`) with Fayda Demo Adapter, NSID Adapter, and Student Protection
- **Cloud Data Layer**: Firebase Auth & Cloud Firestore with deployed `firestore.rules`
- **Offline Storage**: Service Worker precaching + runtime caching + IndexedDB AES-256-GCM encrypted operation queue with automatic online sync

See `INSTALLATION.md`, `CROSS_PLATFORM_PWA_GUIDE.md`, and `STUDENT_PROTECTION_ARCHITECTURE.md` inside this archive for full operational instructions.
