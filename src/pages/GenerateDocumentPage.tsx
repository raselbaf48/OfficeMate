import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BadgeCheck,
  Building2,
  Calendar,
  CalendarRange,
  ChevronUp,
  Eye,
  EyeOff,
  FilePenLine,
  FileText,
  RotateCcw,
  SlidersHorizontal,
  User,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { A4DocumentPreview } from '../components/A4DocumentPreview';
import { ConfirmModal } from '../components/CommonModals';
import { DatePickerField } from '../components/DatePickerModal';
import { PorCombinedEditor } from '../components/PorCombinedEditor';
import {
  DEFAULT_BAF_RANKS_BN,
  DEFAULT_BAF_TRADES,
  DEFAULT_BAF_TRADES_BN,
} from '../data/seedData';
import {
  AppSettings,
  GeneratedDocument,
  PageSettings,
  Person,
  Signer,
  Template,
  TemplateField,
} from '../types/models';
import {
  buildDocumentFilename,
  exportHtmlItemsToPdf,
  exportSingleDocx,
} from '../utils/exporters';
import {
  computeAutoFields,
  formatBanglaDate,
  formatBanglaMonthYear,
  formatDateByPattern,
  fromBanglaDigits,
  toBanglaDigits,
  isJcoOrAboveRank,
  parseFlexibleDate,
  renderTemplateBody,
  validateFieldValues,
} from '../utils/placeholderEngine';
import {
  applyBanglaPhoneticChange,
  filterEnglishOnlyInput,
  filterNumericOnlyInput,
  getMonthDropdownOptions,
  getRunningMonthLabel,
  normalizeMonthLabel,
} from '../utils/bengaliPhonetic';
import { PANEL_TRANSITION, SMOOTH_EASE } from '../utils/motionConfig';
import {
  DEFAULT_POR_COMBINED_DATA,
  EMPTY_POR_COMBINED_DATA,
  PorCombinedData,
  parsePorCombinedData,
  sortBySeniority,
} from '../utils/porCombinedRenderer';
import {
  AirmanUpsertPayload,
  buildAirmanAutofillPatch,
  extractAirmanFromTemplateValues,
  findPersonByBdNo,
  formatBdNoForInput,
  isAirmanBdField,
  isAirmanCoreField,
  isAirmanNameField,
  normalizeBdNo,
} from '../utils/airmenDatabase';
import { getScopedStorageKey } from '../utils/userScopedStorage';

const CLERK_MEMORY_KEY = 'officemate_clerk_memory_v1';
const CYCLE_MEMORY_KEY = 'officemate_cycle_start_memory_v1';
const STATEMENT_MEMORY_KEY = 'officemate_statement_memory_v1';
const TPL_MEMORY_KEY = 'officemate_tpl_memory_v1';

const CLERK_KEYS = new Set(['clerk_bd_no', 'clerk_rank', 'clerk_name', 'unit']);
const CYCLE_KEYS = new Set(['cycle_start', 'cycle_end']);
const LEAVE_KEYS = new Set(['leave_from', 'leave_to', 'due_wef']);
const APPLICANT_KEYS = new Set(['bd_no', 'rank', 'name']);

const ST_UNIT_KEYS = new Set(['unit_line1', 'unit_line2', 'phone_line', 'date_bn']);
const ST_PERSON_KEYS = new Set([
  'statement_title_for',
  'bd_no_bn',
  'rank_bn',
  'name_bn',
  'trade_bn',
  'to_name_bn',
  'to_rank_bn',
  'to_designation_bn',
  'to_unit_bn',
]);
const ST_BODY_KEYS = new Set(['statement_para1', 'statement_para2']);
const ST_MEMORY_KEYS = new Set([
  'unit_line1',
  'unit_line2',
  'phone_line',
  'date_bn',
  'to_name_bn',
  'to_rank_bn',
  'to_designation_bn',
  'to_unit_bn',
]);

const STRENGTH_NIL_KEYS = new Set([
  'cnt_self',
  'cnt_wife',
  'cnt_o12',
  'cnt_u12',
  'cnt_u03',
  'batman_cnt',
]);

const STRICT_NUMERIC_FIELD_KEYS = new Set([
  'bd_no',
  'bd_no_bn',
  'clerk_bd_no',
  'signer_mobile',
  'mobile_bn',
  'leave_mobile',
  'total_days',
  'from_hours',
  'to_hours',
  'from_yr',
  'to_yr',
  'cnt_total',
  'entitled_days_bn',
  'prev_annual_days',
  'prev_casual_days',
  'travel_self',
  'travel_wife',
  'travel_child_o12',
  'travel_child_u12',
  'driver_age_bn',
  'age_years_bn',
  'age_months_bn',
  'age_days_bn',
  'prev_child1_age',
  'prev_child2_age',
  'bprev_age_bn',
  'bprev_c1_age',
  'bprev_c2_age',
  'bprev_c3_age',
  'nid_birth_bn',
  'prev_spouse_nid_bn',
  'bride_nid_bn',
  'bprev_nid_bn',
  'serial_no',
  'page_no',
]);

const ENGLISH_ONLY_OVERRIDE_KEYS = new Set([
  'name_en',
  'rank_en',
  'leave_care_of',
  'leave_vill',
  'leave_po',
  'leave_ps',
  'leave_dist',
  'leave_mobile',
  'cert_duties',
]);

type InputSectionKey = string;

interface SectionConfig {
  id: string;
  title: string;
  keys: Set<string>;
  icon: 'building' | 'user' | 'file' | 'badge' | 'calendar' | 'range';
  subtitle: (vals: Record<string, string>, fields: TemplateField[]) => string;
}

const TEMPLATE_SUBTITLES: Record<string, string> = {
  'tpl-por': 'Personnel Occurrence Reports · BAF : Airmen (HRA Allowance & Marriage)',
  'tpl-por-combined': 'Combined POR · Multi-Page Personnel Occurrence Reports (TJRA, MLR, Rec Allce, HRA, Leave, L/M/N/W)',
  'tpl-jsi-8-80': 'JSI-8/80 · Official Format (Arial 12pt / SutonnyMJ 14pt)',
  'tpl-statement-bn': 'Bangla Official Statement · গোপনীয় · SutonnyMJ 14pt',
  'tpl-baf-295': 'BAF Form 295 (1978) · 2-Page Leave / Pass Counterfoil & Address',
  'tpl-baf-10096': 'বিএএফ ফরম-১০০৯৬ · Official Leave Application (SutonnyMJ)',
  'tpl-td-cert-bn': 'প্রত্যয়ন পত্র · অস্থায়ী কর্তব্য (Temporary Duty Certificate)',
  'tpl-vehicle-pass-bn': 'গাড়ীর পাশের জন্য আবেদন পত্র · BAF Base ZHR (SutonnyMJ)',
  'tpl-ration-card': 'Pre-Payment Service Ration Form · Family Particulars & BRO/POR',
  'tpl-ration-cert': 'Ration Certificate (Self / Family) · Monthly Ration & Strength Breakdown (Arial 12pt)',
  'tpl-ration-cert-leave': 'Ration Certificate (Leave) · Leave Certificate for Ration (BAF ZHR · Arial 12pt)',
  'tpl-auth-chit': 'Authorization Chit · Representative Ration Draw Authorization (Arial 12pt)',
  'tpl-ration-fuel': 'For Fuel · Residence No-Gas Facility Declaration (Arial 12pt)',
  'tpl-baf-10097': 'BAF F-10097 · General Application – Airmen (Living Out)',
  'tpl-living-out-bn': 'বহির্বাসের আবেদনপত্র · নিজ ব্যবস্থায় স্ব-পরিবারে অস্থায়ী বহির্বাস',
  'tpl-baf-10097-marriage': 'BAF F-10097 · General Application – Airmen (Marriage)',
  'tpl-marriage-form-bn': "ক্রোড়পত্র ‘ক’ · বিবাহের অনুমতি প্রদানের আবেদন পত্র (২ পাতা)",
};

