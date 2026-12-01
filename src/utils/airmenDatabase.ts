import {
  DEFAULT_BAF_RANKS,
  DEFAULT_BAF_RANKS_BN,
  DEFAULT_BAF_TRADES,
  DEFAULT_BAF_TRADES_BN,
} from '../data/seedData';
import { AppSettings, Person, Template, TemplateField } from '../types/models';
import { fromBanglaDigits, toBanglaDigits } from './placeholderEngine';

export interface AirmanUpsertPayload {
  bd_no: string;
  rank?: string;
  name?: string;
  name_bn?: string;
  trade?: string;
  unit?: string;
  phone?: string;
  permanent_district?: string;
}

const EXTRA_RANK_EN_TO_BN: Record<string, string> = {
  MWO: 'মাঃ ওঃ অঃ',
  SWO: 'সিঃ ওঃ অঃ',
  WO: 'ওঃ অঃ',
  FSGT: 'ফ্লাইট সার্জেন্ট',
  SGT: 'সার্জেন্ট',
  CPL: 'কর্পোর্যাল',
  LAC: 'এলএসি',
  'AC-1': 'এসি-১',
  'AC-2': 'এসি-২',
};

const EXTRA_RANK_BN_TO_EN: Record<string, string> = {
  'মাঃ ওঃ অঃ': 'MWO',
  'সিঃ ওঃ অঃ': 'SWO',
  'ওঃ অঃ': 'WO',
  'ফ্লাইট সার্জেন্ট': 'FSgt',
  'সার্জেন্ট': 'Sgt',
  'কর্পোর্যাল': 'Cpl',
  'এলএসি': 'LAC',
  'এসি-১': 'AC-1',
  'এসি-২': 'AC-2',
};

function normBn(val: string): string {
  return (val ?? '').trim().replace(/[\u200c\u200d]/g, '').replace(/\s+/g, ' ');
}

export function normalizeBdNo(raw: string | undefined): string {
  if (!raw) return '';
  const ascii = fromBanglaDigits(raw).trim();
  const digits = ascii.replace(/\D/g, '');
  return digits || ascii.replace(/^bd\/?\s*/i, '').trim();
}

export function isBanglaScriptText(val: string | undefined): boolean {
  return /[\u0980-\u09FF]/.test(val ?? '');
}

export function toEnglishRank(
  rank: string | undefined,
  customRanks?: string[],
  customRanksBn?: string[],
): string {
  const trimmed = (rank ?? '').trim();
  if (!trimmed) return '';
  if (!isBanglaScriptText(trimmed)) return trimmed;

  const normInput = normBn(trimmed);
  if (EXTRA_RANK_BN_TO_EN[normInput]) {
    return EXTRA_RANK_BN_TO_EN[normInput];
  }

  const enList = customRanks?.length ? customRanks : DEFAULT_BAF_RANKS;
  const bnList = customRanksBn?.length ? customRanksBn : DEFAULT_BAF_RANKS_BN;
  const idx = bnList.findIndex((b) => normBn(b) === normInput);
  if (idx !== -1 && enList[idx]) return enList[idx];

  const defIdx = DEFAULT_BAF_RANKS_BN.findIndex((b) => normBn(b) === normInput);
  if (defIdx !== -1 && DEFAULT_BAF_RANKS[defIdx]) return DEFAULT_BAF_RANKS[defIdx];

  return trimmed;
}

export function toBanglaRank(
  rank: string | undefined,
  customRanks?: string[],
  customRanksBn?: string[],
): string {
  const trimmed = (rank ?? '').trim();
  if (!trimmed) return '';
  if (isBanglaScriptText(trimmed)) return trimmed;

  const upper = trimmed.toUpperCase().replace(/\s+/g, ' ');
  if (EXTRA_RANK_EN_TO_BN[upper]) {
    return EXTRA_RANK_EN_TO_BN[upper];
  }

  const enList = customRanks?.length ? customRanks : DEFAULT_BAF_RANKS;
  const bnList = customRanksBn?.length ? customRanksBn : DEFAULT_BAF_RANKS_BN;
  const idx = enList.findIndex((r) => r.trim().toUpperCase() === upper);
  if (idx !== -1 && bnList[idx]) return bnList[idx];

  const defIdx = DEFAULT_BAF_RANKS.findIndex((r) => r.trim().toUpperCase() === upper);
  if (defIdx !== -1 && DEFAULT_BAF_RANKS_BN[defIdx]) return DEFAULT_BAF_RANKS_BN[defIdx];

  return trimmed;
}

