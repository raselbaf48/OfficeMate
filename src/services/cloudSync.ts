import { doc, getDoc, setDoc, type Firestore } from 'firebase/firestore';
import { db as masterDb } from '../firebase';
import { storage, OfficeMateBackupPayload } from './storage';
import { normalizeUserScopeKey } from '../utils/userScopedStorage';

/**
 * The Firestore instance cloud sync targets. By default the shared Master
 * cloud; when a member has linked their OWN Firebase, App.tsx points this
 * at the member's project so their workspace syncs there instead.
 */
let syncDbOverride: Firestore | null = null;

export function setSyncDb(db: Firestore | null): void {
  syncDbOverride = db;
}

function syncDb(): Firestore {
  return syncDbOverride ?? masterDb;
}

/**
 * Per-user cloud sync for OfficeMate workspaces.
 *
 * Every signed-in user (identified by their BD No scope) gets a private
 * workspace. If the user chooses to "link" Firebase, that workspace —
 * documents, personnel, templates, signers, settings and the scoped
 * localStorage state (POR drafts etc.) — is backed up to Firestore under
 * `workspaceCloud/<bdNoScope>`, a document only that user's app session
 * reads or writes. If the user does not link, everything stays on the
 * device (local IndexedDB) only.
 */

export type CloudChoice = 'linked' | 'local';

const COLLECTION = 'workspaceCloud';
const CHOICE_PREFIX = 'officemate_cloud_choice_v1__';
const LASTSYNC_PREFIX = 'officemate_cloud_lastsync_v1__';
const LASTHASH_PREFIX = 'officemate_cloud_lasthash_v1__';
const SCOPED_LOCAL_PREFIX = 'officemate_u_';
const RESUME_PREFIX = 'officemate_resume_state_v1__';
const MAX_PAYLOAD_BYTES = 950_000;

export interface CloudPayload {
  version: 1;
  exportedAt: string;
  backup: OfficeMateBackupPayload;
  scopedLocal: Record<string, string>;
}

function choiceKey(scope: string): string {
  return `${CHOICE_PREFIX}${normalizeUserScopeKey(scope)}`;
}

export function getCloudChoice(scope: string): CloudChoice | null {
  try {
    const raw = localStorage.getItem(choiceKey(scope));
    return raw === 'linked' || raw === 'local' ? raw : null;
  } catch {
    return null;
  }
}

export function setCloudChoice(scope: string, choice: CloudChoice): void {
  try {
    localStorage.setItem(choiceKey(scope), choice);
  } catch {
    // Ignore storage errors
  }
}

export function getCloudLastSync(scope: string): string | null {
  try {
    return localStorage.getItem(`${LASTSYNC_PREFIX}${normalizeUserScopeKey(scope)}`);
  } catch {
    return null;
  }
}

function setCloudLastSync(scope: string, iso: string): void {
  try {
    localStorage.setItem(`${LASTSYNC_PREFIX}${normalizeUserScopeKey(scope)}`, iso);
  } catch {
    // Ignore storage errors
  }
}

function getLastHash(scope: string): string | null {
  try {
    return localStorage.getItem(`${LASTHASH_PREFIX}${normalizeUserScopeKey(scope)}`);
  } catch {
    return null;
  }
}

function setLastHash(scope: string, hash: string): void {
  try {
    localStorage.setItem(`${LASTHASH_PREFIX}${normalizeUserScopeKey(scope)}`, hash);
  } catch {
    // Ignore storage errors
  }
}

/** Stable hash over the parts of the payload that represent real work
 *  (excludes timestamps/settings churn so idle checks don't re-push). */
function stableHash(payload: CloudPayload): string {
  const stable = JSON.stringify({
    templates: payload.backup.templates,
    personnel: payload.backup.personnel,
    signers: payload.backup.signers,
    documents: payload.backup.documents,
    scopedLocal: payload.scopedLocal,
  });
  let hash = 5381;
  for (let i = 0; i < stable.length; i++) {
    hash = ((hash << 5) + hash + stable.charCodeAt(i)) | 0;
  }
  return `${stable.length}:${(hash >>> 0).toString(36)}`;
}