function readStoredJsonMap(key: string): Record<string, string> {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function readStoredClerkMemory(): Record<string, string> {
  return readStoredJsonMap(getScopedStorageKey(CLERK_MEMORY_KEY));
}

function writeStoredClerkMemory(values: Record<string, string>): void {
  try {
    const payload = {
      clerk_bd_no: values.clerk_bd_no ?? '',
      clerk_rank: values.clerk_rank ?? '',
      clerk_name: values.clerk_name ?? '',
      unit: values.unit ?? '',
    };
    localStorage.setItem(getScopedStorageKey(CLERK_MEMORY_KEY), JSON.stringify(payload));
  } catch {
    // ignore storage quota errors
  }
}

function readStoredStatementMemory(): Record<string, string> {
  return readStoredJsonMap(getScopedStorageKey(STATEMENT_MEMORY_KEY));
}

function writeStoredStatementMemory(values: Record<string, string>): void {
  try {
    const payload: Record<string, string> = {};
    ST_MEMORY_KEYS.forEach((k) => {
      if (values[k] !== undefined) {
        payload[k] = values[k];
      }
    });
    localStorage.setItem(getScopedStorageKey(STATEMENT_MEMORY_KEY), JSON.stringify(payload));
  } catch {
    // ignore storage quota errors
  }
}

function readStoredCycleStart(): string {
  try {
    return localStorage.getItem(getScopedStorageKey(CYCLE_MEMORY_KEY)) || '';
  } catch {
    return '';
  }
}

function writeStoredCycleStart(val: string): void {
  try {
    if (val) localStorage.setItem(getScopedStorageKey(CYCLE_MEMORY_KEY), val);
  } catch {
    // ignore
  }
}

function readAllTemplateMemory(): Record<string, Record<string, string>> {
  try {
    const raw = localStorage.getItem(getScopedStorageKey(TPL_MEMORY_KEY));
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function readStoredTemplateMemory(templateId: string): Record<string, string> {
  const all = readAllTemplateMemory();
  const entry = all[templateId];
  return entry && typeof entry === 'object' ? entry : {};
}

function writeStoredTemplateMemory(templateId: string, values: Record<string, string>): void {
  try {
    const all = readAllTemplateMemory();
    all[templateId] = { ...values };
    localStorage.setItem(getScopedStorageKey(TPL_MEMORY_KEY), JSON.stringify(all));
  } catch {
    // ignore storage quota errors
  }
}

interface GenerateDocumentPageProps {
  templates: Template[];
  personnel: Person[];
  signers: Signer[];
  settings: AppSettings;
  selectedTemplateId: string | null;
  initialValues?: Record<string, string> | null;
  initialPersonId?: string;
  initialActiveSection?: string | null;
  onActiveSectionChange?: (sec: string) => void;
  // Sidebar POR → Airmen focus: 'leave' shows only the 'K' Leave section,
  // 'marriage' only the 'L' Marriage entries; null = full Combined POR.
  porFocus?: 'leave' | 'marriage' | null;
  onSelectTemplateId: (id: string) => void;
  exportTriggerRef?: React.MutableRefObject<((kind: 'pdf' | 'docx') => void) | null>;
  onExportingChange?: (kind: 'pdf' | 'docx' | null) => void;
  onSaveToHistory: (doc: GeneratedDocument) => Promise<void>;
  onSaveSettings?: (s: AppSettings) => Promise<void>;
  onUpsertAirman?: (entry: AirmanUpsertPayload) => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', msg: string) => void;
}

export const GenerateDocumentPage: React.FC<GenerateDocumentPageProps> = ({
  templates,
  personnel,
  signers,
  settings,
  selectedTemplateId,
  initialValues,
  initialPersonId,
  initialActiveSection,
  onActiveSectionChange,
  porFocus,
  exportTriggerRef,
  onExportingChange,
  onSaveToHistory,
  onSaveSettings,
  onUpsertAirman,
  onNotify,
}) => {
  const activeTemplate = useMemo(
    () => templates.find((t) => t.id === selectedTemplateId) ?? templates[0] ?? null,
    [templates, selectedTemplateId],
  );

  const isStatement = activeTemplate?.id === 'tpl-statement-bn';
  const isBanglaTemplate = activeTemplate?.pageSettings.fontFamily === 'SutonnyMJ';

  const [rawValues, setRawValues] = useState<Record<string, string>>({});
  const previewContainerRef = useRef<HTMLDivElement | null>(null);
  const previewInnerRef = useRef<HTMLDivElement | null>(null);
  const [previewContainerWidth, setPreviewContainerWidth] = useState(0);
  const [previewNaturalHeight, setPreviewNaturalHeight] = useState(0);
  const [pageSetupOpen, setPageSetupOpen] = useState(false);
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  const [pageOverrides, setPageOverrides] = useState<Record<string, Partial<PageSettings>>>({});
  const [formExpanded, setFormExpanded] = useState(false);
  const [activeSection, setActiveSection] = useState<InputSectionKey>(
    initialActiveSection || 'applicant',
  );
  const resumeSectionRef = useRef<string | null | undefined>(initialActiveSection);
  const onActiveSectionChangeRef = useRef(onActiveSectionChange);
  onActiveSectionChangeRef.current = onActiveSectionChange;
  const [showErrors, setShowErrors] = useState(false);
  const [pendingAction, setPendingAction] = useState<'docx' | 'pdf' | null>(null);
  const [customTradeFieldKey, setCustomTradeFieldKey] = useState<string | null>(null);
  const [customTradeDraft, setCustomTradeDraft] = useState('');
  const [bnInputLang, setBnInputLang] = useState<'bn' | 'en'>('bn');
  const userEditedAirmanRef = useRef(false);
  const bdChangedUnconfirmedRef = useRef(false);
  const bdInputFocusedRef = useRef(false);
  const sortedPersonnel = useMemo(() => sortBySeniority(personnel), [personnel]);

  useEffect(() => {
    const el = previewContainerRef.current;
    if (!el) return;
    const updateWidth = () => {
      setPreviewContainerWidth(el.clientWidth);
    };
    updateWidth();
    const observer = new ResizeObserver(updateWidth);
    observer.observe(el);
    return () => observer.disconnect();
  }, [activeTemplate?.id]);

  const effectivePageSettings: PageSettings = useMemo(() => {
    if (!activeTemplate) {
      return {
        size: 'A4',
        orientation: 'portrait',
        margins: { top: 25.4, right: 25.4, bottom: 25.4, left: 25.4 },
        fontFamily: 'Arial',
        fontSize: 12,
        lineHeight: 1.45,
        headerText: '',
        footerText: '',
        showSignatureBlock: false,
        showCountersigned: false,
      };
    }
    const ov = pageOverrides[activeTemplate.id];
    if (!ov) return activeTemplate.pageSettings;
    return {
      ...activeTemplate.pageSettings,
      ...ov,
      margins: {
        ...activeTemplate.pageSettings.margins,
        ...(ov.margins ?? {}),
      },
    };
  }, [activeTemplate, pageOverrides]);

  const paperWidthPx = (effectivePageSettings.size === 'Legal' ? 215.9 : 210) * (96 / 25.4);
  const fitZoom = useMemo(() => {
    if (previewContainerWidth <= 0) return 0.85;
    const horizontalPad = previewContainerWidth < 640 ? 10 : 28;
    const available = Math.max(220, previewContainerWidth - horizontalPad);
    const ratio = Math.floor((available / paperWidthPx) * 1000) / 1000;
    return Math.min(1.0, Math.max(0.32, ratio));
  }, [previewContainerWidth, paperWidthPx]);

  // User zoom on top of the auto-fit zoom (1 = fit to width). No zoom
  // buttons: mouse wheel zooms toward the cursor, touch pinch zooms
  // toward the fingers, and a one-finger/mouse drag pans.
  const [previewZoom, setPreviewZoom] = useState(1);
  const previewZoomRef = useRef(1);
  previewZoomRef.current = previewZoom;
  const effectiveZoom = fitZoom * previewZoom;

  const updateActivePageOverride = (patch: Partial<PageSettings>) => {
    if (!activeTemplate) return;
    setPageOverrides((prev) => {
      const curr = prev[activeTemplate.id] ?? {};
      return {
        ...prev,
        [activeTemplate.id]: {
          ...curr,
          ...patch,
          margins: patch.margins
            ? {
                ...activeTemplate.pageSettings.margins,
                ...(curr.margins ?? {}),
                ...patch.margins,
              }
            : curr.margins,
        },
      };
    });
  };

  const resetActivePageOverride = () => {
    if (!activeTemplate) return;
    setPageOverrides((prev) => {
      const next = { ...prev };
      delete next[activeTemplate.id];
      return next;
    });
  };

  const getDefaultSectionForTemplate = (tplId: string | undefined): string => {
    switch (tplId) {
      case 'tpl-por':
        return 'por_header';
      case 'tpl-por-combined':
        return 'porc_header';
      case 'tpl-statement-bn':
        return 'st_body';
      case 'tpl-baf-295':
        return 'b295_airman';
      case 'tpl-baf-10096':
        return 'b10096_person';
      case 'tpl-td-cert-bn':
        return 'td_person';
      case 'tpl-vehicle-pass-bn':
        return 'vp_applicant';
      case 'tpl-ration-card':
        return 'rc_applicant';
      case 'tpl-ration-cert':
        return 'rcert_person';
      case 'tpl-ration-cert-leave':
        return 'rcert_leave_por';
      case 'tpl-auth-chit':
        return 'achit_person';
      case 'tpl-ration-fuel':
        return 'rfuel_addr';
      case 'tpl-baf-10097':
        return 'g10097_person';
      case 'tpl-living-out-bn':
        return 'lo_person';
      case 'tpl-baf-10097-marriage':
        return 'gm97_person';
      case 'tpl-marriage-form-bn':
        return 'mf_airman';
      default:
        return 'applicant';
    }
  };

  useEffect(() => {
    if (!activeTemplate) return;
    const savedClerk = readStoredClerkMemory();
    const savedCycleStart = readStoredCycleStart();
    const savedStatement = readStoredStatementMemory();
    const savedTemplate = readStoredTemplateMemory(activeTemplate.id);
    const defaults: Record<string, string> = {};

    const runningMonth = getRunningMonthLabel();
    for (const f of activeTemplate.fields) {
      if (f.key === 'month_label') {
        const normSaved = normalizeMonthLabel(savedTemplate[f.key]);
        const isLegacySeed = savedTemplate[f.key] === 'Nov’26' || savedTemplate[f.key] === "Nov'26";
        defaults[f.key] = normSaved && !isLegacySeed ? normSaved : runningMonth;
      } else if (activeTemplate.id === 'tpl-ration-cert' && STRENGTH_NIL_KEYS.has(f.key)) {
        const savedStrength = (savedTemplate[f.key] ?? '').trim();
        defaults[f.key] = savedStrength || (f.defaultValue || 'Nil');
      } else if (f.key === 'cycle_start') {
        const candidate = savedCycleStart || f.defaultValue || '01 Jul 26';
        const parsed = parseFlexibleDate(candidate);
        const yr = parsed ? parsed.getFullYear() : 2026;
        defaults[f.key] = formatDateByPattern(new Date(yr, 6, 1), settings.dateFormat);
      } else if (activeTemplate.id === 'tpl-statement-bn' && ST_MEMORY_KEYS.has(f.key)) {
        const isOptionalToField = f.key.startsWith('to_');
        defaults[f.key] = isOptionalToField
          ? savedStatement[f.key] !== undefined
            ? savedStatement[f.key]
            : f.defaultValue || ''
          : savedStatement[f.key] !== undefined && savedStatement[f.key] !== ''
            ? savedStatement[f.key]
            : f.defaultValue || '';
      } else if (activeTemplate.id === 'tpl-jsi-8-80' && CLERK_KEYS.has(f.key)) {
        if (savedClerk[f.key] !== undefined && savedClerk[f.key] !== '') {
          defaults[f.key] = savedClerk[f.key];
        } else if (f.type === 'signer' && f.signerRole && f.signerProperty) {
          const signer =
            signers.find((s) => s.role === f.signerRole && s.isDefault) ??
            signers.find((s) => s.role === f.signerRole);
          defaults[f.key] = signer ? signer[f.signerProperty] : f.defaultValue;
        } else if (f.key === 'unit' && !f.defaultValue) {
          defaults[f.key] = settings.defaultUnit;
        } else {
          defaults[f.key] = f.defaultValue || '';
        }
      } else if (savedTemplate[f.key] !== undefined && savedTemplate[f.key] !== '') {
        const isMonYrBn =
          (activeTemplate.id === 'tpl-living-out-bn' ||
            activeTemplate.id === 'tpl-baf-10097' ||
            activeTemplate.id === 'tpl-baf-10097-marriage') &&
          f.key === 'date_bn';
        const storedVal =
          activeTemplate.id === 'tpl-living-out-bn' && f.key === 'closing_para_bn'
            ? savedTemplate[f.key].replace(/উল্লেখিত/g, 'উল্লিখিত')
            : savedTemplate[f.key];
        defaults[f.key] =
          f.type === 'date' && f.key.endsWith('_bn')
            ? isMonYrBn
              ? formatBanglaMonthYear(storedVal)
              : formatBanglaDate(storedVal)
            : storedVal;
      } else if (f.type === 'signer' && f.signerRole && f.signerProperty) {
        const signer =
          signers.find((s) => s.role === f.signerRole && s.isDefault) ??
          signers.find((s) => s.role === f.signerRole);
        defaults[f.key] = signer ? signer[f.signerProperty] : f.defaultValue;
      } else if (f.key === 'unit' && !f.defaultValue) {
        defaults[f.key] = settings.defaultUnit;
      } else {
        defaults[f.key] = f.defaultValue || '';
      }
    }

    if (initialValues) {
      Object.assign(defaults, initialValues);
    }
    setRawValues(defaults);
    const restoredSec = resumeSectionRef.current;
    resumeSectionRef.current = undefined;
    setActiveSection(restoredSec || getDefaultSectionForTemplate(activeTemplate.id));
    setShowErrors(false);
    setPreviewZoom(1);
    setCustomTradeFieldKey(null);
    setCustomTradeDraft('');
    setBnInputLang('bn');
    userEditedAirmanRef.current = false;
    bdChangedUnconfirmedRef.current = false;
    bdInputFocusedRef.current = false;
  }, [activeTemplate?.id, initialValues, initialPersonId]);

  useEffect(() => {
    onActiveSectionChangeRef.current?.(activeSection);
  }, [activeSection]);

  // Sidebar POR → Airmen focus modes: jump to the focused section and
  // keep the form open while a focus is active (the section tab row is
  // filtered down to just that section below).
  useEffect(() => {
    if (!porFocus || activeTemplate?.id !== 'tpl-por-combined') return;
    setActiveSection(porFocus === 'leave' ? 'porc_leave' : 'porc_occurrences');
    setFormExpanded(true);
  }, [porFocus, activeTemplate?.id]);

  useEffect(() => {
    if (!activeTemplate || activeTemplate.id === 'tpl-por-combined' || !onUpsertAirman) return;
    if (!userEditedAirmanRef.current || bdChangedUnconfirmedRef.current || bdInputFocusedRef.current) {
      return;
    }
    const payload = extractAirmanFromTemplateValues(activeTemplate, rawValues);
    if (!payload) return;
    // Ration Certificate: the Mobile No entered under the signature (Self)
    // becomes the member's Contact No in the Member Database.
    if (activeTemplate.id === 'tpl-ration-cert') {
      const mobile = (rawValues.signer_mobile || '').replace(/[^0-9]/g, '');
      if (mobile.length >= 6) {
        payload.phone = (rawValues.signer_mobile || '').trim();
      }
    }
    const timer = window.setTimeout(() => {
      void onUpsertAirman(payload);
    }, 550);
    return () => window.clearTimeout(timer);
  }, [rawValues, activeTemplate, onUpsertAirman]);

  const updateFieldValue = (key: string, val: string) => {
    const targetField = activeTemplate?.fields.find((f) => f.key === key);
    const isPorCombined = activeTemplate?.id === 'tpl-por-combined';

    setRawValues((prev) => {
      const next = { ...prev, [key]: val };
      if (targetField && activeTemplate && !isPorCombined) {
        if (isAirmanBdField(targetField)) {
          const matched = findPersonByBdNo(personnel, val);
          if (matched) {
            const patch = buildAirmanAutofillPatch(activeTemplate, next, matched, settings);
            Object.assign(next, patch);
            bdChangedUnconfirmedRef.current = false;
            userEditedAirmanRef.current = true;
          } else {
            const prevNorm = normalizeBdNo(prev[key] ?? '');
            const nextNorm = normalizeBdNo(val);
            if (prevNorm && prevNorm !== nextNorm) {
              bdChangedUnconfirmedRef.current = true;
            } else if (!prevNorm && nextNorm.length >= 4) {
              userEditedAirmanRef.current = true;
            }
          }
        } else if (isAirmanNameField(targetField)) {
          bdChangedUnconfirmedRef.current = false;
          userEditedAirmanRef.current = true;
        } else if (isAirmanCoreField(targetField, activeTemplate.id)) {
          userEditedAirmanRef.current = true;
        }
      }
      if (
        activeTemplate?.id === 'tpl-baf-10096' &&
        (key === 'leave_from_bn' || key === 'leave_to_bn' || key === 'total_days_bn')
      ) {
        // From / To / Total Days: any two fill the third.
        const dFrom = parseFlexibleDate(next.leave_from_bn ?? '');
        const dTo = parseFlexibleDate(next.leave_to_bn ?? '');
        const daysNum = Number.parseInt(fromBanglaDigits(next.total_days_bn ?? ''), 10);
        const hasDays = !Number.isNaN(daysNum) && daysNum >= 1;
        if (key === 'total_days_bn') {
          if (dFrom && hasDays) {
            next.leave_to_bn = formatBanglaDate(
              new Date(dFrom.getFullYear(), dFrom.getMonth(), dFrom.getDate() + (daysNum - 1)),
            );
          } else if (dTo && hasDays) {
            next.leave_from_bn = formatBanglaDate(
              new Date(dTo.getFullYear(), dTo.getMonth(), dTo.getDate() - (daysNum - 1)),
            );
          }
        } else if (dFrom && dTo) {
          const days = Math.round((dTo.getTime() - dFrom.getTime()) / 86400000) + 1;
          next.total_days_bn = days > 0 ? toBanglaDigits(String(days)) : '';
        } else if (key === 'leave_from_bn' && !val) {
          next.leave_to_bn = '';
        } else if (dFrom && hasDays && key === 'leave_from_bn') {
          next.leave_to_bn = formatBanglaDate(
            new Date(dFrom.getFullYear(), dFrom.getMonth(), dFrom.getDate() + (daysNum - 1)),
          );
        } else if (dTo && hasDays && key === 'leave_to_bn') {
          next.leave_from_bn = formatBanglaDate(
            new Date(dTo.getFullYear(), dTo.getMonth(), dTo.getDate() - (daysNum - 1)),
          );
        }
      }
      if (
        activeTemplate?.id === 'tpl-marriage-form-bn' &&
        (key === 'dob_bn' || key === 'app_date_bn')
      ) {
        const dobDate = parseFlexibleDate(next.dob_bn ?? '');
        const refDate = parseFlexibleDate(next.app_date_bn ?? '') ?? new Date();
        if (dobDate && refDate >= dobDate) {
          let years = refDate.getFullYear() - dobDate.getFullYear();
          let months = refDate.getMonth() - dobDate.getMonth();
          let days = refDate.getDate() - dobDate.getDate();
          if (days < 0) {
            const prevMonthDays = new Date(refDate.getFullYear(), refDate.getMonth(), 0).getDate();
            days += prevMonthDays;
            months -= 1;
          }
          if (months < 0) {
            months += 12;
            years -= 1;
          }
          const bnDigits = (n: number) =>
            String(Math.max(0, n))
              .padStart(2, '0')
              .replace(/\d/g, (d) => ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'][Number(d)] ?? d);
          next.age_years_bn = bnDigits(years);
          next.age_months_bn = bnDigits(months);
          next.age_days_bn = bnDigits(days);
        }
      }
      if (
        activeTemplate?.id === 'tpl-ration-cert-leave' &&
        (key === 'leave_from' || key === 'leave_to' || key === 'total_days')
      ) {
        // From / To / Total Days: any two fill the third.
        const dFrom = parseFlexibleDate(next.leave_from ?? '');
        const dTo = parseFlexibleDate(next.leave_to ?? '');
        const daysNum = Number.parseInt((next.total_days ?? '').trim(), 10);
        const hasDays = !Number.isNaN(daysNum) && daysNum >= 1;
        if (key === 'total_days') {
          if (dFrom && hasDays) {
            next.leave_to = formatDateByPattern(
              new Date(dFrom.getFullYear(), dFrom.getMonth(), dFrom.getDate() + (daysNum - 1)),
              settings.dateFormat,
            );
          } else if (dTo && hasDays) {
            next.leave_from = formatDateByPattern(
              new Date(dTo.getFullYear(), dTo.getMonth(), dTo.getDate() - (daysNum - 1)),
              settings.dateFormat,
            );
          }
        } else if (dFrom && dTo) {
          const diffMs = dTo.getTime() - dFrom.getTime();
          const days = Math.round(diffMs / (1000 * 60 * 60 * 24)) + 1;
          next.total_days = days > 0 ? String(days).padStart(2, '0') : '';
        } else if (!val) {
          next.total_days = '';
        } else if (dFrom && hasDays && key === 'leave_from') {
          next.leave_to = formatDateByPattern(
            new Date(dFrom.getFullYear(), dFrom.getMonth(), dFrom.getDate() + (daysNum - 1)),
            settings.dateFormat,
          );
        } else if (dTo && hasDays && key === 'leave_to') {
          next.leave_from = formatDateByPattern(
            new Date(dTo.getFullYear(), dTo.getMonth(), dTo.getDate() - (daysNum - 1)),
            settings.dateFormat,
          );
        }
      }
      if (CLERK_KEYS.has(key)) {
        writeStoredClerkMemory(next);
      }
      if (key === 'cycle_start') {
        writeStoredCycleStart(val);
      }
      if (isStatement && ST_MEMORY_KEYS.has(key)) {
        writeStoredStatementMemory(next);
      }
      if (activeTemplate) {
        writeStoredTemplateMemory(activeTemplate.id, next);
      }
      return next;
    });
  };

  const setCycleStartYear = (year: number) => {
    const formatted = formatDateByPattern(new Date(year, 6, 1), settings.dateFormat);
    updateFieldValue('cycle_start', formatted);
  };

  const computedValues = useMemo(() => {
    if (!activeTemplate) return {};
    return computeAutoFields(activeTemplate.fields, rawValues, settings.dateFormat);
  }, [activeTemplate, rawValues, settings.dateFormat]);

  const validationErrors = useMemo(() => {
    if (!activeTemplate) return {};
    return validateFieldValues(activeTemplate.fields, computedValues);
  }, [activeTemplate, computedValues]);

  // In a POR focus view (Leave / Marriage), the preview and exports are
  // rendered from a filtered copy of the data — only the parts that
  // belong to that view — while the stored values keep everything.
  const effectiveValues = useMemo(() => {
    if (!porFocus || activeTemplate?.id !== 'tpl-por-combined') return computedValues;
    const data = parsePorCombinedData(computedValues.por_combined_json, computedValues);
    const filtered: PorCombinedData =
      porFocus === 'leave'
        ? { ...data, hra_enabled: false, occurrences_enabled: false }
        : {
            ...data,
            leave_enabled: false,
            tjra_enabled: false,
            mlr_auth_enabled: false,
            mlr_cont_enabled: false,
            rec_allce_enabled: false,
            child_enabled: false,
            name_change_enabled: false,
            punishment_enabled: false,
          };
    return { ...computedValues, por_combined_json: JSON.stringify(filtered) };
  }, [computedValues, porFocus, activeTemplate?.id]);

  const rendered = useMemo(() => {
    if (!activeTemplate) return { html: '', unfilledKeys: [] };
    return renderTemplateBody(activeTemplate, effectiveValues, settings.dateFormat, {
      highlightUnfilled: false,
      blankDotted: true,
    });
  }, [activeTemplate, effectiveValues, settings.dateFormat]);

  const renderedClean = useMemo(() => {
    if (!activeTemplate) return { html: '', unfilledKeys: [] };
    return renderTemplateBody(activeTemplate, effectiveValues, settings.dateFormat, {
      highlightUnfilled: false,
      blankDotted: true,
    });
  }, [activeTemplate, effectiveValues, settings.dateFormat]);

  useEffect(() => {
    const el = previewInnerRef.current;
    if (!el) return;
    const updateHeight = () => {
      setPreviewNaturalHeight(el.offsetHeight);
    };
    updateHeight();
    const observer = new ResizeObserver(updateHeight);
    observer.observe(el);
    return () => observer.disconnect();
  }, [activeTemplate?.id, rendered.html, effectivePageSettings]);

  // Gesture zoom for the preview: wheel zooms toward the cursor,
  // two-finger pinch zooms toward the midpoint, one-pointer drag pans.
  // The container scrolls horizontally; vertical movement rides the
  // window scroll because the preview grows with the page.
  useEffect(() => {
    const container = previewContainerRef.current;
    if (!container) return;

    const applyZoom = (factor: number, clientX: number, clientY: number) => {
      const current = previewZoomRef.current;
      const next = Math.min(3, Math.max(0.4, current * factor));
      const applied = next / current;
      if (applied === 1) return;
      const rect = container.getBoundingClientRect();
      const px = clientX - rect.left;
      const targetLeft = (container.scrollLeft + px) * applied - px;
      let deltaY = 0;
      const inner = previewInnerRef.current;
      if (inner) {
        const innerRect = inner.getBoundingClientRect();
        const cy = clientY - innerRect.top;
        deltaY = cy * (applied - 1);
      }
      previewZoomRef.current = next;
      setPreviewZoom(next);
      // Apply the scroll anchoring after the zoomed layout is in place,
      // so the browser does not clamp it against the old content size.
      requestAnimationFrame(() => {
        container.scrollLeft = targetLeft;
        if (deltaY !== 0) window.scrollBy(0, deltaY);
      });
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      applyZoom(e.deltaY < 0 ? 1.1 : 1 / 1.1, e.clientX, e.clientY);
    };
    container.addEventListener('wheel', onWheel, { passive: false });

    const pointers = new Map<number, { x: number; y: number }>();
    let lastPinchDist = 0;
    let panStart: { x: number; y: number; sl: number; wy: number } | null = null;

    const onDown = (e: PointerEvent) => {
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      try {
        container.setPointerCapture(e.pointerId);
      } catch {
        /* noop */
      }
      if (pointers.size === 2) {
        const [p1, p2] = [...pointers.values()];
        lastPinchDist = Math.hypot(p1.x - p2.x, p1.y - p2.y);
        panStart = null;
      } else if (pointers.size === 1) {
        panStart = {
          x: e.clientX,
          y: e.clientY,
          sl: container.scrollLeft,
          wy: window.scrollY,
        };
      }
    };
    const onMove = (e: PointerEvent) => {
      if (!pointers.has(e.pointerId)) return;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 2 && lastPinchDist > 0) {
        const [p1, p2] = [...pointers.values()];
        const dist = Math.hypot(p1.x - p2.x, p1.y - p2.y);
        if (dist > 0) {
          applyZoom(
            dist / lastPinchDist,
            (p1.x + p2.x) / 2,
            (p1.y + p2.y) / 2,
          );
          lastPinchDist = dist;
        }
      } else if (pointers.size === 1 && panStart) {
        container.scrollLeft = panStart.sl - (e.clientX - panStart.x);
        window.scrollTo(0, panStart.wy - (e.clientY - panStart.y));
      }
    };
    const onUp = (e: PointerEvent) => {
      pointers.delete(e.pointerId);
      if (pointers.size < 2) lastPinchDist = 0;
      if (pointers.size === 0) panStart = null;
    };
    container.addEventListener('pointerdown', onDown);
    container.addEventListener('pointermove', onMove);
    container.addEventListener('pointerup', onUp);
    container.addEventListener('pointercancel', onUp);
    return () => {
      container.removeEventListener('wheel', onWheel);
      container.removeEventListener('pointerdown', onDown);
      container.removeEventListener('pointermove', onMove);
      container.removeEventListener('pointerup', onUp);
      container.removeEventListener('pointercancel', onUp);
    };
  }, [activeTemplate?.id]);

  const buildHistoryRecord = (): GeneratedDocument | null => {
    if (!activeTemplate) return null;
    const now = new Date().toISOString();
    return {
      id: `doc-${Date.now()}`,
      templateId: activeTemplate.id,
      templateName: activeTemplate.name,
      category: activeTemplate.category,
      personId: initialPersonId || undefined,
      personSummary: {
        bd_no: computedValues.bd_no ?? computedValues.bd_no_bn ?? '',
        rank: computedValues.rank ?? computedValues.rank_bn ?? '',
        name: computedValues.name ?? computedValues.name_bn ?? '',
      },
      values: { ...computedValues },
      renderedHtml: renderedClean.html,
      createdAt: now,
      updatedAt: now,
    };
  };

  const executeExport = async (kind: 'docx' | 'pdf') => {
    if (!activeTemplate) return;
    setPendingAction(null);

    onExportingChange?.(kind);
    try {
      const filename = buildDocumentFilename(
        activeTemplate.name,
        computedValues,
        kind,
      );
      const exportTemplate: Template = {
        ...activeTemplate,
        pageSettings: effectivePageSettings,
      };
      if (kind === 'docx') {
        await exportSingleDocx(exportTemplate, renderedClean.html, filename);
        onNotify('success', `Exported ${filename}`);
      } else {
        await exportHtmlItemsToPdf(exportTemplate, [renderedClean.html], filename);
        onNotify('success', `Exported ${filename}`);
      }
      const rec = buildHistoryRecord();
      if (rec) await onSaveToHistory(rec);
      if (
        onUpsertAirman &&
        activeTemplate.id !== 'tpl-por-combined' &&
        !bdChangedUnconfirmedRef.current
      ) {
        const airmanPayload = extractAirmanFromTemplateValues(activeTemplate, computedValues);
        if (airmanPayload) {
          await onUpsertAirman(airmanPayload);
        }
      }
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Export failed. Please try again.',
      );
    } finally {
      onExportingChange?.(null);
    }
  };

  const requestAction = (kind: 'docx' | 'pdf') => {
    setShowErrors(true);
    if (Object.keys(validationErrors).length > 0) {
      setFormExpanded(true);
      const firstErrKey = Object.keys(validationErrors)[0];
      const matchedCfg = sectionConfigs.find((c) => c.keys.has(firstErrKey));
      if (matchedCfg) setActiveSection(matchedCfg.id);
    }
    void executeExport(kind);
  };

  if (exportTriggerRef) {
    exportTriggerRef.current = requestAction;
  }

  if (!activeTemplate) {
    return (
      <div className="bg-[#0C1526] border border-slate-800 rounded-xl p-12 text-center">
        <FileText className="w-8 h-8 text-slate-500 mx-auto mb-3" />
        <p className="text-sm font-semibold text-white">No templates available</p>
      </div>
    );
  }

  const cycleStartParsed = parseFlexibleDate(computedValues.cycle_start ?? '');
  const cycleStartYear = cycleStartParsed ? cycleStartParsed.getFullYear() : 2026;

  const sectionConfigs: SectionConfig[] = useMemo(() => {
    const countFilled = (vals: Record<string, string>, fields: TemplateField[]) =>
      `${fields.filter((f) => (vals[f.key] ?? '').trim() !== '').length}/${fields.length} filled`;

    switch (activeTemplate?.id) {
      case 'tpl-por':
        return [
          {
            id: 'por_header',
            title: 'Header & Airman',
            keys: new Set([
              'unit',
              'serial_no',
              'page_no',
              'por_date',
              'bd_no',
              'rank',
              'name',
              'trade',
              'trade_group',
            ]),
            icon: 'user',
            subtitle: (vals) =>
              vals.name
                ? `Ser ${vals.serial_no || '03'} · ${vals.rank ? `${vals.rank} ` : ''}${vals.name}`
                : 'Serial, Date, BD No, Rank & Name',
          },
          {
            id: 'por_allowances',
            title: "Allowances ('C')",
            keys: new Set([
              'hra_old_pct',
              'hra_new_pct',
              'hra_wef_date',
              'hra_auth',
            ]),
            icon: 'file',
            subtitle: (vals) => `HRA WEF: ${vals.hra_wef_date || '...'}`,
          },
          {
            id: 'por_marriage',
            title: 'Marriage Info',
            keys: new Set([
              'wife_name',
              'wife_father',
              'wife_mother',
              'wife_vill',
              'wife_po',
              'wife_ps',
              'wife_dist',
              'marriage_date',
              'marriage_rites',
              'marriage_auth',
              'part2_text',
            ]),
            icon: 'badge',
            subtitle: (vals) => vals.wife_name || 'Part-I Marriage & Part-II',
          },
          {
            id: 'por_sign',
            title: 'Signature',
            keys: new Set(['signer_name', 'signer_rank', 'signer_appt']),
            icon: 'file',
            subtitle: (vals) => vals.signer_name || 'Signatory Details',
          },
        ];

      case 'tpl-por-combined': {
        const parsedPorc = parsePorCombinedData(rawValues.por_combined_json, rawValues);
        const totalAllowances =
          (parsedPorc.tjra_enabled ? parsedPorc.tjra_rows.length : 0) +
          (parsedPorc.mlr_auth_enabled ? parsedPorc.mlr_auth_rows.length : 0) +
          (parsedPorc.mlr_cont_enabled ? parsedPorc.mlr_cont_rows.length : 0) +
          (parsedPorc.rec_allce_enabled ? parsedPorc.rec_allce_rows.length : 0) +
          (parsedPorc.hra_enabled ? parsedPorc.hra_rows.length : 0);
        const totalOcc =
          parsedPorc.marriage_entries.length +
          parsedPorc.child_entries.length +
          parsedPorc.name_change_entries.length +
          parsedPorc.punishment_entries.length;
        return [
          {
            id: 'porc_header',
            title: 'Header & Signatory',
            keys: new Set([
              'unit',
              'serial_no',
              'por_date',
              'part2_text',
              'signer_name',
              'signer_rank',
              'signer_appt',
            ]),
            icon: 'building',
            subtitle: (vals) =>
              `Ser ${vals.serial_no || parsedPorc.serial_no || '—'} · ${vals.por_date || parsedPorc.por_date || 'Date'}`,
          },
          {
            id: 'porc_leave',
            title: "'K' Leave",
            keys: new Set(),
            icon: 'calendar',
            subtitle: () =>
              parsedPorc.leave_enabled ? `${parsedPorc.leave_rows.length} leave rows` : 'Disabled',
          },
          {
            id: 'porc_allowances',
            title: "'C' Allowances",
            keys: new Set(['por_combined_json']),
            icon: 'file',
            subtitle: () => `${totalAllowances} allowance rows`,
          },
          {
            id: 'porc_occurrences',
            title: "'L/M/N/W' Entries",
            keys: new Set(),
            icon: 'badge',
            subtitle: () => `${totalOcc} occurrence entries`,
          },
        ];
      }

      case 'tpl-statement-bn':
        return [
          {
            id: 'st_unit',
            title: 'Unit & Date',
            keys: ST_UNIT_KEYS,
            icon: 'building',
            subtitle: (vals) => vals.unit_line1 || 'ইউনিট ও তারিখ',
          },
          {
            id: 'st_person',
            title: "Applicant's Info",
            keys: ST_PERSON_KEYS,
            icon: 'user',
            subtitle: (vals) =>
              vals.name_bn
                ? `${vals.rank_bn ? `${vals.rank_bn} ` : ''}${vals.name_bn}`
                : 'বিডি নং, পদবী, নাম ও Application To',
          },
          {
            id: 'st_body',
            title: 'বিবৃতি (Statement)',
            keys: ST_BODY_KEYS,
            icon: 'file',
            subtitle: countFilled,
          },
        ];

      case 'tpl-baf-295':
        return [
          {
            id: 'b295_unit',
            title: 'Unit & Pass',
            keys: new Set(['pass_type', 'base_unit', 'sqn_flt', 'issue_date']),
            icon: 'building',
            subtitle: (vals) => `${vals.pass_type || 'Leave'} · ${vals.base_unit || 'Base/Unit'}`,
          },
          {
            id: 'b295_airman',
            title: 'Airman Info',
            keys: new Set(['bd_no', 'rank', 'name', 'trade']),
            icon: 'user',
            subtitle: (vals) =>
              vals.name ? `${vals.rank ? `${vals.rank} ` : ''}${vals.name}` : 'BD No, Rank & Name',
          },
          {
            id: 'b295_time',
            title: 'Duration & Time',
            keys: new Set(['from_hours', 'from_day_mon', 'from_yr', 'to_hours', 'to_day_mon', 'to_yr']),
            icon: 'calendar',
            subtitle: (vals) =>
              vals.from_day_mon || vals.to_day_mon
                ? `${vals.from_day_mon || '...'} – ${vals.to_day_mon || '...'}`
                : 'Hours & Dates',
          },
          {
            id: 'b295_addr',
            title: 'Reverse Address',
            keys: new Set(['address_line1', 'address_line2', 'address_line3']),
            icon: 'file',
            subtitle: countFilled,
          },
        ];

      case 'tpl-baf-10096':
        return [
          {
            id: 'b10096_person',
            title: 'আবেদনকারী',
            keys: new Set(['bd_no_bn', 'rank_bn', 'name_bn', 'trade_bn', 'unit_bn', 'section_bn', 'resident_bn']),
            icon: 'user',
            subtitle: (vals) =>
              vals.name_bn ? `${vals.rank_bn ? `${vals.rank_bn} ` : ''}${vals.name_bn}` : 'বিডি, পদবী ও নাম',
          },
          {
            id: 'b10096_leave',
            title: 'ছুটির বিবরণ',
            keys: new Set(['leave_nature_bn', 'leave_from_bn', 'leave_to_bn', 'total_days_bn', 'entitled_days_bn', 'leave_reasons_bn']),
            icon: 'calendar',
            subtitle: (vals) =>
              vals.leave_nature_bn ? `${vals.leave_nature_bn} (${vals.total_days_bn || '—'} দিন)` : 'ছুটি প্রকৃতি ও তারিখ',
          },
          {
            id: 'b10096_travel',
            title: 'ভ্রমণ ও পূর্বের ছুটি',
            keys: new Set([
              'travel_from_1',
              'travel_to_1',
              'travel_for_1',
              'travel_self',
              'travel_wife',
              'travel_child_o12',
              'travel_child_u12',
              'prev_annual_from',
              'prev_annual_to',
              'prev_annual_days',
              'prev_casual_from',
              'prev_casual_to',
              'prev_casual_days',
            ]),
            icon: 'range',
            subtitle: countFilled,
          },
          {
            id: 'b10096_mov',
            title: 'ঠিকানা ও সংগ্রহ (পাতা ২)',
            keys: new Set([
              'application_date_bn',
              'collect_date_bn',
              'collect_time_bn',
              'leave_care_of',
              'leave_vill',
              'leave_po',
              'leave_ps',
              'leave_dist',
              'leave_mobile',
              'cert_duties',
              'name_en',
              'rank_en',
            ]),
            icon: 'badge',
            subtitle: countFilled,
          },
        ];

      case 'tpl-td-cert-bn':
        return [
          {
            id: 'td_person',
            title: 'বিমানসেনার তথ্য',
            keys: new Set(['bd_no_bn', 'rank_bn', 'name_bn', 'trade_bn', 'unit_bn', 'base_bn']),
            icon: 'user',
            subtitle: (vals) =>
              vals.name_bn ? `${vals.rank_bn ? `${vals.rank_bn} ` : ''}${vals.name_bn}` : 'বিডি, পদবী ও নাম',
          },
          {
            id: 'td_duty',
            title: 'অস্থায়ী কর্তব্য ও আইভি',
            keys: new Set(['td_from_bn', 'td_to_bn', 'td_place_bn', 'iv_no_bn']),
            icon: 'calendar',
            subtitle: (vals) => vals.td_place_bn || 'তারিখ, স্থান ও আইভি নং',
          },
          {
            id: 'td_officers',
            title: 'ইনচার্জ / অধিনায়ক',
            keys: new Set(['camp_ic_name_bn', 'camp_ic_rank_bn', 'co_name_bn', 'co_rank_bn']),
            icon: 'badge',
            subtitle: countFilled,
          },
          {
            id: 'td_accounts',
            title: 'হিসাব শাখা',
            keys: new Set(['accounts_name_bn', 'accounts_rank_bn']),
            icon: 'building',
            subtitle: countFilled,
          },
        ];

      case 'tpl-vehicle-pass-bn':
        return [
          {
            id: 'vp_applicant',
            title: 'আবেদনকারী ও ঠিকানা',
            keys: new Set(['app_date_bn', 'vehicle_type_bn', 'name_bn', 'mobile_bn', 'village_bn', 'po_bn', 'thana_bn', 'district_bn']),
            icon: 'user',
            subtitle: (vals) => vals.name_bn || 'নাম, মোবাইল ও ঠিকানা',
          },
          {
            id: 'vp_vehicle',
            title: 'গাড়ীর বিবরণ',
            keys: new Set(['vehicle_no_bn', 'blue_book_no_bn', 'engine_no_bn', 'chassis_no_bn', 'route_permit_bn', 'insurance_validity_bn']),
            icon: 'file',
            subtitle: (vals) => vals.vehicle_no_bn || 'গাড়ীর নং, ইঞ্জিন ও চেসিস',
          },
          {
            id: 'vp_driver',
            title: 'চালকের বিবরণ',
            keys: new Set(['driving_mode', 'driver_name_bn', 'driver_age_bn', 'father_name_bn', 'license_info_bn']),
            icon: 'badge',
            subtitle: (vals) => vals.driver_name_bn || vals.driving_mode || 'Self Driving / চালক',
          },
          {
            id: 'vp_perm_addr',
            title: 'স্থায়ী ও বর্তমান ঠিকানা',
            keys: new Set(['perm_village_bn', 'perm_po_bn', 'perm_thana_bn', 'perm_district_bn', 'present_address_bn']),
            icon: 'building',
            subtitle: countFilled,
          },
        ];

      case 'tpl-ration-card':
        return [
          {
            id: 'rc_applicant',
            title: 'Applicant Info',
            keys: new Set(['bd_no', 'rank', 'name', 'trade', 'ration_base', 'app_date']),
            icon: 'user',
            subtitle: (vals) =>
              vals.name ? `${vals.rank ? `${vals.rank} ` : ''}${vals.name}` : 'BD No, Rank & Name',
          },
          {
            id: 'rc_counts',
            title: 'Ration Count',
            keys: new Set(['cnt_self', 'cnt_wife', 'cnt_o12', 'cnt_u12', 'cnt_u3', 'cnt_total']),
            icon: 'range',
            subtitle: (vals) => `Total: ${vals.cnt_total || '—'}`,
          },
          {
            id: 'rc_family',
            title: 'Family Members',
            keys: new Set([
              'fam1_name', 'fam1_rel', 'fam1_marital', 'fam1_dob', 'fam1_occ',
              'fam2_name', 'fam2_rel', 'fam2_marital', 'fam2_dob', 'fam2_occ',
              'fam3_name', 'fam3_rel', 'fam3_marital', 'fam3_dob', 'fam3_occ',
            ]),
            icon: 'file',
            subtitle: (vals) => vals.fam1_name || countFilled(vals, activeTemplate.fields.filter((f) => f.key.startsWith('fam'))),
          },
          {
            id: 'rc_orders',
            title: 'BRO / POR & Dates',
            keys: new Set(['bro_ser_no', 'bro_date', 'por_ser_no', 'por_date', 'present_address', 'adjt_date', 'approve_date']),
            icon: 'badge',
            subtitle: (vals) => vals.por_ser_no || countFilled(vals, activeTemplate.fields),
          },
        ];

      case 'tpl-ration-cert': {
        const showBatman = isJcoOrAboveRank(computedValues.rank);
        return [
          {
            id: 'rcert_person',
            title: 'Applicant Info',
            keys: new Set([
              'bd_no',
              'rank',
              'name',
              'trade',
              'section',
              'signer_type',
              'signer_mobile',
            ]),
            icon: 'user',
            subtitle: (vals) =>
              vals.name ? `${vals.rank ? `${vals.rank} ` : ''}${vals.name}` : 'BD No, Rank, Name & Mobile',
          },
          {
            id: 'rcert_ration',
            title: 'Ration & Month',
            keys: new Set(['ration_for', 'month_label']),
            icon: 'calendar',
            subtitle: (vals) =>
              `${vals.ration_for || 'Family'} · ${vals.month_label || getRunningMonthLabel()}`,
          },
          {
            id: 'rcert_strength',
            title: showBatman ? 'Strength & Batman' : 'Strength',
            keys: showBatman
              ? new Set(['cnt_self', 'cnt_wife', 'cnt_o12', 'cnt_u12', 'cnt_u03', 'batman_cnt'])
              : new Set(['cnt_self', 'cnt_wife', 'cnt_o12', 'cnt_u12', 'cnt_u03']),
            icon: 'range',
            subtitle: (vals) =>
              showBatman
                ? `Wife: ${vals.cnt_wife || 'Nil'} · Batman: ${vals.batman_cnt || 'Nil'}`
                : `Self: ${vals.cnt_self || 'Nil'} · Wife: ${vals.cnt_wife || 'Nil'}`,
          },
        ];
      }

      case 'tpl-ration-cert-leave':
        return [
          {
            id: 'rcert_leave_por',
            title: 'POR',
            keys: new Set(['por_no']),
            icon: 'file',
            subtitle: (vals) => vals.por_no || 'POR NO',
          },
          {
            id: 'rcert_leave_person',
            title: 'Airman Info',
            keys: new Set(['bd_no', 'rank', 'name', 'trade']),
            icon: 'user',
            subtitle: (vals) =>
              vals.name ? `${vals.rank ? `${vals.rank} ` : ''}${vals.name}` : 'BD No, Rank, Name & Trade',
          },
          {
            id: 'rcert_leave_details',
            title: 'Leave & Date',
            keys: new Set(['leave_from', 'leave_to', 'total_days', 'leave_type', 'cert_date']),
            icon: 'calendar',
            subtitle: (vals) =>
              vals.leave_from || vals.leave_to
                ? `${vals.leave_from || '...'} – ${vals.leave_to || '...'}`
                : vals.leave_type || 'Leave Period & Date',
          },
          {
            id: 'rcert_leave_auth',
            title: 'Authority Stamp',
            keys: new Set(['cert_base', 'auth_name', 'auth_rank', 'auth_designation', 'auth_unit']),
            icon: 'badge',
            subtitle: (vals) => vals.auth_name || 'MD SHAHINUZZAMAN · JCOIC',
          },
        ];

      case 'tpl-auth-chit':
        return [
          {
            id: 'achit_person',
            title: 'Applicant Info',
            keys: new Set(['bd_no', 'rank', 'name', 'trade', 'unit']),
            icon: 'user',
            subtitle: (vals) =>
              vals.name ? `${vals.rank ? `${vals.rank} ` : ''}${vals.name}` : 'BD No, Rank, Trade & Unit',
          },
          {
            id: 'achit_bearer',
            title: 'Authorized Person',
            keys: new Set(['authorized_person']),
            icon: 'file',
            subtitle: (vals) => vals.authorized_person || 'Blank Line / Representative',
          },
          {
            id: 'achit_ration',
            title: 'Ration & Month',
            keys: new Set(['ration_for', 'month_label']),
            icon: 'calendar',
            subtitle: (vals) =>
              `${vals.ration_for || 'Myself & Family'} · ${vals.month_label || getRunningMonthLabel()}`,
          },
        ];

      case 'tpl-ration-fuel':
        return [
          {
            id: 'rfuel_stmt',
            title: 'Declaration',
            keys: new Set(['fuel_statement']),
            icon: 'file',
            subtitle: countFilled,
          },
          {
            id: 'rfuel_addr',
            title: 'Address',
            keys: new Set(['address_full']),
            icon: 'building',
            subtitle: (vals) =>
              (vals.address_full || '').split('\n')[0] || 'Residence Address',
          },
          {
            id: 'rfuel_person',
            title: 'Applicant Info',
            keys: new Set(['name', 'rank', 'bd_no']),
            icon: 'user',
            subtitle: (vals) =>
              vals.name ? `${vals.rank ? `${vals.rank} ` : ''}${vals.name}` : 'Name, Rank & BD No',
          },
          {
            id: 'rfuel_unit',
            title: 'Trade & Unit',
            keys: new Set(['trade', 'unit']),
            icon: 'badge',
            subtitle: (vals) => vals.unit || 'Trade & Unit',
          },
        ];

      case 'tpl-baf-10097':
        return [
          {
            id: 'g10097_person',
            title: 'Applicant Info',
            keys: new Set(['bd_no_bn', 'rank_bn', 'name_bn', 'trade_bn']),
            icon: 'user',
            subtitle: (vals) =>
              vals.name_bn
                ? `${vals.rank_bn ? `${vals.rank_bn} ` : ''}${vals.name_bn}`
                : 'BD/, Rank, Name & Trade',
          },
          {
            id: 'g10097_unit',
            title: 'Unit & Ref',
            keys: new Set(['section_bn', 'base_unit_bn', 'date_bn', 'ref_bn']),
            icon: 'building',
            subtitle: (vals) =>
              vals.base_unit_bn || vals.date_bn || 'Section, Base/Unit, Ref & Date',
          },
          {
            id: 'g10097_case',
            title: 'Case & Enclosure',
            keys: new Set(['statement_case_bn', 'enclosure_bn']),
            icon: 'file',
            subtitle: countFilled,
          },
          {
            id: 'g10097_remarks',
            title: 'Remarks & Action',
            keys: new Set([
              'rem1_date',
              'rem2_date',
              'rem3_by',
              'rem3_date',
              'co_oc_choice',
              'rem4_date',
              'action_ref_app',
              'action_por',
              'action_letter_no',
              'action_dated',
              'action_date',
            ]),
            icon: 'badge',
            subtitle: countFilled,
          },
        ];

      case 'tpl-living-out-bn':
        return [
          {
            id: 'lo_unit',
            title: 'ইউনিট ও তারিখ',
            keys: new Set(['unit_line1_bn', 'unit_line2_bn', 'phone_line_bn', 'date_bn']),
            icon: 'building',
            subtitle: (vals) => vals.unit_line1_bn || vals.date_bn || 'ইউনিট, ফোন ও তারিখ',
          },
          {
            id: 'lo_person',
            title: 'আবেদনকারী',
            keys: new Set([
              'bd_no_bn',
              'rank_bn',
              'name_bn',
              'trade_bn',
              'to_designation_bn',
              'to_unit_bn',
            ]),
            icon: 'user',
            subtitle: (vals) =>
              vals.name_bn
                ? `${vals.rank_bn ? `${vals.rank_bn} ` : ''}${vals.name_bn}`
                : 'আবেদনকারী ও প্রতিঃ',
          },
          {
            id: 'lo_reasons',
            title: 'বিষয়, কারণ ও সমাপনী',
            keys: new Set([
              'subject_bn',
              'intro_para_bn',
              'reason_k_bn',
              'reason_kh_bn',
              'closing_para_bn',
              'living_address_bn',
            ]),
            icon: 'file',
            subtitle: countFilled,
          },
        ];

      case 'tpl-baf-10097-marriage':
        return [
          {
            id: 'gm97_person',
            title: 'Applicant Info',
            keys: new Set(['bd_no_bn', 'rank_bn', 'name_bn', 'trade_bn']),
            icon: 'user',
            subtitle: (vals) =>
              vals.name_bn
                ? `${vals.rank_bn ? `${vals.rank_bn} ` : ''}${vals.name_bn}`
                : 'BD/, Rank, Name & Trade',
          },
          {
            id: 'gm97_unit',
            title: 'Unit & Ref',
            keys: new Set(['section_bn', 'base_unit_bn', 'date_bn', 'ref_bn']),
            icon: 'building',
            subtitle: (vals) =>
              vals.base_unit_bn || vals.date_bn || 'Section, Base/Unit, Ref & Date',
          },
          {
            id: 'gm97_case',
            title: 'Case & Enclosure',
            keys: new Set(['join_date_bn', 'eligibility_date_bn', 'closing_para_bn', 'enclosure_bn']),
            icon: 'file',
            subtitle: countFilled,
          },
          {
            id: 'gm97_remarks',
            title: 'Remarks & Action',
            keys: new Set([
              'rem1_date',
              'rem2_date',
              'rem3_by',
              'rem3_date',
              'co_oc_choice',
              'rem4_date',
              'action_ref_app',
              'action_por',
              'action_letter_no',
              'action_dated',
              'action_date',
            ]),
            icon: 'badge',
            subtitle: countFilled,
          },
        ];

      case 'tpl-marriage-form-bn':
        return [
          {
            id: 'mf_airman',
            title: 'বিমানসেনার বিবরণ (১)',
            keys: new Set([
              'app_date_bn',
              'bd_no_bn',
              'rank_bn',
              'name_bn',
              'trade_bn',
              'unit_bn',
              'dob_bn',
              'age_years_bn',
              'age_months_bn',
              'age_days_bn',
              'join_date_bn',
              'eligible_yn',
              'eligibility_date_bn',
              'prev_married_yn',
              'prev_married_text',
              'prev_married_date_bn',
              'remarriage_reason_bn',
              'mobile_bn',
              'nid_birth_bn',
            ]),
            icon: 'user',
            subtitle: (vals) =>
              vals.name_bn
                ? `${vals.rank_bn ? `${vals.rank_bn} ` : ''}${vals.name_bn}`
                : 'বিডি, পদবী, নাম ও বয়স',
          },
          {
            id: 'mf_bride',
            title: 'পাত্র/পাত্রীর বিবরণ (৩)',
            keys: new Set([
              'bride_name_bn',
              'bride_nickname_bn',
              'bride_marital_bn',
              'bride_nationality_bn',
              'bride_nid_bn',
              'bride_religion_bn',
              'bride_sect_bn',
              'bride_dob_bn',
              'bride_edu_bn',
              'bride_present_addr_bn',
              'bride_occ_bn',
              'bride_perm_addr_bn',
              'bride_father_name_bn',
              'bride_father_occ_bn',
              'bride_father_nat_bn',
              'bride_mother_name_bn',
              'bride_mother_occ_bn',
              'bride_mother_nat_bn',
              'bride_parents_addr_bn',
              'family_relation_bn',
            ]),
            icon: 'building',
            subtitle: (vals) => vals.bride_name_bn || 'নাম, জন্ম তারিখ, ঠিকানা ও পিতামাতা',
          },
          {
            id: 'mf_prev',
            title: 'পূর্ববর্তী বিবাহ (২ ও ৪)',
            keys: new Set([
              'sec2_applicable_bn',
              'prev_spouse_info_bn',
              'prev_marriage_dt_bn',
              'prev_marriage_por',
              'marriage_reg_no',
              'marriage_reg_dt',
              'divorce_dt_bn',
              'divorce_por',
              'prev_children_note_bn',
              'prev_child1_name',
              'prev_child1_age',
              'prev_child1_occ',
              'prev_child2_name',
              'prev_child2_age',
              'prev_child2_occ',
              'unresolved_matter_bn',
              'prev_spouse_nid_bn',
              'sec4_applicable_bn',
              'bprev_name_bn',
              'bprev_occ_bn',
              'bprev_age_bn',
              'bprev_nat_bn',
              'bprev_rel_bn',
              'bprev_sect_bn',
              'bprev_pres_addr_bn',
              'bprev_perm_addr_bn',
              'bprev_nid_bn',
              'bprev_father_bn',
              'bprev_father_occ_bn',
              'bprev_father_nat_bn',
              'bprev_children_note_bn',
              'bprev_c1_name',
              'bprev_c1_age',
              'bprev_c1_occ',
              'bprev_c2_name',
              'bprev_c2_age',
              'bprev_c2_occ',
              'bprev_c3_name',
              'bprev_c3_age',
              'bprev_c3_occ',
            ]),
            icon: 'file',
            subtitle: countFilled,
          },
          {
            id: 'mf_oath',
            title: 'সম্ভাব্য তারিখ ও শপথ (৫-৬)',
            keys: new Set(['expected_marriage_date_bn', 'co_decision']),
            icon: 'badge',
            subtitle: (vals) => vals.expected_marriage_date_bn || 'বিবাহের তারিখ ও অধিনায়কের সিদ্ধান্ত',
          },
        ];

      default:
        return [
          {
            id: 'cycle',
            title: 'Cycle',
            keys: CYCLE_KEYS,
            icon: 'range',
            subtitle: (vals) =>
              vals.cycle_start && vals.cycle_end
                ? `${vals.cycle_start} – ${vals.cycle_end}`
                : '01 Jul – 30 Jun',
          },
          {
            id: 'leave',
            title: 'Leave Info',
            keys: LEAVE_KEYS,
            icon: 'calendar',
            subtitle: countFilled,
          },
          {
            id: 'applicant',
            title: 'Applicant Info',
            keys: APPLICANT_KEYS,
            icon: 'user',
            subtitle: (vals) =>
              vals.name ? `${vals.rank ? `${vals.rank} ` : ''}${vals.name}` : 'BD No, Rank & Name',
          },
          {
            id: 'clerk',
            title: 'Document Clerk',
            keys: CLERK_KEYS,
            icon: 'badge',
            subtitle: (vals) =>
              vals.clerk_name
                ? `${vals.clerk_rank ? `${vals.clerk_rank} ` : ''}${vals.clerk_name}`
                : 'Manual & Auto-saved',
          },
        ];
    }
  }, [activeTemplate?.id, activeTemplate?.fields, computedValues.rank]);

  const showRationCertBatman =
    activeTemplate?.id !== 'tpl-ration-cert' || isJcoOrAboveRank(computedValues.rank);

  const sectionFields: Record<string, TemplateField[]> = useMemo(() => {
    const map: Record<string, TemplateField[]> = {};
    if (!activeTemplate) return map;
    const assigned = new Set<string>();
    const visibleFields = activeTemplate.fields.filter(
      (f) => !(activeTemplate.id === 'tpl-ration-cert' && f.key === 'batman_cnt' && !showRationCertBatman),
    );
    for (const cfg of sectionConfigs) {
      map[cfg.id] = visibleFields.filter((f) => {
        if (cfg.keys.has(f.key)) {
          assigned.add(f.key);
          return true;
        }
        return false;
      });
    }
    const leftovers = visibleFields.filter((f) => !assigned.has(f.key));
    if (leftovers.length > 0 && sectionConfigs.length > 0) {
      const targetId = sectionConfigs.find((c) => c.id === 'applicant')?.id ?? sectionConfigs[0].id;
      map[targetId] = [...(map[targetId] ?? []), ...leftovers];
    }
    return map;
  }, [activeTemplate, sectionConfigs, showRationCertBatman]);

  const renderSectionIcon = (icon: SectionConfig['icon']) => {
    switch (icon) {
      case 'building':
        return <Building2 className="w-4 h-4" />;
      case 'user':
        return <User className="w-4 h-4" />;
      case 'file':
        return <FilePenLine className="w-4 h-4" />;
      case 'badge':
        return <BadgeCheck className="w-4 h-4" />;
      case 'calendar':
        return <Calendar className="w-4 h-4" />;
      case 'range':
        return <CalendarRange className="w-4 h-4" />;
    }
  };

  const parsedPorCombinedForTabs = useMemo(() => {
    if (activeTemplate?.id !== 'tpl-por-combined') return null;
    return parsePorCombinedData(rawValues.por_combined_json, rawValues);
  }, [activeTemplate?.id, rawValues]);

  const sectionCards = sectionConfigs.map((cfg) => {
    const flds = sectionFields[cfg.id] ?? [];
    let visibilityToggle:
      | { isVisible: boolean; onToggle: () => void; label: string }
      | undefined;

    if (parsedPorCombinedForTabs) {
      if (cfg.id === 'porc_leave') {
        const isVisible = parsedPorCombinedForTabs.leave_enabled;
        visibilityToggle = {
          isVisible,
          label: isVisible ? "Hide 'K' Leave from document" : "Show 'K' Leave in document",
          onToggle: () =>
            updateFieldValue(
              'por_combined_json',
              JSON.stringify({ ...parsedPorCombinedForTabs, leave_enabled: !isVisible }),
            ),
        };
      } else if (cfg.id === 'porc_allowances') {
        const isVisible = parsedPorCombinedForTabs.c_allce_enabled !== false;
        visibilityToggle = {
          isVisible,
          label: isVisible ? "Hide 'C' Allowances from document" : "Show 'C' Allowances in document",
          onToggle: () =>
            updateFieldValue(
              'por_combined_json',
              JSON.stringify({ ...parsedPorCombinedForTabs, c_allce_enabled: !isVisible }),
            ),
        };
      } else if (cfg.id === 'porc_occurrences') {
        const isVisible = parsedPorCombinedForTabs.occurrences_enabled !== false;
        visibilityToggle = {
          isVisible,
          label: isVisible
            ? "Hide 'L/M/N/W' Entries from document"
            : "Show 'L/M/N/W' Entries in document",
          onToggle: () =>
            updateFieldValue(
              'por_combined_json',
              JSON.stringify({ ...parsedPorCombinedForTabs, occurrences_enabled: !isVisible }),
            ),
        };
      }
    }

    return {
      id: cfg.id,
      title: cfg.title,
      subtitle: cfg.subtitle(computedValues, flds),
      icon: renderSectionIcon(cfg.icon),
      hasError: showErrors && flds.some((f) => Boolean(validationErrors[f.key])),
      visibilityToggle,
    };
  });

  const visibleSectionCards =
    activeTemplate?.id === 'tpl-por-combined' && porFocus === 'leave'
      ? sectionCards.filter((c) => c.id === 'porc_leave' || c.id === 'porc_allowances')
      : activeTemplate?.id === 'tpl-por-combined' && porFocus === 'marriage'
        ? sectionCards.filter((c) => c.id === 'porc_allowances' || c.id === 'porc_occurrences')
        : sectionCards;

  const cycleYears: number[] = [];
  for (let y = 2018; y <= 2038; y++) {
    cycleYears.push(y);
  }

  const handleSectionClick = (sec: InputSectionKey) => {
    if (formExpanded && activeSection === sec) {
      setFormExpanded(false);
    } else {
      setActiveSection(sec);
      setFormExpanded(true);
    }
  };

  const renderStandardField = (field: TemplateField) => {
    const value = computedValues[field.key] ?? '';
    const err = showErrors ? validationErrors[field.key] : undefined;

    if (field.key === 'cycle_start') {
      return (
        <div key={field.id} className="col-span-2 lg:col-span-1 min-w-0">
          <div className="flex items-center justify-between mb-1">
            <label className="text-[11px] sm:text-xs font-medium text-slate-300 truncate">
              {field.label}
              <span className="text-red-400 ml-0.5">*</span>
            </label>
            <span className="text-[10px] font-medium text-indigo-400 shrink-0 ml-1">
              Always 01 Jul
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <select
              aria-label="Cycle Start Year"
              value={cycleStartYear}
              onChange={(e) => setCycleStartYear(Number(e.target.value))}
              className="w-full min-w-0 px-2.5 py-1.5 sm:px-3 sm:py-2 text-xs sm:text-sm font-medium bg-[#111C31] text-white border border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500 tabular-nums"
            >
              {cycleYears.map((yr) => (
                <option key={yr} value={yr}>
                  Year: {yr}
                </option>
              ))}
            </select>
            <DatePickerField
              value={value}
              onChange={(_formatted, iso) => {
                if (!iso) return;
                const parsed = parseFlexibleDate(iso);
                if (parsed) setCycleStartYear(parsed.getFullYear());
              }}
              allowClear={false}
              dateFormat={settings.dateFormat}
              lockDayMonth={{ day: 1, monthZeroBased: 6 }}
              ariaLabel="Cycle Start Calendar"
            />
          </div>
          {err ? (
            <p className="mt-1 text-xs text-red-400 flex items-center gap-1">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>{err}</span>
            </p>
          ) : null}
        </div>
      );
    }

    const isEnglishOverride = ENGLISH_ONLY_OVERRIDE_KEYS.has(field.key);
    const hasBanglaLabel = /[\u0980-\u09FF]/.test(field.label);
    const isBanglaField = (isBanglaTemplate && !isEnglishOverride) || hasBanglaLabel;
    const isBanglaRankField = field.key === 'rank_bn' && hasBanglaLabel;
    const isBanglaTradeField = field.key === 'trade_bn' && hasBanglaLabel;
    const isStrengthNilField =
      activeTemplate?.id === 'tpl-ration-cert' && STRENGTH_NIL_KEYS.has(field.key);
    const isNumericField =
      field.type === 'number' ||
      field.validation?.kind === 'bd_no' ||
      STRICT_NUMERIC_FIELD_KEYS.has(field.key);

    const handleTypedInputChange = (nextRaw: string) => {
      if (isStrengthNilField) {
        updateFieldValue(field.key, filterNumericOnlyInput(nextRaw, 'en'));
        return;
      }
      if (isNumericField) {
        const useBanglaDigits =
          isBanglaTemplate && !isEnglishOverride && bnInputLang === 'bn';
        updateFieldValue(
          field.key,
          filterNumericOnlyInput(nextRaw, useBanglaDigits ? 'bn' : 'en'),
        );
        return;
      }
      if (isBanglaTemplate && !isEnglishOverride) {
        updateFieldValue(
          field.key,
          bnInputLang === 'bn'
            ? applyBanglaPhoneticChange(value, nextRaw)
            : filterEnglishOnlyInput(nextRaw),
        );
        return;
      }
      updateFieldValue(field.key, filterEnglishOnlyInput(nextRaw));
    };

    const banglaInputStyle = isBanglaField
      ? { fontFamily: '"Noto Serif Bengali", "Tiro Bangla", "Noto Sans Bengali", sans-serif' }
      : undefined;

    const isBdField = isAirmanBdField(field);
    const isCoreAirmanField = isAirmanCoreField(field, activeTemplate?.id);
    const hasBdMatch = isBdField && Boolean(findPersonByBdNo(personnel, value));

    return (
      <div
        key={field.id}
        className={
          field.type === 'textarea' || field.key === 'subject_bn'
            ? isBanglaTemplate
              ? 'col-span-2 lg:col-span-4 min-w-0'
              : 'col-span-2 min-w-0'
            : 'min-w-0'
        }
      >
        <div className="flex items-center justify-between gap-1 mb-1">
          <label
            htmlFor={`field-${field.key}`}
            className="text-[11px] sm:text-xs font-medium text-slate-300 truncate min-w-0"
            style={banglaInputStyle}
          >
            {field.label}
            {field.required ? <span className="text-red-400 ml-0.5">*</span> : null}
          </label>
          {field.type === 'auto' ? (
            <span className="text-[9px] sm:text-[10px] font-medium text-emerald-400 shrink-0">
              Auto
            </span>
          ) : hasBdMatch ? (
            <span className="text-[9px] sm:text-[10px] font-medium text-emerald-400 shrink-0">
              DB Match
            </span>
          ) : CLERK_KEYS.has(field.key) || (isStatement && ST_MEMORY_KEYS.has(field.key)) ? (
            <span className="hidden sm:inline text-[10px] font-medium text-slate-400 shrink-0">
              Auto-saved
            </span>
          ) : null}
        </div>

        {field.key === 'month_label' ? (() => {
          const monthOptions = getMonthDropdownOptions();
          const currentMon = normalizeMonthLabel(value) || getRunningMonthLabel();
          const allOptions = monthOptions.includes(currentMon)
            ? monthOptions
            : [currentMon, ...monthOptions];
          return (
            <select
              id={`field-${field.key}`}
              value={currentMon}
              onChange={(e) => updateFieldValue(field.key, e.target.value)}
              className="w-full min-w-0 px-2.5 py-1.5 sm:px-3 sm:py-2 text-xs sm:text-sm bg-[#111C31] text-white border border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              {allOptions.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          );
        })() : isBanglaRankField ? (() => {
          const baseRanksBn = settings.ranksBn?.length ? settings.ranksBn : DEFAULT_BAF_RANKS_BN;
          const normBn = (s: string) => s.trim().replace(/[\u200c\u200d]/g, '');
          const matchedRankBn =
            baseRanksBn.find((r) => normBn(r) === normBn(value)) ?? value.trim();
          const rankBnOptions =
            matchedRankBn && !baseRanksBn.includes(matchedRankBn)
              ? [...baseRanksBn, matchedRankBn]
              : baseRanksBn;
          return (
            <select
              id={`field-${field.key}`}
              value={matchedRankBn}
              onChange={(e) => updateFieldValue(field.key, e.target.value)}
              style={banglaInputStyle}
              className="w-full min-w-0 px-2.5 py-1.5 sm:px-3 sm:py-2 text-sm sm:text-[15px] bg-[#111C31] text-white border border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              <option value="">পদবী নির্বাচন করুন...</option>
              {rankBnOptions.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          );
        })() : isBanglaTradeField ? (() => {
          const baseTradesBn = settings.tradesBn?.length ? settings.tradesBn : DEFAULT_BAF_TRADES_BN;
          const normBn = (s: string) => s.trim().replace(/[\u200c\u200d]/g, '');
          const matchedTradeBn =
            baseTradesBn.find((t) => normBn(t) === normBn(value)) ?? value.trim();
          const tradeBnOptions =
            matchedTradeBn && !baseTradesBn.includes(matchedTradeBn)
              ? [...baseTradesBn, matchedTradeBn]
              : baseTradesBn;
          const isAddingCustom = customTradeFieldKey === field.key;

          const commitCustomTradeBn = async () => {
            const trimmed = customTradeDraft.trim();
            if (!trimmed) return;
            const existing = baseTradesBn.find((t) => normBn(t) === normBn(trimmed));
            const finalTrade = existing ?? trimmed;
            if (!existing && onSaveSettings) {
              await onSaveSettings({
                ...settings,
                tradesBn: [...baseTradesBn, finalTrade],
              });
              onNotify('success', `ট্রেড তালিকায় "${finalTrade}" যোগ করা হয়েছে।`);
            }
            updateFieldValue(field.key, finalTrade);
            setCustomTradeFieldKey(null);
            setCustomTradeDraft('');
          };

          return isAddingCustom ? (
            <div className="flex items-center gap-1.5">
              <input
                id={`field-${field.key}`}
                type="text"
                autoFocus
                value={customTradeDraft}
                onChange={(e) =>
                  setCustomTradeDraft(
                    bnInputLang === 'bn'
                      ? applyBanglaPhoneticChange(customTradeDraft, e.target.value)
                      : filterEnglishOnlyInput(e.target.value),
                  )
                }
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void commitCustomTradeBn();
                  } else if (e.key === 'Escape') {
                    setCustomTradeFieldKey(null);
                    setCustomTradeDraft('');
                  }
                }}
                style={banglaInputStyle}
                placeholder="কাস্টম ট্রেড লিখুন..."
                className="flex-1 min-w-0 px-2.5 py-1.5 sm:px-3 sm:py-2 text-sm sm:text-[15px] bg-[#111C31] text-white border border-emerald-500/70 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
              <button
                type="button"
                onClick={() => void commitCustomTradeBn()}
                className="px-2.5 py-1.5 sm:py-2 text-xs font-semibold text-slate-950 bg-emerald-500 rounded-lg hover:bg-emerald-400 shrink-0"
              >
                Add
              </button>
              <button
                type="button"
                onClick={() => {
                  setCustomTradeFieldKey(null);
                  setCustomTradeDraft('');
                }}
                className="px-2 py-1.5 sm:py-2 text-xs font-medium text-slate-300 bg-[#111C31] border border-slate-700 rounded-lg hover:text-white shrink-0"
              >
                Cancel
              </button>
            </div>
          ) : (
            <select
              id={`field-${field.key}`}
              value={matchedTradeBn}
              onChange={(e) => {
                if (e.target.value === '__custom__') {
                  setCustomTradeFieldKey(field.key);
                  setCustomTradeDraft('');
                } else {
                  updateFieldValue(field.key, e.target.value);
                }
              }}
              style={banglaInputStyle}
              className="w-full min-w-0 px-2.5 py-1.5 sm:px-3 sm:py-2 text-sm sm:text-[15px] bg-[#111C31] text-white border border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              <option value="">ট্রেড নির্বাচন করুন...</option>
              {tradeBnOptions.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
              <option value="__custom__">+ Custom...</option>
            </select>
          );
        })() : field.type === 'rank' ? (() => {
          const matchedRank =
            settings.ranks.find((r) => r.toLowerCase() === value.trim().toLowerCase()) ?? value;
          const rankOptions =
            matchedRank && !settings.ranks.includes(matchedRank)
              ? [...settings.ranks, matchedRank]
              : settings.ranks;
          return (
            <select
              id={`field-${field.key}`}
              value={matchedRank}
              onChange={(e) => updateFieldValue(field.key, e.target.value)}
              className="w-full min-w-0 px-2.5 py-1.5 sm:px-3 sm:py-2 text-xs sm:text-sm bg-[#111C31] text-white border border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              <option value="">Select rank...</option>
              {rankOptions.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          );
        })() : !isBanglaField && (field.key === 'trade' || field.personProperty === 'trade') ? (() => {
          const baseTrades = settings.trades?.length ? settings.trades : DEFAULT_BAF_TRADES;
          const matchedTrade =
            baseTrades.find((t) => t.toLowerCase() === value.trim().toLowerCase()) ?? value;
          const tradeOptions =
            matchedTrade && !baseTrades.includes(matchedTrade)
              ? [...baseTrades, matchedTrade]
              : baseTrades;
          const isAddingCustom = customTradeFieldKey === field.key;

          const commitCustomTrade = async () => {
            const trimmed = customTradeDraft.trim();
            if (!trimmed) return;
            const existing = baseTrades.find((t) => t.toLowerCase() === trimmed.toLowerCase());
            const finalTrade = existing ?? trimmed;
            if (!existing && onSaveSettings) {
              await onSaveSettings({
                ...settings,
                trades: [...baseTrades, finalTrade],
              });
              onNotify('success', `Added "${finalTrade}" to Trade list.`);
            }
            updateFieldValue(field.key, finalTrade);
            setCustomTradeFieldKey(null);
            setCustomTradeDraft('');
          };

          return isAddingCustom ? (
            <div className="flex items-center gap-1.5">
              <input
                id={`field-${field.key}`}
                type="text"
                autoFocus
                value={customTradeDraft}
                onChange={(e) => setCustomTradeDraft(filterEnglishOnlyInput(e.target.value))}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void commitCustomTrade();
                  } else if (e.key === 'Escape') {
                    setCustomTradeFieldKey(null);
                    setCustomTradeDraft('');
                  }
                }}
                placeholder="Enter custom trade..."
                className="flex-1 min-w-0 px-2.5 py-1.5 sm:px-3 sm:py-2 text-xs sm:text-sm bg-[#111C31] text-white border border-emerald-500/70 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
              <button
                type="button"
                onClick={() => void commitCustomTrade()}
                className="px-2.5 py-1.5 sm:py-2 text-xs font-semibold text-slate-950 bg-emerald-500 rounded-lg hover:bg-emerald-400 shrink-0"
              >
                Add
              </button>
              <button
                type="button"
                onClick={() => {
                  setCustomTradeFieldKey(null);
                  setCustomTradeDraft('');
                }}
                className="px-2 py-1.5 sm:py-2 text-xs font-medium text-slate-300 bg-[#111C31] border border-slate-700 rounded-lg hover:text-white shrink-0"
              >
                Cancel
              </button>
            </div>
          ) : (
            <select
              id={`field-${field.key}`}
              value={matchedTrade}
              onChange={(e) => {
                if (e.target.value === '__custom__') {
                  setCustomTradeFieldKey(field.key);
                  setCustomTradeDraft('');
                } else {
                  updateFieldValue(field.key, e.target.value);
                }
              }}
              className="w-full min-w-0 px-2.5 py-1.5 sm:px-3 sm:py-2 text-xs sm:text-sm bg-[#111C31] text-white border border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              <option value="">Select trade...</option>
              {tradeOptions.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
              <option value="__custom__">+ Custom...</option>
            </select>
          );
        })() : field.type === 'select' ? (
          <select
            id={`field-${field.key}`}
            value={value}
            onChange={(e) => updateFieldValue(field.key, e.target.value)}
            style={banglaInputStyle}
            className={`w-full min-w-0 px-2.5 py-1.5 sm:px-3 sm:py-2 ${isBanglaField ? 'text-sm sm:text-[15px]' : 'text-xs sm:text-sm'} bg-[#111C31] text-white border border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500`}
          >
            <option value="">Select option...</option>
            {(field.options ?? []).map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        ) : field.type === 'textarea' ? (
          <textarea
            id={`field-${field.key}`}
            rows={
              isStatement
                ? field.key === 'statement_para1'
                  ? 4
                  : 3
                : field.key === 'intro_para_bn' || field.key === 'closing_para_bn'
                  ? 3
                  : 2
            }
            value={value}
            onChange={(e) => handleTypedInputChange(e.target.value)}
            style={banglaInputStyle}
            className={`w-full min-w-0 px-2.5 py-1.5 sm:px-3 sm:py-2 ${isBanglaField ? 'text-sm sm:text-[15px] leading-relaxed' : 'text-xs sm:text-sm'} bg-[#111C31] text-white border border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500`}
          />
        ) : field.type === 'date' ? (
          <DatePickerField
            value={value}
            onChange={(formatted, iso) => {
              const isMonYrBn =
                (activeTemplate?.id === 'tpl-living-out-bn' ||
                  activeTemplate?.id === 'tpl-baf-10097' ||
                  activeTemplate?.id === 'tpl-baf-10097-marriage') &&
                field.key === 'date_bn';
              if (field.key.endsWith('_bn')) {
                updateFieldValue(
                  field.key,
                  iso ? (isMonYrBn ? formatBanglaMonthYear(iso) : formatBanglaDate(iso)) : '',
                );
              } else {
                updateFieldValue(field.key, formatted);
              }
            }}
            placeholder={
              (activeTemplate?.id === 'tpl-living-out-bn' ||
                activeTemplate?.id === 'tpl-baf-10097' ||
                activeTemplate?.id === 'tpl-baf-10097-marriage') &&
              field.key === 'date_bn'
                ? 'মাস ও বছর (যেমন: নভে ২৬)'
                : field.key.endsWith('_bn')
                  ? 'তারিখ নির্বাচন করুন'
                  : settings.dateFormat
            }
            dateFormat={settings.dateFormat}
            ariaLabel={field.label}
          />
        ) : field.type === 'auto' ? (
          <input
            id={`field-${field.key}`}
            type="text"
            readOnly
            value={value}
            placeholder="Calculated automatically"
            className="w-full min-w-0 px-2.5 py-1.5 sm:px-3 sm:py-2 text-xs sm:text-sm bg-[#09101E] text-emerald-300 border border-slate-800 rounded-lg font-medium tabular-nums"
          />
        ) : (
          <input
            id={`field-${field.key}`}
            type="text"
            inputMode={isNumericField || isStrengthNilField ? 'numeric' : undefined}
            list={undefined}
            value={value}
            placeholder={isStrengthNilField ? 'Nil' : undefined}
            onFocus={(e) => {
              if (isBdField) {
                bdInputFocusedRef.current = true;
              }
              if (isStrengthNilField && value.trim().toLowerCase() === 'nil') {
                e.currentTarget.select();
              }
            }}
            onBlur={() => {
              if (isBdField) {
                bdInputFocusedRef.current = false;
              }
              if (isStrengthNilField && !value.trim()) {
                updateFieldValue(field.key, 'Nil');
              }
              if (
                isCoreAirmanField &&
                activeTemplate &&
                activeTemplate.id !== 'tpl-por-combined' &&
                onUpsertAirman &&
                userEditedAirmanRef.current &&
                !bdChangedUnconfirmedRef.current
              ) {
                const payload = extractAirmanFromTemplateValues(activeTemplate, rawValues);
                if (payload) {
                  void onUpsertAirman(payload);
                }
              }
            }}
            onChange={(e) => handleTypedInputChange(e.target.value)}
            style={banglaInputStyle}
            className={`w-full min-w-0 px-2.5 py-1.5 sm:px-3 sm:py-2 ${isBanglaField ? 'text-sm sm:text-[15px]' : 'text-xs sm:text-sm'} bg-[#111C31] text-white border border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500`}
          />
        )}

        {err ? (
          <p className="mt-1 text-xs text-red-400 flex items-center gap-1">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span>{err}</span>
          </p>
        ) : null}
      </div>
    );
  };

  const handleClearFields = () => {
    setRawValues((prev) => {
      if (activeTemplate.id === 'tpl-por-combined') {
        const emptyData: PorCombinedData = {
          ...EMPTY_POR_COMBINED_DATA,
          unit: prev.unit || DEFAULT_POR_COMBINED_DATA.unit,
          serial_no: '',
          por_date: '',
          part2_text: 'Nil',
          signer_name: prev.signer_name || DEFAULT_POR_COMBINED_DATA.signer_name,
          signer_rank: prev.signer_rank || DEFAULT_POR_COMBINED_DATA.signer_rank,
          signer_appt: prev.signer_appt || DEFAULT_POR_COMBINED_DATA.signer_appt,
        };
        const next: Record<string, string> = {
          ...prev,
          unit: emptyData.unit,
          serial_no: '',
          por_date: '',
          part2_text: 'Nil',
          signer_name: emptyData.signer_name,
          signer_rank: emptyData.signer_rank,
          signer_appt: emptyData.signer_appt,
          por_combined_json: JSON.stringify(emptyData),
        };
        writeStoredTemplateMemory(activeTemplate.id, next);
        return next;
      }
      const next = { ...prev };
      const runningMonth = getRunningMonthLabel();
      for (const f of activeTemplate.fields) {
        if (f.key === 'month_label') {
          next[f.key] = runningMonth;
        } else if (activeTemplate.id === 'tpl-ration-cert' && STRENGTH_NIL_KEYS.has(f.key)) {
          next[f.key] = 'Nil';
        } else if (isStatement) {
          if (!ST_MEMORY_KEYS.has(f.key)) {
            next[f.key] = '';
          }
        } else if (activeTemplate.id === 'tpl-jsi-8-80') {
          if (!CLERK_KEYS.has(f.key) && !CYCLE_KEYS.has(f.key)) {
            next[f.key] = '';
          }
        } else if (activeTemplate.id === 'tpl-ration-cert-leave') {
          const preserved = new Set([
            'cert_base',
            'auth_name',
            'auth_rank',
            'auth_designation',
            'auth_unit',
          ]);
          if (!preserved.has(f.key)) {
            next[f.key] = '';
          }
        } else if (activeTemplate.id === 'tpl-living-out-bn') {
          if (f.key === 'subject_bn' || f.key === 'intro_para_bn' || f.key === 'closing_para_bn') {
            next[f.key] = f.defaultValue || '';
          } else {
            next[f.key] = '';
          }
        } else {
          next[f.key] = '';
        }
      }
      writeStoredTemplateMemory(activeTemplate.id, next);
      return next;
    });
    setShowErrors(false);
  };

  const clearButtonTooltip = isStatement
    ? "Clears Applicant's Info & বিবৃতি fields while keeping Unit, Date & Application To"
    : activeTemplate.id === 'tpl-jsi-8-80'
      ? 'Clears Applicant & Leave fields while keeping Cycle & Document Clerk'
      : activeTemplate.id === 'tpl-ration-cert-leave'
        ? 'Clears Airman & Leave fields while keeping Base Header & Authority Stamp'
        : activeTemplate.id === 'tpl-por-combined'
          ? 'Clears all POR rows and serial/date while keeping Unit & Signatory'
          : 'Clear all form inputs for blank template printing';

  const clearButtonLabel = isStatement
    ? 'Clear Applicant & বিবৃতি'
    : activeTemplate.id === 'tpl-jsi-8-80'
      ? 'Clear Applicant & Leave'
      : activeTemplate.id === 'tpl-ration-cert-leave'
        ? 'Clear Airman & Leave'
        : activeTemplate.id === 'tpl-por-combined'
          ? 'Clear POR Entries'
          : 'Clear All Fields';

  return (
    <>
      <datalist id="gen-airmen-bd-datalist">
        {sortedPersonnel.map((p) => (
          <option key={p.id} value={p.bd_no}>
            {`${p.rank ? `${p.rank} ` : ''}${p.name}${p.trade ? ` · ${p.trade}` : ''}`}
          </option>
        ))}
      </datalist>
      <datalist id="gen-airmen-bd-bn-datalist">
        {sortedPersonnel.map((p) => (
          <option key={p.id} value={formatBdNoForInput(p.bd_no, true)}>
            {`${p.rank ? `${p.rank} ` : ''}${p.name_bn || p.name}${p.trade ? ` · ${p.trade}` : ''}`}
          </option>
        ))}
      </datalist>
      {showClearConfirm ? (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
          <div className="bg-[#0b1424] border border-rose-800/60 w-full max-w-sm rounded-xl shadow-2xl p-5 text-slate-200">
            <h3 className="font-bold text-sm text-rose-300 mb-1.5">Are you sure?</h3>
            <p className="text-xs text-slate-300 leading-relaxed">
              {clearButtonTooltip}. This cannot be undone.
            </p>
            <div className="flex items-center justify-end gap-2 pt-4">
              <button
                type="button"
                onClick={() => setShowClearConfirm(false)}
                className="px-3 py-1.5 text-xs font-medium text-slate-300 bg-slate-800/60 border border-slate-700 rounded-md hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowClearConfirm(false);
                  handleClearFields();
                }}
                className="px-3.5 py-1.5 text-xs font-semibold text-white bg-rose-600 rounded-md hover:bg-rose-500"
              >
                Yes, Clear
              </button>
            </div>
          </div>
        </div>
      ) : null}
      <div className="no-print space-y-1.5 sm:space-y-2">
        {/* Compact Single-Row Section Tabs & Collapsible Form Drawer */}
        <div
          className="bg-[#0C1526] border border-slate-800 rounded-xl p-1.5 space-y-1.5"
          title={TEMPLATE_SUBTITLES[activeTemplate.id] ?? activeTemplate.description}
        >
          <div className="flex items-center gap-1.5">
            <div
              className={`flex lg:grid ${visibleSectionCards.length <= 3 ? 'lg:grid-cols-3' : 'lg:grid-cols-4'} items-center gap-1 flex-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden`}
            >
              {visibleSectionCards.map((sec) => {
                const isActive = formExpanded && activeSection === sec.id;
                const vis = sec.visibilityToggle;
                const isHidden = vis ? !vis.isVisible : false;
                if (!vis) {
                  return (
                    <button
                      key={sec.id}
                      type="button"
                      onClick={() => handleSectionClick(sec.id)}
                      aria-expanded={isActive}
                      title={`${sec.title}: ${sec.subtitle}`}
                      className={`px-2.5 py-1.5 rounded-lg border text-left transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 lg:min-w-0 ${
                        isActive
                          ? 'bg-emerald-500/15 border-emerald-500/60 text-white'
                          : sec.hasError
                            ? 'bg-red-950/20 border-red-500/40 text-slate-200 hover:bg-[#111C31]'
                            : 'bg-[#111C31] border-slate-800 text-slate-300 hover:border-slate-700 hover:text-white'
                      }`}
                    >
                      <span
                        className={`shrink-0 ${
                          isActive ? 'text-emerald-400' : 'text-emerald-400/80'
                        }`}
                      >
                        {sec.icon}
                      </span>
                      <span className="text-[11px] sm:text-xs font-semibold truncate">
                        {sec.title}
                      </span>
                    </button>
                  );
                }
                return (
                  <div
                    key={sec.id}
                    className={`rounded-lg border flex items-stretch overflow-hidden whitespace-nowrap shrink-0 lg:min-w-0 transition-colors ${
                      isActive
                        ? isHidden
                          ? 'bg-amber-500/10 border-amber-500/50 text-amber-100'
                          : 'bg-emerald-500/15 border-emerald-500/60 text-white'
                        : isHidden
                          ? 'bg-[#0D1628] border-slate-800/80 text-slate-500'
                          : sec.hasError
                            ? 'bg-red-950/20 border-red-500/40 text-slate-200 hover:bg-[#111C31]'
                            : 'bg-[#111C31] border-slate-800 text-slate-300 hover:border-slate-700 hover:text-white'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleSectionClick(sec.id)}
                      aria-expanded={isActive}
                      title={`${sec.title}: ${sec.subtitle}${isHidden ? ' (Hidden)' : ''}`}
                      className="px-2.5 py-1.5 text-left flex items-center gap-1.5 min-w-0 flex-1"
                    >
                      <span
                        className={`shrink-0 ${
                          isHidden
                            ? 'text-amber-400/70'
                            : isActive
                              ? 'text-emerald-400'
                              : 'text-emerald-400/80'
                        }`}
                      >
                        {sec.icon}
                      </span>
                      <span
                        className={`text-[11px] sm:text-xs font-semibold truncate ${
                          isHidden ? 'line-through opacity-75' : ''
                        }`}
                      >
                        {sec.title}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={vis.onToggle}
                      title={vis.label}
                      aria-label={vis.label}
                      className={`px-2 flex items-center justify-center border-l transition-colors shrink-0 ${
                        isActive ? 'border-emerald-500/30' : 'border-slate-800'
                      } ${
                        vis.isVisible
                          ? 'text-emerald-400 hover:bg-emerald-500/15'
                          : 'text-amber-400 hover:bg-amber-500/15'
                      }`}
                    >
                      {vis.isVisible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setShowClearConfirm(true)}
              className="hidden lg:inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-300 bg-[#111C31] border border-slate-700 rounded-lg hover:text-white hover:bg-slate-800 shrink-0 whitespace-nowrap"
              title={clearButtonTooltip}
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{clearButtonLabel}</span>
            </button>
          </div>

          <AnimatePresence initial={false}>
            {formExpanded ? (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                transition={PANEL_TRANSITION}
                className="overflow-hidden"
              >
                <div className="bg-[#09101E]/75 border border-slate-800/90 rounded-lg p-2.5 sm:p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-emerald-400 truncate">
                      {sectionConfigs.find((c) => c.id === activeSection)?.title}
                    </span>
                    <div className="flex items-center gap-2 shrink-0">
                      {isBanglaTemplate ? (
                        <div
                          className="inline-flex items-center rounded-md border border-slate-700 bg-[#111C31] p-0.5 text-[11px] font-medium"
                          role="group"
                          aria-label="Bangla or English input mode"
                        >
                          <button
                            type="button"
                            onClick={() => setBnInputLang('bn')}
                            className={`px-2 py-0.5 rounded transition-colors ${
                              bnInputLang === 'bn'
                                ? 'bg-emerald-500 text-slate-950 font-semibold'
                                : 'text-slate-300 hover:text-white'
                            }`}
                          >
                            বাংলা
                          </button>
                          <button
                            type="button"
                            onClick={() => setBnInputLang('en')}
                            className={`px-2 py-0.5 rounded transition-colors ${
                              bnInputLang === 'en'
                                ? 'bg-emerald-500 text-slate-950 font-semibold'
                                : 'text-slate-300 hover:text-white'
                            }`}
                          >
                            English
                          </button>
                        </div>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => setFormExpanded(false)}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-400 hover:text-white shrink-0"
                      >
                        <span>Hide</span>
                        <ChevronUp className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <AnimatePresence mode="wait" initial={false}>
                    {activeTemplate.id === 'tpl-por-combined' ? (
                      <motion.div
                        key={activeSection}
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -6 }}
                        transition={{ duration: 0.3, ease: SMOOTH_EASE }}
                      >
                        <PorCombinedEditor
                          activeSection={activeSection}
                          occLock={porFocus === 'marriage' ? 'marriage' : undefined}
                          allceLock={
                            porFocus === 'marriage'
                              ? ['hra']
                              : porFocus === 'leave'
                                ? ['tjra', 'mlr_auth', 'mlr_cont', 'rec']
                                : undefined
                          }
                          data={parsePorCombinedData(rawValues.por_combined_json, rawValues)}
                          ranks={settings.ranks ?? []}
                          trades={settings.trades ?? DEFAULT_BAF_TRADES}
                          personnel={personnel}
                          defaultUnit={settings.defaultUnit}
                          onUpsertAirman={onUpsertAirman}
                          onChange={(nextData) => {
                            setRawValues((prev) => {
                              const next: Record<string, string> = {
                                ...prev,
                                unit: nextData.unit,
                                serial_no: nextData.serial_no,
                                por_date: nextData.por_date,
                                part2_text: nextData.part2_text,
                                signer_name: nextData.signer_name,
                                signer_rank: nextData.signer_rank,
                                signer_appt: nextData.signer_appt,
                                por_combined_json: JSON.stringify(nextData),
                              };
                              writeStoredTemplateMemory(activeTemplate.id, next);
                              return next;
                            });
                          }}
                          onHeaderFieldChange={(key, val) => {
                            setRawValues((prev) => {
                              const cur = parsePorCombinedData(prev.por_combined_json, prev);
                              const updatedData: PorCombinedData = {
                                ...cur,
                                [key]: val,
                              };
                              const next: Record<string, string> = {
                                ...prev,
                                [key]: val,
                                por_combined_json: JSON.stringify(updatedData),
                              };
                              writeStoredTemplateMemory(activeTemplate.id, next);
                              return next;
                            });
                          }}
                          onLoadSample={() => {
                            setRawValues((prev) => {
                              const next: Record<string, string> = {
                                ...prev,
                                unit: DEFAULT_POR_COMBINED_DATA.unit,
                                serial_no: DEFAULT_POR_COMBINED_DATA.serial_no,
                                por_date: DEFAULT_POR_COMBINED_DATA.por_date,
                                part2_text: DEFAULT_POR_COMBINED_DATA.part2_text,
                                signer_name: DEFAULT_POR_COMBINED_DATA.signer_name,
                                signer_rank: DEFAULT_POR_COMBINED_DATA.signer_rank,
                                signer_appt: DEFAULT_POR_COMBINED_DATA.signer_appt,
                                por_combined_json: JSON.stringify(DEFAULT_POR_COMBINED_DATA),
                              };
                              writeStoredTemplateMemory(activeTemplate.id, next);
                              return next;
                            });
                            onNotify('info', 'Loaded POR 72 sample entries');
                          }}
                        />
                      </motion.div>
                    ) : (
                      <motion.div
                        key={activeSection}
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -6 }}
                        transition={{ duration: 0.3, ease: SMOOTH_EASE }}
                        className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-3"
                      >
                        {(sectionFields[activeSection] ?? []).map((field) => (
                          <React.Fragment key={field.id}>
                            {isStatement && activeSection === 'st_person' && field.key === 'to_name_bn' ? (
                              <div className="col-span-2 lg:col-span-4 pt-1.5 mt-0.5 border-t border-slate-800/80 flex items-center justify-between gap-2">
                                <span className="text-[11px] sm:text-xs font-semibold text-emerald-400">
                                  Application To (প্রতি)
                                </span>
                                <span className="text-[10px] text-slate-400">
                                  Optional · খালি রাখা যাবে
                                </span>
                              </div>
                            ) : null}
                            {activeTemplate.id === 'tpl-living-out-bn' &&
                            activeSection === 'lo_person' &&
                            field.key === 'to_designation_bn' ? (
                              <div className="col-span-2 lg:col-span-4 pt-1.5 mt-0.5 border-t border-slate-800/80 flex items-center justify-between gap-2">
                                <span className="text-[11px] sm:text-xs font-semibold text-emerald-400">
                                  প্রতিঃ (Application To)
                                </span>
                              </div>
                            ) : null}
                            {activeTemplate.id === 'tpl-por' &&
                            activeSection === 'por_marriage' &&
                            field.key === 'wife_name' ? (
                              <div className="col-span-2 lg:col-span-4 pb-0.5 flex items-center justify-between gap-2">
                                <span className="text-[11px] sm:text-xs font-semibold text-emerald-400">
                                  PART-I · Marriage Particulars (&apos;L&apos;)
                                </span>
                              </div>
                            ) : null}
                            {activeTemplate.id === 'tpl-por' &&
                            activeSection === 'por_marriage' &&
                            field.key === 'part2_text' ? (
                              <div className="col-span-2 lg:col-span-4 pt-1.5 mt-0.5 border-t border-slate-800/80 flex items-center justify-between gap-2">
                                <span className="text-[11px] sm:text-xs font-semibold text-emerald-400">
                                  PART-II
                                </span>
                              </div>
                            ) : null}
                            {renderStandardField(field)}
                          </React.Fragment>
                        ))}
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              </motion.div>
            ) : null}
          </AnimatePresence>
        </div>

        {/* Full Document Live Preview (Always Auto-Fit) */}
        <div className="bg-[#080E1B] border border-slate-800 rounded-xl overflow-hidden flex flex-col">
          <div className="bg-[#0C1526] px-2.5 sm:px-3.5 py-1.5 border-b border-slate-800 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0 text-[11px] sm:text-xs">
              <span className="font-semibold text-white whitespace-nowrap">
                {effectivePageSettings.size === 'Legal' ? 'Legal Preview' : 'A4 Preview'}
              </span>
              <span className="text-slate-600" aria-hidden="true">
                ·
              </span>
              {rendered.unfilledKeys.length > 0 ? (
                <span className="text-slate-400 truncate tabular-nums">
                  <span className="sm:hidden">{rendered.unfilledKeys.length} blank</span>
                  <span className="hidden sm:inline">
                    {rendered.unfilledKeys.length} blank field(s) shown as dotted lines
                  </span>
                </span>
              ) : (
                <span className="text-emerald-400 font-medium whitespace-nowrap">
                  <span className="sm:hidden">Ready</span>
                  <span className="hidden sm:inline">All fields filled</span>
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setShowClearConfirm(true)}
                title={clearButtonTooltip}
                aria-label={clearButtonLabel}
                className="lg:hidden inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-300 bg-[#111C31] border border-slate-700 rounded-md hover:text-white hover:border-slate-600 transition-colors whitespace-nowrap"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Clear</span>
              </button>

              <button
                type="button"
                onClick={() => setPageSetupOpen((v) => !v)}
                aria-expanded={pageSetupOpen}
                className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] sm:text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                  pageSetupOpen
                    ? 'bg-emerald-500/15 border-emerald-500/60 text-emerald-300'
                    : 'bg-[#111C31] border-slate-700 text-slate-300 hover:text-white hover:border-slate-600'
                }`}
              >
                <SlidersHorizontal className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                <span className="sm:hidden">Setup</span>
                <span className="hidden sm:inline">Page Setup</span>
              </button>
            </div>
          </div>

          <AnimatePresence initial={false}>
            {pageSetupOpen ? (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                transition={PANEL_TRANSITION}
                className="overflow-hidden border-b border-slate-800 bg-[#0F1A2E]"
              >
                <div className="px-3 sm:px-4 py-2.5 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5 items-end text-xs">
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">Paper Size</label>
                    <select
                      value={effectivePageSettings.size}
                      onChange={(e) =>
                        updateActivePageOverride({ size: e.target.value as 'A4' | 'Legal' })
                      }
                      className="w-full px-2.5 py-1.5 bg-[#111C31] text-white border border-slate-700 rounded-lg focus:outline-none focus:ring-1 focus:ring-emerald-500"
                    >
                      <option value="A4">A4</option>
                      <option value="Legal">Legal</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">Font (pt)</label>
                    <input
                      type="number"
                      min={9}
                      max={18}
                      value={effectivePageSettings.fontSize}
                      onChange={(e) =>
                        updateActivePageOverride({
                          fontSize: Math.min(18, Math.max(9, Number(e.target.value) || 12)),
                        })
                      }
                      className="w-full px-2.5 py-1.5 bg-[#111C31] text-white border border-slate-700 rounded-lg tabular-nums focus:outline-none focus:ring-1 focus:ring-emerald-500"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">Line Spacing</label>
                    <select
                      value={effectivePageSettings.lineHeight}
                      onChange={(e) =>
                        updateActivePageOverride({ lineHeight: Number(e.target.value) })
                      }
                      className="w-full px-2.5 py-1.5 bg-[#111C31] text-white border border-slate-700 rounded-lg focus:outline-none focus:ring-1 focus:ring-emerald-500"
                    >
                      <option value={1.15}>1.15</option>
                      <option value={1.25}>1.25</option>
                      <option value={1.35}>1.35</option>
                      <option value={1.45}>1.45</option>
                      <option value={1.6}>1.60</option>
                      <option value={1.8}>1.80</option>
                    </select>
                  </div>

                  {(['top', 'bottom', 'left', 'right'] as const).map((side) => (
                    <div key={side}>
                      <label className="block text-[11px] text-slate-400 capitalize mb-1">
                        {side} (mm)
                      </label>
                      <input
                        type="number"
                        step={0.5}
                        min={5}
                        max={45}
                        value={effectivePageSettings.margins[side]}
                        onChange={(e) =>
                          updateActivePageOverride({
                            margins: {
                              ...effectivePageSettings.margins,
                              [side]: Math.min(45, Math.max(5, Number(e.target.value) || 10)),
                            },
                          })
                        }
                        className="w-full px-2.5 py-1.5 bg-[#111C31] text-white border border-slate-700 rounded-lg tabular-nums focus:outline-none focus:ring-1 focus:ring-emerald-500"
                      />
                    </div>
                  ))}

                  <div>
                    <button
                      type="button"
                      onClick={resetActivePageOverride}
                      className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-300 bg-[#111C31] border border-slate-700 rounded-lg hover:text-white hover:border-slate-600 transition-colors"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Reset</span>
                    </button>
                  </div>
                </div>
              </motion.div>
            ) : null}
          </AnimatePresence>

          <div ref={previewContainerRef} className="w-full overflow-auto p-1 sm:p-2.5 [touch-action:none] cursor-grab active:cursor-grabbing">
            <div className={`w-full flex flex-col ${previewZoom > 1 ? 'items-start' : 'items-center'}`}>
              <div
                style={{
                  width: `${(effectivePageSettings.size === 'Legal' ? 215.9 : 210) * effectiveZoom}mm`,
                  height:
                    previewNaturalHeight > 0
                      ? `${Math.ceil(previewNaturalHeight * effectiveZoom) + 2}px`
                      : `${(effectivePageSettings.size === 'Legal' ? 355.6 : 297) * effectiveZoom}mm`,
                  overflow: 'hidden',
                }}
              >
                <div ref={previewInnerRef} className="w-fit">
                  <A4DocumentPreview
                    renderedHtml={rendered.html}
                    pageSettings={effectivePageSettings}
                    zoom={effectiveZoom}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Print-only clean A4 output */}
      <div className="hidden print-only-container">
        <A4DocumentPreview
          renderedHtml={renderedClean.html}
          pageSettings={effectivePageSettings}
          zoom={1}
        />
      </div>

      <ConfirmModal
        open={pendingAction !== null}
        title="Unfilled or Invalid Fields Detected"
        description={
          rendered.unfilledKeys.length > 0
            ? `The following placeholders are still empty: ${rendered.unfilledKeys.join(', ')}. Export anyway?`
            : 'Some fields have validation warnings. Export anyway?'
        }
        confirmLabel="Export Anyway"
        onCancel={() => setPendingAction(null)}
        onConfirm={() => {
          if (pendingAction) void executeExport(pendingAction);
        }}
      />
    </>
  );
};
