import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Timestamp,
} from 'firebase/firestore';
import {
  ArchiveRestore,
  Ban,
  CheckCircle2,
  ClipboardList,
  Cloud,
  Copy,
  Database,
  Download,
  KeyRound,
  Lock,
  LogOut,
  Plus,
  RefreshCw,
  Save,
  Search,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  XCircle,
} from 'lucide-react';
import {
  auth,
  BOOTSTRAPPED_ADMIN_EMAIL,
  db,
  formatReadableFirestoreError,
  generateInvitationCodeHex,
  googleProvider,
  handleFirestoreError,
  hashInvitationCode,
  OperationType,
  STORAGE_LIMITS,
  testConnection,
  type AdminRole,
} from '../../lib/firebase.ts';

interface StoredRecord {
  id: string;
  ownerUid: string;
  title: string;
  content: string;
  sharedWith: string[];
  updatedBy: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

interface AdminAccount {
  id: string;
  email: string;
  role: 'superadmin' | 'admin';
  active: boolean;
  invitedBy?: string;
  createdAt?: Timestamp | null;
}

interface BackupRecord {
  id: string;
  originalId: string;
  record: {
    ownerUid?: string;
    title?: string;
    content?: string;
    sharedWith?: string[];
    updatedBy?: string;
    createdAt?: Timestamp | null;
    updatedAt?: Timestamp | null;
  };
  deletedBy: string;
  deletedAt?: Timestamp | null;
}

interface AuditLogRecord {
  id: string;
  action: string;
  recordId?: string;
  backupId?: string;
  targetUid?: string;
  targetEmail?: string;
  performedBy: string;
  createdAt?: Timestamp | null;
}

interface InvitationRecord {
  id: string;
  email: string;
  role: 'admin';
  active: boolean;
  invitedBy: string;
  expiresAt: number;
  createdAt?: Timestamp | null;
}

type SuperTab = 'admins' | 'invitations' | 'backups' | 'audit';

export const OnlineDataStorageView: React.FC = () => {
  const [authReady, setAuthReady] = useState(false);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [adminRole, setAdminRole] = useState<AdminRole>('none');
  const [onlineReachable, setOnlineReachable] = useState<boolean | null>(null);

  // Auth form state
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authBusy, setAuthBusy] = useState(false);

  // Editor state
  const [activeId, setActiveId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [sharedWithInput, setSharedWithInput] = useState('');
  const [saveStatus, setSaveStatus] = useState('Waiting for information...');
  const [saving, setSaving] = useState(false);
  const saveTimerRef = useRef<number | null>(null);
  const lastSavedSnapshotRef = useRef<string>('');
  const activeIdRef = useRef<string | null>(null);

  // Records & Super Admin collections
  const [records, setRecords] = useState<StoredRecord[]>([]);
  const [adminsList, setAdminsList] = useState<AdminAccount[]>([]);
  const [invitations, setInvitations] = useState<InvitationRecord[]>([]);
  const [backups, setBackups] = useState<BackupRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);
  const [superTab, setSuperTab] = useState<SuperTab>('admins');

  // Forms inside Super Admin panel
  const [newAdminUid, setNewAdminUid] = useState('');
  const [newAdminEmail, setNewAdminEmail] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [latestInviteCode, setLatestInviteCode] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [message, setMessage] = useState<{ type: 'ok' | 'err' | 'info'; text: string } | null>(null);
  const [loadingRecords, setLoadingRecords] = useState(false);
  const [loadingAdminData, setLoadingAdminData] = useState(false);

  const isSuperAdmin = adminRole === 'superadmin';
  const isActiveAdmin = adminRole === 'superadmin' || adminRole === 'admin';

  useEffect(() => {
    activeIdRef.current = activeId;
  }, [activeId]);

  useEffect(() => {
    void testConnection().then((ok) => setOnlineReachable(ok));
  }, []);

  const parseSharedWith = (raw: string): string[] =>
    Array.from(
      new Set(
        raw
          .split(',')
          .map((s) => s.trim())
          .filter((s) => s.length > 0 && s.length <= 128 && STORAGE_LIMITS.ID_PATTERN.test(s)),
      ),
    ).slice(0, STORAGE_LIMITS.SHARED_WITH_MAX);

  const writeAuditLog = useCallback(
    async (
      user: User,
      payload: {
        action: string;
        recordId?: string;
        backupId?: string;
        targetUid?: string;
        targetEmail?: string;
      },
    ) => {
      try {
        await addDoc(collection(db, 'auditLogs'), {
          ...payload,
          performedBy: user.uid,
          createdAt: serverTimestamp(),
        });
      } catch {
        // Non-blocking secondary log if audit write fails
      }
    },
    [],
  );

  const mapRecord = (id: string, data: Record<string, unknown>): StoredRecord => ({
    id,
    ownerUid: String(data.ownerUid || ''),
    title: String(data.title || ''),
    content: String(data.content || ''),
    sharedWith: Array.isArray(data.sharedWith) ? data.sharedWith.map(String) : [],
    updatedBy: String(data.updatedBy || data.ownerUid || ''),
    createdAt: (data.createdAt as Timestamp | null) || null,
    updatedAt: (data.updatedAt as Timestamp | null) || null,
  });

