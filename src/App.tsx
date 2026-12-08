import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Download, FileSpreadsheet, FileText, Lock, LogOut, Menu, Shield } from 'lucide-react';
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
import { auth } from './firebase';
import { BatchGeneratePage } from './pages/BatchGeneratePage';
import { GenerateDocumentPage } from './pages/GenerateDocumentPage';
import { HistoryPage } from './pages/HistoryPage';
import { PersonnelPage } from './pages/PersonnelPage';
import { SettingsPage } from './pages/SettingsPage';
import { DownloadsPage } from './pages/DownloadsPage';
import { TemplateBuilderPage } from './pages/TemplateBuilderPage';
import { TemplatesPage } from './pages/TemplatesPage';
import { UploadTemplatePage } from './pages/UploadTemplatePage';
import {
  GLOBAL_SETTINGS_UPDATED_EVENT,
  MEMBERS_UPDATED_EVENT,
  authRegistry,
  subscribeCrossTabAuthSync,
} from './services/authRegistry';
import {
  approveSignupRequestInFirebase,
  clearLoginAuthCache,
  completeAdminSignInWithLink,
  deleteMemberAccountFromFirebase,
  isAdminSignInLink,
  pullFirebaseLoginAccounts,
  pullFirebaseSignupRequests,
  recordLoginLog,
  rejectSignupRequestInFirebase,
  submitSignupRequestViaFirebase,
  subscribeFirebaseAdmin,
  subscribeFirebaseSignupRequests,
  syncAllAuthToFirebase,
  syncMemberAccountToFirebase,
  syncSystemAuthConfigToFirebase,
  verifyMasterLoginViaFirebase,
  verifyUserLoginViaFirebase,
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
  getCloudChoice,
  getCloudLastSync,
  pullCloud,
  pushCloud,
  setCloudChoice,
  setSyncDb,
  syncIfChanged,
  syncOnLogin,
  type CloudChoice,
} from './services/cloudSync';
import {
  deleteUserLink,
  fetchUserLink,
  getUserDb,
  type UserFirebaseLink,
} from './services/userFirebase';
import { CloudLinkSetup } from './components/CloudLinkSetup';
import { FirebaseConnectWizard } from './components/FirebaseConnectWizard';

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
  const [cloudGate, setCloudGate] = useState<{ scope: string; label: string } | null>(null);
  const [cloudBusy, setCloudBusy] = useState(false);
  const [cloudChoiceState, setCloudChoiceState] = useState<CloudChoice | null>(null);
  const [ownLinkState, setOwnLinkState] = useState<UserFirebaseLink | null>(null);
  const [ownWizardOpen, setOwnWizardOpen] = useState(false);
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

  // Track the Firebase Admin (Google) sign-in. Firestore rules only let that
  // account list /signupRequests, so the approval queue can only see cloud
  // registration requests while it is connected.
  const [firebaseAdminUser, setFirebaseAdminUser] = useState<unknown>(null);
  useEffect(() => subscribeFirebaseAdmin(setFirebaseAdminUser), []);

  // If the app was opened from the admin email sign-in link, complete the
  // Firebase Admin sign-in and clean the one-time code out of the URL.
  useEffect(() => {
    if (!isAdminSignInLink(window.location.href)) return;
    void (async () => {
      try {
        const user = await completeAdminSignInWithLink(window.location.href);
        notify(
          'success',
          `Firebase Admin connected (${user.email || 'admin'}). Signup requests are now visible in Master Control.`,
        );
      } catch (err) {
        notify(
          'error',
          err instanceof Error
            ? `Admin sign-in link failed: ${err.message}`
            : 'Admin sign-in link failed. Please request a new link.',
        );
      } finally {
        window.history.replaceState({}, '', window.location.pathname);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Realtime signup-request queue for the Master: new registrations appear in
  // the approval queue immediately, without a manual Sync.
  const isMasterSession = currentSession?.role === 'master';
  useEffect(() => {
    if (!isMasterSession || !firebaseAdminUser) return;
    return subscribeFirebaseSignupRequests(
      (remoteRequests) => {
        void (async () => {
          const currentRequests = await authRegistry.getSignupRequests();
          for (const remoteReq of remoteRequests) {
            const localReq = currentRequests.find(
              (r) => normalizeBdNo(r.bdNo) === normalizeBdNo(remoteReq.bdNo),
            );
            if (!localReq || localReq.status === 'pending') {
              await authRegistry.saveSignupRequest(remoteReq);
            }
          }
          setSignupRequests(await authRegistry.getSignupRequests());
        })();
      },
      () => {},
    );
  }, [isMasterSession, firebaseAdminUser]);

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
    if (auth.currentUser) {
      try {
        await syncMemberAccountToFirebase(person, globalSettings);
      } catch {
        // Ignore transient sync failures when saving from workspace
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

    if (auth.currentUser) {
      try {
        await syncMemberAccountToFirebase(person, globalSettings);
      } catch (err) {
        notify(
          'error',
          err instanceof Error
            ? `Saved locally, but Firebase sync failed: ${err.message}`
            : 'Saved locally, but Firebase sync failed.',
        );
      }
    }
  };

  const handleMasterBulkImport = async (people: Person[]) => {
    await authRegistry.bulkSaveMembers(people);
    const updatedMembers = await authRegistry.getMembers();
    setAuthMembers(updatedMembers);

    if (auth.currentUser) {
      try {
        await syncAllAuthToFirebase(updatedMembers, globalSettings);
      } catch (err) {
        notify(
          'error',
          err instanceof Error
            ? `Imported locally, but Firebase sync failed: ${err.message}`
            : 'Imported locally, but Firebase sync failed.',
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
        if (auth.currentUser) {
          try {
            await deleteMemberAccountFromFirebase(person.bd_no);
          } catch (err) {
            notify(
              'error',
              err instanceof Error
                ? `Removed locally, but Firebase delete failed: ${err.message}`
                : 'Removed locally, but Firebase delete failed.',
            );
          }
        }
        setConfirmDelete(null);
        notify('success', `Removed ${person.rank} ${person.name}.`);
      },
    });
  };

  const handleMasterSaveSettings = async (next: AppSettings) => {
    const defaultPinChanged =
      (next.defaultMemberPin ?? '').trim() !== (globalSettings.defaultMemberPin ?? '').trim();
    await authRegistry.saveGlobalSettings(next);
    setGlobalSettings(next);

    if (auth.currentUser) {
      try {
        await syncSystemAuthConfigToFirebase(next);
        if (defaultPinChanged) {
          await syncAllAuthToFirebase(authMembers, next);
        }
      } catch (err) {
        notify(
          'error',
          err instanceof Error
            ? `Saved locally, but Firebase config sync failed: ${err.message}`
            : 'Saved locally, but Firebase config sync failed.',
        );
      }
    }
  };

  const handleSubmitSignupRequest = async (
    req: SignupRequest,
  ): Promise<{ ok: boolean; error?: string; warning?: string }> => {
    const cleanBd = normalizeBdNo(req.bdNo) || req.bdNo.trim();
    if (findPersonByBdNo(authMembers, cleanBd)) {
      return {
        ok: false,
        error: `BD/${cleanBd} is already registered in the Member Database. Please log in instead.`,
      };
    }

    const fbRes = await submitSignupRequestViaFirebase(req);
    if (!fbRes.ok) {
      return { ok: false, error: fbRes.error };
    }

    await authRegistry.saveSignupRequest(req);
    setSignupRequests(await authRegistry.getSignupRequests());
    if (!fbRes.syncedToFirebase) {
      return {
        ok: true,
        warning:
          'Your request could not reach the server (network problem), so the Master Admin cannot see it yet. Please check your internet connection and submit the registration again.',
      };
    }
    return { ok: true };
  };

  const handleApproveSignupRequest = async (req: SignupRequest) => {
    const now = new Date().toISOString();
    const cleanBd = normalizeBdNo(req.bdNo) || req.bdNo.trim();
    const existingMember = findPersonByBdNo(authMembers, cleanBd);
    const memberRecord: Person = existingMember
      ? {
          ...existingMember,
          bd_no: cleanBd,
          rank: req.rank || existingMember.rank,
          name: req.name || existingMember.name,
          name_bn: req.nameBn || existingMember.name_bn,
          trade: req.trade || existingMember.trade,
          unit: req.unit || existingMember.unit,
          loginPinHash: req.pinHash || existingMember.loginPinHash,
          loginDisabled: false,
          updatedAt: now,
        }
      : {
          id: `person-${cleanBd}`,
          bd_no: cleanBd,
          rank: req.rank,
          name: req.name,
          name_bn: req.nameBn,
          trade: req.trade,
          unit: req.unit,
          phone: '',
          notes: 'Approved via User Sign Up',
          loginPinHash: req.pinHash,
          loginDisabled: false,
          createdAt: now,
          updatedAt: now,
        };

    await authRegistry.saveMember(memberRecord);
    await authRegistry.saveSignupRequest({
      ...req,
      status: 'approved',
      updatedAt: now,
    });

    const [updatedMembers, updatedRequests] = await Promise.all([
      authRegistry.getMembers(),
      authRegistry.getSignupRequests(),
    ]);
    setAuthMembers(updatedMembers);
    setSignupRequests(updatedRequests);

    if (auth.currentUser) {
      try {
        await approveSignupRequestInFirebase(req, memberRecord, globalSettings);
      } catch (err) {
        notify(
          'error',
          err instanceof Error
            ? `Approved locally, but Firebase sync failed: ${err.message}`
            : 'Approved locally, but Firebase sync failed.',
        );
        return;
      }
    }

    notify(
      'success',
      `Approved BD/${cleanBd} (${memberRecord.rank} ${memberRecord.name}). Added to Member Database.`,
    );
  };

  const handleRejectSignupRequest = async (req: SignupRequest) => {
    const now = new Date().toISOString();
    await authRegistry.saveSignupRequest({
      ...req,
      status: 'rejected',
      updatedAt: now,
    });
    setSignupRequests(await authRegistry.getSignupRequests());

    if (auth.currentUser) {
      try {
        await rejectSignupRequestInFirebase(req.bdNo);
      } catch (err) {
        notify(
          'error',
          err instanceof Error
            ? `Rejected locally, but Firebase update failed: ${err.message}`
            : 'Rejected locally, but Firebase update failed.',
        );
        return;
      }
    }

    notify('info', `Declined registration request for BD/${req.bdNo}.`);
  };

  const handleSyncFirebaseAuth = async (options?: { silent?: boolean }) => {
    const [remoteAccounts, remoteSignups] = await Promise.all([
      pullFirebaseLoginAccounts(),
      pullFirebaseSignupRequests(),
    ]);
    const currentMembers = await authRegistry.getMembers();
    const currentRequests = await authRegistry.getSignupRequests();
    const now = new Date().toISOString();

    for (const remote of remoteAccounts) {
      const localExisting = findPersonByBdNo(currentMembers, remote.bdNo);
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
      }
    }

    for (const remoteReq of remoteSignups) {
      const localReq = currentRequests.find(
        (r) => normalizeBdNo(r.bdNo) === normalizeBdNo(remoteReq.bdNo),
      );
      if (!localReq || localReq.status === 'pending') {
        await authRegistry.saveSignupRequest(remoteReq);
      }
    }

    const [mergedMembers, mergedRequests] = await Promise.all([
      authRegistry.getMembers(),
      authRegistry.getSignupRequests(),
    ]);
    setAuthMembers(mergedMembers);
    setSignupRequests(mergedRequests);
    const { syncedMembers } = await syncAllAuthToFirebase(mergedMembers, globalSettings);
    if (!options?.silent) {
      notify(
        'success',
        `Synced ${syncedMembers} User ID(s) & ${mergedRequests.filter((r) => r.status === 'pending').length} pending request(s) with Firebase.`,
      );
    }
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
    if (cleanNew.length < 4 || cleanNew.length > 32) {
      return { ok: false, error: 'New Login PIN must be between 4 and 32 characters.' };
    }

    const now = new Date().toISOString();

    if (currentSession.role === 'master') {
      const valid = await verifyMasterLoginViaFirebase(
        currentSession.bd_no,
        cleanCurrent,
        globalSettings,
      );
      if (!valid) {
        return { ok: false, error: 'Current Master Login PIN is incorrect.' };
      }

      const nextHash = await hashCredentialSecret(cleanNew);
      const nextGlobal: AppSettings = {
        ...globalSettings,
        masterPasswordHash: nextHash,
        masterPinUpdatedAt: now,
      };
      await authRegistry.saveGlobalSettings(nextGlobal);
      setGlobalSettings(nextGlobal);
      clearLoginAuthCache();

      if (auth.currentUser) {
        try {
          await syncSystemAuthConfigToFirebase(nextGlobal);
        } catch (err) {
          console.warn('Master PIN Firebase sync deferred:', err);
        }
      }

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

    const verifyRes = await verifyUserLoginViaFirebase(
      currentSession.bd_no,
      cleanCurrent,
      authMembers,
      globalSettings,
      { signupRequests },
    );
    if (!verifyRes.ok) {
      return { ok: false, error: 'Current Login PIN is incorrect.' };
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
    const updatedMembers = await authRegistry.getMembers();
    setAuthMembers(updatedMembers);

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

    clearLoginAuthCache(cleanBd);

    if (auth.currentUser) {
      try {
        await syncMemberAccountToFirebase(updatedMember, globalSettings);
      } catch (err) {
        console.warn('Member PIN Firebase sync deferred:', err);
      }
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

  const handleUserLoginSuccess = async (
    session: LoggedInSession,
    loggedInPerson: Person,
  ) => {
    const scopeKey = session.role === 'master' ? 'master' : session.bd_no;
    await loadWorkspaceForScope(
      scopeKey,
      session.role === 'master' ? null : loggedInPerson,
      globalSettings,
      { resetToFirstSidebarOption: true },
    );
    setCurrentSession(session);
    notify(
      'success',
      session.role === 'master'
        ? `Signed in as Master Control (${session.bd_no}).`
        : `Signed in as ${session.rank} ${session.name} (BD/${session.bd_no}).`,
    );

    // Per-user cloud choice: linked users reconcile with their private
    // cloud copy; brand-new users first choose Link vs Local.
    if (session.role !== 'master') {
      const scope = normalizeUserScopeKey(session.bd_no);
      // Resolve the member's own Firebase link FIRST: every sync call
      // below then targets their own project when linked.
      try {
        const link = await fetchUserLink(scope);
        if (link && link.status === 'linked') {
          setSyncDb(getUserDb(link.config));
          setOwnLinkState(link);
        } else {
          setSyncDb(null);
          setOwnLinkState(null);
        }
      } catch {
        setSyncDb(null);
        setOwnLinkState(null);
      }
      const choice = getCloudChoice(scope);
      setCloudChoiceState(choice);
      if (choice === 'linked') {
        try {
          const result = await syncOnLogin(scope);
          if (result === 'pulled') {
            await loadWorkspaceForScope(scope, loggedInPerson, globalSettings);
            notify('info', 'Your latest cloud work was loaded.');
          }
        } catch {
          // Offline or cloud unreachable — the local workspace continues.
        }
      } else if (!choice) {
        let hasCloud = false;
        try {
          hasCloud = (await fetchCloudDoc(scope)) !== null;
        } catch {
          hasCloud = false;
        }
        if (hasCloud) {
          // They linked on another device before — adopt the link here.
          setCloudChoice(scope, 'linked');
          setCloudChoiceState('linked');
          try {
            if (await pullCloud(scope)) {
              await loadWorkspaceForScope(scope, loggedInPerson, globalSettings);
              notify('info', 'Your cloud work was loaded onto this device.');
            }
          } catch {
            // Keep the local workspace if the pull fails.
          }
        } else {
          setCloudGate({
            scope,
            label: `${session.rank} ${session.name} · BD/${session.bd_no}`,
          });
        }
      }
    }
  };

  const handleCloudChoose = async (choice: CloudChoice) => {
    if (!cloudGate) return;
    setCloudBusy(true);
    const { scope } = cloudGate;
    setCloudChoice(scope, choice);
    setCloudChoiceState(choice);
    if (choice === 'linked') {
      try {
        const result = await pushCloud(scope);
        if (result.ok) {
          notify(
            'success',
            'Firebase Cloud linked. Your work now syncs privately under your User ID.',
          );
        } else {
          notify(
            'error',
            'Link saved, but the first sync failed (file too large or offline). It will retry automatically.',
          );
        }
      } catch {
        notify(
          'error',
          'Link saved, but the first sync failed. Check your internet — sync will retry automatically.',
        );
      }
    } else {
      notify('info', 'Local mode: your work stays on this device only.');
    }
    setCloudBusy(false);
    setCloudGate(null);
  };

  /** A member just linked their own Firebase (gate or Settings). */
  const handleOwnFirebaseLinked = async (link: UserFirebaseLink) => {
    const scope = cloudScopeForSession();
    if (!scope) return;
    setOwnLinkState(link);
    setSyncDb(getUserDb(link.config));
    if (getCloudChoice(scope) !== 'linked') {
      setCloudChoice(scope, 'linked');
      setCloudChoiceState('linked');
    }
    try {
      const result = await pushCloud(scope);
      notify(
        result.ok ? 'success' : 'error',
        result.ok
          ? 'Your own Firebase is connected — your work now syncs to your project.'
          : 'Connected, but the first sync failed. Tap Sync Now in Settings.',
      );
    } catch {
      notify('error', 'Connected, but the first sync failed. Tap Sync Now in Settings.');
    }
    setOwnWizardOpen(false);
    setCloudGate(null);
  };

  /** A member unlinks their own Firebase — fall back to the shared cloud. */
  const handleOwnFirebaseDisconnected = async () => {
    const scope = cloudScopeForSession();
    if (!scope) return;
    try {
      await deleteUserLink(scope);
    } catch {
      notify('error', 'Could not remove the link. Check your internet and try again.');
      return;
    }
    setOwnLinkState(null);
    setSyncDb(null);
    setCloudChoice(scope, 'linked');
    setCloudChoiceState('linked');
    try {
      await pushCloud(scope);
    } catch {
      // Retry happens on the next automatic sync.
    }
    notify('success', 'Your own Firebase is disconnected. Your work now syncs to the shared OfficeMate cloud.');
  };

  const cloudScopeForSession = (): string | null =>
    currentSession && currentSession.role !== 'master'
      ? normalizeUserScopeKey(currentSession.bd_no)
      : null;

  const handleCloudLink = async () => {
    const scope = cloudScopeForSession();
    if (!scope) return;
    setCloudChoice(scope, 'linked');
    setCloudChoiceState('linked');
    try {
      const result = await pushCloud(scope);
      notify(
        result.ok ? 'success' : 'error',
        result.ok
          ? 'Firebase Cloud linked — your work now syncs under your User ID.'
          : 'Link saved, but sync failed. Check internet and tap Sync Now.',
      );
    } catch {
      notify('error', 'Link saved, but sync failed. Check your internet connection.');
    }
  };

  const handleCloudUnlink = () => {
    const scope = cloudScopeForSession();
    if (!scope) return;
    setCloudChoice(scope, 'local');
    setCloudChoiceState('local');
    notify('info', 'Cloud link removed. Your work now stays on this device only.');
  };

  const handleCloudSyncNow = async () => {
    const scope = cloudScopeForSession();
    if (!scope || !currentSession) return;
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

  // While signed in with a linked account, quietly push workspace changes
  // to the user's private cloud copy every couple of minutes.
  useEffect(() => {
    if (!currentSession || currentSession.role === 'master') return;
    if (cloudChoiceState !== 'linked') return;
    const scope = normalizeUserScopeKey(currentSession.bd_no);
    const timer = window.setInterval(() => {
      void syncIfChanged(scope).catch(() => {});
    }, 120000);
    return () => window.clearInterval(timer);
  }, [currentSession, cloudChoiceState]);

  const handleLogoutToPortal = async () => {
    // Final cloud push so the next device picks up the latest work.
    if (
      currentSession &&
      currentSession.role !== 'master' &&
      getCloudChoice(normalizeUserScopeKey(currentSession.bd_no)) === 'linked'
    ) {
      try {
        await syncIfChanged(normalizeUserScopeKey(currentSession.bd_no));
      } catch {
        // Logout must never be blocked by a failed sync.
      }
    }
    setCloudChoiceState(null);
    setOwnLinkState(null);
    setSyncDb(null);
    setOwnWizardOpen(false);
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
        onSuccess={() => {
          setMasterAuthOpen(false);
          setMasterControlOpen(true);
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
          signupRequests={signupRequests}
          templates={templates}
          signers={signers}
          documents={documents}
          settings={globalSettings}
          onSavePerson={handleMasterSaveMember}
          onBulkImport={handleMasterBulkImport}
          onDeletePerson={handleMasterDeleteMember}
          onApproveSignupRequest={handleApproveSignupRequest}
          onRejectSignupRequest={handleRejectSignupRequest}
          onSaveSettings={handleMasterSaveSettings}
          onSyncFirebaseAuth={handleSyncFirebaseAuth}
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

  if (cloudGate && currentSession) {
    return (
      <MotionConfig reducedMotion={globalSettings.animationPace === 'minimal' ? 'always' : 'user'}>
        {ownWizardOpen ? (
          <div
            className="min-h-dvh flex p-4 sm:p-6 relative overflow-y-auto overflow-x-hidden"
            style={{
              backgroundColor: '#060D12',
              backgroundImage:
                'radial-gradient(circle at 50% 35%, rgba(16, 185, 129, 0.12), rgba(6, 13, 18, 0.96) 62%)',
            }}
          >
            <div className="m-auto w-full max-w-[430px] bg-[#101827]/95 border border-slate-800/90 rounded-2xl shadow-[0_24px_60px_rgba(0,0,0,0.65)] px-6 py-8 sm:px-8">
              <h1
                className="text-[22px] font-bold tracking-tight text-white text-center"
                style={{ fontFamily: "'Times New Roman', Times, serif" }}
              >
                Connect Your Own Firebase
              </h1>
              <p
                className="mt-1 text-xs text-slate-400 text-center"
                style={{ fontFamily: "'Times New Roman', Times, serif" }}
              >
                {cloudGate.label}
              </p>
              <div className="mt-6">
                <FirebaseConnectWizard
                  scope={cloudGate.scope}
                  userLabel={cloudGate.label}
                  onLinked={(link) => void handleOwnFirebaseLinked(link)}
                  onCancel={() => setOwnWizardOpen(false)}
                />
              </div>
            </div>
          </div>
        ) : (
          <CloudLinkSetup
            userLabel={cloudGate.label}
            busy={cloudBusy}
            onChoose={handleCloudChoose}
            onConnectOwn={() => setOwnWizardOpen(true)}
          />
        )}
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

            {route === 'generate' ? (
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
                          exportTriggerRef.current?.('pdf');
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
                          exportTriggerRef.current?.('docx');
                        }}
                        className="w-full px-3.5 py-2.5 text-left flex items-center gap-2.5 text-xs font-medium text-slate-100 hover:bg-emerald-500/15 hover:text-emerald-300 transition-colors"
                      >
                        <FileSpreadsheet className="w-4 h-4 text-sky-400 shrink-0" />
                        <div>
                          <div className="font-semibold">DOCX</div>
                          <div className="text-[10px] text-slate-400">Export editable Word file</div>
                        </div>
                      </button>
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
            route === 'generate' ? 'p-1.5 sm:p-3 lg:p-4' : 'p-4 sm:p-6 lg:p-7'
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
              cloudChoice={cloudChoiceState}
              cloudLastSync={
                currentSession && currentSession.role !== 'master'
                  ? getCloudLastSync(normalizeUserScopeKey(currentSession.bd_no))
                  : null
              }
              onCloudLink={handleCloudLink}
              onCloudUnlink={handleCloudUnlink}
              onCloudSyncNow={handleCloudSyncNow}
              ownLink={ownLinkState}
              onOwnFirebaseLinked={handleOwnFirebaseLinked}
              onOwnFirebaseDisconnected={handleOwnFirebaseDisconnected}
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
