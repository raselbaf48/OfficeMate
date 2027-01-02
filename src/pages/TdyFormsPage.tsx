import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Building2, CalendarDays, FileBadge, Plane, RotateCcw, Save, SlidersHorizontal, Trash2, UserRound, Users } from 'lucide-react';
import type { AppSettings, Person, Template } from '../types/models';
import { exportHtmlItemsToPdf } from '../utils/exporters';
import { findPersonByBdNo, toBanglaRank, toBanglaTrade, toEnglishRank, toEnglishTrade } from '../utils/airmenDatabase';
import { BANGLA_MONTHS_SHORT } from '../utils/placeholderEngine';
import { transliterateToBangla } from '../utils/bengaliPhonetic';

export type TdyView = 'offr' | 'airmen' | 'prottoyon';

interface Props {
  view: TdyView;
  personnel: Person[];
  settings: AppSettings;
  onNotify: (kind: 'success' | 'error' | 'info', message: string) => void;
  registerExportTrigger?: (fn: ((kind: 'pdf' | 'print') => void) | null) => void;
  onExportingChange?: (kind: 'pdf' | null) => void;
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

function strikeOptions(options: string[], selected: string): string {
  return options
    .map((o) => (o === selected ? `<strong>${esc(o)}</strong>` : `<span style="text-decoration:line-through">${esc(o)}</span>`))
    .join('/');
}

function offrHtml(f: Fields): string {
  const row = (n: number, label: string, value: string) =>
    `<tr><td style="width:8mm;vertical-align:top;padding:2.2mm 0">${n}.</td>` +
    `<td style="width:62mm;vertical-align:top;padding:2.2mm 0">${label}</td>` +
    `<td style="width:6mm;vertical-align:top;padding:2.2mm 0">:</td>` +
    `<td style="vertical-align:top;padding:2.2mm 0">${b(value)}</td></tr>`;
  const moveLabel = `Will back from ${strikeOptions(['Posting', 'att', 'tdy'], f.moveType)} to`;
  const sig = (label: string, v: string) =>
    `<div style="display:flex;align-items:flex-end;margin-top:3mm"><span style="width:28mm;flex:none">${label}</span><span style="flex:1;border-bottom:1px dotted #000;text-align:center;font-weight:bold">${esc(v) || '&nbsp;'}</span></div>`;
  return `
  <div style="font-family:Arial,sans-serif;font-size:12pt;color:#000">
    <div style="text-align:center">CONFIDENTIAL</div>
    <div style="text-align:right;margin-top:8mm">BAF Form-20201<br/>(Revised 1997)</div>
    <div style="text-align:center;font-weight:bold;font-size:14pt;text-decoration:underline;margin:6mm 0 8mm">MOVEMENT FORM : BAF OFFICERS</div>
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
    <div style="margin-left:52%;margin-top:14mm">
      ${sig('Signature', '')}${sig('Name', f.signerName)}${sig('Rank', f.signerRank)}${sig('Appointment', f.signerAppt)}
    </div>
    <div style="margin-top:10mm;line-height:2">
      Unit: ${b(f.unit)}<br/>Base: ${esc(f.base)}<br/>Act: ${b(f.act)}<br/>
      Air Secy's Br<br/>${esc(f.base)}<br/>File Copy
    </div>
    <div style="text-align:center;margin-top:22mm">CONFIDENTIAL</div>
  </div>`;
}

interface AirmenRow { bdNo: string; rank: string; name: string; trade: string; remarks: string }

function airmenHtml(rawF: Fields, rows: AirmenRow[]): string {
  const f: Fields = {
    ...rawF,
    category: ['বিমানসেনাকে', 'বিমানসেনাদেরকে'].includes(rawF.category) ? rawF.category : 'বিমানসেনাকে',
    purpose: ["অস্থায়ী ডিউটি'তে", 'ডিটাচমেন্ট', 'পোস্টিং'].includes(rawF.purpose) ? rawF.purpose : "অস্থায়ী ডিউটি'তে",
    authority: !rawF.authority || rawF.authority === 'AOC' ? 'OC 155 UASU BAF' : rawF.authority,
    copy1: rawF.copy1 || 'বিএএফ রেকর্ড অফিস',
    copy2: rawF.copy2 || 'বাবিবা জহরুল হক',
    copy3: rawF.copy3 || 'ফাইল কপি',
  };
  const totalRows = Math.max(14, rows.length);
  const emptyCount = totalRows - rows.length;
  const cell = 'border-left:1px solid #000;border-bottom:1px solid #000;padding:1.4mm 2mm;vertical-align:middle;height:6.5mm';
  const remarksCell =
    `<td rowspan="${totalRows}" style="${cell};text-align:center;vertical-align:top;padding-top:2mm;font-weight:bold">${esc(f.remarks || '')}</td>`;
  const bodyRows = rows
    .map(
      (r, i) =>
        `<tr style="font-weight:bold"><td style="${cell};border-left:none;text-align:center">${esc(r.bdNo)}</td>` +
        `<td style="${cell};text-align:center">${esc(r.rank)}</td>` +
        `<td style="${cell}">${esc(r.name)}</td>` +
        `<td style="${cell};text-align:center">${esc(r.trade)}</td>` +
        (i === 0 ? remarksCell : '') +
        `</tr>`,
    )
    .join('');
  const emptyRows = Array.from({ length: emptyCount }, (_, i) =>
    `<tr>${`<td style="${cell};border-left:none"></td><td style="${cell}"></td><td style="${cell}"></td><td style="${cell}"></td>`}` +
    (rows.length === 0 && i === 0 ? remarksCell : '') +
    `</tr>`,
  ).join('');
  const zLine =
    emptyCount > 0
      ? `<svg style="position:absolute;left:16%;top:${((rows.length + 1) / (totalRows + 1)) * 100}%;width:56%;height:${(emptyCount / (totalRows + 1)) * 100}%;pointer-events:none" viewBox="0 0 100 100" preserveAspectRatio="none"><polyline points="2,3 58,3 58,97 98,97" fill="none" stroke="#000" stroke-width="1.1"/></svg>`
      : '';
  const para = 'text-align:justify;line-height:1.95';
  const line = (v: string, w: string) =>
    `<span style="display:inline-block;border-bottom:1px solid #000;min-width:${w};text-align:center;font-weight:bold;padding:0 3mm">${esc(v) || '&nbsp;'}</span>`;
  const monthYear = f.formDate
    ? new Date(`${f.formDate}T00:00:00`).toLocaleDateString('en-GB', { month: 'short', year: '2-digit' })
    : '';
  const arrivalText = [fmtDate(f.arrival), f.arrivalTime ? `(${f.arrivalTime})` : ''].filter(Boolean).join(' ');
  return `
  <div style="font-family:'Noto Serif Bengali','Tiro Bangla',serif;font-size:12.5pt;color:#000">
    <div style="text-align:right">বি এ এফ ফরম-১০১৪৪<br/>(সংশোধিত)</div>
    <div style="text-align:center;font-size:18pt;font-weight:bold;margin:5mm 0 7mm">বাংলাদেশ বিমান বাহিনী ভ্রমণ নির্দেশনামা</div>
    <div>যাহাকে প্রযোজ্য</div>
    <p style="${para};text-indent:14mm;margin:3mm 0">বাংলাদেশ বিমান বাহিনী নিম্নলিখিত ${strikeOptions(['বিমানসেনাকে', 'বিমানসেনাদেরকে'], f.category)} ${strikeOptions(["অস্থায়ী ডিউটি'তে", 'ডিটাচমেন্ট', 'পোস্টিং'], f.purpose)}-এ প্রস্থান করিতে নির্দেশ দেওয়া হইল।</p>
    <div style="display:flex;align-items:flex-end;gap:3mm;margin-top:5mm"><span style="flex:none">অধিকার পত্র</span><span style="flex:1;border-bottom:1px solid #000;text-align:center;font-weight:bold">${esc(f.authority) || '&nbsp;'}</span><span style="flex:none">তারিখ</span><span style="border-bottom:1px solid #000;min-width:34mm;text-align:center;font-weight:bold">${esc(fmtDate(f.authDate)) || '&nbsp;'}</span></div>
    <p style="${para};margin:4mm 0">এই ভ্রমণ কম খরচে ত্বরান্বিত করার নিমিত্তে প্রয়োজনীয় তথ্যাবলী ও অন্যান্য সুযোগ-সুবিধা প্রদানের জন্য অনুরোধ করা যাইতেছে।</p>
    <div style="display:flex;justify-content:space-between;align-items:flex-end;margin-top:6mm">
      <div>তারিখ${line(monthYear, '30mm')}</div>
      <div style="line-height:1.65;width:78mm">
        <div style="display:flex;align-items:flex-end;gap:3mm"><span style="flex:none">দস্তখত</span><span style="flex:1;border-bottom:1px solid #000">&nbsp;</span></div>
        <div style="margin-left:16mm;font-weight:bold">${esc(f.signerName)}<br/>${esc(f.signerRank)}<br/>${esc(f.signerAppt)}</div>
        <div style="display:flex;align-items:flex-end;gap:3mm"><span style="flex:1;border-bottom:1px solid #000;text-align:center;font-weight:bold;margin-left:16mm">${esc(f.signerUnit) || '&nbsp;'}</span><span style="flex:none">ঘাঁটি/ইউনিট</span></div>
      </div>
    </div>
    <div style="position:relative;margin-top:5mm">
      <table style="width:100%;border-collapse:collapse;border:1px solid #000">
        <tr style="font-weight:bold;text-align:center">
          <th style="${cell};border-left:none;width:16%">সার্ভিস নং</th>
          <th style="${cell};width:17%">পদ মর্যাদা</th>
          <th style="${cell};width:34%">নাম</th>
          <th style="${cell};width:16%">পেশা</th>
          <th style="${cell};width:17%">মন্তব্য</th>
        </tr>
        ${bodyRows}${emptyRows}
      </table>
      ${zLine}
    </div>
    <div style="line-height:2.2;margin-top:5mm">
      <div style="display:flex;align-items:flex-end;gap:3mm"><span style="flex:none">রওয়ানা হইবার তারিখ</span><span style="flex:1;border-bottom:1px solid #000;text-align:center;font-weight:bold">${esc(fmtDate(f.departure)) || '&nbsp;'}</span><span style="flex:none">পৌছিবার তারিখ</span><span style="flex:1;border-bottom:1px solid #000;text-align:center;font-weight:bold">${esc(arrivalText) || '&nbsp;'}</span></div>
      <div style="display:flex;align-items:flex-end;gap:3mm"><span style="flex:none">গন্তব্যস্থান (ঘাঁটি/ইউনিট)</span><span style="flex:1;border-bottom:1px solid #000;text-align:center;font-weight:bold">${esc(f.destination) || '&nbsp;'}</span></div>
      <div style="display:flex;align-items:flex-end;gap:3mm"><span style="flex:none">ভ্রমণ পদ্ধতি/মাধ্যম</span><span style="flex:1;border-bottom:1px solid #000;text-align:center;font-weight:bold">${esc(f.mode) || '&nbsp;'}</span></div>
    </div>
    <div style="margin-top:5mm;line-height:2">
      <span style="display:inline-block;width:40mm">প্রতিলিপি প্রাপকঃ</span>(১)&nbsp;&nbsp;<strong>${esc(f.copy1)}</strong><br/>
      <span style="display:inline-block;width:40mm"></span>(২)&nbsp;&nbsp;<strong>${esc(f.copy2)}</strong><br/>
      <span style="display:inline-block;width:40mm"></span>(৩)&nbsp;&nbsp;<strong>${esc(f.copy3)}</strong>
    </div>
    <div style="font-weight:bold;font-size:14pt;margin-top:6mm">অন্যান্য নির্দেশঃ</div>
    <p style="${para};text-indent:12mm;margin:2mm 0">প্রতিলিপি রেকর্ড অফিস ও গ্রহীতা ঘাঁটি/ইউনিটে পাঠাইতে হইবে।</p>
    <p style="${para};text-indent:12mm;margin:2mm 0">ভ্রমণ আরম্ভ করিবার পূর্বে বাহককে অবশ্যই ঘাঁটি/ইউনিট ওয়ারেন্ট অফিসার ফ্লাইট হইতে এল আর সি, সংগ্রহ করিতে হইবে এবং গন্তব্যস্থানে পৌছিবার পর ফরমখানি অর্ডালি রুমে হস্তান্তর করিতে হইবে।</p>
    <div style="font-size:9pt;margin-top:10mm">বিএএফ প্রেস-এ-৩৭১৬-৩,০০০ প্যাড-০৯-১২-২০১৩</div>
  </div>`;
}

function prottoyonHtml(f: Fields): string {
  const days = dayCount(f.from, f.to);
  const para = 'text-align:justify;line-height:2.05';
  const sigLine = (label: string, v: string) =>
    `<div style="display:flex;align-items:flex-end"><span style="width:16mm;flex:none">${label}</span><span style="flex:1;border-bottom:1px dotted #000;text-align:center;font-weight:bold">${esc(v) || '&nbsp;'}</span></div>`;
  const sigBlock = (name: string, rank: string) => `
    <div style="margin-left:55%;line-height:2;margin-top:6mm">
      ${sigLine('স্বাক্ষরঃ', '')}${sigLine('নামঃ', name)}${sigLine('পদবীঃ', rank)}
    </div>`;
  const rationClause = f.rationId.trim()
    ? ` আমি অস্থায়ী কর্তব্যে নিয়োজিত সময়কালের জন্য স্বল্পমূল্যে শুকনা রেশন উত্তোলন করেছি যাহার আইভি নং${dots(f.rationId, 40)}।`
    : '';
  return `
  <div style="font-family:'Noto Serif Bengali','Tiro Bangla',serif;font-size:12.5pt;color:#000">
    <div style="text-align:center;font-size:16pt;font-weight:bold">প্রত্যয়ন পত্র</div>
    <div style="text-align:center;margin-bottom:8mm">(অস্থায়ী কর্তব্যের জন্য)</div>
    <p style="${para};margin:0">১।&nbsp;&nbsp;আমি বিডি/${dots(bn(f.bdNo), 26)}পদবীঃ${dots(f.rank, 26)}নামঃ${dots(f.name, 38)}ট্রেডঃ${dots(f.trade, 32)}${strikeOptions(['উইং', 'ফ্লাইট', 'ইউনিট'], f.wingType || 'ইউনিট')}${dots(f.wingUnit, 32)}${esc(f.base)} এই মর্মে প্রত্যয়ন করিতেছি যে, আমি গত${dots(fmtDateBn(f.from), 34)}হইতে${dots(fmtDateBn(f.to), 34)}পর্যন্ত${dots(days ? `${bn(days)} দিন` : '', 22)}অস্থায়ী কর্তব্যে নিয়োজিত ছিলাম। অস্থায়ী কর্তব্যে নিয়োজিত থাকা কালীন সময়ে আমাকে সরকারী ভাবে কোন প্রকার আহার/ বাসস্থান/অভ্যন্তরীণ যাতায়াত সুবিধা প্রদান করা হয়নি এবং উক্ত সময়কালের সমস্ত খরচ নিজে বহন করেছি।${rationClause} উক্ত কর্তব্যকালীন সময়ে আমি কোন প্রকার ছুটি উপভোগ করি নাই এবং সরকারী ছুটির দিনেও কর্তব্য পালন করেছি। আমি ইতিপূর্বে এই কর্তব্যের ভ্রমন/দৈনিক ভাতার বিলটি পূর্বে দাবী করি নাই এবং কোন প্রকার সরকারী আর্থিক সুবিধাদিও গ্রহণ করি নাই।</p>
    ${sigBlock(f.signerName || f.name, f.signerRank || f.rank)}
    <p style="${para};margin-top:10mm">২।&nbsp;&nbsp;ক্যাম্প ইনচার্জ /Adjt (Unit/Wing)/ JCOIC SECTION এর মন্তব্যঃ&nbsp;&nbsp;&nbsp;বিমানসেনা এ উল্লেখিত স্থানে অস্থায়ী কর্তব্য পালন করেছেন এবং উক্ত সময়ে উক্ত বিমানসেনাকে কোন প্রকার ছুটি প্রদান করা হয়নি।</p>
    ${sigBlock('', '')}
    <p style="${para};margin-top:10mm">৩।&nbsp;&nbsp;অধিনায়ক/ভারপ্রাপ্ত কর্মকর্তা স্কোয়াড্রন/ফ্লাইট এর মন্তব্যঃ&nbsp;&nbsp;&nbsp;বিমানসেনার উপস্থাপিত তথ্যাদি সঠিক বলে প্রতীয়মান।</p>
    ${sigBlock('', '')}
    <div style="border-top:1px dotted #000;margin-top:12mm;padding-top:4mm">
      হিসাব রক্ষণ বহর কর্তৃক পূরণীয়ঃ&nbsp;&nbsp;&nbsp;বিমানসেনার উল্লেখিত সময়কালের MLR কর্তন করা হয়েছে।
    </div>
    ${sigBlock('', '')}
  </div>`;
}

const inputCls =
  'w-full px-3 py-2 rounded-lg bg-slate-900/70 border border-slate-700 text-sm text-slate-100 focus:outline-none focus:border-emerald-500';
const labelCls = 'block text-[11px] font-semibold tracking-wide text-slate-400 mb-1 uppercase';

function Field(props: {
  label: string; value: string; onChange: (v: string) => void; type?: string;
}) {
  return (
    <label className="block">
      <span className={labelCls}>{props.label}</span>
      <input
        type={props.type || 'text'}
        value={props.value}
        onChange={(e) => props.onChange(e.target.value)}
        className={inputCls}
      />
    </label>
  );
}

const TABS: Record<TdyView, { id: string; title: string; icon: React.ReactNode }[]> = {
  offr: [
    { id: 'applicant', title: 'Applicant Info', icon: <UserRound className="w-4 h-4" /> },
    { id: 'movement', title: 'Movement & Auth', icon: <Plane className="w-4 h-4" /> },
    { id: 'signatory', title: 'Unit & Signatory', icon: <Building2 className="w-4 h-4" /> },
  ],
  airmen: [
    { id: 'personnel', title: 'Personnel', icon: <Users className="w-4 h-4" /> },
    { id: 'authority', title: 'Authority & Signatory', icon: <FileBadge className="w-4 h-4" /> },
    { id: 'journey', title: 'Journey', icon: <Plane className="w-4 h-4" /> },
  ],
  prottoyon: [
    { id: 'applicant', title: 'Applicant Info', icon: <UserRound className="w-4 h-4" /> },
    { id: 'duty', title: 'Duty Period', icon: <CalendarDays className="w-4 h-4" /> },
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
  const [marginMm, setMarginMm] = useState<number>(() => {
    const v = Number(localStorage.getItem('officemate-tdy-margin-mm'));
    return [10, 15, 20].includes(v) ? v : 15;
  });
  const previewWrapRef = useRef<HTMLDivElement>(null);
  const [previewScale, setPreviewScale] = useState(1);

  useEffect(() => {
    try {
      localStorage.setItem('officemate-tdy-draft-airmen-rows-v1', JSON.stringify(rows));
    } catch { /* ignore */ }
  }, [rows]);

  useEffect(() => {
    const el = previewWrapRef.current;
    if (!el) return;
    const update = () => setPreviewScale(Math.min(1, (el.clientWidth - 16) / 794));
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);


  const html =
    view === 'offr' ? offrHtml(offr.fields)
    : view === 'airmen' ? airmenHtml(airmen.fields, rows)
    : prottoyonHtml(prottoyon.fields);

  const title =
    view === 'offr' ? 'Movement Form - Offr'
    : view === 'airmen' ? 'Movement Form - Airmen/MODC'
    : 'প্রত্যয়ন পত্র';

  const blankCount = useMemo(() => {
    const count = (f: Fields, keys: string[]) => keys.filter((k) => !f[k]?.trim()).length;
    if (view === 'offr')
      return count(offr.fields, ['personLine','backTo','reportTo','departure','auth','warrant','conveyance','reception','remarks','unit','base','act','signerName','signerRank','signerAppt']);
    if (view === 'airmen')
      return count(airmen.fields, ['authority','authDate','formDate','signerName','signerRank','signerAppt','signerUnit','departure','arrival','destination','mode']) + (rows.length === 0 ? 1 : 0);
    return count(prottoyon.fields, ['bdNo','rank','name','trade','wingUnit','base','from','to']);
  }, [view, offr.fields, airmen.fields, prottoyon.fields, rows]);

  const handlePdf = async () => {
    onExportingChange?.('pdf');
    try {
      const template = {
        pageSettings: {
          size: 'A4',
          margins: { top: marginMm, right: marginMm, bottom: marginMm, left: marginMm },
          fontFamily: 'Arial', fontSize: 12, lineHeight: 1.4,
          headerText: '', footerText: '', showSignatureBlock: false, showCountersigned: false,
        },
      } as unknown as Template;
      const stamp = new Date().toISOString().slice(0, 10);
      await exportHtmlItemsToPdf(template, [html], `${title.replace(/\s+/g, '-')}-${stamp}.pdf`);
      onNotify('success', `${title} PDF Downloads-এ save হয়েছে।`);
    } catch {
      onNotify('error', 'PDF তৈরি করা যায়নি, আবার চেষ্টা করো।');
    } finally {
      onExportingChange?.(null);
    }
  };

  const handlePrint = () => {
    const w = window.open('', '_blank');
    if (!w) {
      onNotify('info', 'Print window খোলা যায়নি — PDF export ব্যবহার করো।');
      return;
    }
    w.document.write(
      `<!doctype html><html><head><title>${esc(title)}</title><style>@page{size:A4;margin:${marginMm}mm}body{margin:0}</style></head><body>${html}</body></html>`,
    );
    w.document.close();
    w.focus();
    w.print();
  };

  useEffect(() => {
    registerExportTrigger?.((kind) => {
      if (kind === 'pdf') void handlePdf();
      else handlePrint();
    });
    return () => registerExportTrigger?.(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [html, marginMm, title]);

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
          <Field label="BD No" value={offr.fields.bdNo} onChange={(v) => {
            const p = matchPerson(v);
            offr.setFields((f) => ({ ...f, bdNo: v, ...(p ? { personLine: `${toEnglishRank(p.rank, settings.ranks, settings.ranksBn)} ${p.name} (BD/${p.bd_no}), ${toEnglishTrade(p.trade, settings.trades, settings.tradesBn)}` } : {}) }));
          }} />
          <Field label="1. Rank, Name, Svc No & Br" value={offr.fields.personLine} onChange={(v) => offr.set('personLine', v)} />
          <label className="block">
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
          <div className="grid grid-cols-2 gap-2">
            <Field label="4. Departure Date" type="date" value={offr.fields.departure} onChange={(v) => offr.set('departure', v)} />
            <Field label="Time" value={offr.fields.departureTime} onChange={(v) => offr.set('departureTime', v)} />
          </div>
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
          <Field label="Signer Name" value={offr.fields.signerName} onChange={(v) => offr.set('signerName', v)} />
          <Field label="Signer Rank" value={offr.fields.signerRank} onChange={(v) => offr.set('signerRank', v)} />
          <Field label="Signer Appointment" value={offr.fields.signerAppt} onChange={(v) => offr.set('signerAppt', v)} />
        </>
      );
    }
    if (view === 'airmen') {
      if (activeTab === 'personnel') return (
        <>
          <button type="button" className="px-3 py-2 rounded-lg bg-emerald-500/15 border border-emerald-500/50 text-emerald-300 text-sm font-semibold"
            onClick={() => setRows((r) => [...r, { bdNo: '', rank: '', name: '', trade: '', remarks: '' }])}>
            + Airman/MODC যোগ করো
          </button>
          {rows.map((r, i) => (
            <div key={i} className="flex items-center gap-2 text-sm text-slate-200 rounded-lg border border-slate-800 px-3 py-2">
              <input className="w-24 px-2 py-1 rounded bg-slate-900 border border-slate-700 text-xs" placeholder="BD No"
                value={r.bdNo}
                onChange={(e) => {
                  const v = e.target.value; const p = matchPerson(v);
                  setRows((all) => all.map((x, j) => j === i ? { ...x, bdNo: v, ...(p ? { rank: toEnglishRank(p.rank, settings.ranks, settings.ranksBn), name: p.name, trade: toEnglishTrade(p.trade, settings.trades, settings.tradesBn) } : {}) } : x));
                }} />
              <span className="flex-1 truncate">{r.rank} {r.name}{r.trade ? ` · ${r.trade}` : ''}</span>
              <button type="button" aria-label="Remove person" className="text-slate-400 hover:text-red-400"
                onClick={() => setRows((all) => all.filter((_, j) => j !== i))}>
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
          <label className="block">
            <span className={labelCls}>কারা যাবে</span>
            <select className={inputCls} value={airmen.fields.category} onChange={(e) => airmen.set('category', e.target.value)}>
              <option>বিমানসেনাকে</option><option>বিমানসেনাদেরকে</option>
            </select>
          </label>
          <label className="block">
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
          <div className="grid grid-cols-2 gap-2">
            <Field label="অধিকার পত্রের তারিখ" type="date" value={airmen.fields.authDate} onChange={(v) => airmen.set('authDate', v)} />
            <Field label="তারিখ" type="date" value={airmen.fields.formDate} onChange={(v) => airmen.set('formDate', v)} />
          </div>
          <Field label="স্বাক্ষরকারী নাম" value={airmen.fields.signerName} onChange={(v) => airmen.set('signerName', v)} />
          <Field label="স্বাক্ষরকারী পদবী" value={airmen.fields.signerRank} onChange={(v) => airmen.set('signerRank', v)} />
          <Field label="স্বাক্ষরকারী Appointment" value={airmen.fields.signerAppt} onChange={(v) => airmen.set('signerAppt', v)} />
          <Field label="ঘাঁটি/ইউনিট" value={airmen.fields.signerUnit} onChange={(v) => airmen.set('signerUnit', v)} />
        </>
      );
      return (
        <>
          <div className="grid grid-cols-2 gap-2">
            <Field label="রওয়ানা হইবার তারিখ" type="date" value={airmen.fields.departure} onChange={(v) => airmen.set('departure', v)} />
            <Field label="পৌছিবার তারিখ" type="date" value={airmen.fields.arrival} onChange={(v) => airmen.set('arrival', v)} />
          </div>
          <Field label="পৌছিবার সময় (যেমন 1300 Hrs)" value={airmen.fields.arrivalTime || ''} onChange={(v) => airmen.set('arrivalTime', v)} />
          <Field label="গন্তব্যস্থান (ঘাঁটি/ইউনিট)" value={airmen.fields.destination} onChange={(v) => airmen.set('destination', v)} />
          <Field label="ভ্রমণ পদ্ধতি/মাধ্যম" value={airmen.fields.mode} onChange={(v) => airmen.set('mode', v)} />
          <Field label="মন্তব্য" value={airmen.fields.remarks || ''} onChange={(v) => airmen.set('remarks', v)} />
          <Field label="প্রতিলিপি প্রাপক (১)" value={airmen.fields.copy1 || ''} onChange={(v) => airmen.set('copy1', v)} />
          <Field label="প্রতিলিপি প্রাপক (২)" value={airmen.fields.copy2 || ''} onChange={(v) => airmen.set('copy2', v)} />
          <Field label="প্রতিলিপি প্রাপক (৩)" value={airmen.fields.copy3 || ''} onChange={(v) => airmen.set('copy3', v)} />
        </>
      );
    }
    if (activeTab === 'applicant') return (
      <>
        <Field label="বিডি নং" value={prottoyon.fields.bdNo} onChange={(v) => {
          const p = matchPerson(v);
          prottoyon.setFields((f) => ({ ...f, bdNo: v, ...(p ? {
            rank: toBanglaRank(p.rank, settings.ranks, settings.ranksBn),
            name: bnName(p),
            trade: toBanglaTrade(p.trade, settings.trades, settings.tradesBn),
            wingUnit: bnUnit(p),
            signerName: bnName(p),
            signerRank: toEnglishRank(p.rank, settings.ranks, settings.ranksBn),
          } : {}) }));
        }} />
        <Field label="পদবী" value={prottoyon.fields.rank} onChange={(v) => prottoyon.set('rank', v)} />
        <Field label="নাম" value={prottoyon.fields.name} onChange={(v) => prottoyon.set('name', v)} />
        <Field label="ট্রেড" value={prottoyon.fields.trade} onChange={(v) => prottoyon.set('trade', v)} />
        <label className="block">
          <span className={labelCls}>উইং / ফ্লাইট / ইউনিট (tick)</span>
          <select className={inputCls} value={prottoyon.fields.wingType || 'ইউনিট'} onChange={(e) => prottoyon.set('wingType', e.target.value)}>
            <option value="উইং">উইং</option>
            <option value="ফ্লাইট">ফ্লাইট</option>
            <option value="ইউনিট">ইউনিট</option>
          </select>
        </label>
        <Field label="উইং/ফ্লাইট/ইউনিট" value={prottoyon.fields.wingUnit} onChange={(v) => prottoyon.set('wingUnit', v)} />
        <Field label="ঘাঁটি" value={prottoyon.fields.base} onChange={(v) => prottoyon.set('base', v)} />
      </>
    );
    return (
      <>
        <div className="grid grid-cols-2 gap-2">
          <Field label="হইতে" type="date" value={prottoyon.fields.from} onChange={(v) => prottoyon.set('from', v)} />
          <Field label="পর্যন্ত" type="date" value={prottoyon.fields.to} onChange={(v) => prottoyon.set('to', v)} />
        </div>
        <p className="text-sm text-emerald-300">মোট: {bn(dayCount(prottoyon.fields.from, prottoyon.fields.to))} দিন</p>
        <Field label="শুকনা রেশন আইভি নং" value={prottoyon.fields.rationId} onChange={(v) => prottoyon.set('rationId', v)} />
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
              return (
                <button
                  key={tab.id}
                  type="button"
                  aria-expanded={isActive}
                  onClick={() => {
                    if (formExpanded && activeTab === tab.id) setFormExpanded(false);
                    else { setActiveTab(tab.id); setFormExpanded(true); }
                  }}
                  className={`px-3 py-2.5 rounded-lg border text-left transition-colors flex items-center gap-2 whitespace-nowrap shrink-0 lg:min-w-0 ${
                    isActive
                      ? 'bg-emerald-500/15 border-emerald-500/60 text-white'
                      : 'bg-[#111C31] border-slate-800 text-slate-300 hover:border-slate-700 hover:text-white'
                  }`}
                >
                  <span className={isActive ? 'text-emerald-400' : 'text-emerald-400/80'}>{tab.icon}</span>
                  <span className="text-xs sm:text-sm font-semibold truncate">{tab.title}</span>
                </button>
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
              <span className="text-[11px] text-slate-500 flex items-center gap-1 shrink-0">
                <Save className="w-3 h-3" /> Draft auto-save ({settings.defaultUnit})
              </span>
            </div>
            <div className="grid gap-2.5 sm:grid-cols-2">{tabContent()}</div>
          </div>
        ) : null}
      </div>

      {/* A4 Preview */}
      <div className="bg-[#080E1B] border border-slate-800 rounded-xl overflow-hidden flex flex-col">
        <div className="bg-[#0C1526] px-2.5 sm:px-3.5 py-1.5 border-b border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0 text-[11px] sm:text-xs">
            <span className="font-semibold text-white whitespace-nowrap">A4 Preview</span>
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
          <div className="border-b border-slate-800 bg-[#0F1A2E] px-3 sm:px-4 py-2.5 flex items-end gap-3 text-xs">
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Margin (mm)</label>
              <select
                value={marginMm}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setMarginMm(v);
                  localStorage.setItem('officemate-tdy-margin-mm', String(v));
                }}
                className="px-2.5 py-1.5 bg-[#111C31] text-white border border-slate-700 rounded-lg focus:outline-none focus:ring-1 focus:ring-emerald-500"
              >
                <option value={10}>10</option><option value={15}>15</option><option value={20}>20</option>
              </select>
            </div>
            <p className="text-[11px] text-slate-500 pb-1.5">A4 · PDF export উপরের Export button থেকে</p>
          </div>
        ) : null}

        <div ref={previewWrapRef} className="w-full overflow-auto p-1 sm:p-2.5">
          <div className="w-full flex flex-col items-center">
            <div style={{ width: `${794 * previewScale}px`, height: `${1123 * previewScale}px`, overflow: 'hidden' }}>
              <div
                className="bg-white text-black shadow-xl"
                style={{
                  width: '210mm', minHeight: '297mm', padding: `${marginMm}mm`,
                  transform: `scale(${previewScale})`, transformOrigin: 'top left',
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
