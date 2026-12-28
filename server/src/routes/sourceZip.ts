import express from 'express';
import fs from 'fs';
import JSZip from 'jszip';
import path from 'path';

export const sourceZipRouter = express.Router();

const ROOT_DIR = path.resolve(process.cwd());

const EXCLUDED_DIRS = new Set([
  'node_modules',
  'dist',
  'dev-dist',
  '.git',
  'data',
  '.aistudio',
  '.cache',
  '.next',
  'coverage',
  'tmp',
]);

const EXCLUDED_FILE_PATTERNS = [
  /^\.env(?!\.example$)/i,
  /\.log$/i,
  /\.tmp$/i,
  /\.key$/i,
  /\.pem$/i,
  /\.p12$/i,
  /\.pfx$/i,
  /\.keystore$/i,
  /\.jks$/i,
  /\.bak$/i,
  /firebase-adminsdk.*\.json$/i,
  /service[-_]?account.*\.json$/i,
  /\.DS_Store$/i,
  /^Paste_[A-Za-z]+_\d+__/i,
  /^Screenshot_\d{8}-\d{6}/i,
];

const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB safety cap per file
const MAX_TOTAL_FILES = 2500;

interface CollectedFile {
  relPath: string;
  absPath: string;
  sizeBytes: number;
  category: string;
}

function isExcludedFileName(fileName: string): boolean {
  return EXCLUDED_FILE_PATTERNS.some((re) => re.test(fileName));
}

function categorizePath(relPath: string): string {
  if (relPath.startsWith('src/')) return 'Frontend (React + TypeScript + Tailwind)';
  if (relPath.startsWith('server/') || relPath === 'server.ts') return 'Backend (Express + Security + APIs)';
  if (relPath.startsWith('public/')) return 'PWA Assets & Icons';
  if (relPath.startsWith('tests/')) return 'Automated Test Suites';
  if (relPath.startsWith('docs/')) return 'Documentation';
  if (relPath.startsWith('mobile/') || relPath.startsWith('backend/') || relPath.startsWith('services/')) {
    return 'Platform Extensions';
  }
  return 'Root Config & Infrastructure';
}

function collectSourceFiles(dir: string, acc: CollectedFile[] = []): CollectedFile[] {
  if (acc.length >= MAX_TOTAL_FILES) return acc;
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return acc;
  }

  for (const entry of entries) {
    if (acc.length >= MAX_TOTAL_FILES) break;
    const absPath = path.resolve(dir, entry.name);
    // Strict boundary confinement
    if (!absPath.startsWith(ROOT_DIR + path.sep)) continue;

    if (entry.isSymbolicLink()) continue;
    if (entry.isDirectory()) {
      if (EXCLUDED_DIRS.has(entry.name)) continue;
      collectSourceFiles(absPath, acc);
    } else if (entry.isFile()) {
      if (isExcludedFileName(entry.name)) continue;
      try {
        const realPath = fs.realpathSync(absPath);
        if (!realPath.startsWith(ROOT_DIR + path.sep)) continue;
        const stat = fs.statSync(realPath);
        if (stat.size > MAX_FILE_BYTES) continue;
        const relPath = path.relative(ROOT_DIR, absPath).split(path.sep).join('/');
        acc.push({
          relPath,
          absPath: realPath,
          sizeBytes: stat.size,
          category: categorizePath(relPath),
        });
      } catch {
        // skip unreadable file
      }
    }
  }
  return acc;
}

