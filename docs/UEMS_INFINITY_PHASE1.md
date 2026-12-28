# UEMS ∞ — Universal Education Management System (Phase 1 Deployment & Architecture)

**National Brand:** `ITOOPHIYAA TOKKO – DIRREE DIJITAALAA TOKKO – CARRAALEE DAANGAA HIN QABNE.`

---

## 1. Architecture Summary

UEMS ∞ extends the running **ESN-X · UEMS X** ecosystem without altering or removing any existing student, teacher, examination, identity, biometric, certificate, or FAYIDA KOO modules.

- **Web Platform (Active Runtime):** React 19 + TypeScript + Tailwind CSS (`src/modules/infinity/UemsInfinityView.tsx`) backed by Express (`server/src/routes/uemsInfinity.ts`), i18next multilingual locales (`om`, `en`, `am`), and authenticated RBAC endpoints under `/api/infinity/*`.
- **PostgreSQL Schema Migration:** `server/sql/migrations/011_uems_infinity_phase1.sql` adds `admin_territorial_units`, `national_institutions`, `universal_employees`, `employee_transfer_promotions`, `employee_activity_history`, `smart_exam_scores`, and `uems_infinity_approvals`.
- **Companion C++ Drogon Service:** `services/drogon_infinity/` provides parameterized PostgreSQL controllers (`UniversalIdentityController.h` / `.cc`) for high-throughput national deployment.
- **Companion Flutter Mobile & Web App:** `mobile/flutter_infinity_client/` provides Android & Web screens for Universal Employee Registration (`universal_registration_screen.dart`) and Smart Mark Entry Boxes (`smart_mark_entry_screen.dart`).

---

## 2. Core Phase 1 Capabilities

1. **Universal Employee Identity Engine**
   - Captures all 17 identity, organizational, territorial, contact, status, and assignment fields.
   - Instant Employee ID / Code lookup (`GET /api/infinity/employees/lookup/:code`) resolves institution, department, classes, and linked students.
   - Enforces duplicate ID/code checks (`409 Conflict`), generates unique `EMP-ETH-*` / `FAC-*` codes when blank, records transfers/promotions and activity history, and synchronizes classroom faculty with `db.teachers`.

2. **Advanced Smart Mark Entry Boxes**
   - Individual editable score boxes per student: `Assessment (/20)`, `Quiz (/10)`, `MED (/30)`, and `Final (/40)`.
   - Never silently clamps or alters teacher scores: negative or out-of-range values are rejected (`400 Bad Request`) and highlighted as `Red`.
   - Automatic computation of `Total (/100)`, `Percentage`, Ethiopian grade letter (`A+`, `A`, `B`, `C`, `D`, `F`, or `INC`), and `Pass / Fail / Incomplete`.
   - Four visual + accessible states: `Green` (valid & complete), `Yellow` (incomplete), `Red` (invalid), `Blue` (approved & locked against teacher overwrite with `403 ERR_MARK_LOCKED`).
   - Approved/saved marks automatically synchronize into `db.marks` and `db.markChangeHistory`.

3. **Territorial & National Institution Network + Intelligence Engine**
   - Multi-tier registration across `Federal`, `Region`, `Zone`, `Woreda`, `School`, `University`, and `TVET`, gated by Super Administrator approval (`POST /api/infinity/approvals/:id/decision`).
   - Deterministic academic performance metrics (Highest, Lowest, Class Average, Pass %, Fail %, Subject & School Comparisons).
   - Advisory-only Intelligence Engine detecting duplicate candidates, missing score boxes, large score revisions, attendance irregularities, and academic support advisories without replacing human authorization.

---

## 3. REST API Endpoints (`/api/infinity/*`)

| Method | Path | Purpose |
| :--- | :--- | :--- |
| `GET` | `/api/infinity/overview` | National counts, institutions, units, and pending approvals |
| `GET`, `POST` | `/api/infinity/territorial-units` | List or register Federal/Region/Zone/Woreda units |
| `GET`, `POST` | `/api/infinity/institutions` | List or register Schools, Universities, TVETs, and Bureaus |
| `GET`, `POST` | `/api/infinity/employees` | List or register 17-field Universal Employees |
| `GET` | `/api/infinity/employees/lookup/:code` | Instant Employee ID/Code lookup + linked entities |
| `PATCH` | `/api/infinity/employees/:id` | Update employee profile and status |
| `POST` | `/api/infinity/employees/:id/movements` | Record transfer, promotion, or reassignment history |
| `POST` | `/api/infinity/employees/:id/approve` | Approve pending universal employee account |
| `GET` | `/api/infinity/smart-marks` | Filter smart score boxes by school, grade, section, subject |
| `POST` | `/api/infinity/smart-marks/save-batch` | Save validated score boxes and sync `db.marks` |
| `POST` | `/api/infinity/smart-marks/approve` | Approve & lock complete (`green` -> `blue`) score boxes |
| `POST` | `/api/infinity/smart-marks/:id/correct` | Audited Director / Exam Officer / Owner mark correction |
| `GET` | `/api/infinity/analytics/overview` | Class, subject, school, and teacher performance analytics |
| `GET` | `/api/infinity/intelligence/insights` | Advisory intelligence feed (human-decision-required) |
| `GET`, `POST` | `/api/infinity/approvals`, `/api/infinity/approvals/:id/decision` | Super Administrator approval queue and decision execution |

---

## 4. Security & Privacy Controls

- **RBAC Scope Isolation:** `GET /api/workspace` strips `universalEmployees`, `employeeMovements`, `employeeActivities`, `infinityApprovals`, and unapproved `smartScoreBoxes` for `student`, `parent`, and `citizen` sessions.
- **Cross-School Guardrails:** School-scoped administrators, directors, and teachers cannot register employees or submit marks for schools outside their `schoolId`.
- **Parameterized Companion SQL:** Both PostgreSQL migration `011` and the C++ Drogon controller (`execSqlSync`) bind all user inputs safely.

---

## 5. Companion Build Commands

- **Web App & API Tests:** `npm test` · `npm run lint` · `npm run build`
- **C++ Drogon Companion:** `cd services/drogon_infinity && cmake -B build && cmake --build build`
- **Flutter Android / Web Companion:** `cd mobile/flutter_infinity_client && flutter pub get && flutter run`
