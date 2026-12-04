import React from 'react';
import { CloudUpload, HardDrive, Loader2, ShieldCheck } from 'lucide-react';
import type { CloudChoice } from '../services/cloudSync';

interface CloudLinkSetupProps {
  userLabel: string;
  busy: boolean;
  onChoose: (choice: CloudChoice) => void;
  onConnectOwn?: () => void;
}

const TIMES_FONT: React.CSSProperties = { fontFamily: "'Times New Roman', Times, serif" };

/**
 * First-run setup shown to a brand-new user right after their first
 * sign-in: link the workspace to Firebase Cloud (private to their User
 * ID) or keep everything on this device only.
 */
export const CloudLinkSetup: React.FC<CloudLinkSetupProps> = ({
  userLabel,
  busy,
  onChoose,
  onConnectOwn,
}) => {
  return (
    <div
      className="min-h-dvh flex p-4 sm:p-6 relative overflow-y-auto overflow-x-hidden"
      style={{
        backgroundColor: '#060D12',
        backgroundImage:
          'radial-gradient(circle at 50% 35%, rgba(16, 185, 129, 0.12), rgba(6, 13, 18, 0.96) 62%)',
      }}
    >
      <div className="m-auto w-full max-w-[430px] bg-[#101827]/95 border border-slate-800/90 rounded-2xl shadow-[0_24px_60px_rgba(0,0,0,0.65)] px-6 py-8 sm:px-8">
        <div className="flex flex-col items-center text-center">
          <div className="w-20 h-20 mb-4 rounded-2xl bg-white/95 p-2 border border-emerald-500/35 shadow-lg shadow-emerald-950/40 flex items-center justify-center">
            <img
              src="/logo.png"
              alt="OfficeMate"
              className="w-full h-full object-contain rounded-xl pointer-events-none"
            />
          </div>
          <h1 className="text-[22px] font-bold tracking-tight text-white" style={TIMES_FONT}>
            Welcome to OfficeMate
          </h1>
          <p className="mt-1 text-xs text-slate-400" style={TIMES_FONT}>
            {userLabel}
          </p>
          <div className="mt-4 flex items-start gap-2 text-left px-3 py-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/25">
            <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            <p className="text-[12px] leading-relaxed text-emerald-200/90" style={TIMES_FONT}>
              Your workspace is private. Only you can see your work when you
              sign in with your User ID. Choose where your work is kept:
            </p>
          </div>
        </div>

        <div className="mt-6 space-y-3">
          <button
            type="button"
            disabled={busy}
            onClick={() => onChoose('linked')}
            className="w-full text-left px-4 py-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 active:bg-emerald-600 disabled:opacity-60 text-slate-950 shadow-lg shadow-emerald-950/50 transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-2 font-bold text-sm tracking-wide">
              {busy ? (
                <Loader2 className="w-4.5 h-4.5 animate-spin" />
              ) : (
                <CloudUpload className="w-4.5 h-4.5" />
              )}
              Link Firebase Cloud
            </span>
            <span className="block mt-1 text-[12px] leading-relaxed font-medium text-slate-800">
              Your documents and POR work sync to the cloud under your User
              ID. Sign in on any device and your work is there — only you can
              see it.
            </span>
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => onChoose('local')}
            className="w-full text-left px-4 py-4 rounded-xl bg-[#0B1322] hover:bg-slate-800/60 active:bg-slate-800 disabled:opacity-60 border border-slate-700/80 text-slate-100 transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-2 font-bold text-sm tracking-wide">
              <HardDrive className="w-4.5 h-4.5 text-emerald-400" />
              Use Local Storage Only
            </span>
            <span className="block mt-1 text-[12px] leading-relaxed text-slate-400">
              Everything stays on this device. No cloud copy is kept — if this
              device&apos;s data is cleared, your work cannot be recovered.
            </span>
          </button>

          {onConnectOwn ? (
            <button
              type="button"
              disabled={busy}
              onClick={onConnectOwn}
              className="w-full text-left px-4 py-4 rounded-xl bg-sky-600 hover:bg-sky-500 active:bg-sky-700 disabled:opacity-60 text-white shadow-lg shadow-sky-950/50 transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-2 font-bold text-sm tracking-wide">
                <CloudUpload className="w-4.5 h-4.5" />
                Connect My Own Firebase
              </span>
              <span className="block mt-1 text-[12px] leading-relaxed font-medium text-sky-100">
                Your work syncs to a Firebase project in your own Google
                account instead of the shared cloud. One-time setup — about
                a minute. You can switch back anytime from Settings.
              </span>
            </button>
          ) : null}
        </div>

        <p className="mt-5 text-center text-[11px] text-slate-500" style={TIMES_FONT}>
          You can change this anytime from Settings → Cloud Sync.
        </p>
      </div>
    </div>
  );
};
