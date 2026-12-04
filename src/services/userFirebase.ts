import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  setDoc,
  type Firestore,
} from 'firebase/firestore';
import { getApp, getApps, initializeApp } from 'firebase/app';
import { db as masterDb } from '../firebase';
import { normalizeUserScopeKey } from '../utils/userScopedStorage';

/**
 * Per-user Firebase linking.
 *
 * A member can connect their OWN Firebase project. The link (their
 * project config + Gmail) is stored in the Master registry
 * `userFirebaseLinks/<bdNo>`; on login from any device the app reads the
 * link and initialises that user's Firebase app, so their workspace sync
 * targets their own project instead of the shared Master cloud.
 */

export interface UserFirebaseConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
}

export interface UserFirebaseLink {
  ownerEmail: string;
  projectId: string;
  config: UserFirebaseConfig;
  linkedAt: string;
  status: 'linked' | 'disabled';
}

const COLLECTION = 'userFirebaseLinks';

const userAppCache = new Map<string, Firestore>();

/** Validate a pasted / provisioned firebaseConfig object. */
export function parseFirebaseConfig(
  raw: unknown,
): { ok: true; config: UserFirebaseConfig } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'That is not a Firebase config. Paste the firebaseConfig object from your Firebase project settings.' };
  }
  const obj = raw as Record<string, unknown>;
  const required: Array<keyof UserFirebaseConfig> = [
    'apiKey',
    'authDomain',
    'projectId',
    'storageBucket',
    'messagingSenderId',
    'appId',
  ];
  for (const key of required) {
    if (typeof obj[key] !== 'string' || !(obj[key] as string).trim()) {
      return { ok: false, error: `The config is missing "${key}". Copy the full firebaseConfig from your project settings (Project settings → Your apps → SDK setup and configuration).` };
    }
  }
  return {
    ok: true,
    config: {
      apiKey: (obj.apiKey as string).trim(),
      authDomain: (obj.authDomain as string).trim(),
      projectId: (obj.projectId as string).trim(),
      storageBucket: (obj.storageBucket as string).trim(),
      messagingSenderId: (obj.messagingSenderId as string).trim(),
      appId: (obj.appId as string).trim(),
    },
  };
}

/** Initialise (or reuse) the Firestore instance for a user's own project. */
export function getUserDb(config: UserFirebaseConfig): Firestore {
  const name = `user-${config.projectId}`;
  const cached = userAppCache.get(name);
  if (cached) return cached;
  const existing = getApps().find((a) => a.name === name);
  const app = existing ?? initializeApp(config, name);
  const db = getFirestore(app);
  userAppCache.set(name, db);
  return db;
}

/** Read a member's link from the Master registry. */
export async function fetchUserLink(scope: string): Promise<UserFirebaseLink | null> {
  const normScope = normalizeUserScopeKey(scope);
  const snap = await getDoc(doc(masterDb, COLLECTION, normScope));
  if (!snap.exists()) return null;
  const data = snap.data() as Partial<UserFirebaseLink>;
  if (!data.config || !data.projectId) return null;
  return {
    ownerEmail: data.ownerEmail ?? '',
    projectId: data.projectId,
    config: data.config,
    linkedAt: data.linkedAt ?? '',
    status: data.status === 'disabled' ? 'disabled' : 'linked',
  };
}

/** Save a member's link to the Master registry. */
export async function saveUserLink(
  scope: string,
  link: UserFirebaseLink,
): Promise<void> {
  const normScope = normalizeUserScopeKey(scope);
  await setDoc(doc(masterDb, COLLECTION, normScope), {
    ownerEmail: link.ownerEmail,
    projectId: link.projectId,
    config: link.config,
    linkedAt: link.linkedAt,
    status: link.status,
  });
}

/** Remove a member's link (Master disconnect or the member unlinking). */
export async function deleteUserLink(scope: string): Promise<void> {
  const normScope = normalizeUserScopeKey(scope);
  await deleteDoc(doc(masterDb, COLLECTION, normScope));
}

export interface UserLinkRow extends UserFirebaseLink {
  bdNo: string;
}

/** List every linked Firebase (Master only — requires admin sign-in). */
export async function listUserLinks(): Promise<UserLinkRow[]> {
  const snap = await getDocs(collection(masterDb, COLLECTION));
  const rows: UserLinkRow[] = [];
  snap.forEach((d) => {
    const data = d.data() as Partial<UserFirebaseLink>;
    if (!data.config || !data.projectId) return;
    rows.push({
      bdNo: d.id,
      ownerEmail: data.ownerEmail ?? '',
      projectId: data.projectId,
      config: data.config,
      linkedAt: data.linkedAt ?? '',
      status: data.status === 'disabled' ? 'disabled' : 'linked',
    });
  });
  rows.sort((a, b) => a.bdNo.localeCompare(b.bdNo));
  return rows;
}

/** A safe project id for auto-provisioning: officemate-u-<bd>-<rand>. */
export function suggestProjectId(scope: string): string {
  const clean = normalizeUserScopeKey(scope)
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 12);
  const rand = Math.random().toString(16).slice(2, 6);
  return `officemate-u-${clean || 'user'}-${rand}`;
}

export function getMasterAppName(): string {
  try {
    return getApp().name;
  } catch {
    return '[DEFAULT]';
  }
}
