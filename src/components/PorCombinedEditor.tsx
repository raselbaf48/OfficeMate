import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Eye, EyeOff, Lock, Pencil, Plus, RotateCcw, Search, Trash2, X } from 'lucide-react';
import { DatePickerField } from './DatePickerModal';
import { DEFAULT_BAF_RANKS, DEFAULT_BAF_TRADES } from '../data/seedData';
import { Person } from '../types/models';
import {
  AirmanUpsertPayload,
  findPersonByBdNo,
  normalizeBdNo,
  toEnglishRank,
  toEnglishTrade,
} from '../utils/airmenDatabase';
import { formatDateByPattern, parseFlexibleDate } from '../utils/placeholderEngine';
import {
  DEFAULT_POR_COMBINED_DATA,
  PorCombinedData,
  PorHraRow,
  PorLeaveRow,
  PorMlrAuthRow,
  PorMlrContRow,
  PorOccurrenceEntry,
  PorRecAllceRow,
  PorTjraRow,
  buildMarriageOccurrenceText,
  getLeaveLivingStatus,
  isLeaveLivingOut,
  parseMarriageOccurrenceFields,
  sortBySeniority,
} from '../utils/porCombinedRenderer';

interface PorCombinedEditorProps {
  activeSection: string;
  data: PorCombinedData;
  ranks: string[];
  trades: string[];
  personnel?: Person[];
  defaultUnit?: string;
  onUpsertAirman?: (entry: AirmanUpsertPayload) => Promise<void>;
  onChange: (next: PorCombinedData) => void;
  onHeaderFieldChange: (key: string, val: string) => void;
  onLoadSample: () => void;
  // When set (sidebar POR → Airmen → Marriage), the occurrences section
  // is locked to this sub-tab and the sub-tab switcher is hidden.
  occLock?: OccurrenceSubTab;
  // When set (sidebar POR → Airmen focus views), the 'C' Allowances
  // section shows only these sub-tabs.
  allceLock?: AllowanceSubTab[];
}

type AllowanceSubTab = 'tjra' | 'mlr_auth' | 'mlr_cont' | 'rec' | 'hra';
type OccurrenceSubTab = 'marriage' | 'child' | 'name_change' | 'punishment';

const POR_CANONICAL_RANKS = ['MWO', 'SWO', 'WO', 'FSgt', 'Sgt', 'Cpl', 'LAC', 'AC-1', 'AC-2'];

const POR_EXTRA_TRADES = [
  'PF&DI',
  'Sec Asst (A)',
  'MTOF',
  'Rad Op',
  'Med Asst',
  'Provost',
  'GC',
  'ATC Asst',
  'Met Asst',
  'Edn Instr',
  'Photo',
  'Cypher Asst',
  'Musician',
];

const LEAVE_KIND_OPTIONS = ['C/L', 'A/L', 'R/L', 'S/L'];

const LIVING_STATUS_OPTIONS = ['L/In', 'L/O'];

const inputCls =
  'w-full min-w-0 px-2 py-1 text-xs bg-[#111C31] text-white border border-slate-700 rounded-md focus:outline-none focus:ring-1 focus:ring-emerald-500';

const readonlyCellCls =
  'w-full min-w-0 px-2 py-1 text-xs bg-[#091120] text-slate-300 border border-slate-700/70 rounded-md truncate cursor-not-allowed select-none';

const readonlyBoxCls =
  'w-full min-w-0 px-2 py-1 text-xs bg-[#091120] text-slate-300 border border-slate-700/70 rounded-md flex items-center justify-between gap-1 cursor-not-allowed select-none tabular-nums';

const selectCls =
  'w-full min-w-0 px-1.5 py-1 text-xs bg-[#111C31] text-white border border-slate-700 rounded-md focus:outline-none focus:ring-1 focus:ring-emerald-500 cursor-pointer';

const headerRowBaseCls =
  'sticky top-0 z-10 grid gap-1.5 items-center text-center bg-[#0F1A2E] border border-emerald-500/30 rounded-md px-1.5 py-1 text-[10px] font-semibold uppercase tracking-wide text-emerald-300 [&>span]:whitespace-nowrap [&>span]:overflow-hidden';

const mobileFieldLblCls =
  'hidden';

const TJRA_GRID_COLS =
  'grid-cols-[84px_78px_minmax(130px,1.5fr)_minmax(118px,1.15fr)_48px_48px_50px_minmax(96px,1.05fr)_26px]';
const AUTH_GRID_COLS =
  'grid-cols-[84px_78px_minmax(145px,1.6fr)_minmax(122px,1.15fr)_108px_58px]';
const TWO_DATE_GRID_COLS =
  'grid-cols-[84px_78px_minmax(130px,1.4fr)_minmax(118px,1.1fr)_104px_104px_58px]';
const LEAVE_GRID_COLS =
  'grid-cols-[84px_78px_minmax(125px,1.4fr)_minmax(116px,1.1fr)_100px_100px_50px_70px_86px_58px]';
const OCC_GRID_COLS =
  'grid-cols-[84px_78px_minmax(150px,1.5fr)_minmax(130px,1.2fr)_58px]';

function computeInclusiveDays(fromStr: string, toStr: string): string | null {
  const dFrom = parseFlexibleDate(fromStr);
  const dTo = parseFlexibleDate(toStr);
  if (!dFrom || !dTo) return null;
  const diffMs = dTo.getTime() - dFrom.getTime();
  const days = Math.round(diffMs / (1000 * 60 * 60 * 24)) + 1;
  if (days <= 0) return null;
  return String(days).padStart(2, '0');
}

// A date shifted by whole years, kept in the DD.MM.YY style the POR uses —
// an R/L leave's linked Rec Allce row defaults its Last From / Last To to the
// same leave dates 3 years earlier (the recreation leave cycle).
function shiftDateStrYears(dateStr: string, years: number): string {
  const parsed = parseFlexibleDate((dateStr ?? '').trim());
  if (!parsed) return '';
  const shifted = new Date(
    parsed.getFullYear() + years,
    parsed.getMonth(),
    parsed.getDate(),
  );
  return formatDateByPattern(shifted, 'DD.MM.YY');
}

function addOneDayFormatted(dateStr: string): string {
  const parsed = parseFlexibleDate(dateStr);
  if (!parsed) return '';
  const next = new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate() + 1);
  return formatDateByPattern(next, 'DD.MM.YY');
}

function shiftDateFormatted(dateStr: string, deltaDays: number): string {
  const parsed = parseFlexibleDate(dateStr);
  if (!parsed) return '';
  const next = new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate() + deltaDays);
  return formatDateByPattern(next, 'DD.MM.YY');
}

// 'K' Leave date trio: filling any two of From / To / Days auto-fills the third.
// Editing Days re-derives To from From (From stays the anchor) when both exist.
function withLeaveTrioFilled(
  row: PorLeaveRow,
  changed: 'from' | 'to' | 'days',
): PorLeaveRow {
  const from = (row.from ?? '').trim();
  const to = (row.to ?? '').trim();
  const daysNum = parseDayInt(row.days);
  if (changed === 'days') {
    if (from && daysNum > 0) {
      const nextTo = shiftDateFormatted(from, daysNum - 1);
      return nextTo ? { ...row, to: nextTo } : row;
    }
    if (to && daysNum > 0) {
      const nextFrom = shiftDateFormatted(to, -(daysNum - 1));
      return nextFrom ? { ...row, from: nextFrom } : row;
    }
    return row;
  }
  if (from && to) {
    const days = computeInclusiveDays(from, to);
    return days ? { ...row, days } : row;
  }
  if (changed === 'from' && from && daysNum > 0) {
    const nextTo = shiftDateFormatted(from, daysNum - 1);
    return nextTo ? { ...row, to: nextTo } : row;
  }
  if (changed === 'to' && to && daysNum > 0) {
    const nextFrom = shiftDateFormatted(to, -(daysNum - 1));
    return nextFrom ? { ...row, from: nextFrom } : row;
  }
  return row;
}

function isRecreationLeave(kind: string | undefined): boolean {
  return (kind ?? '').trim().toUpperCase() === 'R/L';
}

function sameText(a: string | undefined, b: string | undefined): boolean {
  return (a ?? '').trim().toLowerCase() === (b ?? '').trim().toLowerCase();
}

// Two leave periods must not coincide: same member may hold multiple leaves,
// but their From–To ranges may not match or overlap.
function leavePeriodsOverlap(
  aFrom: string,
  aTo: string,
  bFrom: string,
  bTo: string,
): boolean {
  const aF = parseFlexibleDate(aFrom);
  const aT = parseFlexibleDate(aTo);
  const bF = parseFlexibleDate(bFrom);
  const bT = parseFlexibleDate(bTo);
  if (!aF || !aT || !bF || !bT) {
    return sameText(aFrom, bFrom) && sameText(aTo, bTo);
  }
  return aF.getTime() <= bT.getTime() && bF.getTime() <= aT.getTime();
}

function parseDayInt(val: string | undefined): number {
  const s = (val ?? '').trim();
  if (!s || s === '-') return 0;
  const digits = s.replace(/\D/g, '');
  if (!digits) return 0;
  const n = Number.parseInt(digits, 10);
  return Number.isNaN(n) ? 0 : Math.max(0, n);
}

function formatPorDay(n: number, dashIfZero = false): string {
  if (n <= 0) return dashIfZero ? '-' : '00';
  return String(n).padStart(2, '0');
}

function buildTjraSplit(
  totalDaysNum: number,
  desiredTjra?: number,
): { tjra: string; lra: string; total: string } {
  if (totalDaysNum <= 0) {
    return { tjra: '', lra: '', total: '' };
  }
  const tjraNum =
    desiredTjra === undefined
      ? Math.min(2, totalDaysNum)
      : Math.max(0, Math.min(totalDaysNum, desiredTjra));
  const lraNum = totalDaysNum - tjraNum;
  return {
    tjra: formatPorDay(tjraNum, true),
    lra: formatPorDay(lraNum, true),
    total: formatPorDay(totalDaysNum, false),
  };
}

function makeLeaveId(): string {
  return `lve-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function makeMarriageId(): string {
  return `mar-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function makeRowId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function isLeaveRowComplete(r: PorLeaveRow): boolean {
  return Boolean(
    r.bd_no.trim() &&
      r.rank.trim() &&
      r.name.trim() &&
      r.trade.trim() &&
      r.from.trim() &&
      r.to.trim() &&
      r.days.trim() &&
      r.kind.trim(),
  );
}

function isTjraRowComplete(r: PorTjraRow): boolean {
  return Boolean(
    r.bd_no.trim() &&
      r.rank.trim() &&
      r.name.trim() &&
      r.trade.trim() &&
      r.total.trim() &&
      r.places.trim() &&
      (r.tjra.trim() || r.lra.trim()),
  );
}

function isMlrAuthRowComplete(r: PorMlrAuthRow): boolean {
  return Boolean(
    r.bd_no.trim() && r.rank.trim() && r.name.trim() && r.trade.trim() && r.wef.trim(),
  );
}

function isMlrContRowComplete(r: PorMlrContRow): boolean {
  return Boolean(
    r.bd_no.trim() &&
      r.rank.trim() &&
      r.name.trim() &&
      r.trade.trim() &&
      r.dt_ceased.trim() &&
      r.dt_cont.trim(),
  );
}

function isRecRowComplete(r: PorRecAllceRow): boolean {
  return Boolean(
    r.bd_no.trim() &&
      r.rank.trim() &&
      r.name.trim() &&
      r.trade.trim() &&
      r.last_from.trim() &&
      r.last_to.trim(),
  );
}

function isHraRowComplete(r: PorHraRow): boolean {
  return Boolean(
    r.bd_no.trim() && r.rank.trim() && r.name.trim() && r.trade.trim() && r.wef.trim(),
  );
}

function isOccEntryComplete(e: PorOccurrenceEntry, tab: OccurrenceSubTab): boolean {
  if (!(e.bd_no.trim() && e.rank.trim() && e.name.trim() && e.trade_gp.trim())) {
    return false;
  }
  if (tab === 'marriage') {
    return Boolean(
      ((e.wife_name ?? '').trim() &&
        (e.wife_father ?? '').trim() &&
        (e.wife_mother ?? '').trim() &&
        (e.wife_vill ?? '').trim() &&
        (e.wife_po ?? '').trim() &&
        (e.wife_ps ?? '').trim() &&
        (e.wife_dist ?? '').trim() &&
        (e.marriage_date ?? '').trim()) ||
        e.occurrence.trim(),
    );
  }
  if (tab === 'child') {
    return Boolean(
      ((e.child_wife ?? '').trim() &&
        (e.child_name ?? '').trim() &&
        (e.child_gender ?? '').trim() &&
        (e.child_dob ?? '').trim() &&
        (e.child_place ?? '').trim()) ||
        e.occurrence.trim(),
    );
  }
  if (tab === 'name_change') {
    return Boolean(
      ((e.nc_relation ?? '').trim() &&
        (e.nc_new ?? '').trim() &&
        (e.nc_old ?? '').trim()) ||
        e.occurrence.trim(),
    );
  }
  return Boolean(
    ((e.pun_type ?? '').trim() &&
      (e.pun_by ?? '').trim() &&
      (e.pun_date ?? '').trim() &&
      (e.pun_details ?? '').trim()) ||
      e.occurrence.trim(),
  );
}

// 'M' Child: "Wife of the m/n airman {wife} blessed with a {male/female} child
// named '{NAME}' on {dob} at his village home {place}. Auth: {auth}."
function buildChildOccurrenceText(e: PorOccurrenceEntry): string {
  const wife = (e.child_wife ?? '').trim();
  const name = (e.child_name ?? '').trim();
  const gender = (e.child_gender ?? '').trim().toLowerCase();
  const dob = (e.child_dob ?? '').trim();
  const place = (e.child_place ?? '').trim();
  const auth = (e.child_auth ?? '').trim().replace(/\.$/, '');
  if (!wife || !name || !gender || !dob || !place) return '';
  return `Wife of the m/n airman ${wife} blessed with a ${gender} child named '${name.toUpperCase()}' on ${dob} at his village home ${place}.${auth ? ` Auth: ${auth}.` : ''}`;
}

// 'N' Name Change: "Amdt to read the name of his {relation} as '{NEW}' instead
// of '{OLD}'. Auth: {auth}."
function buildNameChangeOccurrenceText(e: PorOccurrenceEntry): string {
  const relation = (e.nc_relation ?? '').trim();
  const nw = (e.nc_new ?? '').trim();
  const old = (e.nc_old ?? '').trim();
  const auth = (e.nc_auth ?? '').trim().replace(/\.$/, '');
  if (!relation || !nw || !old) return '';
  return `Amdt to read the name of his ${relation} as '${nw.toUpperCase()}' instead of '${old.toUpperCase()}'.${auth ? ` Auth: ${auth}.` : ''}`;
}

// 'W' Punishment: "Issued with '{type}' by {by} on {date}. {details} Auth: {auth}."
function buildPunishmentOccurrenceText(e: PorOccurrenceEntry): string {
  const type = (e.pun_type ?? '').trim();
  const by = (e.pun_by ?? '').trim();
  const date = (e.pun_date ?? '').trim();
  const details = (e.pun_details ?? '').trim();
  const auth = (e.pun_auth ?? '').trim().replace(/\.$/, '');
  if (!type || !by || !date) return '';
  let out = `Issued with '${type}' by ${by} on ${date}.`;
  if (details) out += ` ${details}${/[.!?]$/.test(details) ? '' : '.'}`;
  if (auth) out += ` Auth: ${auth}.`;
  return out;
}

function buildOccurrenceTextForTab(
  e: PorOccurrenceEntry,
  tab: OccurrenceSubTab,
): string {
  if (tab === 'marriage') return buildMarriageOccurrenceText(e);
  if (tab === 'child') return buildChildOccurrenceText(e);
  if (tab === 'name_change') return buildNameChangeOccurrenceText(e);
  return buildPunishmentOccurrenceText(e);
}

// Legacy free-text entries: recover the structured fields from the printed
// description so Edit opens with the fields filled in.
function parseChildOccurrenceFields(
  text: string,
): Partial<PorOccurrenceEntry> | null {
  const m = (text || '').match(
    /Wife of the m\/n airman (.+?) blessed with a (male|female) child named '([^']+)' on (.+?) at his village home (.+?)\.(?:\s*Auth:\s*(.+?))?\s*$/i,
  );
  if (!m) return null;
  return {
    child_wife: m[1].trim(),
    child_gender: m[2].toLowerCase() === 'male' ? 'Male' : 'Female',
    child_name: m[3].trim(),
    child_dob: m[4].trim(),
    child_place: m[5].trim(),
    child_auth: (m[6] ?? 'Birth Cert & AOC').trim().replace(/\.$/, ''),
  };
}

function parseNameChangeOccurrenceFields(
  text: string,
): Partial<PorOccurrenceEntry> | null {
  const m = (text || '').match(
    /Amdt to read the name of his (.+?) as '([^']+)' instead of '([^']+)'\.(?:\s*Auth:\s*(.+?))?\s*$/i,
  );
  if (!m) return null;
  return {
    nc_relation: m[1].trim(),
    nc_new: m[2].trim(),
    nc_old: m[3].trim(),
    nc_auth: (m[4] ?? 'Birth Cert and AOC').trim().replace(/\.$/, ''),
  };
}

function parsePunishmentOccurrenceFields(
  text: string,
): Partial<PorOccurrenceEntry> | null {
  const m = (text || '').match(
    /Issued with '([^']+)' by (.+?) on (\d{1,2} \w{3} \d{2,4})\.?\s*([\s\S]*)$/,
  );
  if (!m) return null;
  let rest = (m[4] ?? '').trim();
  let auth = '';
  const am = rest.match(/^([\s\S]*?)\s*Auth:\s*(.+?)\.?\s*$/);
  if (am) {
    rest = am[1].trim();
    auth = am[2].trim();
  }
  return {
    pun_type: m[1].trim(),
    pun_by: m[2].trim(),
    pun_date: m[3].trim(),
    pun_details: rest,
    pun_auth: auth,
  };
}

function stripTradeGroup(tradeGp: string): string {
  return (tradeGp ?? '').replace(/\s*\([^)]*\)\s*$/, '').trim();
}

function formatMarriageDateAsWef(dateStr: string): string {
  const trimmed = (dateStr ?? '').trim();
  if (!trimmed) return '';
  const parsed = parseFlexibleDate(trimmed);
  if (!parsed) return trimmed;
  return formatDateByPattern(parsed, 'DD.MM.YY');
}

function matchesLeaveLink(
  linkedId: string | undefined,
  leave: PorLeaveRow,
): boolean {
  return Boolean(linkedId && leave.id && linkedId === leave.id);
}

const EXCLUDED_OPTION_LABELS = new Set([
  'trade',
  'rank',
  'rk',
  'kind',
  'trade (gp)',
]);

function mergeUniqueOptions(groups: string[][]): string[] {
  const result: string[] = [];
  const seenLower = new Set<string>();
  for (const grp of groups) {
    for (const raw of grp) {
      const trimmed = (raw ?? '').trim();
      if (!trimmed) continue;
      const lower = trimmed.toLowerCase();
      if (EXCLUDED_OPTION_LABELS.has(lower)) continue;
      if (!seenLower.has(lower)) {
        seenLower.add(lower);
        result.push(trimmed);
      }
    }
  }
  return result;
}

interface OptionSelectProps {
  value: string;
  options: string[];
  placeholder: string;
  ariaLabel: string;
  centered?: boolean;
  onChange: (nextVal: string) => void;
}

