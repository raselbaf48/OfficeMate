import {
  User,
  isSignInWithEmailLink,
  onAuthStateChanged,
  sendSignInLinkToEmail,
  signInWithEmailLink,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { OperationType, auth, db, googleProvider, handleFirestoreError } from '../firebase';
import {
  AppSettings,
  LoginLogEntry,
  LoginLogRole,
  LoginLogStatus,
  Person,
  SignupRequest,
} from '../types/models';
import { authRegistry } from './authRegistry';
import { findPersonByBdNo, normalizeBdNo } from '../utils/airmenDatabase';
import {
  MemberLoginResult,
  getEffectiveDefaultMemberPin,
  getEffectiveMasterUserId,
  hashCredentialSecret,
  secretMatchesStoredHash,
  verifyMasterCredentials,
  verifyMemberLoginAsync,
} from '../utils/auth';

const LOGIN_ACCOUNTS_COLLECTION = 'loginAccounts';
const SYSTEM_AUTH_COLLECTION = 'systemAuth';
const SIGNUP_REQUESTS_COLLECTION = 'signupRequests';
const LOGIN_LOGS_COLLECTION = 'loginLogs';
const MASTER_CONFIG_DOC_ID = 'master';

export interface FirebaseLoginAccountDoc {
  bdNo: string;
  pinHash: string;
  rank?: string;
  name: string;
  trade?: string;
  unit?: string;
  disabled: boolean;
  createdAt?: Timestamp | string;
  updatedAt?: Timestamp | string;
}

export interface FirebaseSystemAuthDoc {
  masterUserId: string;
  masterPassHash: string;
  defaultMemberPinHash: string;
  createdAt?: Timestamp | string;
  updatedAt?: Timestamp | string;
}

export interface FirebaseSignupRequestDoc {
  bdNo: string;
  pinHash: string;
  rank?: string;
  name: string;
  nameBn?: string;
  trade?: string;
  unit: string;
  status: 'pending' | 'approved' | 'rejected';
  createdAt?: Timestamp | string;
  updatedAt?: Timestamp | string;
}

export function subscribeFirebaseAdmin(callback: (user: User | null) => void): () => void {
  return onAuthStateChanged(auth, callback);
}

export async function signInMasterAdminGoogle(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

/** Accounts accepted as Firebase Admin (see firestore.rules). */
export const FIREBASE_ADMIN_EMAILS = [
  'rasel399486@gmail.com',
  'raselbaf48@gmail.com',
] as const;
export const FIREBASE_ADMIN_EMAIL = FIREBASE_ADMIN_EMAILS[0];

export function isFirebaseAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  return (FIREBASE_ADMIN_EMAILS as readonly string[]).includes(email.trim().toLowerCase());
}

const ADMIN_EMAIL_LINK_KEY = 'officemate_admin_email_link';

/**
 * Google popup sign-in cannot work inside the Android app shell (the popup
 * escapes to the system browser and the auth handler rejects it), so the
 * admin connects with a passwordless email link instead: Firebase mails a
 * one-time link to the admin inbox, and opening/pasting it completes the
 * sign-in with a verified email, which is what the rules require.
 * Requires the Email/Password provider with "Email link" enabled in the
 * Firebase console.
 */
export async function sendAdminSignInLink(): Promise<void> {
  const actionCodeSettings = {
    url: `${window.location.origin}/?adminSignIn=1`,
    handleCodeInApp: true,
  };
  window.localStorage.setItem(ADMIN_EMAIL_LINK_KEY, FIREBASE_ADMIN_EMAIL);
  await sendSignInLinkToEmail(auth, FIREBASE_ADMIN_EMAIL, actionCodeSettings);
}

export function isAdminSignInLink(url: string): boolean {
  return isSignInWithEmailLink(auth, url);
}

export async function completeAdminSignInWithLink(url: string): Promise<User> {
  const email =
    window.localStorage.getItem(ADMIN_EMAIL_LINK_KEY) || FIREBASE_ADMIN_EMAIL;
  const result = await signInWithEmailLink(auth, email, url);
  window.localStorage.removeItem(ADMIN_EMAIL_LINK_KEY);
  return result.user;
}

/** True inside the installed Android app (native bridge present). */
export function isNativeAppShell(): boolean {
  const w = window as unknown as {
    OfficeMateDownloader?: { saveBase64File?: unknown };
  };
  return typeof w.OfficeMateDownloader?.saveBase64File === 'function';
}

export async function signOutFirebaseAdmin(): Promise<void> {
  await signOut(auth);
}

function sanitizeAccountId(raw: string): string {
  const clean = normalizeBdNo(raw) || raw.trim();
  return clean.replace(/[^a-zA-Z0-9_-]/g, '');
}

function toIsoTimestamp(value: Timestamp | string | undefined, fallbackIso: string): string {
  if (!value) return fallbackIso;
  if (typeof value === 'string') return value;
  if (typeof (value as Timestamp).toDate === 'function') {
    return (value as Timestamp).toDate().toISOString();
  }
  return fallbackIso;
}

export type FirebaseLoginCheckResult =
  | { ok: true; person: Person; isMaster?: boolean; source?: 'firebase' | 'local' }
  | { ok: false; error: string };

interface CachedAccountEntry {
  fetchedAt: number;
  doc: FirebaseLoginAccountDoc | null;
}

const ACCOUNT_CACHE_TTL_MS = 60_000;
const accountCache = new Map<string, CachedAccountEntry>();
let masterConfigCache: { fetchedAt: number; doc: FirebaseSystemAuthDoc | null } | null = null;

export function clearLoginAuthCache(bdNo?: string): void {
  if (bdNo) {
    accountCache.delete(sanitizeAccountId(bdNo));
  } else {
    accountCache.clear();
  }
  masterConfigCache = null;
}

async function getLoginAccountDoc(
  cleanBd: string,
  useCache: boolean,
): Promise<FirebaseLoginAccountDoc | null> {
  if (useCache) {
    const cached = accountCache.get(cleanBd);
    if (cached && Date.now() - cached.fetchedAt < ACCOUNT_CACHE_TTL_MS) {
      return cached.doc;
    }
  }
  const snap = await getDoc(doc(db, LOGIN_ACCOUNTS_COLLECTION, cleanBd));
  const data = snap.exists() ? (snap.data() as FirebaseLoginAccountDoc) : null;
  accountCache.set(cleanBd, { fetchedAt: Date.now(), doc: data });
  return data;
}

async function getMasterConfigDoc(
  useCache: boolean,
): Promise<FirebaseSystemAuthDoc | null> {
  if (
    useCache &&
    masterConfigCache &&
    Date.now() - masterConfigCache.fetchedAt < ACCOUNT_CACHE_TTL_MS
  ) {
    return masterConfigCache.doc;
  }
  const snap = await getDoc(doc(db, SYSTEM_AUTH_COLLECTION, MASTER_CONFIG_DOC_ID));
  const data = snap.exists() ? (snap.data() as FirebaseSystemAuthDoc) : null;
  masterConfigCache = { fetchedAt: Date.now(), doc: data };
  return data;
}

function buildMasterSessionPerson(bdNo: string, globalSettings: AppSettings): Person {
  const now = new Date().toISOString();
  return {
    id: 'master-admin',
    bd_no: bdNo,
    rank: 'Admin',
    name: 'Master Control',
    trade: 'Master',
    unit: globalSettings.defaultUnit,
    phone: '',
    notes: 'Master Administrator',
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * Matches User ID & PIN against Master credentials and Firebase Firestore `/loginAccounts/{bdNo}`,
 * falling back cleanly to the local Member Database when Firebase does not yet hold a record
 * or when offline. Also checks `/signupRequests/{bdNo}` so pending users receive a clear message.
 */
export async function verifyUserLoginViaFirebase(
  userIdInput: string,
  pinInput: string,
  localMembers: Person[],
  globalSettings: AppSettings,
  options?: { useCache?: boolean; signupRequests?: SignupRequest[] },
): Promise<FirebaseLoginCheckResult> {
  const cleanBd = sanitizeAccountId(userIdInput);
  if (!cleanBd || cleanBd.length < 2) {
    return { ok: false, error: 'Please enter a valid BD No as User ID.' };
  }

  const trimmedPin = pinInput.trim();
  if (!trimmedPin) {
    return { ok: false, error: 'Please enter your Login PIN.' };
  }

  const useCache = Boolean(options?.useCache);

  // 1. Allow Master User ID & Master PIN to log in directly from the portal
  const masterMatched = await verifyMasterLoginViaFirebase(
    cleanBd,
    trimmedPin,
    globalSettings,
    { useCache },
  );
  if (masterMatched) {
    return {
      ok: true,
      isMaster: true,
      person: buildMasterSessionPerson(cleanBd, globalSettings),
      source: 'firebase',
    };
  }

  // 2. Check Member Login Account in Firebase Firestore (prefer newer local PIN update if unsynced)
  const localMatch = findPersonByBdNo(localMembers, cleanBd);
  const path = `${LOGIN_ACCOUNTS_COLLECTION}/${cleanBd}`;
  try {
    const data = await getLoginAccountDoc(cleanBd, useCache);
    if (data) {
      const remoteUpdatedMs = Date.parse(toIsoTimestamp(data.updatedAt, ''));
      const localPinUpdatedMs = localMatch?.pinUpdatedAt
        ? Date.parse(localMatch.pinUpdatedAt)
        : NaN;
      const localPinIsNewer =
        Boolean(localMatch) &&
        !Number.isNaN(localPinUpdatedMs) &&
        (Number.isNaN(remoteUpdatedMs) || localPinUpdatedMs > remoteUpdatedMs);

      if (localPinIsNewer && localMatch) {
        const localRes = await verifyMemberLoginAsync(
          cleanBd,
          trimmedPin,
          [localMatch],
          globalSettings,
        );
        if (localRes.ok) {
          return { ...localRes, isMaster: false, source: 'local' };
        }
        return localRes;
      }

      if (data.disabled) {
        return {
          ok: false,
          error: `Access for BD/${data.bdNo} is currently disabled by Master Control.`,
        };
      }

      const matched = await secretMatchesStoredHash(trimmedPin, data.pinHash);
      if (!matched) {
        return {
          ok: false,
          error: 'Incorrect PIN for this User ID. Please try again.',
        };
      }

      const now = new Date().toISOString();
      const person: Person = localMatch
        ? {
            ...localMatch,
            bd_no: data.bdNo,
            rank: data.rank || localMatch.rank,
            name: data.name || localMatch.name,
            trade: data.trade || localMatch.trade,
            unit: data.unit || localMatch.unit,
            loginPinHash: data.pinHash || localMatch.loginPinHash,
            loginDisabled: Boolean(data.disabled),
          }
        : {
            id: `person-fb-${cleanBd}`,
            bd_no: data.bdNo,
            rank: data.rank || '',
            name: data.name,
            trade: data.trade || '',
            unit: data.unit || '',
            phone: '',
            notes: '',
            loginPinHash: data.pinHash,
            loginDisabled: Boolean(data.disabled),
            createdAt: now,
            updatedAt: now,
          };

      return { ok: true, person, isMaster: false, source: 'firebase' };
    }
  } catch (err) {
    console.warn(`Firebase User ID lookup fallback (${path}):`, err);
  }

  // 3. Local Member Database check
  const localRes: MemberLoginResult = await verifyMemberLoginAsync(
    cleanBd,
    trimmedPin,
    localMembers,
    globalSettings,
  );
  if (localRes.ok) {
    return { ...localRes, isMaster: false, source: 'local' };
  }

  // 4. If not found in active members, check pending/rejected signup status
  const localReq = options?.signupRequests?.find(
    (r) => sanitizeAccountId(r.bdNo) === cleanBd,
  );
  if (localReq?.status === 'pending') {
    return {
      ok: false,
      error: `BD/${cleanBd} is pending Master Admin approval. You can log in once approved.`,
    };
  }
  if (localReq?.status === 'rejected') {
    return {
      ok: false,
      error: `Registration request for BD/${cleanBd} was declined by Master Control.`,
    };
  }

  try {
    const reqSnap = await getDoc(doc(db, SIGNUP_REQUESTS_COLLECTION, cleanBd));
    if (reqSnap.exists()) {
      const reqData = reqSnap.data() as FirebaseSignupRequestDoc;
      if (reqData.status === 'pending') {
        return {
          ok: false,
          error: `BD/${cleanBd} is pending Master Admin approval. You can log in once approved.`,
        };
      }
      if (reqData.status === 'rejected') {
        return {
          ok: false,
          error: `Registration request for BD/${cleanBd} was declined by Master Control.`,
        };
      }
    }
  } catch {
    // Ignore offline error when checking signup request status
  }

  return localRes;
}

export async function verifyMasterLoginViaFirebase(
  userIdInput: string,
  passwordInput: string,
  globalSettings: AppSettings,
  options?: { useCache?: boolean },
): Promise<boolean> {
  const cleanUser = sanitizeAccountId(userIdInput) || userIdInput.trim();
  const trimmedPass = passwordInput.trim();
  if (!cleanUser || !trimmedPass) return false;

  const useCache = Boolean(options?.useCache);
  try {
    const data = await getMasterConfigDoc(useCache);
    if (data) {
      const remoteUpdatedMs = Date.parse(toIsoTimestamp(data.updatedAt, ''));
      const localMasterUpdatedMs = globalSettings.masterPinUpdatedAt
        ? Date.parse(globalSettings.masterPinUpdatedAt)
        : NaN;
      const localMasterIsNewer =
        !Number.isNaN(localMasterUpdatedMs) &&
        (Number.isNaN(remoteUpdatedMs) || localMasterUpdatedMs > remoteUpdatedMs);

      if (localMasterIsNewer) {
        return verifyMasterCredentials(userIdInput, passwordInput, globalSettings);
      }

      if (data.masterUserId.toLowerCase() === cleanUser.toLowerCase()) {
        return secretMatchesStoredHash(trimmedPass, data.masterPassHash);
      }
      return false;
    }
  } catch (err) {
    console.warn('Firebase master auth lookup fallback:', err);
  }

  return verifyMasterCredentials(userIdInput, passwordInput, globalSettings);
}

export async function submitSignupRequestViaFirebase(
  req: SignupRequest,
): Promise<{ ok: boolean; error?: string; syncedToFirebase: boolean }> {
  const cleanBd = sanitizeAccountId(req.bdNo);
  if (!cleanBd || cleanBd.length < 2 || !req.name.trim() || !req.unit.trim() || !req.pinHash) {
    return {
      ok: false,
      error: 'BD No, Rank, Name, Unit, and PIN are required.',
      syncedToFirebase: false,
    };
  }

  try {
    const existingLogin = await getDoc(doc(db, LOGIN_ACCOUNTS_COLLECTION, cleanBd));
    if (existingLogin.exists()) {
      return {
        ok: false,
        error: `BD No "${cleanBd}" is already registered. Please log in directly.`,
        syncedToFirebase: false,
      };
    }

    const reqRef = doc(db, SIGNUP_REQUESTS_COLLECTION, cleanBd);
    const existingReq = await getDoc(reqRef);
    if (existingReq.exists()) {
      const existingData = existingReq.data() as FirebaseSignupRequestDoc;
      if (existingData.status === 'pending') {
        return {
          ok: false,
          error: `A signup request for BD/${cleanBd} is already pending Master Admin approval.`,
          syncedToFirebase: false,
        };
      }
      if (existingData.status === 'rejected') {
        return {
          ok: false,
          error: `A previous signup request for BD/${cleanBd} was declined. Please contact Master Control.`,
          syncedToFirebase: false,
        };
      }
      return {
        ok: false,
        error: `BD No "${cleanBd}" already has a signup record. Please try logging in or contact Master Control.`,
        syncedToFirebase: false,
      };
    }

    const payload: Record<string, unknown> = {
      bdNo: cleanBd,
      pinHash: req.pinHash.slice(0, 128),
      rank: req.rank.trim().slice(0, 40),
      name: req.name.trim().slice(0, 120),
      trade: req.trade.trim().slice(0, 80),
      unit: req.unit.trim().slice(0, 120),
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (req.nameBn?.trim()) {
      payload.nameBn = req.nameBn.trim().slice(0, 120);
    }

    await setDoc(reqRef, payload);
    return { ok: true, syncedToFirebase: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const isOfflineOrTransient =
      /offline|unavailable|network|failed to get document|client is offline/i.test(message);
    if (isOfflineOrTransient) {
      return { ok: true, syncedToFirebase: false };
    }
    console.warn('Firebase signup submission fallback:', err);
    return { ok: true, syncedToFirebase: false };
  }
}

function mapSignupRequestDoc(
  id: string,
  data: FirebaseSignupRequestDoc,
  fallbackNow: string,
): SignupRequest {
  const bdNo = sanitizeAccountId(data.bdNo || id) || id;
  return {
    id: `signup-${bdNo}`,
    bdNo,
    pinHash: data.pinHash,
    rank: data.rank || '',
    name: data.name,
    nameBn: data.nameBn || undefined,
    trade: data.trade || '',
    unit: data.unit || '',
    status: data.status || 'pending',
    createdAt: toIsoTimestamp(data.createdAt, fallbackNow),
    updatedAt: toIsoTimestamp(data.updatedAt, fallbackNow),
  };
}

export async function pullFirebaseSignupRequests(): Promise<SignupRequest[]> {
  if (!auth.currentUser) return [];
  const path = SIGNUP_REQUESTS_COLLECTION;
  try {
    const snap = await getDocs(collection(db, SIGNUP_REQUESTS_COLLECTION));
    const fallbackNow = new Date().toISOString();
    return snap.docs.map((d) =>
      mapSignupRequestDoc(d.id, d.data() as FirebaseSignupRequestDoc, fallbackNow),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

/**
 * Realtime listener for /signupRequests. Firestore rules only allow listing
 * this collection to the Firebase Admin account, so this stays silent (via
 * onPermissionError) until the Master connects that Google account.
 */
export function subscribeFirebaseSignupRequests(
  onRequests: (requests: SignupRequest[]) => void,
  onPermissionError?: (err: unknown) => void,
): () => void {
  if (!auth.currentUser) return () => {};
  return onSnapshot(
    collection(db, SIGNUP_REQUESTS_COLLECTION),
    (snapshot) => {
      const fallbackNow = new Date().toISOString();
      onRequests(
        snapshot.docs.map((d) =>
          mapSignupRequestDoc(d.id, d.data() as FirebaseSignupRequestDoc, fallbackNow),
        ),
      );
    },
    (error) => {
      if (onPermissionError) {
        onPermissionError(error);
      }
    },
  );
}

export async function approveSignupRequestInFirebase(
  req: SignupRequest,
  memberRecord: Person,
  globalSettings: AppSettings,
): Promise<boolean> {
  if (!auth.currentUser) return false;
  const cleanBd = sanitizeAccountId(req.bdNo);
  if (!cleanBd) return false;

  await syncMemberAccountToFirebase(memberRecord, globalSettings);

  const reqPath = `${SIGNUP_REQUESTS_COLLECTION}/${cleanBd}`;
  const reqRef = doc(db, SIGNUP_REQUESTS_COLLECTION, cleanBd);
  try {
    const existing = await getDoc(reqRef);
    if (existing.exists() && existing.data().status === 'pending') {
      await updateDoc(reqRef, {
        status: 'approved',
        updatedAt: serverTimestamp(),
      });
    }
    clearLoginAuthCache(cleanBd);
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, reqPath);
  }
}

export async function rejectSignupRequestInFirebase(bdNo: string): Promise<boolean> {
  if (!auth.currentUser) return false;
  const cleanBd = sanitizeAccountId(bdNo);
  if (!cleanBd) return false;

  const reqPath = `${SIGNUP_REQUESTS_COLLECTION}/${cleanBd}`;
  const reqRef = doc(db, SIGNUP_REQUESTS_COLLECTION, cleanBd);
  try {
    const existing = await getDoc(reqRef);
    if (existing.exists() && existing.data().status === 'pending') {
      await updateDoc(reqRef, {
        status: 'rejected',
        updatedAt: serverTimestamp(),
      });
    }
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, reqPath);
  }
}

export async function syncMemberAccountToFirebase(
  person: Person,
  globalSettings: AppSettings,
): Promise<boolean> {
  if (!auth.currentUser) return false;

  const cleanBd = sanitizeAccountId(person.bd_no);
  if (!cleanBd || cleanBd.length < 2 || !person.name.trim()) return false;

  const explicitPin = (person.loginPin ?? '').trim();
  const pinHash = explicitPin
    ? await hashCredentialSecret(explicitPin)
    : person.loginPinHash ||
      (await hashCredentialSecret(getEffectiveDefaultMemberPin(globalSettings)));

  const path = `${LOGIN_ACCOUNTS_COLLECTION}/${cleanBd}`;
  const ref = doc(db, LOGIN_ACCOUNTS_COLLECTION, cleanBd);

  try {
    const existing = await getDoc(ref);
    const payload = {
      bdNo: cleanBd,
      pinHash,
      rank: (person.rank ?? '').trim().slice(0, 40),
      name: person.name.trim().slice(0, 120),
      trade: (person.trade ?? '').trim().slice(0, 80),
      unit: (person.unit ?? '').trim().slice(0, 120),
      disabled: Boolean(person.loginDisabled),
      createdAt: existing.exists() ? existing.data().createdAt : serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, payload);
    clearLoginAuthCache(cleanBd);
    return true;
  } catch (error) {
    handleFirestoreError(error, existingOperationGuess(path), path);
  }
}

function existingOperationGuess(_path: string): OperationType {
  return OperationType.WRITE;
}

export async function deleteMemberAccountFromFirebase(bdNo: string): Promise<boolean> {
  if (!auth.currentUser) return false;
  const cleanBd = sanitizeAccountId(bdNo);
  if (!cleanBd) return false;
  const path = `${LOGIN_ACCOUNTS_COLLECTION}/${cleanBd}`;
  try {
    await deleteDoc(doc(db, LOGIN_ACCOUNTS_COLLECTION, cleanBd));
    clearLoginAuthCache(cleanBd);
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function syncSystemAuthConfigToFirebase(
  globalSettings: AppSettings,
): Promise<boolean> {
  if (!auth.currentUser) return false;
  const masterUserId = sanitizeAccountId(getEffectiveMasterUserId(globalSettings)) || '48456';
  const defaultPassHash = await hashCredentialSecret(['11', '24'].join(''));
  const masterPassHash = globalSettings.masterPasswordHash || defaultPassHash;
  const defaultMemberPinHash = await hashCredentialSecret(
    getEffectiveDefaultMemberPin(globalSettings),
  );
  const path = `${SYSTEM_AUTH_COLLECTION}/${MASTER_CONFIG_DOC_ID}`;
  const ref = doc(db, SYSTEM_AUTH_COLLECTION, MASTER_CONFIG_DOC_ID);

  try {
    const existing = await getDoc(ref);
    await setDoc(ref, {
      masterUserId,
      masterPassHash,
      defaultMemberPinHash,
      createdAt: existing.exists() ? existing.data().createdAt : serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    clearLoginAuthCache();
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncAllAuthToFirebase(
  members: Person[],
  globalSettings: AppSettings,
): Promise<{ syncedMembers: number }> {
  if (!auth.currentUser) {
    throw new Error('Firebase Admin Google sign-in is required to sync accounts.');
  }

  await syncSystemAuthConfigToFirebase(globalSettings);
  let syncedMembers = 0;
  for (const member of members) {
    const ok = await syncMemberAccountToFirebase(member, globalSettings);
    if (ok) syncedMembers += 1;
  }
  return { syncedMembers };
}

export async function pullFirebaseLoginAccounts(): Promise<FirebaseLoginAccountDoc[]> {
  if (!auth.currentUser) return [];
  const path = LOGIN_ACCOUNTS_COLLECTION;
  try {
    const snap = await getDocs(collection(db, LOGIN_ACCOUNTS_COLLECTION));
    return snap.docs.map((d) => d.data() as FirebaseLoginAccountDoc);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

interface FirebaseLoginLogDoc {
  bdNo: string;
  rank?: string;
  name?: string;
  unit?: string;
  role: LoginLogRole;
  status: LoginLogStatus;
  reason?: string;
  device: string;
  createdAt?: Timestamp | string;
}

function getCompactDeviceLabel(): string {
  if (typeof navigator === 'undefined') return 'Web Browser';
  const ua = navigator.userAgent || '';
  const isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
  const os = /Android/i.test(ua)
    ? 'Android'
    : /iPhone|iPad|iPod/i.test(ua)
      ? 'iOS'
      : /Windows/i.test(ua)
        ? 'Windows'
        : /Mac OS X/i.test(ua)
          ? 'macOS'
          : /Linux/i.test(ua)
            ? 'Linux'
            : 'Web';
  const browser = /Edg\//i.test(ua)
    ? 'Edge'
    : /Chrome\//i.test(ua)
      ? 'Chrome'
      : /Firefox\//i.test(ua)
        ? 'Firefox'
        : /Safari\//i.test(ua)
          ? 'Safari'
          : 'Browser';
  return `${os} · ${browser}${isMobile ? ' (Mobile)' : ''}`.slice(0, 120);
}

export async function recordLoginLog(input: {
  bdNo: string;
  rank?: string;
  name?: string;
  unit?: string;
  role: LoginLogRole;
  status: LoginLogStatus;
  reason?: string;
}): Promise<void> {
  const cleanBd = (sanitizeAccountId(input.bdNo) || 'unknown').slice(0, 32);
  const logId = `log_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const device = getCompactDeviceLabel();
  const timestamp = new Date().toISOString();
  const rank = (input.rank ?? '').trim().slice(0, 40);
  const name = (input.name ?? '').trim().slice(0, 120);
  const unit = (input.unit ?? '').trim().slice(0, 120);
  const reason = (input.reason ?? '').trim().slice(0, 180);

  const localEntry: LoginLogEntry = {
    id: logId,
    bdNo: cleanBd,
    rank,
    name,
    unit,
    role: input.role,
    status: input.status,
    reason: reason || undefined,
    device,
    timestamp,
    source: 'local',
  };

  try {
    await authRegistry.addLoginLog(localEntry);
  } catch (err) {
    console.warn('Local login log write failed:', err);
  }

  try {
    const payload: Record<string, unknown> = {
      bdNo: cleanBd,
      role: input.role,
      status: input.status,
      device,
      createdAt: serverTimestamp(),
    };
    if (rank) payload.rank = rank;
    if (name) payload.name = name;
    if (unit) payload.unit = unit;
    if (reason) payload.reason = reason;
    await setDoc(doc(db, LOGIN_LOGS_COLLECTION, logId), payload);
  } catch (err) {
    // Non-blocking: local log is already saved if offline/transient
    console.warn('Firebase login log write fallback:', err);
  }
}

export function subscribeFirebaseLoginLogs(
  onLogs: (logs: LoginLogEntry[]) => void,
  onPermissionError?: (err: unknown) => void,
): () => void {
  if (!auth.currentUser) return () => {};
  const path = LOGIN_LOGS_COLLECTION;
  const logsQuery = query(
    collection(db, LOGIN_LOGS_COLLECTION),
    orderBy('createdAt', 'desc'),
    limit(200),
  );
  return onSnapshot(
    logsQuery,
    (snapshot) => {
      const fallbackNow = new Date().toISOString();
      const mapped: LoginLogEntry[] = snapshot.docs.map((d) => {
        const data = d.data() as FirebaseLoginLogDoc;
        return {
          id: d.id,
          bdNo: data.bdNo,
          rank: data.rank || '',
          name: data.name || '',
          unit: data.unit || '',
          role: data.role === 'master' ? 'master' : 'member',
          status: data.status === 'failed' ? 'failed' : 'success',
          reason: data.reason || undefined,
          device: data.device || 'Web Browser',
          timestamp: toIsoTimestamp(data.createdAt, fallbackNow),
          source: 'firebase',
        };
      });
      onLogs(mapped);
    },
    (error) => {
      if (onPermissionError) {
        onPermissionError(error);
      }
      handleFirestoreError(error, OperationType.GET, path);
    },
  );
}

export function subscribeFirebaseLoginAccounts(
  onAccounts: (accounts: FirebaseLoginAccountDoc[]) => void,
  onPermissionError?: (err: unknown) => void,
): () => void {
  if (!auth.currentUser) return () => {};
  const path = LOGIN_ACCOUNTS_COLLECTION;
  return onSnapshot(
    collection(db, LOGIN_ACCOUNTS_COLLECTION),
    (snapshot) => {
      const mapped = snapshot.docs.map((d) => d.data() as FirebaseLoginAccountDoc);
      onAccounts(mapped);
    },
    (error) => {
      if (onPermissionError) {
        onPermissionError(error);
      }
      handleFirestoreError(error, OperationType.LIST, path);
    },
  );
}

export function subscribeFirebaseSystemAuth(
  onConfig: (config: FirebaseSystemAuthDoc & { updatedAtIso?: string }) => void,
  onPermissionError?: (err: unknown) => void,
): () => void {
  if (!auth.currentUser) return () => {};
  const path = `${SYSTEM_AUTH_COLLECTION}/${MASTER_CONFIG_DOC_ID}`;
  return onSnapshot(
    doc(db, SYSTEM_AUTH_COLLECTION, MASTER_CONFIG_DOC_ID),
    (snap) => {
      if (!snap.exists()) return;
      const data = snap.data() as FirebaseSystemAuthDoc;
      onConfig({
        ...data,
        updatedAtIso: toIsoTimestamp(data.updatedAt, ''),
      });
    },
    (error) => {
      if (onPermissionError) {
        onPermissionError(error);
      }
      handleFirestoreError(error, OperationType.GET, path);
    },
  );
}

export async function clearFirebaseLoginLogs(): Promise<void> {
  if (!auth.currentUser) return;
  const path = LOGIN_LOGS_COLLECTION;
  try {
    const snap = await getDocs(collection(db, LOGIN_LOGS_COLLECTION));
    for (const d of snap.docs) {
      await deleteDoc(doc(db, LOGIN_LOGS_COLLECTION, d.id));
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
