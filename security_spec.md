# Online Data Storage System (Super Admin RBAC) — Security Specification

## 1. Role Hierarchy & Invariants
1. **Default Deny**: All unmatched Firestore paths are denied (`allow read, write: if false`).
2. **Super Admin (`isSuperAdmin()`)**: Signed in with `email_verified == true` as bootstrapped owner `wabidham@gmail.com` OR has `/admins/{uid}` with `active == true && role == 'superadmin'`.
3. **Authorized Admin (`isAuthorizedAdmin()`)**: Signed in with `/admins/{uid}` where `active == true && role == 'admin'`.
4. **No Self-Elevation**: Non-superadmins cannot create, update, or delete `/admins/{adminId}`. Even a Super Admin creating an admin from the client can only assign `role: 'admin'` (never `'superadmin'`).
5. **Main Database (`/records/{recordId}`)**:
   - `get`/`list`: Super Admin sees all; Authorized Admin sees ONLY records where `ownerUid == uid` OR `uid in sharedWith`. Regular users see nothing.
   - `create`: Active verified Admin only; `ownerUid == uid`, `updatedBy == uid`, `sharedWith` is a list of max 20 items, `createdAt == request.time`, `updatedAt == request.time`.
   - `update`: Verified Super Admin may edit `title`, `content`, `sharedWith`, `updatedBy`, `updatedAt` (while preserving `ownerUid` and `createdAt`). Authorized Admin may ONLY edit `title`, `content`, `updatedBy`, `updatedAt` on owned/shared records (cannot alter `sharedWith`, `ownerUid`, or `createdAt`).
   - `delete`: Super Admin ONLY (`isSuperAdmin()`).
6. **Immutable Backups (`/backups/{backupId}`)**: Read/list/create by Super Admin only; `update` and `delete` strictly denied (`false`).
7. **Immutable Audit Logs (`/auditLogs/{logId}`)**: Read/list by Super Admin only; append-only `create` by active verified Admin with `performedBy == request.auth.uid` and `createdAt == request.time`; `update` and `delete` strictly denied (`false`).
8. **Admin Invitations (`/invitations/{inviteId}`)**: Read/list/create by Super Admin only (stores 64-char SHA-256 `codeHash`, never raw code); Super Admin may only update `active` to `false` to revoke; `delete` strictly denied (`false`).

## 2. Adversarial "Dirty Dozen" Payloads (All Must Be Denied)
1. Authorized Admin or regular user creates `/admins/{myUid} { role: 'superadmin' }` -> DENIED.
2. Unverified token with `email: 'wabidham@gmail.com'` and `email_verified: false` reads `/backups` -> DENIED.
3. Disabled Admin (`active: false`) creates/reads `/records` -> DENIED.
4. Authorized Admin deletes `/records/r1` -> DENIED (Super Admin only).
5. Authorized Admin modifies `sharedWith` on an existing record -> DENIED.
6. Admin creates record without `updatedBy == request.auth.uid` -> DENIED.
7. Admin writes record with `sharedWith` array of 25 items -> DENIED (`size() <= 20`).
8. Admin spoofs `createdAt` or `updatedAt` != `request.time` -> DENIED.
9. User injects shadow field `isSuper: true` on `/records` -> DENIED (`hasOnly`).
10. Super Admin or Admin attempts `updateDoc` or `deleteDoc` on `/backups` or `/auditLogs` -> DENIED.
11. Admin writes audit log with `performedBy` != `request.auth.uid` -> DENIED.
12. Super Admin tries to create an invitation with `role: 'superadmin'` or raw non-hex code -> DENIED.
