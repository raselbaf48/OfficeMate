import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Building2, CalendarDays, ChevronUp, Eye, EyeOff, FileBadge, Plane, RotateCcw, SlidersHorizontal, Trash2, UserRound, Users } from 'lucide-react';
import { DatePickerField } from '../components/DatePickerModal';
import { SetupNumberInput } from '../components/SetupNumberInput';
import type { AppSettings, Person, Template } from '../types/models';
import { exportHtmlItemsToPdf, exportSingleDocx } from '../utils/exporters';
import { findPersonByBdNo, toBanglaRank, toBanglaTrade, toEnglishRank, toEnglishTrade } from '../utils/airmenDatabase';
import { BANGLA_MONTHS_SHORT } from '../utils/placeholderEngine';
import {
  applyBanglaPhoneticChange,
  filterEnglishOnlyInput,
  filterNumericOnlyInput,
  transliterateToBangla,
} from '../utils/bengaliPhonetic';

export type TdyView = 'offr' | 'airmen' | 'prottoyon';

interface Props {
  view: TdyView;
  personnel: Person[];
  settings: AppSettings;
  onNotify: (kind: 'success' | 'error' | 'info', message: string) => void;
  registerExportTrigger?: (fn: ((kind: 'pdf' | 'docx' | 'print') => void) | null) => void;
  onExportingChange?: (kind: 'pdf' | 'docx' | null) => void;
}

const bn = (v: string | number) => String(v).replace(/[0-9]/g, (d) => '০১২৩৪৫৬৭৮৯'[Number(d)]);
const esc = (v: string) =>
  v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const b = (v: string) => (v ? `<strong>${esc(v)}</strong>` : '');
const dots = (v: string, min = 18) =>
  `<span style="border-bottom:1px dotted #000;padding:0 4px;display:inline-block;min-width:${min}mm;text-align:center;font-weight:bold">${esc(v) || '&nbsp;'}</span>`;

function fmtDate(iso: string): string {
  if (!iso) return '';
  const d = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: '2-digit' }).replace(/ /g, ' ');
}
function fmtDateBn(iso: string): string {
  if (!iso) return '';
  const d = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return bn(iso);
  const dd = bn(String(d.getDate()).padStart(2, '0'));
  const yy = bn(String(d.getFullYear()).slice(-2));
  return `${dd} ${BANGLA_MONTHS_SHORT[d.getMonth()]} ${yy}`;
}
function dayCount(from: string, to: string): number {
  if (!from || !to) return 0;
  const a = new Date(`${from}T00:00:00`).getTime();
  const b = new Date(`${to}T00:00:00`).getTime();
  if (Number.isNaN(a) || Number.isNaN(b) || b < a) return 0;
  return Math.round((b - a) / 86400000) + 1;
}


type Fields = Record<string, string>;

const OFFR_DEFAULTS: Fields = {
  bdNo: '', personLine: '', moveType: 'tdy', backTo: '', reportTo: '', departure: '', departureTime: '',
  auth: 'Awaiting', warrant: 'N/A', conveyance: 'As per PR(P)', reception: '', remarks: 'RTU from Tdy',
  unit: '', base: '', act: '', signerName: '', signerRank: '', signerAppt: '',
};
const AIRMEN_DEFAULTS: Fields = {
  category: 'বিমানসেনাকে', purpose: "অস্থায়ী ডিউটি'তে", authority: 'OC 155 UASU BAF', authDate: '', formDate: '',
  signerName: '', signerRank: '', signerAppt: '', signerUnit: '155 UASU BAF',
  departure: '', arrival: '', arrivalTime: '', destination: '', mode: 'By Road', remarks: '',
  copy1: 'বিএএফ রেকর্ড অফিস', copy2: 'বাবিবা জহরুল হক', copy3: 'ফাইল কপি',
};
const PROTTOYON_DEFAULTS: Fields = {
  bdNo: '', rank: '', name: '', trade: '', wingType: 'ইউনিট', wingUnit: '', base: 'বি বা ঘাঁটি জহুরুল হক',
  from: '', to: '', rationId: '', signerName: '', signerRank: '',
  campName: '', campRank: '', ocName: '', ocRank: '', mlrName: '', mlrRank: '',
};

function useDraft(view: string, defaults: Fields) {
  const key = `officemate-tdy-draft-${view}-v1`;
  const [fields, setFields] = useState<Fields>(() => {
    try {
      return { ...defaults, ...(JSON.parse(localStorage.getItem(key) || '{}') as Fields) };
    } catch {
      return defaults;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(fields));
    } catch {
      /* storage full — draft just won't persist */
    }
  }, [key, fields]);
  const set = (k: string, v: string) => setFields((f) => ({ ...f, [k]: v }));
  return { fields, set, setFields };
}

function strikeOptions(options: string[], selected: string, boldSelected = true): string {
  return options
    .map((o) => (o === selected ? (boldSelected ? `<strong>${esc(o)}</strong>` : esc(o)) : `<span style="text-decoration:line-through">${esc(o)}</span>`))
    .join('/');
}

interface FormSetup {
  fontSize: number;
  lineHeight: number;
  size?: 'A4' | 'Legal';
  margins?: { top: number; bottom: number; left: number; right: number };
}

function offrHtml(f: Fields, setup: FormSetup): string {
  const row = (n: number, label: string, value: string) =>
    `<tr><td style="width:8mm;vertical-align:top;padding:2.2mm 0">${n}.</td>` +
    `<td style="width:62mm;vertical-align:top;padding:2.2mm 0">${label}</td>` +
    `<td style="width:6mm;vertical-align:top;padding:2.2mm 0">:</td>` +
    `<td style="vertical-align:top;padding:2.2mm 0">${b(value)}</td></tr>`;
  const moveLabel = `Will back from ${strikeOptions(['Posting', 'att', 'tdy'], f.moveType)} to`;
  const sig = (label: string, v: string) =>
    `<div style="display:flex;align-items:flex-end;margin-top:3mm"><span style="width:28mm;flex:none">${label}</span><span style="flex:1;border-bottom:1px dotted #000;text-align:center;font-weight:bold">${esc(v) || '&nbsp;'}</span></div>`;
  return `
  <div style="font-family:Arial,sans-serif;font-size:${setup.fontSize}pt;line-height:${setup.lineHeight};color:#000">
    <div style="text-align:center">CONFIDENTIAL</div>
    <div style="text-align:right;margin-top:6mm">BAF Form-20201<br/>(Revised 1997)</div>
    <div style="text-align:center;font-weight:bold;font-size:1.17em;text-decoration:underline;margin:5mm 0 6mm">MOVEMENT FORM : BAF OFFICERS</div>
    <table style="width:100%;border-collapse:collapse">
      ${row(1, 'Rank, Name, Svc No &amp; Br', f.personLine)}
      ${row(2, moveLabel, f.backTo)}
      ${row(3, 'Will Report to', f.reportTo)}
      ${row(4, 'Departure Date &amp; Time', [fmtDate(f.departure), f.departureTime].filter(Boolean).join(' '))}
      ${row(5, 'Auth for Movement', f.auth)}
      ${row(6, 'Railway Warrant', f.warrant)}
      ${row(7, 'Mode of Conveyance', f.conveyance)}
      ${row(8, 'Reception', f.reception)}
      ${row(9, 'Remarks', f.remarks)}
    </table>
    <div style="margin-left:52%;margin-top:10mm">
      ${sig('Signature', '')}${sig('Name', '')}${sig('Rank', '')}${sig('Appointment', '')}
    </div>
    <div style="margin-top:8mm;line-height:1.8">
      Unit: ${b(f.unit)}<br/>Base: ${esc(f.base)}<br/>Act: ${b(f.act)}<br/>
      Air Secy's Br<br/>${esc(f.base)}<br/>File Copy
    </div>
    <div style="text-align:center;margin-top:16mm">CONFIDENTIAL</div>
  </div>`;
}