export function toEnglishTrade(
  trade: string | undefined,
  customTrades?: string[],
  customTradesBn?: string[],
): string {
  const trimmed = (trade ?? '').trim();
  if (!trimmed) return '';
  if (!isBanglaScriptText(trimmed)) return trimmed;

  const normInput = normBn(trimmed);
  const enList = customTrades?.length ? customTrades : DEFAULT_BAF_TRADES;
  const bnList = customTradesBn?.length ? customTradesBn : DEFAULT_BAF_TRADES_BN;

  const idx = bnList.findIndex((b) => normBn(b) === normInput);
  if (idx !== -1 && enList[idx]) return enList[idx];

  const defIdx = DEFAULT_BAF_TRADES_BN.findIndex((b) => normBn(b) === normInput);
  if (defIdx !== -1 && DEFAULT_BAF_TRADES[defIdx]) return DEFAULT_BAF_TRADES[defIdx];

  return trimmed;
}

export function toBanglaTrade(
  trade: string | undefined,
  customTrades?: string[],
  customTradesBn?: string[],
): string {
  const trimmed = (trade ?? '').trim();
  if (!trimmed) return '';
  if (isBanglaScriptText(trimmed)) return trimmed;

  const lower = trimmed.toLowerCase();
  const enList = customTrades?.length ? customTrades : DEFAULT_BAF_TRADES;
  const bnList = customTradesBn?.length ? customTradesBn : DEFAULT_BAF_TRADES_BN;

  const idx = enList.findIndex((t) => t.trim().toLowerCase() === lower);
  if (idx !== -1 && bnList[idx]) return bnList[idx];

  const defIdx = DEFAULT_BAF_TRADES.findIndex((t) => t.trim().toLowerCase() === lower);
  if (defIdx !== -1 && DEFAULT_BAF_TRADES_BN[defIdx]) return DEFAULT_BAF_TRADES_BN[defIdx];

  return trimmed;
}

export function formatBdNoForInput(bdNo: string, asBanglaDigits: boolean): string {
  const clean = normalizeBdNo(bdNo);
  if (!clean) return '';
  return asBanglaDigits ? toBanglaDigits(clean) : clean;
}

export function findPersonByBdNo(personnel: Person[], rawBd: string): Person | undefined {
  const target = normalizeBdNo(rawBd);
  if (!target || target.length < 3) return undefined;
  return personnel.find((p) => normalizeBdNo(p.bd_no) === target);
}

const SIGNER_OR_CLERK_KEY_PREFIXES = ['clerk_', 'signer_', 'auth_', 'co_', 'camp_ic_', 'accounts_', 'to_'];

function isSignerField(field: TemplateField): boolean {
  if (field.type === 'signer' || Boolean(field.signerRole)) return true;
  return SIGNER_OR_CLERK_KEY_PREFIXES.some((p) => field.key.startsWith(p));
}

export function isAirmanBdField(field: TemplateField): boolean {
  if (isSignerField(field)) return false;
  return field.key === 'bd_no' || field.key === 'bd_no_bn' || field.personProperty === 'bd_no';
}

export function isAirmanNameField(field: TemplateField): boolean {
  if (isSignerField(field)) return false;
  return (
    field.key === 'name' ||
    field.key === 'name_en' ||
    field.key === 'name_bn' ||
    field.personProperty === 'name'
  );
}

export function isAirmanCoreField(field: TemplateField, templateId?: string): boolean {
  if (isSignerField(field)) return false;
  if (templateId === 'tpl-jsi-8-80' && field.key === 'unit') return false;
  return Boolean(
    field.personProperty ||
      [
        'bd_no',
        'bd_no_bn',
        'rank',
        'rank_en',
        'rank_bn',
        'name',
        'name_en',
        'name_bn',
        'trade',
        'trade_bn',
        'unit',
        'base_unit',
        'base_unit_bn',
        'unit_bn',
      ].includes(field.key),
  );
}

