import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Timestamp,
} from 'firebase/firestore';
import {
  auth,
  BOOTSTRAPPED_ADMIN_EMAIL,
  db,
  formatReadableFirestoreError,
  handleFirestoreError,
  OperationType,
  STORAGE_LIMITS,
  testConnection,
  type AdminRole,
} from './firebase.ts';
import type { Student } from '../types/uems.ts';

const MIRROR_DB_NAME = 'esnx_students_cloud_mirror_v1';
const MIRROR_STORE_NAME = 'students';
const STUDENTS_COLLECTION = 'students';

function safeFirestoreStudentId(rawId: string): string {
  const cleaned = rawId.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 120);
  return cleaned || `stu-${Date.now()}`;
}

function serializeStudentForCloud(student: Student): string {
  // Keep photoDataUrl out if oversized so payload always fits safely inside Firestore rules (65 KB)
  const copy: Record<string, unknown> = { ...student };
  const raw = JSON.stringify(copy);
  if (raw.length <= 60000) return raw;
  delete copy.photoDataUrl;
  return JSON.stringify(copy).slice(0, 60000);
}

function openMirrorDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(MIRROR_DB_NAME, 1);
    req.onupgradeneeded = () => {
      const idb = req.result;
      if (!idb.objectStoreNames.contains(MIRROR_STORE_NAME)) {
        idb.createObjectStore(MIRROR_STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open local student mirror.'));
  });
}