function buildGeneratedDocs(files: CollectedFile[], totalBytes: number): Record<string, string> {
  const generatedAt = new Date().toISOString();
  const byCategory: Record<string, number> = {};
  for (const f of files) {
    byCategory[f.category] = (byCategory[f.category] || 0) + 1;
  }
  const categoryLines = Object.entries(byCategory)
    .sort((a, b) => b[1] - a[1])
    .map(([k, v]) => `- **${k}**: ${v} files`)
    .join('\n');

  const mainDoc = `# ETHIOPIA SMART NATIONS X (ESN-X)
## Complete Source Package & Architecture Documentation

Generated: ${generatedAt}
Included Source Files: ${files.length}
Uncompressed Size: ${(totalBytes / (1024 * 1024)).toFixed(2)} MB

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
${categoryLines}

### Excluded for Security
The following directories and files are automatically excluded from this ZIP archive:
- \`node_modules/\`, \`dist/\`, \`dev-dist/\`, \`.git/\`
- \`data/\` (live local databases & encrypted backup files)
- \`.env\`, \`.env.local\`, \`.env.production\`, private keys (\`*.key\`, \`*.pem\`), and service account files

---

## 3. Core Technologies & Dependencies
- **Frontend**: React 19, TypeScript, Vite 8, Tailwind CSS 4, Lucide Icons, i18next, JSZip, vite-plugin-pwa (Workbox)
- **Backend**: Node.js 20+, Express 4, WebSocket (\`ws\`), \`scrypt\` password hashing, HMAC-SHA256 tokens, TOTP MFA (RFC 6238), AES-256-GCM field & backup encryption
- **Standalone Python API**: FastAPI + SQLAlchemy (\`backend/\`) with Fayda Demo Adapter, NSID Adapter, and Student Protection
- **Cloud Data Layer**: Firebase Auth & Cloud Firestore with deployed \`firestore.rules\`
- **Offline Storage**: Service Worker precaching + runtime caching + IndexedDB AES-256-GCM encrypted operation queue with automatic online sync

See \`INSTALLATION.md\`, \`CROSS_PLATFORM_PWA_GUIDE.md\`, and \`STUDENT_PROTECTION_ARCHITECTURE.md\` inside this archive for full operational instructions.
`;

  const installDoc = `# Installation & Publishing Guide
## ETHIOPIA SMART NATIONS X (ESN-X)

### Prerequisites
- Node.js **20+** (recommended LTS)
- npm (or Bun)
- Optional: Python **3.11+** for standalone FastAPI backend (\`backend/\`)
- Optional: Docker & Docker Compose for containerized deployment

### 1. Local Installation & Production Run
\`\`\`bash
# 1. Unzip the archive and enter the folder
unzip ETHIOPIA-SMART-NATIONS-X-source.zip
cd ethiopia-smart-nations-x

# 2. Install all dependencies
npm install

# 3. Configure environment variables (copy .env.example to .env)
cp .env.example .env
# Edit .env to set UEMS_ADMIN_PASSCODE, UEMS_FIELD_ENCRYPTION_KEY, UEMS_TOKEN_SECRET, etc.

# 4. Run full automated test suite
npm test

# 5. Type-check and build production bundle
npm run lint
npm run build

# 6. Start the server (Express + API + WebSocket + Vite/dist)
npm run dev       # Development mode (port 3000)
# OR for production:
NODE_ENV=production npm start
\`\`\`

### 2. Environment Variables (see \`.env.example\`)
Never commit \`.env\` or share secret keys publicly:
- \`UEMS_ADMIN_PASSCODE\`: Initial Global Super Admin passcode (overrides claimed passcode)
- \`UEMS_FIELD_ENCRYPTION_KEY\`: 32+ char key used for AES-256-GCM encryption of student IDs & backups
- \`UEMS_NID_HMAC_PEPPER\`: HMAC pepper for National ID duplicate checks
- \`GEMINI_API_KEY\`: Optional server-side API key for AI assistant endpoints

### 3. Installing as a Cross-Platform App (PWA)
- **Android (Chrome / Edge)**: Open the app URL, tap **Install App** in the top header (or Browser Menu → *Add to Home Screen*).
- **iPhone / iPad (Safari)**: Tap **Share** → **Add to Home Screen** (180x180 PNG icon included).
- **Windows / macOS / Linux (Chrome / Edge / Brave)**: Click the **Install App** button in the header or the address bar install icon to launch in standalone desktop window mode.

### 4. Docker Deployment
\`\`\`bash
docker compose up --build -d
\`\`\`
The full-stack app listens on port **3000**.

### 5. Security Checklist Before Production Launch
1. Set strong unique values for \`UEMS_ADMIN_PASSCODE\` and \`UEMS_FIELD_ENCRYPTION_KEY\`.
2. Sign in as Global Super Admin and enroll **6-digit TOTP MFA** inside **Student Record Protection**.
3. Verify \`firestore.rules\` in Firebase Console before sharing cloud data storage broadly.
4. Schedule regular external encrypted backups of \`data/\` and run dry-run restore tests in the dashboard.
`;

  const pwaDoc = `# Cross-Platform PWA, Offline Mode & Performance Architecture

## 1. Progressive Web App Compliance
Configured via \`vite-plugin-pwa\` in \`vite.config.ts\` and \`index.html\`:
- Web App Manifest with \`id\`, \`name\`, \`short_name\`, \`start_url: "/"\`, \`scope: "/"\`, \`display: "standalone"\`
- Icons: \`/pwa-192x192.png\`, \`/pwa-512x512.png\`, \`/pwa-maskable-512x512.png\` (safe-zone padded), \`/apple-touch-icon.png\` (180x180), \`/icon.svg\`
- In-App Install Prompt (\`src/components/PWAInstallButton.tsx\`) supporting Chromium \`beforeinstallprompt\` and iOS Safari instructions

## 2. Offline Mode (Service Worker + IndexedDB)
- **Workbox Precaching**: App shell HTML, JS chunks, CSS, icons, and fonts cached automatically
- **Runtime Caching**: \`CacheFirst\` for fonts, \`NetworkFirst\` (4s timeout) for public health/overview APIs
- **Encrypted IndexedDB Queue** (\`src/utils/offlineVault.ts\`): Stores offline student/attendance/mark mutations encrypted with WebCrypto **AES-256-GCM**
- **Automatic Online Sync**: Listens to browser \`online\` events and automatically flushes queued changes to \`POST /api/sync/batch\` when connectivity returns, reporting synced and conflicted records

## 3. Performance Optimization for Low-End Devices
- Code splitting & lazy loading (\`React.lazy\` + \`Suspense\`) for heavy feature modules including ZIP Center and Student Record Protection
- Responsive mobile-first layout built with Tailwind CSS across phones, tablets, laptops, and desktops
- Graceful offline fallback banners and clear network status indicators (\`Online\`, \`Limited Connection\`, \`Offline Mode\`)
`;

  const protectionDoc = `# Permanent Student Registration Protection & Admin Authorization System

All 14 security controls are enforced on the Express backend (\`server/src/routes/studentProtection.ts\`, \`server/src/index.ts\`, \`server/src/auth.ts\`, \`server/src/db.ts\`):

1. **Permanent Registration**: Every registered student is persisted immediately to the main database with a UUID, student code, enrollment date, and SHA-256 integrity hash.
2. **No Unauthorized Deletion**: Teachers, students, staff, parents, citizens, and limited admins receive **HTTP 403** on any deletion attempt.
3. **Global Super Admin Authorization**: Only the verified Global Super Admin (\`role === 'national_admin' && ownerVerified === true\`) can authorize permanent deletion.
4. **Data Loss Protection**: Logout, app updates, device changes, and inactivity never delete or purge registered student records.
5. **Soft Delete (Archiving)**: Calling \`DELETE /api/students/:id\` or \`POST /api/student-protection/students/:id/archive\` **never** hard-deletes; it marks the record \`Archived\` while preserving original status, marks, attendance, invoices, and identity records.
6. **Restore System**: Global Super Admin can restore any archived student back to their original status at any time.
7. **Strong Authentication (Password + MFA)**: Permanent deletion requires server-verified password/passcode AND active 6-digit RFC 6238 TOTP MFA code.
8. **Comprehensive Audit Log**: Every registration, modification, protected field edit/block, archive, restoration, deletion request, rejection, approval, backup, and verification is logged with actor ID, role, date/time, and reason.
9. **Server-Side Database Security**: All permissions are checked server-side; internal backup paths and private vault state are stripped from public \`/api/workspace\`.
10. **AES-256-GCM Encrypted Automatic Backups**: Automatic encrypted vault backups run on new student registrations and strictly **before** any permanent deletion. Multiple versions are retained with SHA-256 checksums and dry-run restore verification.
11. **Two-Step Deletion Approval**: Step 1 submits a deletion request and immediately soft-archives the record. Step 2 requires Global Super Admin explicit confirmation phrase (\`PERMANENTLY DELETE <STUDENT_CODE>\`), password, 6-digit MFA code, and reason.
12. **No Hidden Deletion**: Unauthorized attempts are blocked, logged as \`UNAUTHORIZED_DELETE_BLOCKED\`, and trigger immediate high-severity alert notifications to the Global Super Admin.
13. **Admin Dashboard (\`/system/student-protection\`)**: Live counters for total registered, active, archived, pending requests, blocked attempts, and backups, plus recovery, audit log, MFA enrollment, and integrity tamper check tabs.
14. **Data Integrity Protection**: Immutable core fields (\`studentUuid\`, \`studentCode\`, \`fullName\`, \`enrollmentDate\`, \`schoolId\`) are locked with a SHA-256 hash. Non-Super-Admin attempts to modify them are blocked, logged, and alerted.
`;

  const apkGuideOm = `# Qajeelfama Ijaarsa APK Android (Afaan Oromoo)
## ETHIOPIA SMART NATIONS X (ESN-X)

Faayiloota appii kanaa GitHub irratti erga bantanii/baastanii booda, Android APK ijaaruuf karaalee lama qabdu:

### Karaa 1: Android Studio / Gradle (\`mobile/android/\`)
1. ZIP kana unzip godhaa (GitHub root irratti yoo ol kaa'ame \`git clone\` godhaa).
2. **Android Studio** keessatti folder \`mobile/android/\` banaa.
3. SDK fi Gradle sync xumuruu eegaa.
4. Web app URL ykn local build \`MainActivity.kt\` keessatti mirkaneessaa.
5. Menu irraa: **Build → Build Bundle(s) / APK(s) → Build APK(s)** cuqaasaa.
6. APK qophaa'e \`mobile/android/app/build/outputs/apk/debug/app-debug.apk\` keessatti argama.

### Karaa 2: PWA irraa gara APK (TWA / Bubblewrap)
\`\`\`bash
npm install -g @bubblewrap/cli
bubblewrap init --manifest=https://<app-url>/manifest.webmanifest
bubblewrap build
\`\`\`

### Qajeelfama GitHub & Render Deploy
- Faayiloota ZIP \`ETHIOPIA-SMART-NATIONS-X-GITHUB-READY.zip\` keessaa **akkuma jirutti root repository irratti** extract/upload godhaa (folder dabalataa keessa osoo hin galchin).
- Render irratti \`frontend.Dockerfile\`, \`Dockerfile\`, \`package.json\`, \`server.ts\`, \`vite.config.ts\`, \`tsconfig.json\`, \`.gitignore\`, \`src/\`, \`server/\`, fi \`public/\` root irratti argamuu mirkaneessaa.
- **Of Eeggannoo Nageenyaa:** Faayila \`.env\` dhugaa, password, database URL, API key, JWT secret, ykn folder \`data/\` GitHub irratti hin maxxansinaa. Faayila \`.env.example\` qofa maxxansaa.
`;

  const dbPersistenceDoc = `# ETHIOPIA SMART NATIONS X
## DATABASE PERSISTENCE — PostgreSQL + Node.js (Neon / Render Guide)

### 1. Summary of Persistence Architecture
This repository now ships with **both**:
1. **Relational SQL Schema & Migrations**: \`server/sql/schema.sql\` and \`server/sql/migrations/001\` through \`018\` (including \`018_app_state_persistence.sql\` for \`app_state\`).
2. **Working Runtime PostgreSQL Store Integration**:
   - \`pg\` and \`@types/pg\` are installed in \`package.json\`.
   - \`server/src/postgres.ts\`: Pooled PostgreSQL connection manager (\`DATABASE_URL\`, safe TLS defaults, \`checkDatabase()\`, \`closeDatabase()\`).
   - \`server/src/postgresStore.ts\`: \`ensureAppStateTable()\`, \`loadAppState()\`, \`saveAppState()\`, and \`SerializedPostgresWriter\` (prevents concurrent write races).
   - \`server/src/db.ts\`: Calls \`hydrateDbFromPostgresIfConfigured()\` at startup (\`server.ts\`) to load authoritative state from PostgreSQL before accepting requests, mirrors local atomic backups, and enqueues serialized \`saveAppState()\` write-through saves on every \`writeDb()\` call when \`DATABASE_URL\` is set.
   - \`server/sql/run-migrations.mjs\`: Cross-platform Node.js migration runner that applies \`000_schema.sql\` and \`001..018\` **without requiring \`psql\`**.
   - \`server/sql/run_migrations.sh\`: Bash/\`psql\` migration runner (also updated for \`001..018\`).
   - \`server/src/scripts/importJsonToPostgres.ts\`: Safe CLI import utility to migrate an existing local \`data/uems-store.json\` into PostgreSQL \`app_state\`.
   - Health & status endpoints: \`GET /api/health\`, \`GET /api/v1/health\`, and \`GET /api/system/database-status\`.

### 2. SQL — Cloud App State Table (\`018_app_state_persistence.sql\`)
\`\`\`sql
CREATE TABLE IF NOT EXISTS app_state (
  id SMALLINT PRIMARY KEY CHECK (id = 1),
  state JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO app_state (id, state)
VALUES (1, '{}'::jsonb)
ON CONFLICT (id) DO NOTHING;
\`\`\`

### 3. Render & Neon Setup Steps
1. Create a PostgreSQL database (for example, Neon Free) and copy its pooled connection string.
2. In **Render → Service → Environment**, add secret environment variable:
   - Key: \`DATABASE_URL\`
   - Value: your PostgreSQL connection string (**never** commit this to GitHub or send in chat/screenshots).
3. Also set persistent random secrets in Render Environment (do not change on every deploy):
   - \`UEMS_FIELD_ENCRYPTION_KEY\` (32+ chars)
   - \`UEMS_NID_HMAC_PEPPER\` (32+ chars)
   - \`SESSION_SECRET\`, \`JWT_SECRET\`, \`REFRESH_SECRET\`
4. Run migrations once (no \`psql\` needed):
   \`\`\`bash
   DATABASE_URL="postgresql://..." node server/sql/run-migrations.mjs
   \`\`\`
5. Optional: if migrating existing local records, take a backup first, then run:
   \`\`\`bash
   DATABASE_URL="postgresql://..." npx tsx server/src/scripts/importJsonToPostgres.ts
   \`\`\`
6. Verify live mode: open \`GET /api/system/database-status\` and confirm \`storageMode: "postgres"\` and \`connected: true\`.

### 4. Verification Checklist
1. Register a new student record; verify HTTP 201 and \`savedToServer: true\`.
2. Fetch \`GET /api/workspace\` and confirm the student appears.
3. Update status/class and verify persistence.
4. Refresh browser and log out / log back in; verify record remains.
5. Restart / redeploy Render service; verify record survives from PostgreSQL \`app_state\`.
6. Check \`GET /api/system/database-status\` reports \`connected: true\` and zero pending write errors.
7. Run backup and restore rehearsal periodically outside free-tier retention windows.

### 5. Important Architecture Note (Relational Roadmap)
The current runtime uses **PostgreSQL \`app_state\` JSONB cloud persistence** so all 852 existing \`readDb()\`/\`writeDb()\` calls across 27 modules survive Render restarts immediately without breaking existing workflows. Moving to fully normalized row-level queries against the relational tables defined in migrations \`001–017\` is a subsequent refactor phase. Never claim PostgreSQL is active unless \`DATABASE_URL\` is configured and \`GET /api/system/database-status\` confirms \`connected: true\`.
`;

  const superSmartSpecDoc = `# ETHIOPIA SMART NATIONS X
## IBSA SUPER SMART APPLICATION — Ibsa, Kaayyoo fi Amaloota (Afaan Oromoo & English)

### 1. Ibsa waliigalaa — Afaan Oromoo
ETHIOPIA SMART NATIONS X jechuun waltajjii dijitaalaa walitti hidhame, barnoota, bulchiinsa, tajaajila uummataa, odeeffannoo fi kalaqa teeknooloojii tokko keessatti walitti fiduuf yaadame dha. Kaayyoon isaa namoonni odeeffannoo argachuu, tajaajila fayyadamuu, hojii isaanii hordofuu fi murtii odeeffannoo irratti hundaa’e kennuu akka danda’an gargaaruu dha.

Appilikeeshiniin kun 'super smart' ta’uuf qofa maqaa ykn dizaayinii bareedaa qabaachuun hin gahu. Fuulota, button, galmee, barbaacha, gabaasa, database fi tajaajilli hundi dhugumaan hojjechuu; dogoggoraaf deebii ifa kennuu; odeeffannoo eeguu; akkasumas bilbila Android irratti sirnaan hojjechuu qaba.

### 2. Official English Description
ETHIOPIA SMART NATIONS X is envisioned as an integrated digital innovation platform connecting education, public services, administration, information management and technology-enabled solutions. It aims to help users access services, manage records, track activities and make informed decisions through a secure, accessible and reliable digital experience.

The term 'Super Smart' describes the product ambition, not a claim that every feature is already implemented. Each feature must be connected to working application logic, tested, secured and backed by reliable data storage before it is presented as active.

### 3. Amaloota Super-Smart (Planned & Integrated)
- **Dashboard / Fuula jalqabaa**: Haala tajaajiloota, hojiiwwan, beeksisa fi lakkoofsa gabaabaa agarsiisa.
- **Smart search / Barbaacha ogeessa**: Maqaa, lakkoofsa galmee ykn jecha barbaadameen odeeffannoo barbaada; hayyama fayyadamaa kabaja.
- **Role-based access / Hayyama sadarkaa**: Admin, hojjetaa, barsiisaa, barataa fi fayyadamaa idilee hojii isaanii qofa akka raawwatan to’ata.
- **Notifications / Beeksisa**: Hojii haaraa, jijjiirama galmee fi akeekkachiisa barbaachisaa agarsiisa.
- **Reports / Gabaasa**: Gabaasa guyyaa, ji’aa fi waggaa uuma; CSV/PDF export dabalataan qophaa’uu danda’a.
- **Audit trail / Seenaa hojii**: Eenyu, yoom, maal akka jijjiire galmeessa; hojii admin hordofa.
- **Multilingual interface / Afaanota hedduu**: Afaan Oromoo, Afaan Amaaraa fi English deeggaruuf qophaa’a.
- **Mobile-first / Bilbilaaf mijataa**: Android irratti fuula salphaa, saffisaa fi dubbisuuf mijataa qabaata.
- **Offline-friendly / Interneetii laafaa**: Fuulota muraasa cache gochuu; hojii offline galmeessuu yoo dandeesse booda wal-simsiisa.
- **AI assistant / Gargaaraa AI**: Gaaffii fayyadamaa hubatee qajeelfama kenna; odeeffannoo dhugaa fi hayyama qabu qofa fayyadama.
- **Data backup & restore / Kuusaa fi deebisanii kaasu**: Backup yeroo yeroon, qorannoo restore fi karoora balaa irraa dandamachuu qaba.
- **Accessibility / Namoota hundaaf**: Font guddisuu, keyboard navigation, contrast gaarii fi screen reader waliin hojjechuu.

### 4. Nageenya fi Iccitii Odeeffannoo
- Password karaa nageenya qabuun hash gochuu; password ifatti hin kuusin.
- HTTPS fayyadamuu; API fi database credentials koodii GitHub keessatti hin kaa’in.
- Role fi permission server irratti mirkaneessuu; button dhoksuun qofti nageenya miti.
- Input hunda validate gochuu; SQL injection, XSS fi CSRF irraa of eeguuf tarkaanfii fudhachuu.
- Odeeffannoo dhuunfaa barbaachisaa qofa walitti qabuu; retention fi deletion policy qabaachuu.
- Admin actions fi jijjiirama galmee audit log keessatti galmeessuu.
- Backup encrypted ta’e qopheessuu; yeroo yeroon restore test gochuu.

### 5. Database fi Hojii Itti Fufiinsa Qabu
Ibsa guutuu \`DATABASE_PERSISTENCE_POSTGRESQL.md\` ilaalaa: PostgreSQL connection (\`server/src/postgres.ts\`), \`app_state\` JSONB persistence adapter (\`server/src/postgresStore.ts\`), startup hydration & serialized write-through (\`server/src/db.ts\`, \`server.ts\`), migration runner (\`server/sql/run-migrations.mjs\`), fi health check (\`GET /api/system/database-status\`).

### 6. Test fi Ragaa Hojii
- Fuulli jalqabaa fi fuulonni keessaa hundi banamuu.
- Button hundi hojii sirrii raawwachuu; link duwwaa hin hafne.
- Login, logout, password reset fi role permissions qorachuu.
- Galmee haaraa uumuu, gulaaluu, barbaaduu fi haquu (hayyama yoo jiraate) qorachuu.
- Server restart/redeploy booda data duraan galmaa’e jiraachuu mirkaneessuu.
- Android screen sizes adda addaa irratti qorachuu.
- Network laafaa, server error fi database connection failure irratti ergaa ifaa agarsiisuu.
- Automated tests fi deployment health check qopheessuu.

### 7. Tarkaanfii Hojii Dursa Qabu
1. **Dursa 1 — Build / Deploy**: Dockerfile path (\`frontend.Dockerfile\`), build command fi start command sirreessuu; Render logs irraa dogoggora mirkaneessuu.
2. **Dursa 2 — Fuulota fi Button**: Link, form, button fi API route hunda tokko tokkoon qorachuu.
3. **Dursa 3 — Database Dhaabbataa**: JSON read/write irraa gara PostgreSQL cloud (\`app_state\` + migration \`001–018\`) walqabsiisuu fi tests waliin mirkaneessuu.
4. **Dursa 4 — Nageenya**: Authentication, permissions, secrets, validation fi audit logs.
5. **Dursa 5 — Smart Features**: Search, notifications, dashboard, reports fi AI assistant.
6. **Dursa 6 — Mobile & Release**: Android/PWA test, accessibility, performance fi documentation.

### 8. Product Vision Statement
“Technology that connects people, services and knowledge — securely, intelligently and inclusively.”
Kaayyoo: Teeknooloojii namoota, tajaajiloota fi beekumsa walitti hidhu — nageenyaan, hubannoon fi hunda hammachuun.
`;

  return {
    'ETHIOPIA-SMART-NATIONS-X-DOCUMENTATION.md': mainDoc,
    'INSTALLATION.md': installDoc,
    'CROSS_PLATFORM_PWA_GUIDE.md': pwaDoc,
    'STUDENT_PROTECTION_ARCHITECTURE.md': protectionDoc,
    'BUILD-APK-AFAAN-OROMOO.md': apkGuideOm,
    'DATABASE_PERSISTENCE_POSTGRESQL.md': dbPersistenceDoc,
    'SUPER_SMART_APPLICATION_SPEC.md': superSmartSpecDoc,
  };
}

