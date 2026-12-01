// Incremental English-to-Bengali phonetic transliterator and script/numeric input guards.

const BANGLA_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];

const CONSONANT_SET = new Set([
  'ক', 'খ', 'গ', 'ঘ', 'ঙ',
  'চ', 'ছ', 'জ', 'ঝ', 'ঞ',
  'ট', 'ঠ', 'ড', 'ঢ', 'ণ',
  'ত', 'থ', 'দ', 'ধ', 'ন',
  'প', 'ফ', 'ব', 'ভ', 'ম',
  'য', 'র', 'ল', 'শ', 'ষ',
  'স', 'হ', 'ড়', 'ঢ়', 'য়',
]);

const ASPIRATED_H_MAP: Record<string, string> = {
  'ক': 'খ',
  'গ': 'ঘ',
  'চ': 'ছ',
  'জ': 'ঝ',
  'ট': 'ঠ',
  'ড': 'ঢ',
  'ত': 'থ',
  'দ': 'ধ',
  'প': 'ফ',
  'ব': 'ভ',
  'স': 'শ',
  'শ': 'ষ',
  'র': 'ঢ়',
  'ড়': 'ঢ়',
};

const STANDALONE_CHAR_MAP: Record<string, string> = {
  // Vowels (standalone)
  a: 'আ',
  A: 'আ',
  i: 'ই',
  I: 'ঈ',
  u: 'উ',
  U: 'ঊ',
  e: 'এ',
  E: 'এ',
  o: 'অ',
  O: 'ও',

  // Consonants
  b: 'ব',
  B: 'ভ',
  c: 'চ',
  C: 'ছ',
  d: 'দ',
  D: 'ড',
  f: 'ফ',
  F: 'ফ',
  g: 'গ',
  G: 'ঘ',
  h: 'হ',
  H: 'হ',
  j: 'জ',
  J: 'ঝ',
  k: 'ক',
  K: 'খ',
  l: 'ল',
  L: 'ল',
  m: 'ম',
  M: 'ম',
  n: 'ন',
  N: 'ণ',
  p: 'প',
  P: 'ফ',
  q: 'ক',
  Q: 'ক',
  r: 'র',
  R: 'ড়',
  s: 'স',
  S: 'শ',
  t: 'ত',
  T: 'ট',
  v: 'ভ',
  V: 'ভ',
  w: 'ও',
  W: 'ও',
  x: 'ক্স',
  X: 'ক্স',
  y: 'য়',
  Y: 'য',
  z: 'য',
  Z: 'জ',
};

const POST_CONSONANT_KAR_MAP: Record<string, string> = {
  a: 'া',
  A: 'া',
  i: 'ি',
  I: 'ী',
  u: 'ু',
  U: 'ূ',
  e: 'ে',
  E: 'ে',
  o: 'ো',
  O: 'ো',
};

function appendPhoneticChar(acc: string, ch: string): string {
  // Digits 0-9 -> ০-৯
  if (ch >= '0' && ch <= '9') {
    return acc + BANGLA_DIGITS[Number(ch)];
  }

  // Punctuation helpers
  if (ch === '|') return acc + '।';
  if (ch === '^' || ch === '`') {
    const last = acc.slice(-1);
    if (CONSONANT_SET.has(last)) return acc + '্';
    return acc;
  }
  if (ch === '.' && acc.length > 0) {
    const last = acc.slice(-1);
    if (CONSONANT_SET.has(last) || /[\u0980-\u09FF]/.test(last)) {
      // Keep '.' after Bangla digits for decimals/numbering if user prefers or use dari on letters
      if (!(last >= '০' && last <= '৯')) {
        return acc + '।';
      }
    }
  }
  if (ch === ':' && acc.length > 0) {
    const last = acc.slice(-1);
    if (CONSONANT_SET.has(last) || /[\u09BE-\u09CC\u0985-\u0994]/.test(last)) {
      return acc + 'ঃ';
    }
  }

  // Only transliterate ASCII letters; preserve spaces and symbols as-is
  if (!/^[A-Za-z]$/.test(ch)) {
    return acc + ch;
  }

  const last = acc.slice(-1);
  const prev2 = acc.slice(-2, -1);

  // 1) Aspiration / digraphs right after a consonant (e.g., k+h=খ, s+h=শ, sh+h=ষ, n+g=ং, r+r=ড়)
  if (CONSONANT_SET.has(last) && prev2 !== '্') {
    if (ch === 'h' && ASPIRATED_H_MAP[last]) {
      return acc.slice(0, -1) + ASPIRATED_H_MAP[last];
    }
    if ((ch === 'g' || ch === 'G') && last === 'ন') {
      return acc.slice(0, -1) + 'ং';
    }
    if (ch === 'r' && last === 'র') {
      return acc.slice(0, -1) + 'ড়';
    }
    if (ch === 'y' && last === 'ন') {
      return acc.slice(0, -1) + 'ঞ';
    }
  }

  // 2) Diphthongs / elongated kars after an existing vowel sign or independent vowel
  if (last === 'ো') {
    if (ch === 'i' || ch === 'I') return acc.slice(0, -1) + 'ৈ';
    if (ch === 'u' || ch === 'U') return acc.slice(0, -1) + 'ৌ';
    if (ch === 'o' || ch === 'O') return acc.slice(0, -1) + 'ূ';
  }
  if (last === 'ে') {
    if (ch === 'i' || ch === 'I') return acc.slice(0, -1) + 'ৈ';
    if (ch === 'e' || ch === 'E') return acc.slice(0, -1) + 'ী';
  }
  if (last === 'ু' && (ch === 'u' || ch === 'U')) {
    return acc.slice(0, -1) + 'ূ';
  }
  if (last === 'ি' && (ch === 'i' || ch === 'I')) {
    return acc.slice(0, -1) + 'ী';
  }
  if (last === 'অ') {
    if (ch === 'i' || ch === 'I') return acc.slice(0, -1) + 'ঐ';
    if (ch === 'u' || ch === 'U') return acc.slice(0, -1) + 'ঔ';
    if (ch === 'a' || ch === 'A') return acc.slice(0, -1) + 'আ';
  }
  if (last === 'ও') {
    if (ch === 'i' || ch === 'I') return acc.slice(0, -1) + 'ঐ';
    if (ch === 'u' || ch === 'U') return acc.slice(0, -1) + 'ঔ';
  }

  // 3) Vowel signs immediately after a Bengali consonant
  if (CONSONANT_SET.has(last) && POST_CONSONANT_KAR_MAP[ch]) {
    return acc + POST_CONSONANT_KAR_MAP[ch];
  }

  // 4) Default single-character map (guarantees zero English ASCII letters remain)
  return acc + (STANDALONE_CHAR_MAP[ch] ?? '');
}

