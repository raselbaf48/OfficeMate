import {
  EmailAuthProvider,
  User,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  reauthenticateWithCredential,
  signInWithEmailAndPassword,
  signOut,
  updatePassword,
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
import { auth, db } from '../firebase';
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
  verifyMasterCredentials,
  verifyMemberLoginAsync,
} from '../utils/auth';

/**
 * OfficeMate per-user cloud auth.
 *
 * Every member has a personal Firebase Auth account
 * u<bdNo>@officemate-baf.app. There is NO separate cloud PIN screen: when
 * the portal User ID + PIN matches an Active User in User
 * Management/Member Database, the cloud session is established silently
 * with a deterministic password derived from BD No + PIN (see
 * deriveCloudPassword). No PIN/hash is ever written to Firestore. Cloud
 * data additionally requires an approved_users/{uid} document (Member-DB
 * members self-approve via rules), enforced by Firestore rules.
 */

const APPROVED_USERS_COLLECTION = 'approved_users';
const ACCESS_REQUESTS_COLLECTION = 'access_requests';
const MEMBERS_COLLECTION = 'members';
const LOGIN_LOGS_COLLECTION = 'loginLogs';
const APPROVED_CACHE_PREFIX = 'officemate_cloud_approved_v1__';

export type CloudRole = 'admin' | 'user';
export type CloudStatus = 'checking' | 'approved' | 'pending' | 'local' | 'none';

export interface CloudProfile {
  bdNo: string;
  name?: string;
  rank?: string;
  trade?: string;
  unit?: string;
}

export interface ApprovedUser {
  uid: string;
  bdNo: string;
  name: string;
  rank: string;
  trade: string;
  role: CloudRole;
  approvedAt: string;
  approvedBy: string;
}

export interface AccessRequest {
  uid: string;
  bdNo: string;
  name: string;
  rank: string;
  trade: string;
  status: 'pending';
  updatedAt: string;
}

export interface CloudApproval {
  status: 'approved' | 'pending' | 'none';
  user: User | null;
  approvedUser: ApprovedUser | null;
}

export interface SilentCloudSession {
  status: 'approved' | 'pending' | 'local';
  user: User | null;
  approvedUser: ApprovedUser | null;
}

export function cleanBdNo(raw: string): string {
  return (normalizeBdNo(raw) || raw.trim()).replace(/[^a-zA-Z0-9_-]/g, '');
}

export const cloudEmailForBd = (bd: string): string =>
  `u${cleanBdNo(bd).toLowerCase()}@officemate-baf.app`;

export function bdNoFromCloudEmail(email: string | null | undefined): string {
  const match = /^u([a-z0-9_-]+)@officemate-baf\.app$/i.exec((email || '').trim());
  return match ? match[1] : '';
}

export function subscribeCloudAuth(callback: (user: User | null) => void): () => void {
  return onAuthStateChanged(auth, callback);
}

export function getCurrentCloudUser(): User | null {
  return auth.currentUser;
}

export function isCloudApprovedCached(bdNo: string): boolean {
  try {
    return window.localStorage.getItem(`${APPROVED_CACHE_PREFIX}${cleanBdNo(bdNo)}`) === '1';
  } catch {
    return false;
  }
}

export function setCloudApprovedCache(bdNo: string, approved: boolean): void {
  try {
    const key = `${APPROVED_CACHE_PREFIX}${cleanBdNo(bdNo)}`;
    if (approved) window.localStorage.setItem(key, '1');
    else window.localStorage.removeItem(key);
  } catch {
    // Cache is only a first-paint hint; approval is always re-verified.
  }
}

// Last verified approval for the signed-in uid (login-log gating only).
let verifiedApproval: ApprovedUser | null = null;

function mapApprovedUser(uid: string, data: Record<string, unknown>): ApprovedUser {
  return {
    uid,
    bdNo: cleanBdNo(String(data.bdNo || '')),
    name: String(data.name || ''),
    rank: String(data.rank || ''),
    trade: String(data.trade || ''),
    role: data.role === 'admin' ? 'admin' : 'user',
    approvedAt: toIsoTimestamp(data.approvedAt as Timestamp | string | undefined, ''),
    approvedBy: String(data.approvedBy || ''),
  };
}