const REQUIRED_GITHUB_ROOT_ITEMS = [
  'frontend.Dockerfile',
  'Dockerfile',
  'package.json',
  'server.ts',
  'vite.config.ts',
  'tsconfig.json',
  '.gitignore',
  '.env.example',
  'docker-compose.yml',
  'eslint.config.mjs',
  'metadata.json',
  'security_spec.md',
  'firebase-applet-config.json',
  'firebase-blueprint.json',
  'firestore.rules',
  'bun.lock',
  'server/src/postgres.ts',
  'server/src/postgresStore.ts',
  'server/sql/run-migrations.mjs',
  'server/sql/migrations/018_app_state_persistence.sql',
  'server/src/scripts/importJsonToPostgres.ts',
  'server/src/routes/nationalOperations.ts',
  '.github/workflows/ci.yml',
  '.github/workflows/deploy.yml',
  '.github/workflows/android-apk.yml',
  '.dockerignore',
  'scripts/auto-deploy.sh',
  'docs/NATIONAL_OPERATIONS_API.md',
  'docs/',
  'mobile/',
  'public/',
  'server/',
  'services/',
  'src/',
  'tests/',
];

const ALL_APP_ARCHIVE_FILENAME = 'all-this-application-ZIP.zip';

const SECURITY_EXCLUSIONS_SUMMARY = [
  'node_modules/',
  'dist/',
  'dev-dist/',
  '.git/',
  'data/ (live database & private backups)',
  '.env / private keys / service accounts',
  'temporary uploaded screenshot/paste logs',
];

