# ETHIOPIA SMART NATIONS X — Backend Architecture & Persistent Volumes (Afaan Oromoo)

Galmeen kun qaamolee backend (Express, FastAPI, Drogon C++, PostgreSQL, Redis, Docker Compose fi GitHub Actions) maal akka hojjetan, garaagarummaa isaanii, fi persistent volume `/app/data` ibsa.

## 1. Garaagarummaa Qaamolee (Components)

| Qaama | Hojii isaa | Waan inni hin taane |
| :--- | :--- | :--- |
| **Express (`server.ts`, port 3000)** | Web/API/WebSocket ijoo: login, barattoota, qabxii, student protection vault (`/app/data`). | Database SQL miti; JSON store fi encrypted backup qindeessa. |
| **FastAPI (`backend/`, port 8000)** | Unified `/api/v1/*` API (PostgreSQL / SQLite) fi Fayda/NSID adapters. | Cache saffisaa miti. |
| **Drogon (`services/drogon_infinity/`)** | Companion C++20 high-throughput backend service. | Database miti; bakka bu'aa PostgreSQL miti. |
| **PostgreSQL** | Database guddaa: barattoota, qabxii, kaffaltii, account fi galmee sirnaa kuusa. | Cache saffisaa ykn API server miti. |
| **Redis** | Cache, session fi odeeffannoo yeroo gabaabaa saffisaan barbaachisu kuusa. | Database ijoo UEMS bakka bu'uu hin qabu. |
| **Docker Compose** | Tajaajiloota walitti hidhatan jalqaba, dhaaba, network fi volume qindeessa. | Application logic ykn database ofii miti. |
| **GitHub Actions** | Build/test fi release workflow ofumaan raawwata. | Server yeroo hunda app hojjechiisu miti. |

## 2. Garaagarummaa Volume Sadaffaa (Persistent Volumes)

| Volume | Bakka container keessa | Daataa kuusu |
| :--- | :--- | :--- |
| `uemsx_pgdata` / `uems_pg_data` | `/var/lib/postgresql/data` | Database PostgreSQL (barattoota, qabxii, kaffaltii fi kkf). |
| `uemsx_redis` / `uems_redis_data` | `/data` | Redis persistence/cache data (`--appendonly yes`). |
| `uemsx_minio` | `/data` | Object storage (uploads, certificates, encrypted archives). |
| `uemsx_appdata` / `uems_app_data` | `/app/data` | Faayilota application: `uems-store.json`, `student-vault-backups/`, suuraa, PDF fi uploads. |

## 3. Eegumsa Folder Permission (`/app/data`)
- **`frontend.Dockerfile`**: `mkdir -p /app/data/student-vault-backups && chown -R node:node /app` (`USER node`).
- **`backend/Dockerfile`**: `mkdir -p /app/data && chown -R esnx:esnx /app` (`USER esnx`).
- **Hubachiisa**: Persistent volume backup strategy bakka hin bu'u. Daataa PostgreSQL fi `/app/data` yeroo yerootti bakka alaa irratti backup godhi, akkasumas `docker compose down -v` hin fayyadamin.

## 4. Ajaja Hojii Irra Oolchuuf
```bash
docker compose config
docker compose up -d --build
docker volume ls
docker compose exec uemsx-app ls -lah /app/data
docker compose logs -f uemsx-app
```