function mapAccessRequest(uid: string, data: Record<string, unknown>): AccessRequest {
  return {
    uid,
    bdNo: cleanBdNo(String(data.bdNo || '')),
    name: String(data.name || ''),
    rank: String(data.rank || ''),
    trade: String(data.trade || ''),
    status: 'pending',
    updatedAt: toIsoTimestamp(data.updatedAt as Timestamp | string | undefined, ''),
  };
}

function toIsoTimestamp(value: Timestamp | string | undefined, fallbackIso: string): string {
  if (!value) return fallbackIso;
  if (typeof value === 'string') return value;
  if (typeof (value as Timestamp).toDate === 'function') {
    return (value as Timestamp).toDate().toISOString();
  }
  return fallbackIso;
}

/** Read own approved_users doc. Throws on network/permission errors. */
export async function checkApproval(user?: User | null): Promise<ApprovedUser | null> {
  const current = user ?? auth.currentUser;
  if (!current) {
    verifiedApproval = null;
    return null;
  }
  const snap = await getDoc(doc(db, APPROVED_USERS_COLLECTION, current.uid));
  const bdNo = bdNoFromCloudEmail(current.email);
  if (!snap.exists()) {
    verifiedApproval = null;
    if (bdNo) setCloudApprovedCache(bdNo, false);
    return null;
  }
  const approvedUser = mapApprovedUser(current.uid, snap.data() as Record<string, unknown>);
  verifiedApproval = approvedUser;
  if (approvedUser.bdNo) setCloudApprovedCache(approvedUser.bdNo, true);
  return approvedUser;
}

export async function ensureAccessRequest(user: User, profile: CloudProfile): Promise<void> {
  const bdNo = cleanBdNo(profile.bdNo) || bdNoFromCloudEmail(user.email);
  if (!bdNo) return;
  const payload: Record<string, unknown> = {
    uid: user.uid,
    bdNo,
    status: 'pending',
    updatedAt: new Date().toISOString(),
  };
  // Only write profile fields we actually know, so a refresh with a partial
  // profile never blanks the name/rank/trade already on the request.
  if (profile.name?.trim()) payload.name = profile.name.trim().slice(0, 120);
  if (profile.rank?.trim()) payload.rank = profile.rank.trim().slice(0, 40);
  if (profile.trade?.trim()) payload.trade = profile.trade.trim().slice(0, 80);
  await setDoc(doc(db, ACCESS_REQUESTS_COLLECTION, user.uid), payload, { merge: true });
}

async function approvalFor(user: User, profile?: CloudProfile): Promise<CloudApproval> {
  const approvedUser = await checkApproval(user);
  if (approvedUser) return { status: 'approved', user, approvedUser };
  // Members the Master already added to the Member Database are trusted:
  // Firestore rules let them self-approve (role user) when a members/{bdNo}
  // profile exists and the account email matches that BD No. No separate
  // approval step for them; only unknown BD Nos wait in the queue.
  const bdNo = cleanBdNo(profile?.bdNo || '') || bdNoFromCloudEmail(user.email);
  if (bdNo && bdNoFromCloudEmail(user.email) === bdNo) {
    try {
      await setDoc(doc(db, APPROVED_USERS_COLLECTION, user.uid), {
        uid: user.uid,
        bdNo,
        name: (profile?.name || '').trim().slice(0, 120),
        rank: (profile?.rank || '').trim().slice(0, 40),
        trade: (profile?.trade || '').trim().slice(0, 80),
        role: 'user',
        approvedAt: new Date().toISOString(),
        approvedBy: 'member-db',
      });
      const selfApproved = await checkApproval(user);
      if (selfApproved) {
        try {
          await deleteDoc(doc(db, ACCESS_REQUESTS_COLLECTION, user.uid));
        } catch {
          // Stale request cleanup is best-effort.
        }
        return { status: 'approved', user, approvedUser: selfApproved };
      }
    } catch {
      // Not in Member Database (or rules not updated yet) — queue below.
    }
  }
  if (profile) {
    try {
      await ensureAccessRequest(user, profile);
    } catch {
      // Still pending from the user's point of view; admin queue refresh
      // happens on the next sign-in / re-check.
    }
  }
  return { status: 'pending', user, approvedUser: null };
}

/**
 * Deterministic cloud password from BD No + portal PIN, so a matching
 * User ID + PIN login can establish the cloud session with no separate
 * screen. SHA-256 hex of `officemate-cloud-v1:${bdNo}:${pin}`, first 40
 * chars. The PIN and the derived value are never stored or logged.
 */
