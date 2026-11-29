import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  Building2,
  Check,
  ChevronRight,
  Database,
  Download,
  FileSpreadsheet,
  HardDriveDownload,
  Lock,
  Monitor,
  Moon,
  Palette,
  Pencil,
  PenTool,
  Plus,
  RotateCcw,
  Save,
  Search,
  Sun,
  Trash2,
  Upload,
  Wrench,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import {
  DEFAULT_BAF_RANKS,
  DEFAULT_BAF_RANKS_BN,
  DEFAULT_BAF_TRADES,
  DEFAULT_BAF_TRADES_BN,
} from '../data/seedData';
import { OfficeMateBackupPayload } from '../services/storage';
import {
  AnimationPace,
  AppSettings,
  DateFormatOption,
  Person,
  Signer,
  ThemeMode,
} from '../types/models';
import { normalizeBdNo } from '../utils/airmenDatabase';
import { filterEnglishOnlyInput, filterNumericOnlyInput } from '../utils/bengaliPhonetic';
import {
  exportPersonnelToCsv,
  parseSpreadsheetPasteOrCsv,
} from '../utils/exporters';
import { BACKDROP_TRANSITION, modalPanelVariants } from '../utils/motionConfig';
import { formatDateByPattern } from '../utils/placeholderEngine';
import { sortBySeniority } from '../utils/porCombinedRenderer';

type SettingsSectionId =
  | 'theme'
  | 'database'
  | 'unit'
  | 'ranks'
  | 'trades'
  | 'signers'
  | 'security'
  | 'backup';

interface SettingsPageProps {
  settings: AppSettings;
  resolvedTheme: 'light' | 'dark';
  signers: Signer[];
  personnel: Person[];
  onSaveSettings: (s: AppSettings) => Promise<void>;
  onSaveSigner: (signer: Signer) => Promise<void>;
  onDeleteSigner: (signer: Signer) => void;
  onSavePerson: (person: Person) => Promise<void>;
  onBulkImport: (people: Person[]) => Promise<void>;
  onDeletePerson: (person: Person) => void;
  onBackupDownload: () => Promise<void>;
  onRestoreBackup: (payload: OfficeMateBackupPayload) => Promise<void>;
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
    subtitle: 'Clean daylight workspace with crisp white surfaces',
    icon: Sun,
    swatchTop: '#F1F5F9',
    swatchCard: '#FFFFFF',
    swatchAccent: '#059669',
  },
  {
    id: 'dark',
    name: 'Dark',
    subtitle: 'Low-glare dark navy & forest slate workspace',
    icon: Moon,
    swatchTop: '#060B16',
    swatchCard: '#0C1526',
    swatchAccent: '#10B981',
  },
  {
    id: 'system',
    name: 'System',
    subtitle: 'Automatically follows your device theme preference',
    badge: 'Default',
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
    label: 'Relaxed (Smooth)',
    description: 'Slow, fluid page and drawer transitions across the workspace.',
  },
  {
    id: 'normal',
    label: 'Balanced',
    description: 'Standard smooth transitions with crisp motion cues.',
  },
  {
    id: 'minimal',
    label: 'Minimal',
    description: 'Reduces animations for instant switching and lower motion.',
  },
];

