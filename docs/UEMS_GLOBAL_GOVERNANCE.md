# UEMS ∞ GLOBAL — Universal Super Administration & Governance Architecture

This document summarizes the incremental Super Administration, Dynamic RBAC+ABAC Permission Engine, Configurable Approval Engine, System Inspection, and Companion Service Architecture built into the unified UEMS ∞ / ESN-X platform.

## 1. Live Web Runtime vs Companion Artifacts
- **Live Web Runtime (Port 3000)**: TypeScript + React SPA (`src/`) served by Express (`server.ts` / `server/src/`), storing persisted state atomically in `data/uems-store.json` with SHA-256 cryptographic chains and AES-256-GCM field encryption.
- **PostgreSQL Companion Schema**: `server/sql/migrations/012_uems_global_super_governance.sql` adds normalized multi-tenant (`tenants`, `global_institutions`, `global_people`, `global_audit_events`), dynamic permission (`global_custom_roles`, `dynamic_permission_grants`, `emergency_access_logs`), workflow (`approval_workflows`, `approval_requests`, `approval_steps`, `approval_decisions`), and inspection/release (`frontend_error_reports`, `signed_release_proposals`, `encrypted_backup_snapshots`) tables using `pgcrypto` UUIDs and parameterized SQL.
- **C++20 Drogon Engine (`services/drogon_infinity/`)**: Built with `CMAKE_CXX_STANDARD 20`, providing `GlobalGovernanceController` (`/api/v1/health`, `/api/global-gov/grants/evaluate`, `/api/global-gov/approvals/{id}/decide`) and containerized PostgreSQL 16 + Redis 7 via `services/drogon_infinity/docker-compose.yml`.
- **Flutter Mobile Client (`mobile/flutter_infinity_client/`)**: Adds `GlobalGovernanceScreen` to inspect live health summaries and process pending approval stages from mobile clients.

## 2. Dynamic RBAC + ABAC & Break-Glass Policy Engine
- **Custom Roles**: Managed via `GET/POST /api/global-gov/roles`, allowing tenant-scoped module lists and granular permission actions (`VIEW`, `CREATE`, `EDIT`, `DELETE`, `APPROVE`, `REJECT`, `EXPORT`, `FULL_CONTROL`).
- **Contextual ABAC Grants**: `POST /api/global-gov/grants` attaches attribute predicates (`countryCode`, `region`, `institutionId`, `department`, `clearanceLevel`) and optional time-bound expiration (`expiresAt`).
- **Policy Evaluation**: `POST /api/global-gov/grants/evaluate` checks Global Super Admin sovereign status (`national_admin`), active time-bounded Break-Glass authorizations, non-revoked/non-expired grants, and exact ABAC predicate matches.
- **Break-Glass Emergency Access**: `POST /api/global-gov/emergency-access` requires explicit justification, logs a SHA-256 `immutableDigest`, creates an alert notification, and cannot be silently erased from the append-only log.

## 3. Universal Approval Engine & Conflict-of-Interest Guard
- **Workflow Modes**: Supports `single_level`, `multi_level`, and `auto_routed` templates (`GET/POST /api/global-gov/workflows`).
- **Actions**: Supports `approved`, `rejected`, `returned_for_correction`, and `delegated` on `POST /api/global-gov/approvals/:id/decide`.
- **Conflict-of-Interest Enforcement**: When `conflictOfInterestGuard` is enabled, any attempt by the requester to decide their own request is rejected with HTTP `403` (`ERR_CONFLICT_OF_INTEREST`). Every decision updates the audit ledger and dispatches a notification.

## 4. Inspection, Encrypted Backups & Controlled Releases
- **Diagnostics**: `GET /api/global-gov/inspection/summary` aggregates server/frontend errors, integration readiness, archive SHA-256 chain integrity, and environment security checks.
- **Frontend Errors**: `POST /api/global-gov/errors/frontend` captures sanitized client exceptions; `POST /api/global-gov/errors/frontend/:id/resolve` closes resolved reports.
- **Backups**: `POST /api/global-gov/backups` records AES-256-GCM snapshot metadata and SHA-256 checksums; `POST /api/global-gov/backups/:id/verify` runs checksum validation (`restore_tested`).
- **Signed Release Gate**: `POST /api/global-gov/releases/:id/decision` blocks `approved` or `deployed` transitions unless both `stagingTestsPassed` and `securityScanPassed` are true, computes a SHA-256 signature digest, and supports `POST /api/global-gov/releases/:id/rollback`.

## 5. Production Environment Variables
- `SESSION_SECRET`: Persistent HMAC key for session tokens.
- `UEMS_FIELD_ENCRYPTION_KEY`: 256-bit key source for AES-256-GCM sensitive field encryption.
- `POSTGRES_PASSWORD`: Required before starting `services/drogon_infinity/docker-compose.yml`.