function buildCategoryBreakdown(files: CollectedFile[]) {
  const byCategory: Record<string, { count: number; bytes: number }> = {};
  for (const f of files) {
    if (!byCategory[f.category]) {
      byCategory[f.category] = { count: 0, bytes: 0 };
    }
    byCategory[f.category].count += 1;
    byCategory[f.category].bytes += f.sizeBytes;
  }
  return Object.entries(byCategory)
    .map(([name, info]) => ({ name, count: info.count, bytes: info.bytes }))
    .sort((a, b) => b.count - a.count);
}

async function createSourceZipBuffer(
  flatRoot: boolean,
  options?: { folderName?: string; includeAllAppManifest?: boolean },
): Promise<{
  buffer: Buffer;
  fileCount: number;
  totalBytes: number;
}> {
  const files = collectSourceFiles(ROOT_DIR);
  const totalBytes = files.reduce((sum, f) => sum + f.sizeBytes, 0);
  const zip = new JSZip();
  const folderName = options?.folderName || 'ethiopia-smart-nations-x';
  const target = flatRoot ? zip : zip.folder(folderName)!;

  for (const file of files) {
    try {
      const content = fs.readFileSync(file.absPath);
      target.file(file.relPath, content);
    } catch {
      // skip transient unreadable file
    }
  }

  const existingPaths = new Set(files.map((f) => f.relPath));
  const docs = buildGeneratedDocs(files, totalBytes);
  let generatedAdded = 0;
  for (const [docName, docBody] of Object.entries(docs)) {
    if (!existingPaths.has(docName)) {
      target.file(docName, docBody);
      generatedAdded += 1;
    }
  }

  if (options?.includeAllAppManifest) {
    const categories = buildCategoryBreakdown(files);
    const manifestPayload = {
      archiveName: ALL_APP_ARCHIVE_FILENAME,
      projectName: 'ETHIOPIA SMART NATIONS X',
      layout: flatRoot ? 'root' : folderName,
      generatedAt: new Date().toISOString(),
      sourceFileCount: files.length,
      generatedDocCount: generatedAdded,
      totalPackagedFiles: files.length + generatedAdded + 2,
      totalUncompressedBytes: totalBytes,
      excludedForSecurity: SECURITY_EXCLUSIONS_SUMMARY,
      categories,
      files: files
        .map((f) => ({ path: f.relPath, category: f.category, bytes: f.sizeBytes }))
        .sort((a, b) => a.path.localeCompare(b.path)),
    };
    target.file('ALL_THIS_APPLICATION_MANIFEST.json', JSON.stringify(manifestPayload, null, 2));
    target.file(
      'ALL-THIS-APPLICATION-ZIP-README.md',
      [
        '# all this application ZIP',
        '## ETHIOPIA SMART NATIONS X (ESN-X) — Complete Application Package',
        '',
        `- Generated: ${manifestPayload.generatedAt}`,
        `- Source files included: ${files.length}`,
        `- Total uncompressed size: ${(totalBytes / (1024 * 1024)).toFixed(2)} MB`,
        `- Layout: ${flatRoot ? 'Files directly at ZIP root' : `Wrapped in ${folderName}/`}`,
        '',
        '### Quick Start',
        '```bash',
        flatRoot ? 'unzip all-this-application-ZIP.zip -d ethiopia-smart-nations-x' : 'unzip all-this-application-ZIP.zip',
        flatRoot ? 'cd ethiopia-smart-nations-x' : `cd ${folderName}`,
        'npm install',
        'cp .env.example .env',
        'npm run build',
        'NODE_ENV=production npm start',
        '```',
        '',
        'See `ALL_THIS_APPLICATION_MANIFEST.json` for the complete list of packaged files.',
        '',
      ].join('\n'),
    );
    generatedAdded += 2;
  }

  const buffer = await zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });

  return { buffer, fileCount: files.length + generatedAdded, totalBytes };
}

