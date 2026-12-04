import React, { useState } from 'react';
import {
  CheckCircle2,
  CloudUpload,
  KeyRound,
  Loader2,
  ShieldCheck,
} from 'lucide-react';
import {
  PROVISION_STEPS,
  USER_FIRESTORE_RULES,
  provisionUserFirebase,
} from '../services/firebaseProvision';
import {
  getUserDb,
  parseFirebaseConfig,
  saveUserLink,
  suggestProjectId,
  type UserFirebaseLink,
} from '../services/userFirebase';
import { doc, getDoc } from 'firebase/firestore';
import { normalizeUserScopeKey } from '../utils/userScopedStorage';

interface FirebaseConnectWizardProps {
  scope: string;
  userLabel: string;
  onLinked: (link: UserFirebaseLink) => void;
  onCancel?: () => void;
}

const TIMES_FONT: React.CSSProperties = { fontFamily: "'Times New Roman', Times, serif" };

type Mode = 'choose' | 'auto' | 'manual';

function cleanConfigText(raw: string): string {
  let text = raw.trim();
  text = text.replace(/^const\s+firebaseConfig\s*=\s*/, '');
  text = text.replace(/;?\s*$/, '');
  return text;
}

/**
 * Connect Your Own Firebase — the wizard a member uses to link their
 * own Firebase project. Auto: one Google sign-in provisions the project
 * for them. Manual: paste the firebaseConfig from their own console.
 */