interface AirmenRow { bdNo: string; rank: string; name: string; trade: string; remarks: string }

function airmenHtml(rawF: Fields, rows: AirmenRow[], setup: FormSetup): string {
  const filledCount = rows.filter((r) => r.bdNo.trim() || r.rank.trim() || r.name.trim() || r.trade.trim()).length;
  const f: Fields = {
    ...rawF,
    category: filledCount > 1 ? 'বিমানসেনাদেরকে' : 'বিমানসেনাকে',
    purpose: ["অস্থায়ী ডিউটি'তে", 'ডিটাচমেন্ট', 'পোস্টিং'].includes(rawF.purpose) ? rawF.purpose : "অস্থায়ী ডিউটি'তে",
    authority: !rawF.authority || rawF.authority === 'AOC' ? 'OC 155 UASU BAF' : rawF.authority,
    copy1: rawF.copy1 || 'বিএএফ রেকর্ড অফিস',
    copy2: rawF.copy2 || 'বাবিবা জহরুল হক',
    copy3: rawF.copy3 || 'ফাইল কপি',
  };
  const totalRows = Math.max(14, rows.length);
  const emptyCount = totalRows - rows.length;
  // Z starts at the first completely empty row below the last row that
  // holds any person data (a typed BD No counts as filled).
  let lastFilled = -1;
  rows.forEach((r, i) => {
    if (r.bdNo.trim() || r.rank.trim() || r.name.trim() || r.trade.trim()) lastFilled = i;
  });
  const zStartRow = lastFilled + 1;
  const zRows = totalRows - zStartRow;
  // Row heights in em so they scale with the setup font size; the Z
  // overlay is anchored to the table box by row fractions, so font,
  // margin and paper changes never move it off the rows.
  const headerEm = 1.55;
  const rowEm = 1.32;
  const cell = `border-left:1px solid #000;border-bottom:1px solid #000;padding:0.08em 0.5em;vertical-align:middle;height:${rowEm}em;line-height:1.1;white-space:nowrap;overflow:hidden`;
  const remarksCell =
    `<td rowspan="${totalRows}" style="${cell};height:auto;text-align:center;vertical-align:top;padding-top:0.35em;font-weight:bold;white-space:normal">${esc(f.remarks || '')}</td>`;
  const bodyRows = rows
    .map(
      (r, i) =>
        `<tr style="font-weight:bold;height:${rowEm}em"><td style="${cell};border-left:none;text-align:center">${esc(r.bdNo)}</td>` +
        `<td style="${cell};text-align:center">${esc(r.rank)}</td>` +
        `<td style="${cell}">${esc(r.name)}</td>` +
        `<td style="${cell};text-align:center">${esc(r.trade)}</td>` +
        (i === 0 ? remarksCell : '') +
        `</tr>`,
    )
    .join('');
  const emptyRows = Array.from({ length: emptyCount }, (_, i) =>
    `<tr style="height:${rowEm}em">${`<td style="${cell};border-left:none"></td><td style="${cell}"></td><td style="${cell}"></td><td style="${cell}"></td>`}` +
    (rows.length === 0 && i === 0 ? remarksCell : '') +
    `</tr>`,
  ).join('');
  // True Z anchored by row fractions of the whole table box: top bar at
  // the middle of the first empty row, 45\u00b0 diagonal to the middle of
  // the last row, bottom bar there. X run is computed from the real
  // content width and font-scaled table height so the angle stays 45\u00b0
  // at any font size, margin or paper size.
  const contentW =
    (setup.size === 'Legal' ? 215.9 : 210) - (setup.margins?.left ?? 12) - (setup.margins?.right ?? 12);
  const totalUnits = headerEm + totalRows * rowEm;
  const yTop = ((headerEm + (zStartRow + 0.5) * rowEm) / totalUnits) * 1000;
  const yBot = ((headerEm + (totalRows - 0.5) * rowEm) / totalUnits) * 1000;
  const tableHmm = totalUnits * setup.fontSize * 0.35278;
  const dropMm = ((yBot - yTop) / 1000) * tableHmm;
  const runX = (dropMm / contentW) * 1000;
  const barX = Math.min(920, Math.max(runX, (36 / contentW) * 1000));
  const cx = 500;
  const topRight = cx + runX / 2;
  const botLeft = cx - runX / 2;
  const zPoints =
    zRows === 1
      ? `${(cx - barX / 2).toFixed(1)},${yTop.toFixed(1)} ${(cx + barX / 2).toFixed(1)},${yTop.toFixed(1)}`
      : `${(topRight - barX).toFixed(1)},${yTop.toFixed(1)} ${topRight.toFixed(1)},${yTop.toFixed(1)} ${botLeft.toFixed(1)},${yBot.toFixed(1)} ${(botLeft + barX).toFixed(1)},${yBot.toFixed(1)}`;
  const zLine =
    zRows > 0
      ? `<svg style="position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none" viewBox="0 0 1000 1000" preserveAspectRatio="none"><polyline points="${zPoints}" fill="none" stroke="#000" stroke-width="1.6" vector-effect="non-scaling-stroke"/></svg>`
      : '';
  const para = `text-align:justify;line-height:${(setup.lineHeight * 1.15).toFixed(2)}`;
  const line = (v: string, w: string) =>
    `<span style="display:inline-block;border-bottom:1px solid #000;min-width:${w};text-align:center;font-weight:bold;padding:0 3mm">${esc(v) || '&nbsp;'}</span>`;
  const monthYear = f.formDate
    ? new Date(`${f.formDate}T00:00:00`).toLocaleDateString('en-GB', { month: 'short', year: '2-digit' })
    : '';
  const arrivalText = [fmtDate(f.arrival), f.arrivalTime ? `(${f.arrivalTime})` : ''].filter(Boolean).join(' ');
  return `
  <div style="font-family:'Noto Serif Bengali','Tiro Bangla',serif;font-size:${setup.fontSize}pt;line-height:${setup.lineHeight};color:#000">
    <div style="text-align:right;line-height:1.15">বি এ এফ ফরম-১০১৪৪<br/>(সংশোধিত)</div>
    <div style="text-align:center;font-size:1.5em;font-weight:bold;line-height:1.2;margin:2.5mm 0 3.5mm">বাংলাদেশ বিমান বাহিনী ভ্রমণ নির্দেশনামা</div>
    <div>যাহাকে প্রযোজ্য</div>
    <p style="${para};text-indent:14mm;margin:2mm 0">বাংলাদেশ বিমান বাহিনী নিম্নলিখিত ${strikeOptions(['বিমানসেনাকে', 'বিমানসেনাদেরকে'], f.category)} ${strikeOptions(["অস্থায়ী ডিউটি'তে", 'ডিটাচমেন্ট', 'পোস্টিং'], f.purpose)}-এ প্রস্থান করিতে নির্দেশ দেওয়া হইল।</p>
    <div style="display:flex;align-items:flex-end;gap:3mm;margin-top:3mm"><span style="flex:none">অধিকার পত্র</span><span style="flex:1;border-bottom:1px solid #000;text-align:center;font-weight:bold">${esc(f.authority) || '&nbsp;'}</span><span style="flex:none">তারিখ</span><span style="border-bottom:1px solid #000;min-width:34mm;text-align:center;font-weight:bold">${esc(fmtDate(f.authDate)) || '&nbsp;'}</span></div>
    <p style="${para};margin:3mm 0">এই ভ্রমণ কম খরচে ত্বরান্বিত করার নিমিত্তে প্রয়োজনীয় তথ্যাবলী ও অন্যান্য সুযোগ-সুবিধা প্রদানের জন্য অনুরোধ করা যাইতেছে।</p>
    <div style="display:flex;justify-content:space-between;align-items:flex-end;margin-top:3mm">
      <div>তারিখ${line(monthYear, '30mm')}</div>
      <div style="line-height:1.55;width:78mm">
        <div style="display:flex;align-items:flex-end;gap:3mm"><span style="flex:none">দস্তখত</span><span style="flex:1;border-bottom:1px solid #000">&nbsp;</span></div>
        <div style="height:4.65em"></div>
        <div style="display:flex;align-items:flex-end;gap:3mm"><span style="flex:1;border-bottom:1px solid #000;margin-left:16mm">&nbsp;</span><span style="flex:none">ঘাঁটি/ইউনিট</span></div>
      </div>
    </div>
    <div style="position:relative;margin-top:3.5mm">
      <table style="width:100%;border-collapse:collapse;border:1px solid #000;table-layout:fixed">
        <tr style="font-weight:bold;text-align:center;height:${headerEm}em">
          <th style="${cell};border-left:none;width:16%;height:${headerEm}em">সার্ভিস নং</th>
          <th style="${cell};width:17%;height:${headerEm}em">পদ মর্যাদা</th>
          <th style="${cell};width:34%;height:${headerEm}em">নাম</th>
          <th style="${cell};width:16%;height:${headerEm}em">পেশা</th>
          <th style="${cell};width:17%;height:${headerEm}em">মন্তব্য</th>
        </tr>
        ${bodyRows}${emptyRows}
      </table>
      ${zLine}
    </div>
    <div style="line-height:1.7;margin-top:3mm">
      <div style="display:flex;align-items:flex-end;gap:3mm"><span style="flex:none">রওয়ানা হইবার তারিখ</span><span style="flex:1;border-bottom:1px solid #000;text-align:center;font-weight:bold">${esc(fmtDate(f.departure)) || '&nbsp;'}</span><span style="flex:none">পৌছিবার তারিখ</span><span style="flex:1;border-bottom:1px solid #000;text-align:center;font-weight:bold">${esc(arrivalText) || '&nbsp;'}</span></div>
      <div style="display:flex;align-items:flex-end;gap:3mm"><span style="flex:none">গন্তব্যস্থান (ঘাঁটি/ইউনিট)</span><span style="flex:1;border-bottom:1px solid #000;text-align:center;font-weight:bold">${esc(f.destination) || '&nbsp;'}</span></div>
      <div style="display:flex;align-items:flex-end;gap:3mm"><span style="flex:none">ভ্রমণ পদ্ধতি/মাধ্যম</span><span style="flex:1;border-bottom:1px solid #000;text-align:center;font-weight:bold">${esc(f.mode) || '&nbsp;'}</span></div>
    </div>
    <div style="margin-top:3mm;line-height:1.55">
      <span style="display:inline-block;width:40mm">প্রতিলিপি প্রাপকঃ</span>(১)&nbsp;&nbsp;<strong>${esc(f.copy1)}</strong><br/>
      <span style="display:inline-block;width:40mm"></span>(২)&nbsp;&nbsp;<strong>${esc(f.copy2)}</strong><br/>
      <span style="display:inline-block;width:40mm"></span>(৩)&nbsp;&nbsp;<strong>${esc(f.copy3)}</strong>
    </div>
    <div style="font-weight:bold;font-size:1.17em;margin-top:3.5mm">অন্যান্য নির্দেশঃ</div>
    <p style="${para};text-indent:12mm;margin:1.5mm 0">প্রতিলিপি রেকর্ড অফিস ও গ্রহীতা ঘাঁটি/ইউনিটে পাঠাইতে হইবে।</p>
    <p style="${para};text-indent:12mm;margin:1.5mm 0">ভ্রমণ আরম্ভ করিবার পূর্বে বাহককে অবশ্যই ঘাঁটি/ইউনিট ওয়ারেন্ট অফিসার ফ্লাইট হইতে এল আর সি, সংগ্রহ করিতে হইবে এবং গন্তব্যস্থানে পৌছিবার পর ফরমখানি অর্ডালি রুমে হস্তান্তর করিতে হইবে।</p>
    <div style="font-size:0.75em;margin-top:5mm">বিএএফ প্রেস-এ-৩৭১৬-৩,০০০ প্যাড-০৯-১২-২০১৩</div>
  </div>`;
}