  const loadRecords = useCallback(
    async (userArg?: User | null, roleArg?: AdminRole) => {
      const user = userArg ?? currentUser;
      const role = roleArg ?? adminRole;
      if (!user || (role !== 'superadmin' && role !== 'admin')) {
        setRecords([]);
        return;
      }
      setLoadingRecords(true);
      const path = 'records';
      try {
        const colRef = collection(db, path);
        const merged = new Map<string, StoredRecord>();
        if (role === 'superadmin') {
          const snap = await getDocs(query(colRef, limit(STORAGE_LIMITS.QUERY_LIMIT)));
          snap.docs.forEach((d) => merged.set(d.id, mapRecord(d.id, d.data())));
        } else {
          // Two scoped queries matching Firestore allow list rule for Authorized Admins
          const [ownedSnap, sharedSnap] = await Promise.all([
            getDocs(query(colRef, where('ownerUid', '==', user.uid), limit(STORAGE_LIMITS.QUERY_LIMIT))),
            getDocs(query(colRef, where('sharedWith', 'array-contains', user.uid), limit(STORAGE_LIMITS.QUERY_LIMIT))),
          ]);
          ownedSnap.docs.forEach((d) => merged.set(d.id, mapRecord(d.id, d.data())));
          sharedSnap.docs.forEach((d) => merged.set(d.id, mapRecord(d.id, d.data())));
        }
        const items = Array.from(merged.values());
        items.sort((a, b) => (b.updatedAt?.seconds || 0) - (a.updatedAt?.seconds || 0));
        setRecords(items);
      } catch (error) {
        try {
          handleFirestoreError(error, OperationType.LIST, path);
        } catch (wrapped) {
          setMessage({ type: 'err', text: formatReadableFirestoreError(wrapped) });
        }
      } finally {
        setLoadingRecords(false);
      }
    },
    [adminRole, currentUser],
  );

  const loadSuperAdminTabData = useCallback(
    async (targetTab: SuperTab, userArg?: User | null, roleArg?: AdminRole) => {
      const user = userArg ?? currentUser;
      const role = roleArg ?? adminRole;
      if (!user || role !== 'superadmin') return;
      setLoadingAdminData(true);
      try {
        if (targetTab === 'admins') {
          const snap = await getDocs(query(collection(db, 'admins'), limit(STORAGE_LIMITS.QUERY_LIMIT)));
          const items: AdminAccount[] = snap.docs.map((d) => {
            const data = d.data();
            return {
              id: d.id,
              email: String(data.email || ''),
              role: data.role === 'superadmin' ? 'superadmin' : 'admin',
              active: Boolean(data.active),
              invitedBy: data.invitedBy ? String(data.invitedBy) : undefined,
              createdAt: (data.createdAt as Timestamp | null) || null,
            };
          });
          setAdminsList(items);
        } else if (targetTab === 'invitations') {
          const snap = await getDocs(query(collection(db, 'invitations'), limit(STORAGE_LIMITS.QUERY_LIMIT)));
          const items: InvitationRecord[] = snap.docs.map((d) => {
            const data = d.data();
            return {
              id: d.id,
              email: String(data.email || ''),
              role: 'admin',
              active: Boolean(data.active),
              invitedBy: String(data.invitedBy || ''),
              expiresAt: Number(data.expiresAt || 0),
              createdAt: (data.createdAt as Timestamp | null) || null,
            };
          });
          items.sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
          setInvitations(items);
        } else if (targetTab === 'backups') {
          const snap = await getDocs(query(collection(db, 'backups'), limit(STORAGE_LIMITS.QUERY_LIMIT)));
          const items: BackupRecord[] = snap.docs.map((d) => {
            const data = d.data();
            return {
              id: d.id,
              originalId: String(data.originalId || ''),
              record: (data.record || {}) as BackupRecord['record'],
              deletedBy: String(data.deletedBy || ''),
              deletedAt: (data.deletedAt as Timestamp | null) || null,
            };
          });
          items.sort((a, b) => (b.deletedAt?.seconds || 0) - (a.deletedAt?.seconds || 0));
          setBackups(items);
        } else if (targetTab === 'audit') {
          const snap = await getDocs(query(collection(db, 'auditLogs'), limit(STORAGE_LIMITS.QUERY_LIMIT)));
          const items: AuditLogRecord[] = snap.docs.map((d) => {
            const data = d.data();
            return {
              id: d.id,
              action: String(data.action || ''),
              recordId: data.recordId ? String(data.recordId) : undefined,
              backupId: data.backupId ? String(data.backupId) : undefined,
              targetUid: data.targetUid ? String(data.targetUid) : undefined,
              targetEmail: data.targetEmail ? String(data.targetEmail) : undefined,
              performedBy: String(data.performedBy || ''),
              createdAt: (data.createdAt as Timestamp | null) || null,
            };
          });
          items.sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
          setAuditLogs(items);
        }
      } catch (error) {
        try {
          handleFirestoreError(error, OperationType.LIST, targetTab === 'audit' ? 'auditLogs' : targetTab);
        } catch (wrapped) {
          setMessage({ type: 'err', text: formatReadableFirestoreError(wrapped) });
        }
      } finally {
        setLoadingAdminData(false);
      }
    },
    [adminRole, currentUser],
  );

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setCurrentUser(user);
      setConfirmDeleteId(null);
      setLatestInviteCode(null);

