import {
  DEFAULT_BAF_RANKS,
  DEFAULT_BAF_RANKS_BN,
  DEFAULT_BAF_TRADES,
  DEFAULT_BAF_TRADES_BN,
} from '../data/seedData';
import { Person } from '../types/models';
import { fromBanglaDigits, toBanglaDigits } from './placeholderEngine';

export interface AirmanUpsertPayload {
  bd_no: string;
  rank?: string;
  name?: string;
  name_bn?: string;
  trade?: string;
  unit?: string;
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