function prottoyonHtml(f: Fields, setup: FormSetup): string {
  const days = dayCount(f.from, f.to);
  const para = `text-align:justify;line-height:${(setup.lineHeight * 1.3).toFixed(2)}`;
  const sigLine = (label: string, v: string) =>
    `<div style="display:flex;align-items:flex-end"><span style="width:16mm;flex:none">${label}</span><span style="flex:1;border-bottom:1px dotted #000;text-align:left;padding-left:2mm;font-weight:bold">${esc(v) || '&nbsp;'}</span></div>`;
  const sigWidthMm = Math.min(100, Math.max(52, 30 + (f.name || '').length * 2.4 * (setup.fontSize / 12)));
  const sigBlock = (name: string, rank: string) => `
    <div style="margin-left:auto;width:${sigWidthMm.toFixed(1)}mm;max-width:62%;line-height:1.35;margin-top:3mm">
      ${sigLine('স্বাক্ষরঃ', '')}${sigLine('নামঃ', name)}${sigLine('পদবীঃ', rank)}
    </div>`;
  const rationClause = f.rationId.trim()
    ? ` আমি অস্থায়ী কর্তব্যে নিয়োজিত সময়কালের জন্য স্বল্পমূল্যে শুকনা রেশন উত্তোলন করেছি যাহার আইভি নং ${dots(f.rationId, 40)} ।`
    : '';
  return `
  <div style="font-family:'Noto Serif Bengali','Tiro Bangla',serif;font-size:${setup.fontSize}pt;line-height:${setup.lineHeight};color:#000">
    <div style="text-align:center;font-size:1.33em;font-weight:bold">প্রত্যয়ন পত্র</div>
    <div style="text-align:center;margin-bottom:6mm">(অস্থায়ী কর্তব্যের জন্য)</div>
    <p style="${para};margin:0">১।&nbsp;&nbsp;আমি বিডি/ ${dots(bn(f.bdNo), 26)} পদবীঃ ${dots(f.rank, 26)} নামঃ ${dots(f.name, 38)} ট্রেডঃ ${dots(f.trade, 32)} ${strikeOptions(['উইং', 'ফ্লাইট', 'ইউনিট'], f.wingType || 'ইউনিট', false)} ${dots(f.wingUnit, 32)} ${esc(f.base)} এই মর্মে প্রত্যয়ন করিতেছি যে, আমি গত ${dots(fmtDateBn(f.from), 34)} হইতে ${dots(fmtDateBn(f.to), 34)} পর্যন্ত ${dots(days ? `${bn(days)} দিন` : '', 22)} অস্থায়ী কর্তব্যে নিয়োজিত ছিলাম। অস্থায়ী কর্তব্যে নিয়োজিত থাকা কালীন সময়ে আমাকে সরকারী ভাবে কোন প্রকার আহার/ বাসস্থান/অভ্যন্তরীণ যাতায়াত সুবিধা প্রদান করা হয়নি এবং উক্ত সময়কালের সমস্ত খরচ নিজে বহন করেছি।${rationClause} উক্ত কর্তব্যকালীন সময়ে আমি কোন প্রকার ছুটি উপভোগ করি নাই এবং সরকারী ছুটির দিনেও কর্তব্য পালন করেছি। আমি ইতিপূর্বে এই কর্তব্যের ভ্রমন/দৈনিক ভাতার বিলটি পূর্বে দাবী করি নাই এবং কোন প্রকার সরকারী আর্থিক সুবিধাদিও গ্রহণ করি নাই।</p>
    ${sigBlock(f.signerName || f.name, f.signerRank || f.rank)}
    <p style="${para};margin-top:7mm">২।&nbsp;&nbsp;ক্যাম্প ইনচার্জ /Adjt (Unit/Wing)/ JCOIC SECTION এর মন্তব্যঃ&nbsp;&nbsp;&nbsp;বিমানসেনা এ উল্লেখিত স্থানে অস্থায়ী কর্তব্য পালন করেছেন এবং উক্ত সময়ে উক্ত বিমানসেনাকে কোন প্রকার ছুটি প্রদান করা হয়নি।</p>
    ${sigBlock(f.campName || '', f.campRank || '')}
    <p style="${para};margin-top:7mm">৩।&nbsp;&nbsp;অধিনায়ক/ভারপ্রাপ্ত কর্মকর্তা স্কোয়াড্রন/ফ্লাইট এর মন্তব্যঃ&nbsp;&nbsp;&nbsp;বিমানসেনার উপস্থাপিত তথ্যাদি সঠিক বলে প্রতীয়মান।</p>
    ${sigBlock(f.ocName || '', f.ocRank || '')}
    <div style="border-top:1px dotted #000;margin-top:9mm;padding-top:3mm">
      হিসাব রক্ষণ বহর কর্তৃক পূরণীয়ঃ&nbsp;&nbsp;&nbsp;বিমানসেনার উল্লেখিত সময়কালের MLR কর্তন করা হয়েছে।
    </div>
    ${sigBlock(f.mlrName || '', f.mlrRank || '')}
  </div>`;
}

