import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Download, FileBadge, Plane, Printer, Save, Trash2, UserPlus } from 'lucide-react';
import type { AppSettings, Person, Template } from '../types/models';
import { exportHtmlItemsToPdf } from '../utils/exporters';

export type TdyView = 'register' | 'offr' | 'airmen' | 'prottoyon';

interface Props {
  view: TdyView;
  personnel: Person[];
  settings: AppSettings;
  onNotify: (kind: 'success' | 'error' | 'info', message: string) => void;
}

const bn = (v: string | number) => String(v).replace(/[0-9]/g, (d) => '০১২৩৪৫৬৭৮৯'[Number(d)]);
const esc = (v: string) =>
  v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const dots = (v: string, min = 18) =>
  `<span style="border-bottom:1px dotted #000;padding:0 4px;display:inline-block;min-width:${min}mm;text-align:center">${esc(v) || '&nbsp;'}</span>`;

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
  const months = ['জানুয়ারি','ফেব্রুয়ারি','মার্চ','এপ্রিল','মে','জুন','জুলাই','আগস্ট','সেপ্টেম্বর','অক্টোবর','নভেম্বর','ডিসেম্বর'];
  return `${bn(d.getDate())} ${months[d.getMonth()]} ${bn(d.getFullYear())}`;
}
function dayCount(from: string, to: string): number {
  if (!from || !to) return 0;
  const a = new Date(`${from}T00:00:00`).getTime();
  const b = new Date(`${to}T00:00:00`).getTime();
  if (Number.isNaN(a) || Number.isNaN(b) || b < a) return 0;
  return Math.round((b - a) / 86400000) + 1;
}

interface RegisterEntry {
  id: string;
  kind: string;
  person: string;
  bdNo: string;
  destination: string;
  from: string;
  to: string;
  createdAt: string;
}

const REGISTER_KEY = 'officemate-tdy-register-v1';
function loadRegister(): RegisterEntry[] {
  try {
    return JSON.parse(localStorage.getItem(REGISTER_KEY) || '[]') as RegisterEntry[];
  } catch {
    return [];
  }
}

type Fields = Record<string, string>;

const OFFR_DEFAULTS: Fields = {
  personLine: '', moveType: 'tdy', backTo: '', reportTo: '', departure: '', departureTime: '',
  auth: 'Awaiting', warrant: 'N/A', conveyance: 'As per PR(P)', reception: '', remarks: 'RTU from Tdy',
  unit: '', base: '', act: '', signerName: '', signerRank: '', signerAppt: '',
};
const AIRMEN_DEFAULTS: Fields = {
  category: 'বিমানসেনাকে', purpose: 'অস্থায়ী কর্তব্য', authority: 'AOC', authDate: '', formDate: '',
  signerName: '', signerRank: '', signerAppt: '', signerUnit: '',
  departure: '', arrival: '', destination: '', mode: 'By Road',
};
const PROTTOYON_DEFAULTS: Fields = {
  bdNo: '', rank: '', name: '', trade: '', wingUnit: '', base: 'বি বা ঘাঁটি জহুরুল হক',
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
    .map((o) => (o === selected ? esc(o) : `<span style="text-decoration:line-through">${esc(o)}</span>`))
    .join('/');
}

