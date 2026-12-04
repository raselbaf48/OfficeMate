import {
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import { auth } from '../firebase';
import type { UserFirebaseConfig } from './userFirebase';

/**
 * One-tap auto-provisioning of a member's OWN Firebase project.
 *
 * The member signs in with their Google account (the app's OAuth client
 * already has the cloud-platform + firebase scopes published). Using
 * that access token the app then:
 *   1. creates a Firebase project in the member's account,
 *   2. enables the Firebase + Firestore APIs,
 *   3. adds Firebase to the project,
 *   4. creates a Firestore database (production mode),
 *   5. registers a web app and reads its firebaseConfig,
 *   6. publishes permissive single-user Firestore rules.
 *
 * If any step fails, the wizard reports the step in plain words and the
 * member can retry or fall back to the manual config paste.
 */

export interface ProvisionStep {
  id: string;
  label: string;
}

export const PROVISION_STEPS: ProvisionStep[] = [
  { id: 'signin', label: 'Signing in with your Google account' },
  { id: 'project', label: 'Creating your Firebase project' },
  { id: 'services', label: 'Enabling Firebase services' },
  { id: 'firebase', label: 'Adding Firebase to the project' },
  { id: 'database', label: 'Creating your database' },
  { id: 'webapp', label: 'Registering the OfficeMate web app' },
  { id: 'rules', label: 'Setting your database rules' },
];

export const USER_FIRESTORE_RULES = `rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /{document=**} {
      allow read, write: if true;
    }
  }
}`;

const SCOPES = [
  'https://www.googleapis.com/auth/cloud-platform',
  'https://www.googleapis.com/auth/firebase',
];

async function api(
  token: string,
  method: 'GET' | 'POST' | 'PATCH',
  url: string,
  body?: unknown,
): Promise<Record<string, unknown>> {
  const res = await fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json: Record<string, unknown> = {};
  try {
    json = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    json = {};
  }
  if (!res.ok) {
    const err = (json.error as Record<string, unknown> | undefined) ?? {};
    const message =
      (typeof err.message === 'string' && err.message) ||
      `Google returned ${res.status}.`;
    const error = new Error(message) as Error & { status?: number };
    error.status = res.status;
    throw error;
  }
  return json;
}

function friendlyError(stepLabel: string, err: unknown): Error {
  const raw = err instanceof Error ? err.message : String(err);
  const status = (err as { status?: number } | null)?.status;
  let hint = '';
  if (status === 403) {
    hint =
      ' Google refused this step — the signed-in account may not be allowed to create projects, or the permission has not taken effect yet. Wait a minute and try again, or use the manual setup.';
  } else if (status === 409) {
    hint = ' This usually means the project already exists or the name was taken. Try again — a new project ID is generated each time.';
  } else if (status === 429) {
    hint = ' Google is rate-limiting project creation for this account right now. Wait a few minutes and try again, or use the manual setup.';
  } else if (/unverified/i.test(raw)) {
    hint = ' On the Google sign-in screen, click "Advanced" and then "Go to OfficeMate (unsafe)" to continue.';
  }
  return new Error(`${stepLabel} failed: ${raw}${hint}`);
}

async function waitForOperation(
  token: string,
  serviceBase: string,
  operationName: string,
  timeoutMs = 150000,
): Promise<void> {
  const started = Date.now();
  for (;;) {
    const op = await api(token, 'GET', `${serviceBase}/${operationName}`);
    if (op.done === true) {
      if (op.error) {
        const e = op.error as Record<string, unknown>;
        throw new Error(
          typeof e.message === 'string' ? e.message : 'The operation failed.',
        );
      }
      return;
    }
    if (Date.now() - started > timeoutMs) {
      throw new Error('Google took too long to finish this step. Please try again.');
    }
    await new Promise((r) => setTimeout(r, 3000));
  }
}

async function withRetries<T>(
  fn: () => Promise<T>,
  attempts = 3,
  delayMs = 6000,
): Promise<T> {
  let last: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn();
    } catch (err) {
      last = err;
      const status = (err as { status?: number } | null)?.status;
      if (status !== 403 && status !== 404 && status !== 409 && status !== 500) {
        throw err;
      }
      if (i < attempts - 1) await new Promise((r) => setTimeout(r, delayMs));
    }
  }
  throw last;
}

export interface ProvisionResult {
  projectId: string;
  config: UserFirebaseConfig;
  ownerEmail: string;
}

/**
 * Run the full provisioning flow. Calls onStep(stepId) as each step
 * starts, and resolves with the new project's config.
 */