const inputCls =
  'w-full min-w-0 px-2.5 py-1.5 sm:px-3 sm:py-2 text-xs sm:text-sm bg-[#111C31] text-white border border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500';
const labelCls = 'block text-[11px] sm:text-xs font-medium text-slate-300 mb-1 truncate';

function Field(props: {
  label: string; value: string; onChange: (v: string) => void; type?: string;
  // Script of the field in the printed form, mirroring GenerateDocumentPage:
  // 'bn' fields transliterate typed English to Bangla in বাংলা mode and
  // accept English only in English mode; 'en' fields (English form text,
  // e.g. authority/destination) always stay English; numeric fields keep
  // digits only. No field accepts raw mixed script.
  bn?: boolean; script?: 'bn' | 'en' | 'numeric'; lang?: 'bn' | 'en'; wide?: boolean;
}) {
  const script = props.script ?? (props.bn ? 'bn' : 'en');
  return (
    <label className={`block min-w-0 ${props.wide ? 'col-span-2 lg:col-span-2' : ''}`}>
      <span className={labelCls}>{props.label}</span>
      <input
        type={props.type || 'text'}
        inputMode={script === 'numeric' ? 'numeric' : undefined}
        value={props.value}
        onChange={(e) => {
          const raw = e.target.value;
          if (script === 'numeric') {
            props.onChange(filterNumericOnlyInput(raw, 'en'));
          } else if (script === 'bn' && props.lang === 'bn') {
            props.onChange(applyBanglaPhoneticChange(props.value, raw));
          } else {
            props.onChange(filterEnglishOnlyInput(raw));
          }
        }}
        className={inputCls}
      />
    </label>
  );
}

function DateField(props: {
  label: string; value: string; onChange: (iso: string) => void; bn?: boolean;
}) {
  return (
    <div className="min-w-0">
      <span className={labelCls}>{props.label}</span>
      <DatePickerField
        value={props.bn ? fmtDateBn(props.value) : fmtDate(props.value)}
        onChange={(_formatted, iso) => props.onChange(iso)}
        placeholder={props.bn ? 'তারিখ নির্বাচন করুন' : 'DD MMM YY'}
        dateFormat="DD MMM YY"
        ariaLabel={props.label}
      />
    </div>
  );
}

const TABS: Record<TdyView, { id: string; title: string; icon: React.ReactNode }[]> = {
  offr: [
    { id: 'applicant', title: 'Applicant Info', icon: <UserRound className="w-4 h-4" /> },
    { id: 'movement', title: 'Movement & Auth', icon: <Plane className="w-4 h-4" /> },
    { id: 'signatory', title: 'Unit', icon: <Building2 className="w-4 h-4" /> },
  ],
  airmen: [
    { id: 'personnel', title: 'Personnel', icon: <Users className="w-4 h-4" /> },
    { id: 'authority', title: 'Authority', icon: <FileBadge className="w-4 h-4" /> },
    { id: 'journey', title: 'Journey', icon: <Plane className="w-4 h-4" /> },
  ],
  prottoyon: [
    { id: 'applicant', title: 'Applicant Info', icon: <UserRound className="w-4 h-4" /> },
    { id: 'duty', title: 'Duty Period', icon: <CalendarDays className="w-4 h-4" /> },
    { id: 'signature', title: 'Signature', icon: <FileBadge className="w-4 h-4" /> },
  ],
};