export async function deriveCloudPassword(bdNo: string, pin: string): Promise<string> {
  const input = `officemate-cloud-v1:${cleanBdNo(bdNo)}:${pin.trim()}`;
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, 40);
}

function authErrorCode(err: unknown): string {
  return String((err as { code?: string })?.code || '');
}

function isCredentialError(err: unknown): boolean {
  const code = authErrorCode(err);
  return (
    code.includes('invalid-credential') ||
    code.includes('wrong-password') ||
    code.includes('user-not-found')
  );
}

export async function registerCloudAccount(
  profile: CloudProfile,
  pin: string,
): Promise<CloudApproval> {
  const cred = await createUserWithEmailAndPassword(
    auth,
    cloudEmailForBd(profile.bdNo),
    await deriveCloudPassword(profile.bdNo, pin),
  );
  return approvalFor(cred.user, profile);
}

export async function signInCloudAccount(
  profile: CloudProfile,
  pin: string,
): Promise<CloudApproval> {
  const email = cloudEmailForBd(profile.bdNo);
  try {
    const cred = await signInWithEmailAndPassword(
      auth,
      email,
      await deriveCloudPassword(profile.bdNo, pin),
    );
    return approvalFor(cred.user, profile);
  } catch (err) {
    // Legacy account created via the old cloud PIN screen used the raw PIN
    // as its password; fall back to it when the derived sign-in fails.
    if (isCredentialError(err) && pin.trim().length >= 6) {
      const cred = await signInWithEmailAndPassword(auth, email, pin.trim());
      return approvalFor(cred.user, profile);
    }
    throw err;
  }
}

/** Register, or sign in if the cloud account already exists. */
export async function ensureCloudAccount(
  profile: CloudProfile,
  pin: string,
): Promise<CloudApproval & { created: boolean }> {
  try {
    const result = await registerCloudAccount(profile, pin);
    return { ...result, created: true };
  } catch (err) {
    if (authErrorCode(err).includes('email-already-in-use')) {
      const result = await signInCloudAccount(profile, pin);
      return { ...result, created: false };
    }
    throw err;
  }
}

/**
 * Silent cloud session after a successful portal login (User ID + PIN
 * matched an Active User). Never throws and never needs UI:
 * - an existing session for the same BD No is kept as-is (in particular
 *   the persisted admin 48456 session is never disturbed);
 * - otherwise sign in with the derived password, creating the account on
 *   first use, with a raw-PIN fallback for legacy gate accounts;
 * - Member-DB members auto-approve via approvalFor(); unknown BD Nos
 *   land in the access-request queue as pending;
 * - any failure (offline, legacy password mismatch) returns 'local' and
 *   the app simply continues local-only.
 */
export async function ensureSilentCloudSession(
  profile: CloudProfile,
  pin: string,
): Promise<SilentCloudSession> {
  const bdNo = cleanBdNo(profile.bdNo);
  const cleanPin = pin.trim();
  if (!bdNo || !cleanPin) return { status: 'local', user: null, approvedUser: null };
  try {
    const current = auth.currentUser;
    if (current && bdNoFromCloudEmail(current.email) === bdNo) {
      const approval = await approvalFor(current, profile);
      return {
        status: approval.status === 'approved' ? 'approved' : 'pending',
        user: approval.user,
        approvedUser: approval.approvedUser,
      };
    }

    // An existing approved admin session (e.g. Master 48456 persisted on
    // this device) is never replaced by a member silent login; that member
    // simply continues local-only until the admin session is signed out.
    const existing = auth.currentUser;
    if (existing && bdNoFromCloudEmail(existing.email) !== bdNo) {
      try {
        const existingApproval = await checkApproval(existing);
        if (existingApproval?.role === 'admin') {
          return { status: 'local', user: existing, approvedUser: null };
        }
      } catch {
        // Unverifiable existing session — proceed with sign-in below.
      }
    }

    const email = cloudEmailForBd(bdNo);
    const derived = await deriveCloudPassword(bdNo, cleanPin);
    let user: User;
    try {
      user = (await signInWithEmailAndPassword(auth, email, derived)).user;
    } catch (signInErr) {
      if (!isCredentialError(signInErr)) throw signInErr;
      try {
        user = (await createUserWithEmailAndPassword(auth, email, derived)).user;
      } catch (createErr) {
        // Account already exists with a different password — a legacy
        // account from the old cloud PIN screen (raw PIN), or the admin
        // account whose cloud PIN was chosen separately. Try the raw PIN.
        if (
          authErrorCode(createErr).includes('email-already-in-use') &&
          cleanPin.length >= 6
        ) {
          user = (await signInWithEmailAndPassword(auth, email, cleanPin)).user;
        } else {
          throw createErr;
        }
      }
    }
    const approval = await approvalFor(user, profile);
    return {
      status: approval.status === 'approved' ? 'approved' : 'pending',
      user: approval.user,
      approvedUser: approval.approvedUser,
    };
  } catch {
    return { status: 'local', user: auth.currentUser, approvedUser: null };
  }
}