sourceZipRouter.get('/system/source-manifest', (_req, res) => {
  try {
    const files = collectSourceFiles(ROOT_DIR);
    const totalBytes = files.reduce((sum, f) => sum + f.sizeBytes, 0);
    const byCategory: Record<string, { count: number; bytes: number }> = {};
    for (const f of files) {
      if (!byCategory[f.category]) {
        byCategory[f.category] = { count: 0, bytes: 0 };
      }
      byCategory[f.category].count += 1;
      byCategory[f.category].bytes += f.sizeBytes;
    }

    const generatedDocs = [
      'ETHIOPIA-SMART-NATIONS-X-DOCUMENTATION.md',
      'INSTALLATION.md',
      'CROSS_PLATFORM_PWA_GUIDE.md',
      'STUDENT_PROTECTION_ARCHITECTURE.md',
      'BUILD-APK-AFAAN-OROMOO.md',
      'DATABASE_PERSISTENCE_POSTGRESQL.md',
      'SUPER_SMART_APPLICATION_SPEC.md',
    ];
    const relSet = new Set(files.map((f) => f.relPath));
    const githubRootReadiness = REQUIRED_GITHUB_ROOT_ITEMS.map((item) => {
      const present = item.endsWith('/')
        ? files.some((f) => f.relPath.startsWith(item))
        : relSet.has(item);
      return { path: item, present };
    });

    res.json({
      projectName: 'ETHIOPIA SMART NATIONS X',
      archiveFilename: 'ETHIOPIA-SMART-NATIONS-X-source.zip',
      githubArchiveFilename: 'ETHIOPIA-SMART-NATIONS-X-GITHUB-READY.zip',
      allAppArchiveFilename: ALL_APP_ARCHIVE_FILENAME,
      generatedAt: new Date().toISOString(),
      fileCount: files.length + generatedDocs.length,
      sourceFileCount: files.length,
      generatedDocs,
      githubRootReadiness,
      totalUncompressedBytes: totalBytes,
      categories: Object.entries(byCategory)
        .map(([name, info]) => ({ name, count: info.count, bytes: info.bytes }))
        .sort((a, b) => b.count - a.count),
      excludedForSecurity: SECURITY_EXCLUSIONS_SUMMARY,
      sampleFiles: files.slice(0, 60).map((f) => ({ path: f.relPath, bytes: f.sizeBytes })),
    });
  } catch (err) {
    res.status(500).json({
      error: `Failed to inspect source manifest: ${err instanceof Error ? err.message : 'Unknown error'}`,
    });
  }
});

