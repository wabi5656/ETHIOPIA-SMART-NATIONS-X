# ETHIOPIA SMART NATIONS X
## Bilingual Technical Deployment & Database Guide (English + Afaan Oromoo)

---

## Purpose / Kaayyoo
**English:** A practical, source-based guide for preparing **ETHIOPIA SMART NATIONS X** (`ETHIOPIA-SMART-NATIONS-X-source.zip`) for production deployment, persistent student records, security, backups, and verification.

**Afaan Oromoo:** Qajeelfama source code irratti hundaa'e; deployment, kuusaa ragaa barattootaa, nageenya, backup fi qorannoo hojii sirrii irratti xiyyeeffata.

> **Important / Hubachiisa:** Real server deployment, private `.env` secrets, domain/HTTPS, firewall rules, and end-to-end tests must be completed on your target hosting server before opening the app to real students.

---

## 1. Architecture & Two Storage Paths / Ijaarsa fi Kuusaa Lama
- **Main Web & Express API/WebSocket (`server.ts`, port `3000`)**: Mounts `/api/*` and persists JSON store + encrypted vault backups at `/app/data/uems-store.json` (mounted to persistent Docker volume **`uemsx_appdata`**).
- **Standalone Python FastAPI Backend (`backend/app/main.py`, port `8000`)**: Mounts `/api/v1/*` and persists records in PostgreSQL (Docker volume **`uemsx_pgdata`**) or local SQLite.
- **Persistent Volumes in `docker-compose.yml`**:
  - `uemsx_pgdata` → PostgreSQL database
  - `uemsx_redis` → Redis append-only cache
  - `uemsx_minio` → MinIO object storage
  - `uemsx_appdata` → Express `/app/data` (`uems-store.json` & `student-vault-backups/`)

**Critical Note / Murteessaa:** These two storage paths (`uemsx_appdata` JSON store and `uemsx_pgdata` PostgreSQL) do not automatically synchronize with each other. Confirm which API path your frontend uses and back up both if both are active.

---

## 2. Extract & Configure Secrets / ZIP baasii iccitii qopheessi
```bash
unzip ETHIOPIA-SMART-NATIONS-X-source.zip
cd ethiopia-smart-nations-x
cp .env.example .env
```
Set unique, strong, private values in `.env` (never commit `.env` to Git):
- `POSTGRES_PASSWORD`, `MINIO_ROOT_USER`, `MINIO_ROOT_PASSWORD`
- `SESSION_SECRET`, `JWT_SECRET`, `REFRESH_SECRET`
- `UEMS_FIELD_ENCRYPTION_KEY` (32+ chars — losing this key makes encrypted backups/IDs unreadable)
- `UEMS_NID_HMAC_PEPPER` (separate stable secret for duplicate-ID hashing)
- `UEMS_ADMIN_PASSCODE` (initial Global Super Admin passcode)
- Protection flags (enabled by default): `ENABLE_AUDIT_LOG=true`, `ENABLE_AUTOMATIC_BACKUP=true`, `ENABLE_STUDENT_PROTECTION=true`, `ENABLE_SOFT_DELETE=true`, `REQUIRE_ADMIN_APPROVAL=true`, `REQUIRE_MFA_FOR_DELETION=true`

---

## 3. Build, Start & Health Verification / Ijaari fi Kaasi
```bash
docker compose config
docker compose up -d --build
docker compose ps
docker compose logs --tail=200 uemsx-app
docker compose logs --tail=200 fastapi-backend
docker compose logs --tail=200 postgres
curl http://127.0.0.1:3000/api/health
curl http://127.0.0.1:8000/api/v1/health
```
Internal ports (`5432`, `6379`, `8000`, `9000`, `9001`) are bound to **`127.0.0.1`** in `docker-compose.yml` so databases and admin consoles are not exposed to the public internet.

---

## 4. Persistence Verification / Ragaan akka hin badne qorachuu
1. Register a test student through the live UI and record the student code/UUID.
2. Log out, log back in, and verify the student record is still listed.
3. Run `docker compose restart uemsx-app` and check again.
4. Run `docker compose exec uemsx-app ls -lah /app/data` and `docker volume ls`.
5. **Never run `docker compose down -v`** when you want to keep data (`-v` deletes named volumes).

---

## 5. Backup & Restore / Backup fi Deebisanii Kaasu
**PostgreSQL backup & restore:**
```bash
docker compose exec -T postgres pg_dump -U uems_admin uems_x > esnx-backup.sql
cat esnx-backup.sql | docker compose exec -T postgres psql -U uems_admin -d uems_x
```
**Express JSON store & encrypted vault backup:**
```bash
docker compose cp uemsx-app:/app/data/uems-store.json ./uems-store-backup.json
```
Store all backups off-server, encrypted, and test restoration regularly.

---

## 6. Release Checklist / Tarree Mirkaneessaa
- [ ] `.env` configured with strong, unique, private secrets.
- [ ] `uemsx_appdata:/app/data` volume confirmed in `docker-compose.yml`.
- [ ] `docker compose config` passes cleanly.
- [ ] All containers healthy with no critical errors in logs.
- [ ] Student register → logout → login → restart persistence test passes.
- [ ] Non-admin edit/delete blocked (HTTP 403) and Global Super Admin MFA enrolled.
- [ ] PostgreSQL and Express `/app/data` backups created and restore tested.
- [ ] HTTPS reverse proxy (Nginx/Caddy), DNS, and firewall configured.
- [ ] DEMO/TEST adapters (Fayda/NSID) clearly labelled until official credentials are provisioned.
