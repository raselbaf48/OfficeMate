import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Download, FileSpreadsheet, FileText, Lock, LogOut, Menu, Printer, Shield } from 'lucide-react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import {
  ConfirmModal,
  GuideModal,
  PinLockScreen,
  ToastContainer,
  ToastMessage,
} from './components/CommonModals';
import { MasterControlAuthModal } from './components/MasterControlAuthModal';
import { MasterControlPanel } from './components/MasterControlPanel';
import { OfflineIndicator, PWAInstallButton } from './components/PWAComponents';
import { Sidebar } from './components/Sidebar';
import { UserLoginPortal } from './components/UserLoginPortal';
import { DEFAULT_SETTINGS } from './data/seedData';
import { BatchGeneratePage } from './pages/BatchGeneratePage';
import { GenerateDocumentPage } from './pages/GenerateDocumentPage';
import { HistoryPage } from './pages/HistoryPage';
import { PersonnelPage } from './pages/PersonnelPage';
import { SettingsPage } from './pages/SettingsPage';
import { DownloadsPage } from './pages/DownloadsPage';
import { TemplateBuilderPage } from './pages/TemplateBuilderPage';
import { TemplatesPage } from './pages/TemplatesPage';
import { UploadTemplatePage } from './pages/UploadTemplatePage';
import { TdyFormsPage, TdyView } from './pages/TdyFormsPage';
import {
  GLOBAL_SETTINGS_UPDATED_EVENT,
  MEMBERS_UPDATED_EVENT,
  authRegistry,
  subscribeCrossTabAuthSync,
} from './services/authRegistry';
import {
  AccessRequest,
  CloudRole,
  CloudStatus,
  approveAccessRequest,
  bdNoFromCloudEmail,
  changeCloudPin,
  checkApproval,
  cleanBdNo,
  deleteMemberProfile,
  ensureCloudAccount,
  ensureSilentCloudSession,
  fetchCloudMembers,
  getCurrentCloudUser,
  recordLoginLog,
  rejectAccessRequest,
  signOutCloud,
  subscribeCloudAuth,
  syncMemberProfile,
  verifyMasterLoginLocally,
  verifyUserLoginLocally,
} from './services/firebaseAuthService';
import { OfficeMateBackupPayload, storage } from './services/storage';
import {
  AppSettings,
  GeneratedDocument,
  LoggedInSession,
  NavRoute,
  Person,
  Signer,
  SignupRequest,
  Template,
} from './types/models';
import { AirmanUpsertPayload, findPersonByBdNo, normalizeBdNo } from './utils/airmenDatabase';
import { getEffectiveMasterUserId, hashCredentialSecret } from './utils/auth';
import { triggerFileDownload } from './utils/exporters';
import { SMOOTH_EASE, drawerVariants, pageVariants } from './utils/motionConfig';
import {
  loadWorkspaceResumeState,
  normalizeUserScopeKey,
  saveWorkspaceResumeState,
  setActiveUserScope,
} from './utils/userScopedStorage';
import {
  fetchCloudDoc,
  getCloudLastSync,
  pullCloud,
  syncIfChanged,
  syncOnLogin,
} from './services/cloudSync';

const ROUTE_TITLES: Record<NavRoute, string> = {
  generate: 'Generate Official Document',
  templates: 'Templates Library',
  builder: 'Template Builder',
  upload: 'Upload to Template',
  personnel: 'Personnel Registry',
  batch: 'Batch Document Generator',
  history: 'Document History',
  downloads: 'Downloads',
  settings: 'System Settings',
  'tdy-offr': 'Movement Form - Offr',
  'tdy-airmen': 'Movement Form - Airmen/MODC',
  'tdy-prottoyon': 'প্রত্যয়ন পত্র (TDY)',
};

const ROUTE_BREADCRUMBS: Record<NavRoute, string> = {
  generate: 'GENERATE',
  templates: 'TEMPLATES',
  builder: 'BUILDER',
  upload: 'SMART IMPORT',
  personnel: 'NOMINAL ROLL',
  batch: 'BATCH EXPORT',
  history: 'ARCHIVES',
  downloads: 'DOWNLOADS',
  settings: 'SETTINGS',
  'tdy-offr': 'GENERATE',
  'tdy-airmen': 'GENERATE',
  'tdy-prottoyon': 'GENERATE',
};