sourceZipRouter.get('/system/all-application-zip/files', (_req, res) => {
  try {
    const files = collectSourceFiles(ROOT_DIR);
    const totalBytes = files.reduce((sum, f) => sum + f.sizeBytes, 0);
    const existingPaths = new Set(files.map((f) => f.relPath));
    const generatedDocs = [
      'ETHIOPIA-SMART-NATIONS-X-DOCUMENTATION.md',
      'INSTALLATION.md',
      'CROSS_PLATFORM_PWA_GUIDE.md',
      'STUDENT_PROTECTION_ARCHITECTURE.md',
      'BUILD-APK-AFAAN-OROMOO.md',
      'DATABASE_PERSISTENCE_POSTGRESQL.md',
      'SUPER_SMART_APPLICATION_SPEC.md',
    ].filter((name) => !existingPaths.has(name));
    const extraGenerated = ['ALL_THIS_APPLICATION_MANIFEST.json', 'ALL-THIS-APPLICATION-ZIP-README.md'];
    const allGenerated = [...generatedDocs, ...extraGenerated];

    res.json({
      archiveLabel: 'all this application ZIP',
      archiveFilename: ALL_APP_ARCHIVE_FILENAME,
      downloadUrl: '/api/system/all-application-zip',
      projectName: 'ETHIOPIA SMART NATIONS X',
      generatedAt: new Date().toISOString(),
      sourceFileCount: files.length,
      generatedDocCount: allGenerated.length,
      totalFileCount: files.length + allGenerated.length,
      totalUncompressedBytes: totalBytes,
      categories: buildCategoryBreakdown(files),
      generatedDocs: allGenerated,
      excludedForSecurity: SECURITY_EXCLUSIONS_SUMMARY,
      files: files
        .map((f) => ({ path: f.relPath, category: f.category, bytes: f.sizeBytes }))
        .sort((a, b) => a.path.localeCompare(b.path)),
    });
  } catch (err) {
    res.status(500).json({
      error: `Failed to list application files: ${err instanceof Error ? err.message : 'Unknown error'}`,
    });
  }
});

