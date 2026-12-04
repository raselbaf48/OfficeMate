import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronRight,
  CloudUpload,
  Download,
  Eye,
  EyeOff,
  HardDriveDownload,
  KeyRound,
  Loader2,
  Lock,
  Monitor,
  Moon,
  Palette,
  RefreshCw,
  Save,
  ShieldCheck,
  Sun,
  Upload,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { OfficeMateBackupPayload } from '../services/storage';
import type { CloudChoice } from '../services/cloudSync';
import type { UserFirebaseLink } from '../services/userFirebase';
import { FirebaseConnectWizard } from '../components/FirebaseConnectWizard';
import { normalizeUserScopeKey } from '../utils/userScopedStorage';
import { AnimationPace, AppSettings, LoggedInSession, ThemeMode } from '../types/models';
import { BACKDROP_TRANSITION, modalPanelVariants } from '../utils/motionConfig';
import { formatDateByPattern } from '../utils/placeholderEngine';

type SettingsSectionId = 'theme' | 'security' | 'backup' | 'cloud';

interface SettingsPageProps {
  settings: AppSettings;
  resolvedTheme: 'light' | 'dark';
  currentSession?: LoggedInSession | null;
  onSaveSettings: (s: AppSettings) => Promise<void>;
  onChangeLoginPin?: (input: {
    currentPin: string;
    newPin: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onBackupDownload: () => Promise<void>;
  onRestoreBackup: (payload: OfficeMateBackupPayload) => Promise<void>;
  cloudChoice?: CloudChoice | null;
  cloudLastSync?: string | null;
  onCloudLink?: () => Promise<void>;
  onCloudUnlink?: () => void;
  onCloudSyncNow?: () => Promise<void>;
  ownLink?: UserFirebaseLink | null;
  onOwnFirebaseLinked?: (link: UserFirebaseLink) => Promise<void>;
  onOwnFirebaseDisconnected?: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', msg: string) => void;
}

const THEME_OPTIONS: Array<{
  id: ThemeMode;
  name: string;
  subtitle: string;
  badge?: string;
  icon: React.ComponentType<{ className?: string }>;
  swatchTop: string;
  swatchCard: string;
  swatchAccent: string;
}> = [
  {
    id: 'light',
    name: 'Light',
    subtitle: 'Crisp daylight workspace',
    icon: Sun,
    swatchTop: '#F1F5F9',
    swatchCard: '#FFFFFF',
    swatchAccent: '#059669',
  },
  {
    id: 'dark',
    name: 'Dark',
    subtitle: 'Low-glare dark slate',
    icon: Moon,
    swatchTop: '#060B16',
    swatchCard: '#0C1526',
    swatchAccent: '#10B981',
  },
  {
    id: 'system',
    name: 'System',
    subtitle: 'Follows device preference',
    badge: 'Auto',
    icon: Monitor,
    swatchTop: 'linear-gradient(135deg, #F1F5F9 50%, #060B16 50%)',
    swatchCard: 'linear-gradient(135deg, #FFFFFF 50%, #0C1526 50%)',
    swatchAccent: '#10B981',
  },
];

const ANIMATION_PACES: Array<{
  id: AnimationPace;
  label: string;
  description: string;
}> = [
  {
    id: 'relaxed',
    label: 'Smooth',
    description: 'Fluid transitions across panels.',
  },
  {
    id: 'normal',
    label: 'Balanced',
    description: 'Standard crisp motion cues.',
  },
  {
    id: 'minimal',
    label: 'Minimal',
    description: 'Instant switching, low motion.',
  },
];

export const SettingsPage: React.FC<SettingsPageProps> = ({
  settings,
  resolvedTheme,
  currentSession,
  onSaveSettings,
  onChangeLoginPin,
  onBackupDownload,
  onRestoreBackup,
  cloudChoice,
  cloudLastSync,
  onCloudLink,
  onCloudUnlink,
  onCloudSyncNow,
  ownLink,
  onOwnFirebaseLinked,
  onOwnFirebaseDisconnected,
  onNotify,
}) => {
  const [activeSection, setActiveSection] = useState<SettingsSectionId | null>(null);
  const [showOwnWizard, setShowOwnWizard] = useState(false);
  const [disconnectingOwn, setDisconnectingOwn] = useState(false);
  const [form, setForm] = useState<AppSettings>({ ...settings });
  const [currentLoginPin, setCurrentLoginPin] = useState('');
  const [newLoginPin, setNewLoginPin] = useState('');
  const [confirmLoginPin, setConfirmLoginPin] = useState('');
  const [showLoginPins, setShowLoginPins] = useState(false);
  const [pinChangeError, setPinChangeError] = useState('');
  const [changingLoginPin, setChangingLoginPin] = useState(false);
  const restoreInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setForm({ ...settings });
  }, [settings]);