/**
 * Re-check the current Firebase session against an expected BD No.
 * A session for a different BD No is signed out (one cloud account per
 * device session), and a pending account refreshes its access request.
 */
export async function refreshCloudApproval(profile?: CloudProfile): Promise<CloudApproval> {
  const current = auth.currentUser;
  if (!current) return { status: 'none', user: null, approvedUser: null };
  if (profile?.bdNo && bdNoFromCloudEmail(current.email) !== cleanBdNo(profile.bdNo)) {
    await signOutCloud();
    return { status: 'none', user: null, approvedUser: null };
  }
  return approvalFor(current, profile);
}

export async function signOutCloud(): Promise<void> {
  verifiedApproval = null;
  try {
    await signOut(auth);
  } catch {
    // Signing out must never block local logout.
  }
}

export async function changeCloudPin(currentPin: string, newPin: string): Promise<void> {
  const current = auth.currentUser;
  if (!current?.email) throw new Error('Cloud account is not signed in.');
  const bdNo = bdNoFromCloudEmail(current.email);
  // Reauthenticate with the derived password; legacy gate accounts used
  // the raw PIN, so fall back to that. The new password is always the
  // derived value for the new PIN, keeping silent login in step.
  try {
    const credential = EmailAuthProvider.credential(
      current.email,
      await deriveCloudPassword(bdNo, currentPin),
    );
    await reauthenticateWithCredential(current, credential);
  } catch (err) {
    if (isCredentialError(err) && currentPin.trim().length >= 6) {
      const credential = EmailAuthProvider.credential(current.email, currentPin.trim());
      await reauthenticateWithCredential(current, credential);
    } else {
      throw err;
    }
  }
  await updatePassword(current, await deriveCloudPassword(bdNo, newPin));
}

export function cloudAuthErrorMessage(err: unknown): string {
  const code = String((err as { code?: string })?.code || '');
  if (code.includes('email-already-in-use')) {
    return 'এই BD No-র cloud account আগেই তৈরি আছে — "আগে PIN বসানো আছে" দিয়ে login করো। PIN ভুলে গেলে admin-কে বলো।';
  }
  if (
    code.includes('invalid-credential') ||
    code.includes('wrong-password') ||
    code.includes('user-not-found')
  ) {
    return 'PIN ভুল, অথবা cloud account এখনো তৈরি হয়নি। প্রথমবার হলে "প্রথমবার / নতুন PIN" বেছে নাও।';
  }
  if (code.includes('weak-password')) return 'PIN কমপক্ষে ৬ অক্ষরের হতে হবে।';
  if (code.includes('too-many-requests')) {
    return 'অনেকবার চেষ্টা হয়েছে, কিছুক্ষণ পরে আবার চেষ্টা করো।';
  }
  if (code.includes('network-request-failed') || code.includes('unavailable')) {
    return 'Internet connection পাওয়া যাচ্ছে না। Connection check করে আবার চেষ্টা করো।';
  }
  if (code.includes('operation-not-allowed')) {
    return 'Cloud sign-in এখনো চালু হয়নি। Admin-কে জানাও।';
  }
  return 'Cloud login হয়নি। Internet check করে আবার চেষ্টা করো।';
}

