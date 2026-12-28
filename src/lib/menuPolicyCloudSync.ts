import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase.ts';
import type { MenuPermissionState } from '../types/menuControl.ts';

const POLICY_DOC_PATH = 'menuPermissionPolicies/active';

export async function syncMenuPolicyToFirestore(
  state: MenuPermissionState,
  summary: string,
): Promise<{ synced: boolean; message: string }> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    return {
      synced: false,
      message: 'Saved to server database. Sign in with a verified Super Admin Google account to also mirror to Firestore.',
    };
  }
  const compactRules = state.rules.map((r) => ({
    k: r.menuKey,
    e: r.enabled ? 1 : 0,
    u: r.userAccessChecked ? 1 : 0,
    m: r.accessMode,
    a: r.allowedUsernames.slice(0, 50),
  }));
  const payloadJson = JSON.stringify({ version: state.version, rules: compactRules }).slice(0, 119000);
  try {
    await setDoc(doc(db, 'menuPermissionPolicies', 'active'), {
      version: Math.max(1, state.version),
      updatedBy: (state.updatedBy || user.email || 'Super Admin').slice(0, 140),
      updatedByUid: user.uid,
      summary: summary.slice(0, 240),
      payloadJson,
      updatedAt: serverTimestamp(),
    });
    return {
      synced: true,
      message: `Synced policy v${state.version} to Firestore cloud mirror.`,
    };
  } catch (error) {
    try {
      handleFirestoreError(error, OperationType.WRITE, POLICY_DOC_PATH);
    } catch {
      return {
        synced: false,
        message: 'Saved to server database. Firestore mirror skipped (Super Admin permission required).',
      };
    }
    return { synced: false, message: 'Firestore mirror unavailable.' };
  }
}

export async function checkFirestoreMenuPolicyVersion(): Promise<number | null> {
  if (!auth.currentUser) return null;
  try {
    const snap = await getDoc(doc(db, 'menuPermissionPolicies', 'active'));
    if (!snap.exists()) return null;
    const data = snap.data() as { version?: number };
    return typeof data.version === 'number' ? data.version : null;
  } catch {
    return null;
  }
}