export const TdyFormsPage: React.FC<Props> = ({ view, personnel, settings, onNotify, registerExportTrigger, onExportingChange }) => {
  const offr = useDraft('offr', OFFR_DEFAULTS);
  const airmen = useDraft('airmen', AIRMEN_DEFAULTS);
  const prottoyon = useDraft('prottoyon', PROTTOYON_DEFAULTS);
  const [rows, setRows] = useState<AirmenRow[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('officemate-tdy-draft-airmen-rows-v1') || '[]') as AirmenRow[];
    } catch {
      return [];
    }
  });
  const [activeTab, setActiveTab] = useState(TABS[view][0].id);
  const [formExpanded, setFormExpanded] = useState(false);
  const [setupOpen, setSetupOpen] = useState(false);
  const [clearConfirm, setClearConfirm] = useState(false);
  const [inputLang, setInputLang] = useState<'bn' | 'en'>(view === 'offr' ? 'en' : 'bn');
  // Language mode follows the form, like GenerateDocumentPage resets to
  // বাংলা for Bangla templates: Bangla forms start in বাংলা, the English
  // Offr form in English, whenever the view changes.
  useEffect(() => {
    setInputLang(view === 'offr' ? 'en' : 'bn');
  }, [view]);
  const [hiddenTabs, setHiddenTabs] = useState<Set<string>>(new Set());
  const [pageSetup, setPageSetup] = useState<{
    size: 'A4' | 'Legal'; fontSize: number; lineHeight: number;
    margins: { top: number; bottom: number; left: number; right: number };
  }>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('officemate-tdy-page-setup-v2') || 'null');
      if (saved?.margins) return saved;
    } catch { /* fall through */ }
    return { size: 'A4', fontSize: 12, lineHeight: 1.25, margins: { top: 10, bottom: 10, left: 12, right: 12 } };
  });
  useEffect(() => {
    try { localStorage.setItem('officemate-tdy-page-setup-v2', JSON.stringify(pageSetup)); } catch { /* ignore */ }
  }, [pageSetup]);
  const previewWrapRef = useRef<HTMLDivElement>(null);
  const previewInnerRef = useRef<HTMLDivElement>(null);
  const [previewScale, setPreviewScale] = useState(1);
  const [previewNaturalHeight, setPreviewNaturalHeight] = useState(0);

  useEffect(() => {
    try {
      localStorage.setItem('officemate-tdy-draft-airmen-rows-v1', JSON.stringify(rows));
    } catch { /* ignore */ }
  }, [rows]);

  useEffect(() => {
    const el = previewWrapRef.current;
    if (!el) return;
    const paperW = (pageSetup.size === 'Legal' ? 215.9 : 210) * 3.7795;
    const update = () => setPreviewScale(Math.min(1, (el.clientWidth - 16) / paperW));
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [pageSetup.size]);

  useEffect(() => {
    const el = previewInnerRef.current;
    if (!el) return;
    const update = () => setPreviewNaturalHeight(el.scrollHeight);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [pageSetup]);


  const TAB_KEYS: Record<TdyView, Record<string, string[]>> = {
    offr: {
      applicant: ['bdNo', 'personLine', 'backTo', 'reportTo'],
      movement: ['departure', 'departureTime', 'auth', 'warrant', 'conveyance', 'reception', 'remarks'],
      signatory: ['unit', 'base', 'act'],
    },
    airmen: {
      personnel: ['remarks'],
      authority: ['authority', 'authDate', 'formDate'],
      journey: ['departure', 'arrival', 'arrivalTime', 'destination', 'mode', 'copy1', 'copy2', 'copy3'],
    },
    prottoyon: {
      applicant: ['bdNo', 'rank', 'name', 'trade', 'wingUnit', 'base'],
      duty: ['from', 'to', 'rationId'],
      signature: ['signerName', 'signerRank', 'campName', 'campRank', 'ocName', 'ocRank', 'mlrName', 'mlrRank'],
    },
  };
  const blankHidden = (f: Fields): Fields => {
    const out = { ...f };
    for (const tab of TABS[view]) {
      if (hiddenTabs.has(`${view}:${tab.id}`)) {
        for (const k of TAB_KEYS[view][tab.id] ?? []) out[k] = '';
      }
    }
    return out;
  };
  const html =
    view === 'offr' ? offrHtml(blankHidden(offr.fields), pageSetup)
    : view === 'airmen'
      ? airmenHtml(blankHidden(airmen.fields), hiddenTabs.has('airmen:personnel') ? [] : rows, pageSetup)
    : prottoyonHtml(
        // Normalize drafts saved before the signer rank was Bangla:
        // signature পদবী must match the paragraph rank (এলএসি, not LAC).
        (() => {
          const f = blankHidden(prottoyon.fields);
          return {
            ...f,
            signerRank: f.signerRank
              ? toBanglaRank(f.signerRank, settings.ranks, settings.ranksBn)
              : f.signerRank,
            signerName:
              f.signerName && !/[\u0980-\u09FF]/.test(f.signerName)
                ? transliterateToBangla(f.signerName)
                : f.signerName,
          };
        })(),
        pageSetup,
      );

  const title =
    view === 'offr' ? 'Movement Form - Offr'
    : view === 'airmen' ? 'Movement Form - Airmen/MODC'
    : 'প্রত্যয়ন পত্র';

  const blankCount = useMemo(() => {
    const count = (f: Fields, keys: string[]) => keys.filter((k) => !f[k]?.trim()).length;
    if (view === 'offr')
      return count(offr.fields, ['personLine','backTo','reportTo','departure','auth','warrant','conveyance','reception','remarks','unit','base','act']);
    if (view === 'airmen')
      return count(airmen.fields, ['authority','authDate','formDate','departure','arrival','destination','mode']) + (rows.length === 0 ? 1 : 0);
    return count(prottoyon.fields, ['bdNo','rank','name','trade','wingUnit','base','from','to']);
  }, [view, offr.fields, airmen.fields, prottoyon.fields, rows]);

  const exportTemplate = () =>
    ({
      pageSettings: {
        size: pageSetup.size,
        margins: pageSetup.margins,
        fontFamily: 'Arial', fontSize: pageSetup.fontSize, lineHeight: pageSetup.lineHeight,
        headerText: '', footerText: '', showSignatureBlock: false, showCountersigned: false,
      },
    }) as unknown as Template;

  const handlePdf = async () => {
    onExportingChange?.('pdf');
    try {
      const stamp = new Date().toISOString().slice(0, 10);
      await exportHtmlItemsToPdf(exportTemplate(), [html], `${title.replace(/\s+/g, '-')}-${stamp}.pdf`);
      onNotify('success', `${title} PDF Downloads-এ save হয়েছে।`);
    } catch {
      onNotify('error', 'PDF তৈরি করা যায়নি, আবার চেষ্টা করো।');
    } finally {
      onExportingChange?.(null);
    }
  };

  const handleWord = async () => {
    onExportingChange?.('docx');
    try {
      const stamp = new Date().toISOString().slice(0, 10);
      // Same Word export as Generate page; routes through
      // triggerFileDownload so it records in Downloads.
      await exportSingleDocx(exportTemplate(), html, `${title.replace(/\s+/g, '-')}-${stamp}.docx`);
      onNotify('success', `${title} Word Downloads-এ save হয়েছে।`);
    } catch {
      onNotify('error', 'Word তৈরি করা যায়নি, আবার চেষ্টা করো।');
    } finally {
      onExportingChange?.(null);
    }
  };

  const handlePrint = () => {
    // Print the exact preview sheet through a hidden iframe. The old
    // window.open document had no app fonts and content-box sizing, so
    // the printout never matched the A4 preview (and blanked in the
    // Android WebView). Here the sheet box is identical to the preview:
    // same paper width, margin padding, font size and line height, with
    // @page margin 0 so the browser adds no extra scaling/margins.
    const paperW = pageSetup.size === 'Legal' ? '215.9mm' : '210mm';
    const paperH = pageSetup.size === 'Legal' ? '355.6mm' : '297mm';
    const iframe = document.createElement('iframe');
    iframe.setAttribute('aria-hidden', 'true');
    // Iframe viewport is exactly the paper size (offscreen), so the
    // browser/system print preview lays out at 100% with no scaling.
    iframe.style.cssText = `position:fixed;left:-10000px;top:0;width:${paperW};height:${paperH};border:0;visibility:hidden`;
    iframe.srcdoc =
      `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title>` +
      `<link rel="preconnect" href="https://fonts.googleapis.com">` +
      `<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>` +
      `<link href="https://fonts.googleapis.com/css2?family=Noto+Sans+Bengali:wght@400;600;700&family=Noto+Serif+Bengali:wght@400;600;700&family=Tiro+Bangla:ital@0;1&display=swap" rel="stylesheet">` +
      `<style>@page{size:${pageSetup.size} portrait;margin:0}` +
      `*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}` +
      `html,body{margin:0;padding:0;background:#fff;width:${paperW}}` +
      `.sheet{width:${paperW};min-height:${paperH};padding:${pageSetup.margins.top}mm ${pageSetup.margins.right}mm ${pageSetup.margins.bottom}mm ${pageSetup.margins.left}mm;font-size:${pageSetup.fontSize}pt;line-height:${pageSetup.lineHeight};background:#fff;color:#000}` +
      `</style></head><body><div class="sheet">${html}</div></body></html>`;
    iframe.onload = () => {
      const win = iframe.contentWindow;
      if (!win) return;
      const cleanup = () => window.setTimeout(() => iframe.remove(), 500);
      win.addEventListener('afterprint', cleanup, { once: true });
      const doPrint = () => {
        win.focus();
        win.print();
        window.setTimeout(cleanup, 60000);
      };
      if (win.document.fonts?.ready) {
        void win.document.fonts.ready.then(doPrint).catch(doPrint);
      } else {
        doPrint();
      }
    };
    document.body.appendChild(iframe);
  };

  useEffect(() => {
    registerExportTrigger?.((kind) => {
      if (kind === 'pdf') void handlePdf();
      else if (kind === 'docx') void handleWord();
      else handlePrint();
    });
    return () => registerExportTrigger?.(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [html, pageSetup, title]);

  const handleClear = () => {
    if (view === 'offr') offr.setFields(OFFR_DEFAULTS);
    else if (view === 'airmen') { airmen.setFields(AIRMEN_DEFAULTS); setRows([]); }
    else prottoyon.setFields(PROTTOYON_DEFAULTS);
    setClearConfirm(false);
  };

  const matchPerson = (bd: string) => findPersonByBdNo(personnel, bd);
  const bnName = (p: Person) => (p.name_bn ?? '').trim() || transliterateToBangla(p.name);
  const bnUnit = (p: Person) => (/[\u0980-\u09FF]/.test(p.unit) ? p.unit : transliterateToBangla(p.unit));

  const tabContent = () => {
    if (view === 'offr') {
      if (activeTab === 'applicant') return (
        <>
          <Field label="BD No" script="numeric" value={offr.fields.bdNo} onChange={(v) => {
            const p = matchPerson(v);
            offr.setFields((f) => ({ ...f, bdNo: v, ...(p ? { personLine: `${toEnglishRank(p.rank, settings.ranks, settings.ranksBn)} ${p.name} (BD/${p.bd_no}), ${toEnglishTrade(p.trade, settings.trades, settings.tradesBn)}` } : {}) }));
          }} />
          <Field label="1. Rank, Name, Svc No & Br" value={offr.fields.personLine} onChange={(v) => offr.set('personLine', v)} />
          <label className="block min-w-0">
            <span className={labelCls}>2. Will back from</span>
            <select className={inputCls} value={offr.fields.moveType} onChange={(e) => offr.set('moveType', e.target.value)}>
              <option value="Posting">Posting</option><option value="att">att</option><option value="tdy">tdy</option>
            </select>
          </label>
          <Field label="Back to" value={offr.fields.backTo} onChange={(v) => offr.set('backTo', v)} />
          <Field label="3. Will Report to" value={offr.fields.reportTo} onChange={(v) => offr.set('reportTo', v)} />
        </>
      );
      if (activeTab === 'movement') return (
        <>
          <DateField label="4. Departure Date" value={offr.fields.departure} onChange={(v) => offr.set('departure', v)} />
          <Field label="Time" value={offr.fields.departureTime} onChange={(v) => offr.set('departureTime', v)} />
          <Field label="5. Auth for Movement" value={offr.fields.auth} onChange={(v) => offr.set('auth', v)} />
          <Field label="6. Railway Warrant" value={offr.fields.warrant} onChange={(v) => offr.set('warrant', v)} />
          <Field label="7. Mode of Conveyance" value={offr.fields.conveyance} onChange={(v) => offr.set('conveyance', v)} />
          <Field label="8. Reception" value={offr.fields.reception} onChange={(v) => offr.set('reception', v)} />
          <Field label="9. Remarks" value={offr.fields.remarks} onChange={(v) => offr.set('remarks', v)} />
        </>
      );
      return (
        <>
          <Field label="Unit" value={offr.fields.unit} onChange={(v) => offr.set('unit', v)} />
          <Field label="Base" value={offr.fields.base} onChange={(v) => offr.set('base', v)} />
          <Field label="Act" value={offr.fields.act} onChange={(v) => offr.set('act', v)} />
        </>
      );
    }
    if (view === 'airmen') {
      if (activeTab === 'personnel') return (
        <>
          <button type="button" className="col-span-2 lg:col-span-4 px-3 py-2 rounded-lg bg-emerald-500/15 border border-emerald-500/50 text-emerald-300 text-sm font-semibold"
            onClick={() => setRows((r) => [...r, { bdNo: '', rank: '', name: '', trade: '', remarks: '' }])}>
            + Add Airmen/MODC
          </button>
          {rows.length > 0 ? (
            <div className="col-span-2 lg:col-span-4 grid grid-cols-[19%_16%_1fr_20%_1.25rem] gap-1.5 px-2 text-[11px] font-semibold text-slate-400">
              <span>BD NO</span>
              <span>Rank</span>
              <span>Name</span>
              <span>Trade</span>
              <span />
            </div>
          ) : null}
          {rows.map((r, i) => (
            <div key={i} className="col-span-2 lg:col-span-4 grid grid-cols-[19%_16%_1fr_20%_1.25rem] items-center gap-1.5 text-sm text-slate-200 rounded-lg border border-slate-800 px-2 py-2">
              <input className="w-full min-w-0 px-1.5 py-1.5 rounded bg-slate-900 border border-slate-700 text-[11px] sm:text-xs" placeholder="BD No" aria-label="BD No"
                value={r.bdNo}
                onChange={(e) => {
                  const v = filterNumericOnlyInput(e.target.value, 'en'); const p = matchPerson(v);
                  setRows((all) => all.map((x, j) => j === i ? { ...x, bdNo: v, ...(p ? { rank: toEnglishRank(p.rank, settings.ranks, settings.ranksBn), name: p.name, trade: toEnglishTrade(p.trade, settings.trades, settings.tradesBn) } : {}) } : x));
                }} />
              <input className="w-full min-w-0 px-1.5 py-1.5 rounded bg-slate-900 border border-slate-700 text-[11px] sm:text-xs" placeholder="Rank" aria-label="Rank"
                value={r.rank}
                onChange={(e) => setRows((all) => all.map((x, j) => (j === i ? { ...x, rank: filterEnglishOnlyInput(e.target.value) } : x)))} />
              <input className="w-full min-w-0 px-1.5 py-1.5 rounded bg-slate-900 border border-slate-700 text-[11px] sm:text-xs" placeholder="Name" aria-label="Name"
                value={r.name}
                onChange={(e) => setRows((all) => all.map((x, j) => (j === i ? { ...x, name: filterEnglishOnlyInput(e.target.value) } : x)))} />
              <input className="w-full min-w-0 px-1.5 py-1.5 rounded bg-slate-900 border border-slate-700 text-[11px] sm:text-xs" placeholder="Trade" aria-label="Trade"
                value={r.trade}
                onChange={(e) => setRows((all) => all.map((x, j) => (j === i ? { ...x, trade: filterEnglishOnlyInput(e.target.value) } : x)))} />
              <button type="button" aria-label="Remove person" className="text-slate-400 hover:text-red-400 shrink-0"
                onClick={() => setRows((all) => all.filter((_, j) => j !== i))}>
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
          <Field label="মন্তব্য" bn lang={inputLang} value={airmen.fields.remarks || ''} onChange={(v) => airmen.set('remarks', v)} />
          <label className="block min-w-0">
            <span className={labelCls}>কাজের ধরন</span>
            <select className={inputCls} value={airmen.fields.purpose} onChange={(e) => airmen.set('purpose', e.target.value)}>
              <option>অস্থায়ী ডিউটি'তে</option><option>ডিটাচমেন্ট</option><option>পোস্টিং</option>
            </select>
          </label>
        </>
      );
      if (activeTab === 'authority') return (
        <>
          <Field label="অধিকার পত্র" value={airmen.fields.authority} onChange={(v) => airmen.set('authority', v)} />
          <DateField label="অধিকার পত্রের তারিখ" value={airmen.fields.authDate} onChange={(v) => airmen.set('authDate', v)} />
          <DateField label="তারিখ" value={airmen.fields.formDate} onChange={(v) => airmen.set('formDate', v)} />
        </>
      );
      return (
        <>
          <DateField label="রওয়ানা হইবার তারিখ" value={airmen.fields.departure} onChange={(v) => airmen.set('departure', v)} />
          <DateField label="পৌছিবার তারিখ" value={airmen.fields.arrival} onChange={(v) => airmen.set('arrival', v)} />
          <Field label="পৌছিবার সময় (যেমন 1300 Hrs)" value={airmen.fields.arrivalTime || ''} onChange={(v) => airmen.set('arrivalTime', v)} />
          <Field label="গন্তব্যস্থান (ঘাঁটি/ইউনিট)" value={airmen.fields.destination} onChange={(v) => airmen.set('destination', v)} />
          <Field label="ভ্রমণ পদ্ধতি/মাধ্যম" value={airmen.fields.mode} onChange={(v) => airmen.set('mode', v)} />
          <Field label="প্রতিলিপি প্রাপক (১)" bn lang={inputLang} value={airmen.fields.copy1 || ''} onChange={(v) => airmen.set('copy1', v)} />
          <Field label="প্রতিলিপি প্রাপক (২)" bn lang={inputLang} value={airmen.fields.copy2 || ''} onChange={(v) => airmen.set('copy2', v)} />
          <Field label="প্রতিলিপি প্রাপক (৩)" bn lang={inputLang} value={airmen.fields.copy3 || ''} onChange={(v) => airmen.set('copy3', v)} />
        </>
      );
    }
    if (activeTab === 'applicant') return (
      <>
        <Field label="বিডি নং" script="numeric" value={prottoyon.fields.bdNo} onChange={(v) => {
          const p = matchPerson(v);
          prottoyon.setFields((f) => ({ ...f, bdNo: v, ...(p ? {
            rank: toBanglaRank(p.rank, settings.ranks, settings.ranksBn),
            name: bnName(p),
            trade: toBanglaTrade(p.trade, settings.trades, settings.tradesBn),
            wingUnit: bnUnit(p),
            signerName: bnName(p),
            signerRank: toBanglaRank(p.rank, settings.ranks, settings.ranksBn),
          } : {}) }));
        }} />
        <Field label="পদবী" bn lang={inputLang} value={prottoyon.fields.rank} onChange={(v) => prottoyon.set('rank', v)} />
        <Field label="নাম" bn lang={inputLang} value={prottoyon.fields.name} onChange={(v) => prottoyon.set('name', v)} />
        <Field label="ট্রেড" bn lang={inputLang} value={prottoyon.fields.trade} onChange={(v) => prottoyon.set('trade', v)} />
        <label className="block min-w-0">
          <span className={labelCls}>উইং / ফ্লাইট / ইউনিট (tick)</span>
          <select className={inputCls} value={prottoyon.fields.wingType || 'ইউনিট'} onChange={(e) => prottoyon.set('wingType', e.target.value)}>
            <option value="উইং">উইং</option>
            <option value="ফ্লাইট">ফ্লাইট</option>
            <option value="ইউনিট">ইউনিট</option>
          </select>
        </label>
        <Field label="উইং/ফ্লাইট/ইউনিট" bn lang={inputLang} value={prottoyon.fields.wingUnit} onChange={(v) => prottoyon.set('wingUnit', v)} />
        <Field label="ঘাঁটি" bn lang={inputLang} value={prottoyon.fields.base} onChange={(v) => prottoyon.set('base', v)} />
        <Field label="স্বাক্ষরকারী নাম" bn lang={inputLang} value={prottoyon.fields.signerName} onChange={(v) => prottoyon.set('signerName', v)} />
        <Field label="স্বাক্ষরকারী পদবী" bn lang={inputLang} value={prottoyon.fields.signerRank} onChange={(v) => prottoyon.set('signerRank', v)} />
      </>
    );
    if (activeTab === 'signature') return (
      <>
        <Field label="আবেদনকারী স্বাক্ষর নাম" bn lang={inputLang} value={prottoyon.fields.signerName} onChange={(v) => prottoyon.set('signerName', v)} />
        <Field label="আবেদনকারী স্বাক্ষর পদবী" bn lang={inputLang} value={prottoyon.fields.signerRank} onChange={(v) => prottoyon.set('signerRank', v)} />
        <Field label="ক্যাম্প ইনচার্জ নাম" bn lang={inputLang} value={prottoyon.fields.campName || ''} onChange={(v) => prottoyon.set('campName', v)} />
        <Field label="ক্যাম্প ইনচার্জ পদবী" bn lang={inputLang} value={prottoyon.fields.campRank || ''} onChange={(v) => prottoyon.set('campRank', v)} />
        <Field label="অধিনায়ক/ভারপ্রাপ্ত নাম" bn lang={inputLang} value={prottoyon.fields.ocName || ''} onChange={(v) => prottoyon.set('ocName', v)} />
        <Field label="অধিনায়ক/ভারপ্রাপ্ত পদবী" bn lang={inputLang} value={prottoyon.fields.ocRank || ''} onChange={(v) => prottoyon.set('ocRank', v)} />
        <Field label="হিসাব রক্ষণ নাম" bn lang={inputLang} value={prottoyon.fields.mlrName || ''} onChange={(v) => prottoyon.set('mlrName', v)} />
        <Field label="হিসাব রক্ষণ পদবী" bn lang={inputLang} value={prottoyon.fields.mlrRank || ''} onChange={(v) => prottoyon.set('mlrRank', v)} />
      </>
    );
    return (
      <>
        <DateField label="হইতে" bn value={prottoyon.fields.from} onChange={(v) => prottoyon.set('from', v)} />
        <DateField label="পর্যন্ত" bn value={prottoyon.fields.to} onChange={(v) => prottoyon.set('to', v)} />
        <p className="col-span-2 lg:col-span-4 text-sm text-emerald-300">মোট: {bn(dayCount(prottoyon.fields.from, prottoyon.fields.to))} দিন</p>
        <Field label="শুকনা রেশন আইভি নং" bn lang={inputLang} value={prottoyon.fields.rationId} onChange={(v) => prottoyon.set('rationId', v)} />
      </>
    );
  };

  return (
    <div className="no-print space-y-1.5 sm:space-y-2">
      {clearConfirm ? (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
          <div className="bg-[#0b1424] border border-rose-800/60 w-full max-w-sm rounded-xl shadow-2xl p-5 text-slate-200">
            <h3 className="font-bold text-sm text-rose-300 mb-1.5">Are you sure?</h3>
            <p className="text-xs text-slate-300 leading-relaxed">Clear all form inputs for blank template printing. This cannot be undone.</p>
            <div className="flex items-center justify-end gap-2 pt-4">
              <button type="button" onClick={() => setClearConfirm(false)}
                className="px-3 py-1.5 text-xs font-medium text-slate-300 bg-slate-800/60 border border-slate-700 rounded-md hover:bg-slate-800">Cancel</button>
              <button type="button" onClick={handleClear}
                className="px-3.5 py-1.5 text-xs font-semibold text-white bg-rose-600 rounded-md hover:bg-rose-500">Yes, Clear</button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Section tab chips + collapsible form drawer (Generate page format) */}
      <div className="bg-[#0C1526] border border-slate-800 rounded-xl p-1.5 space-y-1.5">
        <div className="flex items-center gap-1.5">
          <div className={`flex lg:grid ${TABS[view].length <= 3 ? 'lg:grid-cols-3' : 'lg:grid-cols-4'} items-center gap-1 flex-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden`}>
            {TABS[view].map((tab) => {
              const isActive = formExpanded && activeTab === tab.id;
              const isHidden = hiddenTabs.has(`${view}:${tab.id}`);
              return (
                <div
                  key={tab.id}
                  className={`rounded-lg border flex items-stretch overflow-hidden whitespace-nowrap shrink-0 lg:min-w-0 transition-colors ${
                    isActive
                      ? isHidden
                        ? 'bg-amber-500/10 border-amber-500/50 text-amber-100'
                        : 'bg-emerald-500/15 border-emerald-500/60 text-white'
                      : isHidden
                        ? 'bg-[#0D1628] border-slate-800/80 text-slate-500'
                        : 'bg-[#111C31] border-slate-800 text-slate-300 hover:border-slate-700 hover:text-white'
                  }`}
                >
                  <button
                    type="button"
                    aria-expanded={isActive}
                    title={`${tab.title}${isHidden ? ' (Hidden)' : ''}`}
                    onClick={() => {
                      if (formExpanded && activeTab === tab.id) setFormExpanded(false);
                      else { setActiveTab(tab.id); setFormExpanded(true); }
                    }}
                    className="px-2.5 py-1.5 text-left flex items-center gap-1.5 min-w-0 flex-1"
                  >
                    <span className={`shrink-0 ${isHidden ? 'text-amber-400/70' : isActive ? 'text-emerald-400' : 'text-emerald-400/80'}`}>{tab.icon}</span>
                    <span className={`text-[11px] sm:text-xs font-semibold truncate ${isHidden ? 'line-through opacity-75' : ''}`}>{tab.title}</span>
                  </button>
                  <button
                    type="button"
                    title={isHidden ? `Show ${tab.title} in document` : `Hide ${tab.title} from document`}
                    aria-label={isHidden ? `Show ${tab.title} in document` : `Hide ${tab.title} from document`}
                    onClick={() =>
                      setHiddenTabs((prev) => {
                        const next = new Set(prev);
                        const k = `${view}:${tab.id}`;
                        if (next.has(k)) next.delete(k); else next.add(k);
                        return next;
                      })
                    }
                    className={`px-2 flex items-center justify-center border-l transition-colors shrink-0 ${
                      isActive ? 'border-emerald-500/30' : 'border-slate-800'
                    } ${!isHidden ? 'text-emerald-400 hover:bg-emerald-500/15' : 'text-amber-400 hover:bg-amber-500/15'}`}
                  >
                    {!isHidden ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                  </button>
                </div>
              );
            })}
          </div>
          <button
            type="button"
            onClick={() => setClearConfirm(true)}
            className="hidden lg:inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-300 bg-[#111C31] border border-slate-700 rounded-lg hover:text-white hover:bg-slate-800 shrink-0 whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" /><span>Clear All Fields</span>
          </button>
        </div>

        {formExpanded ? (
          <div className="bg-[#09101E]/75 border border-slate-800/90 rounded-lg p-2.5 sm:p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-emerald-400 truncate">
                {TABS[view].find((t) => t.id === activeTab)?.title}
              </span>
              <div className="flex items-center gap-2 shrink-0">
                {view !== 'offr' ? (
                <div
                  className="inline-flex items-center rounded-md border border-slate-700 bg-[#111C31] p-0.5 text-[11px] font-medium"
                  role="group"
                  aria-label="Bangla or English input mode"
                >
                  <button
                    type="button"
                    onClick={() => setInputLang('bn')}
                    className={`px-2 py-0.5 rounded transition-colors ${inputLang === 'bn' ? 'bg-emerald-500 text-slate-950 font-semibold' : 'text-slate-300 hover:text-white'}`}
                  >
                    বাংলা
                  </button>
                  <button
                    type="button"
                    onClick={() => setInputLang('en')}
                    className={`px-2 py-0.5 rounded transition-colors ${inputLang === 'en' ? 'bg-emerald-500 text-slate-950 font-semibold' : 'text-slate-300 hover:text-white'}`}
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
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-3">{tabContent()}</div>
          </div>
        ) : null}
      </div>

      {/* A4 Preview */}
      <div className="bg-[#080E1B] border border-slate-800 rounded-xl overflow-hidden flex flex-col">
        <div className="bg-[#0C1526] px-2.5 sm:px-3.5 py-1.5 border-b border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0 text-[11px] sm:text-xs">
            <span className="font-semibold text-white whitespace-nowrap">{pageSetup.size === 'Legal' ? 'Legal Preview' : 'A4 Preview'}</span>
            <span className="text-slate-600" aria-hidden="true">·</span>
            {blankCount > 0 ? (
              <span className="text-slate-400 truncate tabular-nums">
                <span className="sm:hidden">{blankCount} blank</span>
                <span className="hidden sm:inline">{blankCount} blank field(s) shown as dotted lines</span>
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
              onClick={() => setClearConfirm(true)}
              className="lg:hidden inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-slate-300 bg-[#111C31] border border-slate-700 rounded-md hover:text-white hover:border-slate-600 transition-colors whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" /><span>Clear</span>
            </button>
            <button
              type="button"
              onClick={() => setSetupOpen((v) => !v)}
              aria-expanded={setupOpen}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] sm:text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                setupOpen
                  ? 'bg-emerald-500/15 border-emerald-500/60 text-emerald-300'
                  : 'bg-[#111C31] border-slate-700 text-slate-300 hover:text-white hover:border-slate-600'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span className="sm:hidden">Setup</span>
              <span className="hidden sm:inline">Page Setup</span>
            </button>
          </div>
        </div>

        {setupOpen ? (
          <div className="border-b border-slate-800 bg-[#0F1A2E] px-3 sm:px-4 py-2.5 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5 items-end text-xs">
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Paper Size</label>
              <select
                value={pageSetup.size}
                onChange={(e) => setPageSetup((v) => ({ ...v, size: e.target.value as 'A4' | 'Legal' }))}
                className="w-full px-2.5 py-1.5 bg-[#111C31] text-white border border-slate-700 rounded-lg focus:outline-none focus:ring-1 focus:ring-emerald-500"
              >
                <option value="A4">A4</option>
                <option value="Legal">Legal</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Font (pt)</label>
              <SetupNumberInput
                min={9} max={18} value={pageSetup.fontSize}
                onCommit={(fontSize) => setPageSetup((v) => ({ ...v, fontSize }))}
                className="w-full px-2.5 py-1.5 bg-[#111C31] text-white border border-slate-700 rounded-lg tabular-nums focus:outline-none focus:ring-1 focus:ring-emerald-500"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Line Spacing</label>
              <select
                value={pageSetup.lineHeight}
                onChange={(e) => setPageSetup((v) => ({ ...v, lineHeight: Number(e.target.value) }))}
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
                <label className="block text-[11px] text-slate-400 capitalize mb-1">{side} (mm)</label>
                <SetupNumberInput
                  step={0.5} min={5} max={45} value={pageSetup.margins[side]}
                  onCommit={(margin) =>
                    setPageSetup((v) => ({ ...v, margins: { ...v.margins, [side]: margin } }))
                  }
                  className="w-full px-2.5 py-1.5 bg-[#111C31] text-white border border-slate-700 rounded-lg tabular-nums focus:outline-none focus:ring-1 focus:ring-emerald-500"
                />
              </div>
            ))}
            <div>
              <button
                type="button"
                onClick={() => setPageSetup({ size: 'A4', fontSize: 12, lineHeight: 1.25, margins: { top: 10, bottom: 10, left: 12, right: 12 } })}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-300 bg-[#111C31] border border-slate-700 rounded-lg hover:text-white hover:border-slate-600 transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            </div>
          </div>
        ) : null}

        <div ref={previewWrapRef} className="w-full overflow-hidden p-1 sm:p-2.5">
          <div className="w-full flex flex-col items-center">
            <div
              style={{
                width: `${(pageSetup.size === 'Legal' ? 215.9 : 210) * 3.7795 * previewScale}px`,
                height:
                  previewNaturalHeight > 0
                    ? `${Math.ceil(previewNaturalHeight * previewScale) + 2}px`
                    : `${(pageSetup.size === 'Legal' ? 355.6 : 297) * 3.7795 * previewScale}px`,
                overflow: 'hidden',
              }}
            >
              <div
                ref={previewInnerRef}
                className="bg-white text-black shadow-xl"
                style={{
                  width: pageSetup.size === 'Legal' ? '215.9mm' : '210mm',
                  minHeight: pageSetup.size === 'Legal' ? '355.6mm' : '297mm',
                  padding: `${pageSetup.margins.top}mm ${pageSetup.margins.right}mm ${pageSetup.margins.bottom}mm ${pageSetup.margins.left}mm`,
                  fontSize: `${pageSetup.fontSize}pt`,
                  lineHeight: pageSetup.lineHeight,
                  transform: `scale(${previewScale})`,
                  transformOrigin: 'top left',
                }}
                dangerouslySetInnerHTML={{ __html: html }}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
