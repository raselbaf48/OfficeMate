import { AppSettings, Person } from '../types/models';
import { findPersonByBdNo, normalizeBdNo } from './airmenDatabase';

export const DEFAULT_MASTER_USER_ID = '48456';
const DEFAULT_MASTER_SALT = 'om-mc-v1';
const DEFAULT_MEMBER_FALLBACK_PIN = '1124';

function fnv1aHex(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `fnv:${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

export async function hashCredentialSecret(secret: string): Promise<string> {
  const material = `${DEFAULT_MASTER_SALT}:${secret.trim()}`;
  if (typeof window !== 'undefined' && window.crypto?.subtle) {
    try {
      const encoded = new TextEncoder().encode(material);
      const digest = await window.crypto.subtle.digest('SHA-256', encoded);
      const bytes = Array.from(new Uint8Array(digest));
      return `sha256:${bytes.map((b) => b.toString(16).padStart(2, '0')).join('')}`;
    } catch {
      // Fallback below when subtle crypto is unavailable in non-secure contexts
    }
  }
  return fnv1aHex(material);
}

let cachedDefaultPassHashes: Promise<string[]> | null = null;
function getDefaultPassHashes(): Promise<string[]> {
  if (!cachedDefaultPassHashes) {
    const defaultPin = ['11', '24'].join('');
    cachedDefaultPassHashes = Promise.all([
      hashCredentialSecret(defaultPin),
      Promise.resolve(fnv1aHex(`${DEFAULT_MASTER_SALT}:${defaultPin}`)),
    ]);
  }
  return cachedDefaultPassHashes;
}

export function getEffectiveMasterUserId(settings: AppSettings): string {
  return (settings.masterUserId ?? '').trim() || DEFAULT_MASTER_USER_ID;
}

export function getEffectiveDefaultMemberPin(settings: AppSettings): string {
  return (settings.defaultMemberPin ?? '').trim() || DEFAULT_MEMBER_FALLBACK_PIN;
}

export async function secretMatchesStoredHash(
  secret: string,
  storedHash: string,
): Promise<boolean> {
  const clean = secret.trim();
  if (!clean || !storedHash) return false;
  const candidateHash = await hashCredentialSecret(clean);
  if (candidateHash === storedHash) return true;
  const fnvCandidate = fnv1aHex(`${DEFAULT_MASTER_SALT}:${clean}`);
  return fnvCandidate === storedHash;
}

export async function verifyMasterCredentials(
  userIdInput: string,
  passwordInput: string,
  settings: AppSettings,
): Promise<boolean> {
  const cleanUser = normalizeBdNo(userIdInput) || userIdInput.trim();
  const expectedUser = getEffectiveMasterUserId(settings);
  if (!cleanUser || cleanUser.toLowerCase() !== expectedUser.toLowerCase()) {
    return false;
  }

  const trimmedPass = passwordInput.trim();
  if (!trimmedPass) return false;

  if (settings.masterPasswordHash) {
    return secretMatchesStoredHash(trimmedPass, settings.masterPasswordHash);
  }

  const candidateHash = await hashCredentialSecret(trimmedPass);
  const defaults = await getDefaultPassHashes();
  return defaults.includes(candidateHash);
}

export type MemberLoginResult =
  | { ok: true; person: Person }
  | { ok: false; error: string };

export function verifyMemberLogin(
  userIdInput: string,
  pinInput: string,
  personnel: Person[],
  settings: AppSettings,
): MemberLoginResult {
  const cleanBd = normalizeBdNo(userIdInput);
  if (!cleanBd) {
    return { ok: false, error: 'Please enter a valid BD No as User ID.' };
  }

  const person = findPersonByBdNo(personnel, cleanBd);
  if (!person) {
    return {
      ok: false,
      error: `BD No "${cleanBd}" was not found in the Member Database.`,
    };
  }

  if (person.loginDisabled) {
    return {
      ok: false,
      error: `Access for BD/${person.bd_no} is currently disabled by Master Control.`,
    };
  }

  const trimmedPin = pinInput.trim();
  if (!trimmedPin) {
    return { ok: false, error: 'Please enter your Login PIN.' };
  }

  const expectedPin =
    (person.loginPin ?? '').trim() || getEffectiveDefaultMemberPin(settings);
  if (trimmedPin !== expectedPin) {
    return { ok: false, error: 'Incorrect PIN for this BD No. Please try again.' };
  }

  return { ok: true, person };
}

export async function verifyMemberLoginAsync(
  userIdInput: string,
  pinInput: string,
  personnel: Person[],
  settings: AppSettings,
): Promise<MemberLoginResult> {
  const cleanBd = normalizeBdNo(userIdInput);
  if (!cleanBd) {
    return { ok: false, error: 'Please enter a valid BD No as User ID.' };
  }

  const person = findPersonByBdNo(personnel, cleanBd);
  if (!person) {
    return {
      ok: false,
      error: `BD No "${cleanBd}" was not found in the Member Database.`,
    };
  }

  if (person.loginDisabled) {
    return {
      ok: false,
      error: `Access for BD/${person.bd_no} is currently disabled by Master Control.`,
    };
  }

  const trimmedPin = pinInput.trim();
  if (!trimmedPin) {
    return { ok: false, error: 'Please enter your Login PIN.' };
  }

  if ((person.loginPin ?? '').trim()) {
    if (trimmedPin !== person.loginPin!.trim()) {
      return { ok: false, error: 'Incorrect PIN for this BD No. Please try again.' };
    }
    return { ok: true, person };
  }

  if (person.loginPinHash) {
    const matched = await secretMatchesStoredHash(trimmedPin, person.loginPinHash);
    if (!matched) {
      return { ok: false, error: 'Incorrect PIN for this BD No. Please try again.' };
    }
    return { ok: true, person };
  }

  const expectedPin = getEffectiveDefaultMemberPin(settings);
  if (trimmedPin !== expectedPin) {
    return { ok: false, error: 'Incorrect PIN for this BD No. Please try again.' };
  }

  return { ok: true, person };
}