export const SettingsPage: React.FC<SettingsPageProps> = ({
  settings,
  resolvedTheme,
  signers,
  personnel,
  onSaveSettings,
  onSaveSigner,
  onDeleteSigner,
  onSavePerson,
  onBulkImport,
  onDeletePerson,
  onBackupDownload,
  onRestoreBackup,
  onNotify,
}) => {
  const [activeSection, setActiveSection] = useState<SettingsSectionId | null>(null);
  const [form, setForm] = useState<AppSettings>({ ...settings });
  const [newRank, setNewRank] = useState('');
  const [newRankBn, setNewRankBn] = useState('');
  const [newTrade, setNewTrade] = useState('');
  const [newTradeBn, setNewTradeBn] = useState('');
  const [editingSigner, setEditingSigner] = useState<Signer | null>(null);
  const [dbSearch, setDbSearch] = useState('');
  const [editingPerson, setEditingPerson] = useState<Person | null>(null);
  const [showDbImport, setShowDbImport] = useState(false);
  const [dbPasteText, setDbPasteText] = useState('');
  const dbCsvInputRef = useRef<HTMLInputElement>(null);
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
    setForm({
      ...settings,
      ranksBn: settings.ranksBn?.length ? settings.ranksBn : [...DEFAULT_BAF_RANKS_BN],
      trades: settings.trades?.length ? settings.trades : [...DEFAULT_BAF_TRADES],
      tradesBn: settings.tradesBn?.length ? settings.tradesBn : [...DEFAULT_BAF_TRADES_BN],
    });
    setEditingSigner(null);
    setEditingPerson(null);
    setShowDbImport(false);
    setDbPasteText('');
    setDbSearch('');
    setNewRank('');
    setNewRankBn('');
    setNewTrade('');
    setNewTradeBn('');
    setActiveSection(id);
  };

  const closeSection = () => {
    setActiveSection(null);
    setEditingSigner(null);
    setEditingPerson(null);
    setShowDbImport(false);
    setDbPasteText('');
    setDbSearch('');
    setNewRank('');
    setNewRankBn('');
    setNewTrade('');
    setNewTradeBn('');
  };

  const sortedDatabase = useMemo(
    () =>
      sortBySeniority(personnel).map((person, index) => ({
        serNo: String(index + 1).padStart(2, '0'),
        person,
      })),
    [personnel],
  );

  const filteredDatabase = useMemo(() => {
    const q = dbSearch.trim().toLowerCase();
    if (!q) return sortedDatabase;
    return sortedDatabase.filter(({ person }) =>
      `${person.bd_no} ${person.rank} ${person.name} ${person.name_bn ?? ''} ${person.trade} ${person.unit}`
        .toLowerCase()
        .includes(q),
    );
  }, [sortedDatabase, dbSearch]);

  const dbParsedPreview = useMemo(() => {
    if (!dbPasteText.trim()) return [];
    return parseSpreadsheetPasteOrCsv(dbPasteText);
  }, [dbPasteText]);

  const handleOpenNewAirman = () => {
    const now = new Date().toISOString();
    setShowDbImport(false);
    setEditingPerson({
      id: `person-${Date.now()}`,
      bd_no: '',
      rank: settings.ranks[0] ?? 'LAC',
      name: '',
      name_bn: '',
      trade: '',
      unit: settings.defaultUnit,
      phone: '',
      notes: '',
      createdAt: now,
      updatedAt: now,
    });
  };

  const handleSaveAirmanForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPerson) return;
    const cleanBd = normalizeBdNo(editingPerson.bd_no);
    if (!cleanBd || !editingPerson.name.trim()) {
      onNotify('error', 'BD No and Name are required.');
      return;
    }
    const now = new Date().toISOString();
    const existingByBd = personnel.find(
      (p) => normalizeBdNo(p.bd_no) === cleanBd && p.id !== editingPerson.id,
    );
    const recordToSave: Person = existingByBd
      ? {
          ...existingByBd,
          bd_no: cleanBd,
          rank: editingPerson.rank.trim() || existingByBd.rank,
          name: editingPerson.name.trim(),
          name_bn: editingPerson.name_bn?.trim() || existingByBd.name_bn,
          trade: editingPerson.trade.trim() || existingByBd.trade,
          unit: editingPerson.unit.trim() || existingByBd.unit || settings.defaultUnit,
          updatedAt: now,
        }
      : {
          ...editingPerson,
          bd_no: cleanBd,
          name: editingPerson.name.trim(),
          name_bn: editingPerson.name_bn?.trim() || undefined,
          unit: editingPerson.unit.trim() || settings.defaultUnit,
          updatedAt: now,
        };

    await onSavePerson(recordToSave);
    setEditingPerson(null);
    onNotify('success', `Saved BD/${recordToSave.bd_no} ${recordToSave.rank} ${recordToSave.name}.`);
  };

  const handleConfirmDbImport = async () => {
    if (dbParsedPreview.length === 0) {
      onNotify('error', 'No valid rows detected.');
      return;
    }
    const now = new Date().toISOString();
    const existingByBd = new Map<string, Person>();
    for (const p of personnel) {
      const k = normalizeBdNo(p.bd_no);
      if (k) existingByBd.set(k, p);
    }

    const mapped: Person[] = dbParsedPreview
      .filter((r) => (r.bd_no && r.bd_no.trim()) || (r.name && r.name.trim()))
      .map((r, idx) => {
        const normBd = normalizeBdNo(r.bd_no) || (r.bd_no ?? '').trim();
        const prev = normBd ? existingByBd.get(normBd) : undefined;
        return {
          id: prev?.id ?? `person-${Date.now()}-${idx}`,
          bd_no: normBd,
          rank: (r.rank ?? '').trim() || prev?.rank || '',
          name: (r.name ?? '').trim() || prev?.name || '',
          name_bn: prev?.name_bn,
          unit: (r.unit ?? '').trim() || prev?.unit || settings.defaultUnit,
          trade: (r.trade ?? '').trim() || prev?.trade || '',
          phone: (r.phone ?? '').trim() || prev?.phone || '',
          notes: (r.notes ?? '').trim() || prev?.notes || '',
          createdAt: prev?.createdAt ?? now,
          updatedAt: now,
        };
      });

    await onBulkImport(mapped);
    setDbPasteText('');
    setShowDbImport(false);
    onNotify('success', `Imported ${mapped.length} airmen record(s) into Database.`);
  };

  const handleDbCsvFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const text = await file.text();
    setDbPasteText(text);
    setShowDbImport(true);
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

  const handleSaveUnitSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSaveSettings(form);
    onNotify('success', 'Unit defaults & formatting saved.');
    closeSection();
  };

  const handleSaveRanks = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSaveSettings(form);
    onNotify('success', 'Rank dropdown list updated.');
    closeSection();
  };

  const handleSaveTrades = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSaveSettings(form);
    onNotify('success', 'Trade dropdown list updated.');
    closeSection();
  };

  const handleSaveSecurity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.pinEnabled && form.pinCode.trim().length < 4) {
      onNotify('error', 'PIN must be at least 4 digits when PIN lock is enabled.');
      return;
    }
    await onSaveSettings(form);
    onNotify('success', 'Security & PIN preferences saved.');
    closeSection();
  };

  const handleSaveBackupInterval = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSaveSettings(form);
    onNotify('success', 'Backup reminder interval updated.');
  };

  const handleAddRank = () => {
    const trimmed = newRank.trim();
    if (!trimmed) return;
    if (form.ranks.includes(trimmed)) {
      onNotify('info', 'Rank already exists in the list.');
      return;
    }
    setForm((p) => ({ ...p, ranks: [...p.ranks, trimmed] }));
    setNewRank('');
  };

  const handleAddRankBn = () => {
    const trimmed = newRankBn.trim();
    if (!trimmed) return;
    const currentRanksBn = form.ranksBn?.length ? form.ranksBn : DEFAULT_BAF_RANKS_BN;
    if (currentRanksBn.includes(trimmed)) {
      onNotify('info', 'Bangla rank already exists in the list.');
      return;
    }
    setForm((p) => ({ ...p, ranksBn: [...currentRanksBn, trimmed] }));
    setNewRankBn('');
  };

  const handleAddTrade = () => {
    const trimmed = newTrade.trim();
    if (!trimmed) return;
    const currentTrades = form.trades?.length ? form.trades : DEFAULT_BAF_TRADES;
    if (currentTrades.some((t) => t.toLowerCase() === trimmed.toLowerCase())) {
      onNotify('info', 'Trade already exists in the list.');
      return;
    }
    setForm((p) => ({ ...p, trades: [...currentTrades, trimmed] }));
    setNewTrade('');
  };

  const handleAddTradeBn = () => {
    const trimmed = newTradeBn.trim();
    if (!trimmed) return;
    const currentTradesBn = form.tradesBn?.length ? form.tradesBn : DEFAULT_BAF_TRADES_BN;
    if (currentTradesBn.includes(trimmed)) {
      onNotify('info', 'Bangla trade already exists in the list.');
      return;
    }
    setForm((p) => ({ ...p, tradesBn: [...currentTradesBn, trimmed] }));
    setNewTradeBn('');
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

  const handleSaveSignerForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSigner) return;
    if (!editingSigner.role.trim() || !editingSigner.name.trim()) {
      onNotify('error', 'Role and Name are required for a signer profile.');
      return;
    }
    await onSaveSigner(editingSigner);
    setEditingSigner(null);
    onNotify('success', 'Signer profile saved.');
  };

  const themeStatusLabel =
    currentThemeMode === 'system'
      ? `System (${resolvedTheme === 'light' ? 'Light' : 'Dark'} active)`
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
      description: 'Switch between Light, Dark, or System appearance and animation pace.',
      statusText: `${themeStatusLabel} · ${activePace.label}`,
      icon: Palette,
    },
    {
      id: 'database',
      title: 'Database',
      description: 'Airmen nominal database (Ser No, BD No, Rank, Name, Trade, Unit) for BD/No autofill across all forms.',
      statusText: `${personnel.length} saved airm${personnel.length === 1 ? 'an' : 'en'}`,
      icon: Database,
    },
    {
      id: 'unit',
      title: 'Unit Defaults & Formatting',
      description: 'Configure default unit name, date format, font family, and font size.',
      statusText: `${settings.defaultUnit} · ${settings.dateFormat} · ${settings.defaultFont} ${settings.defaultFontSize}pt`,
      icon: Building2,
    },
    {
      id: 'ranks',
      title: 'Rank Dropdown List',
      description: 'Add, remove, or restore standard BAF ranks shown across forms.',
      statusText: `${settings.ranks.length} configured ranks`,
      icon: Award,
    },
    {
      id: 'trades',
      title: 'Trade Dropdown List',
      description: 'Manage BAF trades and custom trades added from document forms.',
      statusText: `${(settings.trades?.length ? settings.trades : DEFAULT_BAF_TRADES).length} configured trades`,
      icon: Wrench,
    },
    {
      id: 'signers',
      title: 'Signer Profiles',
      description: 'Manage Document Clerk, Adjutant, and Commanding Officer signature blocks.',
      statusText: `${signers.length} saved signer${signers.length === 1 ? '' : 's'}`,
      icon: PenTool,
    },
    {
      id: 'security',
      title: 'Security & PIN Lock',
      description: 'Require a numeric PIN screen lock whenever OfficeMate is opened.',
      statusText: settings.pinEnabled ? 'PIN Lock Enabled' : 'PIN Lock Disabled',
      icon: Lock,
    },
    {
      id: 'backup',
      title: 'Backup & Restore',
      description: 'Export local database JSON backups, restore data, and set reminder intervals.',
      statusText: settings.lastBackupAt
        ? `Last backup: ${formatDateByPattern(settings.lastBackupAt, settings.dateFormat)} · Every ${settings.backupReminderDays}d`
        : `No backup recorded yet · Reminder every ${settings.backupReminderDays}d`,
      icon: HardDriveDownload,
    },
  ];

  const activeItemMeta = settingsListItems.find((item) => item.id === activeSection) ?? null;

  return (
    <div className="space-y-5 max-w-3xl">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-white">Settings</h1>
        <p className="text-xs text-slate-400 mt-1">
          Select an option below to configure it in a dedicated window.
        </p>
      </div>

      {/* Vertical Settings Option List */}
      <div className="rounded-2xl border border-slate-800/90 bg-[#091220] divide-y divide-slate-800/80 overflow-hidden shadow-sm">
        {settingsListItems.map((item) => {
          const Icon = item.icon;
          const isOpen = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => openSection(item.id)}
              className={`w-full px-4 sm:px-5 py-4 flex items-center justify-between gap-4 text-left transition-colors ${
                isOpen
                  ? 'bg-emerald-500/10'
                  : 'hover:bg-slate-800/45 active:bg-slate-800/65'
              }`}
            >
              <div className="flex items-start sm:items-center gap-3.5 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-[#0F1B2E] border border-slate-700/80 flex items-center justify-center shrink-0 text-emerald-400">
                  <Icon className="w-5 h-5" />
                </div>

                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-white truncate">
                      {item.title}
                    </span>
                  </div>
                  <p className="text-xs text-slate-400 mt-0.5 line-clamp-1">
                    {item.description}
                  </p>
                  <div className="text-[11px] font-medium text-emerald-400 mt-1 truncate">
                    {item.statusText}
                  </div>
                </div>
              </div>

              <div className="shrink-0 flex items-center gap-1.5 text-slate-400">
                <span className="hidden sm:inline text-[11px] font-medium text-slate-400">
                  Configure
                </span>
                <ChevronRight className="w-4 h-4 text-slate-400" />
              </div>
            </button>
          );
        })}
      </div>

      {/* Dedicated Modal Window for the Clicked Setting Option */}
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
              className={`bg-[#0C1526] border border-slate-700/80 rounded-2xl shadow-2xl w-full ${
                activeSection === 'database' ? 'max-w-4xl' : 'max-w-2xl'
              } max-h-[88vh] flex flex-col overflow-hidden`}
            >
              {/* Window Header */}
              <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between gap-3 shrink-0 bg-[#091220]">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0">
                    <activeItemMeta.icon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <h2
                      id="settings-modal-title"
                      className="text-base font-bold text-white truncate"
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
                  <div className="space-y-6">
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                          App Theme
                        </span>
                        <span className="text-[11px] font-medium text-emerald-400">
                          Active: {resolvedTheme === 'light' ? 'Light' : 'Dark'}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        {THEME_OPTIONS.map((opt) => {
                          const OptIcon = opt.icon;
                          const selected = currentThemeMode === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => void handleSelectThemeMode(opt.id)}
                              className={`p-3.5 rounded-xl border text-left transition-all flex flex-col justify-between gap-3 ${
                                selected
                                  ? 'border-emerald-500 bg-emerald-500/10 ring-1 ring-emerald-500/35'
                                  : 'border-slate-800 bg-[#111C31]/70 hover:border-slate-700 hover:bg-[#111C31]'
                              }`}
                            >
                              {/* Mini theme preview mockup */}
                              <div
                                className="w-full h-14 rounded-lg border border-slate-700/70 p-2 flex flex-col justify-between overflow-hidden"
                                style={{ background: opt.swatchTop }}
                              >
                                <div className="flex items-center justify-between">
                                  <span
                                    className="w-8 h-1.5 rounded-full"
                                    style={{ backgroundColor: opt.swatchAccent }}
                                  />
                                  <span
                                    className="w-2 h-2 rounded-full"
                                    style={{ backgroundColor: opt.swatchAccent }}
                                  />
                                </div>
                                <div
                                  className="w-full h-5 rounded border border-slate-500/20"
                                  style={{ background: opt.swatchCard }}
                                />
                              </div>

                              <div className="space-y-1">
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

                    <div className="pt-4 border-t border-slate-800 space-y-3">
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

                {/* 1b. Airmen Database */}
                {activeSection === 'database' ? (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2.5">
                      <div className="relative flex-1 min-w-[220px]">
                        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          value={dbSearch}
                          onChange={(e) => setDbSearch(e.target.value)}
                          placeholder="Search by BD No, Rank, Name, Trade, or Unit..."
                          className="w-full pl-9 pr-8 py-2 text-xs bg-[#111C31] text-white border border-slate-700 rounded-lg focus:outline-none focus:border-emerald-500"
                        />
                        {dbSearch ? (
                          <button
                            type="button"
                            onClick={() => setDbSearch('')}
                            aria-label="Clear search"
                            className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        ) : null}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <input
                          ref={dbCsvInputRef}
                          type="file"
                          accept=".csv,.tsv,.txt"
                          onChange={handleDbCsvFile}
                          className="hidden"
                        />
                        <button
                          type="button"
                          onClick={() => exportPersonnelToCsv(sortedDatabase.map((d) => d.person))}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-200 bg-[#111C31] border border-slate-700 rounded-lg hover:bg-slate-800"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Export CSV</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingPerson(null);
                            setShowDbImport((v) => !v);
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-200 bg-[#111C31] border border-slate-700 rounded-lg hover:bg-slate-800"
                        >
                          <FileSpreadsheet className="w-3.5 h-3.5" />
                          <span>Import CSV / Excel</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleOpenNewAirman}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-950 bg-emerald-500 rounded-lg hover:bg-emerald-400"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Add Airman</span>
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-[11px] text-slate-400">
                      <span>
                        Any airman entered across POR or document forms is automatically saved here and autofills by BD No.
                      </span>
                      <span className="tabular-nums shrink-0 ml-2 text-emerald-400 font-medium">
                        {filteredDatabase.length} of {personnel.length}
                      </span>
                    </div>

                    {editingPerson ? (
                      <form
                        onSubmit={handleSaveAirmanForm}
                        className="border border-emerald-500/35 bg-emerald-500/5 rounded-xl p-4 space-y-3 text-xs"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-white">
                            {personnel.some((p) => p.id === editingPerson.id)
                              ? 'Edit Airman Record'
                              : 'Add Airman Record'}
                          </span>
                          <button
                            type="button"
                            onClick={() => setEditingPerson(null)}
                            className="text-slate-400 hover:text-white"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                          <div>
                            <label className="block text-[11px] font-medium text-slate-300 mb-1">
                              BD No *
                            </label>
                            <input
                              type="text"
                              inputMode="numeric"
                              required
                              placeholder="e.g. 466823"
                              value={editingPerson.bd_no}
                              onChange={(e) =>
                                setEditingPerson({
                                  ...editingPerson,
                                  bd_no: filterNumericOnlyInput(e.target.value, 'en'),
                                })
                              }
                              className="w-full px-2.5 py-2 border border-slate-700 rounded-lg bg-[#111C31] text-white font-mono"
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] font-medium text-slate-300 mb-1">
                              Rank *
                            </label>
                            {(() => {
                              const rankOpts =
                                editingPerson.rank &&
                                !settings.ranks.some(
                                  (r) => r.toLowerCase() === editingPerson.rank.trim().toLowerCase(),
                                )
                                  ? [...settings.ranks, editingPerson.rank.trim()]
                                  : settings.ranks;
                              return (
                                <select
                                  value={editingPerson.rank}
                                  onChange={(e) =>
                                    setEditingPerson({ ...editingPerson, rank: e.target.value })
                                  }
                                  className="w-full px-2.5 py-2 border border-slate-700 rounded-lg bg-[#111C31] text-white"
                                >
                                  <option value="">Select Rank...</option>
                                  {rankOpts.map((r) => (
                                    <option key={r} value={r}>
                                      {r}
                                    </option>
                                  ))}
                                </select>
                              );
                            })()}
                          </div>

                          <div>
                            <label className="block text-[11px] font-medium text-slate-300 mb-1">
                              Name *
                            </label>
                            <input
                              type="text"
                              required
                              placeholder="Full Name"
                              value={editingPerson.name}
                              onChange={(e) =>
                                setEditingPerson({
                                  ...editingPerson,
                                  name: filterEnglishOnlyInput(e.target.value),
                                })
                              }
                              className="w-full px-2.5 py-2 border border-slate-700 rounded-lg bg-[#111C31] text-white"
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] font-medium text-slate-300 mb-1">
                              Trade
                            </label>
                            {(() => {
                              const baseTrades = settings.trades?.length
                                ? settings.trades
                                : DEFAULT_BAF_TRADES;
                              const curTrade = (editingPerson.trade ?? '').trim();
                              const matchedTrade =
                                baseTrades.find(
                                  (t) => t.toLowerCase() === curTrade.toLowerCase(),
                                ) ?? curTrade;
                              const tradeOpts =
                                matchedTrade && !baseTrades.includes(matchedTrade)
                                  ? [...baseTrades, matchedTrade]
                                  : baseTrades;
                              return (
                                <select
                                  value={matchedTrade}
                                  onChange={(e) =>
                                    setEditingPerson({ ...editingPerson, trade: e.target.value })
                                  }
                                  className="w-full px-2.5 py-2 border border-slate-700 rounded-lg bg-[#111C31] text-white"
                                >
                                  <option value="">Select Trade...</option>
                                  {tradeOpts.map((t) => (
                                    <option key={t} value={t}>
                                      {t}
                                    </option>
                                  ))}
                                </select>
                              );
                            })()}
                          </div>

                          <div>
                            <label className="block text-[11px] font-medium text-slate-300 mb-1">
                              Unit
                            </label>
                            <input
                              type="text"
                              placeholder={settings.defaultUnit}
                              value={editingPerson.unit}
                              onChange={(e) =>
                                setEditingPerson({
                                  ...editingPerson,
                                  unit: filterEnglishOnlyInput(e.target.value),
                                })
                              }
                              className="w-full px-2.5 py-2 border border-slate-700 rounded-lg bg-[#111C31] text-white"
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] font-medium text-slate-300 mb-1">
                              Name (Bangla, Optional)
                            </label>
                            <input
                              type="text"
                              placeholder="বাংলা নাম (ঐচ্ছিক)"
                              value={editingPerson.name_bn ?? ''}
                              onChange={(e) =>
                                setEditingPerson({ ...editingPerson, name_bn: e.target.value })
                              }
                              className="w-full px-2.5 py-2 border border-slate-700 rounded-lg bg-[#111C31] text-white"
                            />
                          </div>
                        </div>

                        <div className="flex justify-end gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => setEditingPerson(null)}
                            className="px-3 py-1.5 bg-[#111C31] border border-slate-700 rounded-lg text-slate-200"
                          >
                            Cancel
                          </button>
                          <button
                            type="submit"
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-emerald-500 text-slate-950 rounded-lg font-semibold hover:bg-emerald-400"
                          >
                            <Save className="w-3.5 h-3.5" />
                            <span>Save Airman</span>
                          </button>
                        </div>
                      </form>
                    ) : null}

                    {showDbImport ? (
                      <div className="border border-slate-700 bg-[#091220] rounded-xl p-4 space-y-3 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-white">
                            Import Airmen from CSV or Excel Paste
                          </span>
                          <button
                            type="button"
                            onClick={() => dbCsvInputRef.current?.click()}
                            className="inline-flex items-center gap-1 text-emerald-400 font-medium hover:underline"
                          >
                            <Upload className="w-3.5 h-3.5" />
                            <span>Load .csv file</span>
                          </button>
                        </div>
                        <textarea
                          rows={4}
                          value={dbPasteText}
                          onChange={(e) => setDbPasteText(e.target.value)}
                          placeholder={`BD/No\tRank\tName\tTrade\tUnit\n466823\tSgt\tA G M Musa\tMTOF\t155 UASU BAF`}
                          className="w-full px-3 py-2 text-xs font-mono bg-[#111C31] text-white border border-slate-700 rounded-lg focus:outline-none focus:border-emerald-500"
                        />
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-emerald-400">
                            {dbParsedPreview.length > 0
                              ? `${dbParsedPreview.length} row(s) detected`
                              : 'Paste tab-separated Excel rows or CSV'}
                          </span>
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => setShowDbImport(false)}
                              className="px-3 py-1.5 bg-[#111C31] border border-slate-700 rounded-lg text-slate-200"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              disabled={dbParsedPreview.length === 0}
                              onClick={() => void handleConfirmDbImport()}
                              className="px-3.5 py-1.5 bg-emerald-500 text-slate-950 rounded-lg font-semibold disabled:opacity-50"
                            >
                              Import {dbParsedPreview.length} Row(s)
                            </button>
                          </div>
                        </div>
                      </div>
                    ) : null}

                    <div className="border border-slate-800 rounded-xl bg-[#091220] overflow-hidden">
                      {filteredDatabase.length === 0 ? (
                        <div className="px-4 py-10 text-center text-xs text-slate-400">
                          {personnel.length === 0
                            ? 'No airmen records saved yet. Enter an airman in any form or click Add Airman.'
                            : 'No matching airmen found.'}
                        </div>
                      ) : (
                        <div className="max-h-[46vh] overflow-auto">
                          <table className="w-full text-left border-collapse text-xs">
                            <thead className="sticky top-0 z-10 bg-[#0F1B2E] border-b border-slate-800 text-[11px] font-semibold uppercase tracking-wide text-slate-300">
                              <tr>
                                <th className="py-2.5 px-3 text-center w-16">Ser No</th>
                                <th className="py-2.5 px-3 text-center w-24">BD No</th>
                                <th className="py-2.5 px-3 text-center w-20">Rank</th>
                                <th className="py-2.5 px-3">Name</th>
                                <th className="py-2.5 px-3">Trade</th>
                                <th className="py-2.5 px-3">Unit</th>
                                <th className="py-2.5 px-3 text-right w-20">Actions</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-800/70">
                              {filteredDatabase.map(({ serNo, person: p }) => (
                                <tr key={p.id} className="hover:bg-[#111C31]/80 transition-colors">
                                  <td className="py-2 px-3 text-center text-slate-400 tabular-nums">
                                    {serNo}
                                  </td>
                                  <td className="py-2 px-3 text-center font-mono text-emerald-400 tabular-nums">
                                    {p.bd_no}
                                  </td>
                                  <td className="py-2 px-3 text-center font-medium text-slate-200">
                                    {p.rank || '—'}
                                  </td>
                                  <td className="py-2 px-3 text-white">
                                    <div>{p.name}</div>
                                    {p.name_bn && p.name_bn !== p.name ? (
                                      <div className="text-[11px] text-slate-400">{p.name_bn}</div>
                                    ) : null}
                                  </td>
                                  <td className="py-2 px-3 text-slate-300">{p.trade || '—'}</td>
                                  <td className="py-2 px-3 text-slate-400">{p.unit || '—'}</td>
                                  <td className="py-2 px-3 text-right">
                                    <div className="inline-flex items-center gap-1">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setShowDbImport(false);
                                          setEditingPerson({ ...p });
                                        }}
                                        className="p-1 text-slate-400 hover:text-white hover:bg-slate-800 rounded"
                                        title="Edit airman"
                                      >
                                        <Pencil className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => onDeletePerson(p)}
                                        className="p-1 text-slate-400 hover:text-red-400 hover:bg-red-500/10 rounded"
                                        title="Delete airman"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>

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

                {/* 2. Unit Defaults & Formatting */}
                {activeSection === 'unit' ? (
                  <form onSubmit={handleSaveUnitSettings} className="space-y-5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                      <div>
                        <label className="block text-xs font-medium text-slate-300 mb-1.5">
                          Default Unit / Base
                        </label>
                        <input
                          type="text"
                          value={form.defaultUnit}
                          onChange={(e) =>
                            setForm({ ...form, defaultUnit: e.target.value })
                          }
                          className="w-full px-3 py-2 bg-[#111C31] text-white border border-slate-700 rounded-lg focus:outline-none focus:border-emerald-500"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-slate-300 mb-1.5">
                          Date Format
                        </label>
                        <select
                          value={form.dateFormat}
                          onChange={(e) =>
                            setForm({
                              ...form,
                              dateFormat: e.target.value as DateFormatOption,
                            })
                          }
                          className="w-full px-3 py-2 bg-[#111C31] text-white border border-slate-700 rounded-lg focus:outline-none focus:border-emerald-500"
                        >
                          <option value="DD Mon YY">DD Mon YY (e.g. 16 Oct 26)</option>
                          <option value="DD MMM YYYY">DD MMM YYYY (e.g. 16 Oct 2026)</option>
                          <option value="DD/MM/YYYY">DD/MM/YYYY (e.g. 16/10/2026)</option>
                          <option value="YYYY-MM-DD">YYYY-MM-DD (e.g. 2026-10-16)</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-slate-300 mb-1.5">
                          Default Document Font
                        </label>
                        <select
                          value={form.defaultFont}
                          onChange={(e) =>
                            setForm({ ...form, defaultFont: e.target.value })
                          }
                          className="w-full px-3 py-2 bg-[#111C31] text-white border border-slate-700 rounded-lg focus:outline-none focus:border-emerald-500"
                        >
                          <option value="Arial">Arial (English 12pt)</option>
                          <option value="SutonnyMJ">SutonnyMJ (Bangla 14pt)</option>
                          <option value="Times New Roman">Times New Roman</option>
                          <option value="Noto Sans Bengali">Noto Sans Bengali</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-slate-300 mb-1.5">
                          Default Font Size (pt)
                        </label>
                        <input
                          type="number"
                          min={9}
                          max={16}
                          value={form.defaultFontSize}
                          onChange={(e) =>
                            setForm({
                              ...form,
                              defaultFontSize: Number(e.target.value) || 12,
                            })
                          }
                          className="w-full px-3 py-2 bg-[#111C31] text-white border border-slate-700 rounded-lg focus:outline-none focus:border-emerald-500"
                        />
                      </div>
                    </div>

                    <div className="pt-2 border-t border-slate-800 flex items-center justify-end gap-2.5">
                      <button
                        type="button"
                        onClick={closeSection}
                        className="px-4 py-2 text-xs font-medium text-slate-200 bg-[#111C31] border border-slate-700 rounded-lg hover:bg-slate-800"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-950 bg-emerald-500 rounded-lg hover:bg-emerald-400"
                      >
                        <Save className="w-4 h-4" />
                        <span>Save Changes</span>
                      </button>
                    </div>
                  </form>
                ) : null}

                {/* 3. Rank Dropdown List */}
                {activeSection === 'ranks' ? (
                  <form onSubmit={handleSaveRanks} className="space-y-5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-200">
                        Active Ranks ({form.ranks.length})
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setForm({ ...form, ranks: [...DEFAULT_BAF_RANKS] })
                        }
                        className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-white transition-colors"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Reset to BAF defaults</span>
                      </button>
                    </div>

                    <div className="flex flex-wrap gap-2 p-3.5 rounded-xl bg-[#091220] border border-slate-800 max-h-56 overflow-y-auto">
                      {form.ranks.map((r) => (
                        <span
                          key={r}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs bg-[#111C31] text-slate-100 rounded-md border border-slate-700"
                        >
                          <span>{r}</span>
                          <button
                            type="button"
                            onClick={() =>
                              setForm({
                                ...form,
                                ranks: form.ranks.filter((x) => x !== r),
                              })
                            }
                            className="text-slate-400 hover:text-red-400 leading-none"
                            aria-label={`Remove ${r}`}
                          >
                            ×
                          </button>
                        </span>
                      ))}
                    </div>

                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={newRank}
                        onChange={(e) => setNewRank(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleAddRank();
                          }
                        }}
                        placeholder="Add new rank (e.g. WO)"
                        className="flex-1 px-3 py-2 text-xs bg-[#111C31] text-white border border-slate-700 rounded-lg focus:outline-none focus:border-emerald-500"
                      />
                      <button
                        type="button"
                        onClick={handleAddRank}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-100 bg-[#111C31] border border-slate-700 rounded-lg hover:bg-slate-800"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add</span>
                      </button>
                    </div>

                    {(() => {
                      const activeRanksBn = form.ranksBn?.length ? form.ranksBn : DEFAULT_BAF_RANKS_BN;
                      return (
                        <div className="pt-4 border-t border-slate-800 space-y-3">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-semibold text-slate-200">
                              Bangla Ranks / পদবী তালিকা ({activeRanksBn.length})
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setForm({ ...form, ranksBn: [...DEFAULT_BAF_RANKS_BN] })
                              }
                              className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-white transition-colors"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              <span>Reset Bangla defaults</span>
                            </button>
                          </div>

                          <div className="flex flex-wrap gap-2 p-3.5 rounded-xl bg-[#091220] border border-slate-800 max-h-48 overflow-y-auto">
                            {activeRanksBn.map((r) => (
                              <span
                                key={r}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs bg-[#111C31] text-slate-100 rounded-md border border-slate-700"
                              >
                                <span>{r}</span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setForm({
                                      ...form,
                                      ranksBn: activeRanksBn.filter((x) => x !== r),
                                    })
                                  }
                                  className="text-slate-400 hover:text-red-400 leading-none"
                                  aria-label={`Remove ${r}`}
                                >
                                  ×
                                </button>
                              </span>
                            ))}
                          </div>

                          <div className="flex gap-2">
                            <input
                              type="text"
                              value={newRankBn}
                              onChange={(e) => setNewRankBn(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  handleAddRankBn();
                                }
                              }}
                              placeholder="নতুন বাংলা পদবী লিখুন (যেমন: এলএসি)"
                              className="flex-1 px-3 py-2 text-xs bg-[#111C31] text-white border border-slate-700 rounded-lg focus:outline-none focus:border-emerald-500"
                            />
                            <button
                              type="button"
                              onClick={handleAddRankBn}
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-100 bg-[#111C31] border border-slate-700 rounded-lg hover:bg-slate-800"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              <span>Add</span>
                            </button>
                          </div>
                        </div>
                      );
                    })()}

                    <div className="pt-2 border-t border-slate-800 flex items-center justify-end gap-2.5">
                      <button
                        type="button"
                        onClick={closeSection}
                        className="px-4 py-2 text-xs font-medium text-slate-200 bg-[#111C31] border border-slate-700 rounded-lg hover:bg-slate-800"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-950 bg-emerald-500 rounded-lg hover:bg-emerald-400"
                      >
                        <Save className="w-4 h-4" />
                        <span>Save Rank List</span>
                      </button>
                    </div>
                  </form>
                ) : null}

                {/* 3b. Trade Dropdown List */}
                {activeSection === 'trades' ? (
                  <form onSubmit={handleSaveTrades} className="space-y-5">
                    {(() => {
                      const activeTrades = form.trades?.length ? form.trades : DEFAULT_BAF_TRADES;
                      return (
                        <>
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-semibold text-slate-200">
                              Active Trades ({activeTrades.length})
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setForm({ ...form, trades: [...DEFAULT_BAF_TRADES] })
                              }
                              className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-white transition-colors"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              <span>Reset to BAF defaults</span>
                            </button>
                          </div>

                          <div className="flex flex-wrap gap-2 p-3.5 rounded-xl bg-[#091220] border border-slate-800 max-h-56 overflow-y-auto">
                            {activeTrades.map((t) => (
                              <span
                                key={t}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs bg-[#111C31] text-slate-100 rounded-md border border-slate-700"
                              >
                                <span>{t}</span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setForm({
                                      ...form,
                                      trades: activeTrades.filter((x) => x !== t),
                                    })
                                  }
                                  className="text-slate-400 hover:text-red-400 leading-none"
                                  aria-label={`Remove ${t}`}
                                >
                                  ×
                                </button>
                              </span>
                            ))}
                          </div>

                          <div className="flex gap-2">
                            <input
                              type="text"
                              value={newTrade}
                              onChange={(e) => setNewTrade(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  handleAddTrade();
                                }
                              }}
                              placeholder="Add new trade (e.g. MT Fitt)"
                              className="flex-1 px-3 py-2 text-xs bg-[#111C31] text-white border border-slate-700 rounded-lg focus:outline-none focus:border-emerald-500"
                            />
                            <button
                              type="button"
                              onClick={handleAddTrade}
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-100 bg-[#111C31] border border-slate-700 rounded-lg hover:bg-slate-800"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              <span>Add</span>
                            </button>
                          </div>
                        </>
                      );
                    })()}

                    {(() => {
                      const activeTradesBn = form.tradesBn?.length ? form.tradesBn : DEFAULT_BAF_TRADES_BN;
                      return (
                        <div className="pt-4 border-t border-slate-800 space-y-3">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-semibold text-slate-200">
                              Bangla Trades / বাংলা ট্রেড তালিকা ({activeTradesBn.length})
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setForm({ ...form, tradesBn: [...DEFAULT_BAF_TRADES_BN] })
                              }
                              className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-white transition-colors"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              <span>Reset Bangla defaults</span>
                            </button>
                          </div>

                          <div className="flex flex-wrap gap-2 p-3.5 rounded-xl bg-[#091220] border border-slate-800 max-h-48 overflow-y-auto">
                            {activeTradesBn.map((t) => (
                              <span
                                key={t}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs bg-[#111C31] text-slate-100 rounded-md border border-slate-700"
                              >
                                <span>{t}</span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setForm({
                                      ...form,
                                      tradesBn: activeTradesBn.filter((x) => x !== t),
                                    })
                                  }
                                  className="text-slate-400 hover:text-red-400 leading-none"
                                  aria-label={`Remove ${t}`}
                                >
                                  ×
                                </button>
                              </span>
                            ))}
                          </div>

                          <div className="flex gap-2">
                            <input
                              type="text"
                              value={newTradeBn}
                              onChange={(e) => setNewTradeBn(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  handleAddTradeBn();
                                }
                              }}
                              placeholder="নতুন বাংলা ট্রেড লিখুন..."
                              className="flex-1 px-3 py-2 text-xs bg-[#111C31] text-white border border-slate-700 rounded-lg focus:outline-none focus:border-emerald-500"
                            />
                            <button
                              type="button"
                              onClick={handleAddTradeBn}
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-100 bg-[#111C31] border border-slate-700 rounded-lg hover:bg-slate-800"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              <span>Add</span>
                            </button>
                          </div>
                        </div>
                      );
                    })()}

                    <div className="pt-2 border-t border-slate-800 flex items-center justify-end gap-2.5">
                      <button
                        type="button"
                        onClick={closeSection}
                        className="px-4 py-2 text-xs font-medium text-slate-200 bg-[#111C31] border border-slate-700 rounded-lg hover:bg-slate-800"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-950 bg-emerald-500 rounded-lg hover:bg-emerald-400"
                      >
                        <Save className="w-4 h-4" />
                        <span>Save Trade List</span>
                      </button>
                    </div>
                  </form>
                ) : null}

                {/* 4. Signer Profiles */}
                {activeSection === 'signers' ? (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-xs text-slate-400">
                        Autofill signature blocks in templates and documents.
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setEditingSigner({
                            id: `signer-${Date.now()}`,
                            role: 'Document Clerk',
                            bd_no: '',
                            rank: 'Cpl',
                            name: '',
                            designation: 'Orderly Room Clerk',
                            unit: settings.defaultUnit,
                            isDefault: false,
                          })
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-950 bg-emerald-500 rounded-lg hover:bg-emerald-400 shrink-0"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add Signer</span>
                      </button>
                    </div>

                    <div className="divide-y divide-slate-800 border border-slate-800 rounded-xl bg-[#091220] overflow-hidden">
                      {signers.length === 0 ? (
                        <div className="px-4 py-6 text-center text-xs text-slate-400">
                          No signer profiles saved yet.
                        </div>
                      ) : (
                        signers.map((s) => (
                          <div
                            key={s.id}
                            className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm"
                          >
                            <div>
                              <div className="font-medium text-white">
                                {s.role}: {s.rank} {s.name}
                              </div>
                              <div className="text-xs text-slate-400">
                                BD/No {s.bd_no || '—'} · {s.designation} · {s.unit}
                                {s.isDefault ? ' · Default' : ''}
                              </div>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() => setEditingSigner({ ...s })}
                                className="px-2.5 py-1 text-xs font-medium text-slate-200 bg-[#111C31] border border-slate-700 rounded hover:bg-slate-800"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => onDeleteSigner(s)}
                                className="p-1.5 text-slate-400 hover:text-red-400 rounded"
                                title="Delete signer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        ))
                      )}
                    </div>

                    {editingSigner ? (
                      <form
                        onSubmit={handleSaveSignerForm}
                        className="border border-emerald-500/30 bg-emerald-500/5 rounded-xl p-4 space-y-3 text-xs"
                      >
                        <div className="font-semibold text-white">
                          {signers.some((s) => s.id === editingSigner.id)
                            ? 'Edit Signer Profile'
                            : 'New Signer Profile'}
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                          <input
                            type="text"
                            required
                            placeholder="Role (e.g. Document Clerk)"
                            value={editingSigner.role}
                            onChange={(e) =>
                              setEditingSigner({
                                ...editingSigner,
                                role: e.target.value,
                              })
                            }
                            className="px-2.5 py-2 border border-slate-700 rounded-lg bg-[#111C31] text-white"
                          />
                          <input
                            type="text"
                            placeholder="BD / No"
                            value={editingSigner.bd_no}
                            onChange={(e) =>
                              setEditingSigner({
                                ...editingSigner,
                                bd_no: e.target.value,
                              })
                            }
                            className="px-2.5 py-2 border border-slate-700 rounded-lg bg-[#111C31] text-white font-mono"
                          />
                          <select
                            value={editingSigner.rank}
                            onChange={(e) =>
                              setEditingSigner({
                                ...editingSigner,
                                rank: e.target.value,
                              })
                            }
                            className="px-2.5 py-2 border border-slate-700 rounded-lg bg-[#111C31] text-white"
                          >
                            {form.ranks.map((r) => (
                              <option key={r} value={r}>
                                {r}
                              </option>
                            ))}
                          </select>
                          <input
                            type="text"
                            required
                            placeholder="Full Name"
                            value={editingSigner.name}
                            onChange={(e) =>
                              setEditingSigner({
                                ...editingSigner,
                                name: e.target.value,
                              })
                            }
                            className="px-2.5 py-2 border border-slate-700 rounded-lg bg-[#111C31] text-white"
                          />
                          <input
                            type="text"
                            placeholder="Designation"
                            value={editingSigner.designation}
                            onChange={(e) =>
                              setEditingSigner({
                                ...editingSigner,
                                designation: e.target.value,
                              })
                            }
                            className="px-2.5 py-2 border border-slate-700 rounded-lg bg-[#111C31] text-white"
                          />
                          <input
                            type="text"
                            placeholder="Unit"
                            value={editingSigner.unit}
                            onChange={(e) =>
                              setEditingSigner({
                                ...editingSigner,
                                unit: e.target.value,
                              })
                            }
                            className="px-2.5 py-2 border border-slate-700 rounded-lg bg-[#111C31] text-white"
                          />
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <label className="flex items-center gap-2 text-slate-300">
                            <input
                              type="checkbox"
                              checked={Boolean(editingSigner.isDefault)}
                              onChange={(e) =>
                                setEditingSigner({
                                  ...editingSigner,
                                  isDefault: e.target.checked,
                                })
                              }
                            />
                            <span>Set as default for this role</span>
                          </label>

                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => setEditingSigner(null)}
                              className="px-3 py-1.5 bg-[#111C31] border border-slate-700 rounded-lg text-slate-200"
                            >
                              Cancel
                            </button>
                            <button
                              type="submit"
                              className="px-3.5 py-1.5 bg-emerald-500 text-slate-950 rounded-lg font-semibold"
                            >
                              Save Signer
                            </button>
                          </div>
                        </div>
                      </form>
                    ) : null}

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

                {/* 5. Security & PIN Lock */}
                {activeSection === 'security' ? (
                  <form onSubmit={handleSaveSecurity} className="space-y-5">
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
                        When enabled, OfficeMate prompts for a numeric PIN before displaying workspace documents and personnel data.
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
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-950 bg-emerald-500 rounded-lg hover:bg-emerald-400"
                      >
                        <Save className="w-4 h-4" />
                        <span>Save Security</span>
                      </button>
                    </div>
                  </form>
                ) : null}

                {/* 6. Backup & Restore */}
                {activeSection === 'backup' ? (
                  <div className="space-y-5">
                    <div className="p-4 rounded-xl bg-[#091220] border border-slate-800 space-y-3">
                      <div className="text-xs text-slate-300 leading-relaxed">
                        Export all templates, personnel records, signers, settings, and document history as a single portable JSON file.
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
