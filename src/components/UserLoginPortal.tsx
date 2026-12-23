import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  EyeOff,
  Loader2,
  LogIn,
  Monitor,
  Shield,
  Smartphone,
  UserPlus,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { DEFAULT_BAF_TRADES } from '../data/seedData';
import {
  LocalLoginCheckResult,
  recordLoginLog,
  verifyUserLoginLocally,
} from '../services/firebaseAuthService';
import { AppSettings, LoggedInSession, Person, SignupRequest } from '../types/models';
import { findPersonByBdNo, normalizeBdNo } from '../utils/airmenDatabase';
import { getEffectiveMasterUserId, hashCredentialSecret } from '../utils/auth';
import { filterEnglishOnlyInput, filterNumericOnlyInput } from '../utils/bengaliPhonetic';
import { modalPanelVariants } from '../utils/motionConfig';
import {
  RecentLoginEntry,
  getRecentLoginIds,
  removeRecentLoginId,
  saveRecentLoginId,
} from '../utils/userScopedStorage';

interface UserLoginPortalProps {
  personnel: Person[];
  signupRequests: SignupRequest[];
  settings: AppSettings;
  onLoginSuccess: (
    session: LoggedInSession,
    loggedInPerson: Person,
    pin?: string,
  ) => Promise<void> | void;
  onSubmitSignupRequest: (
    req: SignupRequest,
    pin: string,
  ) => Promise<{ ok: boolean; error?: string; warning?: string }>;
  onRequestMasterControl: () => void;
}

const TIMES_FONT: React.CSSProperties = {
  fontFamily: "'Times New Roman', 'Tinos', Times, Georgia, serif",
};

const RECESSED_INPUT_IDLE =
  'bg-[#070D17] border-t-black/95 border-x-slate-900/95 border-b-slate-700/60 shadow-[inset_0_5px_12px_rgba(0,0,0,0.92),inset_0_2px_4px_rgba(0,0,0,0.85),0_1px_0_rgba(255,255,255,0.08)] hover:border-slate-700/80';

const RECESSED_INPUT_FOCUS =
  'bg-[#060C15] border-emerald-500/80 shadow-[inset_0_5px_12px_rgba(0,0,0,0.92),inset_0_1px_3px_rgba(0,0,0,0.88),0_0_0_2px_rgba(16,185,129,0.22),0_1px_0_rgba(255,255,255,0.08)]';

