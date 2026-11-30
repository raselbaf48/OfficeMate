import React, { useEffect, useRef, useState } from 'react';
import { Eye, EyeOff, Loader2, LogIn, ShieldCheck, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { recordLoginLog, verifyMasterLoginViaFirebase } from '../services/firebaseAuthService';
import { AppSettings } from '../types/models';
import { getEffectiveMasterUserId } from '../utils/auth';
import { filterNumericOnlyInput } from '../utils/bengaliPhonetic';
import { BACKDROP_TRANSITION, modalPanelVariants } from '../utils/motionConfig';

interface MasterControlAuthModalProps {
  open: boolean;
  settings: AppSettings;
  onSuccess: () => void;
  onClose: () => void;
}

const TIMES_FONT: React.CSSProperties = {
  fontFamily: "'Times New Roman', 'Tinos', Times, Georgia, serif",
};

export const MasterControlAuthModal: React.FC<MasterControlAuthModalProps> = ({
  open,
  settings,
  onSuccess,
  onClose,
}) => {
  const [userId, setUserId] = useState('');
  const [password, setPassword] = useState('');
  const [idFocused, setIdFocused] = useState(false);
  const [pinFocused, setPinFocused] = useState(false);
  const [showPass, setShowPass] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const authCompletedRef = useRef(false);
  const latestValuesRef = useRef({ userId, password });
  latestValuesRef.current = { userId, password };

  useEffect(() => {
    if (open) {
      authCompletedRef.current = false;
      setUserId('');
      setPassword('');
      setIdFocused(false);
      setPinFocused(false);
      setShowPass(false);
      setError('');
      setSubmitting(false);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  // Auto-open Master Control Panel as soon as Master ID & PIN match
  useEffect(() => {
    if (!open || authCompletedRef.current || submitting) return;
    const trimmedId = userId.trim();
    const trimmedPass = password.trim();
    if (trimmedId.length < 2 || trimmedPass.length < 4) return;

    let cancelled = false;
    const timer = window.setTimeout(() => {
      void (async () => {
        const valid = await verifyMasterLoginViaFirebase(
          trimmedId,
          trimmedPass,
          settings,
          { useCache: true },
        );
        if (cancelled || authCompletedRef.current) return;
        if (
          latestValuesRef.current.userId.trim() !== trimmedId ||
          latestValuesRef.current.password.trim() !== trimmedPass
        ) {
          return;
        }
        if (valid) {
          authCompletedRef.current = true;
          void recordLoginLog({
            bdNo: trimmedId,
            rank: 'Admin',
            name: 'Master Control',
            unit: settings.defaultUnit,
            role: 'master',
            status: 'success',
            reason: 'Master Control Panel unlocked',
          });
          onSuccess();
        }
      })();
    }, 110);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, userId, password, settings, submitting, onSuccess]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || authCompletedRef.current) return;
    setError('');
    setSubmitting(true);
    try {
      const valid = await verifyMasterLoginViaFirebase(userId, password, settings);
      if (valid) {
        authCompletedRef.current = true;
        void recordLoginLog({
          bdNo: userId.trim() || getEffectiveMasterUserId(settings),
          rank: 'Admin',
          name: 'Master Control',
          unit: settings.defaultUnit,
          role: 'master',
          status: 'success',
          reason: 'Master Control Panel unlocked',
        });
        onSuccess();
      } else {
        void recordLoginLog({
          bdNo: userId.trim() || 'unknown',
          rank: 'Admin',
          name: 'Master Control',
          unit: '',
          role: 'master',
          status: 'failed',
          reason: 'Invalid Master User ID or PIN',
        });
        setError('Invalid Master User ID or PIN.');
        setPassword('');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const isIdFloating = idFocused || userId.length > 0;
  const isPinFloating = pinFocused || password.length > 0;

  return (
    <AnimatePresence>
      {open ? (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={BACKDROP_TRANSITION}
          className="om-auth-portal no-print fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 overflow-y-auto"
          style={{
            backgroundColor: '#060D12',
            backgroundImage:
              'radial-gradient(circle at 50% 35%, rgba(16, 185, 129, 0.14), rgba(6, 13, 18, 0.97) 62%)',
          }}
        >
          <motion.div
            variants={modalPanelVariants}
            initial="initial"
            animate="animate"
            exit="exit"
            className="relative w-full max-w-[400px] bg-[#101827]/95 border border-slate-800/90 rounded-2xl shadow-[0_24px_60px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(255,255,255,0.06)] px-6 py-8 sm:px-8 sm:py-9"
          >
            <button
              type="button"
              onClick={onClose}
              className="absolute right-4 top-4 p-1.5 text-slate-400 hover:text-white hover:bg-slate-800/70 rounded-lg transition-colors cursor-pointer"
              aria-label="Close Master Control login"
              title="Back"
            >
              <X className="w-4 h-4" />
            </button>

            {/* Top App Logo & Master Control Header (matching User Login Portal) */}
            <div className="flex flex-col items-center text-center">
              <div className="w-20 h-20 mb-4 rounded-2xl bg-white/95 p-2 border border-emerald-500/35 shadow-lg shadow-emerald-950/40 flex items-center justify-center select-none">
                <img
                  src="/logo.png"
                  alt="OfficeMate"
                  className="w-full h-full object-contain rounded-xl pointer-events-none"
                />
              </div>

              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/40 text-emerald-400 text-[11px] font-semibold tracking-wider uppercase">
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                <span>MASTER CONTROL</span>
              </div>

              <h2 className="mt-3.5 text-[23px] sm:text-[24px] font-bold tracking-tight text-white">
                OfficeMate
              </h2>
              <p className="mt-1 text-xs text-slate-400 tracking-wide">
                Master Administration Portal
              </p>
            </div>

            {/* Master Login Form */}
            <form onSubmit={(e) => void handleSubmit(e)} className="mt-7 space-y-5">
              {/* USER ID 3D Recessed ("Gorto") Box in Times New Roman */}
              <div className="relative">
                <label
                  htmlFor="mc-user-id"
                  style={TIMES_FONT}
                  className={`pointer-events-none absolute z-10 transition-all duration-200 ease-out uppercase tracking-wider ${
                    isIdFloating
                      ? `-top-2.5 left-3 px-1.5 rounded bg-[#101827] text-[10px] font-bold border border-slate-800/80 shadow-xs ${
                          idFocused ? 'text-emerald-400' : 'text-emerald-400/85'
                        }`
                      : 'top-1/2 -translate-y-1/2 left-4 text-[13px] font-semibold text-slate-400'
                  }`}
                >
                  USER ID
                </label>
                <input
                  id="mc-user-id"
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  autoFocus
                  required
                  value={userId}
                  style={TIMES_FONT}
                  onFocus={() => setIdFocused(true)}
                  onBlur={() => setIdFocused(false)}
                  onChange={(e) => {
                    setUserId(filterNumericOnlyInput(e.target.value, 'en'));
                    if (error) setError('');
                  }}
                  className={`w-full px-4 py-3.5 text-[15px] font-semibold text-white rounded-xl focus:outline-none tabular-nums tracking-wide transition-all border ${
                    idFocused
                      ? 'bg-[#060C15] border-emerald-500/80 shadow-[inset_0_5px_12px_rgba(0,0,0,0.92),inset_0_1px_3px_rgba(0,0,0,0.88),0_0_0_2px_rgba(16,185,129,0.22),0_1px_0_rgba(255,255,255,0.08)]'
                      : 'bg-[#070D17] border-t-black/95 border-x-slate-900/95 border-b-slate-700/60 shadow-[inset_0_5px_12px_rgba(0,0,0,0.92),inset_0_2px_4px_rgba(0,0,0,0.85),0_1px_0_rgba(255,255,255,0.08)] hover:border-slate-700/80'
                  }`}
                />
              </div>

              {/* PIN 3D Recessed ("Gorto") Box in Times New Roman */}
              <div className="relative">
                <label
                  htmlFor="mc-password"
                  style={TIMES_FONT}
                  className={`pointer-events-none absolute z-10 transition-all duration-200 ease-out uppercase tracking-wider ${
                    isPinFloating
                      ? `-top-2.5 left-3 px-1.5 rounded bg-[#101827] text-[10px] font-bold border border-slate-800/80 shadow-xs ${
                          pinFocused ? 'text-emerald-400' : 'text-emerald-400/85'
                        }`
                      : 'top-1/2 -translate-y-1/2 left-4 text-[13px] font-semibold text-slate-400'
                  }`}
                >
                  PIN
                </label>
                <input
                  id="mc-password"
                  type={showPass ? 'text' : 'password'}
                  inputMode="numeric"
                  autoComplete="current-password"
                  required
                  value={password}
                  style={TIMES_FONT}
                  onFocus={() => setPinFocused(true)}
                  onBlur={() => setPinFocused(false)}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (error) setError('');
                  }}
                  className={`w-full pl-4 pr-11 py-3.5 text-[15px] font-semibold text-white rounded-xl focus:outline-none tracking-widest transition-all border ${
                    pinFocused
                      ? 'bg-[#060C15] border-emerald-500/80 shadow-[inset_0_5px_12px_rgba(0,0,0,0.92),inset_0_1px_3px_rgba(0,0,0,0.88),0_0_0_2px_rgba(16,185,129,0.22),0_1px_0_rgba(255,255,255,0.08)]'
                      : 'bg-[#070D17] border-t-black/95 border-x-slate-900/95 border-b-slate-700/60 shadow-[inset_0_5px_12px_rgba(0,0,0,0.92),inset_0_2px_4px_rgba(0,0,0,0.85),0_1px_0_rgba(255,255,255,0.08)] hover:border-slate-700/80'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setShowPass((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-200 rounded-md cursor-pointer"
                  aria-label={showPass ? 'Hide PIN' : 'Show PIN'}
                >
                  {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>

              {error ? (
                <div
                  role="alert"
                  className="px-3 py-2 rounded-lg bg-red-500/10 border border-red-500/35 text-xs text-red-300"
                >
                  {error}
                </div>
              ) : null}

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3.5 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 active:bg-emerald-600 disabled:opacity-60 text-slate-950 font-bold text-xs sm:text-sm tracking-wider uppercase flex items-center justify-center gap-2 shadow-lg shadow-emerald-950/50 transition-colors cursor-pointer"
              >
                {submitting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <LogIn className="w-4 h-4" />
                )}
                <span>{submitting ? 'VERIFYING...' : 'LOGIN'}</span>
              </button>
            </form>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
};