/**
 * Converts any English ASCII letters/digits in `nextValue` into Bengali Unicode,
 * applying incremental phonetic rules against the preceding characters at the edit site.
 */
export function applyBanglaPhoneticChange(prevValue: string, nextValue: string): string {
  // Fast path: if only deletion happened and no ASCII letters/digits remain, preserve exact string
  if (nextValue.length <= prevValue.length && !/[A-Za-z0-9]/.test(nextValue)) {
    return nextValue;
  }

  // Find common prefix and suffix between prevValue and nextValue so mid-string edits work cleanly
  let prefixLen = 0;
  const minLen = Math.min(prevValue.length, nextValue.length);
  while (prefixLen < minLen && prevValue[prefixLen] === nextValue[prefixLen]) {
    prefixLen++;
  }

  let suffixLen = 0;
  while (
    suffixLen < minLen - prefixLen &&
    prevValue[prevValue.length - 1 - suffixLen] ===
      nextValue[nextValue.length - 1 - suffixLen]
  ) {
    suffixLen++;
  }

  const inserted = nextValue.slice(prefixLen, nextValue.length - suffixLen);
  if (inserted && !/[A-Za-z0-9|^`:.]/.test(inserted) && !/[A-Za-z0-9]/.test(nextValue)) {
    return nextValue;
  }

  let acc = nextValue.slice(0, prefixLen);
  for (const ch of inserted) {
    acc = appendPhoneticChar(acc, ch);
  }
  const tail = nextValue.slice(nextValue.length - suffixLen);

  // Safety pass: ensure zero stray English ASCII letters/digits remain anywhere in the value
  const combined = acc + tail;
  if (!/[A-Za-z0-9]/.test(combined)) {
    return combined;
  }
  let clean = '';
  for (const ch of combined) {
    if (/[A-Za-z0-9]/.test(ch)) {
      clean = appendPhoneticChar(clean, ch);
    } else {
      clean += ch;
    }
  }
  return clean;
}

/**
 * Transliterates a complete English string into Bangla in one pass, by feeding
 * it through the incremental phonetic converter character by character —
 * the same result as typing the English text into a Bangla field.
 */
export function transliterateToBangla(text: string): string {
  let acc = '';
  for (const ch of text ?? '') {
    acc = applyBanglaPhoneticChange(acc, acc + ch);
  }
  return acc;
}

/**
 * Strips Bengali Unicode characters for English-only forms.
 * Converts Bengali digits (০-৯) to ASCII digits (0-9) when numeric conversion is desired.
 */
export function filterEnglishOnlyInput(value: string): string {
  if (!value) return '';
  let out = '';
  for (const ch of value) {
    const bnDigitIdx = BANGLA_DIGITS.indexOf(ch);
    if (bnDigitIdx !== -1) {
      out += String(bnDigitIdx);
    } else if (ch >= '\u0980' && ch <= '\u09FF') {
      // Strip Bengali letters/marks/dari in English-only mode
      continue;
    } else {
      out += ch;
    }
  }
  return out;
}

/**
 * Filters input strictly to digits (0-9 in English mode, ০-৯ in Bangla mode).
 */
export function filterNumericOnlyInput(value: string, script: 'en' | 'bn'): string {
  if (!value) return '';
  const asciiDigits = filterEnglishOnlyInput(value).replace(/[^0-9]/g, '');
  if (script === 'bn') {
    return asciiDigits.replace(/[0-9]/g, (d) => BANGLA_DIGITS[Number(d)] ?? d);
  }
  return asciiDigits;
}

const MONTH_ABBRS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

export function getRunningMonthLabel(date: Date = new Date()): string {
  const mon = MONTH_ABBRS[date.getMonth()] ?? 'Jan';
  const yr = String(date.getFullYear()).slice(-2);
  return `${mon} ${yr}`;
}

export function getMonthDropdownOptions(date: Date = new Date()): string[] {
  const yrNum = date.getFullYear();
  const yr = String(yrNum).slice(-2);
  const options = MONTH_ABBRS.map((m) => `${m} ${yr}`);
  // When late in the year (Oct-Dec), include Jan-Mar of next year for advance ration certificates
  if (date.getMonth() >= 9) {
    const nextYr = String(yrNum + 1).slice(-2);
    options.push(`Jan ${nextYr}`, `Feb ${nextYr}`, `Mar ${nextYr}`);
  }
  return options;
}

export function normalizeMonthLabel(val: string | undefined): string {
  const trimmed = (val ?? '').trim();
  if (!trimmed) return '';
  // Normalize legacy "Nov’26" or "Nov'26" to "Nov 26"
  return trimmed.replace(/^([A-Za-z]{3})\s*[’']\s*(\d{2})$/, '$1 $2');
}
