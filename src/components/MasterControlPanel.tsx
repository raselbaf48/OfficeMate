import React, { useEffect, useMemo, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  Cloud,
  CloudOff,
  Database,
  Download,
  FileSpreadsheet,
  HardDriveDownload,
  History,
  KeyRound,
  LogOut,
  Mail,
  Menu,
  Pencil,
  Plus,
  Radio,
  RefreshCw,
  Save,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  UserCheck,
  UserPlus,
  UserX,
  Users,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { DEFAULT_BAF_TRADES } from '../data/seedData';
import {
  LOGIN_LOGS_UPDATED_EVENT,
  authRegistry,
  subscribeCrossTabAuthSync,
} from '../services/authRegistry';
import {
  FIREBASE_ADMIN_EMAIL,
  clearFirebaseLoginLogs,
  clearLoginAuthCache,
  completeAdminSignInWithLink,
  isFirebaseAdminEmail,
  isNativeAppShell,
  sendAdminSignInLink,
  signInMasterAdminGoogle,
  signOutFirebaseAdmin,
  subscribeFirebaseAdmin,
  subscribeFirebaseLoginAccounts,
  subscribeFirebaseLoginLogs,
  subscribeFirebaseSystemAuth,
  syncMemberAccountToFirebase,
  syncSystemAuthConfigToFirebase,
} from '../services/firebaseAuthService';
import { OfficeMateBackupPayload } from '../services/storage';
import {
  AppSettings,
  DateFormatOption,
  GeneratedDocument,
  LoginLogEntry,
  Person,
  RegisteredOffice,
  Signer,
  SignupRequest,
  Template,
} from '../types/models';
import {
  findPersonByBdNo,
  normalizeBdNo,
  toBanglaRank,
  toBanglaTrade,
} from '../utils/airmenDatabase';
import {
  getEffectiveDefaultMemberPin,
  getEffectiveMasterUserId,
  hashCredentialSecret,
  secretMatchesStoredHash,
} from '../utils/auth';
import {
  filterEnglishOnlyInput,
  filterNumericOnlyInput,
  transliterateToBangla,
} from '../utils/bengaliPhonetic';
import {
  exportPersonnelToCsv,
  parseSpreadsheetPasteOrCsv,
} from '../utils/exporters';
import {
  deleteUserLink,
  listUserLinks,
  type UserLinkRow,
} from '../services/userFirebase';
import { BACKDROP_TRANSITION, SMOOTH_EASE } from '../utils/motionConfig';
import { formatDateByPattern, toBanglaDigits } from '../utils/placeholderEngine';
import { sortBySeniority } from '../utils/porCombinedRenderer';

type MasterTab =
  | 'members'
  | 'approvals'
  | 'login_history'
  | 'credentials'
  | 'offices'
  | 'backup'
  | 'firebase_links';

interface MasterControlPanelProps {
  personnel: Person[];
  signupRequests: SignupRequest[];
  templates: Template[];
  signers: Signer[];
  documents: GeneratedDocument[];
  settings: AppSettings;
  onSavePerson: (person: Person) => Promise<void>;
  onBulkImport: (people: Person[]) => Promise<void>;
  onDeletePerson: (person: Person) => void;
  onApproveSignupRequest: (req: SignupRequest) => Promise<void>;
  onRejectSignupRequest: (req: SignupRequest) => Promise<void>;
  onSaveSettings: (next: AppSettings) => Promise<void>;
  onSyncFirebaseAuth?: (options?: { silent?: boolean }) => Promise<void>;
  onBackupDownload: () => Promise<void>;
  onRestoreBackup: (payload: OfficeMateBackupPayload) => Promise<void>;
  onEnterWorkspace: () => void;
  onExitToLogin: () => void;
  onNotify: (type: 'success' | 'error' | 'info', msg: string) => void;
}

export const MasterControlPanel: React.FC<MasterControlPanelProps> = ({
  personnel,
  signupRequests,
  templates,
  signers,
  documents,
  settings,
  onSavePerson,
  onBulkImport,
  onDeletePerson,
  onApproveSignupRequest,
  onRejectSignupRequest,
  onSaveSettings,
  onSyncFirebaseAuth,
  onBackupDownload,
  onRestoreBackup,
  onEnterWorkspace,
  onExitToLogin,
  onNotify,
}) => {
  const [activeTab, setActiveTab] = useState<MasterTab>('members');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [syncingFirebase, setSyncingFirebase] = useState(false);
  const [processingRequestId, setProcessingRequestId] = useState<string | null>(null);

  // Realtime Login History state
  const [localLoginLogs, setLocalLoginLogs] = useState<LoginLogEntry[]>([]);
  const [firebaseLoginLogs, setFirebaseLoginLogs] = useState<LoginLogEntry[]>([]);
  const [firebaseLogLive, setFirebaseLogLive] = useState(false);
  const [logSearch, setLogSearch] = useState('');
  const [logFilter, setLogFilter] = useState<'all' | 'success' | 'failed'>('all');
  const [clearingLogs, setClearingLogs] = useState(false);
  const [nowTick, setNowTick] = useState(() => Date.now());

  useEffect(() => {
    return subscribeFirebaseAdmin(setFirebaseUser);
  }, []);

  // Auto-sync once when the panel opens with the Firebase Admin already
  // connected, so the signup approval queue is never silently stale.
  const autoSyncedRef = useRef(false);
  useEffect(() => {
    if (!firebaseUser || autoSyncedRef.current || !onSyncFirebaseAuth) return;
    autoSyncedRef.current = true;
    void onSyncFirebaseAuth({ silent: true }).catch(() => {});
  }, [firebaseUser, onSyncFirebaseAuth]);

  // Local reactive login logs listener (including cross-tab updates)
  useEffect(() => {
    let active = true;
    const loadLocal = async () => {
      try {
        const items = await authRegistry.getLoginLogs(250);
        if (active) setLocalLoginLogs(items);
      } catch {
        // Ignore transient read errors
      }
    };
    void loadLocal();
    const onUpdated = () => {
      void loadLocal();
    };
    window.addEventListener(LOGIN_LOGS_UPDATED_EVENT, onUpdated);
    const unsubCrossTab = subscribeCrossTabAuthSync(
      () => {},
      () => {},
      onUpdated,
    );
    return () => {
      active = false;
      window.removeEventListener(LOGIN_LOGS_UPDATED_EVENT, onUpdated);
      unsubCrossTab();
    };
  }, []);

  // Firestore realtime onSnapshot listener for /loginLogs when Firebase Admin is connected
  useEffect(() => {
    if (!firebaseUser) {
      setFirebaseLoginLogs([]);
      setFirebaseLogLive(false);
      return;
    }
    setFirebaseLogLive(true);
    let unsubscribe = () => {};
    try {
      unsubscribe = subscribeFirebaseLoginLogs(
        (logs) => {
          setFirebaseLoginLogs(logs);
          setFirebaseLogLive(true);
        },
        () => {
          setFirebaseLogLive(false);
        },
      );
    } catch {
      setFirebaseLogLive(false);
    }
    return () => {
      unsubscribe();
    };
  }, [firebaseUser]);

  // Firestore realtime onSnapshot sync for /loginAccounts and /systemAuth/master
  useEffect(() => {
    if (!firebaseUser) return;

    const unsubAccounts = subscribeFirebaseLoginAccounts(
      (remoteAccounts) => {
        void (async () => {
          const currentMembers = await authRegistry.getMembers();
          const currentGlobal = await authRegistry.getGlobalSettings();
          const now = new Date().toISOString();

          for (const remote of remoteAccounts) {
            const localExisting = findPersonByBdNo(currentMembers, remote.bdNo);
            const remoteUpdatedMs =
              remote.updatedAt && typeof (remote.updatedAt as { toDate?: () => Date }).toDate === 'function'
                ? (remote.updatedAt as { toDate: () => Date }).toDate().getTime()
                : typeof remote.updatedAt === 'string'
                  ? Date.parse(remote.updatedAt)
                  : NaN;
            const localPinUpdatedMs = localExisting?.pinUpdatedAt
              ? Date.parse(localExisting.pinUpdatedAt)
              : NaN;

            if (
              localExisting &&
              !Number.isNaN(localPinUpdatedMs) &&
              (Number.isNaN(remoteUpdatedMs) || localPinUpdatedMs > remoteUpdatedMs)
            ) {
              // Local member PIN update is newer; push up to Firestore
              await syncMemberAccountToFirebase(localExisting, currentGlobal).catch(() => {});
              continue;
            }

            if (!localExisting) {
              await authRegistry.saveMember({
                id: `person-fb-${remote.bdNo}`,
                bd_no: remote.bdNo,
                rank: remote.rank || '',
                name: remote.name,
                trade: remote.trade || '',
                unit: remote.unit || '',
                phone: '',
                notes: 'Synced from Firebase',
                loginPinHash: remote.pinHash,
                loginDisabled: Boolean(remote.disabled),
                createdAt: now,
                updatedAt: now,
              });
              clearLoginAuthCache(remote.bdNo);
            } else if (
              remote.pinHash !== localExisting.loginPinHash ||
              Boolean(remote.disabled) !== Boolean(localExisting.loginDisabled)
            ) {
              const keepLocalPlainPin =
                localExisting.loginPin &&
                (await secretMatchesStoredHash(localExisting.loginPin, remote.pinHash));
              await authRegistry.saveMember({
                ...localExisting,
                loginPin: keepLocalPlainPin ? localExisting.loginPin : undefined,
                loginPinHash: remote.pinHash,
                loginDisabled: Boolean(remote.disabled),
                updatedAt: now,
              });
              clearLoginAuthCache(remote.bdNo);
            }
          }
        })();
      },
      () => {},
    );

    const unsubMaster = subscribeFirebaseSystemAuth(
      (remoteCfg) => {
        void (async () => {
          const currentGlobal = await authRegistry.getGlobalSettings();
          const remoteUpdatedMs = remoteCfg.updatedAtIso
            ? Date.parse(remoteCfg.updatedAtIso)
            : NaN;
          const localUpdatedMs = currentGlobal.masterPinUpdatedAt
            ? Date.parse(currentGlobal.masterPinUpdatedAt)
            : NaN;

          if (
            !Number.isNaN(localUpdatedMs) &&
            (Number.isNaN(remoteUpdatedMs) || localUpdatedMs > remoteUpdatedMs)
          ) {
            await syncSystemAuthConfigToFirebase(currentGlobal).catch(() => {});
            return;
          }

          if (
            remoteCfg.masterPassHash !== currentGlobal.masterPasswordHash ||
            remoteCfg.masterUserId !== getEffectiveMasterUserId(currentGlobal)
          ) {
            await authRegistry.saveGlobalSettings({
              ...currentGlobal,
              masterUserId: remoteCfg.masterUserId,
              masterPasswordHash: remoteCfg.masterPassHash,
              masterPinUpdatedAt: remoteCfg.updatedAtIso || new Date().toISOString(),
            });
            clearLoginAuthCache();
          }
        })();
      },
      () => {},
    );

    return () => {
      unsubAccounts();
      unsubMaster();
    };
  }, [firebaseUser]);

  // Lightweight 15s tick for relative timestamps on Login History & PIN updates
  useEffect(() => {
    if (activeTab !== 'login_history' && activeTab !== 'members' && activeTab !== 'credentials') {
      return;
    }
    setNowTick(Date.now());
    const id = window.setInterval(() => setNowTick(Date.now()), 15000);
    return () => window.clearInterval(id);
  }, [activeTab]);

  const handleConnectFirebaseAdmin = async () => {
    // Google popup sign-in cannot work inside the Android app shell; send
    // the Master to the approvals tab, where the email-link connect lives.
    if (isNativeAppShell()) {
      setActiveTab('approvals');
      onNotify(
        'info',
        'Inside the app, connect Firebase Admin with the email link on this page.',
      );
      return;
    }
    setSyncingFirebase(true);
    try {
      const user = await signInMasterAdminGoogle();
      onNotify('success', `Connected Firebase Admin (${user.email || user.uid}).`);
      if (onSyncFirebaseAuth) {
        await onSyncFirebaseAuth();
      }
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Firebase Admin Google sign-in cancelled or failed.',
      );
    } finally {
      setSyncingFirebase(false);
    }
  };

  const [adminLinkSent, setAdminLinkSent] = useState(false);
  const [adminLinkPaste, setAdminLinkPaste] = useState('');
  const [adminLinkBusy, setAdminLinkBusy] = useState(false);

  const handleSendAdminSignInLink = async () => {
    setAdminLinkBusy(true);
    try {
      await sendAdminSignInLink();
      setAdminLinkSent(true);
      onNotify(
        'success',
        `Sign-in link sent to ${FIREBASE_ADMIN_EMAIL}. Open Gmail and tap the link.`,
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      onNotify(
        'error',
        /operation-not-allowed/i.test(message)
          ? 'Email link sign-in is not enabled yet. In Firebase Console: Authentication → Sign-in method → Email/Password → enable it and turn on "Email link (passwordless sign-in)", then try again.'
          : `Could not send sign-in link: ${message}`,
      );
    } finally {
      setAdminLinkBusy(false);
    }
  };

  const handleCompleteAdminSignInLink = async () => {
    const link = adminLinkPaste.trim();
    if (!link) return;
    setAdminLinkBusy(true);
    try {
      const user = await completeAdminSignInWithLink(link);
      setAdminLinkPaste('');
      setAdminLinkSent(false);
      onNotify('success', `Connected Firebase Admin (${user.email || user.uid}).`);
      if (onSyncFirebaseAuth) {
        await onSyncFirebaseAuth();
      }
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? `Sign-in link failed: ${err.message}`
          : 'Sign-in link failed. Please request a new link.',
      );
    } finally {
      setAdminLinkBusy(false);
    }
  };

  const handleManualFirebaseSync = async () => {
    if (!onSyncFirebaseAuth) return;
    setSyncingFirebase(true);
    try {
      await onSyncFirebaseAuth();
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Failed to sync login accounts to Firebase.',
      );
    } finally {
      setSyncingFirebase(false);
    }
  };

  const handleDisconnectFirebaseAdmin = async () => {
    await signOutFirebaseAdmin();
    onNotify('info', 'Disconnected Firebase Admin session.');
  };

  // Linked Firebase projects (members' own Firebase, from the registry).
  const [firebaseLinks, setFirebaseLinks] = useState<UserLinkRow[]>([]);
  const [linksLoading, setLinksLoading] = useState(false);
  const [linksError, setLinksError] = useState<string | null>(null);
  const [confirmingDisconnect, setConfirmingDisconnect] = useState<string | null>(null);

  const loadFirebaseLinks = async () => {
    setLinksLoading(true);
    setLinksError(null);
    try {
      setFirebaseLinks(await listUserLinks());
    } catch (err) {
      setLinksError(
        err instanceof Error ? err.message : 'Could not load linked Firebase projects.',
      );
    } finally {
      setLinksLoading(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'firebase_links' && firebaseUser) {
      void loadFirebaseLinks();
    }
  }, [activeTab, firebaseUser]);

  const handleDisconnectUserFirebase = async (bdNo: string) => {
    try {
      await deleteUserLink(bdNo);
      setFirebaseLinks((prev) => prev.filter((row) => row.bdNo !== bdNo));
      setConfirmingDisconnect(null);
      onNotify('success', `Disconnected the linked Firebase for BD/${bdNo}. Their work will sync to the shared cloud on next sign-in.`);
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Could not disconnect. Check your internet and try again.',
      );
    }
  };

  // Member Database state
  const [search, setSearch] = useState('');
  const [editingMember, setEditingMember] = useState<Person | null>(null);
  const [showImport, setShowImport] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const csvInputRef = useRef<HTMLInputElement>(null);

  // Credentials state
  const [masterUserIdDraft, setMasterUserIdDraft] = useState(
    getEffectiveMasterUserId(settings),
  );
  const [newMasterPass, setNewMasterPass] = useState('');
  const [confirmMasterPass, setConfirmMasterPass] = useState('');
  const [defaultMemberPinDraft, setDefaultMemberPinDraft] = useState(
    getEffectiveDefaultMemberPin(settings),
  );
  const [portalEnabledDraft, setPortalEnabledDraft] = useState(
    settings.loginPortalEnabled ?? true,
  );

  useEffect(() => {
    setMasterUserIdDraft(getEffectiveMasterUserId(settings));
    setDefaultMemberPinDraft(getEffectiveDefaultMemberPin(settings));
    setPortalEnabledDraft(settings.loginPortalEnabled ?? true);
  }, [settings]);

  // Office & Defaults state
  const [defaultUnitDraft, setDefaultUnitDraft] = useState(settings.defaultUnit);
  const [dateFormatDraft, setDateFormatDraft] = useState<DateFormatOption>(
    settings.dateFormat,
  );
  const [newOfficeName, setNewOfficeName] = useState('');
  const [newOfficeCommand, setNewOfficeCommand] = useState('Bangladesh Air Force');

  // Backup restore ref
  const restoreInputRef = useRef<HTMLInputElement>(null);

  const sortedDatabase = useMemo(
    () =>
      sortBySeniority(personnel).map((person, index) => ({
        serNo: String(index + 1).padStart(2, '0'),
        person,
      })),
    [personnel],
  );

  const filteredDatabase = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return sortedDatabase;
    return sortedDatabase.filter(({ person }) =>
      `${person.bd_no} ${person.rank} ${person.name} ${person.name_bn ?? ''} ${person.trade} ${person.unit} ${person.phone ?? ''} ${person.permanent_district ?? ''} ${person.permanent_district_bn ?? ''} ${person.living_status ?? ''}`
        .toLowerCase()
        .includes(q),
    );
  }, [sortedDatabase, search]);

  const parsedImportRows = useMemo(() => {
    if (!pasteText.trim()) return [];
    return parseSpreadsheetPasteOrCsv(pasteText);
  }, [pasteText]);

  const activeLoginCount = useMemo(
    () => personnel.filter((p) => normalizeBdNo(p.bd_no) && !p.loginDisabled).length,
    [personnel],
  );

  const pendingRequests = useMemo(
    () => signupRequests.filter((r) => r.status === 'pending'),
    [signupRequests],
  );
  const resolvedRequests = useMemo(
    () => signupRequests.filter((r) => r.status !== 'pending'),
    [signupRequests],
  );

  const mergedLoginLogs = useMemo(() => {
    const byId = new Map<string, LoginLogEntry>();
    for (const item of localLoginLogs) {
      byId.set(item.id, item);
    }
    for (const item of firebaseLoginLogs) {
      byId.set(item.id, item);
    }
    return Array.from(byId.values()).sort((a, b) =>
      b.timestamp.localeCompare(a.timestamp),
    );
  }, [localLoginLogs, firebaseLoginLogs]);

  const filteredLoginLogs = useMemo(() => {
    const q = logSearch.trim().toLowerCase();
    return mergedLoginLogs.filter((entry) => {
      if (logFilter !== 'all' && entry.status !== logFilter) return false;
      if (!q) return true;
      return `${entry.bdNo} ${entry.rank} ${entry.name} ${entry.unit} ${entry.reason ?? ''} ${entry.device} ${entry.role}`
        .toLowerCase()
        .includes(q);
    });
  }, [mergedLoginLogs, logSearch, logFilter]);

  const formatRelativeTime = (iso: string) => {
    const ms = new Date(iso).getTime();
    if (Number.isNaN(ms)) return '';
    const diffSec = Math.max(0, Math.floor((nowTick - ms) / 1000));
    if (diffSec < 15) return 'Just now';
    if (diffSec < 60) return `${diffSec}s ago`;
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `${diffMin}m ago`;
    const diffHr = Math.floor(diffMin / 60);
    if (diffHr < 24) return `${diffHr}h ago`;
    const diffDay = Math.floor(diffHr / 24);
    return `${diffDay}d ago`;
  };

  const formatExactTime = (iso: string) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    const dateStr = formatDateByPattern(iso, settings.dateFormat);
    const timeStr = d.toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    return `${dateStr} · ${timeStr}`;
  };

  const handleClearAllLoginLogs = async () => {
    setClearingLogs(true);
    try {
      await authRegistry.clearLoginLogs();
      setLocalLoginLogs([]);
      if (firebaseUser) {
        await clearFirebaseLoginLogs();
        setFirebaseLoginLogs([]);
      }
      onNotify('info', 'Login history logs cleared.');
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Failed to clear cloud login logs.',
      );
    } finally {
      setClearingLogs(false);
    }
  };

  const defaultPin = getEffectiveDefaultMemberPin(settings);

  const handleOpenNewMember = () => {
    const now = new Date().toISOString();
    setShowImport(false);
    setEditingMember({
      id: `person-${Date.now()}`,
      bd_no: '',
      rank: settings.ranks[0] ?? 'LAC',
      name: '',
      name_bn: '',
      trade: '',
      unit: '',
      phone: '',
      living_status: '',
      permanent_district: '',
      permanent_district_bn: '',
      notes: '',
      loginPin: '',
      loginDisabled: false,
      createdAt: now,
      updatedAt: now,
    });
  };

  const handleSaveMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMember) return;
    const cleanBd = normalizeBdNo(editingMember.bd_no);
    if (!cleanBd || !editingMember.name.trim()) {
      onNotify('error', 'BD No and Name are required.');
      return;
    }

    const now = new Date().toISOString();
    const existingByBd = personnel.find(
      (p) => normalizeBdNo(p.bd_no) === cleanBd && p.id !== editingMember.id,
    );

    const trimmedPin = editingMember.loginPin?.trim() || '';
    const nextPinHash = trimmedPin
      ? await hashCredentialSecret(trimmedPin)
      : existingByBd?.loginPinHash;
    const pinChanged =
      trimmedPin !== (existingByBd?.loginPin ?? '').trim() ||
      nextPinHash !== existingByBd?.loginPinHash;

    const record: Person = existingByBd
      ? {
          ...existingByBd,
          bd_no: cleanBd,
          rank: editingMember.rank.trim() || existingByBd.rank,
          name: editingMember.name.trim(),
          name_bn: editingMember.name_bn?.trim() || existingByBd.name_bn,
          trade: editingMember.trade.trim() || existingByBd.trade,
          unit: editingMember.unit.trim() || existingByBd.unit || '',
          phone: editingMember.phone?.trim() || existingByBd.phone,
          living_status: editingMember.living_status?.trim() || existingByBd.living_status,
          permanent_district:
            editingMember.permanent_district?.trim() || existingByBd.permanent_district,
          permanent_district_bn:
            editingMember.permanent_district_bn?.trim() || existingByBd.permanent_district_bn,
          loginPin: trimmedPin || undefined,
          loginPinHash: nextPinHash,
          pinUpdatedAt: pinChanged ? now : existingByBd.pinUpdatedAt,
          loginDisabled: Boolean(editingMember.loginDisabled),
          updatedAt: now,
        }
      : {
          ...editingMember,
          bd_no: cleanBd,
          name: editingMember.name.trim(),
          name_bn: editingMember.name_bn?.trim() || undefined,
          unit: editingMember.unit.trim(),
          phone: editingMember.phone?.trim() || undefined,
          living_status: editingMember.living_status?.trim() || undefined,
          permanent_district: editingMember.permanent_district?.trim() || undefined,
          permanent_district_bn: editingMember.permanent_district_bn?.trim() || undefined,
          loginPin: trimmedPin || undefined,
          loginPinHash: nextPinHash,
          pinUpdatedAt: trimmedPin ? now : undefined,
          loginDisabled: Boolean(editingMember.loginDisabled),
          updatedAt: now,
        };

    clearLoginAuthCache(cleanBd);
    await onSavePerson(record);
    setEditingMember(null);
    onNotify(
      'success',
      `Saved member BD/${record.bd_no} (${record.rank} ${record.name}).`,
    );
  };

  const handleToggleMemberAccess = async (person: Person) => {
    const nextDisabled = !person.loginDisabled;
    await onSavePerson({
      ...person,
      loginDisabled: nextDisabled,
      updatedAt: new Date().toISOString(),
    });
    onNotify(
      'info',
      `${person.rank} ${person.name} (${person.bd_no}) login ${nextDisabled ? 'disabled' : 'enabled'}.`,
    );
  };

  const handleConfirmImport = async () => {
    if (parsedImportRows.length === 0) {
      onNotify('error', 'No valid rows detected.');
      return;
    }
    const now = new Date().toISOString();
    const existingByBd = new Map<string, Person>();
    for (const p of personnel) {
      const k = normalizeBdNo(p.bd_no);
      if (k) existingByBd.set(k, p);
    }

    const mapped: Person[] = parsedImportRows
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
          living_status: prev?.living_status,
          permanent_district: prev?.permanent_district,
          permanent_district_bn: prev?.permanent_district_bn,
          notes: (r.notes ?? '').trim() || prev?.notes || '',
          loginPin: prev?.loginPin,
          loginDisabled: prev?.loginDisabled,
          createdAt: prev?.createdAt ?? now,
          updatedAt: now,
        };
      });

    await onBulkImport(mapped);
    setPasteText('');
    setShowImport(false);
    onNotify('success', `Imported ${mapped.length} member(s) into Member Database.`);
  };

  const handleCsvFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const text = await file.text();
    setPasteText(text);
    setShowImport(true);
  };

  const handleSaveCredentials = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanMasterId = normalizeBdNo(masterUserIdDraft) || masterUserIdDraft.trim();
    if (!cleanMasterId) {
      onNotify('error', 'Master User ID cannot be empty.');
      return;
    }
    const cleanDefaultPin = defaultMemberPinDraft.trim();
    if (cleanDefaultPin.length < 4) {
      onNotify('error', 'Default Member Login PIN must be at least 4 characters.');
      return;
    }

    let nextMasterHash = settings.masterPasswordHash;
    let nextMasterPinUpdatedAt = settings.masterPinUpdatedAt;
    if (newMasterPass.trim() || confirmMasterPass.trim()) {
      if (newMasterPass.trim().length < 4) {
        onNotify('error', 'New Master Password must be at least 4 characters.');
        return;
      }
      if (newMasterPass.trim() !== confirmMasterPass.trim()) {
        onNotify('error', 'Master Password confirmation does not match.');
        return;
      }
      nextMasterHash = await hashCredentialSecret(newMasterPass.trim());
      nextMasterPinUpdatedAt = new Date().toISOString();
    }

    clearLoginAuthCache();
    await onSaveSettings({
      ...settings,
      masterUserId: cleanMasterId,
      masterPasswordHash: nextMasterHash,
      masterPinUpdatedAt: nextMasterPinUpdatedAt,
      defaultMemberPin: cleanDefaultPin,
      loginPortalEnabled: portalEnabledDraft,
    });
    setNewMasterPass('');
    setConfirmMasterPass('');
    onNotify('success', 'Master Control credentials & login settings updated.');
  };

  const handleSaveOfficeDefaults = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanUnit = defaultUnitDraft.trim();
    if (!cleanUnit) {
      onNotify('error', 'Default Unit Name is required.');
      return;
    }
    await onSaveSettings({
      ...settings,
      defaultUnit: cleanUnit,
      dateFormat: dateFormatDraft,
    });
    onNotify('success', 'Office unit & date defaults saved.');
  };

  const handleAddOffice = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = newOfficeName.trim();
    if (!cleanName) return;
    const existingOffices = settings.registeredOffices ?? [];
    const nextOffice: RegisteredOffice = {
      id: `office-${Date.now()}`,
      unitName: cleanName,
      command: newOfficeCommand.trim() || 'Bangladesh Air Force',
      createdAt: new Date().toISOString(),
    };
    await onSaveSettings({
      ...settings,
      defaultUnit: cleanName,
      registeredOffices: [...existingOffices, nextOffice],
    });
    setDefaultUnitDraft(cleanName);
    setNewOfficeName('');
    onNotify('success', `Added and activated office "${cleanName}".`);
  };

  const handleActivateOffice = async (office: RegisteredOffice) => {
    await onSaveSettings({
      ...settings,
      defaultUnit: office.unitName,
    });
    setDefaultUnitDraft(office.unitName);
    onNotify('success', `Active office switched to "${office.unitName}".`);
  };

  const handleRemoveOffice = async (officeId: string) => {
    const remaining = (settings.registeredOffices ?? []).filter((o) => o.id !== officeId);
    await onSaveSettings({
      ...settings,
      registeredOffices: remaining,
    });
    onNotify('info', 'Office removed from list.');
  };

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text()) as OfficeMateBackupPayload;
      await onRestoreBackup(parsed);
      onNotify('success', 'Backup restored successfully.');
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Invalid backup JSON file.',
      );
    }
  };

  const navItems: Array<{
    id: MasterTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'members', label: 'Member Database', icon: Users },
    { id: 'approvals', label: 'Pending Approvals', icon: UserPlus },
    { id: 'login_history', label: 'Login History', icon: History },
    { id: 'credentials', label: 'Access & Credentials', icon: KeyRound },
    { id: 'offices', label: 'Offices & Unit', icon: Building2 },
    { id: 'backup', label: 'Backup & Overview', icon: HardDriveDownload },
    { id: 'firebase_links', label: 'Linked Firebase', icon: Cloud },
  ];

  const tabMeta: Record<MasterTab, { crumb: string; title: string }> = {
    members: { crumb: 'ACTIVE DATABASE', title: 'Member Database & App Autofill' },
    approvals: { crumb: 'SIGNUP APPROVALS', title: 'Member Sign-Up Approval Queue' },
    login_history: { crumb: 'LIVE AUDIT STREAM', title: 'Realtime Login History' },
    credentials: { crumb: 'ACCESS CONTROL', title: 'Master Credentials & Member PINs' },
    offices: { crumb: 'OFFICE REGISTRY', title: 'Registered Offices & Unit Defaults' },
    backup: { crumb: 'SYSTEM BACKUP', title: 'Workspace Overview & Backup' },
    firebase_links: { crumb: 'USER FIREBASE LINKS', title: 'Members’ Own Firebase Projects' },
  };

  const renderSidebarContent = () => (
    <div className="om-sidebar flex flex-col h-full w-64 select-none bg-gradient-to-b from-[#06291b] via-[#042317] to-[#031b12] border-r border-emerald-900/60 text-emerald-50">
      {/* Sidebar Header matching app inside */}
      <div className="shrink-0 py-3.5 px-4 flex items-center justify-between gap-2 border-b border-emerald-900/60">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-white p-0.5 shadow-sm flex items-center justify-center shrink-0">
            <img
              src="/logo.png"
              alt="OfficeMate"
              className="w-full h-full object-contain rounded-md"
            />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-bold tracking-tight text-white truncate">
              Master Control
            </div>
            <div className="text-[10px] font-medium tracking-wider uppercase text-emerald-300/75 truncate">
              System Administration
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden p-1.5 rounded-md text-emerald-200/70 hover:text-white"
          aria-label="Close navigation"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Navigation Options */}
      <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-1">
        <div className="px-2 pb-1 text-[10px] font-semibold tracking-widest uppercase text-emerald-300/60">
          MASTER OPTIONS
        </div>

        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setActiveTab(item.id);
                setMobileMenuOpen(false);
              }}
              className={`w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-lg text-[13px] font-medium transition-colors cursor-pointer ${
                active
                  ? 'bg-emerald-500 text-slate-950 font-semibold shadow-sm'
                  : 'text-emerald-50/90 hover:bg-emerald-900/50 hover:text-white border border-transparent hover:border-emerald-800/50'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    active ? 'text-slate-950' : 'text-emerald-400/85'
                  }`}
                />
                <span className="truncate">{item.label}</span>
              </span>
              {item.id === 'members' ? (
                <span
                  className={`text-[11px] font-mono tabular-nums ${
                    active ? 'text-slate-950/80' : 'text-emerald-300/80'
                  }`}
                >
                  {personnel.length}
                </span>
              ) : item.id === 'approvals' && pendingRequests.length > 0 ? (
                <span
                  className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold font-mono tabular-nums ${
                    active
                      ? 'bg-slate-950/20 text-slate-950'
                      : 'bg-amber-400/20 text-amber-300 border border-amber-400/40'
                  }`}
                >
                  {pendingRequests.length}
                </span>
              ) : item.id === 'login_history' ? (
                <span className="inline-flex items-center gap-1.5 shrink-0">
                  <span
                    className={`w-2 h-2 rounded-full animate-pulse ${
                      active ? 'bg-slate-950' : 'bg-emerald-400'
                    }`}
                    title="Realtime tracking active"
                  />
                  <span
                    className={`text-[11px] font-mono tabular-nums ${
                      active ? 'text-slate-950/80' : 'text-emerald-300/80'
                    }`}
                  >
                    {mergedLoginLogs.length}
                  </span>
                </span>
              ) : null}
            </button>
          );
        })}
      </nav>

      {/* Bottom Workspace / Exit actions */}
      <div className="shrink-0 border-t border-emerald-900/70 bg-[#02160f] p-3 space-y-2">
        <button
          type="button"
          onClick={onEnterWorkspace}
          className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg text-xs font-bold text-slate-950 bg-emerald-500 hover:bg-emerald-400 transition-colors cursor-pointer"
        >
          <span>Open App Workspace</span>
          <ArrowRight className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={onExitToLogin}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-emerald-100 bg-[#062419] border border-emerald-800/60 hover:bg-emerald-900/60 hover:text-white transition-colors cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5 text-emerald-400" />
          <span>Back to Login Portal</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#060B16] text-slate-100 overflow-x-clip">
      <aside className="no-print hidden lg:block shrink-0 h-screen sticky top-0 z-30">
        {renderSidebarContent()}
      </aside>

      <AnimatePresence>
        {mobileMenuOpen ? (
          <div className="no-print fixed inset-0 z-50 lg:hidden flex">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={BACKDROP_TRANSITION}
              className="fixed inset-0 bg-black/70 backdrop-blur-[2px]"
              onClick={() => setMobileMenuOpen(false)}
              aria-hidden="true"
            />
            <motion.div
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ duration: 0.35, ease: SMOOTH_EASE }}
              className="relative z-10 h-full"
            >
              {renderSidebarContent()}
            </motion.div>
          </div>
        ) : null}
      </AnimatePresence>

      <div className="flex-1 min-w-0 flex flex-col">
        {/* Sticky Top Context Header */}
        <header className="no-print sticky top-0 z-20 bg-[#08101E]/95 backdrop-blur border-b border-slate-800/80 px-4 sm:px-6 py-2.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 text-slate-300 hover:bg-slate-800 rounded-md shrink-0"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <div className="text-[10px] font-semibold tracking-wider text-emerald-400 uppercase truncate">
                MASTER CONTROL · {tabMeta[activeTab].crumb}
              </div>
              <div className="text-sm sm:text-base font-bold text-white truncate">
                {tabMeta[activeTab].title}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onEnterWorkspace}
              className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-950 bg-emerald-500 rounded-lg hover:bg-emerald-400 transition-colors whitespace-nowrap"
            >
              <span>Open App</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onExitToLogin}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-200 bg-[#0C1526] border border-slate-700 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5 text-emerald-400" />
              <span>Login Portal</span>
            </button>
          </div>
        </header>

        <main className="flex-1 min-w-0 max-w-[1440px] w-full mx-auto p-4 sm:p-6 space-y-5">
          {/* MEMBER DATABASE TAB */}
          {activeTab === 'members' ? (
            <div className="space-y-5">
              {/* Summary Strip */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="bg-[#0C1526] border border-emerald-500/35 rounded-xl px-4 py-3">
                  <div className="text-[11px] text-emerald-400 font-medium flex items-center justify-between">
                    <span>Database Status</span>
                    <span className="text-[10px] uppercase tracking-wider">Active</span>
                  </div>
                  <div className="text-xl font-bold text-white tabular-nums mt-0.5">
                    {personnel.length} Members
                  </div>
                </div>
                <div className="bg-[#0C1526] border border-slate-800 rounded-xl px-4 py-3">
                  <div className="text-[11px] text-slate-400">Active Login BD IDs</div>
                  <div className="text-xl font-bold text-emerald-400 tabular-nums mt-0.5">
                    {activeLoginCount}
                  </div>
                </div>
                <div className="bg-[#0C1526] border border-slate-800 rounded-xl px-4 py-3">
                  <div className="text-[11px] text-slate-400">Pending Approvals</div>
                  <div className="text-xl font-bold text-amber-300 tabular-nums mt-0.5">
                    {pendingRequests.length}
                  </div>
                </div>
                <div className="bg-[#0C1526] border border-slate-800 rounded-xl px-4 py-3">
                  <div className="text-[11px] text-slate-400">Default Member PIN</div>
                  <div className="text-xl font-bold text-white font-mono tabular-nums mt-0.5">
                    {defaultPin}
                  </div>
                </div>
              </div>

              {pendingRequests.length > 0 ? (
                <div className="bg-amber-500/10 border border-amber-500/40 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 text-xs">
                    <Clock className="w-4 h-4 text-amber-300 shrink-0" />
                    <div>
                      <div className="font-semibold text-amber-200">
                        {pendingRequests.length} new member sign-up request
                        {pendingRequests.length === 1 ? '' : 's'} waiting for Master Admin approval
                      </div>
                      <div className="text-[11px] text-amber-200/75">
                        Approve requests to add them into the Member Database and enable their login.
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('approvals')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded-lg shrink-0"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>Review Approvals ({pendingRequests.length})</span>
                  </button>
                </div>
              ) : null}

              {/* Firebase User ID & PIN Sync Banner */}
              <div className="bg-[#0C1526] border border-slate-800 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  {firebaseUser ? (
                    <Cloud className="w-4 h-4 text-emerald-400 shrink-0" />
                  ) : (
                    <CloudOff className="w-4 h-4 text-slate-400 shrink-0" />
                  )}
                  <div className="min-w-0 text-xs">
                    <div className="font-semibold text-white truncate">
                      {firebaseUser
                        ? `Firebase Auth Connected (${firebaseUser.email || firebaseUser.uid})`
                        : 'Firebase User ID & PIN Sync (Not Connected)'}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Firebase stores only User IDs and hashed PINs for login matching.
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {firebaseUser ? (
                    <>
                      <button
                        type="button"
                        disabled={syncingFirebase}
                        onClick={() => void handleManualFirebaseSync()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-950 bg-emerald-500 rounded-lg hover:bg-emerald-400 disabled:opacity-60"
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 ${syncingFirebase ? 'animate-spin' : ''}`}
                        />
                        <span>{syncingFirebase ? 'Syncing...' : 'Sync IDs & PINs'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDisconnectFirebaseAdmin()}
                        className="px-2.5 py-1.5 text-xs font-medium text-slate-300 bg-[#111C31] border border-slate-700 rounded-lg hover:bg-slate-800"
                      >
                        Disconnect
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      disabled={syncingFirebase}
                      onClick={() => void handleConnectFirebaseAdmin()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-950 bg-emerald-500 rounded-lg hover:bg-emerald-400 disabled:opacity-60"
                    >
                      <Cloud className="w-3.5 h-3.5" />
                      <span>{syncingFirebase ? 'Connecting...' : 'Connect Firebase Admin'}</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Action Toolbar */}
              <div className="bg-[#0C1526] border border-slate-800 rounded-xl p-4 space-y-4">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div className="relative flex-1 min-w-[220px]">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Search BD No, Rank, Name, Trade or Unit..."
                      className="w-full pl-9 pr-3 py-2 text-xs bg-[#111C31] text-white border border-slate-700 rounded-lg focus:outline-none focus:border-emerald-500"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <input
                      ref={csvInputRef}
                      type="file"
                      accept=".csv,.tsv,.txt"
                      onChange={handleCsvFile}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setEditingMember(null);
                        setShowImport((v) => !v);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-200 bg-[#111C31] border border-slate-700 rounded-lg hover:bg-slate-800"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Import CSV / Excel</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => exportPersonnelToCsv(personnel)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-200 bg-[#111C31] border border-slate-700 rounded-lg hover:bg-slate-800"
                    >
                      <Download className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Export CSV</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleOpenNewMember}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-950 bg-emerald-500 rounded-lg hover:bg-emerald-400"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Member</span>
                    </button>
                  </div>
                </div>

                {/* Add / Edit Member — separate modal window (like every other Add) */}
                {editingMember ? (
                  <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
                    <div className="bg-[#0b1424] border border-slate-700 w-full max-w-4xl rounded-xl shadow-2xl p-5 max-h-[92vh] overflow-y-auto">
                  <form onSubmit={handleSaveMember} className="space-y-3 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-white">
                        {personnel.some((p) => p.id === editingMember.id)
                          ? 'Edit Member Record & Login Access'
                          : 'Add New Member to Database'}
                      </span>
                      <button
                        type="button"
                        onClick={() => setEditingMember(null)}
                        className="text-slate-400 hover:text-white"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                      <div>
                        <label className="block text-[11px] font-medium text-slate-300 mb-1">
                          BD No (Login User ID) *
                        </label>
                        <input
                          type="text"
                          inputMode="numeric"
                          required
                          placeholder="e.g. 466823"
                          value={editingMember.bd_no}
                          onChange={(e) => {
                            const cleanBd = filterNumericOnlyInput(e.target.value, 'en');
                            const isAddingNew = !personnel.some(
                              (p) => p.id === editingMember.id,
                            );
                            const matched = isAddingNew
                              ? findPersonByBdNo(personnel, cleanBd)
                              : undefined;
                            setEditingMember(
                              matched
                                ? {
                                    ...editingMember,
                                    bd_no: cleanBd,
                                    rank: matched.rank || editingMember.rank,
                                    name: matched.name || editingMember.name,
                                    name_bn: matched.name_bn ?? editingMember.name_bn,
                                    trade: matched.trade || editingMember.trade,
                                    unit: matched.unit || editingMember.unit,
                                    phone: matched.phone ?? editingMember.phone,
                                    living_status:
                                      matched.living_status ?? editingMember.living_status,
                                    permanent_district:
                                      matched.permanent_district ??
                                      editingMember.permanent_district,
                                    permanent_district_bn:
                                      matched.permanent_district_bn ??
                                      editingMember.permanent_district_bn,
                                    loginPin: matched.loginPin ?? editingMember.loginPin,
                                    loginDisabled: matched.loginDisabled ?? false,
                                  }
                                : { ...editingMember, bd_no: cleanBd },
                            );
                          }}
                          className="w-full px-2.5 py-2 border border-slate-700 rounded-lg bg-[#111C31] text-white font-mono"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-medium text-slate-300 mb-1">
                          Rank *
                        </label>
                        {(() => {
                          const rankOpts =
                            editingMember.rank &&
                            !settings.ranks.some(
                              (r) =>
                                r.toLowerCase() === editingMember.rank.trim().toLowerCase(),
                            )
                              ? [...settings.ranks, editingMember.rank.trim()]
                              : settings.ranks;
                          return (
                            <select
                              value={editingMember.rank}
                              onChange={(e) =>
                                setEditingMember({ ...editingMember, rank: e.target.value })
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
                          value={editingMember.name}
                          onChange={(e) => {
                            const nextName = filterEnglishOnlyInput(e.target.value);
                            const prevAutoBn = transliterateToBangla(editingMember.name);
                            const curBn = editingMember.name_bn ?? '';
                            setEditingMember({
                              ...editingMember,
                              name: nextName,
                              // Bangla name auto-fills from the English name —
                              // unless the Bangla field was edited by hand.
                              name_bn:
                                !curBn.trim() || curBn === prevAutoBn
                                  ? transliterateToBangla(nextName)
                                  : curBn,
                            });
                          }}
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
                          const curTrade = (editingMember.trade ?? '').trim();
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
                                setEditingMember({ ...editingMember, trade: e.target.value })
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
                          Unit *
                        </label>
                        <input
                          type="text"
                          required
                          placeholder="Enter Unit (e.g. 155 UASU BAF / 201 Wing)"
                          value={editingMember.unit}
                          onChange={(e) =>
                            setEditingMember({
                              ...editingMember,
                              unit: filterEnglishOnlyInput(e.target.value),
                            })
                          }
                          className="w-full px-2.5 py-2 border border-slate-700 rounded-lg bg-[#111C31] text-white"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-medium text-slate-300 mb-1">
                          Contact No
                        </label>
                        <input
                          type="text"
                          inputMode="numeric"
                          placeholder="01XXXXXXXXX"
                          value={editingMember.phone ?? ''}
                          onChange={(e) =>
                            setEditingMember({
                              ...editingMember,
                              phone: filterNumericOnlyInput(e.target.value, 'en'),
                            })
                          }
                          className="w-full px-2.5 py-2 border border-slate-700 rounded-lg bg-[#111C31] text-white"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-medium text-slate-300 mb-1">
                          Permanent Address (District)
                        </label>
                        <input
                          type="text"
                          placeholder="District (e.g. Pabna)"
                          value={editingMember.permanent_district ?? ''}
                          onChange={(e) => {
                            const nextDistrict = filterEnglishOnlyInput(e.target.value);
                            const prevAutoBn = transliterateToBangla(
                              editingMember.permanent_district ?? '',
                            );
                            const curBn = editingMember.permanent_district_bn ?? '';
                            setEditingMember({
                              ...editingMember,
                              permanent_district: nextDistrict,
                              // Bangla district auto-fills from the English
                              // district — unless edited by hand.
                              permanent_district_bn:
                                !curBn.trim() || curBn === prevAutoBn
                                  ? transliterateToBangla(nextDistrict)
                                  : curBn,
                            });
                          }}
                          className="w-full px-2.5 py-2 border border-slate-700 rounded-lg bg-[#111C31] text-white"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-medium text-slate-300 mb-1">
                          Permanent District (Bangla, Auto)
                        </label>
                        <input
                          type="text"
                          placeholder="জেলা (auto)"
                          value={editingMember.permanent_district_bn ?? ''}
                          onChange={(e) =>
                            setEditingMember({
                              ...editingMember,
                              permanent_district_bn: e.target.value,
                            })
                          }
                          className="w-full px-2.5 py-2 border border-slate-700 rounded-lg bg-[#111C31] text-white"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-medium text-slate-300 mb-1">
                          Living Status
                        </label>
                        <select
                          value={editingMember.living_status ?? ''}
                          onChange={(e) =>
                            setEditingMember({
                              ...editingMember,
                              living_status: e.target.value,
                            })
                          }
                          className="w-full px-2.5 py-2 border border-slate-700 rounded-lg bg-[#111C31] text-white"
                        >
                          <option value="">Select</option>
                          <option value="L/In">L/In</option>
                          <option value="L/O">L/O</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-[11px] font-medium text-slate-300 mb-1">
                          Name (Bangla, Auto)
                        </label>
                        <input
                          type="text"
                          placeholder="বাংলা নাম (ঐচ্ছিক)"
                          value={editingMember.name_bn ?? ''}
                          onChange={(e) =>
                            setEditingMember({ ...editingMember, name_bn: e.target.value })
                          }
                          className="w-full px-2.5 py-2 border border-slate-700 rounded-lg bg-[#111C31] text-white"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-medium text-slate-300 mb-1">
                          Custom Login PIN (Optional)
                        </label>
                        <input
                          type="text"
                          inputMode="numeric"
                          placeholder={`Blank = Default (${defaultPin})`}
                          value={editingMember.loginPin ?? ''}
                          onChange={(e) =>
                            setEditingMember({ ...editingMember, loginPin: e.target.value })
                          }
                          className="w-full px-2.5 py-2 border border-slate-700 rounded-lg bg-[#111C31] text-white font-mono"
                        />
                      </div>

                      <div className="flex items-end pb-1.5">
                        <label className="flex items-center gap-2 text-slate-200 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={!editingMember.loginDisabled}
                            onChange={(e) =>
                              setEditingMember({
                                ...editingMember,
                                loginDisabled: !e.target.checked,
                              })
                            }
                          />
                          <span>Allow Portal Login</span>
                        </label>
                      </div>
                    </div>

                    <div className="flex justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setEditingMember(null)}
                        className="px-3 py-1.5 bg-[#111C31] border border-slate-700 rounded-lg text-slate-200"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-emerald-500 text-slate-950 rounded-lg font-semibold hover:bg-emerald-400"
                      >
                        <Save className="w-3.5 h-3.5" />
                        <span>Save Member</span>
                      </button>
                    </div>
                  </form>
                    </div>
                  </div>
                ) : null}

                {/* Import CSV / Paste Box */}
                {showImport ? (
                  <div className="border border-slate-700 bg-[#091220] rounded-xl p-4 space-y-3 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-white">
                        Import Members from CSV or Excel Paste
                      </span>
                      <button
                        type="button"
                        onClick={() => csvInputRef.current?.click()}
                        className="inline-flex items-center gap-1 text-emerald-400 font-medium hover:underline"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>Load .csv file</span>
                      </button>
                    </div>
                    <textarea
                      rows={4}
                      value={pasteText}
                      onChange={(e) => setPasteText(e.target.value)}
                      placeholder={`BD No\tRank\tName\tTrade\tUnit\n466823\tSgt\tA G M Musa\tMTOF\t155 UASU BAF`}
                      className="w-full px-3 py-2 text-xs font-mono bg-[#111C31] text-white border border-slate-700 rounded-lg focus:outline-none focus:border-emerald-500"
                    />
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-emerald-400">
                        {parsedImportRows.length > 0
                          ? `${parsedImportRows.length} row(s) detected`
                          : 'Paste tab-separated Excel rows or CSV'}
                      </span>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => setShowImport(false)}
                          className="px-3 py-1.5 bg-[#111C31] border border-slate-700 rounded-lg text-slate-200"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={parsedImportRows.length === 0}
                          onClick={() => void handleConfirmImport()}
                          className="px-3.5 py-1.5 bg-emerald-500 text-slate-950 rounded-lg font-semibold disabled:opacity-50"
                        >
                          Import {parsedImportRows.length} Member(s)
                        </button>
                      </div>
                    </div>
                  </div>
                ) : null}

                {/* Member Database Table */}
                <div className="border border-slate-800 rounded-xl bg-[#091220] overflow-hidden">
                  {filteredDatabase.length === 0 ? (
                    <div className="px-4 py-12 text-center text-xs text-slate-400">
                      {personnel.length === 0
                        ? 'No members saved yet. Click Add Member to create the first login ID.'
                        : 'No matching members found.'}
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead className="bg-[#0F1B2E] border-b border-slate-800 text-[11px] font-semibold uppercase tracking-wide text-slate-300">
                          <tr>
                            <th className="py-2.5 px-3 text-center w-14">Ser No</th>
                            <th className="py-2.5 px-3 text-center w-24">BD No</th>
                            <th className="py-2.5 px-3 text-center w-20">Rank</th>
                            <th className="py-2.5 px-3">Name</th>
                            <th className="py-2.5 px-3">Trade</th>
                            <th className="py-2.5 px-3">Unit</th>
                            <th className="py-2.5 px-3">Contact</th>
                            <th className="py-2.5 px-3">Home District</th>
                            <th className="py-2.5 px-3 text-center w-24">Living Status</th>
                            <th className="py-2.5 px-3 text-center w-24">Login PIN</th>
                            <th className="py-2.5 px-3 text-center w-24">Status</th>
                            <th className="py-2.5 px-3 text-right w-28">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/70">
                          {filteredDatabase.map(({ serNo, person: p }) => {
                            const hasCustomPin = Boolean((p.loginPin ?? '').trim());
                            const hasSignupPinHash = Boolean(p.loginPinHash);
                            const isDisabled = Boolean(p.loginDisabled);
                            return (
                              <tr key={p.id} className="hover:bg-[#111C31]/80 transition-colors">
                                <td className="py-2.5 px-3 text-center text-slate-400 tabular-nums">
                                  {serNo}
                                </td>
                                <td className="py-2.5 px-3 text-center font-mono text-emerald-400 font-semibold tabular-nums">
                                  <div>{p.bd_no}</div>
                                  <div className="font-sans font-normal text-[11px] text-slate-400">
                                    {toBanglaDigits(p.bd_no)}
                                  </div>
                                </td>
                                <td className="py-2.5 px-3 text-center font-medium text-slate-200">
                                  <div>{p.rank || '—'}</div>
                                  {p.rank ? (
                                    <div className="text-[11px] font-normal text-slate-400">
                                      {toBanglaRank(p.rank, settings.ranks, settings.ranksBn)}
                                    </div>
                                  ) : null}
                                </td>
                                <td className="py-2.5 px-3 text-white">
                                  <div>{p.name}</div>
                                  {p.name_bn && p.name_bn !== p.name ? (
                                    <div className="text-[11px] text-slate-400">{p.name_bn}</div>
                                  ) : null}
                                </td>
                                <td className="py-2.5 px-3 text-slate-300">
                                  <div>{p.trade || '—'}</div>
                                  {p.trade ? (
                                    <div className="text-[11px] text-slate-400">
                                      {toBanglaTrade(p.trade, settings.trades, settings.tradesBn)}
                                    </div>
                                  ) : null}
                                </td>
                                <td className="py-2.5 px-3 text-slate-400">{p.unit || '—'}</td>
                                <td className="py-2.5 px-3 text-slate-300 font-mono tabular-nums">
                                  {p.phone ? (
                                    <>
                                      <div>{p.phone}</div>
                                      <div className="font-sans text-[11px] text-slate-400">
                                        {toBanglaDigits(p.phone)}
                                      </div>
                                    </>
                                  ) : (
                                    '—'
                                  )}
                                </td>
                                <td className="py-2.5 px-3 text-slate-300">
                                  {p.permanent_district ? (
                                    <>
                                      <div>{p.permanent_district}</div>
                                      {p.permanent_district_bn ? (
                                        <div className="text-[11px] text-slate-400">
                                          {p.permanent_district_bn}
                                        </div>
                                      ) : null}
                                    </>
                                  ) : (
                                    '—'
                                  )}
                                </td>
                                <td className="py-2.5 px-3 text-center text-slate-300">
                                  {p.living_status ? (
                                    <>
                                      <div>{p.living_status}</div>
                                      <div className="text-[11px] text-slate-400">
                                        {transliterateToBangla(p.living_status)}
                                      </div>
                                    </>
                                  ) : (
                                    '—'
                                  )}
                                </td>
                                <td className="py-2.5 px-3 text-center font-mono tabular-nums">
                                  <div>
                                    {hasCustomPin ? (
                                      <span className="text-white">{p.loginPin}</span>
                                    ) : hasSignupPinHash ? (
                                      <span className="text-sky-300 font-sans text-[11px]">Custom PIN</span>
                                    ) : (
                                      <span className="text-slate-400">Default ({defaultPin})</span>
                                    )}
                                  </div>
                                  {p.pinUpdatedAt ? (
                                    <div
                                      className="font-sans text-[10px] text-emerald-400/90 mt-0.5"
                                      title={formatExactTime(p.pinUpdatedAt)}
                                    >
                                      Updated {formatRelativeTime(p.pinUpdatedAt)}
                                    </div>
                                  ) : null}
                                </td>
                                <td className="py-2.5 px-3 text-center">
                                  <span
                                    className={`text-[11px] font-medium ${
                                      isDisabled ? 'text-amber-300' : 'text-emerald-400'
                                    }`}
                                  >
                                    {isDisabled ? 'Disabled' : 'Active'}
                                  </span>
                                </td>
                                <td className="py-2.5 px-3 text-right">
                                  <div className="inline-flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => void handleToggleMemberAccess(p)}
                                      className="p-1.5 text-slate-400 hover:text-emerald-400 hover:bg-slate-800 rounded"
                                      title={isDisabled ? 'Enable login' : 'Disable login'}
                                    >
                                      {isDisabled ? (
                                        <UserCheck className="w-3.5 h-3.5" />
                                      ) : (
                                        <UserX className="w-3.5 h-3.5" />
                                      )}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setShowImport(false);
                                        setEditingMember({ ...p });
                                      }}
                                      className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded"
                                      title="Edit member"
                                    >
                                      <Pencil className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => onDeletePerson(p)}
                                      className="p-1.5 text-slate-400 hover:text-red-400 hover:bg-red-500/10 rounded"
                                      title="Delete member"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            </div>
          ) : null}

          {/* PENDING SIGN-UP APPROVALS TAB */}
          {activeTab === 'approvals' ? (
            <div className="space-y-5">
              <div className="bg-[#0C1526] border border-slate-800 rounded-xl p-4 sm:p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm sm:text-base font-bold text-white">
                      Pending Member Sign-Up Requests ({pendingRequests.length})
                    </h2>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Approving a request adds the member to the active Database and lets them log in immediately with their chosen PIN.
                    </p>
                  </div>
                  {firebaseUser ? (
                    <button
                      type="button"
                      disabled={syncingFirebase}
                      onClick={() => void handleManualFirebaseSync()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-950 bg-emerald-500 rounded-lg hover:bg-emerald-400 disabled:opacity-60 shrink-0"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${syncingFirebase ? 'animate-spin' : ''}`}
                      />
                      <span>{syncingFirebase ? 'Refreshing...' : 'Refresh Queue'}</span>
                    </button>
                  ) : null}
                </div>

                {!firebaseUser ? (
                  <div className="border border-amber-500/40 bg-amber-500/[0.07] rounded-xl px-4 py-3 space-y-3">
                    <div className="text-xs text-amber-200 leading-relaxed">
                      <span className="font-bold">Firebase Admin is not connected.</span>{' '}
                      New registration requests are stored in the cloud and stay invisible
                      here until the admin account ({FIREBASE_ADMIN_EMAIL}) is connected.
                      The queue below only shows requests saved on this device.
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={adminLinkBusy}
                        onClick={() => void handleSendAdminSignInLink()}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded-lg shrink-0 disabled:opacity-60"
                      >
                        <Mail className="w-3.5 h-3.5" />
                        <span>
                          {adminLinkBusy
                            ? 'Sending...'
                            : adminLinkSent
                              ? 'Send Sign-In Link Again'
                              : `Send Sign-In Link to ${FIREBASE_ADMIN_EMAIL}`}
                        </span>
                      </button>
                      {!isNativeAppShell() ? (
                        <button
                          type="button"
                          disabled={syncingFirebase}
                          onClick={() => void handleConnectFirebaseAdmin()}
                          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-200 bg-[#111C31] border border-slate-700 rounded-lg hover:bg-slate-800 disabled:opacity-60"
                        >
                          <Cloud className="w-3.5 h-3.5" />
                          <span>
                            {syncingFirebase ? 'Connecting...' : 'Connect with Google'}
                          </span>
                        </button>
                      ) : null}
                    </div>
                    {adminLinkSent ? (
                      <div className="space-y-2">
                        <p className="text-[11px] text-amber-100/80 leading-relaxed">
                          Link sent. Open Gmail ({FIREBASE_ADMIN_EMAIL}) and tap the
                          sign-in link — if it opens this app, you are connected. If it
                          opens the browser instead, copy the full link from the email
                          and paste it below.
                        </p>
                        <div className="flex flex-col sm:flex-row gap-2">
                          <input
                            type="text"
                            value={adminLinkPaste}
                            onChange={(e) => setAdminLinkPaste(e.target.value)}
                            placeholder="Paste the sign-in link from the email here"
                            className="flex-1 min-w-0 px-3 py-2 text-xs bg-[#111C31] text-white border border-slate-700 rounded-lg focus:outline-none focus:border-amber-400"
                          />
                          <button
                            type="button"
                            disabled={adminLinkBusy || !adminLinkPaste.trim()}
                            onClick={() => void handleCompleteAdminSignInLink()}
                            className="px-3 py-2 text-xs font-bold text-slate-950 bg-emerald-500 hover:bg-emerald-400 rounded-lg shrink-0 disabled:opacity-60"
                          >
                            Connect with Link
                          </button>
                        </div>
                      </div>
                    ) : null}
                  </div>
                ) : firebaseUser.email &&
                  !isFirebaseAdminEmail(firebaseUser.email) ? (
                  <div className="border border-amber-500/40 bg-amber-500/[0.07] rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="text-xs text-amber-200 leading-relaxed">
                      <span className="font-bold">
                        Connected as {firebaseUser.email} — this is not the admin account.
                      </span>{' '}
                      Cloud registration requests are only visible to {FIREBASE_ADMIN_EMAIL}.
                      Disconnect and connect with the admin account.
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleDisconnectFirebaseAdmin()}
                      className="px-3 py-2 text-xs font-bold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded-lg shrink-0"
                    >
                      Disconnect
                    </button>
                  </div>
                ) : null}

                {pendingRequests.length === 0 ? (
                  <div className="border border-slate-800 rounded-xl bg-[#091220] px-4 py-12 text-center text-xs text-slate-400">
                    No pending sign-up requests right now. New registrations from the User Login Portal will appear here for approval.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-800 border border-slate-800 rounded-xl bg-[#091220] overflow-hidden">
                    {pendingRequests.map((req) => {
                      const busy = processingRequestId === req.id;
                      return (
                        <div
                          key={req.id}
                          className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                        >
                          <div className="space-y-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono font-bold text-emerald-400 text-sm">
                                BD/{req.bdNo}
                              </span>
                              <span className="font-semibold text-white text-sm">
                                {req.rank} {req.name}
                              </span>
                              {req.nameBn ? (
                                <span className="text-slate-400">({req.nameBn})</span>
                              ) : null}
                            </div>
                            <div className="text-slate-300 flex flex-wrap items-center gap-x-3 gap-y-1">
                              <span>
                                Trade: <strong className="text-white">{req.trade || '—'}</strong>
                              </span>
                              <span>
                                Unit: <strong className="text-emerald-300">{req.unit}</strong>
                              </span>
                              <span className="text-slate-400">
                                Requested {formatDateByPattern(req.createdAt, settings.dateFormat)}
                              </span>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => {
                                void (async () => {
                                  setProcessingRequestId(req.id);
                                  try {
                                    await onRejectSignupRequest(req);
                                  } finally {
                                    setProcessingRequestId(null);
                                  }
                                })();
                              }}
                              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-red-300 bg-red-500/10 border border-red-500/35 rounded-lg hover:bg-red-500/20 disabled:opacity-50"
                            >
                              <X className="w-3.5 h-3.5" />
                              <span>Reject</span>
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => {
                                void (async () => {
                                  setProcessingRequestId(req.id);
                                  try {
                                    await onApproveSignupRequest(req);
                                  } finally {
                                    setProcessingRequestId(null);
                                  }
                                })();
                              }}
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-slate-950 bg-emerald-500 rounded-lg hover:bg-emerald-400 disabled:opacity-50"
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>{busy ? 'Approving...' : 'Approve & Add'}</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {resolvedRequests.length > 0 ? (
                <div className="bg-[#0C1526] border border-slate-800 rounded-xl p-4 sm:p-5 space-y-3 text-xs">
                  <h3 className="font-bold text-slate-200">
                    Recent Decisions ({resolvedRequests.length})
                  </h3>
                  <div className="divide-y divide-slate-800 border border-slate-800 rounded-xl bg-[#091220] overflow-hidden">
                    {resolvedRequests.slice(0, 15).map((req) => (
                      <div
                        key={req.id}
                        className="px-4 py-2.5 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0 truncate">
                          <span className="font-mono text-emerald-400 mr-2">{req.bdNo}</span>
                          <span className="text-white font-medium">
                            {req.rank} {req.name}
                          </span>
                          <span className="text-slate-400 ml-2">· {req.unit}</span>
                        </div>
                        <span
                          className={`text-[11px] font-semibold uppercase tracking-wider shrink-0 ${
                            req.status === 'approved' ? 'text-emerald-400' : 'text-red-400'
                          }`}
                        >
                          {req.status}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}

          {/* REALTIME LOGIN HISTORY TAB */}
          {activeTab === 'login_history' ? (
            <div className="space-y-4">
              {/* Live Stream Status & Actions */}
              <div className="bg-[#0C1526] border border-slate-800 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="relative flex h-2.5 w-2.5 shrink-0">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                    <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500" />
                  </span>
                  <div className="min-w-0 text-xs">
                    <div className="font-semibold text-white flex items-center gap-2">
                      <span>Realtime Login Stream</span>
                      <span className="text-[10px] font-mono uppercase tracking-wider text-emerald-400">
                        {firebaseLogLive
                          ? 'Cloud + Local Live'
                          : 'Local Live'}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {firebaseLogLive
                        ? 'Streaming live login attempts across connected devices via Firestore.'
                        : 'Tracking all local portal and Master Control logins in real time. Connect Firebase Admin for cross-device sync.'}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {!firebaseUser ? (
                    <button
                      type="button"
                      disabled={syncingFirebase}
                      onClick={() => void handleConnectFirebaseAdmin()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-950 bg-emerald-500 rounded-lg hover:bg-emerald-400 disabled:opacity-60"
                    >
                      <Radio className="w-3.5 h-3.5" />
                      <span>{syncingFirebase ? 'Connecting...' : 'Sync Cloud Live'}</span>
                    </button>
                  ) : null}
                  {mergedLoginLogs.length > 0 ? (
                    <button
                      type="button"
                      disabled={clearingLogs}
                      onClick={() => void handleClearAllLoginLogs()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-300 bg-red-500/10 border border-red-500/30 rounded-lg hover:bg-red-500/20 disabled:opacity-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{clearingLogs ? 'Clearing...' : 'Clear Log'}</span>
                    </button>
                  ) : null}
                </div>
              </div>

              {/* Filter & Search Bar */}
              <div className="bg-[#0C1526] border border-slate-800 rounded-xl p-4 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="relative flex-1 min-w-[200px]">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={logSearch}
                      onChange={(e) => setLogSearch(e.target.value)}
                      placeholder="Search BD No, Rank, Name, Unit or Device..."
                      className="w-full pl-9 pr-3 py-2 text-xs bg-[#111C31] text-white border border-slate-700 rounded-lg focus:outline-none focus:border-emerald-500"
                    />
                  </div>

                  <div className="inline-flex items-center rounded-lg border border-slate-700 bg-[#111C31] p-0.5 text-xs shrink-0 self-start sm:self-auto">
                    {(['all', 'success', 'failed'] as const).map((statusOpt) => {
                      const active = logFilter === statusOpt;
                      const label =
                        statusOpt === 'all'
                          ? `All (${mergedLoginLogs.length})`
                          : statusOpt === 'success'
                            ? `Success (${mergedLoginLogs.filter((l) => l.status === 'success').length})`
                            : `Failed (${mergedLoginLogs.filter((l) => l.status === 'failed').length})`;
                      return (
                        <button
                          key={statusOpt}
                          type="button"
                          onClick={() => setLogFilter(statusOpt)}
                          className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                            active
                              ? 'bg-emerald-500 text-slate-950 font-semibold'
                              : 'text-slate-300 hover:text-white'
                          }`}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {filteredLoginLogs.length === 0 ? (
                  <div className="border border-slate-800 rounded-xl bg-[#091220] px-4 py-12 text-center text-xs text-slate-400">
                    {mergedLoginLogs.length === 0
                      ? 'No login events recorded yet. Sign-in attempts will appear here automatically in real time.'
                      : 'No login events match your search filter.'}
                  </div>
                ) : (
                  <div className="border border-slate-800 rounded-xl bg-[#091220] overflow-hidden">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="bg-[#0F1B2E] border-b border-slate-800 text-[11px] font-semibold uppercase tracking-wide text-slate-300">
                            <th className="py-2.5 px-3">Time</th>
                            <th className="py-2.5 px-3">User ID (BD No)</th>
                            <th className="py-2.5 px-3">Member &amp; Unit</th>
                            <th className="py-2.5 px-3">Status &amp; Note</th>
                            <th className="py-2.5 px-3">Device / Sync</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/70 text-xs">
                          {filteredLoginLogs.map((entry) => {
                            const isSuccess = entry.status === 'success';
                            return (
                              <tr
                                key={entry.id}
                                className="hover:bg-[#111C31]/80 transition-colors"
                              >
                                <td className="py-2.5 px-3 whitespace-nowrap align-top">
                                  <div className="font-medium text-white tabular-nums">
                                    {formatRelativeTime(entry.timestamp)}
                                  </div>
                                  <div className="text-[10px] text-slate-400 tabular-nums mt-0.5">
                                    {formatExactTime(entry.timestamp)}
                                  </div>
                                </td>
                                <td className="py-2.5 px-3 whitespace-nowrap align-top">
                                  <div className="font-mono font-semibold text-emerald-400 tabular-nums">
                                    {entry.bdNo}
                                  </div>
                                  <div className="text-[10px] uppercase tracking-wider text-slate-400 mt-0.5">
                                    {entry.role === 'master' ? 'Master Admin' : 'Member'}
                                  </div>
                                </td>
                                <td className="py-2.5 px-3 align-top">
                                  <div className="font-medium text-white">
                                    {[entry.rank, entry.name].filter(Boolean).join(' ') || 'Unregistered ID'}
                                  </div>
                                  {entry.unit ? (
                                    <div className="text-[11px] text-slate-400 mt-0.5">
                                      {entry.unit}
                                    </div>
                                  ) : null}
                                </td>
                                <td className="py-2.5 px-3 align-top">
                                  <div className="flex items-center gap-1.5">
                                    <span
                                      className={`w-2 h-2 rounded-full shrink-0 ${
                                        isSuccess ? 'bg-emerald-400' : 'bg-red-400'
                                      }`}
                                    />
                                    <span
                                      className={`font-semibold ${
                                        isSuccess ? 'text-emerald-400' : 'text-red-400'
                                      }`}
                                    >
                                      {isSuccess ? 'Success' : 'Failed'}
                                    </span>
                                  </div>
                                  {entry.reason ? (
                                    <div className="text-[11px] text-slate-400 mt-0.5 max-w-xs">
                                      {entry.reason}
                                    </div>
                                  ) : null}
                                </td>
                                <td className="py-2.5 px-3 align-top whitespace-nowrap">
                                  <div className="text-slate-200">{entry.device}</div>
                                  <div className="text-[10px] text-slate-400 uppercase tracking-wider mt-0.5">
                                    {entry.source === 'firebase' ? 'Firestore Live' : 'Local'}
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            </div>
          ) : null}

          {/* ACCESS & CREDENTIALS TAB */}
          {activeTab === 'credentials' ? (
            <form
              onSubmit={(e) => void handleSaveCredentials(e)}
              className="max-w-2xl bg-[#0C1526] border border-slate-800 rounded-xl p-6 space-y-5"
            >
              <div className="flex items-start gap-3 pb-4 border-b border-slate-800">
                <div className="w-10 h-10 rounded-lg bg-emerald-500/15 border border-emerald-500/35 flex items-center justify-center text-emerald-400 shrink-0">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-white">
                    Master Control &amp; Member Login Policy
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Any BD No saved in the Member Database can sign in through the User Login Portal using its individual PIN or the Default Member PIN.
                  </p>
                </div>
              </div>

              <div className="space-y-4 text-xs">
                <label className="flex items-center gap-2.5 text-sm font-medium text-slate-100 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={portalEnabledDraft}
                    onChange={(e) => setPortalEnabledDraft(e.target.checked)}
                    className="rounded border-slate-600"
                  />
                  <span>Require User Login Portal when opening OfficeMate</span>
                </label>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                  <div>
                    <label className="block font-medium text-slate-300 mb-1.5">
                      Master Control User ID
                    </label>
                    <input
                      type="text"
                      required
                      value={masterUserIdDraft}
                      onChange={(e) =>
                        setMasterUserIdDraft(filterNumericOnlyInput(e.target.value, 'en'))
                      }
                      className="w-full px-3 py-2.5 bg-[#111C31] text-white border border-slate-700 rounded-lg font-mono focus:outline-none focus:border-emerald-500"
                    />
                  </div>

                  <div>
                    <label className="block font-medium text-slate-300 mb-1.5">
                      Default Member Login PIN
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      required
                      value={defaultMemberPinDraft}
                      onChange={(e) => setDefaultMemberPinDraft(e.target.value)}
                      placeholder="e.g. 1124"
                      className="w-full px-3 py-2.5 bg-[#111C31] text-white border border-slate-700 rounded-lg font-mono focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-800">
                  <div>
                    <label className="block font-medium text-slate-300 mb-1.5">
                      New Master Password (Optional)
                    </label>
                    <input
                      type="password"
                      value={newMasterPass}
                      onChange={(e) => setNewMasterPass(e.target.value)}
                      placeholder="Leave blank to keep current password"
                      className="w-full px-3 py-2.5 bg-[#111C31] text-white border border-slate-700 rounded-lg font-mono focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-300 mb-1.5">
                      Confirm Master Password
                    </label>
                    <input
                      type="password"
                      value={confirmMasterPass}
                      onChange={(e) => setConfirmMasterPass(e.target.value)}
                      placeholder="Re-enter new password"
                      className="w-full px-3 py-2.5 bg-[#111C31] text-white border border-slate-700 rounded-lg font-mono focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>
                {settings.masterPinUpdatedAt ? (
                  <div className="text-[11px] text-emerald-400/90 flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      Master Login PIN updated {formatRelativeTime(settings.masterPinUpdatedAt)} ({formatExactTime(settings.masterPinUpdatedAt)})
                    </span>
                  </div>
                ) : null}
              </div>

              <div className="pt-3 border-t border-slate-800 flex justify-end">
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-slate-950 bg-emerald-500 rounded-lg hover:bg-emerald-400"
                >
                  <Save className="w-4 h-4" />
                  <span>Save Credentials</span>
                </button>
              </div>
            </form>
          ) : null}

          {/* OFFICES & UNIT DEFAULTS TAB */}
          {activeTab === 'offices' ? (
            <div className="max-w-3xl space-y-5">
              <form
                onSubmit={(e) => void handleSaveOfficeDefaults(e)}
                className="bg-[#0C1526] border border-slate-800 rounded-xl p-6 space-y-4 text-xs"
              >
                <h2 className="text-base font-bold text-white">Active Office &amp; Formatting</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block font-medium text-slate-300 mb-1.5">
                      Active Unit / Office Name
                    </label>
                    <input
                      type="text"
                      required
                      value={defaultUnitDraft}
                      onChange={(e) => setDefaultUnitDraft(e.target.value)}
                      className="w-full px-3 py-2.5 bg-[#111C31] text-white border border-slate-700 rounded-lg focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-300 mb-1.5">
                      Default Document Date Format
                    </label>
                    <select
                      value={dateFormatDraft}
                      onChange={(e) => setDateFormatDraft(e.target.value as DateFormatOption)}
                      className="w-full px-3 py-2.5 bg-[#111C31] text-white border border-slate-700 rounded-lg focus:outline-none focus:border-emerald-500"
                    >
                      <option value="DD Mon YY">DD Mon YY</option>
                      <option value="DD MMM YYYY">DD MMM YYYY</option>
                      <option value="DD/MM/YYYY">DD/MM/YYYY</option>
                      <option value="YYYY-MM-DD">YYYY-MM-DD</option>
                    </select>
                  </div>
                </div>
                <div className="flex justify-end">
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-slate-950 bg-emerald-500 rounded-lg hover:bg-emerald-400"
                  >
                    <Save className="w-4 h-4" />
                    <span>Save Defaults</span>
                  </button>
                </div>
              </form>

              <div className="bg-[#0C1526] border border-slate-800 rounded-xl p-6 space-y-4 text-xs">
                <h3 className="text-sm font-bold text-white">Registered Offices</h3>

                <form
                  onSubmit={(e) => void handleAddOffice(e)}
                  className="grid grid-cols-1 sm:grid-cols-3 gap-2.5"
                >
                  <input
                    type="text"
                    required
                    placeholder="Unit Name (e.g. 201 Maint Wing)"
                    value={newOfficeName}
                    onChange={(e) => setNewOfficeName(e.target.value)}
                    className="px-3 py-2 bg-[#111C31] text-white border border-slate-700 rounded-lg"
                  />
                  <input
                    type="text"
                    placeholder="Command / Base"
                    value={newOfficeCommand}
                    onChange={(e) => setNewOfficeCommand(e.target.value)}
                    className="px-3 py-2 bg-[#111C31] text-white border border-slate-700 rounded-lg"
                  />
                  <button
                    type="submit"
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-emerald-500 text-slate-950 font-semibold rounded-lg hover:bg-emerald-400"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add &amp; Activate Office</span>
                  </button>
                </form>

                <div className="divide-y divide-slate-800 border border-slate-800 rounded-xl bg-[#091220] overflow-hidden">
                  {(settings.registeredOffices ?? []).length === 0 ? (
                    <div className="px-4 py-6 text-center text-slate-400">
                      No additional offices registered yet.
                    </div>
                  ) : (
                    (settings.registeredOffices ?? []).map((office) => {
                      const isActive =
                        office.unitName.trim().toLowerCase() ===
                        settings.defaultUnit.trim().toLowerCase();
                      return (
                        <div
                          key={office.id}
                          className="px-4 py-3 flex items-center justify-between gap-3"
                        >
                          <div>
                            <div className="font-semibold text-white flex items-center gap-2">
                              <span>{office.unitName}</span>
                              {isActive ? (
                                <span className="inline-flex items-center gap-1 text-[11px] text-emerald-400 font-medium">
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  Active
                                </span>
                              ) : null}
                            </div>
                            <div className="text-[11px] text-slate-400">
                              {office.command || 'Bangladesh Air Force'} · Added{' '}
                              {formatDateByPattern(office.createdAt, settings.dateFormat)}
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            {!isActive ? (
                              <button
                                type="button"
                                onClick={() => void handleActivateOffice(office)}
                                className="px-2.5 py-1 text-xs font-medium text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 rounded hover:bg-emerald-500/20"
                              >
                                Activate
                              </button>
                            ) : null}
                            {(settings.registeredOffices ?? []).length > 1 ? (
                              <button
                                type="button"
                                onClick={() => void handleRemoveOffice(office.id)}
                                className="p-1.5 text-slate-400 hover:text-red-400 rounded"
                                title="Remove office"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            ) : null}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </div>
          ) : null}

          {/* BACKUP & OVERVIEW TAB */}
          {activeTab === 'backup' ? (
            <div className="max-w-3xl space-y-5">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="bg-[#0C1526] border border-slate-800 rounded-xl px-4 py-3">
                  <div className="text-[11px] text-slate-400">Members</div>
                  <div className="text-xl font-bold text-white tabular-nums mt-0.5">
                    {personnel.length}
                  </div>
                </div>
                <div className="bg-[#0C1526] border border-slate-800 rounded-xl px-4 py-3">
                  <div className="text-[11px] text-slate-400">Templates</div>
                  <div className="text-xl font-bold text-white tabular-nums mt-0.5">
                    {templates.length}
                  </div>
                </div>
                <div className="bg-[#0C1526] border border-slate-800 rounded-xl px-4 py-3">
                  <div className="text-[11px] text-slate-400">Signers</div>
                  <div className="text-xl font-bold text-white tabular-nums mt-0.5">
                    {signers.length}
                  </div>
                </div>
                <div className="bg-[#0C1526] border border-slate-800 rounded-xl px-4 py-3">
                  <div className="text-[11px] text-slate-400">Documents Saved</div>
                  <div className="text-xl font-bold text-white tabular-nums mt-0.5">
                    {documents.length}
                  </div>
                </div>
              </div>

              <div className="bg-[#0C1526] border border-slate-800 rounded-xl p-6 space-y-4 text-xs">
                <div className="flex items-start gap-3">
                  <Database className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <h2 className="text-base font-bold text-white">
                      Full Database Backup &amp; Restore
                    </h2>
                    <p className="text-slate-300 leading-relaxed">
                      Download or restore a complete JSON snapshot containing the Member Database, templates, signers, settings, and document history.
                    </p>
                    {settings.lastBackupAt ? (
                      <div className="text-emerald-400 font-medium pt-1">
                        Last backup:{' '}
                        {formatDateByPattern(settings.lastBackupAt, settings.dateFormat)}
                      </div>
                    ) : null}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 pt-2">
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
                    <span>Restore Backup JSON</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void onBackupDownload()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-slate-950 bg-emerald-500 rounded-lg hover:bg-emerald-400"
                  >
                    <Download className="w-4 h-4" />
                    <span>Download Backup JSON</span>
                  </button>
                </div>
              </div>
            </div>
          ) : null}

          {activeTab === 'firebase_links' ? (
            <div className="max-w-3xl space-y-5">
              <div className="bg-[#0C1526] border border-slate-800 rounded-xl p-6 space-y-4 text-xs">
                <div className="flex items-start gap-3">
                  <Cloud className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <h2 className="text-base font-bold text-white">
                      Members’ Own Firebase Projects
                    </h2>
                    <p className="text-slate-300 leading-relaxed">
                      When a member connects their own Firebase, the link is
                      stored here against their BD No. Their work then syncs
                      to their own project, and signing in with their User ID
                      reconnects it on any device. Disconnecting a link stops
                      the app from using that project — their local work is
                      kept, and the next sign-in syncs to the shared cloud.
                    </p>
                  </div>
                </div>

                {!firebaseUser ? (
                  <div className="px-3 py-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-200 leading-relaxed">
                    Connect Firebase Admin (Google sign-in) to view the linked
                    projects.
                    <button
                      type="button"
                      disabled={syncingFirebase}
                      onClick={() => void handleConnectFirebaseAdmin()}
                      className="ml-2 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-950 bg-emerald-500 rounded-lg hover:bg-emerald-400 disabled:opacity-60"
                    >
                      <Cloud className="w-3.5 h-3.5" />
                      <span>{syncingFirebase ? 'Connecting...' : 'Connect Firebase Admin'}</span>
                    </button>
                  </div>
                ) : linksLoading ? (
                  <div className="text-slate-400">Loading linked projects…</div>
                ) : linksError ? (
                  <div className="px-3 py-2.5 rounded-lg bg-red-500/10 border border-red-500/30 text-red-200 leading-relaxed">
                    {linksError}
                    <button
                      type="button"
                      onClick={() => void loadFirebaseLinks()}
                      className="ml-2 underline cursor-pointer"
                    >
                      Try again
                    </button>
                  </div>
                ) : firebaseLinks.length === 0 ? (
                  <div className="text-slate-400">
                    No member has linked their own Firebase yet. Members can
                    connect one from Settings → Cloud Sync, or on their first
                    sign-in.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="text-slate-400 border-b border-slate-800">
                          <th className="py-2 pr-3 font-semibold">BD No</th>
                          <th className="py-2 pr-3 font-semibold">Gmail</th>
                          <th className="py-2 pr-3 font-semibold">Project</th>
                          <th className="py-2 pr-3 font-semibold">Linked</th>
                          <th className="py-2 font-semibold text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {firebaseLinks.map((row) => (
                          <tr key={row.bdNo} className="border-b border-slate-800/60">
                            <td className="py-2.5 pr-3 font-mono text-slate-100">BD/{row.bdNo}</td>
                            <td className="py-2.5 pr-3 text-slate-300 break-all">
                              {row.ownerEmail || '—'}
                            </td>
                            <td className="py-2.5 pr-3 font-mono text-slate-300 break-all">
                              {row.projectId}
                            </td>
                            <td className="py-2.5 pr-3 text-slate-400 whitespace-nowrap">
                              {row.linkedAt
                                ? formatDateByPattern(row.linkedAt, settings.dateFormat)
                                : '—'}
                            </td>
                            <td className="py-2.5 text-right">
                              {confirmingDisconnect === row.bdNo ? (
                                <span className="inline-flex gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => void handleDisconnectUserFirebase(row.bdNo)}
                                    className="px-2.5 py-1.5 text-xs font-bold text-white bg-red-600 rounded-lg hover:bg-red-500 cursor-pointer"
                                  >
                                    Confirm Disconnect
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmingDisconnect(null)}
                                    className="px-2.5 py-1.5 text-xs font-medium text-slate-300 bg-[#111C31] border border-slate-700 rounded-lg hover:bg-slate-800 cursor-pointer"
                                  >
                                    Keep
                                  </button>
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmingDisconnect(row.bdNo)}
                                  className="px-2.5 py-1.5 text-xs font-medium text-slate-300 bg-[#111C31] border border-slate-700 rounded-lg hover:bg-slate-800 cursor-pointer"
                                >
                                  Disconnect
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          ) : null}
        </main>
      </div>
    </div>
  );
};