const OptionSelect: React.FC<OptionSelectProps> = ({
  value,
  options,
  placeholder,
  ariaLabel,
  centered = false,
  onChange,
}) => {
  const [customActive, setCustomActive] = useState(false);
  const [draft, setDraft] = useState('');

  const matched =
    options.find((opt) => opt.toLowerCase() === value.trim().toLowerCase()) ?? '';
  const displayOptions =
    value.trim() && !matched ? [...options, value.trim()] : options;
  const effectiveValue = matched || value.trim();

  if (customActive) {
    return (
      <input
        type="text"
        autoFocus
        value={draft}
        placeholder={placeholder}
        aria-label={ariaLabel}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => {
          const trimmed = draft.trim();
          if (trimmed) onChange(trimmed);
          setCustomActive(false);
          setDraft('');
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            const trimmed = draft.trim();
            if (trimmed) onChange(trimmed);
            setCustomActive(false);
            setDraft('');
          } else if (e.key === 'Escape') {
            setCustomActive(false);
            setDraft('');
          }
        }}
        className={`${inputCls} ${centered ? 'text-center' : ''}`}
      />
    );
  }

  return (
    <select
      value={effectiveValue}
      aria-label={ariaLabel}
      onChange={(e) => {
        if (e.target.value === '__custom__') {
          setDraft(value);
          setCustomActive(true);
        } else {
          onChange(e.target.value);
        }
      }}
      className={`${selectCls} ${effectiveValue ? 'text-white' : 'text-slate-400'} ${centered ? 'text-center' : ''}`}
    >
      {!effectiveValue && (
        <option value="" disabled hidden>
          Select
        </option>
      )}
      {displayOptions.map((opt) => (
        <option key={opt} value={opt} className="text-slate-100 bg-[#111C31]">
          {opt}
        </option>
      ))}
      <option value="__custom__" className="text-emerald-300 bg-[#111C31]">+ Custom...</option>
    </select>
  );
};

interface PlainSelectProps {
  value: string;
  options: string[];
  placeholder: string;
  ariaLabel: string;
  centered?: boolean;
  onChange: (nextVal: string) => void;
}

// Fixed-list select with NO "+ Custom..." entry (used for Kind of Leave and
// Living Status, whose lists must stay exactly as given).
const PlainSelect: React.FC<PlainSelectProps> = ({
  value,
  options,
  placeholder,
  ariaLabel,
  centered = false,
  onChange,
}) => {
  const matched =
    options.find((opt) => opt.toLowerCase() === value.trim().toLowerCase()) ?? '';
  const effectiveValue = matched || value.trim();
  const displayOptions =
    effectiveValue && !matched ? [...options, effectiveValue] : options;
  return (
    <select
      value={effectiveValue}
      aria-label={ariaLabel}
      onChange={(e) => onChange(e.target.value)}
      className={`${selectCls} ${effectiveValue ? 'text-white' : 'text-slate-400'} ${centered ? 'text-center' : ''}`}
    >
      {!effectiveValue && (
        <option value="" disabled hidden>
          Select
        </option>
      )}
      {displayOptions.map((opt) => (
        <option key={opt} value={opt} className="text-slate-100 bg-[#111C31]">
          {opt}
        </option>
      ))}
    </select>
  );
};

interface FilterSortBarProps {
  searchQuery: string;
  onSearchChange: (val: string) => void;
  shownCount: number;
  totalCount: number;
  placeholder?: string;
  /** Big, easy-to-see Add button shown where the sort toggle used to be. */
  addLabel?: string;
  onAdd?: () => void;
}