export async function provisionUserFirebase(
  projectId: string,
  onStep: (stepId: string) => void,
): Promise<ProvisionResult> {
  // Step 1 — Google sign-in with the provisioning scopes.
  onStep('signin');
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  SCOPES.forEach((s) => provider.addScope(s));
  let token: string;
  let ownerEmail = '';
  try {
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    token = credential?.accessToken ?? '';
    ownerEmail = result.user.email ?? '';
    if (!token) {
      throw new Error('Google did not return an access token. Try again.');
    }
  } catch (err) {
    throw friendlyError('Google sign-in', err);
  }

  try {
    // Step 2 — create the project.
    onStep('project');
    let opName = '';
    try {
      const op = await api(token, 'POST', 'https://cloudresourcemanager.googleapis.com/v1/projects', {
        projectId,
        name: `OfficeMate ${projectId}`,
      });
      opName = String(op.name ?? '');
      await waitForOperation(token, 'https://cloudresourcemanager.googleapis.com/v1', opName);
    } catch (err) {
      throw friendlyError('Creating your Firebase project', err);
    }

    // Step 3 — enable the needed APIs.
    onStep('services');
    try {
      const op = await api(
        token,
        'POST',
        `https://serviceusage.googleapis.com/v1/projects/${projectId}/services:batchEnable`,
        {
          serviceIds: [
            'firebase.googleapis.com',
            'firestore.googleapis.com',
            'serviceusage.googleapis.com',
            'cloudresourcemanager.googleapis.com',
          ],
        },
      );
      opName = String(op.name ?? '');
      await waitForOperation(token, 'https://serviceusage.googleapis.com/v1', opName);
    } catch (err) {
      throw friendlyError('Enabling Firebase services', err);
    }

    // Step 4 — add Firebase to the project.
    onStep('firebase');
    try {
      const op = await withRetries(() =>
        api(token, 'POST', `https://firebase.googleapis.com/v1beta1/projects/${projectId}:addFirebase`, {}),
      );
      opName = String(op.name ?? '');
      await waitForOperation(token, 'https://firebase.googleapis.com/v1beta1', opName);
    } catch (err) {
      throw friendlyError('Adding Firebase to the project', err);
    }

    // Step 5 — create the Firestore database.
    onStep('database');
    try {
      const op = await withRetries(() =>
        api(token, 'POST', `https://firestore.googleapis.com/v1/projects/${projectId}/databases`, {
          databaseId: '(default)',
          type: 'FIRESTORE_NATIVE',
          locationId: 'nam5',
        }),
      );
      opName = String(op.name ?? '');
      await waitForOperation(token, 'https://firestore.googleapis.com/v1', opName);
    } catch (err) {
      throw friendlyError('Creating your database', err);
    }

    // Step 6 — register a web app and fetch its config.
    onStep('webapp');
    let config: UserFirebaseConfig;
    try {
      const app = await api(
        token,
        'POST',
        `https://firebase.googleapis.com/v1beta1/projects/${projectId}/webApps`,
        { displayName: 'OfficeMate' },
      );
      const appName = String(app.name ?? '');
      if (!appName) throw new Error('Google did not return the web app.');
      const cfg = await api(token, 'GET', `https://firebase.googleapis.com/v1beta1/${appName}/config`);
      config = {
        apiKey: String(cfg.apiKey ?? ''),
        authDomain: String(cfg.authDomain ?? ''),
        projectId: String(cfg.projectId ?? projectId),
        storageBucket: String(cfg.storageBucket ?? ''),
        messagingSenderId: String(cfg.messagingSenderId ?? ''),
        appId: String(cfg.appId ?? ''),
      };
      if (!config.apiKey || !config.appId) {
        throw new Error('Google returned an incomplete web app config.');
      }
    } catch (err) {
      throw friendlyError('Registering the OfficeMate web app', err);
    }

    // Step 7 — publish the single-user Firestore rules.
    onStep('rules');
    try {
      const ruleset = await api(
        token,
        'POST',
        `https://firebaserules.googleapis.com/v1/projects/${projectId}/rulesets`,
        { source: { files: [{ name: 'firestore.rules', content: USER_FIRESTORE_RULES }] } },
      );
      const rulesetName = String(ruleset.name ?? '');
      if (!rulesetName) throw new Error('Google did not return the ruleset.');
      await api(
        token,
        'PATCH',
        `https://firebaserules.googleapis.com/v1/projects/${projectId}/releases/cloud.firestore`,
        { rulesetName },
      );
    } catch (err) {
      throw friendlyError('Setting your database rules', err);
    }

    return { projectId, config, ownerEmail };
  } finally {
    // Leave Firebase Auth signed out so member flows stay unauthenticated.
    try {
      await signOut(auth);
    } catch {
      // Ignore sign-out errors.
    }
  }
}