function offrHtml(f: Fields): string {
  const row = (n: number, label: string, value: string) =>
    `<tr><td style="width:8mm;vertical-align:top;padding:2.2mm 0">${n}.</td>` +
    `<td style="width:62mm;vertical-align:top;padding:2.2mm 0">${label}</td>` +
    `<td style="width:6mm;vertical-align:top;padding:2.2mm 0">:</td>` +
    `<td style="vertical-align:top;padding:2.2mm 0">${esc(value)}</td></tr>`;
  const moveLabel = `Will back from ${strikeOptions(['Posting', 'att', 'tdy'], f.moveType)} to`;
  const sig = (label: string, v: string) =>
    `<div style="margin-top:3mm">${label}${dots(v, 45)}</div>`;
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
    <div style="margin-left:55%;margin-top:14mm">
      ${sig('Signature', '')}${sig('Name', f.signerName)}${sig('Rank', f.signerRank)}${sig('Appointment', f.signerAppt)}
    </div>
    <div style="margin-top:10mm;line-height:2">
      Unit: ${esc(f.unit)}<br/>Base: ${esc(f.base)}<br/>Act: ${esc(f.act)}<br/>
      Air Secy's Br<br/>${esc(f.base)}<br/>File Copy
    </div>
    <div style="text-align:center;margin-top:22mm">CONFIDENTIAL</div>
  </div>`;
}

interface AirmenRow { bdNo: string; rank: string; name: string; trade: string; remarks: string }

function airmenHtml(f: Fields, rows: AirmenRow[]): string {
  const totalRows = Math.max(12, rows.length);
  const emptyCount = totalRows - rows.length;
  const cell = 'border-left:1px solid #000;border-bottom:1px solid #000;padding:1.6mm 2mm;vertical-align:middle';
  const bodyRows = rows
    .map(
      (r) =>
        `<tr><td style="${cell};border-left:none;text-align:center">${esc(r.bdNo)}</td>` +
        `<td style="${cell};text-align:center">${esc(r.rank)}</td>` +
        `<td style="${cell}">${esc(r.name)}</td>` +
        `<td style="${cell};text-align:center">${esc(r.trade)}</td>` +
        `<td style="${cell};text-align:center">${esc(r.remarks)}</td></tr>`,
    )
    .join('');
  const emptyRows = Array.from({ length: emptyCount }, () =>
    `<tr>${'<td style="' + cell + ';height:7mm"></td>'.repeat(5)}</tr>`,
  ).join('');
  const zLine =
    emptyCount > 0
      ? `<svg style="position:absolute;left:38%;top:0;width:38%;height:100%;pointer-events:none" viewBox="0 0 100 100" preserveAspectRatio="none"><polyline points="2,4 98,4 8,96" fill="none" stroke="#000" stroke-width="0.7"/></svg>`
      : '';
  const para = 'text-align:justify;line-height:1.9';
  return `
  <div style="font-family:'Noto Serif Bengali','Tiro Bangla',serif;font-size:12.5pt;color:#000">
    <div style="text-align:right">বিএএফ ফরম-১০১৪৪<br/>(সংশোধিত)</div>
    <div style="text-align:center;font-size:17pt;font-weight:bold;margin:4mm 0 6mm">বাংলাদেশ বিমান বাহিনী ভ্রমণ নির্দেশমালা</div>
    <div>যাহাকে প্রযোজ্য</div>
    <p style="${para};text-indent:12mm;margin:2mm 0">বাংলাদেশ বিমান বাহিনী নিম্নলিখিত ${strikeOptions(['বিমানসেনাকে', 'সেনাদেরকে', 'এমওডিসি (এয়ার)'], f.category)} ${strikeOptions(['অস্থায়ী কর্তব্য', 'ডিটাচমেন্ট', 'পোস্টিং'], f.purpose)}-এ প্রস্থান করিতে নির্দেশ দেওয়া হইল।</p>
    <p style="${para};margin:2mm 0">অধিকার পত্র${dots(f.authority, 30)}তারিখ${dots(fmtDate(f.authDate), 30)}এই ভ্রমণ কম খরচে ত্বরান্বিত করার নিমিত্তে প্রয়োজনীয় তথ্যাবলি ও অন্যান্য সুযোগ-সুবিধা প্রদানের জন্য অনুরোধ করা যাইতেছে।</p>
    <div style="display:flex;justify-content:space-between;align-items:flex-end;margin-top:8mm">
      <div>তারিখ${dots(fmtDate(f.formDate), 28)}</div>
      <div style="text-align:left;line-height:1.7">
        স্বাক্ষর${dots('', 38)}<br/>${esc(f.signerName)}<br/>${esc(f.signerRank)}<br/>${esc(f.signerAppt)}<br/>${dots(f.signerUnit, 38)}ঘাঁটি/ইউনিট
      </div>
    </div>
    <div style="position:relative;margin-top:6mm">
      <table style="width:100%;border-collapse:collapse;border-top:1px solid #000;border-bottom:1px solid #000">
        <tr>
          <th style="${cell};border-left:none;width:17%">সার্ভিস নং</th>
          <th style="${cell};width:19%">পদ মর্যাদা</th>
          <th style="${cell};width:32%">নাম</th>
          <th style="${cell};width:15%">পেশা</th>
          <th style="${cell};width:17%">মন্তব্য</th>
        </tr>
        ${bodyRows}${emptyRows}
      </table>
      ${zLine}
    </div>
    <div style="line-height:2.1;margin-top:6mm">
      রওয়ানা হইবার তারিখ${dots(fmtDate(f.departure), 30)}পৌছিবার তারিখ${dots(fmtDate(f.arrival), 30)}<br/>
      গন্তব্যস্থান (ঘাঁটি/ইউনিট)${dots(f.destination, 70)}<br/>
      ভ্রমণ পদ্ধতি/মাধ্যম${dots(f.mode, 70)}
    </div>
    <div style="margin-top:6mm;line-height:1.9">
      <span style="display:inline-block;width:42mm">প্রতিলিপি প্রাপক :</span>(১)&nbsp;&nbsp;বিএএফ রেকর্ড অফিস<br/>
      <span style="display:inline-block;width:42mm"></span>(২)&nbsp;&nbsp;প্রভোস্ট মার্শাল পরিদপ্তর<br/>
      <span style="display:inline-block;width:42mm"></span>(৩)&nbsp;&nbsp;ফাইল কপি
    </div>
    <div style="font-weight:bold;font-size:14pt;margin-top:8mm">অন্যান্য নির্দেশ</div>
    <p style="${para};text-indent:10mm;margin:2mm 0">প্রতিলিপি রেকর্ড অফিস ও গ্রহিতা ঘাঁটি/ইউনিটে পাঠাইতে হইবে। ভ্রমণ আরম্ভ করিবার পূর্বে বাহককে অবশ্যই ঘাঁটি/ইউনিট এয়ারম্যান্স ফ্লাইট হইতে এলআরসি সংগ্রহ করিতে হইবে এবং গন্তব্যস্থানে পৌছিবার পর ফরমখানি অর্ডালি রুমে হস্তান্তর করিতে হইবে।</p>
  </div>`;
}

function prottoyonHtml(f: Fields): string {
  const days = dayCount(f.from, f.to);
  const para = 'text-align:justify;line-height:2.05';
  const sigBlock = (name: string, rank: string) => `
    <div style="margin-left:58%;line-height:2;margin-top:6mm">
      স্বাক্ষরঃ${dots('', 42)}<br/>নামঃ${dots(name, 42)}<br/>পদবীঃ${dots(rank, 42)}
    </div>`;
  return `
  <div style="font-family:'Noto Serif Bengali','Tiro Bangla',serif;font-size:12.5pt;color:#000">
    <div style="text-align:center;font-size:16pt;font-weight:bold">প্রত্যয়ন পত্র</div>
    <div style="text-align:center;margin-bottom:8mm">(অস্থায়ী কর্তব্যের জন্য)</div>
    <p style="${para};margin:0">১।&nbsp;&nbsp;আমি বিডি/${dots(bn(f.bdNo), 26)}পদবীঃ${dots(f.rank, 26)}নামঃ${dots(f.name, 38)}ট্রেডঃ${dots(f.trade, 32)}উইং/ইউনিট/ঘাঁটি/ফ্লাইট${dots(f.wingUnit, 32)}${esc(f.base)} এই মর্মে প্রত্যয়ন করিতেছি যে, আমি গত${dots(fmtDateBn(f.from), 34)}হইতে${dots(fmtDateBn(f.to), 34)}পর্যন্ত${dots(days ? `${bn(days)} দিন` : '', 22)}অস্থায়ী কর্তব্যে নিয়োজিত ছিলাম। অস্থায়ী কর্তব্যে নিয়োজিত থাকা কালীন সময়ে আমাকে সরকারী ভাবে কোন প্রকার আহার/ বাসস্থান/অভ্যন্তরীণ যাতায়াত সুবিধা প্রদান করা হয়নি এবং উক্ত সময়কালের সমস্ত খরচ নিজে বহন করেছি। আমি অস্থায়ী কর্তব্যে নিয়োজিত সময়কালের জন্য স্বল্পমূল্যে শুকনা রেশন উত্তোলন করেছি যাহার আইডি নং${dots(f.rationId, 40)}। উক্ত কর্তব্যকালীন সময়ে আমি কোন প্রকার ছুটি উপভোগ করি নাই এবং সরকারী ছুটির দিনেও কর্তব্য পালন করেছি। আমি ইতিপূর্বে এই কর্তব্যের ভ্রমন/দৈনিক ভাতার বিলটি পূর্বে দাবী করি নাই এবং কোন প্রকার সরকারী আর্থিক সুবিধাদিও গ্রহণ করি নাই।</p>
    ${sigBlock(f.signerName || f.name, f.signerRank || f.rank)}
    <p style="${para};margin-top:10mm">২।&nbsp;&nbsp;ক্যাম্প ইনচার্জ /Adjt (Unit/Wing)/ JCOIC SECTION এর মন্তব্য/ঃ&nbsp;&nbsp;&nbsp;বিমানসেনা এ উল্লেখিত স্থানে অস্থায়ী কর্তব্য পালন করেছেন এবং উক্ত সময়ে উক্ত বিমানসেনাকে কোন প্রকার ছুটি প্রদান করা হয়নি।</p>
    ${sigBlock('', '')}
    <p style="${para};margin-top:10mm">৩।&nbsp;&nbsp;অধিনায়ক/ভারপ্রাপ্ত কর্মকর্তা স্কোয়াড্রন/ফ্লাইট এর মন্তব্য ঃ&nbsp;&nbsp;&nbsp;বিমানসেনার উপস্থাপিত তথ্যাদি সঠিক বলে প্রতীয়মান।</p>
    ${sigBlock('', '')}
    <div style="border-top:1px dotted #000;margin-top:12mm;padding-top:4mm">
      হিসাব রক্ষণ বহর কর্তৃক পূরণীয় ঃ&nbsp;&nbsp;&nbsp;বিমানসেনার উল্লেখিত সময়কালের MLR কর্তন করা হয়েছে।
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

export const TdyFormsPage: React.FC<Props> = ({ view, personnel, settings, onNotify }) => {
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
  const [register, setRegister] = useState<RegisterEntry[]>(loadRegister);
  const [exporting, setExporting] = useState(false);
  const previewRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      localStorage.setItem('officemate-tdy-draft-airmen-rows-v1', JSON.stringify(rows));
    } catch {
      /* ignore */
    }
  }, [rows]);

  const sortedPersonnel = useMemo(
    () => [...personnel].sort((a, b) => a.bd_no.localeCompare(b.bd_no)),
    [personnel],
  );

  const html =
    view === 'offr'
      ? offrHtml(offr.fields)
      : view === 'airmen'
        ? airmenHtml(airmen.fields, rows)
        : view === 'prottoyon'
          ? prottoyonHtml(prottoyon.fields)
          : '';

  const title =
    view === 'offr'
      ? 'Movement Form - Offr'
      : view === 'airmen'
        ? 'Movement Form - Airmen/MODC'
        : view === 'prottoyon'
          ? 'প্রত্যয়ন পত্র'
          : 'TDY Register';

  const addToRegister = (entry: Omit<RegisterEntry, 'id' | 'createdAt'>) => {
    setRegister((prev) => {
      const next = [
        {
          ...entry,
          id: `tdy_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
          createdAt: new Date().toISOString(),
        },
        ...prev,
      ];
      try {
        localStorage.setItem(REGISTER_KEY, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  };

  const handlePdf = async () => {
    setExporting(true);
    try {
      const template = {
        pageSettings: {
          size: 'A4', margins: { top: 15, right: 15, bottom: 15, left: 15 },
          fontFamily: 'Arial', fontSize: 12, lineHeight: 1.4,
          headerText: '', footerText: '', showSignatureBlock: false, showCountersigned: false,
        },
      } as unknown as Template;
      const stamp = new Date().toISOString().slice(0, 10);
      await exportHtmlItemsToPdf(template, [html], `${title.replace(/\s+/g, '-')}-${stamp}.pdf`);
      if (view === 'offr') {
        addToRegister({ kind: title, person: offr.fields.personLine, bdNo: '', destination: offr.fields.backTo, from: offr.fields.departure, to: '' });
      } else if (view === 'airmen') {
        rows.forEach((r) =>
          addToRegister({ kind: title, person: r.name, bdNo: r.bdNo, destination: airmen.fields.destination, from: airmen.fields.departure, to: airmen.fields.arrival }),
        );
      } else if (view === 'prottoyon') {
        addToRegister({ kind: title, person: prottoyon.fields.name, bdNo: prottoyon.fields.bdNo, destination: prottoyon.fields.wingUnit, from: prottoyon.fields.from, to: prottoyon.fields.to });
      }
      onNotify('success', `${title} PDF Downloads-এ save হয়েছে।`);
    } catch {
      onNotify('error', 'PDF তৈরি করা যায়নি, আবার চেষ্টা করো।');
    } finally {
      setExporting(false);
    }
  };

  const handlePrint = () => {
    const w = window.open('', '_blank');
    if (!w) {
      onNotify('info', 'Print window খোলা যায়নি — PDF export ব্যবহার করো।');
      return;
    }
    w.document.write(
      `<!doctype html><html><head><title>${esc(title)}</title><style>@page{size:A4;margin:15mm}body{margin:0}</style></head><body>${html}</body></html>`,
    );
    w.document.close();
    w.focus();
    w.print();
  };

  const personSelect = (onPick: (p: Person) => void) => (
    <label className="block">
      <span className={labelCls}>Member Database থেকে select</span>
      <select
        className={inputCls}
        defaultValue=""
        onChange={(e) => {
          const p = sortedPersonnel.find((x) => x.id === e.target.value);
          if (p) onPick(p);
          e.target.value = '';
        }}
      >
        <option value="">— Person select করো —</option>
        {sortedPersonnel.map((p) => (
          <option key={p.id} value={p.id}>
            {p.bd_no} · {p.rank} {p.name} · {p.trade}
          </option>
        ))}
      </select>
    </label>
  );

  if (view === 'register') {
    return (
      <div className="space-y-4">
        <h2 className="text-lg font-bold text-white flex items-center gap-2">
          <Plane className="w-5 h-5 text-emerald-400" /> TDY Register
        </h2>
        {register.length === 0 ? (
          <p className="text-sm text-slate-400">
            এখনো কোনো TDY entry নেই। Movement Form / প্রত্যয়ন পত্র PDF export করলেই এখানে entry যোগ হবে।
          </p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-800">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-900 text-slate-300 text-left">
                  <th className="px-3 py-2">Form</th><th className="px-3 py-2">BD No</th>
                  <th className="px-3 py-2">Name</th><th className="px-3 py-2">Destination</th>
                  <th className="px-3 py-2">From</th><th className="px-3 py-2">To</th>
                  <th className="px-3 py-2" />
                </tr>
              </thead>
              <tbody>
                {register.map((r) => (
                  <tr key={r.id} className="border-t border-slate-800 text-slate-200">
                    <td className="px-3 py-2">{r.kind}</td>
                    <td className="px-3 py-2">{r.bdNo}</td>
                    <td className="px-3 py-2">{r.person}</td>
                    <td className="px-3 py-2">{r.destination}</td>
                    <td className="px-3 py-2">{fmtDate(r.from)}</td>
                    <td className="px-3 py-2">{fmtDate(r.to)}</td>
                    <td className="px-3 py-2">
                      <button
                        type="button"
                        aria-label="Delete entry"
                        className="text-slate-400 hover:text-red-400"
                        onClick={() => {
                          const next = register.filter((x) => x.id !== r.id);
                          setRegister(next);
                          localStorage.setItem(REGISTER_KEY, JSON.stringify(next));
                        }}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(320px,420px)_1fr]">
      <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-950/40 p-4">
        <h2 className="text-base font-bold text-white flex items-center gap-2">
          {view === 'prottoyon' ? <FileBadge className="w-5 h-5 text-emerald-400" /> : <Plane className="w-5 h-5 text-emerald-400" />}
          {title}
        </h2>
        <p className="text-[11px] text-slate-400 flex items-center gap-1">
          <Save className="w-3 h-3" /> Draft auto-save হয় ({settings.defaultUnit})
        </p>

        {view === 'offr' ? (
          <>
            {personSelect((p) =>
              offr.set('personLine', `${p.rank} ${p.name} (BD/${p.bd_no}), ${p.trade}`),
            )}
            <Field label="1. Rank, Name, Svc No & Br" value={offr.fields.personLine} onChange={(v) => offr.set('personLine', v)} />
            <label className="block">
              <span className={labelCls}>2. Will back from</span>
              <select className={inputCls} value={offr.fields.moveType} onChange={(e) => offr.set('moveType', e.target.value)}>
                <option value="Posting">Posting</option>
                <option value="att">att</option>
                <option value="tdy">tdy</option>
              </select>
            </label>
            <Field label="Back to" value={offr.fields.backTo} onChange={(v) => offr.set('backTo', v)} />
            <Field label="3. Will Report to" value={offr.fields.reportTo} onChange={(v) => offr.set('reportTo', v)} />
            <div className="grid grid-cols-2 gap-2">
              <Field label="4. Departure Date" type="date" value={offr.fields.departure} onChange={(v) => offr.set('departure', v)} />
              <Field label="Time" value={offr.fields.departureTime} onChange={(v) => offr.set('departureTime', v)} />
            </div>
            <Field label="5. Auth for Movement" value={offr.fields.auth} onChange={(v) => offr.set('auth', v)} />
            <Field label="6. Railway Warrant" value={offr.fields.warrant} onChange={(v) => offr.set('warrant', v)} />
            <Field label="7. Mode of Conveyance" value={offr.fields.conveyance} onChange={(v) => offr.set('conveyance', v)} />
            <Field label="8. Reception" value={offr.fields.reception} onChange={(v) => offr.set('reception', v)} />
            <Field label="9. Remarks" value={offr.fields.remarks} onChange={(v) => offr.set('remarks', v)} />
            <Field label="Unit" value={offr.fields.unit} onChange={(v) => offr.set('unit', v)} />
            <Field label="Base" value={offr.fields.base} onChange={(v) => offr.set('base', v)} />
            <Field label="Act" value={offr.fields.act} onChange={(v) => offr.set('act', v)} />
            <Field label="Signer Name" value={offr.fields.signerName} onChange={(v) => offr.set('signerName', v)} />
            <Field label="Signer Rank" value={offr.fields.signerRank} onChange={(v) => offr.set('signerRank', v)} />
            <Field label="Signer Appointment" value={offr.fields.signerAppt} onChange={(v) => offr.set('signerAppt', v)} />
          </>
        ) : null}

        {view === 'airmen' ? (
          <>
            {personSelect((p) =>
              setRows((r) => [...r, { bdNo: p.bd_no, rank: p.rank, name: p.name, trade: p.trade, remarks: '' }]),
            )}
            {rows.map((r, i) => (
              <div key={i} className="flex items-center gap-2 text-sm text-slate-200 rounded-lg border border-slate-800 px-3 py-2">
                <span className="flex-1 truncate">{r.bdNo} · {r.rank} {r.name}</span>
                <input
                  className="w-24 px-2 py-1 rounded bg-slate-900 border border-slate-700 text-xs"
                  placeholder="মন্তব্য"
                  value={r.remarks}
                  onChange={(e) =>
                    setRows((all) => all.map((x, j) => (j === i ? { ...x, remarks: e.target.value } : x)))
                  }
                />
                <button type="button" aria-label="Remove person" className="text-slate-400 hover:text-red-400"
                  onClick={() => setRows((all) => all.filter((_, j) => j !== i))}>
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
            <label className="block">
              <span className={labelCls}>কারা যাবে</span>
              <select className={inputCls} value={airmen.fields.category} onChange={(e) => airmen.set('category', e.target.value)}>
                <option>বিমানসেনাকে</option><option>সেনাদেরকে</option><option>এমওডিসি (এয়ার)</option>
              </select>
            </label>
            <label className="block">
              <span className={labelCls}>কাজের ধরন</span>
              <select className={inputCls} value={airmen.fields.purpose} onChange={(e) => airmen.set('purpose', e.target.value)}>
                <option>অস্থায়ী কর্তব্য</option><option>ডিটাচমেন্ট</option><option>পোস্টিং</option>
              </select>
            </label>
            <Field label="অধিকার পত্র" value={airmen.fields.authority} onChange={(v) => airmen.set('authority', v)} />
            <div className="grid grid-cols-2 gap-2">
              <Field label="অধিকার পত্রের তারিখ" type="date" value={airmen.fields.authDate} onChange={(v) => airmen.set('authDate', v)} />
              <Field label="তারিখ" type="date" value={airmen.fields.formDate} onChange={(v) => airmen.set('formDate', v)} />
            </div>
            <Field label="স্বাক্ষরকারী নাম" value={airmen.fields.signerName} onChange={(v) => airmen.set('signerName', v)} />
            <Field label="স্বাক্ষরকারী পদবী" value={airmen.fields.signerRank} onChange={(v) => airmen.set('signerRank', v)} />
            <Field label="স্বাক্ষরকারী Appointment" value={airmen.fields.signerAppt} onChange={(v) => airmen.set('signerAppt', v)} />
            <Field label="ঘাঁটি/ইউনিট" value={airmen.fields.signerUnit} onChange={(v) => airmen.set('signerUnit', v)} />
            <div className="grid grid-cols-2 gap-2">
              <Field label="রওয়ানা হইবার তারিখ" type="date" value={airmen.fields.departure} onChange={(v) => airmen.set('departure', v)} />
              <Field label="পৌছিবার তারিখ" type="date" value={airmen.fields.arrival} onChange={(v) => airmen.set('arrival', v)} />
            </div>
            <Field label="গন্তব্যস্থান (ঘাঁটি/ইউনিট)" value={airmen.fields.destination} onChange={(v) => airmen.set('destination', v)} />
            <Field label="ভ্রমণ পদ্ধতি/মাধ্যম" value={airmen.fields.mode} onChange={(v) => airmen.set('mode', v)} />
          </>
        ) : null}

        {view === 'prottoyon' ? (
          <>
            {personSelect((p) =>
              prottoyon.setFields((f) => ({
                ...f, bdNo: p.bd_no, rank: p.rank, name: p.name_bn || p.name,
                trade: p.trade, wingUnit: p.unit, signerName: p.name_bn || p.name, signerRank: p.rank,
              })),
            )}
            <Field label="বিডি নং" value={prottoyon.fields.bdNo} onChange={(v) => prottoyon.set('bdNo', v)} />
            <Field label="পদবী" value={prottoyon.fields.rank} onChange={(v) => prottoyon.set('rank', v)} />
            <Field label="নাম" value={prottoyon.fields.name} onChange={(v) => prottoyon.set('name', v)} />
            <Field label="ট্রেড" value={prottoyon.fields.trade} onChange={(v) => prottoyon.set('trade', v)} />
            <Field label="উইং/ইউনিট/ঘাঁটি/ফ্লাইট" value={prottoyon.fields.wingUnit} onChange={(v) => prottoyon.set('wingUnit', v)} />
            <Field label="ঘাঁটি" value={prottoyon.fields.base} onChange={(v) => prottoyon.set('base', v)} />
            <div className="grid grid-cols-2 gap-2">
              <Field label="হইতে" type="date" value={prottoyon.fields.from} onChange={(v) => prottoyon.set('from', v)} />
              <Field label="পর্যন্ত" type="date" value={prottoyon.fields.to} onChange={(v) => prottoyon.set('to', v)} />
            </div>
            <p className="text-sm text-emerald-300">
              মোট: {bn(dayCount(prottoyon.fields.from, prottoyon.fields.to))} দিন
            </p>
            <Field label="শুকনা রেশন আইডি নং" value={prottoyon.fields.rationId} onChange={(v) => prottoyon.set('rationId', v)} />
          </>
        ) : null}

        <div className="flex gap-2 pt-2">
          <button
            type="button"
            disabled={exporting}
            onClick={() => void handlePdf()}
            className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-500 text-slate-950 text-sm font-semibold hover:bg-emerald-400 disabled:opacity-60"
          >
            <Download className="w-4 h-4" /> {exporting ? 'PDF হচ্ছে…' : 'PDF / Downloads'}
          </button>
          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-slate-700 text-sm font-semibold text-slate-100 hover:bg-slate-800"
          >
            <Printer className="w-4 h-4" /> Print
          </button>
        </div>
        <p className="text-[11px] text-slate-500 flex items-center gap-1">
          <UserPlus className="w-3 h-3" /> PDF export হলেই TDY Register-এ entry যোগ হবে।
        </p>
      </div>

      <div className="overflow-auto rounded-xl border border-slate-800 bg-slate-900/50 p-3">
        <div
          ref={previewRef}
          className="mx-auto bg-white text-black shadow-xl"
          style={{ width: '210mm', minHeight: '297mm', padding: '15mm', transformOrigin: 'top center' }}
          dangerouslySetInnerHTML={{ __html: html }}
        />
      </div>
    </div>
  );
};
