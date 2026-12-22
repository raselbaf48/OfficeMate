import { doc, getDoc, setDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { storage, OfficeMateBackupPayload } from './storage';
import { normalizeUserScopeKey } from '../utils/userScopedStorage';

/**
 * Per-user cloud sync for OfficeMate workspaces.
 *
 * Every approved user (identified by their BD No scope) gets a private
 * workspace. That workspace — documents, personnel, templates, signers,
 * settings and the scoped localStorage state (POR drafts etc.) — is backed
 * up to Firestore under `workspaceCloud/<bdNo>`, which Firestore rules only
 * let the approved owner (or an admin) read or write. Callers must only
 * sync while the cloud account is approved. PINs/hashes are stripped from
 * the payload before it leaves the device.
 */

const COLLECTION = 'workspaceCloud';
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


const SECRET_KEYS = new Set([
  'pin',
  'password',
  'pinHash',
  'loginPin',
  'loginPinHash',
  'pinCode',
  'defaultMemberPin',
  'masterPin',
  'masterPasswordHash',
  'adminPass',
  'ownerPass',
]);

/** Deep-copy a backup with every PIN/password/hash field removed. */
function stripSecrets<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripSecrets(item)) as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (SECRET_KEYS.has(key)) continue;
      out[key] = stripSecrets(val);
    }
    return out as T;
  }
  return value;
}

function sanitizeBackupForCloud(backup: OfficeMateBackupPayload): OfficeMateBackupPayload {
  const clean = stripSecrets(backup);
  // Screen-lock PIN never leaves the device, so the cloud copy has it off;
  // applyCloudPayload restores this device's own lock settings on pull.
  clean.settings = { ...clean.settings, pinEnabled: false, pinCode: '' };
  return clean;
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
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    backup: sanitizeBackupForCloud(backup),
    scopedLocal,
  };
}

async function applyCloudPayload(scope: string, payload: CloudPayload): Promise<void> {
  const normScope = normalizeUserScopeKey(scope);
  // The cloud copy carries no PINs/hashes; keep this device's own screen
  // lock and member login secrets instead of overwriting them with blanks.
  const [localSettings, localPeople] = await Promise.all([
    storage.getSettings().catch(() => null),
    storage.getPeople().catch(() => []),
  ]);
  const backup = stripSecrets(payload.backup);
  if (localSettings) {
    backup.settings = {
      ...backup.settings,
      pinEnabled: localSettings.pinEnabled,
      pinCode: localSettings.pinCode,
      defaultMemberPin: localSettings.defaultMemberPin,
      masterUserId: localSettings.masterUserId,
      masterPasswordHash: localSettings.masterPasswordHash,
      masterPinUpdatedAt: localSettings.masterPinUpdatedAt,
    };
  }
  const localSecretsByBd = new Map(
    localPeople.map((person) => [
      normalizeUserScopeKey(person.bd_no),
      {
        loginPin: person.loginPin,
        loginPinHash: person.loginPinHash,
        pinUpdatedAt: person.pinUpdatedAt,
      },
    ]),
  );
  backup.personnel = backup.personnel.map((person) => {
    const secrets = localSecretsByBd.get(normalizeUserScopeKey(person.bd_no));
    return secrets ? { ...person, ...secrets } : person;
  });
  await storage.importBackup(backup);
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
  const snap = await getDoc(doc(db, COLLECTION, normScope));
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
  const rawPayload = prebuilt ?? (await collectCloudPayload(normScope));
  const payload: CloudPayload = {
    ...rawPayload,
    backup: sanitizeBackupForCloud(rawPayload.backup),
  };
  const payloadJson = JSON.stringify(payload);
  const byteSize = new TextEncoder().encode(payloadJson).length;
  if (byteSize > MAX_PAYLOAD_BYTES) {
    return { ok: false, reason: 'too-large' };
  }
  const updatedAt = new Date().toISOString();
  await setDoc(doc(db, COLLECTION, normScope), {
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
 * Login-time reconciliation for an approved user:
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