export const FirebaseConnectWizard: React.FC<FirebaseConnectWizardProps> = ({
  scope,
  userLabel,
  onLinked,
  onCancel,
}) => {
  const [mode, setMode] = useState<Mode>('choose');
  const [busy, setBusy] = useState(false);
  const [currentStep, setCurrentStep] = useState<string | null>(null);
  const [doneSteps, setDoneSteps] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [configText, setConfigText] = useState('');
  const [rulesHint, setRulesHint] = useState(false);
  const [showRules, setShowRules] = useState(false);

  const finishLink = async (link: UserFirebaseLink) => {
    await saveUserLink(scope, link);
    onLinked(link);
  };

  const handleAuto = async () => {
    setBusy(true);
    setError(null);
    setDoneSteps([]);
    setCurrentStep(null);
    const projectId = suggestProjectId(scope);
    try {
      const result = await provisionUserFirebase(projectId, (stepId) => {
        setCurrentStep(stepId);
        setDoneSteps((prev) =>
          prev.includes(stepId) ? prev : [...prev, stepId],
        );
      });
      const link: UserFirebaseLink = {
        ownerEmail: result.ownerEmail,
        projectId: result.projectId,
        config: result.config,
        linkedAt: new Date().toISOString(),
        status: 'linked',
      };
      await finishLink(link);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Something went wrong. Please try again or use the manual setup.',
      );
      setCurrentStep(null);
    } finally {
      setBusy(false);
    }
  };

  const handleManual = async () => {
    setError(null);
    setRulesHint(false);
    const parsed = parseFirebaseConfig(
      (() => {
        try {
          return JSON.parse(cleanConfigText(configText));
        } catch {
          return null;
        }
      })(),
    );
    if (!parsed.ok) {
      setError(parsed.error);
      return;
    }
    setBusy(true);
    try {
      // Test the connection: a read of the workspace doc must be allowed
      // (missing doc is fine — it just means no cloud copy yet).
      const db = getUserDb(parsed.config);
      await getDoc(
        doc(db, 'workspaceCloud', normalizeUserScopeKey(scope)),
      );
      const link: UserFirebaseLink = {
        ownerEmail: '',
        projectId: parsed.config.projectId,
        config: parsed.config,
        linkedAt: new Date().toISOString(),
        status: 'linked',
      };
      await finishLink(link);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/permission-denied|PERMISSION_DENIED|Missing or insufficient permissions/i.test(msg)) {
        setRulesHint(true);
        setError(
          'Connected, but your project refused the read — its database rules are still locked. Paste the rules below into your Firebase console (Firestore → Rules → Publish) and tap Test Again.',
        );
      } else {
        setError(
          `Could not connect to that project: ${msg} Check the pasted config and try again.`,
        );
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-2 px-3 py-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/25">
        <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
        <p className="text-[12px] leading-relaxed text-emerald-200/90" style={TIMES_FONT}>
          Connect your own Firebase — {userLabel}. Your work then syncs to a
          project in your own Google account, not the shared OfficeMate cloud.
          You only link once; signing in with your User ID reconnects it on
          any device.
        </p>
      </div>

      {mode === 'choose' ? (
        <div className="space-y-3">
          <button
            type="button"
            onClick={() => {
              setMode('auto');
              void handleAuto();
            }}
            className="w-full text-left px-4 py-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 active:bg-emerald-600 text-slate-950 shadow-lg shadow-emerald-950/50 transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-2 font-bold text-sm tracking-wide">
              <CloudUpload className="w-4.5 h-4.5" />
              Connect with Google (automatic)
            </span>
            <span className="block mt-1 text-[12px] leading-relaxed font-medium text-slate-800">
              Pick your Gmail and OfficeMate creates your Firebase project,
              database and rules for you. Takes about a minute. Google shows
              an “unverified app” warning once — tap Advanced, then Continue.
            </span>
          </button>

          <button
            type="button"
            onClick={() => setMode('manual')}
            className="w-full text-left px-4 py-4 rounded-xl bg-[#0B1322] hover:bg-slate-800/60 active:bg-slate-800 border border-slate-700/80 text-slate-100 transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-2 font-bold text-sm tracking-wide">
              <KeyRound className="w-4.5 h-4.5 text-emerald-400" />
              Paste my Firebase config (manual)
            </span>
            <span className="block mt-1 text-[12px] leading-relaxed text-slate-400">
              Already have a Firebase project? Paste its firebaseConfig here
              and OfficeMate connects to it directly.
            </span>
          </button>

          {onCancel ? (
            <button
              type="button"
              onClick={onCancel}
              className="w-full text-center text-xs text-slate-400 hover:text-slate-200 py-1 cursor-pointer"
            >
              Back
            </button>
          ) : null}
        </div>
      ) : null}

      {mode === 'auto' ? (
        <div className="space-y-3">
          <div className="rounded-xl bg-[#0B1322] border border-slate-700/80 px-4 py-3 space-y-2">
            {PROVISION_STEPS.map((step) => {
              const done = doneSteps.includes(step.id) && currentStep !== step.id;
              const active = currentStep === step.id;
              return (
                <div key={step.id} className="flex items-center gap-2 text-xs">
                  {done ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  ) : active ? (
                    <Loader2 className="w-4 h-4 text-emerald-400 animate-spin shrink-0" />
                  ) : (
                    <span className="w-4 h-4 rounded-full border border-slate-600 shrink-0" />
                  )}
                  <span className={done || active ? 'text-slate-100' : 'text-slate-500'}>
                    {step.label}
                  </span>
                </div>
              );
            })}
          </div>
          {error ? (
            <div className="px-3 py-2.5 rounded-lg bg-red-500/10 border border-red-500/30 text-[12px] leading-relaxed text-red-200">
              {error}
            </div>
          ) : null}
          {error ? (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleAuto()}
                className="px-3.5 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold disabled:opacity-60 cursor-pointer"
              >
                Try Again
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => setMode('manual')}
                className="px-3.5 py-2 rounded-lg bg-[#0B1322] border border-slate-700/80 text-slate-200 text-xs font-bold disabled:opacity-60 cursor-pointer"
              >
                Use Manual Setup Instead
              </button>
            </div>
          ) : null}
          {!busy && !error && onCancel ? (
            <button
              type="button"
              onClick={onCancel}
              className="w-full text-center text-xs text-slate-400 hover:text-slate-200 py-1 cursor-pointer"
            >
              Back
            </button>
          ) : null}
        </div>
      ) : null}

      {mode === 'manual' ? (
        <div className="space-y-3">
          <ol className="px-3 py-2.5 rounded-lg bg-[#0B1322] border border-slate-700/80 text-[12px] leading-relaxed text-slate-300 list-decimal list-inside space-y-1">
            <li>Open console.firebase.google.com and create a project (or open yours).</li>
            <li>Build → Firestore Database → Create database (production mode).</li>
            <li>Project settings → Your apps → Web app → copy the firebaseConfig.</li>
            <li>Paste the whole firebaseConfig object below.</li>
          </ol>
          <textarea
            value={configText}
            onChange={(e) => setConfigText(e.target.value)}
            rows={7}
            spellCheck={false}
            placeholder={'{\n  "apiKey": "...",\n  "authDomain": "...",\n  "projectId": "...",\n  "storageBucket": "...",\n  "messagingSenderId": "...",\n  "appId": "..."\n}'}
            className="w-full px-3 py-2 text-xs font-mono bg-[#111C31] text-white border border-slate-700 rounded-lg focus:outline-none focus:border-emerald-500"
          />
          {rulesHint ? (
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => setShowRules((v) => !v)}
                className="text-xs text-emerald-400 underline cursor-pointer"
              >
                {showRules ? 'Hide the rules' : 'Show the rules to paste'}
              </button>
              {showRules ? (
                <pre className="w-full overflow-x-auto px-3 py-2 text-[11px] font-mono bg-[#111C31] text-slate-200 border border-slate-700 rounded-lg whitespace-pre">
                  {USER_FIRESTORE_RULES}
                </pre>
              ) : null}
              <p className="text-[11px] text-slate-500 leading-relaxed">
                In your project: Firebase console → Firestore Database → Rules
                → replace everything with the rules above → Publish.
              </p>
            </div>
          ) : null}
          {error ? (
            <div className="px-3 py-2.5 rounded-lg bg-red-500/10 border border-red-500/30 text-[12px] leading-relaxed text-red-200">
              {error}
            </div>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleManual()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold disabled:opacity-60 cursor-pointer"
            >
              {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
              {rulesHint ? 'Test Again' : 'Connect This Firebase'}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => setMode('choose')}
              className="px-3.5 py-2 rounded-lg bg-[#0B1322] border border-slate-700/80 text-slate-200 text-xs font-bold disabled:opacity-60 cursor-pointer"
            >
              Back
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
};