const FilterSortBar: React.FC<FilterSortBarProps> = ({
  searchQuery,
  onSearchChange,
  shownCount,
  totalCount,
  placeholder = 'Search BD No, Rank, Name, Trade...',
  addLabel,
  onAdd,
}) => (
  <div className="flex items-center justify-between gap-2 bg-[#0B1424] border border-slate-800/90 rounded-md px-2 py-1.5">
    <div className="relative w-[46%] sm:w-60 shrink min-w-0">
      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
      <input
        type="text"
        value={searchQuery}
        onChange={(e) => onSearchChange(e.target.value)}
        placeholder={placeholder}
        className="w-full pl-7 pr-7 py-1 text-xs bg-[#111C31] text-white placeholder-slate-400 border border-slate-700/80 rounded-md focus:outline-none focus:ring-1 focus:ring-emerald-500"
      />
      {searchQuery && (
        <button
          type="button"
          onClick={() => onSearchChange('')}
          title="Clear search"
          aria-label="Clear search"
          className="absolute right-1.5 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-white"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
    <div className="flex items-center gap-2 shrink-0 ml-auto">
      <span className="hidden sm:inline text-[11px] text-slate-400 tabular-nums">
        {searchQuery.trim() ? `${shownCount} / ${totalCount}` : `${totalCount} rows`}
      </span>
      {onAdd ? (
        <button
          type="button"
          onClick={onAdd}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-semibold text-emerald-950 bg-emerald-500 rounded-md hover:bg-emerald-400 shadow"
        >
          <Plus className="w-4 h-4" />
          <span>{addLabel ?? 'Add Entry'}</span>
        </button>
      ) : null}
    </div>
  </div>
);

interface AddModalProps {
  title: string;
  subtitle: string;
  error: string | null;
  submitLabel?: string;
  onClose: () => void;
  onSubmit: () => void;
  children: React.ReactNode;
}

// Shared full-window modal for every "Add" in Combined POR (Night Count State
// "Add Airman" style): nothing is added until Submit; Cancel adds nothing.
const AddModal: React.FC<AddModalProps> = ({
  title,
  subtitle,
  error,
  submitLabel = 'Submit — Add Row',
  onClose,
  onSubmit,
  children,
}) => (
  <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
    <div className="bg-[#0b1424] border border-slate-700 w-full max-w-lg rounded-xl shadow-2xl p-5 text-slate-200 max-h-[92vh] overflow-y-auto">
      <div className="flex items-start justify-between pb-2 mb-3 border-b border-slate-800">
        <div>
          <h3 className="font-bold text-sm text-slate-100">{title}</h3>
          <p className="text-[11px] text-slate-400">{subtitle}</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1 text-slate-400 hover:text-white rounded hover:bg-slate-800"
          title="Close"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
      {error && (
        <div className="mb-3 p-2.5 rounded bg-rose-950/70 border border-rose-800/80 text-rose-300 text-xs">
          {error}
        </div>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit();
        }}
        className="space-y-3"
      >
        {children}
        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 text-xs font-medium text-slate-300 bg-slate-800/60 border border-slate-700 rounded-md hover:bg-slate-800"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="px-3.5 py-1.5 text-xs font-semibold text-emerald-950 bg-emerald-500 rounded-md hover:bg-emerald-400"
          >
            {submitLabel}
          </button>
        </div>
      </form>
    </div>
  </div>
);

// Confirmation popup for every Remove / Clear action: nothing is deleted
// until the user confirms here.
const ConfirmDialog: React.FC<{
  message: string;
  onCancel: () => void;
  onConfirm: () => void;
}> = ({ message, onCancel, onConfirm }) => (
  <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
    <div className="bg-[#0b1424] border border-rose-800/60 w-full max-w-sm rounded-xl shadow-2xl p-5 text-slate-200">
      <h3 className="font-bold text-sm text-rose-300 mb-1.5">Are you sure?</h3>
      <p className="text-xs text-slate-300 leading-relaxed">{message}</p>
      <div className="flex items-center justify-end gap-2 pt-4">
        <button
          type="button"
          onClick={onCancel}
          className="px-3 py-1.5 text-xs font-medium text-slate-300 bg-slate-800/60 border border-slate-700 rounded-md hover:bg-slate-800"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={onConfirm}
          className="px-3.5 py-1.5 text-xs font-semibold text-white bg-rose-600 rounded-md hover:bg-rose-500"
        >
          Yes, Remove
        </button>
      </div>
    </div>
  </div>
);

// Edit + Remove buttons shown on read-only rows (TJRA / Rec Allce rows keep
// inline editing, so they only use the Remove half via onRemove).
const RowActionButtons: React.FC<{
  onEdit?: () => void;
  onRemove: () => void;
}> = ({ onEdit, onRemove }) => (
  <div className="flex items-center gap-1.5 shrink-0">
    {onEdit ? (
      <button
        type="button"
        onClick={onEdit}
        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-sky-300 bg-sky-500/10 border border-sky-500/40 rounded-md hover:bg-sky-500/20"
        title="Edit in a separate window"
      >
        <Pencil className="w-3.5 h-3.5" />
        <span>Edit</span>
      </button>
    ) : null}
    <button
      type="button"
      onClick={onRemove}
      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-rose-300 bg-rose-500/10 border border-rose-500/40 rounded-md hover:bg-rose-500/20"
      title="Remove this row"
    >
      <Trash2 className="w-3.5 h-3.5" />
      <span>Remove</span>
    </button>
  </div>
);

// Read-only value cell used by the table-style POR rows (values are shown in
// the old table layout; editing happens only through the Edit icon's modal).
const roCellCls =
  'w-full min-w-0 px-2 py-1.5 text-xs bg-[#091120] text-slate-200 border border-slate-700/70 rounded-md truncate select-none';

// Icon-only Edit / Remove buttons placed in the last column of a table row.
const RowIconButtons: React.FC<{
  onEdit: () => void;
  onRemove: () => void;
}> = ({ onEdit, onRemove }) => (
  <div className="flex items-center gap-1">
    <button
      type="button"
      onClick={onEdit}
      className="p-1.5 text-sky-300 bg-sky-500/10 border border-sky-500/40 rounded-md hover:bg-sky-500/20"
      title="Edit"
    >
      <Pencil className="w-3.5 h-3.5" />
    </button>
    <button
      type="button"
      onClick={onRemove}
      className="p-1.5 text-rose-300 bg-rose-500/10 border border-rose-500/40 rounded-md hover:bg-rose-500/20"
      title="Remove"
    >
      <Trash2 className="w-3.5 h-3.5" />
    </button>
  </div>
);

export const PorCombinedEditor: React.FC<PorCombinedEditorProps> = ({
  activeSection,
  data,
  ranks,
  trades,
  personnel = [],
  defaultUnit,
  onUpsertAirman,
  onChange,
  onHeaderFieldChange,
  onLoadSample,
  occLock,
  allceLock,
}) => {
  const [allceTabState, setAllceTab] = useState<AllowanceSubTab>('tjra');
  const allceTab: AllowanceSubTab = allceLock
    ? allceLock.includes(allceTabState)
      ? allceTabState
      : allceLock[0]
    : allceTabState;
  const [occTabState, setOccTab] = useState<OccurrenceSubTab>('marriage');
  const occTab = occLock ?? occTabState;
  const [searchQuery, setSearchQuery] = useState('');
  const [draftIds, setDraftIds] = useState<Record<string, true>>({});
  // Edit-mode state: rows are read-only until Edit is clicked; Edit reopens the
  // section's modal prefilled. null = the modal is in "Add" mode.
  const [editingLeaveIdx, setEditingLeaveIdx] = useState<number | null>(null);
  const [editingDistrIdx, setEditingDistrIdx] = useState<number | null>(null);
  const [editingMlrAuthIdx, setEditingMlrAuthIdx] = useState<number | null>(null);
  const [editingHraIdx, setEditingHraIdx] = useState<number | null>(null);
  const [editingOccId, setEditingOccId] = useState<string | null>(null);
  const [showMlrContModal, setShowMlrContModal] = useState(false);
  const [mlrContDraft, setMlrContDraft] = useState<PorMlrContRow | null>(null);
  const [mlrContError, setMlrContError] = useState<string | null>(null);
  const [editingMlrContIdx, setEditingMlrContIdx] = useState<number | null>(null);
  // Shared remove/clear confirmation: nothing is deleted until confirmed.
  const [confirmState, setConfirmState] = useState<{
    message: string;
    action: () => void;
  } | null>(null);
  const requestConfirm = (message: string, action: () => void) =>
    setConfirmState({ message, action });
  const [addedSeqMap, setAddedSeqMap] = useState<Record<string, number>>({});
  const [showAddLeaveModal, setShowAddLeaveModal] = useState(false);
  const [addLeaveDraft, setAddLeaveDraft] = useState<PorLeaveRow | null>(null);
  const [addLeaveError, setAddLeaveError] = useState<string | null>(null);
  // Drafts for the other "Add" modals (one per section, each with its own fields).
  const [showAddDistrModal, setShowAddDistrModal] = useState(false);
  const [distrDraft, setDistrDraft] = useState<{ office: string; copies: string } | null>(null);
  const [distrError, setDistrError] = useState<string | null>(null);
  const [showAddTjraModal, setShowAddTjraModal] = useState(false);
  const [tjraDraft, setTjraDraft] = useState<PorTjraRow | null>(null);
  const [tjraError, setTjraError] = useState<string | null>(null);
  const [showAddMlrAuthModal, setShowAddMlrAuthModal] = useState(false);
  const [mlrAuthDraft, setMlrAuthDraft] = useState<PorMlrAuthRow | null>(null);
  const [mlrAuthError, setMlrAuthError] = useState<string | null>(null);
  const [showAddRecModal, setShowAddRecModal] = useState(false);
  const [recDraft, setRecDraft] = useState<PorRecAllceRow | null>(null);
  const [recError, setRecError] = useState<string | null>(null);
  const [showAddHraModal, setShowAddHraModal] = useState(false);
  const [hraDraft, setHraDraft] = useState<PorHraRow | null>(null);
  const [hraError, setHraError] = useState<string | null>(null);
  const [showAddOccModal, setShowAddOccModal] = useState(false);
  const [addOccTab, setAddOccTab] = useState<OccurrenceSubTab>('marriage');
  const [occDraft, setOccDraft] = useState<PorOccurrenceEntry | null>(null);
  const [occError, setOccError] = useState<string | null>(null);
  const seqCounterRef = useRef(1);
  const editedRowKeysRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    setSearchQuery('');
  }, [activeSection, allceTab, occTab]);

  const rankOptions = useMemo(
    () =>
      mergeUniqueOptions([
        POR_CANONICAL_RANKS,
        ranks,
        DEFAULT_BAF_RANKS,
        data.tjra_rows.map((r) => r.rank),
        data.mlr_auth_rows.map((r) => r.rank),
        data.mlr_cont_rows.map((r) => r.rank),
        data.rec_allce_rows.map((r) => r.rank),
        data.hra_rows.map((r) => r.rank),
        data.leave_rows.map((r) => r.rank),
        data.marriage_entries.map((r) => r.rank),
        data.child_entries.map((r) => r.rank),
        data.name_change_entries.map((r) => r.rank),
        data.punishment_entries.map((r) => r.rank),
      ]),
    [ranks, data],
  );

  const tradeOptions = useMemo(
    () =>
      mergeUniqueOptions([
        trades,
        DEFAULT_BAF_TRADES,
        POR_EXTRA_TRADES,
        DEFAULT_POR_COMBINED_DATA.tjra_rows.map((r) => r.trade),
        DEFAULT_POR_COMBINED_DATA.mlr_auth_rows.map((r) => r.trade),
        DEFAULT_POR_COMBINED_DATA.hra_rows.map((r) => r.trade),
        data.tjra_rows.map((r) => r.trade),
        data.mlr_auth_rows.map((r) => r.trade),
        data.mlr_cont_rows.map((r) => r.trade),
        data.rec_allce_rows.map((r) => r.trade),
        data.hra_rows.map((r) => r.trade),
        data.leave_rows.map((r) => r.trade),
      ]),
    [trades, data],
  );

  const occTradeGpOptions = useMemo(
    () =>
      mergeUniqueOptions([
        DEFAULT_POR_COMBINED_DATA.marriage_entries.map((e) => e.trade_gp),
        DEFAULT_POR_COMBINED_DATA.child_entries.map((e) => e.trade_gp),
        DEFAULT_POR_COMBINED_DATA.name_change_entries.map((e) => e.trade_gp),
        DEFAULT_POR_COMBINED_DATA.punishment_entries.map((e) => e.trade_gp),
        tradeOptions,
        data.marriage_entries.map((e) => e.trade_gp),
        data.child_entries.map((e) => e.trade_gp),
        data.name_change_entries.map((e) => e.trade_gp),
        data.punishment_entries.map((e) => e.trade_gp),
      ]),
    [tradeOptions, data],
  );

  const leaveKindOptions = useMemo(
    () =>
      mergeUniqueOptions([
        LEAVE_KIND_OPTIONS,
        data.leave_rows.map((r) => r.kind),
      ]),
    [data.leave_rows],
  );

  const leaveById = useMemo(() => {
    const map = new Map<string, PorLeaveRow>();
    for (const l of data.leave_rows) {
      if (l.id) map.set(l.id, l);
    }
    return map;
  }, [data.leave_rows]);

  const marriageById = useMemo(() => {
    const map = new Map<string, PorOccurrenceEntry>();
    for (const m of data.marriage_entries) {
      if (m.id) map.set(m.id, m);
    }
    return map;
  }, [data.marriage_entries]);

  const registerNewDraft = (...rowKeys: string[]) => {
    const seq = seqCounterRef.current++;
    setAddedSeqMap((prev) => {
      const next = { ...prev };
      for (const k of rowKeys) next[k] = seq;
      return next;
    });
    setDraftIds((prev) => {
      const next: Record<string, true> = { ...prev };
      for (const k of rowKeys) next[k] = true;
      return next;
    });
  };

  const releaseDraftKey = (rowKey: string) => {
    if (!rowKey) return;
    setDraftIds((prev) => {
      if (!prev[rowKey]) return prev;
      const copy = { ...prev };
      delete copy[rowKey];
      return copy;
    });
  };

  // Lists always show newest first (drafts / incomplete rows pinned on top);
  // there is no seniority sort in the editor — seniority applies in the
  // printed document only.
  const buildVisibleEntries = <T extends { rank: string; bd_no: string }>(
    entries: Array<{ row: T; idx: number }>,
    getKey: (row: T, idx: number) => string,
    getSearchText: (row: T) => string,
    isCompleteFn: (row: T) => boolean,
  ) => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = q
      ? entries.filter(({ row, idx }) => {
          const key = getKey(row, idx);
          return Boolean(draftIds[key]) || getSearchText(row).toLowerCase().includes(q);
        })
      : entries;

    const rest: Array<{ row: T; idx: number; key: string }> = filtered.map((item) => ({
      ...item,
      key: getKey(item.row, item.idx),
    }));

    rest.sort((a, b) => {
      const aPinned = Boolean(draftIds[a.key]) || !isCompleteFn(a.row);
      const bPinned = Boolean(draftIds[b.key]) || !isCompleteFn(b.row);
      if (aPinned !== bPinned) return aPinned ? -1 : 1;
      const seqDiff = (addedSeqMap[b.key] ?? 0) - (addedSeqMap[a.key] ?? 0);
      if (seqDiff !== 0) return seqDiff;
      return b.idx - a.idx;
    });

    return rest;
  };

  const bdDatalistId = 'por-airmen-bd-datalist';
  const sortedPersonnelOptions = useMemo(() => sortBySeniority(personnel), [personnel]);

  const markRowEdited = (rowKey: string) => {
    if (rowKey) editedRowKeysRef.current.add(rowKey);
  };

  const applyBdChangeForStandardRow = <
    T extends { bd_no: string; rank: string; name: string; trade: string },
  >(
    row: T,
    nextBd: string,
    rowKey: string,
  ): T => {
    const matched = findPersonByBdNo(personnel, nextBd);
    if (matched) {
      editedRowKeysRef.current.add(rowKey);
      const engRank = toEnglishRank(matched.rank, rankOptions);
      const engTrade = toEnglishTrade(matched.trade, tradeOptions);
      return {
        ...row,
        bd_no: nextBd,
        rank: engRank || row.rank,
        name: matched.name || row.name,
        trade: engTrade || row.trade,
      };
    }
    const prevNorm = normalizeBdNo(row.bd_no);
    const nextNorm = normalizeBdNo(nextBd);
    if (prevNorm && prevNorm !== nextNorm) {
      // Avoid associating a previous airman's name with a newly typed BD No until name/details are edited
      editedRowKeysRef.current.delete(rowKey);
    } else if (!prevNorm && row.name.trim() && nextNorm.length >= 4) {
      editedRowKeysRef.current.add(rowKey);
    }
    return { ...row, bd_no: nextBd };
  };

  /** TJRA "Places" auto-fills with the member's Home District from the Member Database. */
  const homeDistrictForBd = (bdNo: string): string => {
    const person = findPersonByBdNo(personnel, bdNo);
    return (person?.permanent_district ?? '').trim();
  };

  // A Places value typed in TJRA becomes the member's Home District in the
  // Member Database (write-back through the shared airman upsert).
  const syncPlacesToMemberDb = (row: {
    bd_no: string;
    rank: string;
    name: string;
    trade: string;
    places?: string;
  }) => {
    if (!onUpsertAirman) return;
    const places = (row.places || '').trim();
    const bd = normalizeBdNo(row.bd_no || '');
    if (!places || !bd) return;
    const person = findPersonByBdNo(personnel, bd);
    if (person && (person.permanent_district || '').trim() === places) return;
    void onUpsertAirman({
      bd_no: bd,
      rank: row.rank,
      name: row.name,
      trade: row.trade,
      unit: data.unit?.trim() || defaultUnit,
      permanent_district: places,
    });
  };

  const applyBdChangeForOccRow = (
    entry: PorOccurrenceEntry,
    nextBd: string,
    rowKey: string,
  ): PorOccurrenceEntry => {
    const matched = findPersonByBdNo(personnel, nextBd);
    if (matched) {
      editedRowKeysRef.current.add(rowKey);
      const engRank = toEnglishRank(matched.rank, rankOptions);
      const engTrade = toEnglishTrade(matched.trade, tradeOptions);
      const matchedTradeGp = engTrade
        ? occTradeGpOptions.find(
            (opt) => stripTradeGroup(opt).toLowerCase() === engTrade.toLowerCase(),
          ) ?? engTrade
        : entry.trade_gp;
      return {
        ...entry,
        bd_no: nextBd,
        rank: engRank || entry.rank,
        name: matched.name || entry.name,
        trade_gp: matchedTradeGp || entry.trade_gp,
      };
    }
    const prevNorm = normalizeBdNo(entry.bd_no);
    const nextNorm = normalizeBdNo(nextBd);
    if (prevNorm && prevNorm !== nextNorm) {
      editedRowKeysRef.current.delete(rowKey);
    } else if (!prevNorm && entry.name.trim() && nextNorm.length >= 4) {
      editedRowKeysRef.current.add(rowKey);
    }
    return { ...entry, bd_no: nextBd };
  };

  const upsertRowAirmanIfEdited = (
    row: { bd_no: string; rank: string; name: string; trade?: string; trade_gp?: string },
    rowKey: string,
  ) => {
    if (!onUpsertAirman || !editedRowKeysRef.current.has(rowKey)) return;
    const normBd = normalizeBdNo(row.bd_no);
    const trimmedName = row.name.trim();
    if (!normBd || normBd.length < 3 || !trimmedName) return;
    editedRowKeysRef.current.delete(rowKey);
    const tradeVal = stripTradeGroup(row.trade ?? row.trade_gp ?? '');
    void onUpsertAirman({
      bd_no: normBd,
      rank: row.rank.trim(),
      name: trimmedName,
      trade: tradeVal,
      unit: data.unit?.trim() || defaultUnit,
    });
  };

  const renderBdDatalist = () => (
    <datalist id={bdDatalistId}>
      {sortedPersonnelOptions.map((p) => (
        <option key={p.id} value={p.bd_no}>
          {`${p.rank ? `${p.rank} ` : ''}${p.name}${p.trade ? ` · ${p.trade}` : ''}`}
        </option>
      ))}
    </datalist>
  );

  const handleRowBlurSort = <
    K extends keyof PorCombinedData,
    T extends { rank: string; bd_no: string; name?: string; trade?: string; trade_gp?: string },
  >(
    field: K,
    row: T,
    rowKey: string,
    isCompleteFn: (r: T) => boolean,
    e: React.FocusEvent<HTMLDivElement>,
  ) => {
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
    upsertRowAirmanIfEdited(
      {
        bd_no: row.bd_no,
        rank: row.rank,
        name: row.name ?? '',
        trade: row.trade,
        trade_gp: row.trade_gp,
      },
      rowKey,
    );
    if (!isCompleteFn(row)) return;
    releaseDraftKey(rowKey);
    const rows = data[field];
    if (!Array.isArray(rows)) return;
    const sorted = sortBySeniority(rows as Array<{ rank: string; bd_no: string }>);
    const changed = sorted.some((item, idx) => item !== rows[idx]);
    if (changed) {
      onChange({ ...data, [field]: sorted });
    }
  };

  const confirmDialog = confirmState ? (
    <ConfirmDialog
      message={confirmState.message}
      onCancel={() => setConfirmState(null)}
      onConfirm={() => {
        const action = confirmState.action;
        setConfirmState(null);
        action();
      }}
    />
  ) : null;

  if (activeSection === 'porc_header') {
    return (
      <div className="space-y-3">
        {confirmDialog}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          <div>
            <label className="block text-[11px] font-medium text-slate-300 mb-1">Unit / Base</label>
            <input
              type="text"
              value={data.unit}
              onChange={(e) => onHeaderFieldChange('unit', e.target.value)}
              className={inputCls}
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-300 mb-1">Serial No</label>
            <input
              type="text"
              value={data.serial_no}
              onChange={(e) => onHeaderFieldChange('serial_no', e.target.value)}
              className={inputCls}
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-300 mb-1">Date (Dt)</label>
            <DatePickerField
              value={data.por_date}
              dateFormat="DD.MM.YY"
              compact
              placeholder="04.11.26"
              ariaLabel="POR Date"
              onChange={(formatted) => onHeaderFieldChange('por_date', formatted)}
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-300 mb-1">PART-II</label>
            <input
              type="text"
              value={data.part2_text}
              onChange={(e) => onHeaderFieldChange('part2_text', e.target.value)}
              className={inputCls}
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-300 mb-1">Signatory Name</label>
            <input
              type="text"
              value={data.signer_name}
              onChange={(e) => onHeaderFieldChange('signer_name', e.target.value)}
              className={inputCls}
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-300 mb-1">Signatory Rank</label>
            <OptionSelect
              value={data.signer_rank}
              options={rankOptions}
              placeholder="Rank"
              ariaLabel="Signatory Rank"
              onChange={(val) => onHeaderFieldChange('signer_rank', val)}
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-300 mb-1">Appointment</label>
            <input
              type="text"
              value={data.signer_appt}
              onChange={(e) => onHeaderFieldChange('signer_appt', e.target.value)}
              className={inputCls}
            />
          </div>
          <div className="flex items-end">
            <button
              type="button"
              onClick={onLoadSample}
              className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 rounded-md hover:bg-emerald-500/20"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Load POR-72 Sample</span>
            </button>
          </div>
        </div>

        <div className="border-t border-slate-800/80 pt-2.5 space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-emerald-400">
              Distribution (Distr:) — Office / Unit &amp; Copies
            </span>
            <button
              type="button"
              onClick={() => {
                setEditingDistrIdx(null);
                setDistrDraft({ office: '', copies: '01 Copy' });
                setDistrError(null);
                setShowAddDistrModal(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-semibold text-emerald-950 bg-emerald-500 rounded-md hover:bg-emerald-400 shadow"
            >
              <Plus className="w-4 h-4" />
              <span>Add Copy</span>
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5">
            {data.distr_rows.map((d, idx) => (
              <div key={idx} className="flex items-center gap-1.5 bg-[#0C1526] border border-slate-800 rounded-md px-2.5 py-2">
                <span className="text-[11px] text-slate-400 w-4 shrink-0">{idx + 1}.</span>
                <span className="flex-1 min-w-0 text-xs text-slate-200 truncate" title={d.office}>
                  {d.office || '—'}
                </span>
                <span className="text-[11px] text-slate-400 shrink-0">{d.copies}</span>
                <RowActionButtons
                  onEdit={() => {
                    setEditingDistrIdx(idx);
                    setDistrDraft({ office: d.office, copies: d.copies });
                    setDistrError(null);
                    setShowAddDistrModal(true);
                  }}
                  onRemove={() =>
                    requestConfirm(
                      `Remove "${d.office}" from the distribution list?`,
                      () =>
                        onChange({
                          ...data,
                          distr_rows: data.distr_rows.filter((_, i) => i !== idx),
                        }),
                    )
                  }
                />
              </div>
            ))}
          </div>
        </div>
        {showAddDistrModal && distrDraft && (
          <AddModal
            title={editingDistrIdx !== null ? 'Edit Distribution Copy' : 'Add Distribution Copy'}
            subtitle="Fill Office / Unit and copies, then Submit."
            error={distrError}
            submitLabel={editingDistrIdx !== null ? 'Submit — Save Changes' : 'Submit — Add Copy'}
            onClose={() => {
              setShowAddDistrModal(false);
              setDistrDraft(null);
              setDistrError(null);
              setEditingDistrIdx(null);
            }}
            onSubmit={() => {
              if (!distrDraft.office.trim()) {
                setDistrError('Office / Unit is required.');
                return;
              }
              if (
                data.distr_rows.some(
                  (x, i) => i !== editingDistrIdx && sameText(x.office, distrDraft.office),
                )
              ) {
                setDistrError('Duplicate entry: this Office / Unit is already in the distribution list.');
                return;
              }
              const saved = {
                office: distrDraft.office.trim(),
                copies: distrDraft.copies.trim() || '01 Copy',
              };
              if (editingDistrIdx !== null) {
                const next = [...data.distr_rows];
                next[editingDistrIdx] = saved;
                onChange({ ...data, distr_rows: next });
              } else {
                onChange({ ...data, distr_rows: [...data.distr_rows, saved] });
              }
              setShowAddDistrModal(false);
              setDistrDraft(null);
              setDistrError(null);
              setEditingDistrIdx(null);
            }}
          >
            <div>
              <label className="block text-[11px] font-medium text-slate-300 mb-1">Office / Unit *</label>
              <input
                value={distrDraft.office}
                placeholder="Office"
                autoFocus
                onChange={(e) => setDistrDraft({ ...distrDraft, office: e.target.value })}
                className={inputCls}
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-300 mb-1">Copies</label>
              <input
                value={distrDraft.copies}
                placeholder="01 Copy"
                onChange={(e) => setDistrDraft({ ...distrDraft, copies: e.target.value })}
                className={inputCls}
              />
            </div>
          </AddModal>
        )}
      </div>
    );
  }

  if (activeSection === 'porc_leave') {
    const updateLeaveRow = (
      idx: number,
      nextRow: PorLeaveRow,
      options?: { sortIfComplete?: boolean },
    ) => {
      const prevRow = data.leave_rows[idx];
      const leaveId = nextRow.id || prevRow.id || makeLeaveId();
      const ensuredNext: PorLeaveRow = { ...nextRow, id: leaveId };
      const nextLeaveRows = [...data.leave_rows];
      nextLeaveRows[idx] = ensuredNext;

      const daysChanged = prevRow.days !== ensuredNext.days;
      const totalDays = parseDayInt(ensuredNext.days);
      const nextDtCeased = ensuredNext.from;
      const nextDtCont = addOneDayFormatted(ensuredNext.to);

      const mappedTjra = data.tjra_rows.map((t) => {
        if (!matchesLeaveLink(t.leaveId, prevRow) && t.leaveId !== leaveId) {
          return t;
        }
        const split = daysChanged
          ? buildTjraSplit(totalDays)
          : buildTjraSplit(totalDays, parseDayInt(t.tjra));
        return {
          ...t,
          leaveId,
          bd_no: ensuredNext.bd_no,
          rank: ensuredNext.rank,
          name: ensuredNext.name,
          trade: ensuredNext.trade,
          // Places auto-fills with the Home District when still blank.
          places: t.places?.trim() ? t.places : homeDistrictForBd(ensuredNext.bd_no) || t.places,
          ...split,
        };
      });

      // MLR Cont applies only to Living Out (L/O) personnel:
      // L/In -> the linked MLR Cont row is removed; L/O -> it is synced,
      // and created only when the status actually switches L/In -> L/O
      // (other edits must not invent MLR rows for leaves that never had one).
      const livingOut = isLeaveLivingOut(ensuredNext);
      const wasLivingIn = getLeaveLivingStatus(prevRow) === 'L/In';
      let mappedMlrCont: PorMlrContRow[];
      if (!livingOut) {
        mappedMlrCont = data.mlr_cont_rows.filter(
          (m) => !matchesLeaveLink(m.leaveId, prevRow) && m.leaveId !== leaveId,
        );
      } else {
        mappedMlrCont = data.mlr_cont_rows.map((m) => {
          if (!matchesLeaveLink(m.leaveId, prevRow) && m.leaveId !== leaveId) {
            return m;
          }
          return {
            ...m,
            leaveId,
            bd_no: ensuredNext.bd_no,
            rank: ensuredNext.rank,
            name: ensuredNext.name,
            trade: ensuredNext.trade,
            dt_ceased: nextDtCeased,
            dt_cont: nextDtCont,
          };
        });
        const hasLinkedMlr = mappedMlrCont.some(
          (m) => matchesLeaveLink(m.leaveId, ensuredNext) || m.leaveId === leaveId,
        );
        if (!hasLinkedMlr && wasLivingIn) {
          mappedMlrCont = [
            {
              leaveId,
              bd_no: ensuredNext.bd_no,
              rank: ensuredNext.rank,
              name: ensuredNext.name,
              trade: ensuredNext.trade,
              dt_ceased: nextDtCeased,
              dt_cont: nextDtCont,
            },
            ...mappedMlrCont,
          ];
        }
      }
      const mlrContEnabledNext =
        livingOut && wasLivingIn ? true : data.mlr_cont_enabled;

      // Rec Allce: an R/L leave carries a linked Rec Allce row whose
      // Last From / Last To default to the leave's own From / To shifted
      // 3 years back. Created when Kind becomes R/L, person fields and the
      // default dates kept in sync (a Rec row whose dates were changed by
      // hand in the Rec section is left alone), and removed again if Kind
      // changes away from R/L while its dates are still the auto defaults.
      const isRL = isRecreationLeave(ensuredNext.kind);
      const wasRL = isRecreationLeave(prevRow.kind);
      const recAutoFrom = shiftDateStrYears(ensuredNext.from, -3);
      const recAutoTo = shiftDateStrYears(ensuredNext.to, -3);
      const recAutoFromPrev = shiftDateStrYears(prevRow.from, -3);
      const recAutoToPrev = shiftDateStrYears(prevRow.to, -3);
      const isRecAuto = (x: PorRecAllceRow) =>
        (!(x.last_from ?? '').trim() && !(x.last_to ?? '').trim()) ||
        ((x.last_from ?? '').trim() === recAutoFromPrev &&
          (x.last_to ?? '').trim() === recAutoToPrev);
      let mappedRec = data.rec_allce_rows;
      let recEnabledNext = data.rec_allce_enabled;
      if (isRL) {
        const hasLinkedRec = mappedRec.some((x) => x.leaveId === leaveId);
        if (hasLinkedRec) {
          mappedRec = mappedRec.map((x) =>
            x.leaveId === leaveId
              ? {
                  ...x,
                  bd_no: ensuredNext.bd_no,
                  rank: ensuredNext.rank,
                  name: ensuredNext.name,
                  trade: ensuredNext.trade,
                  ...(isRecAuto(x)
                    ? { last_from: recAutoFrom, last_to: recAutoTo }
                    : {}),
                }
              : x,
          );
        } else if (!wasRL) {
          // Only the moment Kind switches into R/L creates the row — editing
          // an old R/L leave that never had a linked Rec row must not invent one.
          mappedRec = [
            {
              id: makeRowId('rec'),
              leaveId,
              bd_no: ensuredNext.bd_no,
              rank: ensuredNext.rank,
              name: ensuredNext.name,
              trade: ensuredNext.trade,
              last_from: recAutoFrom,
              last_to: recAutoTo,
            },
            ...mappedRec,
          ];
          recEnabledNext = true;
        }
      } else {
        mappedRec = mappedRec.filter(
          (x) => !(x.leaveId === leaveId && isRecAuto(x)),
        );
      }

      const complete = isLeaveRowComplete(ensuredNext);
      const canSortNow = Boolean(options?.sortIfComplete && complete);
      if (canSortNow) {
        releaseDraftKey(leaveId);
      }

      onChange({
        ...data,
        leave_rows: canSortNow ? sortBySeniority(nextLeaveRows) : nextLeaveRows,
        tjra_rows: canSortNow ? sortBySeniority(mappedTjra) : mappedTjra,
        mlr_cont_enabled: mlrContEnabledNext,
        mlr_cont_rows: canSortNow ? sortBySeniority(mappedMlrCont) : mappedMlrCont,
        rec_allce_enabled: recEnabledNext,
        rec_allce_rows: mappedRec,
      });
    };

    // "Add Leave Row" opens a full modal window (Night Count State "Add Airman"
    // style): nothing is added to the table until the form is submitted.
    const handleAddLeaveRow = () => {
      setEditingLeaveIdx(null);
      setAddLeaveDraft({
        id: makeLeaveId(),
        bd_no: '',
        rank: '',
        name: '',
        trade: '',
        from: '',
        to: '',
        days: '',
        kind: '',
        living_status: '',
      });
      setAddLeaveError(null);
      setShowAddLeaveModal(true);
    };

    const handleSubmitAddLeave = () => {
      const draft = addLeaveDraft;
      if (!draft) return;
      if (!isLeaveRowComplete(draft)) {
        setAddLeaveError(
          'All fields must be filled: BD No, Rank, Name, Trade, From, To, Days and Kind.',
        );
        return;
      }
      if (!(draft.living_status ?? '').trim()) {
        setAddLeaveError('Select Living Status (L/In or L/O) — it has no default.');
        return;
      }
      const overlapping = data.leave_rows.find(
        (l, i) =>
          i !== editingLeaveIdx &&
          sameText(l.bd_no, draft.bd_no) &&
          leavePeriodsOverlap(l.from, l.to, draft.from, draft.to),
      );
      if (overlapping) {
        setAddLeaveError(
          `Duplicate leave: this member already has a leave from ${overlapping.from} to ${overlapping.to}. One member can have multiple leaves, but the From–To period must not match or overlap.`,
        );
        return;
      }
      // Edit mode: write the changes back into the existing row — updateLeaveRow
      // re-syncs the linked TJRA/LRA, MLR Cont and Rec Allce rows.
      if (editingLeaveIdx !== null) {
        const target = data.leave_rows[editingLeaveIdx];
        if (target) {
          const edited: PorLeaveRow = { ...draft, id: target.id || draft.id };
          upsertRowAirmanIfEdited(edited, edited.id || 'edit-leave');
          updateLeaveRow(editingLeaveIdx, edited);
        }
        setShowAddLeaveModal(false);
        setAddLeaveDraft(null);
        setAddLeaveError(null);
        setEditingLeaveIdx(null);
        return;
      }
      const id = draft.id || makeLeaveId();
      const newLeave: PorLeaveRow = { ...draft, id };
      const totalDays = parseDayInt(newLeave.days);
      const split = buildTjraSplit(totalDays);
      const newTjra: PorTjraRow = {
        leaveId: id,
        bd_no: newLeave.bd_no,
        rank: newLeave.rank,
        name: newLeave.name,
        trade: newLeave.trade,
        ...split,
        // Places = the member's Home District (from the Member Database).
        places: homeDistrictForBd(newLeave.bd_no),
      };
      const livingOut = isLeaveLivingOut(newLeave);
      const newMlrCont: PorMlrContRow = {
        leaveId: id,
        bd_no: newLeave.bd_no,
        rank: newLeave.rank,
        name: newLeave.name,
        trade: newLeave.trade,
        dt_ceased: newLeave.from,
        dt_cont: addOneDayFormatted(newLeave.to),
      };
      // R/L leaves also get a Rec Allce row — Last From / Last To default
      // to the leave's From / To shifted 3 years back.
      const isRL = isRecreationLeave(newLeave.kind);
      const newRec: PorRecAllceRow = {
        id: makeRowId('rec'),
        leaveId: id,
        bd_no: newLeave.bd_no,
        rank: newLeave.rank,
        name: newLeave.name,
        trade: newLeave.trade,
        last_from: shiftDateStrYears(newLeave.from, -3),
        last_to: shiftDateStrYears(newLeave.to, -3),
      };
      upsertRowAirmanIfEdited(newLeave, id);
      registerNewDraft(id);
      onChange({
        ...data,
        leave_enabled: true,
        leave_rows: [newLeave, ...data.leave_rows],
        tjra_enabled: true,
        tjra_rows: [newTjra, ...data.tjra_rows],
        mlr_cont_enabled: livingOut ? true : data.mlr_cont_enabled,
        mlr_cont_rows: livingOut
          ? [newMlrCont, ...data.mlr_cont_rows]
          : data.mlr_cont_rows,
        rec_allce_enabled: isRL ? true : data.rec_allce_enabled,
        rec_allce_rows: isRL
          ? [newRec, ...data.rec_allce_rows]
          : data.rec_allce_rows,
      });
      setShowAddLeaveModal(false);
      setAddLeaveDraft(null);
      setAddLeaveError(null);
    };

    const handleCloseAddLeave = () => {
      setShowAddLeaveModal(false);
      setAddLeaveDraft(null);
      setAddLeaveError(null);
      setEditingLeaveIdx(null);
    };

    const handleDeleteLeaveRow = (idx: number) => {
      const target = data.leave_rows[idx];
      if (target?.id) releaseDraftKey(target.id);
      const nextLeave = data.leave_rows.filter((_, i) => i !== idx);
      const nextTjra = data.tjra_rows.filter((t) => !matchesLeaveLink(t.leaveId, target));
      const nextMlrCont = data.mlr_cont_rows.filter((m) => !matchesLeaveLink(m.leaveId, target));
      const nextRec = data.rec_allce_rows.filter(
        (x) =>
          !(
            target?.id &&
            x.leaveId === target.id &&
            !(x.last_from ?? '').trim() &&
            !(x.last_to ?? '').trim()
          ),
      );
      onChange({
        ...data,
        leave_rows: nextLeave,
        tjra_rows: nextTjra,
        mlr_cont_rows: nextMlrCont,
        rec_allce_rows: nextRec,
      });
    };

    const visibleLeaveEntries = buildVisibleEntries(
      data.leave_rows.map((row, idx) => ({ row, idx })),
      (row, idx) => row.id || `lve-${idx}`,
      (row) => `${row.bd_no} ${row.rank} ${row.name} ${row.trade} ${row.from} ${row.to} ${row.days} ${row.kind} ${getLeaveLivingStatus(row)}`,
      isLeaveRowComplete,
    );

    return (
      <div className="space-y-2">
        {confirmDialog}
        {renderBdDatalist()}
        {!data.leave_enabled && (
          <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-200">
            <span>&apos;K&apos;- LEAVE is hidden from the document (data preserved; subsequent sections continue numbering).</span>
            <button
              type="button"
              onClick={() => onChange({ ...data, leave_enabled: true })}
              className="px-2 py-0.5 rounded bg-amber-500/20 border border-amber-400/40 text-amber-200 hover:bg-amber-500/30 font-semibold shrink-0"
            >
              Unhide
            </button>
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-2 text-xs text-slate-200">
              <input
                type="checkbox"
                checked={data.leave_enabled}
                onChange={(e) => onChange({ ...data, leave_enabled: e.target.checked })}
                className="rounded border-slate-600 text-emerald-500"
              />
              <span>Include &apos;K&apos;- LEAVE section ({data.leave_rows.length} rows)</span>
            </label>
            <span className="text-[11px] text-emerald-300/80">
              Auto-syncs to &apos;C&apos; Allowances → 1. TJRA/LRA &amp; 3. MLR Cont (MLR Cont only for L/O)
            </span>
          </div>
        </div>
        <textarea
          rows={2}
          value={data.leave_intro}
          onChange={(e) => onChange({ ...data, leave_intro: e.target.value })}
          className={inputCls}
        />
        <FilterSortBar
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          shownCount={visibleLeaveEntries.length}
          totalCount={data.leave_rows.length}
          placeholder="Search BD No, Rank, Name, Trade, Kind..."
          addLabel="Add Leave Row"
          onAdd={handleAddLeaveRow}
        />
        <div className="max-h-[440px] md:max-h-64 overflow-y-auto md:overflow-auto space-y-2 md:space-y-1.5 pr-0.5 md:pr-1">
          <div className="min-w-[780px] space-y-2 md:space-y-1.5">
            <div className={`${headerRowBaseCls} ${LEAVE_GRID_COLS}`}>
              <span>BD No</span>
              <span>Rank</span>
              <span>Name</span>
              <span>Trade</span>
              <span>From</span>
              <span>To</span>
              <span>Days</span>
              <span>Kind</span>
              <span>Living Status</span>
              <span>Action</span>
            </div>
            {visibleLeaveEntries.length === 0 ? (
              <p className="text-[11px] text-slate-500 px-1 py-2">
                No leave rows yet. Click &quot;Add Leave Row&quot; to add one.
              </p>
            ) : (
              visibleLeaveEntries.map(({ row: r, idx }) => (
                <div
                  key={r.id || `lve-${idx}`}
                  className={`grid ${LEAVE_GRID_COLS} gap-1.5 items-end md:items-center bg-[#0C1526] border ${isLeaveRowComplete(r) ? 'border-slate-800' : 'border-amber-500/40'} rounded-md p-2 md:p-1.5`}
                >
                  <div className="md:col-span-1 min-w-0">
                    <span className={mobileFieldLblCls}>BD No</span>
                    <div className={`${roCellCls} font-mono font-semibold text-emerald-400`}>{r.bd_no || '—'}</div>
                  </div>
                  <div className="md:col-span-1 min-w-0">
                    <span className={mobileFieldLblCls}>Rank</span>
                    <div className={roCellCls}>{r.rank || '—'}</div>
                  </div>
                  <div className="md:col-span-1 min-w-0">
                    <span className={mobileFieldLblCls}>Name</span>
                    <div className={roCellCls}>{r.name || '—'}</div>
                  </div>
                  <div className="md:col-span-1 min-w-0">
                    <span className={mobileFieldLblCls}>Trade</span>
                    <div className={roCellCls}>{r.trade || '—'}</div>
                  </div>
                  <div className="md:col-span-1 min-w-0">
                    <span className={mobileFieldLblCls}>From</span>
                    <div className={`${roCellCls} text-center tabular-nums`}>{r.from || '—'}</div>
                  </div>
                  <div className="md:col-span-1 min-w-0">
                    <span className={mobileFieldLblCls}>To</span>
                    <div className={`${roCellCls} text-center tabular-nums`}>{r.to || '—'}</div>
                  </div>
                  <div className="md:col-span-1 min-w-0">
                    <span className={mobileFieldLblCls}>Days</span>
                    <div className={`${roCellCls} text-center tabular-nums`}>{r.days || '—'}</div>
                  </div>
                  <div className="md:col-span-1 min-w-0">
                    <span className={mobileFieldLblCls}>Kind</span>
                    <div className={`${roCellCls} text-center`}>{r.kind || '—'}</div>
                  </div>
                  <div className="md:col-span-1 min-w-0">
                    <span className={mobileFieldLblCls}>Living Status</span>
                    <div className={`${roCellCls} text-center`}>{getLeaveLivingStatus(r)}</div>
                  </div>
                  <div className="md:col-span-1 min-w-0 flex md:justify-center">
                    <RowIconButtons
                      onEdit={() => {
                        setEditingLeaveIdx(idx);
                        setAddLeaveDraft({ ...r });
                        setAddLeaveError(null);
                        setShowAddLeaveModal(true);
                      }}
                      onRemove={() =>
                        requestConfirm(
                          `Remove the leave of ${r.rank} ${r.name} (BD ${r.bd_no})? Its linked TJRA/LRA and MLR Cont rows will also be removed.`,
                          () => handleDeleteLeaveRow(idx),
                        )
                      }
                    />
                  </div>
                  {!isLeaveRowComplete(r) ? (
                    <div className="col-span-full text-[10px] text-amber-300">
                      Incomplete — click the Edit icon to finish this row.
                    </div>
                  ) : null}
                </div>
              ))
            )}
          </div>
        </div>
        {showAddLeaveModal && addLeaveDraft && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
            <div className="bg-[#0b1424] border border-slate-700 w-full max-w-lg rounded-xl shadow-2xl p-5 text-slate-200 max-h-[92vh] overflow-y-auto">
              <div className="flex items-start justify-between pb-2 mb-3 border-b border-slate-800">
                <div>
                  <h3 className="font-bold text-sm text-slate-100">
                    {editingLeaveIdx !== null ? 'Edit Leave' : 'Add New Leave'}
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    Fill all info, then Submit — the row is added only on Submit. MLR Cont is
                    auto-added only when Living Status is L/O; an R/L leave also adds a Rec
                    Allce row (Last From/To blank). Any two of From / To / Days fill the third.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleCloseAddLeave}
                  className="p-1 text-slate-400 hover:text-white rounded hover:bg-slate-800"
                  title="Close"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              {addLeaveError && (
                <div className="mb-3 p-2.5 rounded bg-rose-950/70 border border-rose-800/80 text-rose-300 text-xs">
                  {addLeaveError}
                </div>
              )}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSubmitAddLeave();
                }}
                className="space-y-3"
              >
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-300 mb-1">BD No *</label>
                    <input
                      value={addLeaveDraft.bd_no}
                     
                      placeholder="BD No"
                      autoFocus
                      onChange={(e) =>
                        setAddLeaveDraft(
                          applyBdChangeForStandardRow(
                            addLeaveDraft,
                            e.target.value,
                            addLeaveDraft.id || 'add-leave',
                          ),
                        )
                      }
                      className={`${inputCls} no-datalist-arrow`}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-300 mb-1">Rank *</label>
                    <OptionSelect
                      value={addLeaveDraft.rank}
                      options={rankOptions}
                      placeholder="Rank"
                      ariaLabel="Add Leave Rank"
                      onChange={(val) => {
                        markRowEdited(addLeaveDraft.id || 'add-leave');
                        setAddLeaveDraft({ ...addLeaveDraft, rank: val });
                      }}
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-300 mb-1">Name *</label>
                    <input
                      value={addLeaveDraft.name}
                      placeholder="Name"
                      onChange={(e) => {
                        markRowEdited(addLeaveDraft.id || 'add-leave');
                        setAddLeaveDraft({ ...addLeaveDraft, name: e.target.value });
                      }}
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-300 mb-1">Trade *</label>
                    <OptionSelect
                      value={addLeaveDraft.trade}
                      options={tradeOptions}
                      placeholder="Trade"
                      ariaLabel="Add Leave Trade"
                      onChange={(val) => {
                        markRowEdited(addLeaveDraft.id || 'add-leave');
                        setAddLeaveDraft({ ...addLeaveDraft, trade: val });
                      }}
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-300 mb-1">From (Dt) *</label>
                    <DatePickerField
                      value={addLeaveDraft.from}
                      dateFormat="DD.MM.YY"
                      compact
                      placeholder="DD.MM.YY"
                      ariaLabel="Add Leave From Date"
                      onChange={(formatted) => {
                        setAddLeaveDraft(
                          withLeaveTrioFilled({ ...addLeaveDraft, from: formatted }, 'from'),
                        );
                      }}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-300 mb-1">To (Dt) *</label>
                    <DatePickerField
                      value={addLeaveDraft.to}
                      dateFormat="DD.MM.YY"
                      compact
                      placeholder="DD.MM.YY"
                      ariaLabel="Add Leave To Date"
                      onChange={(formatted) => {
                        setAddLeaveDraft(
                          withLeaveTrioFilled({ ...addLeaveDraft, to: formatted }, 'to'),
                        );
                      }}
                    />
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-300 mb-1">Days *</label>
                    <input
                      value={addLeaveDraft.days}
                      placeholder="Days"
                      onChange={(e) =>
                        setAddLeaveDraft(
                          withLeaveTrioFilled({ ...addLeaveDraft, days: e.target.value }, 'days'),
                        )
                      }
                      className={`${inputCls} text-center`}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-300 mb-1">Kind *</label>
                    <PlainSelect
                      value={addLeaveDraft.kind}
                      options={leaveKindOptions}
                      placeholder="Kind"
                      ariaLabel="Add Leave Kind"
                      centered
                      onChange={(val) => setAddLeaveDraft({ ...addLeaveDraft, kind: val })}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-300 mb-1">Living Status *</label>
                    <PlainSelect
                      value={addLeaveDraft.living_status ?? ''}
                      options={LIVING_STATUS_OPTIONS}
                      placeholder="L/O"
                      ariaLabel="Add Leave Living Status"
                      centered
                      onChange={(val) => setAddLeaveDraft({ ...addLeaveDraft, living_status: val })}
                    />
                  </div>
                </div>
                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleCloseAddLeave}
                    className="px-3 py-1.5 text-xs font-medium text-slate-300 bg-slate-800/60 border border-slate-700 rounded-md hover:bg-slate-800"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-3.5 py-1.5 text-xs font-semibold text-emerald-950 bg-emerald-500 rounded-md hover:bg-emerald-400"
                  >
                    {editingLeaveIdx !== null ? 'Submit — Save Changes' : 'Submit — Add Row'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    );
  }

  if (activeSection === 'porc_allowances') {
    const isLeaveVisible = data.leave_enabled;
    const isMarriageVisible =
      data.occurrences_enabled !== false && data.marriage_enabled !== false;

    const visibleTjraEntries = data.tjra_rows
      .map((row, idx) => ({ row, idx }))
      .filter(({ row }) => isLeaveVisible || !(row.leaveId && leaveById.has(row.leaveId)));
    const hiddenTjraCount = data.tjra_rows.length - visibleTjraEntries.length;

    const visibleMlrContEntries = data.mlr_cont_rows
      .map((row, idx) => ({ row, idx }))
      .filter(({ row }) => {
        // MLR Cont is only for Living Out (L/O) leaves — hide any row linked to an L/In leave.
        const linked = row.leaveId ? leaveById.get(row.leaveId) : undefined;
        if (linked && !isLeaveLivingOut(linked)) return false;
        return isLeaveVisible || !(row.leaveId && leaveById.has(row.leaveId));
      });
    const hiddenMlrContCount = data.mlr_cont_rows.length - visibleMlrContEntries.length;

    const visibleHraEntries = data.hra_rows
      .map((row, idx) => ({ row, idx }))
      .filter(({ row }) => isMarriageVisible || !(row.marriageId && marriageById.has(row.marriageId)));
    const hiddenHraCount = data.hra_rows.length - visibleHraEntries.length;

    const subTabs: Array<{
      id: AllowanceSubTab;
      label: string;
      count: number;
      enabled: boolean;
      flagKey: 'tjra_enabled' | 'mlr_auth_enabled' | 'mlr_cont_enabled' | 'rec_allce_enabled' | 'hra_enabled';
    }> = [
      { id: 'tjra', label: '1. TJRA / LRA', count: visibleTjraEntries.length, enabled: data.tjra_enabled, flagKey: 'tjra_enabled' },
      { id: 'mlr_auth', label: '2. MLR Auth', count: data.mlr_auth_rows.length, enabled: data.mlr_auth_enabled, flagKey: 'mlr_auth_enabled' },
      { id: 'mlr_cont', label: '3. MLR Cont', count: visibleMlrContEntries.length, enabled: data.mlr_cont_enabled, flagKey: 'mlr_cont_enabled' },
      { id: 'rec', label: '4. Rec Allce', count: data.rec_allce_rows.length, enabled: data.rec_allce_enabled, flagKey: 'rec_allce_enabled' },
      { id: 'hra', label: '5. HRA Marriage', count: visibleHraEntries.length, enabled: data.hra_enabled, flagKey: 'hra_enabled' },
    ];

    const cParentHidden = data.c_allce_enabled === false;

    return (
      <div className="space-y-2.5">
        {confirmDialog}
        {renderBdDatalist()}
        {cParentHidden && (
          <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-200">
            <span>&apos;C&apos; Allowances section is hidden from the document (data preserved; &apos;K&apos; Leave continues numbering).</span>
            <button
              type="button"
              onClick={() => onChange({ ...data, c_allce_enabled: true })}
              className="px-2 py-0.5 rounded bg-amber-500/20 border border-amber-400/40 text-amber-200 hover:bg-amber-500/30 font-semibold shrink-0"
            >
              Unhide
            </button>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-1.5">
          {subTabs
            .filter((st) => !allceLock || allceLock.includes(st.id))
            .map((st) => {
            const isTabActive = allceTab === st.id;
            const isHidden = !st.enabled || cParentHidden;
            return (
              <div
                key={st.id}
                className={`inline-flex items-center rounded-md border overflow-hidden transition-colors ${
                  isTabActive
                    ? isHidden
                      ? 'bg-amber-500/10 border-amber-500/50 text-amber-200'
                      : 'bg-emerald-500/20 border-emerald-500/60 text-emerald-300'
                    : isHidden
                      ? 'bg-[#0D1628] border-slate-800/80 text-slate-500'
                      : 'bg-[#111C31] border-slate-800 text-slate-300 hover:text-white'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setAllceTab(st.id)}
                  className={`px-2 py-1 text-[11px] font-semibold ${isHidden ? 'line-through opacity-75' : ''}`}
                >
                  {st.label} ({st.count})
                </button>
                <button
                  type="button"
                  onClick={() => onChange({ ...data, [st.flagKey]: !st.enabled })}
                  title={st.enabled ? `Hide ${st.label} from document` : `Show ${st.label} in document`}
                  aria-label={st.enabled ? `Hide ${st.label}` : `Show ${st.label}`}
                  className={`px-1.5 py-1 border-l transition-colors ${
                    isTabActive ? 'border-emerald-500/30' : 'border-slate-800'
                  } ${
                    st.enabled
                      ? 'text-emerald-400 hover:bg-emerald-500/15'
                      : 'text-amber-400 hover:bg-amber-500/15'
                  }`}
                >
                  {st.enabled ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                </button>
              </div>
            );
          })}
        </div>

        {allceTab === 'tjra' && (() => {
          const displayedTjra = buildVisibleEntries(
            visibleTjraEntries,
            (row, idx) => row.leaveId || row.id || `tjra-${idx}`,
            (row) => `${row.bd_no} ${row.rank} ${row.name} ${row.trade} ${row.places} ${row.tjra} ${row.lra} ${row.total}`,
            isTjraRowComplete,
          );
          return (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex items-center gap-2 text-xs text-slate-200">
                  <input
                    type="checkbox"
                    checked={data.tjra_enabled}
                    onChange={(e) => onChange({ ...data, tjra_enabled: e.target.checked })}
                    className="rounded border-slate-600 text-emerald-500"
                  />
                  <span>Include TJRA / LRA section</span>
                </label>
                <span className="inline-flex items-center gap-1 text-[11px] text-emerald-300/80">
                  <Lock className="w-3 h-3" />
                  <span>Leave-linked info synced from &apos;K&apos; Leave · Adjust TJRA (LRA &amp; Total auto-fix)</span>
                </span>
              </div>
            </div>
            <textarea
              rows={2}
              value={data.tjra_intro}
              onChange={(e) => onChange({ ...data, tjra_intro: e.target.value })}
              className={inputCls}
            />
            <FilterSortBar
              searchQuery={searchQuery}
              onSearchChange={setSearchQuery}
              shownCount={displayedTjra.length}
              totalCount={visibleTjraEntries.length}
              placeholder="Search BD No, Rank, Name, Trade, Places..."
              addLabel="Add Row"
              onAdd={() => {
                setTjraDraft({ id: makeRowId('tjra'), bd_no: '', rank: '', name: '', trade: '', tjra: '', lra: '', total: '', places: '' });
                setTjraError(null);
                setShowAddTjraModal(true);
              }}
            />
            <div className="max-h-[440px] md:max-h-64 overflow-y-auto md:overflow-auto space-y-2 md:space-y-1.5 pr-0.5 md:pr-1">
              <div className="md:min-w-[750px] space-y-2 md:space-y-1.5">
                <div className={`${headerRowBaseCls} ${TJRA_GRID_COLS}`}>
                  <span>BD No</span>
                  <span>Rank</span>
                  <span>Name</span>
                  <span>Trade</span>
                  <span>TJRA</span>
                  <span>LRA</span>
                  <span>Total</span>
                  <span>Places</span>
                  <span>Action</span>
                </div>
                {hiddenTjraCount > 0 && (
                  <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-200">
                    <span>{hiddenTjraCount} row(s) auto-filled from &apos;K&apos; Leave are hidden while &apos;K&apos; Leave is hidden.</span>
                    <button
                      type="button"
                      onClick={() => onChange({ ...data, leave_enabled: true })}
                      className="px-2 py-0.5 rounded bg-amber-500/20 border border-amber-400/40 text-amber-200 hover:bg-amber-500/30 font-semibold shrink-0"
                    >
                      Unhide &apos;K&apos; Leave
                    </button>
                  </div>
                )}
                {displayedTjra.map(({ row: r, idx, key: rowKey }) => {
                  const linkedLeave = r.leaveId ? leaveById.get(r.leaveId) : undefined;
                  const isLinked = Boolean(linkedLeave);
                  const totalDaysForRow = linkedLeave
                    ? parseDayInt(linkedLeave.days)
                    : parseDayInt(r.total);

                  const handleLinkedTjraChange = (rawVal: string) => {
                    const next = [...data.tjra_rows];
                    const trimmed = rawVal.trim();
                    if (totalDaysForRow <= 0) {
                      next[idx] = { ...r, tjra: rawVal };
                      onChange({ ...data, tjra_rows: next });
                      return;
                    }
                    const desired =
                      trimmed === '' || trimmed === '-'
                        ? 0
                        : Number.parseInt(trimmed.replace(/\D/g, ''), 10);
                    if (Number.isNaN(desired)) {
                      return;
                    }
                    const clamped = Math.max(0, Math.min(totalDaysForRow, desired));
                    const split = buildTjraSplit(totalDaysForRow, clamped);
                    next[idx] = {
                      ...r,
                      tjra: desired > totalDaysForRow ? split.tjra : rawVal,
                      lra: split.lra,
                      total: split.total,
                    };
                    onChange({ ...data, tjra_rows: next });
                  };

                  const handleLinkedTjraBlur = () => {
                    if (totalDaysForRow <= 0) return;
                    const desired = parseDayInt(r.tjra);
                    const split = buildTjraSplit(totalDaysForRow, desired);
                    if (r.tjra !== split.tjra || r.lra !== split.lra || r.total !== split.total) {
                      const next = [...data.tjra_rows];
                      next[idx] = { ...r, ...split };
                      onChange({ ...data, tjra_rows: next });
                    }
                  };

                  const handleLinkedTjraStep = (delta: number) => {
                    if (totalDaysForRow <= 0) return;
                    const cur = parseDayInt(r.tjra);
                    const split = buildTjraSplit(totalDaysForRow, cur + delta);
                    const next = [...data.tjra_rows];
                    next[idx] = { ...r, ...split };
                    onChange({ ...data, tjra_rows: next });
                  };

                  return (
                    <div
                      key={rowKey}
                      onBlurCapture={(e) => handleRowBlurSort('tjra_rows', r, rowKey, isTjraRowComplete, e)}
                      className={`grid ${TJRA_GRID_COLS} gap-1.5 items-end md:items-center bg-[#0C1526] border border-slate-800 rounded-md p-2 md:p-1.5`}
                    >
                      {isLinked ? (
                        <>
                          <div className="md:col-span-1 min-w-0">
                            <span className={mobileFieldLblCls}>BD No</span>
                            <div className={`${readonlyCellCls} text-center tabular-nums`} title="Synced from 'K' Leave (edit in 'K' Leave)">
                              {r.bd_no || '—'}
                            </div>
                          </div>
                          <div className="md:col-span-1 min-w-0">
                            <span className={mobileFieldLblCls}>Rank</span>
                            <div className={`${readonlyCellCls} text-center`} title="Synced from 'K' Leave (edit in 'K' Leave)">
                              {r.rank || '—'}
                            </div>
                          </div>
                          <div className="md:col-span-1 min-w-0">
                            <span className={mobileFieldLblCls}>Name</span>
                            <div className={readonlyCellCls} title="Synced from 'K' Leave (edit in 'K' Leave)">
                              {r.name || '—'}
                            </div>
                          </div>
                          <div className="md:col-span-1 min-w-0">
                            <span className={mobileFieldLblCls}>Trade</span>
                            <div className={readonlyCellCls} title="Synced from 'K' Leave (edit in 'K' Leave)">
                              {r.trade || '—'}
                            </div>
                          </div>
                          <div className="md:col-span-1 min-w-0">
                            <span className={mobileFieldLblCls}>TJRA</span>
                            <input
                              value={r.tjra}
                              placeholder="02"
                              title="Manual TJRA days (Arrow Up/Down supported); LRA & Total auto-update"
                              onChange={(e) => handleLinkedTjraChange(e.target.value)}
                              onBlur={handleLinkedTjraBlur}
                              onKeyDown={(e) => {
                                if (e.key === 'ArrowUp') {
                                  e.preventDefault();
                                  handleLinkedTjraStep(1);
                                } else if (e.key === 'ArrowDown') {
                                  e.preventDefault();
                                  handleLinkedTjraStep(-1);
                                }
                              }}
                              className={`${inputCls} text-center tabular-nums`}
                            />
                          </div>
                          <div className="md:col-span-1 min-w-0">
                            <span className={mobileFieldLblCls}>LRA</span>
                            <div className={`${readonlyCellCls} text-center tabular-nums`} title="Auto-calculated (Total - TJRA)">
                              {r.lra || '—'}
                            </div>
                          </div>
                          <div className="md:col-span-1 min-w-0">
                            <span className={mobileFieldLblCls}>Total</span>
                            <div className={`${readonlyCellCls} text-center tabular-nums`} title="Auto-matched to 'K' Leave Days">
                              {r.total || '—'}
                            </div>
                          </div>
                        </>
                      ) : (
                        <>
                          <div className="md:col-span-1 min-w-0">
                            <span className={mobileFieldLblCls}>BD No</span>
                            <input value={r.bd_no} placeholder="BD No" onChange={(e) => { const next = [...data.tjra_rows]; const filled = applyBdChangeForStandardRow(r, e.target.value, rowKey); if (!filled.places?.trim()) { const dist = homeDistrictForBd(filled.bd_no); if (dist) filled.places = dist; } next[idx] = filled; onChange({ ...data, tjra_rows: next }); }} className={inputCls} />
                          </div>
                          <div className="md:col-span-1 min-w-0">
                            <span className={mobileFieldLblCls}>Rank</span>
                            <OptionSelect
                              value={r.rank}
                              options={rankOptions}
                              placeholder="Rank"
                              ariaLabel={`TJRA Rank Row ${idx + 1}`}
                              onChange={(val) => { markRowEdited(rowKey); const next = [...data.tjra_rows]; next[idx] = { ...r, rank: val }; onChange({ ...data, tjra_rows: next }); }}
                            />
                          </div>
                          <div className="md:col-span-1 min-w-0">
                            <span className={mobileFieldLblCls}>Name</span>
                            <input value={r.name} placeholder="Name" onChange={(e) => { markRowEdited(rowKey); const next = [...data.tjra_rows]; next[idx] = { ...r, name: e.target.value }; onChange({ ...data, tjra_rows: next }); }} className={inputCls} />
                          </div>
                          <div className="md:col-span-1 min-w-0">
                            <span className={mobileFieldLblCls}>Trade</span>
                            <OptionSelect
                              value={r.trade}
                              options={tradeOptions}
                              placeholder="Trade"
                              ariaLabel={`TJRA Trade Row ${idx + 1}`}
                              onChange={(val) => { markRowEdited(rowKey); const next = [...data.tjra_rows]; next[idx] = { ...r, trade: val }; onChange({ ...data, tjra_rows: next }); }}
                            />
                          </div>
                          <div className="md:col-span-1 min-w-0">
                            <span className={mobileFieldLblCls}>TJRA</span>
                            <input
                              value={r.tjra}
                              placeholder="TJRA"
                              onChange={(e) => {
                                const next = [...data.tjra_rows];
                                const nextVal = e.target.value;
                                const sum = parseDayInt(nextVal) + parseDayInt(r.lra);
                                next[idx] = { ...r, tjra: nextVal, total: sum > 0 ? formatPorDay(sum, false) : r.total };
                                onChange({ ...data, tjra_rows: next });
                              }}
                              className={`${inputCls} text-center tabular-nums`}
                            />
                          </div>
                          <div className="md:col-span-1 min-w-0">
                            <span className={mobileFieldLblCls}>LRA</span>
                            <input
                              value={r.lra}
                              placeholder="LRA"
                              onChange={(e) => {
                                const next = [...data.tjra_rows];
                                const nextVal = e.target.value;
                                const sum = parseDayInt(r.tjra) + parseDayInt(nextVal);
                                next[idx] = { ...r, lra: nextVal, total: sum > 0 ? formatPorDay(sum, false) : r.total };
                                onChange({ ...data, tjra_rows: next });
                              }}
                              className={`${inputCls} text-center tabular-nums`}
                            />
                          </div>
                          <div className="md:col-span-1 min-w-0">
                            <span className={mobileFieldLblCls}>Total</span>
                            <input value={r.total} placeholder="Total" onChange={(e) => { const next = [...data.tjra_rows]; next[idx] = { ...r, total: e.target.value }; onChange({ ...data, tjra_rows: next }); }} className={`${inputCls} text-center tabular-nums`} />
                          </div>
                        </>
                      )}
                      <div className="md:col-span-1 min-w-0">
                        <span className={mobileFieldLblCls}>Places</span>
                        <input value={r.places} placeholder="Home District" onChange={(e) => { const next = [...data.tjra_rows]; next[idx] = { ...r, places: e.target.value }; onChange({ ...data, tjra_rows: next }); }} onBlur={() => syncPlacesToMemberDb(r)} className={inputCls} />
                      </div>
                      {isLinked ? (
                        <span
                          className="md:col-span-1 p-1 text-slate-500 justify-self-center cursor-not-allowed"
                          title="Auto-added from 'K' Leave (remove in 'K' Leave)"
                        >
                          <Lock className="w-3.5 h-3.5" />
                        </span>
                      ) : (
                        <button type="button" onClick={() => requestConfirm(`Remove the TJRA/LRA row of ${r.rank} ${r.name} (BD ${r.bd_no})?`, () => { releaseDraftKey(rowKey); onChange({ ...data, tjra_rows: data.tjra_rows.filter((_, i) => i !== idx) }); })} className="md:col-span-1 p-1 text-slate-400 hover:text-red-400 justify-self-center" title="Remove row">
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
          );
        })()}

        {allceTab === 'mlr_auth' && (() => {
          const displayedMlrAuth = buildVisibleEntries(
            data.mlr_auth_rows.map((row, idx) => ({ row, idx })),
            (row, idx) => row.id || `mlra-${idx}`,
            (row) => `${row.bd_no} ${row.rank} ${row.name} ${row.trade} ${row.wef}`,
            isMlrAuthRowComplete,
          );
          return (
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="inline-flex items-center gap-2 text-xs text-slate-200">
                <input type="checkbox" checked={data.mlr_auth_enabled} onChange={(e) => onChange({ ...data, mlr_auth_enabled: e.target.checked })} className="rounded border-slate-600 text-emerald-500" />
                <span>Include MLR Auth section</span>
              </label>
            </div>
            <textarea rows={2} value={data.mlr_auth_intro} onChange={(e) => onChange({ ...data, mlr_auth_intro: e.target.value })} className={inputCls} />
            <FilterSortBar
              searchQuery={searchQuery}
              onSearchChange={setSearchQuery}
              shownCount={displayedMlrAuth.length}
              totalCount={data.mlr_auth_rows.length}
              addLabel="Add Row"
              onAdd={() => {
                setEditingMlrAuthIdx(null);
                setMlrAuthDraft({ id: makeRowId('mlra'), bd_no: '', rank: '', name: '', trade: '', wef: '' });
                setMlrAuthError(null);
                setShowAddMlrAuthModal(true);
              }}
            />
            <div className="max-h-[440px] md:max-h-64 overflow-y-auto md:overflow-auto space-y-2 md:space-y-1.5 pr-0.5 md:pr-1">
          <div className="min-w-[680px] space-y-2 md:space-y-1.5">
            <div className={`${headerRowBaseCls} ${AUTH_GRID_COLS}`}>
              <span>BD No</span>
              <span>Rank</span>
              <span>Name</span>
              <span>Trade</span>
              <span>Wef</span>
              <span>Action</span>
            </div>
            {displayedMlrAuth.length === 0 ? (
              <p className="text-[11px] text-slate-500 px-1 py-2">
                No MLR Auth rows yet. Click &quot;Add Row&quot; to add one.
              </p>
            ) : (
              displayedMlrAuth.map(({ row: r, idx }) => (
                <div
                  key={r.id || `mlra-${idx}`}
                  className={`grid ${AUTH_GRID_COLS} gap-1.5 items-end md:items-center bg-[#0C1526] border ${isMlrAuthRowComplete(r) ? 'border-slate-800' : 'border-amber-500/40'} rounded-md p-2 md:p-1.5`}
                >
                  <div className="md:col-span-1 min-w-0">
                    <span className={mobileFieldLblCls}>BD No</span>
                    <div className={`${roCellCls} font-mono font-semibold text-emerald-400`}>{r.bd_no || '—'}</div>
                  </div>
                  <div className="md:col-span-1 min-w-0">
                    <span className={mobileFieldLblCls}>Rank</span>
                    <div className={`${roCellCls} `}>{r.rank || '—'}</div>
                  </div>
                  <div className="md:col-span-1 min-w-0">
                    <span className={mobileFieldLblCls}>Name</span>
                    <div className={`${roCellCls} `}>{r.name || '—'}</div>
                  </div>
                  <div className="md:col-span-1 min-w-0">
                    <span className={mobileFieldLblCls}>Trade</span>
                    <div className={`${roCellCls} `}>{r.trade || '—'}</div>
                  </div>
                  <div className="md:col-span-1 min-w-0">
                    <span className={mobileFieldLblCls}>Wef</span>
                    <div className={`${roCellCls} text-center tabular-nums`}>{r.wef || '—'}</div>
                  </div>
                  <div className="md:col-span-1 min-w-0 flex md:justify-center">
                    <RowIconButtons
                      onEdit={() => {
                        setEditingMlrAuthIdx(idx);
                        setMlrAuthDraft({ ...r });
                        setMlrAuthError(null);
                        setShowAddMlrAuthModal(true);
                      }}
                      onRemove={() =>
                        requestConfirm(
                          `Remove the MLR Auth row of ${r.rank} ${r.name} (BD ${r.bd_no})?`,
                          () =>
                            onChange({
                              ...data,
                              mlr_auth_rows: data.mlr_auth_rows.filter((_, i) => i !== idx),
                            }),
                        )
                      }
                    />
                  </div>
                  {!isMlrAuthRowComplete(r) ? (
                    <div className="col-span-full text-[10px] text-amber-300">
                      Incomplete — click the Edit icon to finish this row.
                    </div>
                  ) : null}
                </div>
              ))
            )}
          </div>
        </div>
      </div>
      );
                })()}

        {allceTab === 'mlr_cont' && (() => {
          const displayedMlrCont = buildVisibleEntries(
            visibleMlrContEntries,
            (row, idx) => row.leaveId || row.id || `mlrc-${idx}`,
            (row) => `${row.bd_no} ${row.rank} ${row.name} ${row.trade} ${row.dt_ceased} ${row.dt_cont}`,
            isMlrContRowComplete,
          );
          return (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex items-center gap-2 text-xs text-slate-200">
                <input type="checkbox" checked={data.mlr_cont_enabled} onChange={(e) => onChange({ ...data, mlr_cont_enabled: e.target.checked })} className="rounded border-slate-600 text-emerald-500" />
                <span>Include MLR Ceased &amp; Cont section</span>
              </label>
              <span className="inline-flex items-center gap-1 text-[11px] text-emerald-300/80">
                <Lock className="w-3 h-3" />
                <span>Synced from &apos;K&apos; Leave — only L/O (L/In leaves are excluded) (edit in &apos;K&apos; Leave · Dt Ceased = From, Dt Cont = To + 1 day)</span>
              </span>
            </div>
            <textarea rows={2} value={data.mlr_cont_intro} onChange={(e) => onChange({ ...data, mlr_cont_intro: e.target.value })} className={inputCls} />
            <FilterSortBar
              searchQuery={searchQuery}
              onSearchChange={setSearchQuery}
              shownCount={displayedMlrCont.length}
              totalCount={visibleMlrContEntries.length}
            />
            <div className="max-h-[440px] md:max-h-64 overflow-y-auto md:overflow-auto space-y-2 md:space-y-1.5 pr-0.5 md:pr-1">
          <div className="min-w-[680px] space-y-2 md:space-y-1.5">
            {hiddenMlrContCount > 0 && (
              <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-200">
                <span>{hiddenMlrContCount} row(s) auto-filled from &apos;K&apos; Leave are hidden while &apos;K&apos; Leave is hidden.</span>
                <button
                  type="button"
                  onClick={() => onChange({ ...data, leave_enabled: true })}
                  className="px-2 py-0.5 rounded bg-amber-500/20 border border-amber-400/40 text-amber-200 hover:bg-amber-500/30 font-semibold shrink-0"
                >
                  Unhide &apos;K&apos; Leave
                </button>
              </div>
            )}
            <div className={`${headerRowBaseCls} ${TWO_DATE_GRID_COLS}`}>
              <span>BD No</span>
              <span>Rank</span>
              <span>Name</span>
              <span>Trade</span>
              <span>Dt Ceased</span>
              <span>Dt Cont</span>
              <span>Action</span>
            </div>
            {displayedMlrCont.length === 0 ? (
              <p className="text-[11px] text-slate-500 px-1 py-2">
                No MLR Cont rows yet — they are auto-added from &apos;K&apos; Leave for L/O members.
              </p>
            ) : (
              displayedMlrCont.map(({ row: r, idx }) => {
                const isLinked = Boolean(r.leaveId && leaveById.has(r.leaveId));
                return (
                <div
                  key={r.leaveId || r.id || `mlrc-${idx}`}
                  className={`grid ${TWO_DATE_GRID_COLS} gap-1.5 items-end md:items-center bg-[#0C1526] border ${isLinked || isMlrContRowComplete(r) ? 'border-slate-800' : 'border-amber-500/40'} rounded-md p-2 md:p-1.5`}
                >
                  <div className="md:col-span-1 min-w-0">
                    <span className={mobileFieldLblCls}>BD No</span>
                    <div className={`${roCellCls} font-mono font-semibold text-emerald-400`}>{r.bd_no || '—'}</div>
                  </div>
                  <div className="md:col-span-1 min-w-0">
                    <span className={mobileFieldLblCls}>Rank</span>
                    <div className={`${roCellCls} `}>{r.rank || '—'}</div>
                  </div>
                  <div className="md:col-span-1 min-w-0">
                    <span className={mobileFieldLblCls}>Name</span>
                    <div className={`${roCellCls} `}>{r.name || '—'}</div>
                  </div>
                  <div className="md:col-span-1 min-w-0">
                    <span className={mobileFieldLblCls}>Trade</span>
                    <div className={`${roCellCls} `}>{r.trade || '—'}</div>
                  </div>
                  <div className="md:col-span-1 min-w-0">
                    <span className={mobileFieldLblCls}>Dt Ceased</span>
                    <div className={`${roCellCls} text-center tabular-nums`}>{r.dt_ceased || '—'}</div>
                  </div>
                  <div className="md:col-span-1 min-w-0">
                    <span className={mobileFieldLblCls}>Dt Cont</span>
                    <div className={`${roCellCls} text-center tabular-nums`}>{r.dt_cont || '—'}</div>
                  </div>
                  <div className="md:col-span-1 min-w-0 flex md:justify-center">
                    {isLinked ? (
                      <span
                        className="p-1.5 text-slate-500 cursor-not-allowed"
                        title="Auto-added from 'K' Leave (edit or remove in 'K' Leave)"
                      >
                        <Lock className="w-3.5 h-3.5" />
                      </span>
                    ) : (
                      <RowIconButtons
                        onEdit={() => {
                          setEditingMlrContIdx(idx);
                          setMlrContDraft({ ...r });
                          setMlrContError(null);
                          setShowMlrContModal(true);
                        }}
                        onRemove={() =>
                          requestConfirm(
                            `Remove the MLR Cont row of ${r.rank} ${r.name} (BD ${r.bd_no})?`,
                            () =>
                              onChange({
                                ...data,
                                mlr_cont_rows: data.mlr_cont_rows.filter((_, i) => i !== idx),
                              }),
                          )
                        }
                      />
                    )}
                  </div>
                  {isLinked ? (
                    <div className="col-span-full text-[10px] text-slate-500">
                      Synced from &apos;K&apos; Leave — edit it there.
                    </div>
                  ) : !isMlrContRowComplete(r) ? (
                    <div className="col-span-full text-[10px] text-amber-300">
                      Incomplete — click the Edit icon to finish this row.
                    </div>
                  ) : null}
                </div>
                );
              })
            )}
          </div>
        </div>
      </div>
      );
            })()}

        {allceTab === 'rec' && (() => {
          const displayedRec = buildVisibleEntries(
            data.rec_allce_rows.map((row, idx) => ({ row, idx })),
            (row, idx) => row.id || `rec-${idx}`,
            (row) => `${row.bd_no} ${row.rank} ${row.name} ${row.trade} ${row.last_from} ${row.last_to}`,
            isRecRowComplete,
          );
          return (
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="inline-flex items-center gap-2 text-xs text-slate-200">
                <input type="checkbox" checked={data.rec_allce_enabled} onChange={(e) => onChange({ ...data, rec_allce_enabled: e.target.checked })} className="rounded border-slate-600 text-emerald-500" />
                <span>Include Recreation Allowance section</span>
              </label>
            </div>
            <textarea rows={2} value={data.rec_allce_intro} onChange={(e) => onChange({ ...data, rec_allce_intro: e.target.value })} className={inputCls} />
            <FilterSortBar
              searchQuery={searchQuery}
              onSearchChange={setSearchQuery}
              shownCount={displayedRec.length}
              totalCount={data.rec_allce_rows.length}
              addLabel="Add Row"
              onAdd={() => {
                setRecDraft({ id: makeRowId('rec'), bd_no: '', rank: '', name: '', trade: '', last_from: '', last_to: '' });
                setRecError(null);
                setShowAddRecModal(true);
              }}
            />
            <div className="max-h-[440px] md:max-h-64 overflow-y-auto md:overflow-auto space-y-2 md:space-y-1.5 pr-0.5 md:pr-1">
              <div className="min-w-[680px] space-y-2 md:space-y-1.5">
                <div className={`${headerRowBaseCls} ${TWO_DATE_GRID_COLS}`}>
                  <span>BD No</span>
                  <span>Rank</span>
                  <span>Name</span>
                  <span>Trade</span>
                  <span>Last From (Dt)</span>
                  <span>Last To (Dt)</span>
                  <span>Action</span>
                </div>
                {displayedRec.map(({ row: r, idx, key: rowKey }) => (
                  <div
                    key={rowKey}
                    onBlurCapture={(e) => handleRowBlurSort('rec_allce_rows', r, rowKey, isRecRowComplete, e)}
                    className={`grid ${TWO_DATE_GRID_COLS} gap-1.5 items-end md:items-center bg-[#0C1526] border border-slate-800 rounded-md p-2 md:p-1.5`}
                  >
                    <div className="md:col-span-1 min-w-0">
                      <span className={mobileFieldLblCls}>BD No</span>
                      <input value={r.bd_no} placeholder="BD No" onChange={(e) => { const next = [...data.rec_allce_rows]; next[idx] = applyBdChangeForStandardRow(r, e.target.value, rowKey); onChange({ ...data, rec_allce_rows: next }); }} className={inputCls} />
                    </div>
                    <div className="md:col-span-1 min-w-0">
                      <span className={mobileFieldLblCls}>Rank</span>
                      <OptionSelect
                        value={r.rank}
                        options={rankOptions}
                        placeholder="Rank"
                        ariaLabel={`Rec Allce Rank Row ${idx + 1}`}
                        onChange={(val) => { markRowEdited(rowKey); const next = [...data.rec_allce_rows]; next[idx] = { ...r, rank: val }; onChange({ ...data, rec_allce_rows: next }); }}
                      />
                    </div>
                    <div className="md:col-span-1 min-w-0">
                      <span className={mobileFieldLblCls}>Name</span>
                      <input value={r.name} placeholder="Name" onChange={(e) => { markRowEdited(rowKey); const next = [...data.rec_allce_rows]; next[idx] = { ...r, name: e.target.value }; onChange({ ...data, rec_allce_rows: next }); }} className={inputCls} />
                    </div>
                    <div className="md:col-span-1 min-w-0">
                      <span className={mobileFieldLblCls}>Trade</span>
                      <OptionSelect
                        value={r.trade}
                        options={tradeOptions}
                        placeholder="Trade"
                        ariaLabel={`Rec Allce Trade Row ${idx + 1}`}
                        onChange={(val) => { markRowEdited(rowKey); const next = [...data.rec_allce_rows]; next[idx] = { ...r, trade: val }; onChange({ ...data, rec_allce_rows: next }); }}
                      />
                    </div>
                    <div className="md:col-span-1 min-w-0">
                      <span className={mobileFieldLblCls}>Last From (Dt)</span>
                      <DatePickerField
                        value={r.last_from}
                        dateFormat="DD.MM.YY"
                        compact
                        placeholder="DD.MM.YY"
                        ariaLabel={`Rec Allce Last From Date Row ${idx + 1}`}
                        onChange={(formatted) => {
                          const updated = { ...r, last_from: formatted };
                          const next = [...data.rec_allce_rows];
                          next[idx] = updated;
                          if (isRecRowComplete(updated)) {
                            releaseDraftKey(rowKey);
                            onChange({ ...data, rec_allce_rows: sortBySeniority(next) });
                          } else {
                            onChange({ ...data, rec_allce_rows: next });
                          }
                        }}
                      />
                    </div>
                    <div className="md:col-span-1 min-w-0">
                      <span className={mobileFieldLblCls}>Last To (Dt)</span>
                      <DatePickerField
                        value={r.last_to}
                        dateFormat="DD.MM.YY"
                        compact
                        placeholder="DD.MM.YY"
                        ariaLabel={`Rec Allce Last To Date Row ${idx + 1}`}
                        onChange={(formatted) => {
                          const updated = { ...r, last_to: formatted };
                          const next = [...data.rec_allce_rows];
                          next[idx] = updated;
                          if (isRecRowComplete(updated)) {
                            releaseDraftKey(rowKey);
                            onChange({ ...data, rec_allce_rows: sortBySeniority(next) });
                          } else {
                            onChange({ ...data, rec_allce_rows: next });
                          }
                        }}
                      />
                    </div>
                    <button type="button" onClick={() => requestConfirm(`Remove the Rec Allce row of ${r.rank} ${r.name} (BD ${r.bd_no})?`, () => { releaseDraftKey(rowKey); onChange({ ...data, rec_allce_rows: data.rec_allce_rows.filter((_, i) => i !== idx) }); })} className="md:col-span-1 p-1 text-slate-400 hover:text-red-400 justify-self-center" title="Remove row">
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
          );
        })()}

        {allceTab === 'hra' && (() => {
          const displayedHra = buildVisibleEntries(
            visibleHraEntries,
            (row, idx) => row.marriageId || row.id || `hra-${idx}`,
            (row) => `${row.bd_no} ${row.rank} ${row.name} ${row.trade} ${row.wef}`,
            isHraRowComplete,
          );
          return (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex items-center gap-2 text-xs text-slate-200">
                  <input type="checkbox" checked={data.hra_enabled} onChange={(e) => onChange({ ...data, hra_enabled: e.target.checked })} className="rounded border-slate-600 text-emerald-500" />
                  <span>Include HRA Marriage section</span>
                </label>
                <span className="inline-flex items-center gap-1 text-[11px] text-emerald-300/80">
                  <Lock className="w-3 h-3" />
                  <span>Auto-synced from &apos;L&apos; Marriage (edit or remove in &apos;L&apos; Marriage)</span>
                </span>
              </div>
            </div>
            <textarea rows={2} value={data.hra_intro} onChange={(e) => onChange({ ...data, hra_intro: e.target.value })} className={inputCls} />
            <FilterSortBar
              searchQuery={searchQuery}
              onSearchChange={setSearchQuery}
              shownCount={displayedHra.length}
              totalCount={visibleHraEntries.length}
              addLabel="Add Row"
              onAdd={() => {
                setEditingHraIdx(null);
                setHraDraft({ id: makeRowId('hra'), bd_no: '', rank: '', name: '', trade: '', wef: '' });
                setHraError(null);
                setShowAddHraModal(true);
              }}
            />
            <div className="max-h-[440px] md:max-h-64 overflow-y-auto md:overflow-auto space-y-2 md:space-y-1.5 pr-0.5 md:pr-1">
          <div className="min-w-[680px] space-y-2 md:space-y-1.5">
            {hiddenHraCount > 0 && (
              <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-200">
                <span>{hiddenHraCount} row(s) auto-filled from &apos;L&apos; Marriage are hidden while &apos;L&apos; Marriage is hidden.</span>
                <button
                  type="button"
                  onClick={() =>
                    onChange({
                      ...data,
                      occurrences_enabled: true,
                      marriage_enabled: true,
                    })
                  }
                  className="px-2 py-0.5 rounded bg-amber-500/20 border border-amber-400/40 text-amber-200 hover:bg-amber-500/30 font-semibold shrink-0"
                >
                  Unhide &apos;L&apos; Marriage
                </button>
              </div>
            )}
            <div className={`${headerRowBaseCls} ${AUTH_GRID_COLS}`}>
              <span>BD No</span>
              <span>Rank</span>
              <span>Name</span>
              <span>Trade</span>
              <span>Wef</span>
              <span>Action</span>
            </div>
            {displayedHra.length === 0 ? (
              <p className="text-[11px] text-slate-500 px-1 py-2">
                No HRA rows yet — they are auto-added from &apos;L&apos; Marriage, or click &quot;Add Row&quot;.
              </p>
            ) : (
              displayedHra.map(({ row: r, idx }) => {
                const isLinked = Boolean(r.marriageId && marriageById.has(r.marriageId));
                return (
                <div
                  key={r.marriageId || r.id || `hra-${idx}`}
                  className={`grid ${AUTH_GRID_COLS} gap-1.5 items-end md:items-center bg-[#0C1526] border ${isLinked || isHraRowComplete(r) ? 'border-slate-800' : 'border-amber-500/40'} rounded-md p-2 md:p-1.5`}
                >
                  <div className="md:col-span-1 min-w-0">
                    <span className={mobileFieldLblCls}>BD No</span>
                    <div className={`${roCellCls} font-mono font-semibold text-emerald-400`}>{r.bd_no || '—'}</div>
                  </div>
                  <div className="md:col-span-1 min-w-0">
                    <span className={mobileFieldLblCls}>Rank</span>
                    <div className={`${roCellCls} `}>{r.rank || '—'}</div>
                  </div>
                  <div className="md:col-span-1 min-w-0">
                    <span className={mobileFieldLblCls}>Name</span>
                    <div className={`${roCellCls} `}>{r.name || '—'}</div>
                  </div>
                  <div className="md:col-span-1 min-w-0">
                    <span className={mobileFieldLblCls}>Trade</span>
                    <div className={`${roCellCls} `}>{r.trade || '—'}</div>
                  </div>
                  <div className="md:col-span-1 min-w-0">
                    <span className={mobileFieldLblCls}>Wef</span>
                    <div className={`${roCellCls} text-center tabular-nums`}>{r.wef || '—'}</div>
                  </div>
                  <div className="md:col-span-1 min-w-0 flex md:justify-center">
                    {isLinked ? (
                      <span
                        className="p-1.5 text-slate-500 cursor-not-allowed"
                        title="Auto-added from 'L' Marriage (edit or remove in 'L' Marriage)"
                      >
                        <Lock className="w-3.5 h-3.5" />
                      </span>
                    ) : (
                      <RowIconButtons
                        onEdit={() => {
                          setEditingHraIdx(idx);
                          setHraDraft({ ...r });
                          setHraError(null);
                          setShowAddHraModal(true);
                        }}
                        onRemove={() =>
                          requestConfirm(
                            `Remove the HRA row of ${r.rank} ${r.name} (BD ${r.bd_no})?`,
                            () =>
                              onChange({
                                ...data,
                                hra_rows: data.hra_rows.filter((_, i) => i !== idx),
                              }),
                          )
                        }
                      />
                    )}
                  </div>
                  {isLinked ? (
                    <div className="col-span-full text-[10px] text-slate-500">
                      Synced from &apos;L&apos; Marriage — edit it there.
                    </div>
                  ) : !isHraRowComplete(r) ? (
                    <div className="col-span-full text-[10px] text-amber-300">
                      Incomplete — click the Edit icon to finish this row.
                    </div>
                  ) : null}
                </div>
                );
              })
            )}
          </div>
        </div>
      </div>
      );
                })()}
        {showMlrContModal && mlrContDraft && (
          <AddModal
            title="Edit MLR Cont Row"
            subtitle="This row is not linked to a leave, so it can be edited here. (Leave-linked MLR Cont rows are edited from 'K' Leave.)"
            error={mlrContError}
            submitLabel="Submit — Save Changes"
            onClose={() => { setShowMlrContModal(false); setMlrContDraft(null); setMlrContError(null); setEditingMlrContIdx(null); }}
            onSubmit={() => {
              if (!isMlrContRowComplete(mlrContDraft)) {
                setMlrContError('All fields must be filled: BD No, Rank, Name, Trade, Dt Ceased and Dt Cont.');
                return;
              }
              if (editingMlrContIdx !== null) {
                const next = [...data.mlr_cont_rows];
                next[editingMlrContIdx] = mlrContDraft;
                onChange({ ...data, mlr_cont_enabled: true, mlr_cont_rows: next });
              }
              setShowMlrContModal(false); setMlrContDraft(null); setMlrContError(null); setEditingMlrContIdx(null);
            }}
          >
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">BD No *</label>
                <input value={mlrContDraft.bd_no} placeholder="BD No" autoFocus onChange={(e) => setMlrContDraft(applyBdChangeForStandardRow(mlrContDraft, e.target.value, mlrContDraft.id || 'edit-mlrc'))} className={inputCls} />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">Rank *</label>
                <OptionSelect value={mlrContDraft.rank} options={rankOptions} placeholder="Rank" ariaLabel="Edit MLR Cont Rank" onChange={(val) => setMlrContDraft({ ...mlrContDraft, rank: val })} />
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-300 mb-1">Name *</label>
              <input value={mlrContDraft.name} placeholder="Name" onChange={(e) => setMlrContDraft({ ...mlrContDraft, name: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-300 mb-1">Trade *</label>
              <OptionSelect value={mlrContDraft.trade} options={tradeOptions} placeholder="Trade" ariaLabel="Edit MLR Cont Trade" onChange={(val) => setMlrContDraft({ ...mlrContDraft, trade: val })} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">Dt Ceased *</label>
                <DatePickerField value={mlrContDraft.dt_ceased} dateFormat="DD.MM.YY" compact placeholder="DD.MM.YY" ariaLabel="Edit MLR Cont Dt Ceased" onChange={(formatted) => setMlrContDraft({ ...mlrContDraft, dt_ceased: formatted })} />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">Dt Cont *</label>
                <DatePickerField value={mlrContDraft.dt_cont} dateFormat="DD.MM.YY" compact placeholder="DD.MM.YY" ariaLabel="Edit MLR Cont Dt Cont" onChange={(formatted) => setMlrContDraft({ ...mlrContDraft, dt_cont: formatted })} />
              </div>
            </div>
          </AddModal>
        )}
        {showAddTjraModal && tjraDraft && (
          <AddModal
            title="Add TJRA / LRA Row"
            subtitle="Fill all info, then Submit — the row is added only on Submit. (TJRA / LRA / Total: fill TJRA and LRA, Total is auto-calculated.)"
            error={tjraError}
            onClose={() => { setShowAddTjraModal(false); setTjraDraft(null); setTjraError(null); }}
            onSubmit={() => {
              const sum = parseDayInt(tjraDraft.tjra) + parseDayInt(tjraDraft.lra);
              const row: PorTjraRow = {
                ...tjraDraft,
                total: tjraDraft.total.trim() || (sum > 0 ? formatPorDay(sum, false) : ''),
                // Places = the member's Home District when left blank.
                places: tjraDraft.places.trim() || homeDistrictForBd(tjraDraft.bd_no),
              };
              syncPlacesToMemberDb(row);
              if (!isTjraRowComplete(row)) {
                setTjraError('All fields must be filled: BD No, Rank, Name, Trade, TJRA or LRA, Total and Places.');
                return;
              }
              if (
                data.tjra_rows.some(
                  (x) =>
                    sameText(x.bd_no, row.bd_no) &&
                    sameText(x.tjra, row.tjra) &&
                    sameText(x.lra, row.lra) &&
                    sameText(x.total, row.total) &&
                    sameText(x.places, row.places),
                )
              ) {
                setTjraError('Duplicate entry: this member already has a TJRA/LRA row with the same information.');
                return;
              }
              upsertRowAirmanIfEdited(row, row.id || 'add-tjra');
              registerNewDraft(row.id || 'add-tjra');
              onChange({ ...data, tjra_enabled: true, tjra_rows: [row, ...data.tjra_rows] });
              setShowAddTjraModal(false); setTjraDraft(null); setTjraError(null);
            }}
          >
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">BD No *</label>
                <input value={tjraDraft.bd_no} placeholder="BD No" autoFocus onChange={(e) => { const next = applyBdChangeForStandardRow(tjraDraft, e.target.value, tjraDraft.id || 'add-tjra'); if (!next.places?.trim()) { const dist = homeDistrictForBd(next.bd_no); if (dist) next.places = dist; } setTjraDraft(next); }} className={inputCls} />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">Rank *</label>
                <OptionSelect value={tjraDraft.rank} options={rankOptions} placeholder="Rank" ariaLabel="Add TJRA Rank" onChange={(val) => { markRowEdited(tjraDraft.id || 'add-tjra'); setTjraDraft({ ...tjraDraft, rank: val }); }} />
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-300 mb-1">Name *</label>
              <input value={tjraDraft.name} placeholder="Name" onChange={(e) => { markRowEdited(tjraDraft.id || 'add-tjra'); setTjraDraft({ ...tjraDraft, name: e.target.value }); }} className={inputCls} />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-300 mb-1">Trade *</label>
              <OptionSelect value={tjraDraft.trade} options={tradeOptions} placeholder="Trade" ariaLabel="Add TJRA Trade" onChange={(val) => { markRowEdited(tjraDraft.id || 'add-tjra'); setTjraDraft({ ...tjraDraft, trade: val }); }} />
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">TJRA *</label>
                <input value={tjraDraft.tjra} placeholder="02" onChange={(e) => setTjraDraft({ ...tjraDraft, tjra: e.target.value })} className={`${inputCls} text-center tabular-nums`} />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">LRA *</label>
                <input value={tjraDraft.lra} placeholder="13" onChange={(e) => setTjraDraft({ ...tjraDraft, lra: e.target.value })} className={`${inputCls} text-center tabular-nums`} />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">Total</label>
                <input value={tjraDraft.total} placeholder="Auto" onChange={(e) => setTjraDraft({ ...tjraDraft, total: e.target.value })} className={`${inputCls} text-center tabular-nums`} />
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-300 mb-1">Places *</label>
              <input value={tjraDraft.places} placeholder="Home District (auto)" onChange={(e) => setTjraDraft({ ...tjraDraft, places: e.target.value })} className={inputCls} />
            </div>
          </AddModal>
        )}
        {showAddMlrAuthModal && mlrAuthDraft && (
          <AddModal
            title={editingMlrAuthIdx !== null ? 'Edit MLR Auth Row' : 'Add MLR Auth Row'}
            subtitle="Fill all info, then Submit."
            error={mlrAuthError}
            submitLabel={editingMlrAuthIdx !== null ? 'Submit — Save Changes' : 'Submit — Add Row'}
            onClose={() => { setShowAddMlrAuthModal(false); setMlrAuthDraft(null); setMlrAuthError(null); setEditingMlrAuthIdx(null); }}
            onSubmit={() => {
              if (!isMlrAuthRowComplete(mlrAuthDraft)) {
                setMlrAuthError('All fields must be filled: BD No, Rank, Name, Trade and Wef.');
                return;
              }
              if (
                data.mlr_auth_rows.some(
                  (x, i) =>
                    i !== editingMlrAuthIdx &&
                    sameText(x.bd_no, mlrAuthDraft.bd_no) &&
                    sameText(x.wef, mlrAuthDraft.wef),
                )
              ) {
                setMlrAuthError('Duplicate entry: this member already has an MLR Auth row with the same Wef date.');
                return;
              }
              upsertRowAirmanIfEdited(mlrAuthDraft, mlrAuthDraft.id || 'add-mlra');
              if (editingMlrAuthIdx !== null) {
                const next = [...data.mlr_auth_rows];
                next[editingMlrAuthIdx] = mlrAuthDraft;
                onChange({ ...data, mlr_auth_enabled: true, mlr_auth_rows: next });
              } else {
                registerNewDraft(mlrAuthDraft.id || 'add-mlra');
                onChange({ ...data, mlr_auth_enabled: true, mlr_auth_rows: [mlrAuthDraft, ...data.mlr_auth_rows] });
              }
              setShowAddMlrAuthModal(false); setMlrAuthDraft(null); setMlrAuthError(null); setEditingMlrAuthIdx(null);
            }}
          >
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">BD No *</label>
                <input value={mlrAuthDraft.bd_no} placeholder="BD No" autoFocus onChange={(e) => setMlrAuthDraft(applyBdChangeForStandardRow(mlrAuthDraft, e.target.value, mlrAuthDraft.id || 'add-mlra'))} className={inputCls} />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">Rank *</label>
                <OptionSelect value={mlrAuthDraft.rank} options={rankOptions} placeholder="Rank" ariaLabel="Add MLR Auth Rank" onChange={(val) => { markRowEdited(mlrAuthDraft.id || 'add-mlra'); setMlrAuthDraft({ ...mlrAuthDraft, rank: val }); }} />
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-300 mb-1">Name *</label>
              <input value={mlrAuthDraft.name} placeholder="Name" onChange={(e) => { markRowEdited(mlrAuthDraft.id || 'add-mlra'); setMlrAuthDraft({ ...mlrAuthDraft, name: e.target.value }); }} className={inputCls} />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-300 mb-1">Trade *</label>
              <OptionSelect value={mlrAuthDraft.trade} options={tradeOptions} placeholder="Trade" ariaLabel="Add MLR Auth Trade" onChange={(val) => { markRowEdited(mlrAuthDraft.id || 'add-mlra'); setMlrAuthDraft({ ...mlrAuthDraft, trade: val }); }} />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-300 mb-1">Wef (Dt) *</label>
              <DatePickerField value={mlrAuthDraft.wef} dateFormat="DD.MM.YY" compact placeholder="DD.MM.YY" ariaLabel="Add MLR Auth Wef Date" onChange={(formatted) => setMlrAuthDraft({ ...mlrAuthDraft, wef: formatted })} />
            </div>
          </AddModal>
        )}
        {showAddRecModal && recDraft && (
          <AddModal
            title="Add Recreation Allowance Row"
            subtitle="Fill all info, then Submit — the row is added only on Submit."
            error={recError}
            onClose={() => { setShowAddRecModal(false); setRecDraft(null); setRecError(null); }}
            onSubmit={() => {
              if (!isRecRowComplete(recDraft)) {
                setRecError('All fields must be filled: BD No, Rank, Name, Trade, Last From and Last To.');
                return;
              }
              if (
                data.rec_allce_rows.some(
                  (x) =>
                    sameText(x.bd_no, recDraft.bd_no) &&
                    sameText(x.last_from, recDraft.last_from) &&
                    sameText(x.last_to, recDraft.last_to),
                )
              ) {
                setRecError('Duplicate entry: this member already has a Rec Allce row with the same Last From / Last To.');
                return;
              }
              upsertRowAirmanIfEdited(recDraft, recDraft.id || 'add-rec');
              registerNewDraft(recDraft.id || 'add-rec');
              onChange({ ...data, rec_allce_enabled: true, rec_allce_rows: [recDraft, ...data.rec_allce_rows] });
              setShowAddRecModal(false); setRecDraft(null); setRecError(null);
            }}
          >
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">BD No *</label>
                <input value={recDraft.bd_no} placeholder="BD No" autoFocus onChange={(e) => setRecDraft(applyBdChangeForStandardRow(recDraft, e.target.value, recDraft.id || 'add-rec'))} className={inputCls} />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">Rank *</label>
                <OptionSelect value={recDraft.rank} options={rankOptions} placeholder="Rank" ariaLabel="Add Rec Rank" onChange={(val) => { markRowEdited(recDraft.id || 'add-rec'); setRecDraft({ ...recDraft, rank: val }); }} />
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-300 mb-1">Name *</label>
              <input value={recDraft.name} placeholder="Name" onChange={(e) => { markRowEdited(recDraft.id || 'add-rec'); setRecDraft({ ...recDraft, name: e.target.value }); }} className={inputCls} />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-300 mb-1">Trade *</label>
              <OptionSelect value={recDraft.trade} options={tradeOptions} placeholder="Trade" ariaLabel="Add Rec Trade" onChange={(val) => { markRowEdited(recDraft.id || 'add-rec'); setRecDraft({ ...recDraft, trade: val }); }} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">Last From (Dt) *</label>
                <DatePickerField value={recDraft.last_from} dateFormat="DD.MM.YY" compact placeholder="DD.MM.YY" ariaLabel="Add Rec Last From Date" onChange={(formatted) => setRecDraft({ ...recDraft, last_from: formatted })} />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">Last To (Dt) *</label>
                <DatePickerField value={recDraft.last_to} dateFormat="DD.MM.YY" compact placeholder="DD.MM.YY" ariaLabel="Add Rec Last To Date" onChange={(formatted) => setRecDraft({ ...recDraft, last_to: formatted })} />
              </div>
            </div>
          </AddModal>
        )}
        {showAddHraModal && hraDraft && (
          <AddModal
            title={editingHraIdx !== null ? 'Edit HRA Marriage Row' : 'Add HRA Marriage Row'}
            subtitle="Fill all info, then Submit."
            error={hraError}
            submitLabel={editingHraIdx !== null ? 'Submit — Save Changes' : 'Submit — Add Row'}
            onClose={() => { setShowAddHraModal(false); setHraDraft(null); setHraError(null); setEditingHraIdx(null); }}
            onSubmit={() => {
              if (!isHraRowComplete(hraDraft)) {
                setHraError('All fields must be filled: BD No, Rank, Name, Trade and Wef.');
                return;
              }
              if (
                data.hra_rows.some(
                  (x, i) =>
                    i !== editingHraIdx &&
                    sameText(x.bd_no, hraDraft.bd_no) &&
                    sameText(x.wef, hraDraft.wef),
                )
              ) {
                setHraError('Duplicate entry: this member already has an HRA row with the same Wef date.');
                return;
              }
              upsertRowAirmanIfEdited(hraDraft, hraDraft.id || 'add-hra');
              if (editingHraIdx !== null) {
                const next = [...data.hra_rows];
                next[editingHraIdx] = hraDraft;
                onChange({ ...data, hra_enabled: true, hra_rows: next });
              } else {
                registerNewDraft(hraDraft.id || 'add-hra');
                onChange({ ...data, hra_enabled: true, hra_rows: [hraDraft, ...data.hra_rows] });
              }
              setShowAddHraModal(false); setHraDraft(null); setHraError(null); setEditingHraIdx(null);
            }}
          >
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">BD No *</label>
                <input value={hraDraft.bd_no} placeholder="BD No" autoFocus onChange={(e) => setHraDraft(applyBdChangeForStandardRow(hraDraft, e.target.value, hraDraft.id || 'add-hra'))} className={inputCls} />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">Rank *</label>
                <OptionSelect value={hraDraft.rank} options={rankOptions} placeholder="Rank" ariaLabel="Add HRA Rank" onChange={(val) => { markRowEdited(hraDraft.id || 'add-hra'); setHraDraft({ ...hraDraft, rank: val }); }} />
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-300 mb-1">Name *</label>
              <input value={hraDraft.name} placeholder="Name" onChange={(e) => { markRowEdited(hraDraft.id || 'add-hra'); setHraDraft({ ...hraDraft, name: e.target.value }); }} className={inputCls} />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-300 mb-1">Trade *</label>
              <OptionSelect value={hraDraft.trade} options={tradeOptions} placeholder="Trade" ariaLabel="Add HRA Trade" onChange={(val) => { markRowEdited(hraDraft.id || 'add-hra'); setHraDraft({ ...hraDraft, trade: val }); }} />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-300 mb-1">Wef (Dt) *</label>
              <DatePickerField value={hraDraft.wef} dateFormat="DD.MM.YY" compact placeholder="DD.MM.YY" ariaLabel="Add HRA Wef Date" onChange={(formatted) => setHraDraft({ ...hraDraft, wef: formatted })} />
            </div>
          </AddModal>
        )}
      </div>
    );
  }

  // porc_occurrences ('L', 'M', 'N', 'W')
  const occConfig: Record<
    OccurrenceSubTab,
    {
      label: string;
      key: keyof Pick<PorCombinedData, 'marriage_entries' | 'child_entries' | 'name_change_entries' | 'punishment_entries'>;
      enabledKey: 'marriage_enabled' | 'child_enabled' | 'name_change_enabled' | 'punishment_enabled';
      placeholder: string;
    }
  > = {
    marriage: {
      label: "'L' Marriage",
      key: 'marriage_entries',
      enabledKey: 'marriage_enabled',
      placeholder: "Married to '...' D/O ... Vill: ..., PO: ..., PS: ..., Dist: ... on ... according to the Islamic rites. Auth: Nikahnama and AOC.",
    },
    child: {
      label: "'M' Child Birth",
      key: 'child_entries',
      enabledKey: 'child_enabled',
      placeholder: "Wife of the m/n airman ... blessed with a male/female child named '...' on ... at ... Auth: Birth Cert & AOC.",
    },
    name_change: {
      label: "'N' Name Change",
      key: 'name_change_entries',
      enabledKey: 'name_change_enabled',
      placeholder: "Amdt to read the name of his Wife/Child as '...' instead of '...'. Auth: Birth Cert and AOC.",
    },
    punishment: {
      label: "'W' Punishment",
      key: 'punishment_entries',
      enabledKey: 'punishment_enabled',
      placeholder: "Issued with 'Letter of Displeasure' by ... Auth: ... and AOC.",
    },
  };

  const activeOcc = occConfig[occTab];
  const activeEntries = data[activeOcc.key];
  const occParentHidden = data.occurrences_enabled === false;
  const activeOccEnabled = data[activeOcc.enabledKey] !== false;

  const updateEntries = (nextList: PorOccurrenceEntry[]) => {
    onChange({ ...data, [activeOcc.key]: nextList });
  };

  const updateMarriageEntry = (
    idx: number,
    nextEntry: PorOccurrenceEntry,
    options?: { sortIfComplete?: boolean },
  ) => {
    const prevEntry = data.marriage_entries[idx];
    const marriageId = nextEntry.id || prevEntry.id || makeMarriageId();
    const rebuiltOcc = buildMarriageOccurrenceText(nextEntry);
    const ensuredNext: PorOccurrenceEntry = {
      ...nextEntry,
      id: marriageId,
      occurrence: rebuiltOcc || nextEntry.occurrence,
    };

    const nextMarriageEntries = [...data.marriage_entries];
    nextMarriageEntries[idx] = ensuredNext;

    const syncedHraFields = {
      marriageId,
      bd_no: ensuredNext.bd_no,
      rank: ensuredNext.rank,
      name: ensuredNext.name,
      trade: stripTradeGroup(ensuredNext.trade_gp),
      wef: formatMarriageDateAsWef(ensuredNext.marriage_date ?? ''),
    };

    let matchedExistingHra = false;
    const updatedHra = data.hra_rows.map((h) => {
      if (h.marriageId === marriageId || (prevEntry.id && h.marriageId === prevEntry.id)) {
        matchedExistingHra = true;
        return { ...h, ...syncedHraFields };
      }
      return h;
    });

    const nextHraRows = sortBySeniority(
      matchedExistingHra ? updatedHra : [...updatedHra, syncedHraFields],
    );

    const complete = isOccEntryComplete(ensuredNext, 'marriage');
    const canSortNow = Boolean(options?.sortIfComplete && complete);
    if (canSortNow) {
      releaseDraftKey(marriageId);
    }

    onChange({
      ...data,
      marriage_entries: canSortNow ? sortBySeniority(nextMarriageEntries) : nextMarriageEntries,
      hra_enabled: true,
      hra_rows: nextHraRows,
    });
  };

  const handleDeleteMarriageEntry = (idx: number) => {
    const target = data.marriage_entries[idx];
    if (target?.id) releaseDraftKey(target.id);
    const nextMarriages = data.marriage_entries.filter((_, i) => i !== idx);
    const nextHraRows = data.hra_rows.filter(
      (h) => !(h.marriageId && target.id && h.marriageId === target.id),
    );
    onChange({
      ...data,
      marriage_entries: nextMarriages,
      hra_rows: nextHraRows,
    });
  };

  const displayedOccEntries = buildVisibleEntries(
    activeEntries.map((row, idx) => ({ row, idx })),
    (row, idx) => row.id || `${occTab}-${idx}`,
    (row) => `${row.bd_no} ${row.rank} ${row.name} ${row.trade_gp} ${row.wife_name ?? ''} ${row.occurrence}`,
    (row) => isOccEntryComplete(row, occTab),
  );

  const openAddOcc = () => {
    setEditingOccId(null);
    setAddOccTab(occTab);
    setOccDraft(
      occTab === 'marriage'
        ? {
            id: makeMarriageId(),
            bd_no: '',
            rank: '',
            name: '',
            trade_gp: '',
            wife_name: '',
            wife_father: '',
            wife_mother: '',
            wife_vill: '',
            wife_po: '',
            wife_ps: '',
            wife_dist: '',
            marriage_date: '',
            marriage_rites: 'Islamic rites',
            marriage_auth: 'Nikahnama and AOC',
            occurrence: '',
          }
        : occTab === 'child'
          ? {
              id: makeRowId(occTab),
              bd_no: '',
              rank: '',
              name: '',
              trade_gp: '',
              occurrence: '',
              child_wife: '',
              child_name: '',
              child_gender: '',
              child_dob: '',
              child_place: '',
              child_auth: 'Birth Cert & AOC',
            }
          : occTab === 'name_change'
            ? {
                id: makeRowId(occTab),
                bd_no: '',
                rank: '',
                name: '',
                trade_gp: '',
                occurrence: '',
                nc_relation: 'Wife',
                nc_new: '',
                nc_old: '',
                nc_auth: 'Birth Cert and AOC',
              }
            : occTab === 'punishment'
              ? {
                  id: makeRowId(occTab),
                  bd_no: '',
                  rank: '',
                  name: '',
                  trade_gp: '',
                  occurrence: '',
                  pun_type: '',
                  pun_by: '',
                  pun_date: '',
                  pun_details: '',
                  pun_auth: '',
                }
              : {
                  id: makeRowId(occTab),
                  bd_no: '',
                  rank: '',
                  name: '',
                  trade_gp: '',
                  occurrence: '',
                },
    );
    setOccError(null);
    setShowAddOccModal(true);
  };

  return (
    <div className="space-y-2.5">
      {confirmDialog}
      {renderBdDatalist()}
      {(occParentHidden || !activeOccEnabled) && (
        <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-200">
          <span>
            {occParentHidden
              ? "All 'L/M/N/W' occurrence sections are hidden from the document (data preserved)."
              : `${activeOcc.label} is hidden from the document (data preserved; subsequent sections continue numbering).`}
          </span>
          <button
            type="button"
            onClick={() =>
              onChange(
                occParentHidden
                  ? { ...data, occurrences_enabled: true }
                  : { ...data, [activeOcc.enabledKey]: true },
              )
            }
            className="px-2 py-0.5 rounded bg-amber-500/20 border border-amber-400/40 text-amber-200 hover:bg-amber-500/30 font-semibold shrink-0"
          >
            Unhide
          </button>
        </div>
      )}
      {!occLock ? (
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {(Object.keys(occConfig) as OccurrenceSubTab[]).map((k) => {
            const cfg = occConfig[k];
            const isTabActive = occTab === k;
            const enabled = data[cfg.enabledKey] !== false;
            const isHidden = !enabled || occParentHidden;
            return (
              <div
                key={k}
                className={`inline-flex items-center rounded-md border overflow-hidden transition-colors ${
                  isTabActive
                    ? isHidden
                      ? 'bg-amber-500/10 border-amber-500/50 text-amber-200'
                      : 'bg-emerald-500/20 border-emerald-500/60 text-emerald-300'
                    : isHidden
                      ? 'bg-[#0D1628] border-slate-800/80 text-slate-500'
                      : 'bg-[#111C31] border-slate-800 text-slate-300 hover:text-white'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setOccTab(k)}
                  className={`px-2 py-1 text-[11px] font-semibold ${isHidden ? 'line-through opacity-75' : ''}`}
                >
                  {cfg.label} ({data[cfg.key].length})
                </button>
                <button
                  type="button"
                  onClick={() => onChange({ ...data, [cfg.enabledKey]: !enabled })}
                  title={enabled ? `Hide ${cfg.label} from document` : `Show ${cfg.label} in document`}
                  aria-label={enabled ? `Hide ${cfg.label}` : `Show ${cfg.label}`}
                  className={`px-1.5 py-1 border-l transition-colors ${
                    isTabActive ? 'border-emerald-500/30' : 'border-slate-800'
                  } ${
                    enabled
                      ? 'text-emerald-400 hover:bg-emerald-500/15'
                      : 'text-amber-400 hover:bg-amber-500/15'
                  }`}
                >
                  {enabled ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                </button>
              </div>
            );
          })}
        </div>
      </div>
      ) : null}

      <FilterSortBar
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        shownCount={displayedOccEntries.length}
        totalCount={activeEntries.length}
        placeholder="Search BD No, Rank, Name, Trade, Details..."
        addLabel="Add Entry"
        onAdd={openAddOcc}
      />

      {activeEntries.length === 0 ? (
        <p className="text-xs text-slate-400 py-2">
          No entries in {activeOcc.label}. Click &quot;Add Entry&quot; to include this section in the Combined POR.
        </p>
      ) : (
        <div className="max-h-72 overflow-auto pr-1">
          <div className="min-w-[620px] space-y-2">
            <div className={`${headerRowBaseCls} ${OCC_GRID_COLS}`}>
              <span>BD No</span>
              <span>Rank</span>
              <span>Name</span>
              <span>Trade &amp; Gp</span>
              <span>Action</span>
            </div>
          {displayedOccEntries.map(({ row: rawEntry, idx }) => {
            let entry = rawEntry;
            if (rawEntry.occurrence) {
              if (occTab === 'marriage' && rawEntry.wife_name === undefined) {
                entry = { ...rawEntry, ...(parseMarriageOccurrenceFields(rawEntry.occurrence) ?? {}) };
              } else if (occTab === 'child' && rawEntry.child_name === undefined) {
                entry = { ...rawEntry, ...(parseChildOccurrenceFields(rawEntry.occurrence) ?? {}) };
              } else if (occTab === 'name_change' && rawEntry.nc_new === undefined) {
                entry = { ...rawEntry, ...(parseNameChangeOccurrenceFields(rawEntry.occurrence) ?? {}) };
              } else if (occTab === 'punishment' && rawEntry.pun_type === undefined) {
                entry = { ...rawEntry, ...(parsePunishmentOccurrenceFields(rawEntry.occurrence) ?? {}) };
              }
            }
            const complete = isOccEntryComplete(entry, occTab);

            return (
              <div
                key={entry.id || `${occTab}-${idx}`}
                className={`bg-[#0C1526] border ${complete ? 'border-slate-800' : 'border-amber-500/40'} rounded-md p-2 md:p-1.5 space-y-1.5`}
              >
                <div className={`grid ${OCC_GRID_COLS} gap-1.5 items-center`}>
                  <div className="md:col-span-1 min-w-0">
                    <span className={mobileFieldLblCls}>BD No</span>
                    <div className={`${roCellCls} font-mono font-semibold text-emerald-400`}>{entry.bd_no || '—'}</div>
                  </div>
                  <div className="md:col-span-1 min-w-0">
                    <span className={mobileFieldLblCls}>Rank</span>
                    <div className={roCellCls}>{entry.rank || '—'}</div>
                  </div>
                  <div className="md:col-span-1 min-w-0">
                    <span className={mobileFieldLblCls}>Name</span>
                    <div className={roCellCls}>{entry.name || '—'}</div>
                  </div>
                  <div className="md:col-span-1 min-w-0">
                    <span className={mobileFieldLblCls}>Trade &amp; Gp</span>
                    <div className={roCellCls}>{entry.trade_gp || '—'}</div>
                  </div>
                  <div className="md:col-span-1 min-w-0 flex md:justify-center">
                    <RowIconButtons
                      onEdit={() => {
                        setAddOccTab(occTab);
                        setEditingOccId(entry.id || `idx:${idx}`);
                        setOccDraft({ ...entry });
                        setOccError(null);
                        setShowAddOccModal(true);
                      }}
                      onRemove={() =>
                        requestConfirm(
                          `Remove this ${activeOcc.label} entry of ${entry.rank} ${entry.name} (BD ${entry.bd_no})?`,
                          () => {
                            if (occTab === 'marriage') {
                              handleDeleteMarriageEntry(idx);
                            } else {
                              updateEntries(activeEntries.filter((_, i) => i !== idx));
                            }
                          },
                        )
                      }
                    />
                  </div>
                </div>
                <div>
                  <span className={mobileFieldLblCls}>Particulars</span>
                  <div className="w-full px-2 py-1.5 text-[11px] leading-relaxed bg-[#091120] text-slate-300 border border-slate-700/70 rounded-md whitespace-pre-wrap select-none">
                    {entry.occurrence || '—'}
                  </div>
                </div>
                {!complete ? (
                  <div className="text-[10px] text-amber-300">
                    Incomplete — click the Edit icon to finish this entry.
                  </div>
                ) : null}
              </div>
            );
          })}
          </div>
        </div>
      )}
            {showAddOccModal && occDraft && (
        <AddModal
          title={`${editingOccId !== null ? 'Edit' : 'Add'} ${occConfig[addOccTab].label} Entry`}
          subtitle={
            addOccTab === 'marriage'
              ? "Fill all info, then Submit. HRA Marriage is auto-synced from it."
              : 'Fill all info, then Submit.'
          }
          error={occError}
          submitLabel={editingOccId !== null ? 'Submit — Save Changes' : 'Submit — Add Entry'}
          onClose={() => { setShowAddOccModal(false); setOccDraft(null); setOccError(null); setEditingOccId(null); }}
          onSubmit={() => {
            const isMarriage = addOccTab === 'marriage';
            const builtText = isMarriage
              ? ''
              : buildOccurrenceTextForTab(occDraft, addOccTab);
            const effectiveDraft: PorOccurrenceEntry = builtText
              ? { ...occDraft, occurrence: builtText }
              : occDraft;
            if (!isOccEntryComplete(effectiveDraft, addOccTab)) {
              setOccError(
                isMarriage
                  ? 'All fields must be filled: BD No, Rank, Name, Trade & Gp, and the marriage particulars (wife, parents, address, date).'
                  : addOccTab === 'child'
                    ? 'All fields must be filled: BD No, Rank, Name, Trade & Gp, Wife Name, Child Name, Gender, Date of Birth and Place.'
                    : addOccTab === 'name_change'
                      ? 'All fields must be filled: BD No, Rank, Name, Trade & Gp, Relation, New Name and Old Name.'
                      : 'All fields must be filled: BD No, Rank, Name, Trade & Gp, Punishment, Issued By, Date and Details.',
              );
              return;
            }
            const cfg = occConfig[addOccTab];
            const existingForTab = data[cfg.key];
            const editIdx =
              editingOccId !== null
                ? existingForTab.findIndex(
                    (x, i) => (x.id || `idx:${i}`) === editingOccId,
                  )
                : -1;
            const isDuplicateOcc = existingForTab.some((x, i) =>
              i !== editIdx &&
              (isMarriage
                ? sameText(x.bd_no, occDraft.bd_no) &&
                  sameText(x.marriage_date, occDraft.marriage_date) &&
                  sameText(x.wife_name, occDraft.wife_name)
                : sameText(x.bd_no, effectiveDraft.bd_no) &&
                  sameText(x.occurrence, effectiveDraft.occurrence)),
            );
            if (isDuplicateOcc) {
              setOccError('Duplicate entry: this member already has an entry with the same information in this section.');
              return;
            }
            // Edit mode: replace the existing entry (marriage also re-syncs its HRA row).
            if (editIdx >= 0) {
              const target = existingForTab[editIdx];
              const id = target.id || occDraft.id || makeRowId(addOccTab);
              if (isMarriage) {
                const entry: PorOccurrenceEntry = {
                  ...occDraft,
                  id,
                  occurrence: buildMarriageOccurrenceText(occDraft) || occDraft.occurrence,
                };
                const nextEntries = [...data.marriage_entries];
                nextEntries[editIdx] = entry;
                let matchedHra = false;
                const nextHra = data.hra_rows.map((h) => {
                  if (h.marriageId === id) {
                    matchedHra = true;
                    return {
                      ...h,
                      bd_no: entry.bd_no,
                      rank: entry.rank,
                      name: entry.name,
                      trade: stripTradeGroup(entry.trade_gp),
                      wef: formatMarriageDateAsWef(entry.marriage_date ?? ''),
                    };
                  }
                  return h;
                });
                if (!matchedHra) {
                  nextHra.unshift({
                    marriageId: id,
                    bd_no: entry.bd_no,
                    rank: entry.rank,
                    name: entry.name,
                    trade: stripTradeGroup(entry.trade_gp),
                    wef: formatMarriageDateAsWef(entry.marriage_date ?? ''),
                  });
                }
                onChange({
                  ...data,
                  marriage_entries: nextEntries,
                  hra_enabled: true,
                  hra_rows: nextHra,
                });
              } else {
                const entry: PorOccurrenceEntry = { ...effectiveDraft, id };
                const nextEntries = [...existingForTab];
                nextEntries[editIdx] = entry;
                onChange({ ...data, [cfg.key]: nextEntries });
              }
              setShowAddOccModal(false); setOccDraft(null); setOccError(null); setEditingOccId(null);
              return;
            }
            const id = occDraft.id || makeRowId(addOccTab);
            if (isMarriage) {
              const entry: PorOccurrenceEntry = {
                ...occDraft,
                id,
                occurrence: buildMarriageOccurrenceText(occDraft) || occDraft.occurrence,
              };
              const newHraRow: PorHraRow = {
                marriageId: id,
                bd_no: entry.bd_no,
                rank: entry.rank,
                name: entry.name,
                trade: stripTradeGroup(entry.trade_gp),
                wef: formatMarriageDateAsWef(entry.marriage_date ?? ''),
              };
              upsertRowAirmanIfEdited(
                { bd_no: entry.bd_no, rank: entry.rank, name: entry.name, trade_gp: entry.trade_gp },
                id,
              );
              registerNewDraft(id);
              onChange({
                ...data,
                marriage_entries: [entry, ...data.marriage_entries],
                hra_enabled: true,
                hra_rows: [newHraRow, ...data.hra_rows],
              });
            } else {
              const entry: PorOccurrenceEntry = { ...effectiveDraft, id };
              upsertRowAirmanIfEdited(
                { bd_no: entry.bd_no, rank: entry.rank, name: entry.name, trade_gp: entry.trade_gp },
                id,
              );
              registerNewDraft(id);
              onChange({ ...data, [cfg.key]: [entry, ...data[cfg.key]] });
            }
            setShowAddOccModal(false); setOccDraft(null); setOccError(null); setEditingOccId(null);
          }}
        >
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-slate-300 mb-1">BD No *</label>
              <input value={occDraft.bd_no} placeholder="BD No" autoFocus onChange={(e) => setOccDraft(applyBdChangeForOccRow(occDraft, e.target.value, occDraft.id || 'add-occ'))} className={inputCls} />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-300 mb-1">Rank *</label>
              <OptionSelect value={occDraft.rank} options={rankOptions} placeholder="Select..." ariaLabel="Add Occurrence Rank" onChange={(val) => { markRowEdited(occDraft.id || 'add-occ'); setOccDraft({ ...occDraft, rank: val }); }} />
            </div>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-300 mb-1">Name *</label>
            <input value={occDraft.name} placeholder="Name" onChange={(e) => { markRowEdited(occDraft.id || 'add-occ'); setOccDraft({ ...occDraft, name: e.target.value }); }} className={inputCls} />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-300 mb-1">Trade &amp; Gp *</label>
            <OptionSelect value={occDraft.trade_gp} options={occTradeGpOptions} placeholder="Select..." ariaLabel="Add Occurrence Trade" onChange={(val) => { markRowEdited(occDraft.id || 'add-occ'); setOccDraft({ ...occDraft, trade_gp: val }); }} />
          </div>
          {addOccTab === 'marriage' ? (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">Wife Name *</label>
                <input value={occDraft.wife_name ?? ''} placeholder="WIFE NAME" onChange={(e) => setOccDraft({ ...occDraft, wife_name: e.target.value })} className={`${inputCls} uppercase`} />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">Father Name *</label>
                <input value={occDraft.wife_father ?? ''} placeholder="Father Name" onChange={(e) => setOccDraft({ ...occDraft, wife_father: e.target.value })} className={inputCls} />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">Mother Name *</label>
                <input value={occDraft.wife_mother ?? ''} placeholder="Mother Name" onChange={(e) => setOccDraft({ ...occDraft, wife_mother: e.target.value })} className={inputCls} />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">Village *</label>
                <input value={occDraft.wife_vill ?? ''} placeholder="Village" onChange={(e) => setOccDraft({ ...occDraft, wife_vill: e.target.value })} className={inputCls} />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">Post Office (PO) *</label>
                <input value={occDraft.wife_po ?? ''} placeholder="Post Office" onChange={(e) => setOccDraft({ ...occDraft, wife_po: e.target.value })} className={inputCls} />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">Police Station (PS) *</label>
                <input value={occDraft.wife_ps ?? ''} placeholder="Police Station" onChange={(e) => setOccDraft({ ...occDraft, wife_ps: e.target.value })} className={inputCls} />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">District *</label>
                <input value={occDraft.wife_dist ?? ''} placeholder="District" onChange={(e) => setOccDraft({ ...occDraft, wife_dist: e.target.value })} className={inputCls} />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">Marriage Date *</label>
                <DatePickerField value={occDraft.marriage_date ?? ''} dateFormat="DD Mon YY" compact placeholder="21 Oct 26" ariaLabel="Add Marriage Date" onChange={(formatted) => setOccDraft({ ...occDraft, marriage_date: formatted })} />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">Rites</label>
                <input value={occDraft.marriage_rites ?? ''} placeholder="Islamic rites" onChange={(e) => setOccDraft({ ...occDraft, marriage_rites: e.target.value })} className={inputCls} />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">Marriage Auth</label>
                <input value={occDraft.marriage_auth ?? ''} placeholder="Nikahnama and AOC" onChange={(e) => setOccDraft({ ...occDraft, marriage_auth: e.target.value })} className={inputCls} />
              </div>
            </div>
          ) : addOccTab === 'child' ? (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">Wife Name *</label>
                <input value={occDraft.child_wife ?? ''} placeholder="Wife Name" onChange={(e) => setOccDraft({ ...occDraft, child_wife: e.target.value })} className={inputCls} />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">Child Name *</label>
                <input value={occDraft.child_name ?? ''} placeholder="CHILD NAME" onChange={(e) => setOccDraft({ ...occDraft, child_name: e.target.value })} className={`${inputCls} uppercase`} />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">Gender *</label>
                <PlainSelect value={occDraft.child_gender ?? ''} options={['Male', 'Female']} placeholder="Select" ariaLabel="Child Gender" onChange={(val) => setOccDraft({ ...occDraft, child_gender: val })} />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">Date of Birth *</label>
                <DatePickerField value={occDraft.child_dob ?? ''} dateFormat="DD Mon YY" compact placeholder="29 Jun 26" ariaLabel="Child Date of Birth" onChange={(formatted) => setOccDraft({ ...occDraft, child_dob: formatted })} />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">Place (Village Home) *</label>
                <input value={occDraft.child_place ?? ''} placeholder="e.g. Nilphamari" onChange={(e) => setOccDraft({ ...occDraft, child_place: e.target.value })} className={inputCls} />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">Auth</label>
                <input value={occDraft.child_auth ?? ''} placeholder="Birth Cert & AOC" onChange={(e) => setOccDraft({ ...occDraft, child_auth: e.target.value })} className={inputCls} />
              </div>
              <p className="col-span-2 text-[11px] text-slate-500 leading-relaxed">
                On Submit the description is written automatically: &quot;Wife of the m/n airman (Wife) blessed with a (male/female) child named &apos;(CHILD)&apos; on (date) at his village home (place). Auth: …&quot;
              </p>
            </div>
          ) : addOccTab === 'name_change' ? (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">Name Of (Relation) *</label>
                <PlainSelect value={occDraft.nc_relation ?? ''} options={['Wife', 'Son', 'Daughter', 'Self', 'Father', 'Mother']} placeholder="Select" ariaLabel="Name Change Relation" onChange={(val) => setOccDraft({ ...occDraft, nc_relation: val })} />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">Auth</label>
                <input value={occDraft.nc_auth ?? ''} placeholder="Birth Cert and AOC" onChange={(e) => setOccDraft({ ...occDraft, nc_auth: e.target.value })} className={inputCls} />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">New Name (To Read) *</label>
                <input value={occDraft.nc_new ?? ''} placeholder="NEW NAME" onChange={(e) => setOccDraft({ ...occDraft, nc_new: e.target.value })} className={`${inputCls} uppercase`} />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">Old Name (Instead Of) *</label>
                <input value={occDraft.nc_old ?? ''} placeholder="OLD NAME" onChange={(e) => setOccDraft({ ...occDraft, nc_old: e.target.value })} className={`${inputCls} uppercase`} />
              </div>
              <p className="col-span-2 text-[11px] text-slate-500 leading-relaxed">
                On Submit the description is written automatically: &quot;Amdt to read the name of his (Relation) as &apos;(NEW)&apos; instead of &apos;(OLD)&apos;. Auth: …&quot;
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-slate-300 mb-1">Punishment *</label>
                  <input value={occDraft.pun_type ?? ''} placeholder="e.g. Letter of Displeasure" onChange={(e) => setOccDraft({ ...occDraft, pun_type: e.target.value })} className={inputCls} />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-300 mb-1">Date of Issue *</label>
                  <DatePickerField value={occDraft.pun_date ?? ''} dateFormat="DD Mon YY" compact placeholder="29 Oct 26" ariaLabel="Punishment Date" onChange={(formatted) => setOccDraft({ ...occDraft, pun_date: formatted })} />
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">Issued By *</label>
                <input value={occDraft.pun_by ?? ''} placeholder="e.g. Air Vice Marshal ..., AOC BAF ZHR" onChange={(e) => setOccDraft({ ...occDraft, pun_by: e.target.value })} className={inputCls} />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">Details (What Happened) *</label>
                <textarea rows={3} value={occDraft.pun_details ?? ''} placeholder="It is revealed that..." onChange={(e) => setOccDraft({ ...occDraft, pun_details: e.target.value })} className={inputCls} />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">Auth</label>
                <input value={occDraft.pun_auth ?? ''} placeholder="e.g. 00.03.1500.301.66.018.26.002/09A dt 29 Oct 26 and AOC" onChange={(e) => setOccDraft({ ...occDraft, pun_auth: e.target.value })} className={inputCls} />
              </div>
              <p className="text-[11px] text-slate-500 leading-relaxed">
                On Submit the description is written automatically: &quot;Issued with &apos;(Punishment)&apos; by (Issued By) on (date). (Details) Auth: …&quot;
              </p>
            </div>
          )}
        </AddModal>
      )}
    </div>
  );
};