export const UserLoginPortal: React.FC<UserLoginPortalProps> = ({
  personnel,
  signupRequests,
  settings,
  onLoginSuccess,
  onSubmitSignupRequest,
  onRequestMasterControl,
}) => {
  const [mode, setMode] = useState<'login' | 'signup' | 'submitted'>('login');

  // Smart app-install block: Android visitors get the APK button, desktop
  // visitors get the real Windows .exe program, iPhone visitors get the
  // Add-to-Home-Screen hint. Shown in browser and installed PWA; hidden
  // inside the native app / Windows app / when the app is installed.
  const [appInstalled, setAppInstalled] = useState(false);
  // Fallback: getInstalledRelatedApps can silently fail (old cached PWA
  // manifest, non-Chrome browser), leaving the Install button visible even
  // though the app is installed. Once the user taps Install in this
  // browser/PWA, remember it and keep the button hidden on later opens.
  const [installTapped, setInstallTapped] = useState<boolean>(() => {
    try {
      if (window.localStorage.getItem('officemate_install_tapped_v1') === '1') {
        return true;
      }
    } catch {
      // fall through to the cookie backup
    }
    return document.cookie
      .split(';')
      .some((c) => c.trim() === 'officemate_install_tapped_v1=1');
  });
  const markInstallTapped = () => {
    try {
      window.localStorage.setItem('officemate_install_tapped_v1', '1');
    } catch {
      // storage unavailable — the cookie backup below still applies
    }
    document.cookie =
      'officemate_install_tapped_v1=1; max-age=31536000; path=/; SameSite=Lax';
    setInstallTapped(true);
  };
  const [downloadHint, setDownloadHint] = useState('');
  useEffect(() => {
    const onInstalled = () => setAppInstalled(true);
    window.addEventListener('om-app-installed', onInstalled);
    return () => {
      window.removeEventListener('om-app-installed', onInstalled);
    };
  }, []);
  // If the OfficeMate Android app is already installed on this device,
  // hide the download button (Chrome can report this via
  // getInstalledRelatedApps, verified through assetlinks.json).
  useEffect(() => {
    const nav = navigator as unknown as {
      getInstalledRelatedApps?: () => Promise<Array<{ id?: string }>>;
    };
    if (typeof nav.getInstalledRelatedApps !== 'function') return;
    void nav
      .getInstalledRelatedApps()
      .then((apps) => {
        if (apps?.some((a) => a.id === 'baf.officemate.app')) {
          setAppInstalled(true);
        }
      })
      .catch(() => {});
  }, []);
  const downloadPlatform = useMemo<'android' | 'ios' | 'desktop'>(() => {
    if (typeof navigator === 'undefined') return 'desktop';
    const ua = navigator.userAgent || '';
    if (/Android/i.test(ua)) return 'android';
    if (/iPhone|iPad|iPod/i.test(ua)) return 'ios';
    return 'desktop';
  }, []);
  // Inside the installed Android app the native bridge is present — that
  // (not mere presence of window.Capacitor) is how the shell is detected.
  const isNativeShell =
    typeof window !== 'undefined' &&
    typeof (
      window as unknown as {
        OfficeMateDownloader?: { saveBase64File?: unknown };
      }
    ).OfficeMateDownloader?.saveBase64File === 'function';
  // Manual hide link shows only inside the installed PWA, where installed-app
  // auto-detection can fail; in a browser tab auto-detection handles it.
  const isStandalonePwa =
    typeof window !== 'undefined' &&
    (window.matchMedia?.('(display-mode: standalone)').matches ||
      (navigator as unknown as Record<string, unknown>).standalone === true);
  // Inside the Windows (Wails/WebView2) desktop app the page also looks
  // like a desktop browser — detect the shell so the download block hides.
  const isWailsShell =
    typeof window !== 'undefined' &&
    ('wails' in window ||
      'go' in window ||
      !!(window as unknown as { chrome?: { webview?: unknown } }).chrome
        ?.webview);

  // Version label at the bottom of the portal: inside the Android app it
  // shows the installed app's version (from the native bridge); on the web
  // it shows the latest published version from /app-version.json.
  const [appVersionLabel, setAppVersionLabel] = useState('');
  useEffect(() => {
    const bridge = (
      window as unknown as {
        OfficeMateDownloader?: {
          getVersionName?: () => string;
          getVersionCode?: () => number;
        };
      }
    ).OfficeMateDownloader;
    try {
      const name = bridge?.getVersionName?.();
      if (name) {
        setAppVersionLabel(`App Version ${name}`);
        return;
      }
      const code = bridge?.getVersionCode?.();
      if (code) {
        setAppVersionLabel(`App Version ${code}`);
        return;
      }
    } catch {
      // fall through to the published version
    }
    void fetch(`/app-version.json?t=${Date.now()}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((info: { versionName?: string } | null) => {
        if (info?.versionName) setAppVersionLabel(`Version ${info.versionName}`);
      })
      .catch(() => {});
  }, []);

  // Login state
  const [recentIds, setRecentIds] = useState<RecentLoginEntry[]>(() => getRecentLoginIds());
  const [userId, setUserId] = useState<string>(() => getRecentLoginIds()[0]?.bdNo ?? '');
  const [pin, setPin] = useState('');
  const [idFocused, setIdFocused] = useState(false);
  const [pinFocused, setPinFocused] = useState(false);
  const [recentOpen, setRecentOpen] = useState(false);
  const [showPin, setShowPin] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  // Multi-step Sign Up state
  const [signupStep, setSignupStep] = useState<1 | 2 | 3>(1);
  const [suBdNo, setSuBdNo] = useState('');
  const [suRank, setSuRank] = useState('');
  const [suName, setSuName] = useState('');
  const [suNameBn, setSuNameBn] = useState('');
  const [suTradeChoice, setSuTradeChoice] = useState('');
  const [suCustomTrade, setSuCustomTrade] = useState('');
  const [suUnit, setSuUnit] = useState('');
  const [suPin, setSuPin] = useState('');
  const [suConfirmPin, setSuConfirmPin] = useState('');
  const [showSuPin, setShowSuPin] = useState(false);
  const [signupSubmitting, setSignupSubmitting] = useState(false);
  const [signupError, setSignupError] = useState('');
  const [submittedRecord, setSubmittedRecord] = useState<SignupRequest | null>(null);
  const [submitWarning, setSubmitWarning] = useState<string | null>(null);

  const userIdContainerRef = useRef<HTMLDivElement | null>(null);
  const pinInputRef = useRef<HTMLInputElement | null>(null);
  const portalRootRef = useRef<HTMLDivElement | null>(null);

  // Keyboard safety net for EVERY field in this portal (login + signup
  // wizard): while any field is focused, give the scroll container a big
  // bottom padding (about a keyboard's height) so even the last field can
  // be scrolled up above the keyboard, then scroll the focused field to
  // the centre of the screen. This does not depend on the WebView
  // resizing for the keyboard, so it also works when it does not.
  useEffect(() => {
    const root = portalRootRef.current;
    if (!root) return;
    let clearTimer: number | undefined;
    const onFocusIn = (e: FocusEvent) => {
      const t = e.target as HTMLElement | null;
      if (
        !t ||
        (t.tagName !== 'INPUT' && t.tagName !== 'SELECT' && t.tagName !== 'TEXTAREA')
      ) {
        return;
      }
      if (clearTimer) window.clearTimeout(clearTimer);
      root.style.paddingBottom = '48vh';
      window.setTimeout(() => {
        t.scrollIntoView({ block: 'center', behavior: 'smooth' });
      }, 380);
      window.setTimeout(() => {
        t.scrollIntoView({ block: 'center', behavior: 'smooth' });
      }, 780);
    };
    const onFocusOut = () => {
      if (clearTimer) window.clearTimeout(clearTimer);
      clearTimer = window.setTimeout(() => {
        root.style.paddingBottom = '';
      }, 250);
    };
    root.addEventListener('focusin', onFocusIn);
    root.addEventListener('focusout', onFocusOut);
    return () => {
      root.removeEventListener('focusin', onFocusIn);
      root.removeEventListener('focusout', onFocusOut);
    };
  }, []);
  const loginCompletedRef = useRef(false);
  const latestValuesRef = useRef({ userId, pin });
  latestValuesRef.current = { userId, pin };

  const tradeOptions = useMemo(
    () => (settings.trades?.length ? settings.trades : DEFAULT_BAF_TRADES),
    [settings.trades],
  );

  // 5-click secret trigger on logo
  const logoClicksRef = useRef(0);
  const logoResetTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (logoResetTimerRef.current) {
        window.clearTimeout(logoResetTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!recentOpen) return;
    const onPointerDown = (e: MouseEvent | TouchEvent) => {
      if (
        userIdContainerRef.current &&
        !userIdContainerRef.current.contains(e.target as Node)
      ) {
        setRecentOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setRecentOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('touchstart', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('touchstart', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [recentOpen]);

  const handleLogoClick = () => {
    logoClicksRef.current += 1;
    if (logoResetTimerRef.current) {
      window.clearTimeout(logoResetTimerRef.current);
    }
    if (logoClicksRef.current >= 5) {
      logoClicksRef.current = 0;
      onRequestMasterControl();
      return;
    }
    logoResetTimerRef.current = window.setTimeout(() => {
      logoClicksRef.current = 0;
    }, 3500);
  };

  const completeLogin = useCallback(
    async (result: Extract<LocalLoginCheckResult, { ok: true }>) => {
      if (loginCompletedRef.current) return;
      loginCompletedRef.current = true;
      const { person, isMaster } = result;
      const label = isMaster
        ? 'Master Control'
        : [person.rank, person.name].filter(Boolean).join(' ');
      const updatedRecent = saveRecentLoginId(person.bd_no, label);
      setRecentIds(updatedRecent);

      void recordLoginLog({
        bdNo: person.bd_no,
        rank: person.rank,
        name: person.name,
        unit: person.unit || '',
        role: isMaster ? 'master' : 'member',
        status: 'success',
        reason: isMaster
          ? 'Master login via Portal'
          : `Portal login (${result.source === 'cloud' ? 'Cloud approved' : 'Local'})`,
      });

      try {
        await onLoginSuccess(
          {
            bd_no: person.bd_no,
            rank: person.rank,
            name: person.name,
            trade: person.trade,
            unit: person.unit || '',
            role: isMaster ? 'master' : 'member',
          },
          person,
          latestValuesRef.current.pin.trim(),
        );
      } catch (err) {
        loginCompletedRef.current = false;
        throw err;
      }
    },
    [onLoginSuccess],
  );

  // Auto-login as soon as typed PIN matches the entered User ID (including Master User & PIN)
  useEffect(() => {
    if (mode !== 'login' || loginCompletedRef.current || submitting) return;
    const trimmedId = userId.trim();
    const trimmedPin = pin.trim();
    if (trimmedId.length < 2 || trimmedPin.length < 4) return;

    let cancelled = false;
    const timer = window.setTimeout(() => {
      void (async () => {
        const res = await verifyUserLoginLocally(
          trimmedId,
          trimmedPin,
          personnel,
          settings,
          { signupRequests },
        );
        if (cancelled || loginCompletedRef.current) return;
        if (
          latestValuesRef.current.userId.trim() !== trimmedId ||
          latestValuesRef.current.pin.trim() !== trimmedPin
        ) {
          return;
        }
        if (res.ok) {
          setSubmitting(true);
          try {
            await completeLogin(res);
          } finally {
            if (!cancelled) setSubmitting(false);
          }
        }
      })();
    }, 110);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [mode, userId, pin, personnel, signupRequests, settings, submitting, completeLogin]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || loginCompletedRef.current) return;
    setError('');
    setRecentOpen(false);
    setSubmitting(true);
    try {
      const result = await verifyUserLoginLocally(userId, pin, personnel, settings, {
        signupRequests,
        checkCloud: true,
      });
      if (!result.ok) {
        const cleanBd = normalizeBdNo(userId) || userId.trim();
        const previewMember = cleanBd ? findPersonByBdNo(personnel, cleanBd) : undefined;
        const isMasterTarget =
          cleanBd.toLowerCase() === getEffectiveMasterUserId(settings).toLowerCase();
        void recordLoginLog({
          bdNo: cleanBd || 'unknown',
          rank: previewMember?.rank || '',
          name: previewMember?.name || (isMasterTarget ? 'Master Control' : ''),
          unit: previewMember?.unit || '',
          role: isMasterTarget ? 'master' : 'member',
          status: 'failed',
          reason: result.error,
        });
        setError(result.error);
        return;
      }
      await completeLogin(result);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSelectRecentId = (entry: RecentLoginEntry) => {
    setUserId(entry.bdNo);
    setPin('');
    setError('');
    setRecentOpen(false);
    window.setTimeout(() => {
      pinInputRef.current?.focus();
    }, 20);
  };

  const handleRemoveRecentId = (bdNo: string) => {
    const updated = removeRecentLoginId(bdNo);
    setRecentIds(updated);
    if (updated.length === 0) {
      setRecentOpen(false);
    }
  };

  const openSignUpWizard = () => {
    setError('');
    setSignupError('');
    setSignupStep(1);
    setSuBdNo('');
    setSuRank('');
    setSuName('');
    setSuNameBn('');
    setSuTradeChoice('');
    setSuCustomTrade('');
    setSuUnit('');
    setSuPin('');
    setSuConfirmPin('');
    setShowSuPin(false);
    setSubmittedRecord(null);
    setMode('signup');
  };

  const resolvedTrade =
    suTradeChoice === '__custom__' ? suCustomTrade.trim() : suTradeChoice.trim();

  const handleNextSignupStep = () => {
    setSignupError('');
    if (signupStep !== 1) return;
    const cleanBd = normalizeBdNo(suBdNo);
    if (!cleanBd || cleanBd.length < 2) {
      setSignupError('Please enter a valid BD No (at least 2 digits).');
      return;
    }
    if (cleanBd.toLowerCase() === getEffectiveMasterUserId(settings).toLowerCase()) {
      setSignupError('This User ID is reserved. Please use your personal BD No.');
      return;
    }
    const existingMember = findPersonByBdNo(personnel, cleanBd);
    if (existingMember) {
      setSignupError(
        `BD/${cleanBd} is already registered in the Member Database. Please log in instead.`,
      );
      return;
    }
    const existingPending = signupRequests.find(
      (r) => normalizeBdNo(r.bdNo) === cleanBd && r.status === 'pending',
    );
    if (existingPending) {
      // Registered before the cloud migration (local request only): prefill
      // identity and go to the PIN step so submitting creates the cloud
      // account + access request the admin can approve.
      setSuBdNo(cleanBd);
      setSuRank(existingPending.rank || '');
      setSuName(existingPending.name || '');
      setSuNameBn(existingPending.nameBn || '');
      if (existingPending.trade && tradeOptions.includes(existingPending.trade)) {
        setSuTradeChoice(existingPending.trade);
        setSuCustomTrade('');
      } else {
        setSuTradeChoice(existingPending.trade ? '__custom__' : '');
        setSuCustomTrade(existingPending.trade || '');
      }
      setSuUnit(existingPending.unit || '');
      setSignupStep(2);
      return;
    }
    if (!suRank.trim()) {
      setSignupError('Please select your Rank.');
      return;
    }
    if (!suName.trim()) {
      setSignupError('Full Name is required.');
      return;
    }
    if (!resolvedTrade) {
      setSignupError('Please select or enter your Trade.');
      return;
    }
    if (!suUnit.trim()) {
      setSignupError('Please enter your Unit name.');
      return;
    }
    setSuBdNo(cleanBd);
    setSignupStep(2);
  };

  const handleSubmitSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (signupStep !== 2) {
      // Enter key on the Identity step behaves like pressing "Next Step".
      handleNextSignupStep();
      return;
    }
    if (signupSubmitting) return;
    setSignupError('');

    const cleanBd = normalizeBdNo(suBdNo);
    const cleanPin = suPin.trim();
    const cleanConfirm = suConfirmPin.trim();
    if (cleanPin.length < 6) {
      setSignupError('Login PIN must be at least 6 characters.');
      return;
    }
    if (cleanPin !== cleanConfirm) {
      setSignupError('Confirm PIN does not match.');
      return;
    }

    setSignupSubmitting(true);
    try {
      const pinHash = await hashCredentialSecret(cleanPin);
      const now = new Date().toISOString();
      const requestPayload: SignupRequest = {
        id: `signup-${cleanBd}`,
        bdNo: cleanBd,
        pinHash,
        rank: suRank.trim(),
        name: suName.trim(),
        nameBn: suNameBn.trim() || undefined,
        trade: resolvedTrade,
        unit: suUnit.trim(),
        status: 'pending',
        createdAt: now,
        updatedAt: now,
      };

      const res = await onSubmitSignupRequest(requestPayload, cleanPin);
      if (!res.ok) {
        setSignupError(res.error || 'Could not submit signup request.');
        return;
      }

      setSubmitWarning(res.warning || null);
      setSubmittedRecord(requestPayload);
      setMode('submitted');
    } finally {
      setSignupSubmitting(false);
    }
  };

  const isIdFloating = idFocused || userId.length > 0;
  const isPinFloating = pinFocused || pin.length > 0;
  // When the on-screen keyboard opens it can cover the focused field (the
  // portal root used to be overflow-hidden, so nothing could scroll). After
  // the keyboard settles, scroll the field to the middle of the visible area.
  const scrollFieldIntoView = (el: HTMLElement | null) => {
    if (!el) return;
    window.setTimeout(() => {
      el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }, 350);
  };
  const isMasterIdMatch =
    userId.trim().length > 0 &&
    userId.trim().toLowerCase() === getEffectiveMasterUserId(settings).toLowerCase();
  const matchedPreview = userId.trim() ? findPersonByBdNo(personnel, userId) : undefined;

  return (
    <div
      ref={portalRootRef}
      className="om-auth-portal min-h-dvh flex p-4 sm:p-6 relative overflow-y-auto overflow-x-hidden"
      style={{
        backgroundColor: '#060D12',
        backgroundImage:
          'radial-gradient(circle at 50% 35%, rgba(16, 185, 129, 0.12), rgba(6, 13, 18, 0.96) 62%)',
      }}
    >
      <motion.div
        variants={modalPanelVariants}
        initial="initial"
        animate="animate"
        className={`m-auto w-full ${mode === 'signup' ? 'max-w-[440px]' : 'max-w-[400px]'} bg-[#101827]/95 border border-slate-800/90 rounded-2xl shadow-[0_24px_60px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(255,255,255,0.06)] px-6 py-8 sm:px-8 sm:py-9 transition-all`}
      >
        {/* Top App Logo & Portal Header */}
        <div className="flex flex-col items-center text-center">
          <button
            type="button"
            onClick={handleLogoClick}
            title="OfficeMate"
            className="w-20 h-20 mb-4 rounded-2xl bg-white/95 p-2 border border-emerald-500/35 shadow-lg shadow-emerald-950/40 flex items-center justify-center transition-transform active:scale-95 cursor-pointer select-none"
          >
            <img
              src="/logo.png"
              alt="OfficeMate"
              className="w-full h-full object-contain rounded-xl pointer-events-none"
            />
          </button>

          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/40 text-emerald-400 text-[11px] font-semibold tracking-wider uppercase">
            {mode === 'signup' ? (
              <UserPlus className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <Shield className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>
              {mode === 'signup'
                ? 'NEW MEMBER SIGN UP'
                : mode === 'submitted'
                  ? 'PENDING APPROVAL'
                  : 'USER LOGIN PORTAL'}
            </span>
          </div>

          <h1 className="mt-3.5 text-[23px] sm:text-[24px] font-bold tracking-tight text-white">
            OfficeMate
          </h1>
          <p className="mt-1 text-xs text-slate-400 tracking-wide">
            {mode === 'signup'
              ? 'Step-by-step member registration'
              : 'Official Document Portal'}
          </p>
        </div>

        {/* MODE 1: LOGIN */}
        {mode === 'login' ? (
          <form onSubmit={(e) => void handleSubmit(e)} className="mt-7 space-y-5">
            {/* USER ID 3D Recessed ("Gorto") Box in Times New Roman with Recent 3 IDs Picker */}
            <div className="relative" ref={userIdContainerRef}>
              <label
                htmlFor="portal-user-id"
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
                id="portal-user-id"
                type="text"
                inputMode="numeric"
                autoComplete="off"
                required
                value={userId}
                style={TIMES_FONT}
                onClick={() => {
                  if (recentIds.length > 0) setRecentOpen(true);
                }}
                onFocus={(e) => {
                  setIdFocused(true);
                  scrollFieldIntoView(e.currentTarget);
                  if (recentIds.length > 0) setRecentOpen(true);
                }}
                onBlur={() => setIdFocused(false)}
                onChange={(e) => {
                  setUserId(filterNumericOnlyInput(e.target.value, 'en'));
                  if (error) setError('');
                }}
                className={`w-full px-4 py-3.5 text-[15px] font-semibold text-white rounded-xl focus:outline-none tabular-nums tracking-wide transition-all border ${
                  idFocused ? RECESSED_INPUT_FOCUS : RECESSED_INPUT_IDLE
                }`}
              />

              {/* Last 3 Successful User IDs Dropdown */}
              <AnimatePresence>
                {recentOpen && recentIds.length > 0 ? (
                  <motion.div
                    initial={{ opacity: 0, y: -4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.16 }}
                    style={TIMES_FONT}
                    className="absolute left-0 right-0 mt-1.5 z-30 rounded-xl bg-[#0B1322] border border-emerald-500/35 shadow-2xl overflow-hidden"
                  >
                    <div className="px-3 py-1.5 border-b border-slate-800/80 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-emerald-400/90 bg-[#080F1B]">
                      <Clock className="w-3 h-3" />
                      <span>Recent Account</span>
                    </div>
                    <div className="divide-y divide-slate-800/60">
                      {recentIds.slice(0, 3).map((entry) => {
                        const isCurrent =
                          entry.bdNo.toLowerCase() === userId.trim().toLowerCase();
                        return (
                          <div
                            key={entry.bdNo}
                            className={`flex items-center justify-between gap-1 transition-colors ${
                              isCurrent
                                ? 'bg-emerald-500/15 text-emerald-300'
                                : 'text-slate-200 hover:bg-emerald-500/10 hover:text-white'
                            }`}
                          >
                            <button
                              type="button"
                              onMouseDown={(e) => {
                                e.preventDefault();
                                handleSelectRecentId(entry);
                              }}
                              className="flex-1 min-w-0 px-3.5 py-2.5 text-left flex items-center justify-between gap-2 cursor-pointer"
                            >
                              <span className="text-sm font-bold tracking-wide tabular-nums">
                                {entry.bdNo}
                              </span>
                              {entry.label ? (
                                <span className="text-[11px] text-slate-400 truncate">
                                  {entry.label}
                                </span>
                              ) : null}
                            </button>
                            <button
                              type="button"
                              onMouseDown={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                handleRemoveRecentId(entry.bdNo);
                              }}
                              className="mr-2 p-1.5 text-slate-400 hover:text-red-400 hover:bg-red-500/10 rounded-md transition-colors cursor-pointer shrink-0"
                              aria-label={`Remove ${entry.bdNo} from Recent Account`}
                              title="Remove from Recent Account"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </motion.div>
                ) : null}
              </AnimatePresence>
            </div>

            {isMasterIdMatch ? (
              <div
                style={TIMES_FONT}
                className="px-3 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-[11px] text-emerald-300 flex items-center justify-between gap-2 -mt-2"
              >
                <span className="truncate font-semibold">Admin · Master Control</span>
                <span className="text-emerald-400/85 shrink-0">Master ID</span>
              </div>
            ) : matchedPreview ? (
              <div
                style={TIMES_FONT}
                className="px-3 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-[11px] text-emerald-300 flex items-center justify-between gap-2 -mt-2"
              >
                <span className="truncate font-semibold">
                  {matchedPreview.rank} {matchedPreview.name}
                </span>
                <span className="text-emerald-400/80 shrink-0">
                  {matchedPreview.unit || matchedPreview.trade}
                </span>
              </div>
            ) : null}

            {/* PIN 3D Recessed ("Gorto") Box in Times New Roman with Show/Hide Eye toggle */}
            <div className="relative">
              <label
                htmlFor="portal-pin"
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
                ref={pinInputRef}
                id="portal-pin"
                type="text"
                inputMode="numeric"
                autoComplete="off"
                required
                value={pin}
                style={
                  {
                    ...TIMES_FONT,
                    WebkitTextSecurity: showPin ? 'none' : 'disc',
                  } as React.CSSProperties
                }
                onFocus={(e) => {
                  setPinFocused(true);
                  scrollFieldIntoView(e.currentTarget);
                }}
                onBlur={() => setPinFocused(false)}
                onChange={(e) => {
                  setPin(e.target.value);
                  if (error) setError('');
                }}
                className={`w-full pl-4 pr-11 py-3.5 text-[15px] font-semibold text-white rounded-xl focus:outline-none tracking-widest transition-all border ${
                  pinFocused ? RECESSED_INPUT_FOCUS : RECESSED_INPUT_IDLE
                }`}
              />
              <button
                type="button"
                onClick={() => setShowPin((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-200 rounded-md cursor-pointer"
                aria-label={showPin ? 'Hide PIN' : 'Show PIN'}
              >
                {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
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

            <div className="space-y-2.5">
              {/* Primary LOGIN Button */}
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

              {/* SIGN UP Button */}
              <button
                type="button"
                onClick={openSignUpWizard}
                className="w-full py-3 px-4 rounded-xl bg-[#0B1322] hover:bg-[#111D33] border border-emerald-500/35 hover:border-emerald-400/60 text-emerald-300 font-semibold text-xs tracking-wider uppercase flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <UserPlus className="w-4 h-4" />
                <span>SIGN UP (NEW MEMBER)</span>
              </button>
            </div>
          </form>
        ) : null}

        {/* MODE 2: STEP-BY-STEP SIGN UP WIZARD */}
        {mode === 'signup' ? (
          <form onSubmit={(e) => void handleSubmitSignup(e)} className="mt-6 space-y-5">
            {/* Step Progress Indicator */}
            <div className="grid grid-cols-3 gap-2">
              {[
                { num: 1 as const, label: '1. Identity' },
                { num: 2 as const, label: '2. Security' },
                { num: 3 as const, label: '3. Approval' },
              ].map((s) => {
                const isActive = signupStep === s.num;
                const isDone = signupStep > s.num;
                return (
                  <div
                    key={s.num}
                    className={`rounded-lg px-2 py-2 text-center border text-[11px] font-semibold transition-colors ${
                      isActive
                        ? 'bg-emerald-500/15 border-emerald-500/70 text-emerald-300'
                        : isDone
                          ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400/90'
                          : 'bg-[#08101C] border-slate-800 text-slate-500'
                    }`}
                  >
                    {s.label}
                  </div>
                );
              })}
            </div>

            {/* Step 1: BD No & Rank */}
            {signupStep === 1 ? (
              <div className="space-y-4">
                <div>
                  <label
                    htmlFor="su-bdno"
                    style={TIMES_FONT}
                    className="block text-[11px] font-bold uppercase tracking-wider text-emerald-400/90 mb-1.5"
                  >
                    BD NO (USER ID) *
                  </label>
                  <input
                    id="su-bdno"
                    type="text"
                    inputMode="numeric"
                    required
                    placeholder="e.g. 466823"
                    value={suBdNo}
                    style={TIMES_FONT}
                    onChange={(e) => {
                      setSuBdNo(filterNumericOnlyInput(e.target.value, 'en'));
                      if (signupError) setSignupError('');
                    }}
                    className={`w-full px-4 py-3 text-[15px] font-semibold text-white rounded-xl focus:outline-none tabular-nums tracking-wide border ${RECESSED_INPUT_IDLE} focus:border-emerald-500/80`}
                  />
                </div>

                <div>
                  <label
                    htmlFor="su-rank"
                    style={TIMES_FONT}
                    className="block text-[11px] font-bold uppercase tracking-wider text-emerald-400/90 mb-1.5"
                  >
                    RANK *
                  </label>
                  <select
                    id="su-rank"
                    value={suRank}
                    style={TIMES_FONT}
                    onChange={(e) => {
                      setSuRank(e.target.value);
                      if (signupError) setSignupError('');
                    }}
                    className={`w-full px-4 py-3 text-[15px] font-semibold text-white rounded-xl focus:outline-none border ${RECESSED_INPUT_IDLE} focus:border-emerald-500/80`}
                  >
                    <option value="">Select Rank...</option>
                    {settings.ranks.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            ) : null}

            {/* Step 1 (continued): Name, Bangla Name, Trade, Unit */}
            {signupStep === 1 ? (
              <div className="space-y-3.5">
                <div>
                  <label
                    htmlFor="su-name"
                    style={TIMES_FONT}
                    className="block text-[11px] font-bold uppercase tracking-wider text-emerald-400/90 mb-1.5"
                  >
                    FULL NAME *
                  </label>
                  <input
                    id="su-name"
                    type="text"
                    required
                    placeholder="Enter Full Name"
                    value={suName}
                    style={TIMES_FONT}
                    onChange={(e) => {
                      setSuName(filterEnglishOnlyInput(e.target.value));
                      if (signupError) setSignupError('');
                    }}
                    className={`w-full px-4 py-3 text-[15px] font-semibold text-white rounded-xl focus:outline-none border ${RECESSED_INPUT_IDLE} focus:border-emerald-500/80`}
                  />
                </div>

                <div>
                  <label
                    htmlFor="su-name-bn"
                    style={TIMES_FONT}
                    className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1.5"
                  >
                    NAME IN BANGLA (OPTIONAL)
                  </label>
                  <input
                    id="su-name-bn"
                    type="text"
                    placeholder="বাংলা নাম (ঐচ্ছিক)"
                    value={suNameBn}
                    onChange={(e) => setSuNameBn(e.target.value)}
                    className={`w-full px-4 py-2.5 text-sm text-white rounded-xl focus:outline-none border ${RECESSED_INPUT_IDLE} focus:border-emerald-500/80`}
                  />
                </div>

                <div>
                  <label
                    htmlFor="su-trade"
                    style={TIMES_FONT}
                    className="block text-[11px] font-bold uppercase tracking-wider text-emerald-400/90 mb-1.5"
                  >
                    TRADE *
                  </label>
                  <select
                    id="su-trade"
                    value={suTradeChoice}
                    style={TIMES_FONT}
                    onChange={(e) => {
                      setSuTradeChoice(e.target.value);
                      if (signupError) setSignupError('');
                    }}
                    className={`w-full px-4 py-3 text-[15px] font-semibold text-white rounded-xl focus:outline-none border ${RECESSED_INPUT_IDLE} focus:border-emerald-500/80`}
                  >
                    <option value="">Select Trade...</option>
                    {tradeOptions.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                    <option value="__custom__">Other (Enter Trade Name)</option>
                  </select>
                </div>

                {suTradeChoice === '__custom__' ? (
                  <div>
                    <label
                      htmlFor="su-custom-trade"
                      style={TIMES_FONT}
                      className="block text-[11px] font-bold uppercase tracking-wider text-emerald-400/90 mb-1.5"
                    >
                      CUSTOM TRADE *
                    </label>
                    <input
                      id="su-custom-trade"
                      type="text"
                      placeholder="Enter Trade"
                      value={suCustomTrade}
                      style={TIMES_FONT}
                      onChange={(e) => {
                        setSuCustomTrade(filterEnglishOnlyInput(e.target.value));
                        if (signupError) setSignupError('');
                      }}
                      className={`w-full px-4 py-3 text-[15px] font-semibold text-white rounded-xl focus:outline-none border ${RECESSED_INPUT_IDLE} focus:border-emerald-500/80`}
                    />
                  </div>
                ) : null}

                <div>
                  <label
                    htmlFor="su-unit"
                    style={TIMES_FONT}
                    className="block text-[11px] font-bold uppercase tracking-wider text-emerald-400/90 mb-1.5"
                  >
                    UNIT *
                  </label>
                  <input
                    id="su-unit"
                    type="text"
                    required
                    placeholder="Enter your Unit (e.g. 155 UASU BAF / 201 Wing)"
                    value={suUnit}
                    style={TIMES_FONT}
                    onChange={(e) => {
                      setSuUnit(filterEnglishOnlyInput(e.target.value));
                      if (signupError) setSignupError('');
                    }}
                    className={`w-full px-4 py-3 text-[15px] font-semibold text-white rounded-xl focus:outline-none border ${RECESSED_INPUT_IDLE} focus:border-emerald-500/80`}
                  />
                </div>
              </div>
            ) : null}

            {/* Step 2: Security — Create PIN & Confirm + Summary */}
            {signupStep === 2 ? (
              <div className="space-y-4">
                <div className="rounded-xl bg-[#091220] border border-emerald-500/25 p-3.5 text-xs space-y-1">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-400 mb-1.5">
                    Review Member Details
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-400">BD No:</span>
                    <span className="font-mono font-semibold text-white">{suBdNo}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-400">Rank &amp; Name:</span>
                    <span className="font-semibold text-white text-right">
                      {suRank} {suName}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-400">Trade:</span>
                    <span className="text-slate-200">{resolvedTrade}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-400">Unit:</span>
                    <span className="text-emerald-300 font-medium">{suUnit}</span>
                  </div>
                </div>

                <div className="relative">
                  <label
                    htmlFor="su-pin"
                    style={TIMES_FONT}
                    className="block text-[11px] font-bold uppercase tracking-wider text-emerald-400/90 mb-1.5"
                  >
                    CREATE LOGIN PIN (MIN 6 CHARS) *
                  </label>
                  <div className="relative">
                    <input
                      id="su-pin"
                      type="text"
                      inputMode="numeric"
                      autoComplete="off"
                      required
                      placeholder="Enter your Login PIN"
                      value={suPin}
                      style={
                        {
                          ...TIMES_FONT,
                          WebkitTextSecurity: showSuPin ? 'none' : 'disc',
                        } as React.CSSProperties
                      }
                      onFocus={(e) => scrollFieldIntoView(e.currentTarget)}
                      onChange={(e) => {
                        setSuPin(e.target.value);
                        if (signupError) setSignupError('');
                      }}
                      className={`w-full pl-4 pr-11 py-3 text-[15px] font-semibold text-white rounded-xl focus:outline-none tracking-widest border ${RECESSED_INPUT_IDLE} focus:border-emerald-500/80`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowSuPin((v) => !v)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-200 rounded-md cursor-pointer"
                      aria-label={showSuPin ? 'Hide PIN' : 'Show PIN'}
                    >
                      {showSuPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="su-confirm-pin"
                    style={TIMES_FONT}
                    className="block text-[11px] font-bold uppercase tracking-wider text-emerald-400/90 mb-1.5"
                  >
                    CONFIRM LOGIN PIN *
                  </label>
                  <input
                    id="su-confirm-pin"
                    type="text"
                    inputMode="numeric"
                    autoComplete="off"
                    required
                    placeholder="Re-enter Login PIN"
                    value={suConfirmPin}
                    style={
                      {
                        ...TIMES_FONT,
                        WebkitTextSecurity: showSuPin ? 'none' : 'disc',
                      } as React.CSSProperties
                    }
                    onFocus={(e) => scrollFieldIntoView(e.currentTarget)}
                    onChange={(e) => {
                      setSuConfirmPin(e.target.value);
                      if (signupError) setSignupError('');
                    }}
                    className={`w-full px-4 py-3 text-[15px] font-semibold text-white rounded-xl focus:outline-none tracking-widest border ${RECESSED_INPUT_IDLE} focus:border-emerald-500/80`}
                  />
                </div>
              </div>
            ) : null}

            {signupError ? (
              <div
                role="alert"
                className="px-3 py-2 rounded-lg bg-red-500/10 border border-red-500/35 text-xs text-red-300"
              >
                {signupError}
              </div>
            ) : null}

            {/* Navigation Buttons */}
            <div className="flex items-center gap-2.5 pt-1">
              {signupStep > 1 ? (
                <button
                  type="button"
                  onClick={() => {
                    setSignupError('');
                    setSignupStep(1);
                  }}
                  className="px-4 py-3 rounded-xl bg-[#0B1322] border border-slate-700 hover:bg-slate-800 text-slate-200 text-xs font-semibold uppercase tracking-wider inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back</span>
                </button>
              ) : null}

              {signupStep < 2 ? (
                <button
                  type="button"
                  onClick={handleNextSignupStep}
                  className="flex-1 py-3 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs tracking-wider uppercase flex items-center justify-center gap-2 shadow-lg shadow-emerald-950/40 transition-colors cursor-pointer"
                >
                  <span>Next Step</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={signupSubmitting}
                  className="flex-1 py-3 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-slate-950 font-bold text-xs tracking-wider uppercase flex items-center justify-center gap-2 shadow-lg shadow-emerald-950/40 transition-colors cursor-pointer"
                >
                  {signupSubmitting ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4" />
                  )}
                  <span>{signupSubmitting ? 'SUBMITTING...' : 'SUBMIT FOR APPROVAL'}</span>
                </button>
              )}
            </div>

            <div className="pt-1 text-center">
              <button
                type="button"
                onClick={() => {
                  setSignupError('');
                  setMode('login');
                }}
                className="text-xs text-slate-400 hover:text-emerald-400 transition-colors cursor-pointer"
              >
                Already registered? Back to Login
              </button>
            </div>
          </form>
        ) : null}

        {/* MODE 3: STEP 3 — APPROVAL (registration received, pending decision) */}
        {mode === 'submitted' && submittedRecord ? (
          <div className="mt-6 space-y-5">
            {/* Step Progress Indicator — Step 3 active */}
            <div className="grid grid-cols-3 gap-2">
              {[
                { num: 1, label: '1. Identity' },
                { num: 2, label: '2. Security' },
                { num: 3, label: '3. Approval' },
              ].map((st) => (
                <div
                  key={st.num}
                  className={`rounded-lg px-2 py-2 text-center border text-[11px] font-semibold ${
                    st.num === 3
                      ? 'bg-amber-500/15 border-amber-500/70 text-amber-300'
                      : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400/90'
                  }`}
                >
                  {st.label}
                </div>
              ))}
            </div>

            {submitWarning ? (
              <div className="rounded-xl bg-red-500/[0.08] border border-red-500/40 px-4 py-3 text-xs text-red-200 leading-relaxed">
                <span className="font-bold">Warning:</span> {submitWarning}
              </div>
            ) : null}

            <div className="rounded-xl bg-amber-500/[0.07] border border-amber-500/35 p-5 text-center space-y-3">
              <div className="w-12 h-12 mx-auto rounded-full bg-amber-500/15 border border-amber-500/40 flex items-center justify-center">
                <Clock className="w-6 h-6 text-amber-400" />
              </div>
              <div className="text-[15px] font-bold text-white">
                Registration Request Received
              </div>
              <div>
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/15 border border-amber-500/50 text-amber-300 text-[11px] font-bold tracking-wider uppercase">
                  <Clock className="w-3 h-3" />
                  Status: Pending Approval
                </span>
              </div>
              <p className="text-xs text-slate-300 leading-relaxed text-left">
                Dear {submittedRecord.rank} {submittedRecord.name}, thank you for
                registering with OfficeMate. Your registration request has been
                received successfully and is now{' '}
                <span className="font-semibold text-amber-300">
                  pending approval by the Master Admin
                </span>
                . Once your request is approved, you will be able to log in using
                your BD No and the PIN you have chosen — cloud sync then starts
                automatically, with no separate cloud PIN. Members already in
                the Member Database do not need to register or wait for
                approval; they can log in directly. No further action is
                required from your side at this moment — please do not submit
                another registration while this request is under review.
              </p>
              <div className="rounded-lg bg-[#091220] border border-slate-800 p-3.5 text-xs space-y-1.5 text-left">
                <div className="flex justify-between gap-2">
                  <span className="text-slate-400">BD No:</span>
                  <span className="font-mono font-semibold text-white">
                    {submittedRecord.bdNo}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-400">Rank &amp; Name:</span>
                  <span className="font-semibold text-white text-right">
                    {submittedRecord.rank} {submittedRecord.name}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-400">Trade:</span>
                  <span className="text-slate-200">{submittedRecord.trade}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-400">Unit:</span>
                  <span className="text-emerald-300 font-medium">{submittedRecord.unit}</span>
                </div>
                {submittedRecord.createdAt ? (
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-400">Submitted On:</span>
                    <span className="text-slate-200">
                      {new Date(submittedRecord.createdAt).toLocaleString('en-GB', {
                        day: '2-digit',
                        month: 'short',
                        year: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                ) : null}
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                setUserId(submittedRecord.bdNo);
                setPin('');
                setError('');
                setMode('login');
              }}
              className="w-full py-3.5 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs tracking-wider uppercase flex items-center justify-center gap-2 shadow-lg shadow-emerald-950/50 transition-colors cursor-pointer"
            >
              <LogIn className="w-4 h-4" />
              <span>BACK TO LOGIN</span>
            </button>
          </div>
        ) : null}

        {/* Smart app install: the button matches the visitor's device —
            Android gets the APK, desktop gets the PC app setup, iPhone
            gets the Home Screen hint. Shown in the browser and inside the
            installed PWA; hidden only inside the native Android app, the
            Windows app, or when the Android app is already installed. */}
        {typeof window !== 'undefined' &&
        !isNativeShell &&
        !isWailsShell &&
        !appInstalled &&
        !installTapped ? (
          <div className="mt-7 pt-5 border-t border-slate-800/80">
            {downloadPlatform === 'android' ? (
              <a
                href="/OfficeMate.apk"
                download
                onClick={markInstallTapped}
                className="w-full py-3 px-4 rounded-xl bg-[#0B1322] border border-emerald-500/35 hover:bg-emerald-500/10 text-emerald-300 font-bold text-xs tracking-wider uppercase flex items-center justify-center gap-2 transition-colors"
              >
                <Smartphone className="w-4 h-4" />
                <span>Install Android App</span>
                <Download className="w-4 h-4" />
              </a>
            ) : downloadPlatform === 'ios' ? (
              <button
                type="button"
                onClick={() =>
                  setDownloadHint(
                    'In Safari, tap the Share button, then "Add to Home Screen" — OfficeMate will appear on your phone like an app.',
                  )
                }
                className="w-full py-3 px-4 rounded-xl bg-[#0B1322] border border-emerald-500/35 hover:bg-emerald-500/10 text-emerald-300 font-bold text-xs tracking-wider uppercase flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Smartphone className="w-4 h-4" />
                <span>Install iPhone App</span>
                <Download className="w-4 h-4" />
              </button>
            ) : (
              <a
                href="/OfficeMate-Setup.exe"
                download
                onClick={markInstallTapped}
                className="w-full py-3 px-4 rounded-xl bg-[#0B1322] border border-emerald-500/35 hover:bg-emerald-500/10 text-emerald-300 font-bold text-xs tracking-wider uppercase flex items-center justify-center gap-2 transition-colors"
              >
                <Monitor className="w-4 h-4" />
                <span>Install PC App</span>
                <Download className="w-4 h-4" />
              </a>
            )}
            <p
              className="mt-2 text-center text-[11px] text-slate-500"
              style={TIMES_FONT}
            >
              {downloadHint ||
                (downloadPlatform === 'desktop'
                  ? 'Tap Install and the setup file will download — when it finishes, open it to install OfficeMate with a desktop shortcut. Same account, your own private workspace.'
                  : downloadPlatform === 'android'
                    ? 'Tap Install and the app file will download — when it finishes, tap the download notification to install. Same account, your own private workspace.'
                    : 'Get OfficeMate on your phone — same account, your own private workspace.')}
            </p>
            {isStandalonePwa ? (
              <button
                type="button"
                onClick={markInstallTapped}
                className="mt-1.5 mx-auto block text-[11px] text-slate-500 underline underline-offset-2 hover:text-slate-300 transition-colors cursor-pointer"
                style={TIMES_FONT}
              >
                Already installed the app? Tap to hide this option
              </button>
            ) : null}
          </div>
        ) : null}

        {appVersionLabel ? (
          <p
            className="mt-5 text-center text-[11px] tracking-widest text-slate-500 uppercase"
            style={TIMES_FONT}
          >
            {appVersionLabel}
          </p>
        ) : null}
      </motion.div>
    </div>
  );
};
