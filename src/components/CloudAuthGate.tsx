import React, { useEffect, useRef, useState } from 'react';
import { CloudUpload, HardDrive, Loader2, ShieldCheck } from 'lucide-react';
import {
  ApprovedUser,
  CloudProfile,
  cloudAuthErrorMessage,
  refreshCloudApproval,
  registerCloudAccount,
  signInCloudAccount,
  subscribeCloudAuth,
} from '../services/firebaseAuthService';

const TIMES_FONT: React.CSSProperties = {
  fontFamily: "'Times New Roman', 'Tinos', Times, Georgia, serif",
};

type GateStatus = 'checking' | 'form' | 'pending';

interface CloudAuthGateProps {
  profile: CloudProfile;
  onApproved: (approvedUser: ApprovedUser) => void;
  onLocalOnly: (status: 'pending' | 'local') => void;
}

/**
 * Per-user cloud gate shown after local member login when this device has
 * no verified cloud approval yet. The member registers/logs in with their
 * own PIN (>= 6 chars); cloud sync starts only after admin approval.
 * Local-only bypass keeps the workspace usable offline / while pending.
 */
export const CloudAuthGate: React.FC<CloudAuthGateProps> = ({
  profile,
  onApproved,
  onLocalOnly,
}) => {
  const [status, setStatus] = useState<GateStatus>('checking');
  const [uid, setUid] = useState('');
  const [mode, setMode] = useState<'register' | 'login'>('register');
  const [pin, setPin] = useState('');
  const [pin2, setPin2] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const doneRef = useRef(false);
  const callbacksRef = useRef({ onApproved, onLocalOnly });
  callbacksRef.current = { onApproved, onLocalOnly };
  const profileRef = useRef(profile);
  profileRef.current = profile;

  useEffect(() => {
    let cancelled = false;
    const unsub = subscribeCloudAuth((user) => {
      void (async () => {
        if (doneRef.current) return;
        if (!user) {
          if (!cancelled) setStatus((s) => (s === 'pending' ? s : 'form'));
          return;
        }
        try {
          const approval = await refreshCloudApproval(profileRef.current);
          if (cancelled || doneRef.current) return;
          if (approval.status === 'approved' && approval.approvedUser) {
            doneRef.current = true;
            callbacksRef.current.onApproved(approval.approvedUser);
          } else if (approval.status === 'pending' && approval.user) {
            setUid(approval.user.uid);
            setStatus('pending');
          } else {
            setStatus('form');
          }
        } catch {
          if (!cancelled) {
            setErr('Cloud check হয়নি। Internet check করে আবার চেষ্টা করো, অথবা local-only চালাও।');
            setStatus('form');
          }
        }
      })();
    });
    return () => {
      cancelled = true;
      unsub();
    };
  }, [profile.bdNo]);

  const submit = async () => {
    setErr('');
    if (pin.trim().length < 6) {
      setErr('PIN কমপক্ষে ৬ অক্ষরের হতে হবে।');
      return;
    }
    if (mode === 'register' && pin.trim() !== pin2.trim()) {
      setErr('দুই PIN মিলছে না।');
      return;
    }
    setBusy(true);
    try {
      const approval =
        mode === 'register'
          ? await registerCloudAccount(profile, pin)
          : await signInCloudAccount(profile, pin);
      if (approval.status === 'approved' && approval.approvedUser) {
        doneRef.current = true;
        callbacksRef.current.onApproved(approval.approvedUser);
      } else if (approval.user) {
        setUid(approval.user.uid);
        setStatus('pending');
      }
    } catch (e) {
      const code = String((e as { code?: string })?.code || '');
      if (code.includes('email-already-in-use')) setMode('login');
      setErr(cloudAuthErrorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const recheck = async () => {
    setBusy(true);
    setErr('');
    try {
      const approval = await refreshCloudApproval(profile);
      if (approval.status === 'approved' && approval.approvedUser) {
        doneRef.current = true;
        callbacksRef.current.onApproved(approval.approvedUser);
      } else if (approval.user) {
        setUid(approval.user.uid);
        setStatus('pending');
        setErr('এখনো approval হয়নি। Admin approve করলে আবার check করো।');
      } else {
        setStatus('form');
      }
    } catch {
      setErr('Cloud check হয়নি। Internet check করে আবার চেষ্টা করো।');
    } finally {
      setBusy(false);
    }
  };

  const localOnly = () => {
    doneRef.current = true;
    callbacksRef.current.onLocalOnly(status === 'pending' ? 'pending' : 'local');
  };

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
            OfficeMate Cloud
          </h1>
          <p className="mt-1 text-xs text-slate-400" style={TIMES_FONT}>
            {[profile.rank, profile.name].filter(Boolean).join(' ')} · BD/{profile.bdNo}
          </p>
          <div className="mt-4 flex items-start gap-2 text-left px-3 py-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/25">
            <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            <p className="text-[12px] leading-relaxed text-emerald-200/90" style={TIMES_FONT}>
              Cloud sync-এর জন্য নিজের PIN দিয়ে account তৈরি / login করো। Member
              Database-তে থাকলে PIN বসালেই সরাসরি চালু হবে, আলাদা approval লাগবে না।
              তোমার কাজ শুধু তোমার User ID-র under-এ sync হবে।
            </p>
          </div>
        </div>

        {status === 'checking' ? (
          <div className="mt-6 flex items-center justify-center gap-2 text-sm text-slate-300">
            <Loader2 className="w-4 h-4 animate-spin text-emerald-400" />
            <span style={TIMES_FONT}>Cloud approval check হচ্ছে…</span>
          </div>
        ) : null}

        {status === 'pending' ? (
          <div className="mt-6 space-y-3 text-sm text-slate-200" style={TIMES_FONT}>
            <p>
              তোমার cloud account তৈরি হয়েছে, এখন <b>admin approval</b> লাগবে।
              Approve হলে cloud data sync হবে।
            </p>
            {uid ? (
              <p className="text-xs break-all bg-slate-900 border border-slate-800 rounded-lg p-2.5 font-mono">
                UID: {uid}
              </p>
            ) : null}
            {err ? <p className="text-xs text-amber-300">{err}</p> : null}
            <button
              type="button"
              disabled={busy}
              onClick={() => void recheck()}
              className="w-full py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-slate-950 font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
            >
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <CloudUpload className="w-4 h-4" />}
              আবার check করো
            </button>
            <button
              type="button"
              onClick={localOnly}
              className="w-full py-3 rounded-xl bg-[#0B1322] border border-slate-700/80 hover:bg-slate-800/60 text-slate-100 font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
            >
              <HardDrive className="w-4 h-4 text-emerald-400" />
              আপাতত local-only চালাও (sync হবে না)
            </button>
          </div>
        ) : null}

        {status === 'form' ? (
          <div className="mt-6 space-y-3" style={TIMES_FONT}>
            <div className="grid grid-cols-2 gap-2 text-xs font-bold">
              <button
                type="button"
                onClick={() => setMode('register')}
                className={`py-2.5 rounded-lg cursor-pointer ${
                  mode === 'register'
                    ? 'bg-emerald-500 text-slate-950'
                    : 'bg-[#0B1322] border border-slate-700/80 text-slate-200'
                }`}
              >
                প্রথমবার / নতুন PIN
              </button>
              <button
                type="button"
                onClick={() => setMode('login')}
                className={`py-2.5 rounded-lg cursor-pointer ${
                  mode === 'login'
                    ? 'bg-emerald-500 text-slate-950'
                    : 'bg-[#0B1322] border border-slate-700/80 text-slate-200'
                }`}
              >
                আগে PIN বসানো আছে
              </button>
            </div>
            {mode === 'register' ? (
              <p className="text-xs text-amber-300">
                পুরনো PIN আর নিরাপদ নয় — নতুন কমপক্ষে ৬ অক্ষরের PIN বসাও।
              </p>
            ) : null}
            <input
              type="password"
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              placeholder="PIN (কমপক্ষে ৬ অক্ষর)"
              autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
              className="w-full px-4 py-3 rounded-xl bg-[#070D17] border border-slate-800 text-white text-sm focus:outline-none focus:border-emerald-500"
            />
            {mode === 'register' ? (
              <input
                type="password"
                value={pin2}
                onChange={(e) => setPin2(e.target.value)}
                placeholder="নতুন PIN আবার লিখো"
                autoComplete="new-password"
                className="w-full px-4 py-3 rounded-xl bg-[#070D17] border border-slate-800 text-white text-sm focus:outline-none focus:border-emerald-500"
              />
            ) : null}
            {err ? <p className="text-xs text-red-300">{err}</p> : null}
            <button
              type="button"
              disabled={busy}
              onClick={() => void submit()}
              className="w-full py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-slate-950 font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
            >
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <CloudUpload className="w-4 h-4" />}
              {busy
                ? 'Wait…'
                : mode === 'register'
                  ? 'নতুন PIN বসিয়ে account তৈরি করো'
                  : 'Cloud Login'}
            </button>
            <button
              type="button"
              onClick={localOnly}
              className="w-full py-3 rounded-xl bg-[#0B1322] border border-slate-700/80 hover:bg-slate-800/60 text-slate-100 font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
            >
              <HardDrive className="w-4 h-4 text-emerald-400" />
              আপাতত local-only চালাও (sync হবে না)
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
};