  useEffect(() => {
    if (!activeSection) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setActiveSection(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeSection]);

  const openSection = (id: SettingsSectionId) => {
    setForm({ ...settings });
    setCurrentLoginPin('');
    setNewLoginPin('');
    setConfirmLoginPin('');
    setShowLoginPins(false);
    setPinChangeError('');
    setActiveSection(id);
  };

  const closeSection = () => {
    setActiveSection(null);
  };

  const currentThemeMode: ThemeMode = form.themeMode ?? settings.themeMode ?? 'system';
  const activeThemeMeta =
    THEME_OPTIONS.find((t) => t.id === currentThemeMode) ?? THEME_OPTIONS[2];

  const activePace =
    ANIMATION_PACES.find((p) => p.id === (form.animationPace ?? settings.animationPace ?? 'relaxed')) ??
    ANIMATION_PACES[0];

  const handleSelectThemeMode = async (mode: ThemeMode) => {
    const next: AppSettings = { ...form, themeMode: mode };
    setForm(next);
    await onSaveSettings(next);
    const label = THEME_OPTIONS.find((t) => t.id === mode)?.name ?? mode;
    onNotify('success', `Theme set to ${label}.`);
  };

  const handleSelectPace = async (pace: AnimationPace) => {
    const next: AppSettings = { ...form, animationPace: pace };
    setForm(next);
    await onSaveSettings(next);
    const label = ANIMATION_PACES.find((p) => p.id === pace)?.label ?? pace;
    onNotify('success', `Animation pace set to ${label}.`);
  };

  const handleSaveSecurity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.pinEnabled && form.pinCode.trim().length < 4) {
      onNotify('error', 'PIN must be at least 4 digits when PIN lock is enabled.');
      return;
    }
    await onSaveSettings(form);
    onNotify('success', 'Screen lock preferences saved.');
    closeSection();
  };

  const handleSubmitLoginPinChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onChangeLoginPin || changingLoginPin) return;
    setPinChangeError('');

    const cleanCur = currentLoginPin.trim();
    const cleanNew = newLoginPin.trim();
    const cleanConfirm = confirmLoginPin.trim();

    if (!cleanCur) {
      setPinChangeError('Please enter your current Login PIN.');
      return;
    }
    if (cleanNew.length < 4) {
      setPinChangeError('New Login PIN must be at least 4 characters.');
      return;
    }
    if (cleanNew !== cleanConfirm) {
      setPinChangeError('New PIN and confirmation do not match.');
      return;
    }

    setChangingLoginPin(true);
    try {
      const res = await onChangeLoginPin({
        currentPin: cleanCur,
        newPin: cleanNew,
      });
      if (!res.ok) {
        setPinChangeError(res.error || 'Could not update Login PIN.');
        return;
      }
      setCurrentLoginPin('');
      setNewLoginPin('');
      setConfirmLoginPin('');
      onNotify('success', 'Login PIN updated & synced with Master Control.');
    } finally {
      setChangingLoginPin(false);
    }
  };

  const handleSaveBackupInterval = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSaveSettings(form);
    onNotify('success', 'Backup reminder interval updated.');
  };

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const payload = JSON.parse(text) as OfficeMateBackupPayload;
      await onRestoreBackup(payload);
      onNotify('success', 'Backup restored successfully.');
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Invalid backup JSON file.',
      );
    }
  };

  const themeStatusLabel =
    currentThemeMode === 'system'
      ? `System (${resolvedTheme === 'light' ? 'Light' : 'Dark'})`
      : activeThemeMeta.name;

  const settingsListItems: Array<{
    id: SettingsSectionId;
    title: string;
    description: string;
    statusText: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    {
      id: 'theme',
      title: 'Theme & Appearance',
      description: 'Light, Dark, or System mode and motion speed.',
      statusText: `${themeStatusLabel} · ${activePace.label}`,
      icon: Palette,
    },
    {
      id: 'security',
      title: 'Security & PIN Lock',
      description: 'Change your Login PIN or set an app-open screen lock.',
      statusText: settings.pinEnabled ? 'Login PIN · Screen Lock Enabled' : 'Login PIN · Screen Lock Off',
      icon: Lock,
    },
    {
      id: 'backup',
      title: 'Backup & Restore',
      description: 'Export or restore your workspace JSON backup.',
      statusText: settings.lastBackupAt
        ? `Last backup: ${formatDateByPattern(settings.lastBackupAt, settings.dateFormat)}`
        : `Reminder every ${settings.backupReminderDays}d`,
      icon: HardDriveDownload,
    },
    ...(currentSession && currentSession.role !== 'master' && onCloudLink
      ? [
          {
            id: 'cloud' as SettingsSectionId,
            title: 'Cloud Sync (Firebase)',
            description: 'Keep your private work in the cloud under your User ID, or on this device only.',
            statusText:
              cloudChoice === 'linked'
                ? cloudLastSync
                  ? `Linked · Last synced ${formatDateByPattern(cloudLastSync, settings.dateFormat)}`
                  : 'Linked to Firebase Cloud'
                : 'Local only — not linked',
            icon: CloudUpload,
          },
        ]
      : []),
  ];

  const activeItemMeta = settingsListItems.find((item) => item.id === activeSection) ?? null;

  return (
    <div className="space-y-4 max-w-2xl">
      <div>
        <h1 className="text-lg font-bold tracking-tight text-white">Settings</h1>
        <p className="text-xs text-slate-400 mt-0.5">
          Appearance, workspace lock, and local backup preferences.
        </p>
      </div>

      {/* Minimal Settings Option List */}
      <div className="rounded-2xl border border-slate-800/90 bg-[#091220] divide-y divide-slate-800/80 overflow-hidden shadow-sm">
        {settingsListItems.map((item) => {
          const Icon = item.icon;
          const isOpen = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => openSection(item.id)}
              className={`w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left transition-colors ${
                isOpen
                  ? 'bg-emerald-500/10'
                  : 'hover:bg-slate-800/45 active:bg-slate-800/65'
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-[#0F1B2E] border border-slate-700/80 flex items-center justify-center shrink-0 text-emerald-400">
                  <Icon className="w-4 h-4" />
                </div>

                <div className="min-w-0">
                  <div className="text-sm font-semibold text-white truncate">
                    {item.title}
                  </div>
                  <p className="text-xs text-slate-400 mt-0.5 line-clamp-1">
                    {item.description}
                  </p>
                  <div className="text-[11px] font-medium text-emerald-400 mt-0.5 truncate">
                    {item.statusText}
                  </div>
                </div>
              </div>

              <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
            </button>
          );
        })}
      </div>

      {/* Dedicated Modal Window for Selected Option */}
      <AnimatePresence>
        {activeSection && activeItemMeta ? (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={BACKDROP_TRANSITION}
            onClick={closeSection}
            className="no-print fixed inset-0 z-40 flex items-center justify-center bg-black/75 backdrop-blur-[3px] p-3 sm:p-5"
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-labelledby="settings-modal-title"
              variants={modalPanelVariants}
              initial="initial"
              animate="animate"
              exit="exit"
              onClick={(e) => e.stopPropagation()}
              className="bg-[#0C1526] border border-slate-700/80 rounded-2xl shadow-2xl w-full max-w-xl max-h-[88vh] flex flex-col overflow-hidden"
            >
              {/* Window Header */}
              <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between gap-3 shrink-0 bg-[#091220]">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-8 h-8 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0">
                    <activeItemMeta.icon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <h2
                      id="settings-modal-title"
                      className="text-sm sm:text-base font-bold text-white truncate"
                    >
                      {activeItemMeta.title}
                    </h2>
                    <p className="text-[11px] text-slate-400 truncate">
                      {activeItemMeta.description}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={closeSection}
                  className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition-colors shrink-0"
                  aria-label="Close settings window"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Window Content */}
              <div className="p-5 overflow-y-auto flex-1 space-y-5">
                {/* 1. Theme & Appearance */}
                {activeSection === 'theme' ? (
                  <div className="space-y-5">
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                          App Theme
                        </span>
                        <span className="text-[11px] font-medium text-emerald-400">
                          Active: {resolvedTheme === 'light' ? 'Light' : 'Dark'}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        {THEME_OPTIONS.map((opt) => {
                          const OptIcon = opt.icon;
                          const selected = currentThemeMode === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => void handleSelectThemeMode(opt.id)}
                              className={`p-3 rounded-xl border text-left transition-all flex flex-col justify-between gap-2.5 ${
                                selected
                                  ? 'border-emerald-500 bg-emerald-500/10 ring-1 ring-emerald-500/35'
                                  : 'border-slate-800 bg-[#111C31]/70 hover:border-slate-700 hover:bg-[#111C31]'
                              }`}
                            >
                              <div
                                className="w-full h-12 rounded-lg border border-slate-700/70 p-2 flex flex-col justify-between overflow-hidden"
                                style={{ background: opt.swatchTop }}
                              >
                                <div className="flex items-center justify-between">
                                  <span
                                    className="w-7 h-1.5 rounded-full"
                                    style={{ backgroundColor: opt.swatchAccent }}
                                  />
                                  <span
                                    className="w-2 h-2 rounded-full"
                                    style={{ backgroundColor: opt.swatchAccent }}
                                  />
                                </div>
                                <div
                                  className="w-full h-4 rounded border border-slate-500/20"
                                  style={{ background: opt.swatchCard }}
                                />
                              </div>

                              <div className="space-y-0.5">
                                <div className="flex items-center justify-between gap-1.5">
                                  <div className="flex items-center gap-1.5 min-w-0">
                                    <OptIcon
                                      className={`w-3.5 h-3.5 shrink-0 ${
                                        selected ? 'text-emerald-400' : 'text-slate-400'
                                      }`}
                                    />
                                    <span className="text-sm font-semibold text-white truncate">
                                      {opt.name}
                                    </span>
                                  </div>

                                  {selected ? (
                                    <span className="w-4 h-4 rounded-full bg-emerald-500 text-slate-950 flex items-center justify-center shrink-0">
                                      <Check className="w-3 h-3" />
                                    </span>
                                  ) : opt.badge ? (
                                    <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 shrink-0">
                                      {opt.badge}
                                    </span>
                                  ) : null}
                                </div>

                                <p className="text-[11px] text-slate-400 leading-snug">
                                  {opt.subtitle}
                                </p>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="pt-4 border-t border-slate-800 space-y-2.5">
                      <div className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                        Animation Pace
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        {ANIMATION_PACES.map((pace) => {
                          const selected =
                            (form.animationPace ?? 'relaxed') === pace.id;
                          return (
                            <button
                              key={pace.id}
                              type="button"
                              onClick={() => void handleSelectPace(pace.id)}
                              className={`p-3 rounded-xl border text-left transition-all ${
                                selected
                                  ? 'border-emerald-500 bg-emerald-500/10'
                                  : 'border-slate-800 bg-[#111C31]/70 hover:border-slate-700'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-semibold text-white">
                                  {pace.label}
                                </span>
                                {selected ? (
                                  <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                                ) : null}
                              </div>
                              <p className="text-[11px] text-slate-400 mt-1 leading-snug">
                                {pace.description}
                              </p>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="pt-2 flex justify-end">
                      <button
                        type="button"
                        onClick={closeSection}
                        className="px-4 py-2 text-xs font-semibold text-slate-950 bg-emerald-500 rounded-lg hover:bg-emerald-400 transition-colors"
                      >
                        Done
                      </button>
                    </div>
                  </div>
                ) : null}

                {/* 2. Security & PIN Lock */}
                {activeSection === 'security' ? (
                  <div className="space-y-4">
                    {currentSession && onChangeLoginPin ? (
                      <form
                        onSubmit={(e) => void handleSubmitLoginPinChange(e)}
                        className="p-4 rounded-xl bg-[#091220] border border-slate-800 space-y-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <KeyRound className="w-4 h-4 text-emerald-400 shrink-0" />
                            <div>
                              <div className="text-sm font-semibold text-white">
                                Change Login PIN
                              </div>
                              <div className="text-[11px] text-slate-400">
                                Account: {currentSession.role === 'master' ? 'Master Control' : `${currentSession.rank} ${currentSession.name}`.trim()} (ID: {currentSession.bd_no})
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => setShowLoginPins((v) => !v)}
                            className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-emerald-400 px-2 py-1 rounded-md border border-slate-800 bg-[#111C31]"
                          >
                            {showLoginPins ? (
                              <>
                                <EyeOff className="w-3.5 h-3.5" />
                                <span>Hide</span>
                              </>
                            ) : (
                              <>
                                <Eye className="w-3.5 h-3.5" />
                                <span>Show</span>
                              </>
                            )}
                          </button>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
                          <div>
                            <label className="block text-[11px] font-medium text-slate-300 mb-1">
                              Current PIN
                            </label>
                            <input
                              type={showLoginPins ? 'text' : 'password'}
                              inputMode="numeric"
                              value={currentLoginPin}
                              onChange={(e) => {
                                setCurrentLoginPin(e.target.value);
                                if (pinChangeError) setPinChangeError('');
                              }}
                              placeholder="Current PIN"
                              className="w-full px-3 py-2 text-xs bg-[#111C31] text-white border border-slate-700 rounded-lg font-mono focus:outline-none focus:border-emerald-500"
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] font-medium text-slate-300 mb-1">
                              New PIN (min 4)
                            </label>
                            <input
                              type={showLoginPins ? 'text' : 'password'}
                              inputMode="numeric"
                              value={newLoginPin}
                              onChange={(e) => {
                                setNewLoginPin(e.target.value);
                                if (pinChangeError) setPinChangeError('');
                              }}
                              placeholder="New PIN"
                              className="w-full px-3 py-2 text-xs bg-[#111C31] text-white border border-slate-700 rounded-lg font-mono focus:outline-none focus:border-emerald-500"
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] font-medium text-slate-300 mb-1">
                              Confirm New PIN
                            </label>
                            <input
                              type={showLoginPins ? 'text' : 'password'}
                              inputMode="numeric"
                              value={confirmLoginPin}
                              onChange={(e) => {
                                setConfirmLoginPin(e.target.value);
                                if (pinChangeError) setPinChangeError('');
                              }}
                              placeholder="Confirm PIN"
                              className="w-full px-3 py-2 text-xs bg-[#111C31] text-white border border-slate-700 rounded-lg font-mono focus:outline-none focus:border-emerald-500"
                            />
                          </div>
                        </div>

                        {pinChangeError ? (
                          <div
                            role="alert"
                            className="px-3 py-2 rounded-lg bg-red-500/10 border border-red-500/35 text-xs text-red-300"
                          >
                            {pinChangeError}
                          </div>
                        ) : null}

                        <div className="flex items-center justify-between gap-2 pt-1">
                          <span className="inline-flex items-center gap-1.5 text-[11px] text-emerald-400/90">
                            <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                            <span>Syncs live to Master Control</span>
                          </span>
                          <button
                            type="submit"
                            disabled={changingLoginPin}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-950 bg-emerald-500 rounded-lg hover:bg-emerald-400 disabled:opacity-60"
                          >
                            {changingLoginPin ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Save className="w-3.5 h-3.5" />
                            )}
                            <span>{changingLoginPin ? 'Updating...' : 'Update Login PIN'}</span>
                          </button>
                        </div>
                      </form>
                    ) : null}

                    <form onSubmit={handleSaveSecurity} className="space-y-4">
                      <div className="p-4 rounded-xl bg-[#091220] border border-slate-800 space-y-3">
                        <label className="flex items-center gap-2.5 text-sm font-medium text-slate-100 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={form.pinEnabled}
                            onChange={(e) =>
                              setForm({ ...form, pinEnabled: e.target.checked })
                            }
                            className="rounded border-slate-600"
                          />
                          <Lock className="w-4 h-4 text-emerald-400" />
                          <span>Require PIN Lock on App Open</span>
                        </label>
                        <p className="text-xs text-slate-400">
                          Prompt for a numeric PIN before displaying your workspace.
                        </p>

                        {form.pinEnabled ? (
                          <div className="pt-2">
                            <label className="block text-xs font-medium text-slate-300 mb-1.5">
                              Numeric PIN (4–6 digits)
                            </label>
                            <input
                              type="password"
                              inputMode="numeric"
                              value={form.pinCode}
                              onChange={(e) =>
                                setForm({ ...form, pinCode: e.target.value })
                              }
                              placeholder="Enter 4-6 digit PIN"
                              className="w-full max-w-xs px-3 py-2 text-sm bg-[#111C31] text-white border border-slate-700 rounded-lg font-mono focus:outline-none focus:border-emerald-500"
                            />
                          </div>
                        ) : null}
                      </div>

                      <div className="pt-2 border-t border-slate-800 flex items-center justify-end gap-2.5">
                        <button
                          type="button"
                          onClick={closeSection}
                          className="px-4 py-2 text-xs font-medium text-slate-200 bg-[#111C31] border border-slate-700 rounded-lg hover:bg-slate-800"
                        >
                          Close
                        </button>
                        <button
                          type="submit"
                          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-950 bg-emerald-500 rounded-lg hover:bg-emerald-400"
                        >
                          <Save className="w-4 h-4" />
                          <span>Save Screen Lock</span>
                        </button>
                      </div>
                    </form>
                  </div>
                ) : null}

                {/* 4. Cloud Sync (Firebase) */}
                {activeSection === 'cloud' ? (
                  <div className="space-y-4">
                    <div className="p-4 rounded-xl bg-[#091220] border border-slate-800 space-y-3">
                      <div className="text-xs text-slate-300 leading-relaxed">
                        Your workspace is private to your User ID (
                        {currentSession?.bd_no}).{' '}
                        {cloudChoice === 'linked' ? (
                          <>
                            It is{' '}
                            <span className="text-emerald-400 font-semibold">
                              {ownLink
                                ? 'linked to your own Firebase project'
                                : 'linked to Firebase Cloud'}
                            </span>
                            , so your documents and POR work follow you to any
                            device where you sign in.
                            {cloudLastSync ? (
                              <div className="mt-1.5 text-emerald-400 font-medium">
                                Last synced: {formatDateByPattern(cloudLastSync, settings.dateFormat)}
                              </div>
                            ) : null}
                          </>
                        ) : (
                          <>
                            It is currently kept{' '}
                            <span className="text-amber-300 font-semibold">on this device only</span>.
                            Link Firebase Cloud to keep a private cloud copy
                            under your User ID.
                          </>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {cloudChoice === 'linked' ? (
                          <>
                            <button
                              type="button"
                              onClick={() => void onCloudSyncNow?.()}
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold tracking-wide transition-colors cursor-pointer"
                            >
                              <RefreshCw className="w-3.5 h-3.5" />
                              Sync Now
                            </button>
                            <button
                              type="button"
                              onClick={() => onCloudUnlink?.()}
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0B1322] border border-slate-700/80 hover:bg-slate-800/60 text-slate-200 text-xs font-bold tracking-wide transition-colors cursor-pointer"
                            >
                              Switch to Local Only
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => void onCloudLink?.()}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold tracking-wide transition-colors cursor-pointer"
                          >
                            <CloudUpload className="w-3.5 h-3.5" />
                            Link Firebase Cloud
                          </button>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500 leading-relaxed">
                        While linked, changes sync automatically every couple
                        of minutes and again when you sign out. Nobody else
                        can see your cloud copy — it is stored under your
                        User ID only.
                      </p>
                    </div>

                    {/* Your Own Firebase */}
                    <div className="p-4 rounded-xl bg-[#091220] border border-slate-800 space-y-3">
                      <div className="text-xs text-slate-300 leading-relaxed">
                        {ownLink ? (
                          <>
                            <span className="text-emerald-400 font-semibold">Your own Firebase is connected.</span>
                            {' '}Your work syncs to your own project{' '}
                            <span className="font-mono text-slate-100">{ownLink.projectId}</span>
                            {ownLink.ownerEmail ? (
                              <> ({ownLink.ownerEmail})</>
                            ) : null}
                            . Signing in with your User ID reconnects it on any device.
                          </>
                        ) : (
                          <>
                            You can also connect <span className="text-slate-100 font-semibold">your own Firebase project</span> —
                            your work then syncs to a project in your own Google account
                            instead of the shared OfficeMate cloud. One-time setup, about a minute.
                          </>
                        )}
                      </div>
                      {showOwnWizard && !ownLink && currentSession ? (
                        <FirebaseConnectWizard
                          scope={normalizeUserScopeKey(currentSession.bd_no)}
                          userLabel={`${currentSession.rank} ${currentSession.name} · BD/${currentSession.bd_no}`}
                          onLinked={async (link) => {
                            await onOwnFirebaseLinked?.(link);
                            setShowOwnWizard(false);
                          }}
                          onCancel={() => setShowOwnWizard(false)}
                        />
                      ) : (
                        <div className="flex flex-wrap gap-2">
                          {ownLink ? (
                            <button
                              type="button"
                              disabled={disconnectingOwn}
                              onClick={async () => {
                                setDisconnectingOwn(true);
                                try {
                                  await onOwnFirebaseDisconnected?.();
                                } finally {
                                  setDisconnectingOwn(false);
                                }
                              }}
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0B1322] border border-slate-700/80 hover:bg-slate-800/60 text-slate-200 text-xs font-bold tracking-wide transition-colors disabled:opacity-60 cursor-pointer"
                            >
                              {disconnectingOwn ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
                              Disconnect My Firebase
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setShowOwnWizard(true)}
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold tracking-wide transition-colors cursor-pointer"
                            >
                              <CloudUpload className="w-3.5 h-3.5" />
                              Connect My Own Firebase
                            </button>
                          )}
                        </div>
                      )}
                      {ownLink && ownLink.linkedAt ? (
                        <p className="text-[11px] text-slate-500 leading-relaxed">
                          Linked {formatDateByPattern(ownLink.linkedAt, settings.dateFormat)}.
                          Disconnecting keeps your local work and switches sync back to the shared cloud.
                        </p>
                      ) : null}
                    </div>
                  </div>
                ) : null}

                {/* 3. Backup & Restore */}
                {activeSection === 'backup' ? (
                  <div className="space-y-4">
                    <div className="p-4 rounded-xl bg-[#091220] border border-slate-800 space-y-3">
                      <div className="text-xs text-slate-300 leading-relaxed">
                        Export or restore templates, personnel, settings, and document history as a portable JSON file.
                        {settings.lastBackupAt ? (
                          <div className="mt-1.5 text-emerald-400 font-medium">
                            Last backup: {formatDateByPattern(settings.lastBackupAt, settings.dateFormat)}
                          </div>
                        ) : null}
                      </div>

                      <div className="flex flex-wrap items-center gap-2.5 pt-1">
                        <input
                          ref={restoreInputRef}
                          type="file"
                          accept=".json,application/json"
                          onChange={handleRestoreFile}
                          className="hidden"
                        />
                        <button
                          type="button"
                          onClick={() => restoreInputRef.current?.click()}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-200 bg-[#111C31] border border-slate-700 rounded-lg hover:bg-slate-800"
                        >
                          <Upload className="w-4 h-4" />
                          <span>Restore JSON</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void onBackupDownload()}
                          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-950 bg-emerald-500 rounded-lg hover:bg-emerald-400"
                        >
                          <Download className="w-4 h-4" />
                          <span>Download Backup</span>
                        </button>
                      </div>
                    </div>

                    <form
                      onSubmit={handleSaveBackupInterval}
                      className="p-4 rounded-xl bg-[#091220] border border-slate-800 flex flex-col sm:flex-row sm:items-end justify-between gap-3"
                    >
                      <div className="flex-1">
                        <label className="block text-xs font-medium text-slate-300 mb-1.5">
                          Backup Reminder Interval (Days)
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={90}
                          value={form.backupReminderDays}
                          onChange={(e) =>
                            setForm({
                              ...form,
                              backupReminderDays: Number(e.target.value) || 7,
                            })
                          }
                          className="w-full max-w-[160px] px-3 py-2 text-sm bg-[#111C31] text-white border border-slate-700 rounded-lg"
                        />
                      </div>
                      <button
                        type="submit"
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-950 bg-emerald-500 rounded-lg hover:bg-emerald-400 self-start sm:self-auto"
                      >
                        <Save className="w-3.5 h-3.5" />
                        <span>Save Interval</span>
                      </button>
                    </form>

                    <div className="pt-2 border-t border-slate-800 flex justify-end">
                      <button
                        type="button"
                        onClick={closeSection}
                        className="px-4 py-2 text-xs font-medium text-slate-200 bg-[#111C31] border border-slate-700 rounded-lg hover:bg-slate-800"
                      >
                        Close
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>
            </motion.div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
};
