# Permanent Student Registration Protection & Admin Authorization System

All 14 security controls are enforced on the Express backend (`server/src/routes/studentProtection.ts`, `server/src/index.ts`, `server/src/auth.ts`, `server/src/db.ts`):

1. **Permanent Registration**: Every registered student is persisted immediately to the main database with a UUID, student code, enrollment date, and SHA-256 integrity hash.
2. **No Unauthorized Deletion**: Teachers, students, staff, parents, citizens, and limited admins receive **HTTP 403** on any deletion attempt.
3. **Global Super Admin Authorization**: Only the verified Global Super Admin (`role === 'national_admin' && ownerVerified === true`) can authorize permanent deletion.
4. **Data Loss Protection**: Logout, app updates, device changes, and inactivity never delete or purge registered student records.
5. **Soft Delete (Archiving)**: Calling `DELETE /api/students/:id` or `POST /api/student-protection/students/:id/archive` **never** hard-deletes; it marks the record `Archived` while preserving original status, marks, attendance, invoices, and identity records.
6. **Restore System**: Global Super Admin can restore any archived student back to their original status at any time.
7. **Strong Authentication (Password + MFA)**: Permanent deletion requires server-verified password/passcode AND active 6-digit RFC 6238 TOTP MFA code.
8. **Comprehensive Audit Log**: Every registration, modification, protected field edit/block, archive, restoration, deletion request, rejection, approval, backup, and verification is logged with actor ID, role, date/time, and reason.
9. **Server-Side Database Security**: All permissions are checked server-side; internal backup paths and private vault state are stripped from public `/api/workspace`.
10. **AES-256-GCM Encrypted Automatic Backups**: Automatic encrypted vault backups run on new student registrations and strictly **before** any permanent deletion. Multiple versions are retained with SHA-256 checksums and dry-run restore verification.
11. **Two-Step Deletion Approval**: Step 1 submits a deletion request and immediately soft-archives the record. Step 2 requires Global Super Admin explicit confirmation phrase (`PERMANENTLY DELETE <STUDENT_CODE>`), password, 6-digit MFA code, and reason.
12. **No Hidden Deletion**: Unauthorized attempts are blocked, logged as `UNAUTHORIZED_DELETE_BLOCKED`, and trigger immediate high-severity alert notifications to the Global Super Admin.
13. **Admin Dashboard (`/system/student-protection`)**: Live counters for total registered, active, archived, pending requests, blocked attempts, and backups, plus recovery, audit log, MFA enrollment, and integrity tamper check tabs.
14. **Data Integrity Protection**: Immutable core fields (`studentUuid`, `studentCode`, `fullName`, `enrollmentDate`, `schoolId`) are locked with a SHA-256 hash. Non-Super-Admin attempts to modify them are blocked, logged, and alerted.