export default function App() {
  const [loading, setLoading] = useState(true);
  const [route, setRoute] = useState<NavRoute>('generate');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [systemIsDark, setSystemIsDark] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return true;
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  });

  // Shared Global Auth Registry (strictly for User ID & PIN login matching + Master Control Database)
  const [authMembers, setAuthMembers] = useState<Person[]>([]);
  const [signupRequests, setSignupRequests] = useState<SignupRequest[]>([]);
  const [globalSettings, setGlobalSettings] = useState<AppSettings>(DEFAULT_SETTINGS);

  // Isolated Per-User Workspace State
  const [templates, setTemplates] = useState<Template[]>([]);
  const [personnel, setPersonnel] = useState<Person[]>([]);
  const [signers, setSigners] = useState<Signer[]>([]);
  const [documents, setDocuments] = useState<GeneratedDocument[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);

  const [unlocked, setUnlocked] = useState(false);
  const [currentSession, setCurrentSession] = useState<LoggedInSession | null>(null);
  const [cloudStatus, setCloudStatus] = useState<CloudStatus>('none');
  const [cloudRole, setCloudRole] = useState<CloudRole | null>(null);
  // Portal PIN for this session only (memory, never persisted) so Sync
  // Now can retry the silent cloud session without any PIN screen.
  const sessionPinRef = useRef<string>('');
  // BD No of the signed-in approved cloud admin, if any (Master Control).
  const [cloudAdminBd, setCloudAdminBd] = useState<string | null>(null);
  const [memberDbSync, setMemberDbSync] = useState<{ at: string; cloudCount: number } | null>(null);
  const cloudSyncDoneRef = useRef<string | null>(null);
  const [masterAuthOpen, setMasterAuthOpen] = useState(false);
  const [masterControlOpen, setMasterControlOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  // Active workspace states
  const [editingTemplate, setEditingTemplate] = useState<Template | null>(null);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string | null>('tpl-jsi-8-80');
  const [resumeActiveSection, setResumeActiveSection] = useState<string | null>(null);
  const [reopenValues, setReopenValues] = useState<Record<string, string> | null>(null);
  const [reopenPersonId, setReopenPersonId] = useState<string | undefined>(undefined);

  // Header Export dropdown state for Generate page
  const exportTriggerRef = useRef<((kind: 'pdf' | 'docx') => void) | null>(null);
  const tdyExportTriggerRef = useRef<((kind: 'pdf' | 'docx' | 'print') => void) | null>(null);
  const exportMenuRef = useRef<HTMLDivElement | null>(null);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [exportingKind, setExportingKind] = useState<'pdf' | 'docx' | null>(null);

  useEffect(() => {
    if (!exportMenuOpen) return;
    const onMouseDown = (e: MouseEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setExportMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExportMenuOpen(false);
    };
    document.addEventListener('mousedown', onMouseDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [exportMenuOpen]);

  // Keyboard safety net for the whole app: whenever any field gains
  // focus, (1) flag the keyboard as open so modal cards dock to the top
  // of the screen and gain deep scroll padding (see index.css), and
  // (2) scroll the field's own scroll container so the field sits near
  // its top — clear of the keyboard. The WebView does not resize for
  // the keyboard, so plain scrollIntoView (which centres in the full
  // layout viewport) still leaves lower fields hidden behind it.
  useEffect(() => {
    let kbTimer: number | undefined;
    const scrollFieldIntoView = (t: HTMLElement) => {
      let el: HTMLElement | null = t.parentElement;
      let scroller: HTMLElement | null = null;
      while (el) {
        const cs = window.getComputedStyle(el);
        if (
          (cs.overflowY === 'auto' || cs.overflowY === 'scroll') &&
          el.scrollHeight > el.clientHeight
        ) {
          scroller = el;
          break;
        }
        el = el.parentElement;
      }
      if (scroller) {
        const fieldRect = t.getBoundingClientRect();
        const boxRect = scroller.getBoundingClientRect();
        const target =
          scroller.scrollTop +
          (fieldRect.top - boxRect.top) -
          scroller.clientHeight * 0.22;
        scroller.scrollTo({ top: Math.max(0, target), behavior: 'smooth' });
      } else {
        t.scrollIntoView({ block: 'center', behavior: 'smooth' });
      }
    };
    const onFocusIn = (e: FocusEvent) => {
      const t = e.target as HTMLElement | null;
      if (
        t &&
        (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA')
      ) {
        document.body.classList.add('om-kb-open');
        window.setTimeout(() => scrollFieldIntoView(t), 350);
        window.setTimeout(() => scrollFieldIntoView(t), 750);
      }
    };
    const onFocusOut = () => {
      window.clearTimeout(kbTimer);
      kbTimer = window.setTimeout(() => {
        const a = document.activeElement as HTMLElement | null;
        if (
          !a ||
          (a.tagName !== 'INPUT' && a.tagName !== 'SELECT' && a.tagName !== 'TEXTAREA')
        ) {
          document.body.classList.remove('om-kb-open');
        }
      }, 150);
    };
    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('focusout', onFocusOut);
    return () => {
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('focusout', onFocusOut);
    };
  }, []);

  // Confirm delete dialog
  const [confirmDelete, setConfirmDelete] = useState<{
    title: string;
    description: string;
    onConfirm: () => Promise<void>;
  } | null>(null);

  const notify = useCallback(
    (type: 'success' | 'error' | 'info', message: string) => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev, { id, type, message }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4200);
    },
    [],
  );

  const loadWorkspaceForScope = useCallback(
    async (
      rawScopeKey: string,
      seedMember: Person | null,
      inheritedGlobalSettings: AppSettings,
      options?: { resetToFirstSidebarOption?: boolean },
    ) => {
      const scopeKey = setActiveUserScope(rawScopeKey);
      await storage.setActiveUser(scopeKey, seedMember, inheritedGlobalSettings);
      const [tpls, ppl, sgn, docs, cfg] = await Promise.all([
        storage.getTemplates(),
        storage.getPeople(),
        storage.getSigners(),
        storage.getDocuments(),
        storage.getSettings(),
      ]);

      const resume = loadWorkspaceResumeState(scopeKey);
      setTemplates(tpls);
      setPersonnel(ppl);
      setSigners(sgn);
      setDocuments(docs);
      setSettings(cfg);
      setEditingTemplate(null);
      setReopenValues(null);
      setReopenPersonId(undefined);

      const firstSidebarTplId = tpls.some((t) => t.id === 'tpl-por-combined')
        ? 'tpl-por-combined'
        : (tpls[0]?.id ?? null);

      if (options?.resetToFirstSidebarOption) {
        setRoute('generate');
        setSelectedTemplateId(firstSidebarTplId);
        setResumeActiveSection(null);
      } else {
        const validRoute: NavRoute =
          resume?.route && resume.route in ROUTE_TITLES ? resume.route : 'generate';
        setRoute(validRoute);

        const resumedTpl =
          resume?.selectedTemplateId && tpls.some((t) => t.id === resume.selectedTemplateId)
            ? resume.selectedTemplateId
            : firstSidebarTplId;
        setSelectedTemplateId(resumedTpl);
        setResumeActiveSection(resume?.activeSection ?? null);
      }
      setUnlocked(!cfg.pinEnabled);
    },
    [],
  );

  const loadInitialAuth = useCallback(async () => {
    await authRegistry.seedIfNeeded();
    const [members, requests, gCfg] = await Promise.all([
      authRegistry.getMembers(),
      authRegistry.getSignupRequests(),
      authRegistry.getGlobalSettings(),
    ]);
    setAuthMembers(members);
    setSignupRequests(requests);
    setGlobalSettings(gCfg);

    if (!(gCfg.loginPortalEnabled ?? true)) {
      await loadWorkspaceForScope('default', null, gCfg, {
        resetToFirstSidebarOption: true,
      });
    }
    setLoading(false);
  }, [loadWorkspaceForScope]);

  useEffect(() => {
    void loadInitialAuth();
  }, [loadInitialAuth]);

  // Track the per-user cloud session. An approved admin session unlocks
  // Master Control approvals/user management and member-profile sync; a
  // member session matching the workspace updates its cloud status.
  useEffect(() => {
    return subscribeCloudAuth((user) => {
      if (!user) {
        setCloudAdminBd(null);
        return;
      }
      void checkApproval(user)
        .then((approvedUser) => {
          setCloudAdminBd(
            approvedUser?.role === 'admin' ? approvedUser.bdNo : null,
          );
          if (
            approvedUser &&
            currentSession &&
            currentSession.role !== 'master' &&
            cleanBdNo(currentSession.bd_no) === approvedUser.bdNo
          ) {
            setCloudStatus('approved');
            setCloudRole(approvedUser.role);
          }
        })
        .catch(() => {
          // Offline / rules not reachable yet — gate and panel re-check.
        });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentSession?.bd_no, currentSession?.role]);

  // Member Database cloud sync across Master devices: with an approved
  // admin session, pull cloud member profiles and merge into the local
  // Member DB (add missing, refresh profile fields, apply tombstones),
  // then push the merged union back. Local PIN/hash/disabled are never
  // overwritten and local-only members are never deleted. Single-flight.
  const memberSyncFlightRef = useRef<Promise<void> | null>(null);
  const memberSyncDoneForRef = useRef('');
  useEffect(() => {
    if (!cloudAdminBd) return;
    const runKey = `${cloudAdminBd}:${masterControlOpen ? 'panel' : 'session'}`;
    if (memberSyncDoneForRef.current === runKey || memberSyncFlightRef.current) return;
    memberSyncDoneForRef.current = runKey;
    const flight = (async () => {
      try {
        const cloud = await fetchCloudMembers();
        const local = await authRegistry.getMembers();
        const byBd = new Map(local.map((m) => [cleanBdNo(m.bd_no), m]));
        let changed = false;
        for (const c of cloud) {
          const existing = byBd.get(c.bdNo);
          if (c.deleted) {
            if (existing) {
              await authRegistry.deleteMember(existing.id);
              byBd.delete(c.bdNo);
              changed = true;
            }
            continue;
          }
          if (!c.name.trim()) continue;
          if (!existing) {
            const now = new Date().toISOString();
            const person: Person = {
              id: `person-${c.bdNo}`,
              bd_no: c.bdNo,
              rank: c.rank,
              name: c.name,
              name_bn: c.nameBn,
              unit: c.unit,
              trade: c.trade,
              phone: c.phone,
              living_status: c.livingStatus,
              permanent_district: c.permanentDistrict,
              permanent_district_bn: c.permanentDistrictBn,
              loginDisabled: c.disabled || undefined,
              createdAt: c.updatedAt || now,
              updatedAt: c.updatedAt || now,
            };
            await authRegistry.saveMember(person);
            byBd.set(c.bdNo, person);
            changed = true;
          } else if (!existing.updatedAt || c.updatedAt > existing.updatedAt) {
            const merged: Person = {
              ...existing,
              name: c.name || existing.name,
              rank: c.rank || existing.rank,
              trade: c.trade || existing.trade,
              unit: c.unit || existing.unit,
              name_bn: c.nameBn || existing.name_bn,
              phone: c.phone || existing.phone,
              living_status: c.livingStatus || existing.living_status,
              permanent_district: c.permanentDistrict || existing.permanent_district,
              permanent_district_bn: c.permanentDistrictBn || existing.permanent_district_bn,
            };
            await authRegistry.saveMember(merged);
            byBd.set(c.bdNo, merged);
            changed = true;
          }
        }
        const mergedLocal = await authRegistry.getMembers();
        if (changed) setAuthMembers(mergedLocal);
        for (const member of mergedLocal) {
          try {
            await syncMemberProfile(member);
          } catch {
            // Best-effort; next admin session retries.
          }
        }
        setMemberDbSync({
          at: new Date().toISOString(),
          cloudCount: cloud.filter((c) => !c.deleted).length,
        });
      } catch {
        memberSyncDoneForRef.current = '';
      }
    })();
    memberSyncFlightRef.current = flight;
    void flight.finally(() => {
      if (memberSyncFlightRef.current === flight) memberSyncFlightRef.current = null;
    });
  }, [cloudAdminBd, masterControlOpen]);

  // Keep authMembers & globalSettings synchronized in real time across components & browser tabs
  useEffect(() => {
    const refreshMembers = () => {
      void authRegistry.getMembers().then(setAuthMembers).catch(() => {});
    };
    const refreshSettings = () => {
      void authRegistry.getGlobalSettings().then(setGlobalSettings).catch(() => {});
    };
    window.addEventListener(MEMBERS_UPDATED_EVENT, refreshMembers);
    window.addEventListener(GLOBAL_SETTINGS_UPDATED_EVENT, refreshSettings);
    const unsubBroadcast = subscribeCrossTabAuthSync(refreshMembers, refreshSettings);
    return () => {
      window.removeEventListener(MEMBERS_UPDATED_EVENT, refreshMembers);
      window.removeEventListener(GLOBAL_SETTINGS_UPDATED_EVENT, refreshSettings);
      unsubBroadcast();
    };
  }, []);

  // Unified Active Database: Master Control Panel Member Database + any workspace personnel records
  const activeDatabasePersonnel = useMemo(() => {
    const byBd = new Map<string, Person>();
    for (const p of personnel) {
      const k = normalizeBdNo(p.bd_no) || p.id;
      byBd.set(k, p);
    }
    for (const m of authMembers) {
      const k = normalizeBdNo(m.bd_no) || m.id;
      byBd.set(k, m);
    }
    return Array.from(byBd.values());
  }, [authMembers, personnel]);

  const activeSessionScope = currentSession
    ? currentSession.role === 'master'
      ? 'master'
      : currentSession.bd_no
    : !(globalSettings.loginPortalEnabled ?? true)
      ? 'default'
      : null;

  useEffect(() => {
    if (!activeSessionScope) return;
    saveWorkspaceResumeState(activeSessionScope, {
      route,
      selectedTemplateId,
      activeSection: resumeActiveSection ?? undefined,
    });
  }, [activeSessionScope, route, selectedTemplateId, resumeActiveSection]);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    setSystemIsDark(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setSystemIsDark(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const activeVisualSettings = currentSession ? settings : globalSettings;
  const themeMode = activeVisualSettings.themeMode ?? 'system';
  const resolvedTheme: 'light' | 'dark' =
    themeMode === 'system' ? (systemIsDark ? 'dark' : 'light') : themeMode;

  useEffect(() => {
    document.documentElement.dataset.theme = resolvedTheme;
    const metaThemeColor = document.querySelector('meta[name="theme-color"]');
    if (metaThemeColor) {
      metaThemeColor.setAttribute(
        'content',
        resolvedTheme === 'light' ? '#f1f5f9' : '#060B16',
      );
    }
  }, [resolvedTheme]);

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
  }, [route, selectedTemplateId]);

  const handleUseTemplate = (templateId: string) => {
    setSelectedTemplateId(templateId);
    setResumeActiveSection(null);
    setReopenValues(null);
    setReopenPersonId(undefined);
    setRoute('generate');
  };

  const handleEditTemplate = (templateId: string) => {
    const found = templates.find((t) => t.id === templateId) ?? null;
    setEditingTemplate(found);
    setRoute('builder');
  };

  const handleCreateNewTemplate = () => {
    setEditingTemplate(null);
    setRoute('builder');
  };

  const handleSaveTemplate = async (tpl: Template, nextRoute: NavRoute = 'templates') => {
    await storage.saveTemplate(tpl);
    const updated = await storage.getTemplates();
    setTemplates(updated);
    setSelectedTemplateId(tpl.id);
    setRoute(nextRoute);
    notify('success', `Saved template "${tpl.name}".`);
  };

  const handleDuplicateTemplate = async (tpl: Template) => {
    const now = new Date().toISOString();
    const copy: Template = {
      ...structuredClone(tpl),
      id: `tpl-${Date.now()}`,
      name: `${tpl.name} (Copy)`,
      isBuiltIn: false,
      createdAt: now,
      updatedAt: now,
    };
    await storage.saveTemplate(copy);
    setTemplates(await storage.getTemplates());
    notify('success', `Duplicated "${tpl.name}".`);
  };

  const handleDeleteTemplate = (tpl: Template) => {
    setConfirmDelete({
      title: 'Delete Template?',
      description: `Are you sure you want to remove "${tpl.name}"? Existing documents in History will remain intact.`,
      onConfirm: async () => {
        await storage.deleteTemplate(tpl.id);
        setTemplates(await storage.getTemplates());
        setConfirmDelete(null);
        notify('success', `Deleted template "${tpl.name}".`);
      },
    });
  };

  const handleSavePerson = async (person: Person) => {
    await Promise.all([
      storage.savePerson(person),
      authRegistry.saveMember(person),
    ]);
    const [ppl, members] = await Promise.all([
      storage.getPeople(),
      authRegistry.getMembers(),
    ]);
    setPersonnel(ppl);
    setAuthMembers(members);
    if (cloudAdminBd) {
      try {
        await syncMemberProfile(person);
      } catch {
        // Profile sync is admin-only and best-effort from the workspace.
      }
    }
  };

  const handleUpsertAirman = useCallback(
    async (entry: AirmanUpsertPayload) => {
      const [saved, masterSaved] = await Promise.all([
        storage.upsertPersonByBdNo(entry, settings),
        authRegistry.upsertMemberFromAppEntry(entry, settings),
      ]);
      if (saved) {
        setPersonnel((prev) => {
          const idx = prev.findIndex((p) => p.id === saved.id);
          if (idx === -1) return [...prev, saved];
          if (prev[idx].updatedAt === saved.updatedAt) return prev;
          const copy = [...prev];
          copy[idx] = saved;
          return copy;
        });
      }
      if (masterSaved) {
        setAuthMembers((prev) => {
          const idx = prev.findIndex((p) => p.id === masterSaved.id);
          if (idx === -1) return [...prev, masterSaved];
          if (prev[idx].updatedAt === masterSaved.updatedAt) return prev;
          const copy = [...prev];
          copy[idx] = masterSaved;
          return copy;
        });
      }
    },
    [settings],
  );

  const handleBulkImportPeople = async (people: Person[]) => {
    await Promise.all([
      storage.bulkSavePeople(people),
      authRegistry.bulkSaveMembers(people),
    ]);
    const [ppl, members] = await Promise.all([
      storage.getPeople(),
      authRegistry.getMembers(),
    ]);
    setPersonnel(ppl);
    setAuthMembers(members);
  };

  const handleDeletePerson = (person: Person) => {
    setConfirmDelete({
      title: 'Remove Personnel Record?',
      description: `Delete ${person.rank} ${person.name} (${person.bd_no}) from the Personnel Registry?`,
      onConfirm: async () => {
        const cleanBd = normalizeBdNo(person.bd_no);
        const masterMatch = cleanBd ? findPersonByBdNo(authMembers, cleanBd) : undefined;
        await Promise.all([
          storage.deletePerson(person.id),
          authRegistry.deleteMember(person.id),
          masterMatch && masterMatch.id !== person.id
            ? authRegistry.deleteMember(masterMatch.id)
            : Promise.resolve(),
        ]);
        const [ppl, members] = await Promise.all([
          storage.getPeople(),
          authRegistry.getMembers(),
        ]);
        setPersonnel(ppl);
        setAuthMembers(members);
        setConfirmDelete(null);
        notify('success', `Removed ${person.rank} ${person.name}.`);
      },
    });
  };

  const handleSaveDocumentToHistory = async (doc: GeneratedDocument) => {
    await storage.saveDocument(doc);
    setDocuments(await storage.getDocuments());
  };

  const handleSaveBatchToHistory = async (docs: GeneratedDocument[]) => {
    for (const doc of docs) {
      await storage.saveDocument(doc);
    }
    setDocuments(await storage.getDocuments());
  };

  const handleReopenDocument = (doc: GeneratedDocument, duplicate = false) => {
    setSelectedTemplateId(doc.templateId);
    setResumeActiveSection(null);
    if (duplicate) {
      const cloned = { ...doc.values };
      delete cloned.bd_no;
      delete cloned.rank;
      delete cloned.name;
      delete cloned.trade;
      setReopenValues(cloned);
      setReopenPersonId(undefined);
      notify('info', 'Duplicated document values. Pick a new person to autofill.');
    } else {
      setReopenValues({ ...doc.values });
      setReopenPersonId(doc.personId);
    }
    setRoute('generate');
  };

  const handleDeleteDocument = (doc: GeneratedDocument) => {
    setConfirmDelete({
      title: 'Delete History Record?',
      description: `Remove generated document for ${doc.personSummary.rank} ${doc.personSummary.name || 'Unnamed'} from History?`,
      onConfirm: async () => {
        await storage.deleteDocument(doc.id);
        setDocuments(await storage.getDocuments());
        setConfirmDelete(null);
        notify('success', 'Document removed from history.');
      },
    });
  };

  const handleSaveSettings = async (next: AppSettings) => {
    await storage.saveSettings(next);
    setSettings(next);
  };

  const handleBackupDownload = async () => {
    const payload = await storage.exportBackup();
    setSettings(payload.settings);
    const stamp = new Date().toISOString().slice(0, 10);
    triggerFileDownload(
      new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }),
      `officemate_backup_${stamp}.json`,
    );
    notify('success', 'Backup JSON downloaded.');
  };

  const handleRestoreBackup = async (payload: OfficeMateBackupPayload) => {
    await storage.importBackup(payload);
    const scopeKey = activeSessionScope ?? 'default';
    await loadWorkspaceForScope(scopeKey, null, globalSettings);
  };

  // Master Control Member Database + Firebase Auth Sync Handlers
  const handleMasterSaveMember = async (person: Person) => {
    await authRegistry.saveMember(person);
    const updatedMembers = await authRegistry.getMembers();
    setAuthMembers(updatedMembers);

    if (cloudAdminBd) {
      try {
        await syncMemberProfile(person);
      } catch (err) {
        notify(
          'error',
          err instanceof Error
            ? `Saved locally, but cloud profile sync failed: ${err.message}`
            : 'Saved locally, but cloud profile sync failed.',
        );
      }
    }
  };

  const handleMasterBulkImport = async (people: Person[]) => {
    await authRegistry.bulkSaveMembers(people);
    const updatedMembers = await authRegistry.getMembers();
    setAuthMembers(updatedMembers);

    if (cloudAdminBd) {
      try {
        for (const member of updatedMembers) {
          await syncMemberProfile(member);
        }
      } catch (err) {
        notify(
          'error',
          err instanceof Error
            ? `Imported locally, but cloud profile sync failed: ${err.message}`
            : 'Imported locally, but cloud profile sync failed.',
        );
      }
    }
  };

  const handleMasterDeleteMember = (person: Person) => {
    setConfirmDelete({
      title: 'Remove Member Login ID?',
      description: `Delete ${person.rank} ${person.name} (BD/${person.bd_no}) from the Member Database?`,
      onConfirm: async () => {
        await authRegistry.deleteMember(person.id);
        setAuthMembers(await authRegistry.getMembers());
        if (cloudAdminBd) {
          try {
            await deleteMemberProfile(person.bd_no);
          } catch (err) {
            notify(
              'error',
              err instanceof Error
                ? `Removed locally, but cloud profile delete failed: ${err.message}`
                : 'Removed locally, but cloud profile delete failed.',
            );
          }
        }
        setConfirmDelete(null);
        notify('success', `Removed ${person.rank} ${person.name}.`);
      },
    });
  };

  const handleMasterSaveSettings = async (next: AppSettings) => {
    // Master credentials/settings are local-only; nothing secret is synced.
    await authRegistry.saveGlobalSettings(next);
    setGlobalSettings(next);
  };

  const handleSubmitSignupRequest = async (
    req: SignupRequest,
    pin: string,
  ): Promise<{ ok: boolean; error?: string; warning?: string }> => {
    const cleanBd = normalizeBdNo(req.bdNo) || req.bdNo.trim();
    if (findPersonByBdNo(authMembers, cleanBd)) {
      return {
        ok: false,
        error: `BD/${cleanBd} is already registered in the Member Database. Please log in instead.`,
      };
    }

    // Local request first — it survives even if the cloud step fails.
    await authRegistry.saveSignupRequest(req);
    setSignupRequests(await authRegistry.getSignupRequests());

    try {
      const approval = await ensureCloudAccount(
        {
          bdNo: cleanBd,
          name: req.name,
          rank: req.rank,
          trade: req.trade,
          unit: req.unit,
        },
        pin,
      );
      if (approval.status === 'approved') {
        // Cloud account was already approved (e.g. re-registering on a new
        // device): complete the local side so portal login works at once.
        const now = new Date().toISOString();
        await authRegistry.saveMember({
          id: `person-${cleanBd}`,
          bd_no: cleanBd,
          rank: req.rank,
          name: req.name,
          name_bn: req.nameBn,
          trade: req.trade,
          unit: req.unit,
          phone: '',
          notes: 'Approved via cloud account',
          loginPinHash: req.pinHash,
          loginDisabled: false,
          createdAt: req.createdAt || now,
          updatedAt: now,
        });
        await authRegistry.saveSignupRequest({ ...req, status: 'approved', updatedAt: now });
        const [members, requests] = await Promise.all([
          authRegistry.getMembers(),
          authRegistry.getSignupRequests(),
        ]);
        setAuthMembers(members);
        setSignupRequests(requests);
        return {
          ok: true,
          warning:
            'Your cloud account is already approved. Go back to the login page and sign in with your BD No and PIN.',
        };
      }
      return { ok: true };
    } catch {
      return {
        ok: true,
        warning:
          'Your request is saved on this device, but the cloud account could not be created (network problem or this BD No already has a cloud account with a different PIN). The Master Admin cannot see it yet — check your internet and register again, or contact Master Control.',
      };
    }
  };

  const handleApproveAccessRequest = async (request: AccessRequest, role: CloudRole) => {
    const now = new Date().toISOString();
    const cleanBd = normalizeBdNo(request.bdNo) || request.bdNo.trim();
    const existingMember = findPersonByBdNo(authMembers, cleanBd);
    const localReq = signupRequests.find(
      (r) => (normalizeBdNo(r.bdNo) || r.bdNo.trim()) === cleanBd,
    );
    const memberRecord: Person = existingMember
      ? {
          ...existingMember,
          bd_no: cleanBd,
          rank: request.rank || existingMember.rank,
          name: request.name || existingMember.name,
          name_bn: localReq?.nameBn || existingMember.name_bn,
          trade: request.trade || existingMember.trade,
          unit: localReq?.unit || existingMember.unit,
          loginPinHash: localReq?.pinHash || existingMember.loginPinHash || 'cloud-only',
          loginDisabled: false,
          updatedAt: now,
        }
      : {
          id: `person-${cleanBd}`,
          bd_no: cleanBd,
          rank: request.rank,
          name: request.name,
          name_bn: localReq?.nameBn,
          trade: request.trade,
          unit: localReq?.unit || globalSettings.defaultUnit,
          phone: '',
          notes: 'Approved via cloud account',
          loginPinHash: localReq?.pinHash || 'cloud-only',
          loginDisabled: false,
          createdAt: localReq?.createdAt || now,
          updatedAt: now,
        };

    // Cloud approval first (approved_users + member profile, request
    // deleted); only then mirror it into the local registry.
    const approvedBy =
      cloudAdminBd || bdNoFromCloudEmail(getCurrentCloudUser()?.email) || '474455';
    await approveAccessRequest(request, role, approvedBy, memberRecord);

    await authRegistry.saveMember(memberRecord);
    await authRegistry.saveSignupRequest({
      id: localReq?.id || `signup-${cleanBd}`,
      bdNo: cleanBd,
      pinHash: localReq?.pinHash || 'cloud-only',
      rank: memberRecord.rank,
      name: memberRecord.name,
      nameBn: memberRecord.name_bn,
      trade: memberRecord.trade,
      unit: memberRecord.unit,
      status: 'approved',
      createdAt: localReq?.createdAt || now,
      updatedAt: now,
    });
    const [updatedMembers, updatedRequests] = await Promise.all([
      authRegistry.getMembers(),
      authRegistry.getSignupRequests(),
    ]);
    setAuthMembers(updatedMembers);
    setSignupRequests(updatedRequests);
    notify(
      'success',
      `Approved BD/${cleanBd} (${memberRecord.rank} ${memberRecord.name})${role === 'admin' ? ' as Admin' : ''}. Cloud sync is now open for them.`,
    );
  };

  const handleRejectAccessRequest = async (request: AccessRequest) => {
    await rejectAccessRequest(request);
    const cleanBd = normalizeBdNo(request.bdNo) || request.bdNo.trim();
    const localReq = signupRequests.find(
      (r) => (normalizeBdNo(r.bdNo) || r.bdNo.trim()) === cleanBd,
    );
    if (localReq && localReq.status === 'pending') {
      await authRegistry.saveSignupRequest({
        ...localReq,
        status: 'rejected',
        updatedAt: new Date().toISOString(),
      });
      setSignupRequests(await authRegistry.getSignupRequests());
    }
    notify('info', `Declined cloud access request for BD/${cleanBd}.`);
  };

  const handleChangeLoginPin = async (input: {
    currentPin: string;
    newPin: string;
  }): Promise<{ ok: boolean; error?: string }> => {
    if (!currentSession) {
      return { ok: false, error: 'Please sign in first to change your Login PIN.' };
    }
    const cleanCurrent = input.currentPin.trim();
    const cleanNew = input.newPin.trim();
    if (!cleanCurrent) {
      return { ok: false, error: 'Please enter your current Login PIN.' };
    }
    const minLength = currentSession.role === 'master' ? 4 : 6;
    if (cleanNew.length < minLength || cleanNew.length > 32) {
      return {
        ok: false,
        error: `New Login PIN must be between ${minLength} and 32 characters.`,
      };
    }

    const now = new Date().toISOString();

    if (currentSession.role === 'master') {
      const valid = await verifyMasterLoginLocally(
        currentSession.bd_no,
        cleanCurrent,
        globalSettings,
      );
      if (!valid) {
        return { ok: false, error: 'Current Master Login PIN is incorrect.' };
      }
      const nextGlobal: AppSettings = {
        ...globalSettings,
        masterPasswordHash: await hashCredentialSecret(cleanNew),
        masterPinUpdatedAt: now,
      };
      await authRegistry.saveGlobalSettings(nextGlobal);
      setGlobalSettings(nextGlobal);
      void recordLoginLog({
        bdNo: currentSession.bd_no,
        rank: 'Admin',
        name: 'Master Control',
        unit: settings.defaultUnit,
        role: 'master',
        status: 'success',
        reason: 'Master Login PIN changed via Settings',
      });
      return { ok: true };
    }

    const verifyRes = await verifyUserLoginLocally(
      currentSession.bd_no,
      cleanCurrent,
      authMembers,
      globalSettings,
      { signupRequests },
    );
    if (!verifyRes.ok) {
      return { ok: false, error: 'Current Login PIN is incorrect.' };
    }

    // Keep the cloud account password in step when this device holds an
    // approved cloud session for the same BD No, so silent cloud login
    // keeps matching the new PIN. Stop before changing anything locally
    // if the cloud update fails.
    const cloudUser = getCurrentCloudUser();
    if (
      cloudStatus === 'approved' &&
      cloudUser &&
      bdNoFromCloudEmail(cloudUser.email) === cleanBdNo(currentSession.bd_no)
    ) {
      try {
        await changeCloudPin(cleanCurrent, cleanNew);
      } catch {
        return {
          ok: false,
          error:
            'Cloud account could not be updated (you may be offline). PIN was not changed.',
        };
      }
    }

    const cleanBd = normalizeBdNo(currentSession.bd_no) || currentSession.bd_no.trim();
    const existingMember = findPersonByBdNo(authMembers, cleanBd) ?? verifyRes.person;
    const nextPinHash = await hashCredentialSecret(cleanNew);
    const updatedMember: Person = {
      ...existingMember,
      bd_no: cleanBd,
      loginPin: cleanNew,
      loginPinHash: nextPinHash,
      pinUpdatedAt: now,
      updatedAt: now,
    };
    await authRegistry.saveMember(updatedMember);
    setAuthMembers(await authRegistry.getMembers());

    const wsMatch = findPersonByBdNo(personnel, cleanBd);
    if (wsMatch) {
      await storage.savePerson({
        ...wsMatch,
        loginPin: cleanNew,
        loginPinHash: nextPinHash,
        pinUpdatedAt: now,
        updatedAt: now,
      });
      setPersonnel(await storage.getPeople());
    }

    void recordLoginLog({
      bdNo: updatedMember.bd_no,
      rank: updatedMember.rank,
      name: updatedMember.name,
      unit: updatedMember.unit,
      role: 'member',
      status: 'success',
      reason: 'Login PIN updated via Settings',
    });
    return { ok: true };
  };

  const cloudScopeForSession = (): string | null =>
    currentSession && currentSession.role !== 'master'
      ? normalizeUserScopeKey(currentSession.bd_no)
      : null;

  const cloudAuthMatchesScope = (scope: string): boolean =>
    bdNoFromCloudEmail(getCurrentCloudUser()?.email) === cleanBdNo(scope);

  /** First approved sync of a session: pull newer cloud work or push local. */
  const runApprovedLoginSync = async (scope: string) => {
    if (cloudSyncDoneRef.current === scope) return;
    cloudSyncDoneRef.current = scope;
    try {
      const result = await syncOnLogin(scope);
      if (result === 'pulled') {
        await loadWorkspaceForScope(scope, null, globalSettings);
        notify('info', 'Your latest cloud work was loaded.');
      }
    } catch {
      // Offline or cloud unreachable — the local workspace continues and
      // the periodic sync retries while approved.
      cloudSyncDoneRef.current = null;
    }
  };

  /**
   * Silent cloud session after portal login: User ID + PIN matched an
   * Active User, so cloud login + sync happen automatically — no cloud
   * PIN screen ever. Pending/local outcomes only toast; the workspace
   * is already open and fully usable local-only.
   */
  const startSilentCloudSession = (
    session: LoggedInSession,
    pin: string,
  ) => {
    const profile = {
      bdNo: session.bd_no,
      name: session.name,
      rank: session.rank,
      trade: session.trade,
      unit: session.unit,
    };
    setCloudStatus('checking');
    void ensureSilentCloudSession(profile, pin).then((result) => {
      if (result.status === 'approved' && result.approvedUser) {
        setCloudStatus('approved');
        setCloudRole(result.approvedUser.role);
        if (session.role !== 'master') {
          void runApprovedLoginSync(normalizeUserScopeKey(session.bd_no));
        }
      } else if (result.status === 'pending') {
        setCloudStatus('pending');
        setCloudRole(null);
        notify(
          'info',
          'Cloud approval pending — working local-only until admin approves.',
        );
      } else {
        setCloudStatus('local');
        setCloudRole(null);
        notify(
          'info',
          session.role === 'master'
            ? 'Cloud Admin not connected — approvals need the approved admin session. Working local-only.'
            : 'Cloud sync unavailable right now — working local-only. It retries on next login.',
        );
      }
    });
  };

  const handleUserLoginSuccess = async (
    session: LoggedInSession,
    loggedInPerson: Person,
    pin?: string,
  ) => {
    const scopeKey = session.role === 'master' ? 'master' : session.bd_no;
    // Cloud-approved member on a device with no local record yet: keep the
    // local registry consistent so later logins work locally too.
    if (
      session.role !== 'master' &&
      !findPersonByBdNo(authMembers, session.bd_no)
    ) {
      await authRegistry.saveMember(loggedInPerson);
      setAuthMembers(await authRegistry.getMembers());
    }
    await loadWorkspaceForScope(
      scopeKey,
      session.role === 'master' ? null : loggedInPerson,
      globalSettings,
      { resetToFirstSidebarOption: true },
    );
    setCurrentSession(session);
    cloudSyncDoneRef.current = null;
    sessionPinRef.current = pin?.trim() || '';
    notify(
      'success',
      session.role === 'master'
        ? `Signed in as Master Control (${session.bd_no}).`
        : `Signed in as ${session.rank} ${session.name} (BD/${session.bd_no}).`,
    );
    setCloudRole(null);
    if (sessionPinRef.current) {
      startSilentCloudSession(session, sessionPinRef.current);
    } else {
      setCloudStatus('local');
    }
  };

  const handleCloudSyncNow = async () => {
    const scope = cloudScopeForSession();
    if (!scope || !currentSession) return;
    if (cloudStatus !== 'approved' || !cloudAuthMatchesScope(scope)) {
      // No PIN screen: retry the silent session with this session's PIN.
      if (sessionPinRef.current) {
        startSilentCloudSession(currentSession, sessionPinRef.current);
        notify('info', 'Cloud connection retry হচ্ছে…');
      } else {
        notify('info', 'Cloud sync is not connected. Log in again to reconnect automatically.');
      }
      return;
    }
    try {
      const cloud = await fetchCloudDoc(scope);
      const lastSync = getCloudLastSync(scope);
      if (cloud && (!lastSync || cloud.updatedAt > lastSync)) {
        await pullCloud(scope);
        await loadWorkspaceForScope(scope, null, globalSettings);
        notify('success', 'Latest cloud copy loaded into your workspace.');
      } else {
        const pushed = await syncIfChanged(scope, true);
        notify(
          pushed ? 'success' : 'info',
          pushed ? 'Your work is synced to the cloud.' : 'Already up to date.',
        );
      }
    } catch {
      notify('error', 'Sync failed — check your internet connection.');
    }
  };

  // While cloud-approved, quietly push workspace changes to the user's
  // private cloud copy every couple of minutes.
  useEffect(() => {
    if (!currentSession || currentSession.role === 'master') return;
    if (cloudStatus !== 'approved') return;
    const scope = normalizeUserScopeKey(currentSession.bd_no);
    const timer = window.setInterval(() => {
      if (cloudAuthMatchesScope(scope)) {
        void syncIfChanged(scope).catch(() => {});
      }
    }, 120000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentSession, cloudStatus]);

  const handleLogoutToPortal = async () => {
    // Final cloud push so the next device picks up the latest work.
    if (
      currentSession &&
      currentSession.role !== 'master' &&
      cloudStatus === 'approved' &&
      cloudAuthMatchesScope(normalizeUserScopeKey(currentSession.bd_no))
    ) {
      try {
        await syncIfChanged(normalizeUserScopeKey(currentSession.bd_no));
      } catch {
        // Logout must never be blocked by a failed sync.
      }
    }
    await signOutCloud();
    setCloudStatus('none');
    setCloudRole(null);
    sessionPinRef.current = '';
    setCloudAdminBd(null);
    cloudSyncDoneRef.current = null;
    setMasterControlOpen(false);
    setCurrentSession(null);
    setActiveUserScope('default');
    setReopenValues(null);
    setReopenPersonId(undefined);
    setEditingTemplate(null);
    setUnlocked(!(settings.pinEnabled ?? false));
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[var(--om-bg)] flex items-center justify-center">
        <div className="text-sm text-emerald-300">Loading OfficeMate workspace...</div>
      </div>
    );
  }

  const loginPortalRequired = globalSettings.loginPortalEnabled ?? true;

  const sharedOverlays = (
    <>
      <MasterControlAuthModal
        open={masterAuthOpen}
        settings={globalSettings}
        onSuccess={(pin) => {
          setMasterAuthOpen(false);
          setMasterControlOpen(true);
          // Silent Cloud Admin session from the Master ID + PIN just
          // entered — no separate cloud PIN form in the panel.
          if (pin) {
            sessionPinRef.current = pin;
            startSilentCloudSession(
              {
                bd_no: getEffectiveMasterUserId(globalSettings),
                rank: 'Admin',
                name: 'Master Control',
                trade: 'Master',
                unit: globalSettings.defaultUnit,
                role: 'master',
              },
              pin,
            );
          }
          notify('success', 'Master Control Panel unlocked.');
        }}
        onClose={() => setMasterAuthOpen(false)}
      />

      <ConfirmModal
        open={confirmDelete !== null}
        title={confirmDelete?.title ?? ''}
        description={confirmDelete?.description ?? ''}
        confirmLabel="Delete"
        danger
        onCancel={() => setConfirmDelete(null)}
        onConfirm={() => {
          if (confirmDelete) void confirmDelete.onConfirm();
        }}
      />

      <ToastContainer
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
    </>
  );

  if (masterControlOpen) {
    return (
      <MotionConfig reducedMotion={globalSettings.animationPace === 'minimal' ? 'always' : 'user'}>
        <MasterControlPanel
          personnel={authMembers}
          memberDbSync={memberDbSync}
          signupRequests={signupRequests}
          templates={templates}
          signers={signers}
          documents={documents}
          settings={globalSettings}
          onSavePerson={handleMasterSaveMember}
          onBulkImport={handleMasterBulkImport}
          onDeletePerson={handleMasterDeleteMember}
          onApproveAccessRequest={handleApproveAccessRequest}
          onRejectAccessRequest={handleRejectAccessRequest}
          onSaveSettings={handleMasterSaveSettings}
          onBackupDownload={handleBackupDownload}
          onRestoreBackup={handleRestoreBackup}
          onEnterWorkspace={() => {
            void (async () => {
              await loadWorkspaceForScope('master', null, globalSettings, {
                resetToFirstSidebarOption: true,
              });
              setMasterControlOpen(false);
              setUnlocked(true);
              setCurrentSession({
                bd_no: getEffectiveMasterUserId(globalSettings),
                rank: 'Admin',
                name: 'Master Control',
                trade: 'Master',
                unit: globalSettings.defaultUnit,
                role: 'master',
              });
            })();
          }}
          onExitToLogin={handleLogoutToPortal}
          onNotify={notify}
        />
        {sharedOverlays}
      </MotionConfig>
    );
  }

  if (loginPortalRequired && !currentSession) {
    return (
      <MotionConfig reducedMotion={globalSettings.animationPace === 'minimal' ? 'always' : 'user'}>
        <UserLoginPortal
          personnel={authMembers}
          signupRequests={signupRequests}
          settings={globalSettings}
          onLoginSuccess={handleUserLoginSuccess}
          onSubmitSignupRequest={handleSubmitSignupRequest}
          onRequestMasterControl={() => setMasterAuthOpen(true)}
        />
        {sharedOverlays}
      </MotionConfig>
    );
  }

  if (settings.pinEnabled && !unlocked && settings.pinCode) {
    return (
      <MotionConfig reducedMotion={settings.animationPace === 'minimal' ? 'always' : 'user'}>
        <PinLockScreen
          expectedPin={settings.pinCode}
          unitName={settings.defaultUnit}
          onUnlock={() => setUnlocked(true)}
        />
        {sharedOverlays}
      </MotionConfig>
    );
  }

  const workspaceUserKey = currentSession
    ? `${currentSession.role}-${currentSession.bd_no}`
    : 'default';
  const activeViewKey =
    route === 'generate'
      ? `${workspaceUserKey}-generate-${selectedTemplateId ?? 'default'}`
      : `${workspaceUserKey}-${route}`;

  return (
    <MotionConfig
      reducedMotion={settings.animationPace === 'minimal' ? 'always' : 'user'}
    >
    <div className="min-h-screen flex bg-[var(--om-bg)] text-slate-100 transition-colors duration-300 overflow-x-clip">
      <Sidebar
        activeRoute={route}
        activeTemplateId={selectedTemplateId}
        resolvedTheme={resolvedTheme}
        onSelectDocument={(templateId) => {
          setSelectedTemplateId(templateId);
          setResumeActiveSection(null);
          setReopenValues(null);
          setReopenPersonId(undefined);
          setRoute('generate');
        }}
        onSelectPorView={() => {
          setSelectedTemplateId('tpl-por-combined');
          setResumeActiveSection(null);
          setReopenValues(null);
          setReopenPersonId(undefined);
          setRoute('generate');
        }}
        onNavigate={(r) => {
          setRoute(r);
        }}
        unitName={settings.defaultUnit}
        pinEnabled={settings.pinEnabled}
        onLock={() => setUnlocked(false)}
        currentSession={currentSession}
        onLogout={loginPortalRequired ? handleLogoutToPortal : undefined}
        onRequestMasterControl={() => setMasterAuthOpen(true)}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Context Header */}
        <header className="no-print sticky top-0 z-20 bg-[#08101E]/95 backdrop-blur border-b border-slate-800/80 px-3 sm:px-5 py-1.5 sm:py-2 flex items-center justify-between gap-3">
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
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={activeViewKey}
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.28, ease: SMOOTH_EASE }}
                  className="min-w-0"
                >
                  <div className="text-[10px] font-semibold tracking-wider text-emerald-400 uppercase truncate">
                    {ROUTE_BREADCRUMBS[route]} · {settings.defaultUnit}
                  </div>
                  <div className="text-sm sm:text-base font-bold text-white truncate">
                    {route === 'generate'
                      ? (templates.find((t) => t.id === selectedTemplateId) ?? templates[0])?.name ??
                        ROUTE_TITLES[route]
                      : ROUTE_TITLES[route]}
                  </div>
                </motion.div>
              </AnimatePresence>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <PWAInstallButton />

            {currentSession && loginPortalRequired ? (
              <button
                type="button"
                onClick={handleLogoutToPortal}
                title="Logout to User Login Portal"
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 rounded-lg hover:bg-emerald-500/20 transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Logout ({currentSession.bd_no})</span>
              </button>
            ) : settings.pinEnabled ? (
              <button
                type="button"
                onClick={() => setUnlocked(false)}
                title="Lock Workspace"
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 rounded-lg hover:bg-emerald-500/20 transition-colors"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Lock</span>
              </button>
            ) : null}

            {route === 'generate' || route.startsWith('tdy-') ? (
              <div className="relative" ref={exportMenuRef}>
                <button
                  type="button"
                  disabled={exportingKind !== null}
                  onClick={() => setExportMenuOpen((prev) => !prev)}
                  aria-expanded={exportMenuOpen}
                  aria-haspopup="menu"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-950 bg-emerald-500 rounded-lg hover:bg-emerald-400 disabled:opacity-60 transition-colors whitespace-nowrap"
                >
                  <Download className="w-4 h-4" />
                  <span>
                    {exportingKind === 'pdf'
                      ? 'Exporting PDF...'
                      : exportingKind === 'docx'
                        ? 'Exporting DOCX...'
                        : 'Export'}
                  </span>
                  <ChevronDown className="w-3.5 h-3.5" />
                </button>

                <AnimatePresence>
                  {exportMenuOpen ? (
                    <motion.div
                      role="menu"
                      variants={drawerVariants}
                      initial="initial"
                      animate="animate"
                      exit="exit"
                      className="absolute right-0 mt-2 w-48 rounded-xl bg-[#0C1526] border border-slate-700 shadow-2xl py-1.5 z-50 origin-top-right"
                    >
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setExportMenuOpen(false);
                          if (route.startsWith('tdy-')) tdyExportTriggerRef.current?.('pdf');
                          else exportTriggerRef.current?.('pdf');
                        }}
                        className="w-full px-3.5 py-2.5 text-left flex items-center gap-2.5 text-xs font-medium text-slate-100 hover:bg-emerald-500/15 hover:text-emerald-300 transition-colors"
                      >
                        <FileText className="w-4 h-4 text-rose-400 shrink-0" />
                        <div>
                          <div className="font-semibold">PDF</div>
                          <div className="text-[10px] text-slate-400">Export A4 PDF document</div>
                        </div>
                      </button>

                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setExportMenuOpen(false);
                          if (route.startsWith('tdy-')) tdyExportTriggerRef.current?.('docx');
                          else exportTriggerRef.current?.('docx');
                        }}
                        className="w-full px-3.5 py-2.5 text-left flex items-center gap-2.5 text-xs font-medium text-slate-100 hover:bg-emerald-500/15 hover:text-emerald-300 transition-colors"
                      >
                        <FileSpreadsheet className="w-4 h-4 text-sky-400 shrink-0" />
                        <div>
                          <div className="font-semibold">{route.startsWith('tdy-') ? 'Word' : 'DOCX'}</div>
                          <div className="text-[10px] text-slate-400">Export editable Word file</div>
                        </div>
                      </button>

                      {route.startsWith('tdy-') ? (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setExportMenuOpen(false);
                            tdyExportTriggerRef.current?.('print');
                          }}
                          className="w-full px-3.5 py-2.5 text-left flex items-center gap-2.5 text-xs font-medium text-slate-100 hover:bg-emerald-500/15 hover:text-emerald-300 transition-colors"
                        >
                          <Printer className="w-4 h-4 text-emerald-400 shrink-0" />
                          <div>
                            <div className="font-semibold">Print</div>
                            <div className="text-[10px] text-slate-400">Print A4 form</div>
                          </div>
                        </button>
                      ) : null}
                    </motion.div>
                  ) : null}
                </AnimatePresence>
              </div>
            ) : null}
          </div>
        </header>

        {/* Main Content Viewport */}
        <main
          className={`flex-1 min-w-0 max-w-[1440px] w-full mx-auto ${
            route === 'generate' || route.startsWith('tdy-') ? 'p-1.5 sm:p-3 lg:p-4' : 'p-4 sm:p-6 lg:p-7'
          }`}
        >
          <AnimatePresence
            mode="wait"
            initial={false}
            onExitComplete={() => {
              window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
              document.documentElement.scrollTop = 0;
              document.body.scrollTop = 0;
            }}
          >
            <motion.div
              key={activeViewKey}
              variants={pageVariants}
              initial="initial"
              animate="animate"
              exit="exit"
              className="w-full"
            >
          {route === 'templates' ? (
            <TemplatesPage
              key={`tpl-${workspaceUserKey}`}
              templates={templates}
              settings={settings}
              onUseTemplate={handleUseTemplate}
              onEditTemplate={handleEditTemplate}
              onCreateNew={handleCreateNewTemplate}
              onDuplicateTemplate={(tpl) => void handleDuplicateTemplate(tpl)}
              onDeleteTemplate={handleDeleteTemplate}
              onImportTemplateJson={(tpl) => void handleSaveTemplate(tpl, 'templates')}
              onNotify={notify}
            />
          ) : null}

          {route === 'builder' ? (
            <TemplateBuilderPage
              key={`builder-${workspaceUserKey}-${editingTemplate?.id ?? 'new'}`}
              initialTemplate={editingTemplate}
              settings={settings}
              signers={signers}
              onSaveTemplate={(tpl) => handleSaveTemplate(tpl, 'templates')}
              onCancel={() => setRoute('templates')}
              onNotify={notify}
            />
          ) : null}

          {route === 'upload' ? (
            <UploadTemplatePage
              key={`upload-${workspaceUserKey}`}
              settings={settings}
              onSaveTemplate={async (tpl, openInBuilder) => {
                await storage.saveTemplate(tpl);
                setTemplates(await storage.getTemplates());
                if (openInBuilder) {
                  setEditingTemplate(tpl);
                  setRoute('builder');
                } else {
                  setRoute('templates');
                }
                notify('success', `Saved imported template "${tpl.name}".`);
              }}
              onNotify={notify}
            />
          ) : null}

          {route === 'generate' ? (
            <GenerateDocumentPage
              key={`gen-${workspaceUserKey}`}
              templates={templates}
              personnel={activeDatabasePersonnel}
              signers={signers}
              settings={settings}
              selectedTemplateId={selectedTemplateId}
              initialValues={reopenValues}
              initialPersonId={reopenPersonId}
              initialActiveSection={resumeActiveSection}
              onActiveSectionChange={(sec) => setResumeActiveSection(sec)}
              onSelectTemplateId={(id) => {
                setSelectedTemplateId(id);
                setResumeActiveSection(null);
                setReopenValues(null);
                setReopenPersonId(undefined);
              }}
              exportTriggerRef={exportTriggerRef}
              onExportingChange={setExportingKind}
              onSaveToHistory={handleSaveDocumentToHistory}
              onSaveSettings={handleSaveSettings}
              onUpsertAirman={handleUpsertAirman}
              onNotify={notify}
            />
          ) : null}

          {route === 'personnel' ? (
            <PersonnelPage
              key={`ppl-${workspaceUserKey}`}
              personnel={activeDatabasePersonnel}
              settings={settings}
              onSavePerson={handleSavePerson}
              onBulkImport={handleBulkImportPeople}
              onDeletePerson={handleDeletePerson}
              onSaveSettings={handleSaveSettings}
              onNotify={notify}
            />
          ) : null}

          {route === 'batch' ? (
            <BatchGeneratePage
              key={`batch-${workspaceUserKey}`}
              templates={templates}
              personnel={activeDatabasePersonnel}
              signers={signers}
              settings={settings}
              onSaveBatchToHistory={handleSaveBatchToHistory}
              onUpsertAirman={handleUpsertAirman}
              onNotify={notify}
            />
          ) : null}

          {route === 'history' ? (
            <HistoryPage
              key={`hist-${workspaceUserKey}`}
              documents={documents}
              templates={templates}
              settings={settings}
              onReopen={handleReopenDocument}
              onDeleteDocument={handleDeleteDocument}
              onNotify={notify}
            />
          ) : null}

          {route === 'downloads' ? (
            <DownloadsPage
              key={`dl-${workspaceUserKey}`}
              resolvedTheme={resolvedTheme}
              onNotify={notify}
            />
          ) : null}

          {route.startsWith('tdy-') ? (
            <TdyFormsPage
              key={`tdy-${workspaceUserKey}-${route}`}
              view={route.replace('tdy-', '') as TdyView}
              personnel={activeDatabasePersonnel}
              settings={settings}
              onNotify={notify}
              registerExportTrigger={(fn) => { tdyExportTriggerRef.current = fn; }}
              onExportingChange={setExportingKind}
            />
          ) : null}

          {route === 'settings' ? (
            <SettingsPage
              key={`cfg-${workspaceUserKey}`}
              settings={settings}
              resolvedTheme={resolvedTheme}
              currentSession={currentSession}
              onSaveSettings={handleSaveSettings}
              onChangeLoginPin={handleChangeLoginPin}
              onBackupDownload={handleBackupDownload}
              onRestoreBackup={handleRestoreBackup}
              cloudStatus={cloudStatus}
              cloudRole={cloudRole}
              cloudLastSync={
                currentSession && currentSession.role !== 'master'
                  ? getCloudLastSync(normalizeUserScopeKey(currentSession.bd_no))
                  : null
              }
              onCloudSyncNow={handleCloudSyncNow}
              onNotify={notify}
            />
          ) : null}
            </motion.div>
          </AnimatePresence>
        </main>

        {/* Quiet Footer */}
        <footer className="no-print border-t border-slate-800/80 px-4 sm:px-6 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-[11px] sm:text-xs text-slate-400">
          <div className="flex items-center gap-2">
            <Shield className="w-3.5 h-3.5 text-emerald-400" />
            <span className="font-medium text-slate-300">
              {settings.defaultUnit} · OfficeMate Document System
            </span>
          </div>
          <div>
            {currentSession
              ? `Private Workspace · User ${currentSession.bd_no}`
              : 'Local IndexedDB Storage · Fill. Generate. Export.'}
          </div>
        </footer>
      </div>

      <GuideModal open={guideOpen} onClose={() => setGuideOpen(false)} />

      {sharedOverlays}

      <OfflineIndicator />
    </div>
    </MotionConfig>
  );
}