export function buildAirmanAutofillPatch(
  template: Template,
  currentValues: Record<string, string>,
  person: Person,
  settings: Pick<AppSettings, 'ranks' | 'ranksBn' | 'trades' | 'tradesBn' | 'defaultUnit'>,
): Record<string, string> {
  const patch: Record<string, string> = {};
  const engRank = toEnglishRank(person.rank, settings.ranks, settings.ranksBn);
  const bnRank = toBanglaRank(person.rank, settings.ranks, settings.ranksBn);
  const engTrade = toEnglishTrade(person.trade, settings.trades, settings.tradesBn);
  const bnTrade = toBanglaTrade(person.trade, settings.trades, settings.tradesBn);
  const engName = (person.name ?? '').trim();
  const bnName = (person.name_bn ?? '').trim() || engName;
  const unitVal = (person.unit ?? '').trim();

  for (const field of template.fields) {
    if (isSignerField(field)) continue;
    if (isAirmanBdField(field)) continue;
    const hasBnLabel = /[\u0980-\u09FF]/.test(field.label);

    if (field.key === 'rank' || field.key === 'rank_en' || field.personProperty === 'rank') {
      if (engRank) patch[field.key] = engRank;
    } else if (field.key === 'rank_bn') {
      const val = hasBnLabel ? bnRank : engRank;
      if (val) patch[field.key] = val;
    } else if (field.key === 'name' || field.key === 'name_en' || field.personProperty === 'name') {
      if (engName) patch[field.key] = engName;
    } else if (field.key === 'name_bn') {
      const val = hasBnLabel ? bnName : engName;
      if (val) patch[field.key] = val;
    } else if (field.key === 'trade' || field.personProperty === 'trade') {
      if (engTrade) patch[field.key] = engTrade;
    } else if (field.key === 'trade_bn') {
      const val = hasBnLabel ? bnTrade : engTrade;
      if (val) patch[field.key] = val;
    } else if (
      field.personProperty === 'unit' ||
      field.key === 'base_unit' ||
      field.key === 'base_unit_bn' ||
      (field.key === 'unit' && template.id !== 'tpl-jsi-8-80')
    ) {
      if (unitVal) patch[field.key] = unitVal;
    } else if (field.key === 'unit_bn') {
      if (unitVal && (isBanglaScriptText(unitVal) || !(currentValues[field.key] ?? '').trim())) {
        patch[field.key] = unitVal;
      }
    }
  }

  return patch;
}

export function extractAirmanFromTemplateValues(
  template: Template,
  values: Record<string, string>,
): AirmanUpsertPayload | null {
  let bd_no = '';
  let rank = '';
  let name = '';
  let name_bn = '';
  let trade = '';
  let unit = '';

  for (const field of template.fields) {
    if (isSignerField(field)) continue;
    const val = (values[field.key] ?? '').trim();
    if (!val) continue;

    if (isAirmanBdField(field)) {
      if (!bd_no) bd_no = val;
    } else if (field.key === 'rank' || field.key === 'rank_en' || field.personProperty === 'rank') {
      if (!rank) rank = val;
    } else if (field.key === 'rank_bn') {
      if (!rank) rank = val;
    } else if (field.key === 'name' || field.key === 'name_en' || field.personProperty === 'name') {
      if (!name) name = val;
    } else if (field.key === 'name_bn') {
      if (isBanglaScriptText(val)) {
        if (!name_bn) name_bn = val;
      } else if (!name) {
        name = val;
      }
    } else if (field.key === 'trade' || field.personProperty === 'trade') {
      if (!trade) trade = val;
    } else if (field.key === 'trade_bn') {
      if (!trade) trade = val;
    } else if (
      field.personProperty === 'unit' ||
      field.key === 'base_unit' ||
      field.key === 'base_unit_bn' ||
      (field.key === 'unit' && template.id !== 'tpl-jsi-8-80')
    ) {
      if (!unit) unit = val;
    } else if (field.key === 'unit_bn') {
      if (!unit) unit = val;
    }
  }

  // Fallback for templates where unit is stored as clerk/header unit (e.g. tpl-jsi-8-80)
  if (!unit && values.unit && !isBanglaScriptText(values.unit)) {
    unit = values.unit.trim();
  }

  const normBd = normalizeBdNo(bd_no);
  if (!normBd || normBd.length < 3) return null;
  if (!name && !name_bn) return null;

  return {
    bd_no: normBd,
    rank,
    name: name || name_bn,
    name_bn: name_bn || undefined,
    trade,
    unit,
  };
}