export async function collectCloudPayload(scope: string): Promise<CloudPayload> {
  const normScope = normalizeUserScopeKey(scope);
  const backup = await storage.exportBackup();
  const scopedLocal: Record<string, string> = {};
  try {
    const prefix = `${SCOPED_LOCAL_PREFIX}${normScope}__`;
    const resumeKey = `${RESUME_PREFIX}${normScope}`;
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key) continue;
      if (key.startsWith(prefix) || key === resumeKey) {
        const value = localStorage.getItem(key);
        if (value !== null) scopedLocal[key] = value;
      }
    }
  } catch {
    // Ignore storage errors
  }
  return { version: 1, exportedAt: new Date().toISOString(), backup, scopedLocal };
}

async function applyCloudPayload(scope: string, payload: CloudPayload): Promise<void> {
  const normScope = normalizeUserScopeKey(scope);
  await storage.importBackup(payload.backup);
  try {
    const prefix = `${SCOPED_LOCAL_PREFIX}${normScope}__`;
    const resumeKey = `${RESUME_PREFIX}${normScope}`;
    const toRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && (key.startsWith(prefix) || key === resumeKey)) toRemove.push(key);
    }
    toRemove.forEach((key) => localStorage.removeItem(key));
    Object.entries(payload.scopedLocal ?? {}).forEach(([key, value]) => {
      localStorage.setItem(key, value);
    });
  } catch {
    // Ignore storage errors
  }
}

export interface CloudDoc {
  updatedAt: string;
  payloadJson: string;
}

export async function fetchCloudDoc(scope: string): Promise<CloudDoc | null> {
  const normScope = normalizeUserScopeKey(scope);
  const snap = await getDoc(doc(syncDb(), COLLECTION, normScope));
  if (!snap.exists()) return null;
  const data = snap.data() as { updatedAt?: string; payloadJson?: string };
  if (!data.payloadJson) return null;
  return { updatedAt: data.updatedAt || '', payloadJson: data.payloadJson };
}

export async function pushCloud(
  scope: string,
  prebuilt?: CloudPayload,
): Promise<{ ok: boolean; reason?: string }> {
  const normScope = normalizeUserScopeKey(scope);
  const payload = prebuilt ?? (await collectCloudPayload(normScope));
  const payloadJson = JSON.stringify(payload);
  const byteSize = new TextEncoder().encode(payloadJson).length;
  if (byteSize > MAX_PAYLOAD_BYTES) {
    return { ok: false, reason: 'too-large' };
  }
  const updatedAt = new Date().toISOString();
  await setDoc(doc(syncDb(), COLLECTION, normScope), {
    ownerBd: normScope,
    updatedAt,
    payloadJson,
  });
  setCloudLastSync(normScope, updatedAt);
  setLastHash(normScope, stableHash(payload));
  return { ok: true };
}

export async function pullCloud(scope: string): Promise<boolean> {
  const normScope = normalizeUserScopeKey(scope);
  const cloud = await fetchCloudDoc(normScope);
  if (!cloud) return false;
  const payload = JSON.parse(cloud.payloadJson) as CloudPayload;
  await applyCloudPayload(normScope, payload);
  setCloudLastSync(normScope, cloud.updatedAt || new Date().toISOString());
  setLastHash(normScope, stableHash(payload));
  return true;
}

/**
 * Login-time reconciliation for a linked user:
 * - no cloud copy yet → push the local workspace as the first copy
 * - cloud copy newer than our last sync → pull it (work from another device)
 * - otherwise → already current
 */
export async function syncOnLogin(
  scope: string,
): Promise<'pulled' | 'pushed' | 'current'> {
  const normScope = normalizeUserScopeKey(scope);
  const cloud = await fetchCloudDoc(normScope);
  if (!cloud) {
    await pushCloud(normScope);
    return 'pushed';
  }
  const lastSync = getCloudLastSync(normScope);
  if (!lastSync || cloud.updatedAt > lastSync) {
    await pullCloud(normScope);
    return 'pulled';
  }
  return 'current';
}

/** Push only when the workspace actually changed since the last push. */
export async function syncIfChanged(
  scope: string,
  force = false,
): Promise<boolean> {
  const normScope = normalizeUserScopeKey(scope);
  const payload = await collectCloudPayload(normScope);
  if (!force && stableHash(payload) === getLastHash(normScope)) return false;
  const result = await pushCloud(normScope, payload);
  return result.ok;
}