sourceZipRouter.get('/system/all-application-zip', async (req, res) => {
  try {
    const wrapped = req.query.layout === 'folder';
    const { buffer, fileCount, totalBytes } = await createSourceZipBuffer(!wrapped, {
      folderName: 'all-this-application-ZIP',
      includeAllAppManifest: true,
    });
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${ALL_APP_ARCHIVE_FILENAME}"`);
    res.setHeader('Content-Length', String(buffer.length));
    res.setHeader('X-Archive-File-Count', String(fileCount));
    res.setHeader('X-Archive-Uncompressed-Bytes', String(totalBytes));
    res.setHeader('Cache-Control', 'no-store');
    res.send(buffer);
  } catch (err) {
    res.status(500).json({
      error: `Failed to generate all this application ZIP: ${err instanceof Error ? err.message : 'Unknown error'}`,
    });
  }
});

sourceZipRouter.get('/system/source-zip', async (req, res) => {
  try {
    const flatRoot = req.query.layout === 'flat';
    const { buffer } = await createSourceZipBuffer(flatRoot);
    const filename = flatRoot
      ? 'ETHIOPIA-SMART-NATIONS-X-GITHUB-READY.zip'
      : 'ETHIOPIA-SMART-NATIONS-X-source.zip';
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Content-Length', String(buffer.length));
    res.setHeader('Cache-Control', 'no-store');
    res.send(buffer);
  } catch (err) {
    res.status(500).json({
      error: `Failed to generate source ZIP archive: ${err instanceof Error ? err.message : 'Unknown error'}`,
    });
  }
});

sourceZipRouter.get('/system/github-root-zip', async (_req, res) => {
  try {
    const { buffer } = await createSourceZipBuffer(true);
    const filename = 'ETHIOPIA-SMART-NATIONS-X-GITHUB-READY.zip';
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Content-Length', String(buffer.length));
    res.setHeader('Cache-Control', 'no-store');
    res.send(buffer);
  } catch (err) {
    res.status(500).json({
      error: `Failed to generate GitHub-ready ZIP archive: ${err instanceof Error ? err.message : 'Unknown error'}`,
    });
  }
});