      if (user) {
        let resolvedRole: AdminRole = 'none';
        if (
          user.emailVerified &&
          user.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()
        ) {
          resolvedRole = 'superadmin';
        } else {
          try {
            const adminSnap = await getDoc(doc(db, 'admins', user.uid));
            if (adminSnap.exists()) {
              const data = adminSnap.data();
              if (data.active !== true) resolvedRole = 'disabled';
              else if (data.role === 'superadmin') resolvedRole = 'superadmin';
              else if (data.role === 'admin') resolvedRole = 'admin';
            }
          } catch (error) {
            try {
              handleFirestoreError(error, OperationType.GET, `admins/${user.uid}`);
            } catch {
              resolvedRole = 'none';
            }
          }
        }
        setAdminRole(resolvedRole);
        if (resolvedRole === 'superadmin' || resolvedRole === 'admin') {
          await loadRecords(user, resolvedRole);
        }
        if (resolvedRole === 'superadmin') {
          await loadSuperAdminTabData('admins', user, resolvedRole);
        }
      } else {
        setAdminRole('none');
        setRecords([]);
        setAdminsList([]);
        setInvitations([]);
        setBackups([]);
        setAuditLogs([]);
        setActiveId(null);
        setTitle('');
        setContent('');
        setSharedWithInput('');
        lastSavedSnapshotRef.current = '';
      }
      setAuthReady(true);
    });
    return () => {
      unsubscribe();
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const clearPendingSave = () => {
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
  };

  const handleGoogleSignIn = async () => {
    setAuthBusy(true);
    setMessage(null);
    try {
      await signInWithPopup(auth, googleProvider);
      setMessage({ type: 'ok', text: 'Signed in successfully with Google.' });
    } catch (error) {
      setMessage({ type: 'err', text: formatReadableFirestoreError(error) });
    } finally {
      setAuthBusy(false);
    }
  };

  const handleEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) {
      setMessage({ type: 'err', text: 'Enter both email address and password.' });
      return;
    }
    setAuthBusy(true);
    setMessage(null);
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
      setMessage({ type: 'ok', text: 'Login successful.' });
    } catch (error) {
      setMessage({ type: 'err', text: formatReadableFirestoreError(error) });
    } finally {
      setAuthBusy(false);
    }
  };

  const handleEmailRegister = async () => {
    if (!email.trim() || password.length < 6) {
      setMessage({ type: 'err', text: 'Enter a valid email and password (min 6 characters).' });
      return;
    }
    setAuthBusy(true);
    setMessage(null);
    try {
      const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
      try {
        await sendEmailVerification(cred.user);
        setMessage({
          type: 'ok',
          text: 'Account created! Verify your email, then ask Super Admin to activate your UID.',
        });
      } catch {
        setMessage({ type: 'ok', text: 'Account created. Share your UID with Super Admin for access.' });
      }
    } catch (error) {
      setMessage({ type: 'err', text: formatReadableFirestoreError(error) });
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLogout = async () => {
    clearPendingSave();
    await signOut(auth);
    setMessage({ type: 'info', text: 'Signed out cleanly.' });
  };

  const handleNewRecord = () => {
    clearPendingSave();
    setActiveId(null);
    activeIdRef.current = null;
    setTitle('');
    setContent('');
    setSharedWithInput('');
    lastSavedSnapshotRef.current = '';
    setSaveStatus('New record — start writing.');
  };

  const saveNow = useCallback(
    async (titleOverride?: string, contentOverride?: string, sharedOverride?: string) => {
      if (!currentUser || !isActiveAdmin) {
        setMessage({ type: 'err', text: 'Access denied. Active administrator role required.' });
        return;
      }
      if (!currentUser.emailVerified) {
        setSaveStatus('Email verification required before saving.');
        return;
      }
      const nextTitle = (titleOverride ?? title).trim().slice(0, STORAGE_LIMITS.TITLE_MAX_LENGTH);
      const nextContent = (contentOverride ?? content).slice(0, STORAGE_LIMITS.CONTENT_MAX_LENGTH);
      const nextShared = parseSharedWith(sharedOverride ?? sharedWithInput);

      if (!nextTitle && !nextContent) {
        setSaveStatus('Write something first.');
        return;
      }
      const snapshot = `${activeIdRef.current || 'new'}::${nextTitle}::${nextContent}::${nextShared.join(',')}`;
      if (snapshot === lastSavedSnapshotRef.current) {
        setSaveStatus('✓ Already saved securely online.');
        return;
      }

      setSaving(true);
      const targetId = activeIdRef.current;
      const path = targetId ? `records/${targetId}` : 'records';
      try {
        if (targetId) {
          const updatePayload: Record<string, unknown> = {
            title: nextTitle,
            content: nextContent,
            updatedBy: currentUser.uid,
            updatedAt: serverTimestamp(),
          };
          if (isSuperAdmin) {
            updatePayload.sharedWith = nextShared;
          }
          await updateDoc(doc(db, 'records', targetId), updatePayload);
          lastSavedSnapshotRef.current = `${targetId}::${nextTitle}::${nextContent}::${nextShared.join(',')}`;
          await writeAuditLog(currentUser, { action: 'RECORD_UPDATED', recordId: targetId });
        } else {
          const docRef = await addDoc(collection(db, 'records'), {
            ownerUid: currentUser.uid,
            title: nextTitle,
            content: nextContent,
            sharedWith: nextShared,
            updatedBy: currentUser.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          setActiveId(docRef.id);
          activeIdRef.current = docRef.id;
          lastSavedSnapshotRef.current = `${docRef.id}::${nextTitle}::${nextContent}::${nextShared.join(',')}`;
          await writeAuditLog(currentUser, { action: 'RECORD_CREATED', recordId: docRef.id });
        }
        setSaveStatus('✓ Saved securely to online database.');
        await loadRecords(currentUser, adminRole);
        if (isSuperAdmin && superTab === 'audit') {
          await loadSuperAdminTabData('audit');
        }
      } catch (error) {
        try {
          handleFirestoreError(
            error,
            targetId ? OperationType.UPDATE : OperationType.CREATE,
            path,
          );
        } catch (wrapped) {
          const text = formatReadableFirestoreError(wrapped);
          setSaveStatus(`Save failed: ${text}`);
          setMessage({ type: 'err', text });
        }
      } finally {
        setSaving(false);
      }
    },
    [
      adminRole,
      content,
      currentUser,
      isActiveAdmin,
      isSuperAdmin,
      loadRecords,
      loadSuperAdminTabData,
      sharedWithInput,
      superTab,
      title,
      writeAuditLog,
    ],
  );

  const scheduleAutoSave = (nextTitle: string, nextContent: string, nextShared: string) => {
    clearPendingSave();
    if (!currentUser || !isActiveAdmin || !currentUser.emailVerified) return;
    setSaveStatus('Saving shortly...');
    saveTimerRef.current = window.setTimeout(() => {
      void saveNow(nextTitle, nextContent, nextShared);
    }, 1200);
  };

  const handleOpenRecord = (rec: StoredRecord) => {
    clearPendingSave();
    setActiveId(rec.id);
    activeIdRef.current = rec.id;
    setTitle(rec.title);
    setContent(rec.content);
    const sharedStr = rec.sharedWith.join(', ');
    setSharedWithInput(sharedStr);
    lastSavedSnapshotRef.current = `${rec.id}::${rec.title}::${rec.content}::${rec.sharedWith.join(',')}`;
    setSaveStatus('Record opened.');
  };

  const handleSuperAdminDelete = async (id: string) => {
    if (!currentUser || !isSuperAdmin) {
      setMessage({ type: 'err', text: 'Only Super Admin can delete records.' });
      return;
    }
    const path = `records/${id}`;
    try {
      await runTransaction(db, async (tx) => {
        const recordRef = doc(db, 'records', id);
        const snap = await tx.get(recordRef);
        if (!snap.exists()) throw new Error('Record does not exist.');
        const data = snap.data();
        const backupRef = doc(collection(db, 'backups'));
        const logRef = doc(collection(db, 'auditLogs'));

        tx.set(backupRef, {
          originalId: id,
          record: {
            ownerUid: String(data.ownerUid || currentUser.uid),
            title: String(data.title || '').slice(0, STORAGE_LIMITS.TITLE_MAX_LENGTH),
            content: String(data.content || '').slice(0, STORAGE_LIMITS.CONTENT_MAX_LENGTH),
            sharedWith: Array.isArray(data.sharedWith) ? data.sharedWith.map(String).slice(0, STORAGE_LIMITS.SHARED_WITH_MAX) : [],
            updatedBy: String(data.updatedBy || data.ownerUid || currentUser.uid),
            ...(data.createdAt ? { createdAt: data.createdAt } : {}),
            ...(data.updatedAt ? { updatedAt: data.updatedAt } : {}),
          },
          deletedBy: currentUser.uid,
          deletedAt: serverTimestamp(),
        });
        tx.set(logRef, {
          action: 'RECORD_DELETED',
          recordId: id,
          backupId: backupRef.id,
          performedBy: currentUser.uid,
          createdAt: serverTimestamp(),
        });
        tx.delete(recordRef);
      });
      if (activeIdRef.current === id) handleNewRecord();
      setConfirmDeleteId(null);
      setMessage({ type: 'ok', text: 'Record backed up atomically, logged, and deleted.' });
      await loadRecords(currentUser, adminRole);
      if (superTab === 'backups' || superTab === 'audit') {
        await loadSuperAdminTabData(superTab);
      }
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.DELETE, path);
      } catch (wrapped) {
        setMessage({ type: 'err', text: formatReadableFirestoreError(wrapped) });
      }
    }
  };

  const handleRestoreBackup = async (backup: BackupRecord) => {
    if (!currentUser || !isSuperAdmin) return;
    const originalId = backup.originalId;
    if (!originalId || !STORAGE_LIMITS.ID_PATTERN.test(originalId)) {
      setMessage({ type: 'err', text: 'Invalid backup record ID.' });
      return;
    }
    try {
      await runTransaction(db, async (tx) => {
        const recordRef = doc(db, 'records', originalId);
        const existing = await tx.get(recordRef);
        if (existing.exists()) {
          throw new Error('A record with the original ID already exists.');
        }
        const restoredOwner =
          backup.record.ownerUid && STORAGE_LIMITS.ID_PATTERN.test(backup.record.ownerUid)
            ? backup.record.ownerUid
            : currentUser.uid;
        tx.set(recordRef, {
          ownerUid: restoredOwner,
          title: String(backup.record.title || 'Restored Record').slice(0, STORAGE_LIMITS.TITLE_MAX_LENGTH),
          content: String(backup.record.content || 'Restored from backup.').slice(0, STORAGE_LIMITS.CONTENT_MAX_LENGTH),
          sharedWith: Array.isArray(backup.record.sharedWith)
            ? backup.record.sharedWith.map(String).slice(0, STORAGE_LIMITS.SHARED_WITH_MAX)
            : [],
          updatedBy: currentUser.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        tx.set(doc(collection(db, 'auditLogs')), {
          action: 'RECORD_RESTORED',
          recordId: originalId,
          backupId: backup.id,
          performedBy: currentUser.uid,
          createdAt: serverTimestamp(),
        });
      });
      setMessage({ type: 'ok', text: `Backup restored to original record ID (${originalId}).` });
      await loadRecords(currentUser, adminRole);
    } catch (error) {
      setMessage({ type: 'err', text: formatReadableFirestoreError(error) });
    }
  };

  const handleAddAuthorizedAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !isSuperAdmin) return;
    const uid = newAdminUid.trim();
    const mail = newAdminEmail.trim().toLowerCase();
    if (!STORAGE_LIMITS.ID_PATTERN.test(uid) || uid.length < 6) {
      setMessage({ type: 'err', text: 'Enter a valid Firebase Auth UID.' });
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) {
      setMessage({ type: 'err', text: 'Enter a valid email address.' });
      return;
    }
    try {
      await setDoc(doc(db, 'admins', uid), {
        email: mail,
        role: 'admin',
        active: true,
        invitedBy: currentUser.uid,
        createdAt: serverTimestamp(),
      });
      await writeAuditLog(currentUser, {
        action: 'ADMIN_ADDED',
        targetUid: uid,
        targetEmail: mail,
      });
      setNewAdminUid('');
      setNewAdminEmail('');
      setMessage({ type: 'ok', text: `Authorized admin activated for ${mail}.` });
      await loadSuperAdminTabData('admins');
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.CREATE, `admins/${uid}`);
      } catch (wrapped) {
        setMessage({ type: 'err', text: formatReadableFirestoreError(wrapped) });
      }
    }
  };

  const handleToggleAdminActive = async (target: AdminAccount) => {
    if (!currentUser || !isSuperAdmin || target.role !== 'admin' || target.id === currentUser.uid) return;
    const nextActive = !target.active;
    try {
      await updateDoc(doc(db, 'admins', target.id), {
        active: nextActive,
        updatedAt: serverTimestamp(),
      });
      await writeAuditLog(currentUser, {
        action: nextActive ? 'ADMIN_REACTIVATED' : 'ADMIN_DISABLED',
        targetUid: target.id,
        targetEmail: target.email,
      });
      setMessage({
        type: 'ok',
        text: `${target.email} is now ${nextActive ? 'ACTIVE' : 'DISABLED'}.`,
      });
      await loadSuperAdminTabData('admins');
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.UPDATE, `admins/${target.id}`);
      } catch (wrapped) {
        setMessage({ type: 'err', text: formatReadableFirestoreError(wrapped) });
      }
    }
  };

  const handleCreateInvitation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !isSuperAdmin) return;
    const mail = inviteEmail.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) {
      setMessage({ type: 'err', text: 'Enter a valid email address.' });
      return;
    }
    try {
      const code = generateInvitationCodeHex();
      const codeHash = await hashInvitationCode(code);
      await addDoc(collection(db, 'invitations'), {
        email: mail,
        role: 'admin',
        codeHash,
        invitedBy: currentUser.uid,
        active: true,
        createdAt: serverTimestamp(),
        expiresAt: Date.now() + 24 * 60 * 60 * 1000,
      });
      await writeAuditLog(currentUser, { action: 'ADMIN_INVITED', targetEmail: mail });
      setLatestInviteCode(code);
      setInviteEmail('');
      setMessage({
        type: 'ok',
        text: 'Hashed 24-hour invitation created. Copy and share the code privately.',
      });
      await loadSuperAdminTabData('invitations');
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.CREATE, 'invitations');
      } catch (wrapped) {
        setMessage({ type: 'err', text: formatReadableFirestoreError(wrapped) });
      }
    }
  };

  const handleRevokeInvitation = async (inviteId: string) => {
    if (!currentUser || !isSuperAdmin) return;
    try {
      await updateDoc(doc(db, 'invitations', inviteId), { active: false });
      await writeAuditLog(currentUser, { action: 'INVITATION_REVOKED', targetUid: inviteId });
      setMessage({ type: 'ok', text: 'Invitation revoked.' });
      await loadSuperAdminTabData('invitations');
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.UPDATE, `invitations/${inviteId}`);
      } catch (wrapped) {
        setMessage({ type: 'err', text: formatReadableFirestoreError(wrapped) });
      }
    }
  };

  const handleExportBackups = async () => {
    if (!currentUser || !isSuperAdmin) return;
    try {
      const snap = await getDocs(query(collection(db, 'backups'), limit(STORAGE_LIMITS.QUERY_LIMIT)));
      const exportData = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'online-system-backup.json';
      a.click();
      URL.revokeObjectURL(url);
      setMessage({ type: 'ok', text: `Exported ${exportData.length} immutable backup(s).` });
    } catch (error) {
      setMessage({ type: 'err', text: formatReadableFirestoreError(error) });
    }
  };

  const copyText = (value: string, label: string) => {
    void navigator.clipboard?.writeText(value);
    setMessage({ type: 'ok', text: `${label} copied to clipboard.` });
  };

  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return records;
    return records.filter(
      (r) => r.title.toLowerCase().includes(q) || r.content.toLowerCase().includes(q),
    );
  }, [records, searchQuery]);

  if (!authReady) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
        Connecting to Online Data Storage...
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <header className="rounded-2xl bg-[#12345a] px-6 py-6 text-center text-white shadow-sm">
        <div className="inline-flex items-center gap-2">
          <Cloud className="h-7 w-7 text-sky-300" />
          <h1 className="text-2xl font-bold tracking-wide uppercase">Online Data Storage</h1>
        </div>
        <p className="mt-1 text-sm text-slate-200">
          Super Admin RBAC • Shared Records • Immutable Backups • Audit Logs
        </p>
      </header>

      {message && (
        <div
          className={`flex items-center gap-2 rounded-xl border px-4 py-3 text-xs font-medium ${
            message.type === 'ok'
              ? 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200'
              : message.type === 'err'
                ? 'border-red-300 bg-red-50 text-red-900 dark:border-red-800 dark:bg-red-950/40 dark:text-red-200'
                : 'border-blue-200 bg-blue-50 text-blue-900 dark:border-blue-800 dark:bg-blue-950/40 dark:text-blue-200'
          }`}
        >
          {message.type === 'ok' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <XCircle className="h-4 w-4 shrink-0" />
          )}
          <span>{message.text}</span>
        </div>
      )}

      {/* LOGIN / CREATE ACCOUNT */}
      {!currentUser ? (
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-lg font-bold text-[#12345a] dark:text-sky-300">
            Administrator Login / Register
          </h2>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
            Sign in with Google (recommended) or Email/Password. Only Super Admin or Authorized Admins can access cloud records.
          </p>
          <div className="mt-4">
            <button
              type="button"
              disabled={authBusy}
              onClick={() => void handleGoogleSignIn()}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#155eaa] px-5 py-3 text-sm font-bold text-white hover:opacity-90 disabled:opacity-60 sm:w-auto"
            >
              <ShieldCheck className="h-4 w-4" />
              <span>Continue with Google</span>
            </button>
          </div>
          <div className="my-4 flex items-center gap-3 text-[11px] text-slate-400">
            <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
            <span>OR EMAIL &amp; PASSWORD</span>
            <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
          </div>
          <form onSubmit={handleEmailLogin} className="space-y-3">
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Email Address"
              autoComplete="email"
              className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Password"
              autoComplete="current-password"
              className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
            <div className="flex flex-wrap gap-2">
              <button
                type="submit"
                disabled={authBusy}
                className="rounded-lg bg-[#155eaa] px-5 py-2.5 text-sm font-bold text-white hover:opacity-90"
              >
                Login
              </button>
              <button
                type="button"
                disabled={authBusy}
                onClick={() => void handleEmailRegister()}
                className="rounded-lg bg-[#16834a] px-5 py-2.5 text-sm font-bold text-white hover:opacity-90"
              >
                Create Account
              </button>
            </div>
          </form>
        </section>
      ) : !isActiveAdmin ? (
        <section className="space-y-4 rounded-2xl border border-amber-300 bg-white p-8 text-center shadow-xs dark:border-amber-800 dark:bg-slate-900">
          <Lock className="mx-auto h-10 w-10 text-amber-600" />
          <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            {adminRole === 'disabled'
              ? 'Administrator Account Disabled'
              : 'Authorization Required'}
          </h2>
          <p className="mx-auto max-w-lg text-sm text-slate-600 dark:text-slate-400">
            {adminRole === 'disabled'
              ? 'Your administrator access has been disabled by the Super Admin.'
              : 'This Online Data Storage database is restricted to Super Admin and active Authorized Admins. Share your UID below with the Super Admin to activate your access.'}
          </p>
          <div className="mx-auto flex max-w-md items-center justify-between gap-2 rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950">
            <span className="truncate">{currentUser.uid}</span>
            <button
              type="button"
              onClick={() => copyText(currentUser.uid, 'User UID')}
              className="inline-flex shrink-0 items-center gap-1 rounded bg-[#155eaa] px-2.5 py-1 font-sans font-bold text-white"
            >
              <Copy className="h-3 w-3" /> Copy UID
            </button>
          </div>
          <p className="text-xs text-slate-500">
            Signed in as: {currentUser.email}
          </p>
          <div className="pt-2">
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#c62828] px-5 py-2 text-xs font-bold text-white"
            >
              <LogOut className="h-3.5 w-3.5" /> Logout
            </button>
          </div>
        </section>
      ) : (
        <div className="space-y-5">
          {/* DASHBOARD */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-bold text-[#12345a] dark:text-sky-300">
                  My Dashboard
                </h2>
                <p className="mt-1 text-sm text-slate-700 dark:text-slate-200">
                  Welcome: <span className="font-semibold">{currentUser.email}</span>
                </p>
                <div className="mt-1 flex flex-wrap items-center gap-3 text-xs">
                  <span
                    className={`rounded border px-2 py-0.5 font-bold ${
                      isSuperAdmin
                        ? 'border-amber-400 bg-amber-50 text-amber-900'
                        : 'border-blue-300 bg-blue-50 text-[#12345a]'
                    }`}
                  >
                    {isSuperAdmin ? 'ROLE: SUPER ADMIN' : 'ROLE: AUTHORIZED ADMIN'}
                  </span>
                  <span className="font-semibold text-[#16834a]">
                    {onlineReachable === false ? 'Offline' : 'Connected'}
                  </span>
                  <span className="text-slate-500">{records.length} accessible record(s)</span>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleNewRecord}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#155eaa] px-4 py-2 text-xs font-bold text-white hover:opacity-90"
                >
                  <Plus className="h-3.5 w-3.5" /> New Record
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void loadRecords();
                    if (isSuperAdmin) void loadSuperAdminTabData(superTab);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#155eaa] px-4 py-2 text-xs font-bold text-white hover:opacity-90"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loadingRecords ? 'animate-spin' : ''}`} /> Refresh
                </button>
                <button
                  type="button"
                  onClick={() => void handleLogout()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#c62828] px-4 py-2 text-xs font-bold text-white hover:opacity-90"
                >
                  <LogOut className="h-3.5 w-3.5" /> Logout
                </button>
              </div>
            </div>
          </section>

          {/* RECORD EDITOR */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg font-bold text-[#12345a] dark:text-sky-300">
                Record Editor
              </h2>
              <span className="font-mono text-[11px] text-slate-500">
                {activeId ? `Editing: ${activeId}` : 'New Record'}
              </span>
            </div>
            <div className="mt-3 space-y-3">
              <div>
                <input
                  type="text"
                  maxLength={STORAGE_LIMITS.TITLE_MAX_LENGTH}
                  value={title}
                  onChange={(e) => {
                    const next = e.target.value;
                    setTitle(next);
                    scheduleAutoSave(next, content, sharedWithInput);
                  }}
                  placeholder="Record Title"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-medium dark:border-slate-700 dark:bg-slate-950"
                />
                <p className="mt-0.5 text-right font-mono text-[10px] text-slate-400">
                  {title.length} / {STORAGE_LIMITS.TITLE_MAX_LENGTH}
                </p>
              </div>
              <div>
                <textarea
                  rows={7}
                  maxLength={STORAGE_LIMITS.CONTENT_MAX_LENGTH}
                  value={content}
                  onChange={(e) => {
                    const next = e.target.value;
                    setContent(next);
                    scheduleAutoSave(title, next, sharedWithInput);
                  }}
                  placeholder="Write your information here..."
                  className="w-full resize-y rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
                <p className="mt-0.5 text-right font-mono text-[10px] text-slate-400">
                  {content.length} / {STORAGE_LIMITS.CONTENT_MAX_LENGTH}
                </p>
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Shared With Admin UIDs (comma-separated, max {STORAGE_LIMITS.SHARED_WITH_MAX})
                  {!isSuperAdmin && activeId ? ' — Super Admin only on existing records' : ''}
                </label>
                <input
                  type="text"
                  disabled={!isSuperAdmin && Boolean(activeId)}
                  value={sharedWithInput}
                  onChange={(e) => {
                    const next = e.target.value;
                    setSharedWithInput(next);
                    scheduleAutoSave(title, content, next);
                  }}
                  placeholder="uid_1, uid_2"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 font-mono text-xs disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-slate-500">{saveStatus}</p>
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  clearPendingSave();
                  void saveNow();
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#16834a] px-5 py-2.5 text-xs font-bold text-white hover:opacity-90 disabled:opacity-60"
              >
                <Save className="h-3.5 w-3.5" /> Save Now
              </button>
            </div>
          </section>

          {/* SAVED RECORDS */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-lg font-bold text-[#12345a] dark:text-sky-300">
                Main Database Records
              </h2>
              <div className="relative min-w-[220px]">
                <Search className="pointer-events-none absolute top-2.5 left-3 h-3.5 w-3.5 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search records..."
                  className="w-full rounded-lg border border-slate-300 bg-white py-1.5 pr-3 pl-8 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
            </div>
            <div className="mt-4 space-y-2.5">
              {filteredRecords.length === 0 ? (
                <p className="py-6 text-center text-sm text-slate-500">No accessible records found.</p>
              ) : (
                filteredRecords.map((rec) => (
                  <div
                    key={rec.id}
                    className={`rounded-xl border p-3.5 transition-colors ${
                      activeId === rec.id
                        ? 'border-[#155eaa] bg-blue-50/50 dark:border-sky-700 dark:bg-sky-950/30'
                        : 'border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-950/60'
                    }`}
                  >
                    <button type="button" onClick={() => handleOpenRecord(rec)} className="w-full text-left">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <strong className="text-sm text-slate-900 dark:text-slate-100">
                          {rec.title || 'Untitled'}
                        </strong>
                        <span className="font-mono text-[10px] text-slate-500">
                          Updated by: {rec.updatedBy.slice(0, 10)}… · Shared: {rec.sharedWith.length}
                        </span>
                      </div>
                      <p className="mt-1 line-clamp-2 text-xs text-slate-600 dark:text-slate-400">
                        {rec.content || '(Empty)'}
                      </p>
                    </button>
                    {isSuperAdmin && (
                      <div className="mt-2.5 flex flex-wrap items-center gap-2 border-t border-slate-200/80 pt-2 dark:border-slate-800">
                        {confirmDeleteId === rec.id ? (
                          <>
                            <span className="text-[11px] font-medium text-red-800 dark:text-red-300">
                              Snapshot backup &amp; audit log will be saved atomically. Confirm?
                            </span>
                            <button
                              type="button"
                              onClick={() => void handleSuperAdminDelete(rec.id)}
                              className="rounded bg-[#c62828] px-3 py-1 text-[11px] font-bold text-white"
                            >
                              Confirm Backup &amp; Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700"
                            >
                              Cancel
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(rec.id)}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#c62828] px-3 py-1 text-[11px] font-bold text-white hover:opacity-90"
                          >
                            <Trash2 className="h-3 w-3" /> Delete (Super Admin Only)
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </section>

          {/* SUPER ADMIN CONTROL PANEL */}
          {isSuperAdmin && (
            <section className="rounded-2xl border-2 border-[#12345a]/25 bg-white p-5 shadow-xs dark:border-sky-900 dark:bg-slate-900">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="flex items-center gap-2 text-lg font-bold text-[#12345a] dark:text-sky-300">
                    <Database className="h-5 w-5" />
                    <span>SUPER ADMIN CONTROL PANEL</span>
                  </h2>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    Manage Authorized Admins, SHA-256 invitations, immutable backups, and activity audit logs.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleExportBackups()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#155eaa] px-4 py-2 text-xs font-bold text-white hover:opacity-90"
                >
                  <Download className="h-3.5 w-3.5" /> Download Backups JSON
                </button>
              </div>

              <div className="mt-4 flex flex-wrap gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
                {[
                  { key: 'admins', label: 'Admins', icon: Users },
                  { key: 'invitations', label: 'Invitations', icon: KeyRound },
                  { key: 'backups', label: 'Backups & Restore', icon: ArchiveRestore },
                  { key: 'audit', label: 'Audit Logs', icon: ClipboardList },
                ].map(({ key, label, icon: Icon }) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => {
                      const next = key as SuperTab;
                      setSuperTab(next);
                      void loadSuperAdminTabData(next);
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-bold ${
                      superTab === key
                        ? 'bg-[#12345a] text-white'
                        : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{label}</span>
                  </button>
                ))}
              </div>

              {loadingAdminData && (
                <p className="py-4 text-center text-xs text-slate-500">Loading...</p>
              )}

              {/* ADMINS TAB */}
              {!loadingAdminData && superTab === 'admins' && (
                <div className="mt-4 space-y-4">
                  <form
                    onSubmit={handleAddAuthorizedAdmin}
                    className="grid grid-cols-1 gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:grid-cols-3 dark:border-slate-800 dark:bg-slate-950"
                  >
                    <input
                      type="text"
                      value={newAdminUid}
                      onChange={(e) => setNewAdminUid(e.target.value)}
                      placeholder="User Firebase UID"
                      className="rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
                    />
                    <input
                      type="email"
                      value={newAdminEmail}
                      onChange={(e) => setNewAdminEmail(e.target.value)}
                      placeholder="admin@example.com"
                      className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                    />
                    <button
                      type="submit"
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#16834a] px-4 py-2 text-xs font-bold text-white"
                    >
                      <UserPlus className="h-3.5 w-3.5" /> Activate Authorized Admin
                    </button>
                  </form>

                  <div className="space-y-2">
                    {adminsList.length === 0 ? (
                      <p className="py-4 text-center text-xs text-slate-500">
                        No extra admin records yet. Add a UID above to authorize an admin.
                      </p>
                    ) : (
                      adminsList.map((a) => (
                        <div
                          key={a.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-3 text-xs dark:border-slate-800 dark:bg-slate-950"
                        >
                          <div>
                            <p className="font-bold text-slate-900 dark:text-slate-100">
                              {a.email}{' '}
                              <span className="font-mono text-[10px] font-normal text-slate-500">
                                ({a.id})
                              </span>
                            </p>
                            <p className="mt-0.5 text-[11px] text-slate-500">
                              Role: {a.role.toUpperCase()} · Status:{' '}
                              <span className={a.active ? 'font-bold text-emerald-700' : 'font-bold text-red-700'}>
                                {a.active ? 'ACTIVE' : 'DISABLED'}
                              </span>
                            </p>
                          </div>
                          {a.role === 'admin' && a.id !== currentUser.uid && (
                            <button
                              type="button"
                              onClick={() => void handleToggleAdminActive(a)}
                              className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-[11px] font-bold text-white ${
                                a.active ? 'bg-[#c62828]' : 'bg-[#16834a]'
                              }`}
                            >
                              {a.active ? <Ban className="h-3 w-3" /> : <UserCheck className="h-3 w-3" />}
                              <span>{a.active ? 'Disable' : 'Re-enable'}</span>
                            </button>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}

              {/* INVITATIONS TAB */}
              {!loadingAdminData && superTab === 'invitations' && (
                <div className="mt-4 space-y-4">
                  <form
                    onSubmit={handleCreateInvitation}
                    className="flex flex-wrap gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950"
                  >
                    <input
                      type="email"
                      value={inviteEmail}
                      onChange={(e) => setInviteEmail(e.target.value)}
                      placeholder="Invitee email address"
                      className="min-w-[220px] flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                    />
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#155eaa] px-4 py-2 text-xs font-bold text-white"
                    >
                      <KeyRound className="h-3.5 w-3.5" /> Create 24h Hashed Invite
                    </button>
                  </form>

                  {latestInviteCode && (
                    <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
                      <p className="font-bold">One-Time Invitation Code (stored only as SHA-256 hash):</p>
                      <div className="mt-1.5 flex items-center gap-2">
                        <code className="flex-1 truncate rounded bg-white px-2.5 py-1 font-mono text-[11px]">
                          {latestInviteCode}
                        </code>
                        <button
                          type="button"
                          onClick={() => copyText(latestInviteCode, 'Invitation code')}
                          className="rounded bg-[#12345a] px-3 py-1 font-bold text-white"
                        >
                          Copy
                        </button>
                      </div>
                      <p className="mt-1 text-[10px] text-amber-900">
                        Note: Automated code self-redemption (`acceptAdminInvite`) requires Cloud Functions on an upgraded Blaze project; on Starter Tier you can directly activate the user&apos;s UID in the Admins tab.
                      </p>
                    </div>
                  )}

                  <div className="space-y-2">
                    {invitations.length === 0 ? (
                      <p className="py-4 text-center text-xs text-slate-500">No invitations created yet.</p>
                    ) : (
                      invitations.map((inv) => (
                        <div
                          key={inv.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-3 text-xs dark:border-slate-800 dark:bg-slate-950"
                        >
                          <div>
                            <p className="font-bold text-slate-900 dark:text-slate-100">{inv.email}</p>
                            <p className="text-[11px] text-slate-500">
                              Status: {inv.active ? (inv.expiresAt < Date.now() ? 'EXPIRED' : 'ACTIVE') : 'REVOKED'} ·
                              Expires: {new Date(inv.expiresAt).toLocaleString()}
                            </p>
                          </div>
                          {inv.active && (
                            <button
                              type="button"
                              onClick={() => void handleRevokeInvitation(inv.id)}
                              className="rounded bg-[#c62828] px-3 py-1 text-[11px] font-bold text-white"
                            >
                              Revoke
                            </button>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}

              {/* BACKUPS TAB */}
              {!loadingAdminData && superTab === 'backups' && (
                <div className="mt-4 space-y-2">
                  {backups.length === 0 ? (
                    <p className="py-4 text-center text-xs text-slate-500">No backups available.</p>
                  ) : (
                    backups.map((b) => (
                      <div
                        key={b.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-800 dark:bg-slate-950"
                      >
                        <div>
                          <p className="font-bold text-slate-900 dark:text-slate-100">
                            {b.record?.title || 'Untitled'} — Immutable Backup
                          </p>
                          <p className="mt-0.5 font-mono text-[10px] text-slate-500">
                            Original ID: {b.originalId}
                            {b.deletedAt?.seconds
                              ? ` · Backed up: ${new Date(b.deletedAt.seconds * 1000).toLocaleString()}`
                              : ''}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleRestoreBackup(b)}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#155eaa] px-3 py-1.5 text-[11px] font-bold text-white"
                        >
                          <ArchiveRestore className="h-3.5 w-3.5" /> Restore Original ID
                        </button>
                      </div>
                    ))
                  )}
                </div>
              )}

              {/* AUDIT LOGS TAB */}
              {!loadingAdminData && superTab === 'audit' && (
                <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-slate-600 dark:bg-slate-950">
                      <tr>
                        <th className="px-3 py-2">Action</th>
                        <th className="px-3 py-2">Target</th>
                        <th className="px-3 py-2">Performed By</th>
                        <th className="px-3 py-2">Timestamp</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {auditLogs.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="px-3 py-6 text-center text-slate-500">
                            No audit logs recorded yet.
                          </td>
                        </tr>
                      ) : (
                        auditLogs.map((l) => (
                          <tr key={l.id}>
                            <td className="px-3 py-2 font-mono font-bold text-[#12345a] dark:text-sky-300">
                              {l.action}
                            </td>
                            <td className="px-3 py-2 font-mono text-[11px]">
                              {l.recordId || l.targetEmail || l.targetUid || '—'}
                            </td>
                            <td className="px-3 py-2 font-mono text-[11px]">{l.performedBy}</td>
                            <td className="px-3 py-2 font-mono text-[11px]">
                              {l.createdAt?.seconds
                                ? new Date(l.createdAt.seconds * 1000).toLocaleString()
                                : 'Pending'}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}
        </div>
      )}
    </div>
  );
};