export function subscribeAccessRequests(
  onRequests: (requests: AccessRequest[]) => void,
  onError?: (err: unknown) => void,
): () => void {
  return onSnapshot(
    collection(db, ACCESS_REQUESTS_COLLECTION),
    (snapshot) => {
      const mapped = snapshot.docs
        .map((d) => mapAccessRequest(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      onRequests(mapped);
    },
    (error) => onError?.(error),
  );
}

export function subscribeApprovedUsers(
  onUsers: (users: ApprovedUser[]) => void,
  onError?: (err: unknown) => void,
): () => void {
  return onSnapshot(
    collection(db, APPROVED_USERS_COLLECTION),
    (snapshot) => {
      const mapped = snapshot.docs
        .map((d) => mapApprovedUser(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => a.bdNo.localeCompare(b.bdNo));
      onUsers(mapped);
    },
    (error) => onError?.(error),
  );
}

export async function approveAccessRequest(
  request: AccessRequest,
  role: CloudRole,
  approvedBy: string,
  person?: Person,
): Promise<ApprovedUser> {
  const approvedUser: ApprovedUser = {
    uid: request.uid,
    bdNo: cleanBdNo(request.bdNo),
    name: (person?.name || request.name || '').trim().slice(0, 120),
    rank: (person?.rank || request.rank || '').trim().slice(0, 40),
    trade: (person?.trade || request.trade || '').trim().slice(0, 80),
    role,
    approvedAt: new Date().toISOString(),
    approvedBy: cleanBdNo(approvedBy) || approvedBy.trim(),
  };
  await setDoc(doc(db, APPROVED_USERS_COLLECTION, request.uid), { ...approvedUser });
  if (person) {
    await syncMemberProfile(person);
  } else {
    await syncMemberProfile({
      id: `person-${approvedUser.bdNo}`,
      bd_no: approvedUser.bdNo,
      rank: approvedUser.rank,
      name: approvedUser.name,
      trade: approvedUser.trade,
      unit: '',
      createdAt: approvedUser.approvedAt,
      updatedAt: approvedUser.approvedAt,
    });
  }
  await deleteDoc(doc(db, ACCESS_REQUESTS_COLLECTION, request.uid));
  return approvedUser;
}

export async function rejectAccessRequest(request: AccessRequest): Promise<void> {
  await deleteDoc(doc(db, ACCESS_REQUESTS_COLLECTION, request.uid));
}

export async function setApprovedUserRole(uid: string, role: CloudRole): Promise<void> {
  await updateDoc(doc(db, APPROVED_USERS_COLLECTION, uid), { role });
}

export async function removeApprovedUser(uid: string, bdNo?: string): Promise<void> {
  await deleteDoc(doc(db, APPROVED_USERS_COLLECTION, uid));
  if (bdNo) setCloudApprovedCache(bdNo, false);
}

/** Profile-only member sync (admin write per rules). Never carries secrets. */
export async function syncMemberProfile(person: Person): Promise<boolean> {
  const bdNo = cleanBdNo(person.bd_no);
  if (!bdNo || !person.name.trim()) return false;
  const payload: Record<string, unknown> = {
    bdNo,
    name: person.name.trim().slice(0, 120),
    rank: (person.rank || '').trim().slice(0, 40),
    trade: (person.trade || '').trim().slice(0, 80),
    unit: (person.unit || '').trim().slice(0, 120),
    disabled: Boolean(person.loginDisabled),
    deleted: false,
    updatedAt: new Date().toISOString(),
  };
  if (person.name_bn?.trim()) payload.nameBn = person.name_bn.trim().slice(0, 120);
  if (person.phone?.trim()) payload.phone = person.phone.trim().slice(0, 40);
  if (person.living_status?.trim()) payload.livingStatus = person.living_status.trim().slice(0, 20);
  if (person.permanent_district?.trim()) {
    payload.permanentDistrict = person.permanent_district.trim().slice(0, 80);
  }
  if (person.permanent_district_bn?.trim()) {
    payload.permanentDistrictBn = person.permanent_district_bn.trim().slice(0, 80);
  }
  await setDoc(doc(db, MEMBERS_COLLECTION, bdNo), payload);
  return true;
}

export interface CloudMemberProfile {
  bdNo: string;
  name: string;
  rank: string;
  trade: string;
  unit: string;
  nameBn?: string;
  phone?: string;
  livingStatus?: string;
  permanentDistrict?: string;
  permanentDistrictBn?: string;
  disabled: boolean;
  deleted: boolean;
  updatedAt: string;
}

/** All cloud member profiles (admin merge source). No secrets exist there. */
export async function fetchCloudMembers(): Promise<CloudMemberProfile[]> {
  const snap = await getDocs(collection(db, MEMBERS_COLLECTION));
  const out: CloudMemberProfile[] = [];
  snap.forEach((d) => {
    const v = d.data() as Record<string, unknown>;
    const bdNo = cleanBdNo(String(v.bdNo || d.id));
    if (!bdNo) return;
    out.push({
      bdNo,
      name: String(v.name || ''),
      rank: String(v.rank || ''),
      trade: String(v.trade || ''),
      unit: String(v.unit || ''),
      nameBn: v.nameBn ? String(v.nameBn) : undefined,
      phone: v.phone ? String(v.phone) : undefined,
      livingStatus: v.livingStatus ? String(v.livingStatus) : undefined,
      permanentDistrict: v.permanentDistrict ? String(v.permanentDistrict) : undefined,
      permanentDistrictBn: v.permanentDistrictBn ? String(v.permanentDistrictBn) : undefined,
      disabled: v.disabled === true,
      deleted: v.deleted === true,
      updatedAt: String(v.updatedAt || ''),
    });
  });
  return out;
}

/**
 * Tombstone instead of hard delete, so another Master device's stale
 * mirror cannot resurrect a deleted member. Rules also block
 * self-approval for deleted/disabled profiles.
 */
export async function deleteMemberProfile(bdNo: string): Promise<void> {
  const clean = cleanBdNo(bdNo);
  if (!clean) return;
  await setDoc(doc(db, MEMBERS_COLLECTION, clean), {
    bdNo: clean,
    name: '',
    rank: '',
    trade: '',
    unit: '',
    disabled: true,
    deleted: true,
    updatedAt: new Date().toISOString(),
  });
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

/**
 * Login audit. Always recorded locally; written to Firestore only when the
 * current cloud session is approved (rules require it). Failures are silent.
 */
export async function recordLoginLog(input: {
  bdNo: string;
  rank?: string;
  name?: string;
  unit?: string;
  role: LoginLogRole;
  status: LoginLogStatus;
  reason?: string;
}): Promise<void> {
  const bdNo = (cleanBdNo(input.bdNo) || 'unknown').slice(0, 32);
  const logId = `log_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const device = getCompactDeviceLabel();
  const timestamp = new Date().toISOString();
  const rank = (input.rank ?? '').trim().slice(0, 40);
  const name = (input.name ?? '').trim().slice(0, 120);
  const unit = (input.unit ?? '').trim().slice(0, 120);
  const reason = (input.reason ?? '').trim().slice(0, 180);

  try {
    await authRegistry.addLoginLog({
      id: logId,
      bdNo,
      rank,
      name,
      unit,
      role: input.role,
      status: input.status,
      reason: reason || undefined,
      device,
      timestamp,
      source: 'local',
    });
  } catch {
    // Local audit is best-effort.
  }

  try {
    const current = auth.currentUser;
    if (!current) return;
    const approvedUser =
      verifiedApproval?.uid === current.uid ? verifiedApproval : await checkApproval(current);
    if (!approvedUser) return;
    if (approvedUser.role !== 'admin' && approvedUser.bdNo !== bdNo) return;
    const payload: Record<string, unknown> = {
      bdNo,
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
  } catch {
    // Cloud audit is best-effort; the local entry already exists.
  }
}

interface LoginLogDoc {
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

export function subscribeLoginLogs(
  onLogs: (logs: LoginLogEntry[]) => void,
  onError?: (err: unknown) => void,
): () => void {
  const logsQuery = query(
    collection(db, LOGIN_LOGS_COLLECTION),
    orderBy('createdAt', 'desc'),
    limit(200),
  );
  return onSnapshot(
    logsQuery,
    (snapshot) => {
      const fallbackNow = new Date().toISOString();
      onLogs(
        snapshot.docs.map((d) => {
          const data = d.data() as LoginLogDoc;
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
          } satisfies LoginLogEntry;
        }),
      );
    },
    (error) => onError?.(error),
  );
}

export async function clearCloudLoginLogs(): Promise<void> {
  const snap = await getDocs(collection(db, LOGIN_LOGS_COLLECTION));
  for (const d of snap.docs) {
    await deleteDoc(doc(db, LOGIN_LOGS_COLLECTION, d.id));
  }
}

/** Master ID/PIN verification is local-only (device registry hash). */
export async function verifyMasterLoginLocally(
  userIdInput: string,
  passwordInput: string,
  globalSettings: AppSettings,
): Promise<boolean> {
  return verifyMasterCredentials(userIdInput, passwordInput, globalSettings);
}

export type LocalLoginCheckResult =
  | { ok: true; person: Person; isMaster?: boolean; source?: 'cloud' | 'local' }
  | { ok: false; error: string };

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
 * Portal login check. Local registry first (existing PINs keep working);
 * on an explicit login attempt (checkCloud) a member whose local request is
 * still pending — or who has no local record on this device — can log in
 * with their cloud PIN once an admin has approved their cloud account.
 */
export async function verifyUserLoginLocally(
  userIdInput: string,
  pinInput: string,
  localMembers: Person[],
  globalSettings: AppSettings,
  options?: { signupRequests?: SignupRequest[]; checkCloud?: boolean },
): Promise<LocalLoginCheckResult> {
  const bdNo = cleanBdNo(userIdInput);
  if (!bdNo || bdNo.length < 2) {
    return { ok: false, error: 'Please enter a valid BD No as User ID.' };
  }
  const pin = pinInput.trim();
  if (!pin) return { ok: false, error: 'Please enter your Login PIN.' };

  if (await verifyMasterLoginLocally(bdNo, pin, globalSettings)) {
    return {
      ok: true,
      isMaster: true,
      person: buildMasterSessionPerson(bdNo, globalSettings),
      source: 'local',
    };
  }

  const localMatch = findPersonByBdNo(localMembers, bdNo);
  const localRes = await verifyMemberLoginAsync(bdNo, pin, localMembers, globalSettings);
  if (localRes.ok) return { ...localRes, isMaster: false, source: 'local' };

  const localReq = options?.signupRequests?.find((r) => cleanBdNo(r.bdNo) === bdNo);
  const cloudEligible =
    !localMatch?.loginDisabled &&
    (localReq?.status === 'pending' ||
      localReq?.status === 'rejected' ||
      !localMatch ||
      localMatch.loginPinHash === 'cloud-only');

  if (options?.checkCloud && cloudEligible && pin.length >= 4) {
    try {
      const profile: CloudProfile = {
        bdNo,
        name: localReq?.name || localMatch?.name || '',
        rank: localReq?.rank || localMatch?.rank || '',
        trade: localReq?.trade || localMatch?.trade || '',
        unit: localReq?.unit || localMatch?.unit || globalSettings.defaultUnit,
      };
      const approval = await signInCloudAccount(profile, pin);
      if (approval.status === 'approved' && approval.approvedUser) {
        const now = new Date().toISOString();
        const person: Person = localMatch
          ? {
              ...localMatch,
              bd_no: bdNo,
              rank: approval.approvedUser.rank || localMatch.rank,
              name: approval.approvedUser.name || localMatch.name,
              trade: approval.approvedUser.trade || localMatch.trade,
              unit: localReq?.unit || localMatch.unit || globalSettings.defaultUnit,
              loginDisabled: false,
              updatedAt: now,
            }
          : {
              id: `person-${bdNo}`,
              bd_no: bdNo,
              rank: approval.approvedUser.rank || localReq?.rank || '',
              name: approval.approvedUser.name || localReq?.name || '',
              name_bn: localReq?.nameBn,
              trade: approval.approvedUser.trade || localReq?.trade || '',
              unit: localReq?.unit || globalSettings.defaultUnit,
              phone: '',
              notes: 'Approved via cloud account',
              loginPinHash: localReq?.pinHash || 'cloud-only',
              loginDisabled: false,
              createdAt: localReq?.createdAt || now,
              updatedAt: now,
            };
        return { ok: true, person, isMaster: false, source: 'cloud' };
      }
      // Signed in but not approved yet — do not leave a pending session
      // behind on the login portal.
      await signOutCloud();
    } catch {
      // Wrong cloud PIN / offline: fall through to the local message.
    }
  }

  if (localReq?.status === 'pending') {
    return {
      ok: false,
      error: `BD/${bdNo} is pending Master Admin approval. You can log in once approved.`,
    };
  }
  if (localReq?.status === 'rejected') {
    return {
      ok: false,
      error: `Registration request for BD/${bdNo} was declined by Master Control.`,
    };
  }
  return localRes;
}