export async function mirrorStudentLocally(student: Student): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  try {
    const idb = await openMirrorDb();
    await new Promise<void>((resolve, reject) => {
      const tx = idb.transaction(MIRROR_STORE_NAME, 'readwrite');
      tx.objectStore(MIRROR_STORE_NAME).put(student);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Non-fatal fallback
  }
}

export async function mirrorStudentsBatchLocally(students: Student[]): Promise<void> {
  if (typeof indexedDB === 'undefined' || students.length === 0) return;
  try {
    const idb = await openMirrorDb();
    await new Promise<void>((resolve, reject) => {
      const tx = idb.transaction(MIRROR_STORE_NAME, 'readwrite');
      const store = tx.objectStore(MIRROR_STORE_NAME);
      for (const s of students) {
        if (s && s.id) store.put(s);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Non-fatal fallback
  }
}

export async function loadMirroredStudentsLocally(): Promise<Student[]> {
  if (typeof indexedDB === 'undefined') return [];
  try {
    const idb = await openMirrorDb();
    return await new Promise<Student[]>((resolve, reject) => {
      const tx = idb.transaction(MIRROR_STORE_NAME, 'readonly');
      const req = tx.objectStore(MIRROR_STORE_NAME).getAll();
      req.onsuccess = () => resolve(Array.isArray(req.result) ? (req.result as Student[]) : []);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function removeMirroredStudentLocally(studentId: string): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  try {
    const idb = await openMirrorDb();
    await new Promise<void>((resolve, reject) => {
      const tx = idb.transaction(MIRROR_STORE_NAME, 'readwrite');
      tx.objectStore(MIRROR_STORE_NAME).delete(studentId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Non-fatal
  }
}

export function isCloudFirestoreAuthReady(): boolean {
  return Boolean(auth.currentUser && auth.currentUser.emailVerified);
}

export function getCloudUserEmail(): string | null {
  return auth.currentUser?.email || null;
}

export interface CloudAdminRecord {
  uid: string;
  email: string;
  role: 'superadmin' | 'admin';
  active: boolean;
  invitedBy?: string;
  createdAt?: Timestamp | null;
}

export async function signInGoogleWithOptions(options?: {
  loginHint?: string;
  selectAccount?: boolean;
}): Promise<{
  ok: boolean;
  email?: string;
  uid?: string;
  error?: string;
}> {
  try {
    await testConnection();
    const provider = new GoogleAuthProvider();
    const params: Record<string, string> = {};
    if (options?.selectAccount !== false) {
      params.prompt = 'select_account';
    }
    if (options?.loginHint) {
      params.login_hint = options.loginHint;
    }
    if (Object.keys(params).length > 0) {
      provider.setCustomParameters(params);
    }
    const cred = await signInWithPopup(auth, provider);
    return {
      ok: true,
      email: cred.user.email || undefined,
      uid: cred.user.uid,
    };
  } catch (error) {
    return {
      ok: false,
      error: formatReadableFirestoreError(error),
    };
  }
}

export async function signInGoogleCloudOwner(): Promise<{
  ok: boolean;
  email?: string;
  error?: string;
}> {
  return signInGoogleWithOptions({
    loginHint: BOOTSTRAPPED_ADMIN_EMAIL,
    selectAccount: true,
  });
}

export async function signInEmailPasswordCloud(
  email: string,
  password: string,
): Promise<{
  ok: boolean;
  email?: string;
  uid?: string;
  emailVerified?: boolean;
  error?: string;
}> {
  try {
    await testConnection();
    const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
    return {
      ok: true,
      email: cred.user.email || undefined,
      uid: cred.user.uid,
      emailVerified: cred.user.emailVerified,
    };
  } catch (error) {
    return {
      ok: false,
      error: formatReadableFirestoreError(error),
    };
  }
}

export async function createEmailPasswordCloud(
  email: string,
  password: string,
): Promise<{
  ok: boolean;
  email?: string;
  uid?: string;
  verificationSent?: boolean;
  error?: string;
}> {
  try {
    await testConnection();
    const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
    let verificationSent = false;
    try {
      await sendEmailVerification(cred.user);
      verificationSent = true;
    } catch {
      verificationSent = false;
    }
    return {
      ok: true,
      email: cred.user.email || undefined,
      uid: cred.user.uid,
      verificationSent,
    };
  } catch (error) {
    return {
      ok: false,
      error: formatReadableFirestoreError(error),
    };
  }
}

export async function resendCloudEmailVerification(): Promise<{ ok: boolean; error?: string }> {
  try {
    if (!auth.currentUser) {
      return { ok: false, error: 'Sign in first.' };
    }
    await sendEmailVerification(auth.currentUser);
    return { ok: true };
  } catch (error) {
    return { ok: false, error: formatReadableFirestoreError(error) };
  }
}

export async function signOutCloudAccount(): Promise<void> {
  await signOut(auth);
}

export async function resolveCloudAdminRole(uid: string, email?: string | null, emailVerified?: boolean): Promise<AdminRole> {
  if (emailVerified && email && email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()) {
    return 'superadmin';
  }
  try {
    const snap = await getDoc(doc(db, 'admins', uid));
    if (!snap.exists()) return 'none';
    const data = snap.data();
    if (data.active !== true) return 'disabled';
    if (data.role === 'superadmin') return 'superadmin';
    if (data.role === 'admin') return 'admin';
    return 'none';
  } catch {
    return 'none';
  }
}

export async function listCloudAdmins(): Promise<CloudAdminRecord[]> {
  try {
    const snap = await getDocs(query(collection(db, 'admins'), limit(STORAGE_LIMITS.QUERY_LIMIT)));
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        uid: d.id,
        email: String(data.email || ''),
        role: data.role === 'superadmin' ? 'superadmin' : 'admin',
        active: Boolean(data.active),
        invitedBy: data.invitedBy ? String(data.invitedBy) : undefined,
        createdAt: (data.createdAt as Timestamp | null) || null,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'admins');
  }
}

export async function authorizeCloudAdmin(targetUid: string, targetEmail: string): Promise<void> {
  const actor = auth.currentUser;
  if (!actor) throw new Error('Sign in as Super Admin first.');
  const uid = targetUid.trim();
  const email = targetEmail.trim().toLowerCase();
  if (!STORAGE_LIMITS.ID_PATTERN.test(uid) || uid.length > 128) {
    throw new Error('Invalid Firebase UID format.');
  }
  if (!email.includes('@') || email.length < 5 || email.length > 200) {
    throw new Error('Enter a valid email address.');
  }
  try {
    await setDoc(doc(db, 'admins', uid), {
      email,
      role: 'admin',
      active: true,
      invitedBy: actor.uid,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `admins/${uid}`);
  }
}

export async function setCloudAdminActive(targetUid: string, active: boolean): Promise<void> {
  const uid = targetUid.trim();
  try {
    await updateDoc(doc(db, 'admins', uid), {
      active,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `admins/${uid}`);
  }
}

export async function saveStudentToCloud(student: Student): Promise<boolean> {
  await mirrorStudentLocally(student);
  const uid = auth.currentUser?.uid;
  if (!uid || !auth.currentUser?.emailVerified) {
    return false;
  }

  const docId = safeFirestoreStudentId(student.id || student.studentCode);
  const path = `${STUDENTS_COLLECTION}/${docId}`;
  const validStatus = (
    ['Active', 'Probation', 'Graduated', 'Suspended', 'Archived'].includes(student.status)
      ? student.status
      : 'Active'
  ) as Student['status'];

  try {
    await setDoc(doc(db, STUDENTS_COLLECTION, docId), {
      ownerUid: uid,
      studentCode: (student.studentCode || docId).slice(0, 64),
      fullName: (student.fullName || 'Unnamed Student').slice(0, 160),
      gradeLevel: (student.gradeLevel || 'Grade 1').slice(0, 40),
      section: (student.section || 'A').slice(0, 24),
      status: validStatus,
      schoolId: (student.schoolId || 'sch-001').slice(0, 64),
      payloadJson: serializeStudentForCloud(student),
      updatedBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadStudentsFromCloud(): Promise<Student[]> {
  const uid = auth.currentUser?.uid;
  if (!uid || !auth.currentUser?.emailVerified) {
    return [];
  }

  try {
    const q = query(collection(db, STUDENTS_COLLECTION), limit(STORAGE_LIMITS.QUERY_LIMIT));
    const snap = await getDocs(q);
    const out: Student[] = [];
    snap.forEach((docSnap) => {
      const data = docSnap.data() as { payloadJson?: string };
      if (typeof data.payloadJson === 'string') {
        try {
          const parsed = JSON.parse(data.payloadJson) as Student;
          if (parsed && parsed.id && parsed.fullName) {
            out.push(parsed);
          }
        } catch {
          // Skip malformed record
        }
      }
    });
    if (out.length > 0) {
      await mirrorStudentsBatchLocally(out);
    }
    return out;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, STUDENTS_COLLECTION);
  }
}

export async function syncAllStudentsToCloud(students: Student[]): Promise<{
  syncedCount: number;
  cloudConnected: boolean;
}> {
  await mirrorStudentsBatchLocally(students);
  const uid = auth.currentUser?.uid;
  if (!uid || !auth.currentUser?.emailVerified) {
    return { syncedCount: 0, cloudConnected: false };
  }
  let syncedCount = 0;
  for (const stu of students) {
    try {
      await saveStudentToCloud(stu);
      syncedCount += 1;
    } catch {
      // Keep syncing remaining records
    }
  }
  return { syncedCount, cloudConnected: true };
}

export async function deleteStudentFromCloud(studentId: string): Promise<void> {
  await removeMirroredStudentLocally(studentId);
  const uid = auth.currentUser?.uid;
  if (!uid || !auth.currentUser?.emailVerified) return;
  const docId = safeFirestoreStudentId(studentId);
  try {
    await deleteDoc(doc(db, STUDENTS_COLLECTION, docId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${STUDENTS_COLLECTION}/${docId}`);
  }
}

export function mergeStudentLists(serverStudents: Student[], extraStudents: Student[]): Student[] {
  const map = new Map<string, Student>();
  for (const s of serverStudents) {
    if (s && s.id) {
      map.set(s.id, s);
    }
  }
  for (const s of extraStudents) {
    if (!s || !s.id) continue;
    if (!map.has(s.id)) {
      const codeDup = Array.from(map.values()).some(
        (existing) =>
          existing.studentCode &&
          s.studentCode &&
          existing.studentCode.toLowerCase() === s.studentCode.toLowerCase(),
      );
      if (!codeDup) {
        map.set(s.id, s);
      }
    }
  }
  return Array.from(map.values());
}
