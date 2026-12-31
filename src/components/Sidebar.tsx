import React, { useEffect, useRef, useState } from 'react';
import {
  CalendarCheck,
  CalendarDays,
  Car,
  ChevronRight,
  ClipboardCheck,
  ClipboardList,
  Download,
  FileBadge,
  FileCheck2,
  FileSignature,
  FileSpreadsheet,
  FileText,
  Flame,
  FolderOpen,
  Heart,
  Home,
  Lock,
  LogOut,
  PackageCheck,
  Plane,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  Users,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { LoggedInSession, NavRoute } from '../types/models';
import { ACCORDION_TRANSITION, BACKDROP_TRANSITION, SMOOTH_EASE } from '../utils/motionConfig';

interface SidebarProps {
  activeRoute: NavRoute;
  activeTemplateId: string | null;
  resolvedTheme: 'light' | 'dark';
  onSelectDocument: (templateId: string) => void;
  onSelectPorView: (view: 'combined') => void;
  onNavigate: (route: NavRoute) => void;
  unitName: string;
  pinEnabled: boolean;
  onLock: () => void;
  currentSession?: LoggedInSession | null;
  onLogout?: () => void;
  onRequestMasterControl?: () => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const LIVING_OUT_SUB_ITEMS = [
  {
    id: 'tpl-baf-10097',
    label: 'BAF F-10097',
    icon: ClipboardCheck,
  },
  {
    id: 'tpl-living-out-bn',
    label: 'Living Out Application',
    icon: FileSignature,
  },
];

const LIVING_OUT_IDS = new Set(LIVING_OUT_SUB_ITEMS.map((item) => item.id));

const MARRIAGE_SUB_ITEMS = [
  {
    id: 'tpl-baf-10097-marriage',
    label: 'BAF F-10097 (Marriage)',
    icon: ClipboardCheck,
  },
  {
    id: 'tpl-marriage-form-bn',
    label: "Marriage Form (ক্রোড়পত্র 'ক')",
    icon: FileSignature,
  },
];

const MARRIAGE_IDS = new Set(MARRIAGE_SUB_ITEMS.map((item) => item.id));

const LEAVE_SUB_ITEMS = [
  {
    id: 'tpl-jsi-8-80',
    label: 'R/L Allowance Certificate',
    icon: FileCheck2,
  },
  {
    id: 'tpl-baf-10096',
    label: 'Leave Application',
    icon: CalendarCheck,
  },
  {
    id: 'tpl-baf-295',
    label: 'BAF Form-295',
    icon: ClipboardCheck,
  },
];

const LEAVE_SUB_IDS = new Set(LEAVE_SUB_ITEMS.map((item) => item.id));

const RATION_CERT_SUB_ITEMS = [
  {
    id: 'tpl-ration-cert',
    label: 'Self / Family',
    icon: Users,
  },
  {
    id: 'tpl-ration-cert-leave',
    label: 'Leave',
    icon: CalendarCheck,
  },
];

const RATION_CERT_IDS = new Set(RATION_CERT_SUB_ITEMS.map((item) => item.id));

const RATION_SUB_ITEMS = [
  {
    id: 'tpl-ration-card',
    label: 'Ration Card',
    icon: ClipboardList,
  },
  {
    id: 'tpl-auth-chit',
    label: 'Authorization Chit',
    icon: FileSignature,
  },
  {
    id: 'tpl-ration-fuel',
    label: 'For Fuel',
    icon: Flame,
  },
];

const TDY_SUB_ITEMS: { route: NavRoute; label: string; icon: typeof Plane }[] = [
  { route: 'tdy-register', label: 'TDY Register', icon: ClipboardList },
  { route: 'tdy-offr', label: 'Movement Form - Offr', icon: Plane },
  { route: 'tdy-airmen', label: 'Movement Form - Airmen/MODC', icon: Plane },
  { route: 'tdy-prottoyon', label: 'প্রত্যয়ন পত্র', icon: FileBadge },
];

const RATION_SUB_IDS = new Set([
  ...RATION_SUB_ITEMS.map((item) => item.id),
  ...RATION_CERT_IDS,
]);

export const Sidebar: React.FC<SidebarProps> = ({
  activeRoute,
  activeTemplateId,
  resolvedTheme,
  onSelectDocument,
  onSelectPorView,
  onNavigate,
  unitName,
  pinEnabled,
  onLock,
  currentSession,
  onLogout,
  onRequestMasterControl,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
}) => {
  const isLight = resolvedTheme === 'light';
  const logoClicksRef = useRef(0);
  const logoResetTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (logoResetTimerRef.current) {
        window.clearTimeout(logoResetTimerRef.current);
      }
    };
  }, []);

  const handleBrandLogoClick = () => {
    if (!onRequestMasterControl) return;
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

  const isLivingOutChildActive =
    activeRoute === 'generate' && Boolean(activeTemplateId && LIVING_OUT_IDS.has(activeTemplateId));
  const isMarriageChildActive =
    activeRoute === 'generate' && Boolean(activeTemplateId && MARRIAGE_IDS.has(activeTemplateId));
  const isGeneralAppChildActive = isLivingOutChildActive || isMarriageChildActive;
  const [generalAppOpen, setGeneralAppOpen] = useState<boolean>(true);
  const [livingOutOpen, setLivingOutOpen] = useState<boolean>(true);
  const [marriageOpen, setMarriageOpen] = useState<boolean>(true);

  const isTdyChildActive = TDY_SUB_ITEMS.some((item) => item.route === activeRoute);
  const [tdyOpen, setTdyOpen] = useState<boolean>(true);
  useEffect(() => {
    if (isTdyChildActive) setTdyOpen(true);
  }, [isTdyChildActive]);

  const isLeaveChildActive =
    activeRoute === 'generate' && Boolean(activeTemplateId && LEAVE_SUB_IDS.has(activeTemplateId));
  const [leaveOpen, setLeaveOpen] = useState<boolean>(true);

  const isRationCertChildActive =
    activeRoute === 'generate' && Boolean(activeTemplateId && RATION_CERT_IDS.has(activeTemplateId));
  const isRationChildActive =
    activeRoute === 'generate' &&
    Boolean(activeTemplateId && RATION_SUB_IDS.has(activeTemplateId));
  const [rationOpen, setRationOpen] = useState<boolean>(true);
  const [rationCertOpen, setRationCertOpen] = useState<boolean>(true);

  useEffect(() => {
    if (isGeneralAppChildActive) {
      setGeneralAppOpen(true);
      if (isLivingOutChildActive) setLivingOutOpen(true);
      if (isMarriageChildActive) setMarriageOpen(true);
    }
  }, [isGeneralAppChildActive, isLivingOutChildActive, isMarriageChildActive]);

  useEffect(() => {
    if (isLeaveChildActive) {
      setLeaveOpen(true);
    }
  }, [isLeaveChildActive]);

  const isPorActive = activeRoute === 'generate' && activeTemplateId === 'tpl-por-combined';
  const [porOpen, setPorOpen] = useState<boolean>(true);

  useEffect(() => {
    if (isPorActive) {
      setPorOpen(true);
    }
  }, [isPorActive]);

  const handleSelectPorView = (view: 'combined') => {
    onSelectPorView(view);
    onCloseMobile();
  };

  useEffect(() => {
    if (isRationChildActive) {
      setRationOpen(true);
      if (isRationCertChildActive) setRationCertOpen(true);
    }
  }, [isRationChildActive, isRationCertChildActive]);

  const handleSelect = (route: NavRoute) => {
    onNavigate(route);
    onCloseMobile();
  };

  const handleSelectDoc = (templateId: string) => {
    onSelectDocument(templateId);
    onCloseMobile();
  };

  const docItems = [
    {
      id: 'tpl-statement-bn',
      label: 'Statement (বিবৃতি)',
      icon: FileText,
    },
    {
      id: 'tpl-td-cert-bn',
      label: 'TD Certificate (প্রত্যয়ন পত্র)',
      icon: FileBadge,
    },
    {
      id: 'tpl-vehicle-pass-bn',
      label: 'Vehicle Pass (গাড়ীর পাশ)',
      icon: Car,
    },
  ];

  // Theme-adaptive surface & button styling helpers
  const activeLeafClass = isLight
    ? 'bg-emerald-600 text-white shadow-sm font-semibold'
    : 'bg-emerald-500 text-slate-950 shadow-sm font-semibold';

  const idleLeafClass = isLight
    ? 'text-slate-800 hover:bg-emerald-50 hover:text-emerald-950 border border-transparent hover:border-emerald-200/80'
    : 'text-emerald-50/90 hover:bg-emerald-900/50 hover:text-white border border-transparent hover:border-emerald-800/50';

  const activeGroupClass = isLight
    ? 'bg-emerald-50 text-emerald-900 border border-emerald-200 font-semibold'
    : 'bg-emerald-900/70 text-emerald-200 border border-emerald-700/60 font-semibold';

  const activeSubGroupClass = isLight
    ? 'bg-emerald-50/85 text-emerald-900 border border-emerald-200 font-semibold'
    : 'bg-emerald-900/55 text-emerald-200 border border-emerald-700/50 font-semibold';

  const idleIconClass = isLight ? 'text-emerald-600' : 'text-emerald-400/85';
  const activeIconClass = isLight ? 'text-white' : 'text-slate-950';
  const chevronClass = isLight ? 'text-slate-500' : 'text-emerald-300/80';
  const railBorderClass = isLight ? 'border-slate-200' : 'border-emerald-800/70';

  const renderContent = (isCollapsed: boolean) => (
    <div
      className={`om-sidebar flex flex-col h-full select-none transition-[width,background-color,border-color,color] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
        isCollapsed ? 'w-[72px]' : 'w-64'
      } ${
        isLight
          ? 'bg-white border-r border-slate-200 text-slate-900'
          : 'bg-gradient-to-b from-[#06291b] via-[#042317] to-[#031b12] border-r border-emerald-900/60 text-emerald-50'
      }`}
    >
      {/* FIXED TOP: OfficeMate Brand Header + Collapse Toggle */}
      <div
        className={`shrink-0 py-3 flex items-center border-b ${
          isLight ? 'border-slate-200' : 'border-emerald-900/60'
        } ${isCollapsed ? 'justify-center px-2' : 'justify-between px-4 gap-2'}`}
      >
        {isCollapsed ? (
          <button
            type="button"
            onClick={onToggleCollapse}
            title="Expand Sidebar (OfficeMate)"
            className={`w-10 h-10 rounded-lg border flex items-center justify-center transition-colors ${
              isLight
                ? 'bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100'
                : 'bg-emerald-500/15 border-emerald-400/30 text-emerald-400 hover:bg-emerald-500/25'
            }`}
          >
            <PanelLeftOpen className="w-5 h-5" />
          </button>
        ) : (
          <>
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={handleBrandLogoClick}
                className={`w-9 h-9 rounded-lg p-0.5 flex items-center justify-center shrink-0 transition-transform active:scale-95 cursor-pointer ${
                  isLight ? 'bg-emerald-50 border border-emerald-200' : ''
                }`}
                title="OfficeMate"
              >
                <img
                  src="/logo.png?v=6"
                  alt="OfficeMate"
                  className="w-full h-full object-contain rounded-md"
                />
              </button>
              <div className="min-w-0">
                <div
                  className={`text-base font-bold tracking-tight truncate ${
                    isLight ? 'text-slate-900' : 'text-white'
                  }`}
                >
                  OfficeMate
                </div>
                <div
                  className={`text-[10px] font-medium tracking-wider uppercase truncate ${
                    isLight ? 'text-emerald-700' : 'text-emerald-300/75'
                  }`}
                >
                  {unitName}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={onToggleCollapse}
              title="Collapse Sidebar"
              className={`hidden lg:inline-flex p-1.5 rounded-md shrink-0 transition-colors ${
                isLight
                  ? 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
                  : 'text-emerald-300/80 hover:text-white hover:bg-emerald-900/50'
              }`}
              aria-label="Collapse sidebar"
            >
              <PanelLeftClose className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={onCloseMobile}
              className={`lg:hidden p-1.5 rounded-md ${
                isLight ? 'text-slate-500 hover:text-slate-900' : 'text-emerald-200/70 hover:text-white'
              }`}
              aria-label="Close navigation"
            >
              <X className="w-5 h-5" />
            </button>
          </>
        )}
      </div>

      {/* SCROLLABLE MIDDLE: Document Options */}
      <nav className="flex-1 overflow-y-auto px-3 py-2.5 space-y-1">
        {!isCollapsed ? (
          <div
            className={`px-2 pt-0.5 pb-0.5 text-[10px] font-semibold tracking-widest uppercase ${
              isLight ? 'text-slate-400' : 'text-emerald-300/60'
            }`}
          >
            DOCUMENTS
          </div>
        ) : null}

        {/* Expandable POR -> Airmen (opens the Combined POR) */}
        <div className="pt-0.5 space-y-1">
          <button
            type="button"
            onClick={() => {
              if (isCollapsed) {
                onToggleCollapse();
                setPorOpen(true);
              } else {
                setPorOpen((prev) => !prev);
              }
            }}
            aria-expanded={porOpen}
            title="POR"
            className={`w-full flex items-center rounded-lg text-[13px] font-medium transition-colors ${
              isCollapsed ? 'justify-center p-2.5' : 'justify-between px-3 py-2'
            } ${isPorActive ? activeGroupClass : idleLeafClass}`}
          >
            <span className={`flex items-center ${isCollapsed ? '' : 'gap-2.5 min-w-0'}`}>
              <FileSpreadsheet
                className={`w-4 h-4 shrink-0 ${
                  isPorActive
                    ? isLight
                      ? 'text-emerald-700'
                      : 'text-emerald-400'
                    : idleIconClass
                }`}
              />
              {!isCollapsed ? <span className="truncate">POR</span> : null}
            </span>
            {!isCollapsed ? (
              <motion.span
                animate={{ rotate: porOpen ? 90 : 0 }}
                transition={ACCORDION_TRANSITION}
                className="shrink-0 flex items-center"
              >
                <ChevronRight className={`w-4 h-4 ${chevronClass}`} />
              </motion.span>
            ) : null}
          </button>

          <AnimatePresence initial={false}>
            {!isCollapsed && porOpen ? (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                transition={ACCORDION_TRANSITION}
                className="overflow-hidden"
              >
                <div className={`ml-3.5 pl-2.5 border-l ${railBorderClass} space-y-1 pt-0.5`}>
                  <button
                    type="button"
                    onClick={() => handleSelectPorView('combined')}
                    title="Airmen"
                    className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-[12.5px] font-medium transition-colors ${
                      isPorActive ? activeLeafClass : idleLeafClass
                    }`}
                  >
                    <Users
                      className={`w-3.5 h-3.5 shrink-0 ${
                        isPorActive ? activeIconClass : idleIconClass
                      }`}
                    />
                    <span className="truncate">Airmen</span>
                  </button>
                </div>
              </motion.div>
            ) : null}
          </AnimatePresence>
        </div>

        {docItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeRoute === 'generate' && activeTemplateId === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelectDoc(item.id)}
              title={item.label}
              className={`w-full flex items-center rounded-lg text-[13px] font-medium transition-colors ${
                isCollapsed ? 'justify-center p-2.5' : 'gap-2.5 px-3 py-2'
              } ${isActive ? activeLeafClass : idleLeafClass}`}
            >
              <Icon
                className={`w-4 h-4 shrink-0 ${isActive ? activeIconClass : idleIconClass}`}
              />
              {!isCollapsed ? <span className="truncate">{item.label}</span> : null}
            </button>
          );
        })}

        {/* Expandable TDY -> Register / Movement Forms / Prottoyon */}
        <div className="pt-0.5 space-y-1">
          <button
            type="button"
            onClick={() => {
              if (isCollapsed) {
                onToggleCollapse();
                setTdyOpen(true);
              } else {
                setTdyOpen((prev) => !prev);
              }
            }}
            aria-expanded={tdyOpen}
            title="TDY"
            className={`w-full flex items-center rounded-lg text-[13px] font-medium transition-colors ${
              isCollapsed ? 'justify-center p-2.5' : 'justify-between px-3 py-2'
            } ${isTdyChildActive ? activeGroupClass : idleLeafClass}`}
          >
            <span className={`flex items-center ${isCollapsed ? '' : 'gap-2.5 min-w-0'}`}>
              <Plane className={`w-4 h-4 shrink-0 ${isTdyChildActive ? (isLight ? 'text-emerald-700' : 'text-emerald-400') : idleIconClass}`} />
              {!isCollapsed ? <span className="truncate">TDY</span> : null}
            </span>
            {!isCollapsed ? (
              <motion.span animate={{ rotate: tdyOpen ? 90 : 0 }} transition={ACCORDION_TRANSITION} className="shrink-0 flex items-center">
                <ChevronRight className={`w-4 h-4 ${chevronClass}`} />
              </motion.span>
            ) : null}
          </button>
          <AnimatePresence initial={false}>
            {!isCollapsed && tdyOpen ? (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                transition={ACCORDION_TRANSITION}
                className="overflow-hidden"
              >
                <div className={`ml-3.5 pl-2.5 border-l ${railBorderClass} space-y-1 pt-0.5`}>
                  {TDY_SUB_ITEMS.map((sub) => {
                    const SubIcon = sub.icon;
                    const isActive = activeRoute === sub.route;
                    return (
                      <button
                        key={sub.route}
                        type="button"
                        onClick={() => handleSelect(sub.route)}
                        title={sub.label}
                        className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-[12.5px] font-medium transition-colors ${
                          isActive ? activeLeafClass : idleLeafClass
                        }`}
                      >
                        <SubIcon className={`w-3.5 h-3.5 shrink-0 ${isActive ? activeIconClass : idleIconClass}`} />
                        <span className="truncate">{sub.label}</span>
                      </button>
                    );
                  })}
                </div>
              </motion.div>
            ) : null}
          </AnimatePresence>
        </div>

        {/* Expandable General Application -> Living Out & Marriage Group */}
        <div className="pt-0.5 space-y-1">
          <button
            type="button"
            onClick={() => {
              if (isCollapsed) {
                onToggleCollapse();
                setGeneralAppOpen(true);
                setLivingOutOpen(true);
              } else {
                setGeneralAppOpen((prev) => !prev);
              }
            }}
            aria-expanded={generalAppOpen}
            title="General Application"
            className={`w-full flex items-center rounded-lg text-[13px] font-medium transition-colors ${
              isCollapsed ? 'justify-center p-2.5' : 'justify-between px-3 py-2'
            } ${isGeneralAppChildActive ? activeGroupClass : idleLeafClass}`}
          >
            <span className={`flex items-center ${isCollapsed ? '' : 'gap-2.5 min-w-0'}`}>
              <FolderOpen
                className={`w-4 h-4 shrink-0 ${
                  isGeneralAppChildActive
                    ? isLight
                      ? 'text-emerald-700'
                      : 'text-emerald-400'
                    : idleIconClass
                }`}
              />
              {!isCollapsed ? <span className="truncate">General Application</span> : null}
            </span>
            {!isCollapsed ? (
              <motion.span
                animate={{ rotate: generalAppOpen ? 90 : 0 }}
                transition={ACCORDION_TRANSITION}
                className="shrink-0 flex items-center"
              >
                <ChevronRight className={`w-4 h-4 ${chevronClass}`} />
              </motion.span>
            ) : null}
          </button>

          <AnimatePresence initial={false}>
            {!isCollapsed && generalAppOpen ? (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                transition={ACCORDION_TRANSITION}
                className="overflow-hidden"
              >
                <div className={`ml-3.5 pl-2.5 border-l ${railBorderClass} space-y-1 pt-0.5`}>
                  <button
                    type="button"
                    onClick={() => setLivingOutOpen((prev) => !prev)}
                    aria-expanded={livingOutOpen}
                    title="Living Out"
                    className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-[12.5px] font-medium transition-colors ${
                      isLivingOutChildActive ? activeSubGroupClass : idleLeafClass
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Home
                        className={`w-3.5 h-3.5 shrink-0 ${
                          isLivingOutChildActive
                            ? isLight
                              ? 'text-emerald-700'
                              : 'text-emerald-400'
                            : idleIconClass
                        }`}
                      />
                      <span className="truncate">Living Out</span>
                    </span>
                    <motion.span
                      animate={{ rotate: livingOutOpen ? 90 : 0 }}
                      transition={ACCORDION_TRANSITION}
                      className="shrink-0 flex items-center"
                    >
                      <ChevronRight className={`w-3.5 h-3.5 ${chevronClass}`} />
                    </motion.span>
                  </button>

                  <AnimatePresence initial={false}>
                    {livingOutOpen ? (
                      <motion.div
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={ACCORDION_TRANSITION}
                        className="overflow-hidden"
                      >
                        <div className={`ml-3 pl-2.5 border-l ${railBorderClass} space-y-1 pt-0.5`}>
                          {LIVING_OUT_SUB_ITEMS.map((sub) => {
                            const SubIcon = sub.icon;
                            const isSubActive =
                              activeRoute === 'generate' && activeTemplateId === sub.id;
                            return (
                              <button
                                key={sub.id}
                                type="button"
                                onClick={() => handleSelectDoc(sub.id)}
                                title={sub.label}
                                className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-[12px] font-medium transition-colors ${
                                  isSubActive ? activeLeafClass : idleLeafClass
                                }`}
                              >
                                <SubIcon
                                  className={`w-3.5 h-3.5 shrink-0 ${
                                    isSubActive ? activeIconClass : idleIconClass
                                  }`}
                                />
                                <span className="truncate">{sub.label}</span>
                              </button>
                            );
                          })}
                        </div>
                      </motion.div>
                    ) : null}
                  </AnimatePresence>

                  <button
                    type="button"
                    onClick={() => setMarriageOpen((prev) => !prev)}
                    aria-expanded={marriageOpen}
                    title="Marriage"
                    className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-[12.5px] font-medium transition-colors ${
                      isMarriageChildActive ? activeSubGroupClass : idleLeafClass
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Heart
                        className={`w-3.5 h-3.5 shrink-0 ${
                          isMarriageChildActive
                            ? isLight
                              ? 'text-emerald-700'
                              : 'text-emerald-400'
                            : idleIconClass
                        }`}
                      />
                      <span className="truncate">Marriage</span>
                    </span>
                    <motion.span
                      animate={{ rotate: marriageOpen ? 90 : 0 }}
                      transition={ACCORDION_TRANSITION}
                      className="shrink-0 flex items-center"
                    >
                      <ChevronRight className={`w-3.5 h-3.5 ${chevronClass}`} />
                    </motion.span>
                  </button>

                  <AnimatePresence initial={false}>
                    {marriageOpen ? (
                      <motion.div
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={ACCORDION_TRANSITION}
                        className="overflow-hidden"
                      >
                        <div className={`ml-3 pl-2.5 border-l ${railBorderClass} space-y-1 pt-0.5`}>
                          {MARRIAGE_SUB_ITEMS.map((sub) => {
                            const SubIcon = sub.icon;
                            const isSubActive =
                              activeRoute === 'generate' && activeTemplateId === sub.id;
                            return (
                              <button
                                key={sub.id}
                                type="button"
                                onClick={() => handleSelectDoc(sub.id)}
                                title={sub.label}
                                className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-[12px] font-medium transition-colors ${
                                  isSubActive ? activeLeafClass : idleLeafClass
                                }`}
                              >
                                <SubIcon
                                  className={`w-3.5 h-3.5 shrink-0 ${
                                    isSubActive ? activeIconClass : idleIconClass
                                  }`}
                                />
                                <span className="truncate">{sub.label}</span>
                              </button>
                            );
                          })}
                        </div>
                      </motion.div>
                    ) : null}
                  </AnimatePresence>
                </div>
              </motion.div>
            ) : null}
          </AnimatePresence>
        </div>

        {/* Expandable Leave Group with 3 Sub-Options */}
        <div className="pt-0.5 space-y-1">
          <button
            type="button"
            onClick={() => {
              if (isCollapsed) {
                onToggleCollapse();
                setLeaveOpen(true);
              } else {
                setLeaveOpen((prev) => !prev);
              }
            }}
            aria-expanded={leaveOpen}
            title="Leave"
            className={`w-full flex items-center rounded-lg text-[13px] font-medium transition-colors ${
              isCollapsed ? 'justify-center p-2.5' : 'justify-between px-3 py-2'
            } ${isLeaveChildActive ? activeGroupClass : idleLeafClass}`}
          >
            <span className={`flex items-center ${isCollapsed ? '' : 'gap-2.5 min-w-0'}`}>
              <CalendarDays
                className={`w-4 h-4 shrink-0 ${
                  isLeaveChildActive
                    ? isLight
                      ? 'text-emerald-700'
                      : 'text-emerald-400'
                    : idleIconClass
                }`}
              />
              {!isCollapsed ? <span className="truncate">Leave</span> : null}
            </span>
            {!isCollapsed ? (
              <motion.span
                animate={{ rotate: leaveOpen ? 90 : 0 }}
                transition={ACCORDION_TRANSITION}
                className="shrink-0 flex items-center"
              >
                <ChevronRight className={`w-4 h-4 ${chevronClass}`} />
              </motion.span>
            ) : null}
          </button>

          <AnimatePresence initial={false}>
            {!isCollapsed && leaveOpen ? (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                transition={ACCORDION_TRANSITION}
                className="overflow-hidden"
              >
                <div className={`ml-3.5 pl-2.5 border-l ${railBorderClass} space-y-1 pt-0.5`}>
                  {LEAVE_SUB_ITEMS.map((sub) => {
                    const SubIcon = sub.icon;
                    const isSubActive = activeRoute === 'generate' && activeTemplateId === sub.id;
                    return (
                      <button
                        key={sub.id}
                        type="button"
                        onClick={() => handleSelectDoc(sub.id)}
                        title={sub.label}
                        className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-[12.5px] font-medium transition-colors ${
                          isSubActive ? activeLeafClass : idleLeafClass
                        }`}
                      >
                        <SubIcon
                          className={`w-3.5 h-3.5 shrink-0 ${
                            isSubActive ? activeIconClass : idleIconClass
                          }`}
                        />
                        <span className="truncate">{sub.label}</span>
                      </button>
                    );
                  })}
                </div>
              </motion.div>
            ) : null}
          </AnimatePresence>
        </div>

        {/* Expandable Ration Group with 4 Sub-Options */}
        <div className="pt-0.5 space-y-1">
          <button
            type="button"
            onClick={() => {
              if (isCollapsed) {
                onToggleCollapse();
                setRationOpen(true);
              } else {
                setRationOpen((prev) => !prev);
              }
            }}
            aria-expanded={rationOpen}
            title="Ration"
            className={`w-full flex items-center rounded-lg text-[13px] font-medium transition-colors ${
              isCollapsed ? 'justify-center p-2.5' : 'justify-between px-3 py-2'
            } ${isRationChildActive ? activeGroupClass : idleLeafClass}`}
          >
            <span className={`flex items-center ${isCollapsed ? '' : 'gap-2.5 min-w-0'}`}>
              <PackageCheck
                className={`w-4 h-4 shrink-0 ${
                  isRationChildActive
                    ? isLight
                      ? 'text-emerald-700'
                      : 'text-emerald-400'
                    : idleIconClass
                }`}
              />
              {!isCollapsed ? <span className="truncate">Ration</span> : null}
            </span>
            {!isCollapsed ? (
              <motion.span
                animate={{ rotate: rationOpen ? 90 : 0 }}
                transition={ACCORDION_TRANSITION}
                className="shrink-0 flex items-center"
              >
                <ChevronRight className={`w-4 h-4 ${chevronClass}`} />
              </motion.span>
            ) : null}
          </button>

          <AnimatePresence initial={false}>
            {!isCollapsed && rationOpen ? (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                transition={ACCORDION_TRANSITION}
                className="overflow-hidden"
              >
                <div className={`ml-3.5 pl-2.5 border-l ${railBorderClass} space-y-1 pt-0.5`}>
                  {(() => {
                    const cardItem = RATION_SUB_ITEMS[0];
                    const CardIcon = cardItem.icon;
                    const isCardActive =
                      activeRoute === 'generate' &&
                      activeTemplateId === cardItem.id;
                    return (
                      <button
                        key={cardItem.id}
                        type="button"
                        onClick={() => handleSelectDoc(cardItem.id)}
                        title={cardItem.label}
                        className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-[12.5px] font-medium transition-colors ${
                          isCardActive ? activeLeafClass : idleLeafClass
                        }`}
                      >
                        <CardIcon
                          className={`w-3.5 h-3.5 shrink-0 ${
                            isCardActive ? activeIconClass : idleIconClass
                          }`}
                        />
                        <span className="truncate">{cardItem.label}</span>
                      </button>
                    );
                  })()}

                  {/* Expandable Ration Certificate Sub-Group: Self / Family & Leave */}
                  <button
                    type="button"
                    onClick={() => setRationCertOpen((prev) => !prev)}
                    aria-expanded={rationCertOpen}
                    title="Ration Certificate"
                    className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-[12.5px] font-medium transition-colors ${
                      isRationCertChildActive ? activeSubGroupClass : idleLeafClass
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <FileCheck2
                        className={`w-3.5 h-3.5 shrink-0 ${
                          isRationCertChildActive
                            ? isLight
                              ? 'text-emerald-700'
                              : 'text-emerald-400'
                            : idleIconClass
                        }`}
                      />
                      <span className="truncate">Ration Certificate</span>
                    </span>
                    <motion.span
                      animate={{ rotate: rationCertOpen ? 90 : 0 }}
                      transition={ACCORDION_TRANSITION}
                      className="shrink-0 flex items-center"
                    >
                      <ChevronRight className={`w-3.5 h-3.5 ${chevronClass}`} />
                    </motion.span>
                  </button>

                  <AnimatePresence initial={false}>
                    {rationCertOpen ? (
                      <motion.div
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={ACCORDION_TRANSITION}
                        className="overflow-hidden"
                      >
                        <div className={`ml-3 pl-2.5 border-l ${railBorderClass} space-y-1 pt-0.5`}>
                          {RATION_CERT_SUB_ITEMS.map((sub) => {
                            const SubIcon = sub.icon;
                            const isSubActive =
                              activeRoute === 'generate' && activeTemplateId === sub.id;
                            return (
                              <button
                                key={sub.id}
                                type="button"
                                onClick={() => handleSelectDoc(sub.id)}
                                title={sub.label}
                                className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-[12px] font-medium transition-colors ${
                                  isSubActive ? activeLeafClass : idleLeafClass
                                }`}
                              >
                                <SubIcon
                                  className={`w-3.5 h-3.5 shrink-0 ${
                                    isSubActive ? activeIconClass : idleIconClass
                                  }`}
                                />
                                <span className="truncate">{sub.label}</span>
                              </button>
                            );
                          })}
                        </div>
                      </motion.div>
                    ) : null}
                  </AnimatePresence>

                  {RATION_SUB_ITEMS.slice(1).map((sub) => {
                    const SubIcon = sub.icon;
                    const isSubActive = activeRoute === 'generate' && activeTemplateId === sub.id;
                    return (
                      <button
                        key={sub.id}
                        type="button"
                        onClick={() => handleSelectDoc(sub.id)}
                        title={sub.label}
                        className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-[12.5px] font-medium transition-colors ${
                          isSubActive ? activeLeafClass : idleLeafClass
                        }`}
                      >
                        <SubIcon
                          className={`w-3.5 h-3.5 shrink-0 ${
                            isSubActive ? activeIconClass : idleIconClass
                          }`}
                        />
                        <span className="truncate">{sub.label}</span>
                      </button>
                    );
                  })}
                </div>
              </motion.div>
            ) : null}
          </AnimatePresence>
        </div>
      </nav>

      {/* FIXED BOTTOM: Lock & Settings */}
      <div
        className={`shrink-0 border-t transition-colors duration-300 ${
          isLight
            ? 'border-slate-200 bg-slate-50/95'
            : 'border-emerald-900/70 bg-[#02160f]'
        }`}
      >
        <div className="p-3 space-y-2">
          {pinEnabled ? (
            <button
              type="button"
              onClick={onLock}
              title="Lock OfficeMate"
              className={`w-full flex items-center rounded-lg text-[13px] font-medium border transition-colors ${
                isCollapsed ? 'justify-center p-2.5' : 'gap-2.5 px-3 py-2'
              } ${
                isLight
                  ? 'text-slate-800 hover:text-slate-950 hover:bg-emerald-50 border-slate-200 bg-white shadow-2xs'
                  : 'text-emerald-100 hover:text-white bg-[#062419] hover:bg-emerald-900/60 border-emerald-800/60'
              }`}
            >
              <Lock
                className={`w-4 h-4 shrink-0 ${
                  isLight ? 'text-emerald-600' : 'text-emerald-400'
                }`}
              />
              {!isCollapsed ? <span>Lock Workspace</span> : null}
            </button>
          ) : null}

          <button
            type="button"
            onClick={() => handleSelect('downloads')}
            title="Downloads"
            className={`w-full flex items-center rounded-lg text-[13px] font-medium border transition-colors whitespace-nowrap ${
              isCollapsed ? 'justify-center p-2.5' : 'gap-2.5 px-3 py-2.5'
            } ${
              activeRoute === 'downloads'
                ? isLight
                  ? 'bg-emerald-600 text-white border-emerald-600 font-semibold shadow-sm'
                  : 'bg-emerald-500 text-slate-950 border-emerald-400 font-semibold shadow-sm'
                : isLight
                  ? 'text-slate-800 bg-white border-slate-200 hover:bg-emerald-50 hover:text-emerald-950 hover:border-emerald-300 shadow-2xs'
                  : 'text-emerald-50 bg-[#062419] border-emerald-800/60 hover:bg-emerald-900/60 hover:text-white hover:border-emerald-700/70'
            }`}
          >
            <Download
              className={`w-4 h-4 shrink-0 ${
                activeRoute === 'downloads'
                  ? activeIconClass
                  : isLight
                    ? 'text-emerald-600'
                    : 'text-emerald-400'
              }`}
            />
            {!isCollapsed ? <span>Downloads</span> : null}
          </button>

          <button
            type="button"
            onClick={() => handleSelect('settings')}
            title="Settings"
            className={`w-full flex items-center rounded-lg text-[13px] font-medium border transition-colors whitespace-nowrap ${
              isCollapsed ? 'justify-center p-2.5' : 'gap-2.5 px-3 py-2.5'
            } ${
              activeRoute === 'settings'
                ? isLight
                  ? 'bg-emerald-600 text-white border-emerald-600 font-semibold shadow-sm'
                  : 'bg-emerald-500 text-slate-950 border-emerald-400 font-semibold shadow-sm'
                : isLight
                  ? 'text-slate-800 bg-white border-slate-200 hover:bg-emerald-50 hover:text-emerald-950 hover:border-emerald-300 shadow-2xs'
                  : 'text-emerald-50 bg-[#062419] border-emerald-800/60 hover:bg-emerald-900/60 hover:text-white hover:border-emerald-700/70'
            }`}
          >
            <Settings
              className={`w-4 h-4 shrink-0 ${
                activeRoute === 'settings'
                  ? activeIconClass
                  : isLight
                    ? 'text-emerald-600'
                    : 'text-emerald-400'
              }`}
            />
            {!isCollapsed ? <span>Settings</span> : null}
          </button>
        </div>

        {currentSession && onLogout ? (
          <div className="px-3 pb-2.5">
            <button
              type="button"
              onClick={onLogout}
              title="Sign Out to Login Portal"
              className={`w-full flex items-center rounded-lg text-[12px] font-medium border transition-colors ${
                isCollapsed ? 'justify-center p-2' : 'justify-between gap-2 px-3 py-2'
              } ${
                isLight
                  ? 'text-slate-700 bg-white border-slate-200 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200'
                  : 'text-emerald-100 bg-[#062419] border-emerald-800/60 hover:bg-emerald-900/60 hover:text-white'
              }`}
            >
              {!isCollapsed ? (
                <span className="truncate text-left">
                  {currentSession.role === 'master'
                    ? 'Master Admin'
                    : `${currentSession.rank} ${currentSession.name}`}{' '}
                  <span className="font-mono opacity-75">({currentSession.bd_no})</span>
                </span>
              ) : null}
              <LogOut
                className={`w-3.5 h-3.5 shrink-0 ${
                  isLight ? 'text-slate-500' : 'text-emerald-400'
                }`}
              />
            </button>
          </div>
        ) : null}

        {!isCollapsed ? (
          <div
            className={`px-4 py-2 border-t flex items-center justify-between text-[11px] font-mono ${
              isLight
                ? 'border-slate-200/90 text-slate-500'
                : 'border-emerald-900/60 text-emerald-400/70'
            }`}
          >
            <span className="truncate">{unitName}</span>
            <span>OfficeMate</span>
          </div>
        ) : null}
      </div>
    </div>
  );

  return (
    <>
      <aside className="no-print hidden lg:block shrink-0 h-screen sticky top-0 z-30">
        {renderContent(collapsed)}
      </aside>

      <AnimatePresence>
        {mobileOpen ? (
          <div className="no-print fixed inset-0 z-50 lg:hidden flex">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={BACKDROP_TRANSITION}
              className="fixed inset-0 bg-black/70 backdrop-blur-[2px]"
              onClick={onCloseMobile}
              aria-hidden="true"
            />
            <motion.div
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ duration: 0.38, ease: SMOOTH_EASE }}
              className="relative z-10 h-full"
            >
              {renderContent(false)}
            </motion.div>
          </div>
        ) : null}
      </AnimatePresence>
    </>
  );
};
