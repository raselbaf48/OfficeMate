export interface PorTjraRow {
  id?: string;
  leaveId?: string;
  bd_no: string;
  rank: string;
  name: string;
  trade: string;
  tjra: string;
  lra: string;
  total: string;
  places: string;
}

export interface PorMlrAuthRow {
  id?: string;
  bd_no: string;
  rank: string;
  name: string;
  trade: string;
  wef: string;
}

export interface PorMlrContRow {
  id?: string;
  leaveId?: string;
  bd_no: string;
  rank: string;
  name: string;
  trade: string;
  dt_ceased: string;
  dt_cont: string;
}

export interface PorRecAllceRow {
  id?: string;
  /** Internal link to a 'K' Leave row (set when auto-added for an R/L leave). Never printed. */
  leaveId?: string;
  bd_no: string;
  rank: string;
  name: string;
  trade: string;
  last_from: string;
  last_to: string;
}

export interface PorHraRow {
  id?: string;
  marriageId?: string;
  bd_no: string;
  rank: string;
  name: string;
  trade: string;
  wef: string;
}

export interface PorLeaveRow {
  id?: string;
  bd_no: string;
  rank: string;
  name: string;
  trade: string;
  from: string;
  to: string;
  days: string;
  kind: string;
  /** Editor-only: 'L/In' or 'L/O'. Missing/empty means 'L/O' (legacy rows). Never printed. */
  living_status?: string;
}

export function getLeaveLivingStatus(row: Pick<PorLeaveRow, 'living_status'>): 'L/In' | 'L/O' {
  const norm = (row.living_status ?? '').trim().toUpperCase().replace(/\s+/g, '');
  return norm === 'L/IN' ? 'L/In' : 'L/O';
}

export function isLeaveLivingOut(row: Pick<PorLeaveRow, 'living_status'>): boolean {
  return getLeaveLivingStatus(row) === 'L/O';
}

export interface PorOccurrenceEntry {
  id?: string;
  bd_no: string;
  rank: string;
  name: string;
  trade_gp: string;
  occurrence: string;
  wife_name?: string;
  wife_father?: string;
  wife_mother?: string;
  wife_vill?: string;
  wife_po?: string;
  wife_ps?: string;
  wife_dist?: string;
  marriage_date?: string;
  marriage_rites?: string;
  marriage_auth?: string;
  // 'M' Child structured fields (occurrence text is built from these)
  child_wife?: string;
  child_name?: string;
  child_gender?: string;
  child_dob?: string;
  child_place?: string;
  child_auth?: string;
  // 'N' Name Change structured fields
  nc_relation?: string;
  nc_new?: string;
  nc_old?: string;
  nc_auth?: string;
  // 'W' Punishment structured fields
  pun_type?: string;
  pun_by?: string;
  pun_date?: string;
  pun_details?: string;
  pun_auth?: string;
}

export interface PorDistrRow {
  office: string;
  copies: string;
}

export interface PorCombinedData {
  unit: string;
  serial_no: string;
  por_date: string;
  c_allce_enabled?: boolean;
  tjra_enabled: boolean;
  tjra_intro: string;
  tjra_rows: PorTjraRow[];
  mlr_auth_enabled: boolean;
  mlr_auth_intro: string;
  mlr_auth_rows: PorMlrAuthRow[];
  mlr_cont_enabled: boolean;
  mlr_cont_intro: string;
  mlr_cont_rows: PorMlrContRow[];
  rec_allce_enabled: boolean;
  rec_allce_intro: string;
  rec_allce_rows: PorRecAllceRow[];
  hra_enabled: boolean;
  hra_intro: string;
  hra_rows: PorHraRow[];
  leave_enabled: boolean;
  leave_intro: string;
  leave_rows: PorLeaveRow[];
  occurrences_enabled?: boolean;
  marriage_enabled?: boolean;
  marriage_entries: PorOccurrenceEntry[];
  child_enabled?: boolean;
  child_entries: PorOccurrenceEntry[];
  name_change_enabled?: boolean;
  name_change_entries: PorOccurrenceEntry[];
  punishment_enabled?: boolean;
  punishment_entries: PorOccurrenceEntry[];
  part2_text: string;
  signer_name: string;
  signer_rank: string;
  signer_appt: string;
  distr_rows: PorDistrRow[];
}

const RANK_SENIORITY_ORDER: Record<string, number> = {
  ACM: 1,
  AM: 2,
  AVM: 3,
  'AIR CDRE': 4,
  'GP CAPT': 5,
  'WG CDR': 6,
  'SQN LDR': 7,
  'FLT LT': 8,
  'FG OFF': 9,
  'PLT OFF': 10,
  MWO: 20,
  SWO: 21,
  WO: 22,
  FSGT: 23,
  SGT: 24,
  CPL: 25,
  LAC: 26,
  'AC-1': 27,
  'AC-2': 28,
};

function getRankSeniorityOrder(rank: string): number {
  const norm = (rank || '').trim().toUpperCase().replace(/\s+/g, ' ');
  if (!norm) return 999;
  return RANK_SENIORITY_ORDER[norm] ?? 500;
}

function getBdNoNumeric(bdNo: string): number {
  const digits = (bdNo || '').replace(/\D/g, '');
  if (!digits) return Number.MAX_SAFE_INTEGER;
  const parsed = Number.parseInt(digits, 10);
  return Number.isNaN(parsed) ? Number.MAX_SAFE_INTEGER : parsed;
}

export function compareBySeniority(
  a: { rank: string; bd_no: string },
  b: { rank: string; bd_no: string },
): number {
  const bdA = getBdNoNumeric(a.bd_no);
  const bdB = getBdNoNumeric(b.bd_no);
  const emptyA = bdA === Number.MAX_SAFE_INTEGER && !(a.bd_no || '').trim();
  const emptyB = bdB === Number.MAX_SAFE_INTEGER && !(b.bd_no || '').trim();
  if (emptyA !== emptyB) return emptyA ? 1 : -1;

  const rankDiff = getRankSeniorityOrder(a.rank) - getRankSeniorityOrder(b.rank);
  if (rankDiff !== 0) return rankDiff;

  if (bdA !== bdB) return bdA - bdB;
  return (a.bd_no || '').localeCompare(b.bd_no || '');
}

export function sortBySeniority<T extends { rank: string; bd_no: string }>(rows: T[]): T[] {
  return [...rows].sort(compareBySeniority);
}

export const DEFAULT_POR_COMBINED_DISTR: PorDistrRow[] = [
  { office: 'BAF Record Office', copies: '08 Copies' },
  { office: 'SFC (Air)', copies: '04 Copies' },
  { office: 'Accts Sqn', copies: '01 Copy' },
  { office: 'LAO (Air)', copies: '01 Copy' },
  { office: 'File Copy', copies: '01 Copy' },
];

export const DEFAULT_POR_COMBINED_DATA: PorCombinedData = {
  unit: 'BAF Base Zahurul Haque',
  serial_no: '72',
  por_date: '04.11.26',
  c_allce_enabled: true,
  tjra_enabled: true,
  tjra_intro:
    'The u/m JCO/airmen are auth to draw TJRA @Tk 110.50/77.00 (as admissible) pd and LRA @Tk 46.00 pd for the journey from Ctg to the places, no of days and back as shown against their names. Auth: JSI-01/16 and AOC.',
  tjra_rows: [
    { bd_no: '463132', rank: 'MWO', name: 'Kyoshwekhoy Marma', trade: 'Admin Asst', tjra: '02', lra: '13', total: '15', places: 'Bandarban' },
    { bd_no: '464215', rank: 'SWO', name: 'Md Asaduzzaman', trade: 'PF&DI', tjra: '04', lra: '-', total: '04', places: 'Mymensingh' },
    { bd_no: '466127', rank: 'WO', name: 'Joy Gupal', trade: 'Log Asst', tjra: '02', lra: '14', total: '16', places: 'Khagrachari' },
    { bd_no: '466298', rank: 'WO', name: 'Md Ismail Hossain', trade: 'Sec Asst (A)', tjra: '04', lra: '-', total: '04', places: 'Pirojpur' },
    { bd_no: '467052', rank: 'WO', name: 'Md Enamul Haque', trade: 'Admin Asst', tjra: '04', lra: '17', total: '21', places: 'Sirajganj' },
    { bd_no: '467052', rank: 'WO', name: 'Md Enamul Haque', trade: 'Admin Asst', tjra: '02', lra: '-', total: '02', places: 'Dhaka' },
    { bd_no: '466823', rank: 'Sgt', name: 'A G M Musa', trade: 'MTOF', tjra: '04', lra: '11', total: '15', places: 'Jashore' },
    { bd_no: '467996', rank: 'Sgt', name: 'Md Monirul Islam', trade: 'Eng Fitt', tjra: '04', lra: '11', total: '15', places: 'Pabna' },
    { bd_no: '468170', rank: 'Sgt', name: 'Md Imam Hossain Rasel', trade: 'Sec Asst (A)', tjra: '02', lra: '02', total: '04', places: 'Noakhali' },
    { bd_no: '468224', rank: 'Sgt', name: 'Md Mobaswer Hossain', trade: 'Rad Op', tjra: '04', lra: '11', total: '15', places: 'Bogura' },
    { bd_no: '468449', rank: 'Sgt', name: 'Kazi Didarul Islam', trade: 'Eng Fitt', tjra: '02', lra: '13', total: '15', places: "Cox's Bazar" },
    { bd_no: '469370', rank: 'Sgt', name: 'Md Shah Alam Mia', trade: 'Armt Fitt', tjra: '04', lra: '11', total: '15', places: 'Rangpur' },
    { bd_no: '469562', rank: 'Sgt', name: 'Md Tazul Islam', trade: 'Afr Fitt', tjra: '02', lra: '13', total: '15', places: 'Noakhali' },
    { bd_no: '469647', rank: 'Sgt', name: 'S M Rakib Bulbul', trade: 'Med Asst', tjra: '04', lra: '11', total: '15', places: 'Pabna' },
    { bd_no: '470801', rank: 'Sgt', name: 'Md Anwar Hossain', trade: 'Armt Fitt', tjra: '04', lra: '11', total: '15', places: 'Thakurgoan' },
    { bd_no: '470964', rank: 'Sgt', name: 'Jibon', trade: 'E&I Fitt', tjra: '04', lra: '11', total: '15', places: 'Gaibandha' },
    { bd_no: '471009', rank: 'Sgt', name: 'Suvo Singha', trade: 'Eng Fitt', tjra: '04', lra: '11', total: '15', places: 'Moulvibazar' },
    { bd_no: '471093', rank: 'Sgt', name: 'Farhad Mazumder', trade: 'Armt Fitt', tjra: '02', lra: '13', total: '15', places: 'Dhaka' },
    { bd_no: '471672', rank: 'Cpl', name: 'Rakibul Islam Dipto', trade: 'Sec Asst (A)', tjra: '04', lra: '-', total: '04', places: 'Mymensingh' },
    { bd_no: '472605', rank: 'Cpl', name: 'Md Murad', trade: 'E&I Fitt', tjra: '04', lra: '11', total: '15', places: 'Munshiganj' },
    { bd_no: '472610', rank: 'Cpl', name: 'Jahirul Islam', trade: 'E&I Fitt', tjra: '02', lra: '13', total: '15', places: 'Dhaka' },
    { bd_no: '473039', rank: 'Cpl', name: 'Md Afjal Hosen', trade: 'MTOF', tjra: '04', lra: '11', total: '15', places: 'Thakurgoan' },
    { bd_no: '473134', rank: 'Cpl', name: 'Md Rajib Hossain', trade: 'Med Asst', tjra: '04', lra: '11', total: '15', places: 'Sirajganj' },
    { bd_no: '474040', rank: 'Cpl', name: 'Arif Mahmud', trade: 'Sec Asst (GD)', tjra: '02', lra: '08', total: '10', places: 'Dhaka' },
    { bd_no: '474581', rank: 'LAC', name: 'Abu Hanif', trade: 'Armt Fitt', tjra: '-', lra: '15', total: '15', places: 'Chattogram' },
    { bd_no: '475637', rank: 'LAC', name: 'Mehedi Hasan', trade: 'Admin Asst', tjra: '04', lra: '02', total: '06', places: 'Naogaon' },
    { bd_no: '475637', rank: 'LAC', name: 'Mehedi Hasan', trade: 'Admin Asst', tjra: '04', lra: '06', total: '10', places: 'Naogaon' },
    { bd_no: '475637', rank: 'LAC', name: 'Mehedi Hasan', trade: 'Admin Asst', tjra: '02', lra: '01', total: '03', places: 'Naogaon' },
    { bd_no: '475637', rank: 'LAC', name: 'Mehedi Hasan', trade: 'Admin Asst', tjra: '02', lra: '01', total: '03', places: 'Naogaon' },
    { bd_no: '475637', rank: 'LAC', name: 'Mehedi Hasan', trade: 'Admin Asst', tjra: '04', lra: '-', total: '04', places: 'Naogaon' },
    { bd_no: '475705', rank: 'LAC', name: 'Md Atik Ali', trade: 'Sec Asst (A)', tjra: '04', lra: '-', total: '04', places: 'Natore' },
    { bd_no: '476217', rank: 'LAC', name: 'Sajib Ahmed Khan', trade: 'Armt Fitt', tjra: '04', lra: '26', total: '30', places: 'Netrakona' },
  ],
  mlr_auth_enabled: true,
  mlr_auth_intro:
    'The u/m airmen are auth to draw MLR @Tk 120.00 pd wef the dt as shown against their names as they have permitted to live out at own arng. Auth: JSI-01/25 and AOC.',
  mlr_auth_rows: [
    { bd_no: '470189', rank: 'Sgt', name: 'Tarekul Islam', trade: 'Eng Fitt', wef: '17.09.26' },
    { bd_no: '473255', rank: 'Cpl', name: 'Zubaer Islam', trade: 'Radio Fitt', wef: '01.10.26' },
    { bd_no: '474107', rank: 'Cpl', name: 'Md Syfur Rahman Sourov', trade: 'Afr Fitt', wef: '20.09.26' },
  ],
  mlr_cont_enabled: true,
  mlr_cont_intro:
    'The u/m JCO/airmen are ceased and cont to draw MLR @Tk.120.00 pd as shown against their names (on lve and back from lve). Auth: JSI-01/25 and AOC.',
  mlr_cont_rows: [
    { bd_no: '463132', rank: 'MWO', name: 'Kyoshwekhoy Marma', trade: 'Admin Asst', dt_ceased: '04.10.26', dt_cont: '19.10.26' },
    { bd_no: '464215', rank: 'SWO', name: 'Md Asaduzzaman', trade: 'PF&DI', dt_ceased: '16.08.26', dt_cont: '20.08.26' },
    { bd_no: '466823', rank: 'Sgt', name: 'A G M Musa', trade: 'MTOF', dt_ceased: '22.09.26', dt_cont: '07.10.26' },
    { bd_no: '467996', rank: 'Sgt', name: 'Md Monirul Islam', trade: 'Eng Fitt', dt_ceased: '01.11.26', dt_cont: '16.11.26' },
    { bd_no: '468170', rank: 'Sgt', name: 'Md Imam Hossain Rasel', trade: 'Sec Asst (A)', dt_ceased: '16.10.26', dt_cont: '20.10.26' },
    { bd_no: '468224', rank: 'Sgt', name: 'Md Mobaswer Hossain', trade: 'Rad Op', dt_ceased: '01.11.26', dt_cont: '16.11.26' },
    { bd_no: '468449', rank: 'Sgt', name: 'Kazi Didarul Islam', trade: 'Eng Fitt', dt_ceased: '15.01.26', dt_cont: '30.01.26' },
    { bd_no: '469370', rank: 'Sgt', name: 'Md Shah Alam Mia', trade: 'Armt Fitt', dt_ceased: '21.10.26', dt_cont: '05.11.26' },
    { bd_no: '469562', rank: 'Sgt', name: 'Md Tazul Islam', trade: 'Afr Fitt', dt_ceased: '25.09.26', dt_cont: '10.10.26' },
    { bd_no: '469647', rank: 'Sgt', name: 'S M Rakib Bulbul', trade: 'Med Asst', dt_ceased: '18.10.26', dt_cont: '02.11.26' },
    { bd_no: '470801', rank: 'Sgt', name: 'Md Anwar Hossain', trade: 'Armt Fitt', dt_ceased: '29.09.26', dt_cont: '14.10.26' },
    { bd_no: '470964', rank: 'Sgt', name: 'Jibon', trade: 'E&I Fitt', dt_ceased: '20.10.26', dt_cont: '04.11.26' },
    { bd_no: '471093', rank: 'Sgt', name: 'Farhad Mazumder', trade: 'Armt Fitt', dt_ceased: '08.11.26', dt_cont: '23.11.26' },
    { bd_no: '471672', rank: 'Cpl', name: 'Rakibul Islam Dipto', trade: 'Sec Asst (A)', dt_ceased: '16.10.26', dt_cont: '20.10.26' },
    { bd_no: '472605', rank: 'Cpl', name: 'Md Murad', trade: 'E&I Fitt', dt_ceased: '21.09.26', dt_cont: '06.10.26' },
    { bd_no: '473039', rank: 'Cpl', name: 'Md Afjal Hosen', trade: 'MTOF', dt_ceased: '18.10.26', dt_cont: '02.11.26' },
    { bd_no: '473134', rank: 'Cpl', name: 'Md Rajib Hossain', trade: 'Med Asst', dt_ceased: '20.10.26', dt_cont: '04.11.26' },
  ],
  rec_allce_enabled: true,
  rec_allce_intro:
    'The u/m JCO/airmen are auth to draw recreation allce equal to one month of their basic pay for the cycle from 01 Jul 24 to 30 Jun 27. Certified that the conditions regarding the grant of said allce have fulfilled as per JSI 8/81. Auth: JSI 8/81 & AOC.',
  rec_allce_rows: [
    { bd_no: '463132', rank: 'MWO', name: 'Kyoshwekhoy Marma', trade: 'Admin Asst', last_from: '08.08.22', last_to: '22.08.22' },
    { bd_no: '466823', rank: 'Sgt', name: 'A G M Musa', trade: 'MTOF', last_from: '13.09.23', last_to: '27.09.23' },
    { bd_no: '467996', rank: 'Sgt', name: 'Md Monirul Islam', trade: 'Eng Fitt', last_from: '23.07.23', last_to: '06.08.23' },
    { bd_no: '468224', rank: 'Sgt', name: 'Md Mobaswer Hossain', trade: 'Rad Op', last_from: '01.11.23', last_to: '30.11.23' },
    { bd_no: '468449', rank: 'Sgt', name: 'Kazi Didarul Islam', trade: 'Eng Fitt', last_from: '19.12.21', last_to: '15.01.22' },
    { bd_no: '469370', rank: 'Sgt', name: 'Md Shah Alam Mia', trade: 'Armt Fitt', last_from: '21.10.23', last_to: '04.11.23' },
    { bd_no: '469562', rank: 'Sgt', name: 'Md Tazul Islam', trade: 'Afr Fitt', last_from: '17.09.23', last_to: '01.10.23' },
    { bd_no: '469647', rank: 'Sgt', name: 'S M Rakib Bulbul', trade: 'Med Asst', last_from: '12.05.23', last_to: '10.06.23' },
    { bd_no: '470801', rank: 'Sgt', name: 'Md Anwar Hossain', trade: 'Armt Fitt', last_from: '03.09.23', last_to: '17.09.23' },
    { bd_no: '470964', rank: 'Sgt', name: 'Jibon', trade: 'E&I Fitt', last_from: '17.09.23', last_to: '16.10.23' },
    { bd_no: '471009', rank: 'Sgt', name: 'Suvo Singha', trade: 'Eng Fitt', last_from: '15.10.23', last_to: '29.10.23' },
    { bd_no: '471093', rank: 'Sgt', name: 'Farhad Mazumder', trade: 'Armt Fitt', last_from: '08.11.23', last_to: '07.12.23' },
    { bd_no: '472605', rank: 'Cpl', name: 'Md Murad', trade: 'E&I Fitt', last_from: '21.09.23', last_to: '05.10.23' },
    { bd_no: '472610', rank: 'Cpl', name: 'Jahirul Islam', trade: 'E&I Fitt', last_from: '10.09.23', last_to: '24.09.23' },
    { bd_no: '473039', rank: 'Cpl', name: 'Md Afjal Hosen', trade: 'MTOF', last_from: '18.07.23', last_to: '01.08.23' },
    { bd_no: '473134', rank: 'Cpl', name: 'Md Rajib Hossain', trade: 'Med Asst', last_from: '07.05.23', last_to: '21.05.23' },
    { bd_no: '474581', rank: 'LAC', name: 'Abu Hanif', trade: 'Armt Fitt', last_from: '16.07.23', last_to: '30.07.23' },
    { bd_no: '476217', rank: 'LAC', name: 'Sajib Ahmed Khan', trade: 'Armt Fitt', last_from: '-', last_to: '1st Due' },
  ],
  hra_enabled: true,
  hra_intro:
    'The u/m airmen are ceased to draw house rent allce @Tk 20% pm & auth to draw @Tk 45%/ 50% (as admissible) of their basic pay wef the dt as shown against their names. Certified that, the airmen have got married and not occupying svc married accn. Auth: JSI-01/16 and AOC.',
  hra_rows: [
    { bd_no: '472274', rank: 'Cpl', name: 'Md Oliul Ahmed', trade: 'Provost', wef: '04.09.26' },
    { bd_no: '475379', rank: 'LAC', name: 'Md Razib Hossain', trade: 'E&I Fitt', wef: '11.10.26' },
    { bd_no: '475491', rank: 'LAC', name: 'Mahbub Alam', trade: 'Radio Fitt', wef: '09.10.26' },
  ],
  leave_enabled: true,
  leave_intro:
    'The u/m JCO/airmen are granted different kinds of lve for the pd, no of days & kinds of lve as shown against their names. Auth: AFI 12/54, JSI 8/81 and AOC.',
  leave_rows: [
    { bd_no: '463132', rank: 'MWO', name: 'Kyoshwekhoy Marma', trade: 'Admin Asst', from: '04.10.26', to: '18.10.26', days: '15', kind: 'R/L' },
    { bd_no: '464215', rank: 'SWO', name: 'Md Asaduzzaman', trade: 'PF&DI', from: '16.08.26', to: '19.08.26', days: '04', kind: 'C/L' },
    { bd_no: '466127', rank: 'WO', name: 'Joy Gupal', trade: 'Log Asst', from: '17.10.26', to: '01.11.26', days: '16', kind: 'A/L' },
    { bd_no: '466298', rank: 'WO', name: 'Md Ismail Hossain', trade: 'Sec Asst (A)', from: '04.10.26', to: '07.10.26', days: '04', kind: 'C/L' },
    { bd_no: '467052', rank: 'WO', name: 'Md Enamul Haque', trade: 'Admin Asst', from: '02.08.26', to: '22.08.26', days: '21', kind: 'A/L' },
    { bd_no: '467052', rank: 'WO', name: 'Md Enamul Haque', trade: 'Admin Asst', from: '30.09.26', to: '01.10.26', days: '02', kind: 'C/L' },
    { bd_no: '466823', rank: 'Sgt', name: 'A G M Musa', trade: 'MTOF', from: '22.09.26', to: '06.10.26', days: '15', kind: 'R/L' },
    { bd_no: '467996', rank: 'Sgt', name: 'Md Monirul Islam', trade: 'Eng Fitt', from: '01.11.26', to: '15.11.26', days: '15', kind: 'R/L' },
    { bd_no: '468170', rank: 'Sgt', name: 'Md Imam Hossain Rasel', trade: 'Sec Asst (A)', from: '16.10.26', to: '19.10.26', days: '04', kind: 'C/L' },
    { bd_no: '468224', rank: 'Sgt', name: 'Md Mobaswer Hossain', trade: 'Rad Op', from: '01.11.26', to: '15.11.26', days: '15', kind: 'R/L' },
    { bd_no: '468449', rank: 'Sgt', name: 'Kazi Didarul Islam', trade: 'Eng Fitt', from: '15.01.26', to: '29.01.26', days: '15', kind: 'R/L' },
    { bd_no: '469370', rank: 'Sgt', name: 'Md Shah Alam Mia', trade: 'Armt Fitt', from: '21.10.26', to: '04.11.26', days: '15', kind: 'R/L' },
    { bd_no: '469562', rank: 'Sgt', name: 'Md Tazul Islam', trade: 'Afr Fitt', from: '25.09.26', to: '09.10.26', days: '15', kind: 'R/L' },
    { bd_no: '469647', rank: 'Sgt', name: 'S M Rakib Bulbul', trade: 'Med Asst', from: '18.10.26', to: '01.11.26', days: '15', kind: 'R/L' },
    { bd_no: '470801', rank: 'Sgt', name: 'Md Anwar Hossain', trade: 'Armt Fitt', from: '29.09.26', to: '13.10.26', days: '15', kind: 'R/L' },
    { bd_no: '470964', rank: 'Sgt', name: 'Jibon', trade: 'E&I Fitt', from: '20.10.26', to: '03.11.26', days: '15', kind: 'R/L' },
    { bd_no: '471009', rank: 'Sgt', name: 'Suvo Singha', trade: 'Eng Fitt', from: '15.10.26', to: '29.10.26', days: '15', kind: 'R/L' },
    { bd_no: '471093', rank: 'Sgt', name: 'Farhad Mazumder', trade: 'Armt Fitt', from: '08.11.26', to: '22.11.26', days: '15', kind: 'R/L' },
    { bd_no: '471672', rank: 'Cpl', name: 'Rakibul Islam Dipto', trade: 'Sec Asst (A)', from: '16.10.26', to: '19.10.26', days: '04', kind: 'C/L' },
    { bd_no: '472605', rank: 'Cpl', name: 'Md Murad', trade: 'E&I Fitt', from: '21.09.26', to: '05.10.26', days: '15', kind: 'R/L' },
    { bd_no: '472610', rank: 'Cpl', name: 'Jahirul Islam', trade: 'E&I Fitt', from: '17.09.26', to: '01.10.26', days: '15', kind: 'R/L' },
    { bd_no: '473039', rank: 'Cpl', name: 'Md Afjal Hosen', trade: 'MTOF', from: '18.10.26', to: '01.11.26', days: '15', kind: 'R/L' },
    { bd_no: '473134', rank: 'Cpl', name: 'Md Rajib Hossain', trade: 'Med Asst', from: '20.10.26', to: '03.11.26', days: '15', kind: 'R/L' },
    { bd_no: '474040', rank: 'Cpl', name: 'Arif Mahmud', trade: 'Sec Asst (GD)', from: '07.04.26', to: '16.04.26', days: '10', kind: 'A/L' },
    { bd_no: '474581', rank: 'LAC', name: 'Abu Hanif', trade: 'Armt Fitt', from: '06.09.26', to: '20.09.26', days: '15', kind: 'R/L' },
    { bd_no: '475637', rank: 'LAC', name: 'Mehedi Hasan', trade: 'Admin Asst', from: '24.10.26', to: '29.10.26', days: '06', kind: 'C/L' },
    { bd_no: '475637', rank: 'LAC', name: 'Mehedi Hasan', trade: 'Admin Asst', from: '22.02.26', to: '03.03.26', days: '10', kind: 'A/L' },
    { bd_no: '475637', rank: 'LAC', name: 'Mehedi Hasan', trade: 'Admin Asst', from: '08.09.26', to: '10.09.26', days: '03', kind: 'C/L' },
    { bd_no: '475637', rank: 'LAC', name: 'Mehedi Hasan', trade: 'Admin Asst', from: '22.05.26', to: '24.05.26', days: '03', kind: 'C/L' },
    { bd_no: '475637', rank: 'LAC', name: 'Mehedi Hasan', trade: 'Admin Asst', from: '28.06.26', to: '01.07.26', days: '04', kind: 'C/L' },
    { bd_no: '475705', rank: 'LAC', name: 'Md Atik Ali', trade: 'Sec Asst (A)', from: '16.10.26', to: '19.10.26', days: '04', kind: 'C/L' },
    { bd_no: '476217', rank: 'LAC', name: 'Sajib Ahmed Khan', trade: 'Armt Fitt', from: '16.09.26', to: '15.10.26', days: '30', kind: 'R/L' },
  ],
  occurrences_enabled: true,
  marriage_enabled: true,
  marriage_entries: [
    {
      bd_no: '472274',
      rank: 'Cpl',
      name: 'Md Oliul Ahmed',
      trade_gp: 'Provost (16)',
      occurrence:
        "Married to 'TANIA AKTER' D/O Md Afsar Hossain & Mst Parvin Begum, Vill: Kumarpara, PO: Jagannathganj Ghat, PS: Sarishabari, Dist: Jamalpur on 04 Sep 26 according to the Islamic rites. Auth: Nikahnama and AOC.",
    },
    {
      bd_no: '475379',
      rank: 'LAC',
      name: 'Md Razib Hossain',
      trade_gp: 'E&I Fitt (03)',
      occurrence:
        "Married to 'MST ASHANUR KHATUN' D/O Md Asraful Islam & Mst Julekha Khatun, Vill: Majhgram, PO: Raksha, PS: Lalpur, Dist: Natore on 11 Oct 26 according to the Islamic rites. Auth: Nikahnama and AOC.",
    },
    {
      bd_no: '475491',
      rank: 'LAC',
      name: 'Mahbub Alam',
      trade_gp: 'Radio Fitt (05)',
      occurrence:
        "Married to 'MORIUM AKTER' D/O Abdul Hai & Fatema Begum, Vill: Daichor, PO: Chandra, PS: Faridganj, Dist: Chandpur on 09 Oct 26 according to the Islamic rites. Auth: Nikahnama and AOC.",
    },
  ],
  child_enabled: true,
  child_entries: [
    {
      bd_no: '468813',
      rank: 'Sgt',
      name: 'Md Bulbul Ahmed',
      trade_gp: 'Afr Fitt (01)',
      occurrence:
        "Wife of the m/n airman Most Ajmiree Akter Arshe blessed with a female child named 'ARISHFA ANAN INARA' on 29 Jun 26 at his village home Nilphamari. Auth: Birth Cert & AOC.",
    },
    {
      bd_no: '469547',
      rank: 'Sgt',
      name: 'Md Rafiqul Islam',
      trade_gp: 'Eng Fitt (02)',
      occurrence:
        "Wife of the m/n airman Shamera Akter blessed with a male child named 'OSAMA OMAR' on 18 Jul 26 at his village home Sherpur. Auth: Birth Cert & AOC.",
    },
    {
      bd_no: '469748',
      rank: 'Sgt',
      name: 'Md Emran Hossain',
      trade_gp: 'Log Asst (17)',
      occurrence:
        "Wife of the m/n airman Sumi Akter blessed with a female child named 'ALISHBA EMRAN SANHA' on 21 Jul 26 at his village home Tangail. Auth: Birth Cert & AOC.",
    },
    {
      bd_no: '470732',
      rank: 'Sgt',
      name: 'Mohaimenul Islam',
      trade_gp: 'GC (15)',
      occurrence:
        "Wife of the m/n airman Tasmira Akter blessed with a female child named 'MAHNOOR ISLAM AYRA' on 15 Sep 26 at CMH, Mymensingh. Auth: Birth Cert & AOC.",
    },
    {
      bd_no: '474039',
      rank: 'Cpl',
      name: 'Abdullah Al Mohin',
      trade_gp: 'Sec Asst (A) (19)',
      occurrence:
        "Wife of the m/n airman Swapna Akter blessed with a female child named 'MANHA NURAIN' on 09 Aug 26 at BNS Patenga, Ctg. Auth: Birth Cert & AOC.",
    },
    {
      bd_no: '475637',
      rank: 'LAC',
      name: 'Md Mehedi Hasan',
      trade_gp: 'Admin Asst (21)',
      occurrence:
        "Wife of the m/n airman Tahura Sultana blessed with a male child named 'M TANZID HASAN' on 24 Oct 26 at his village home Naogaon. Auth: Birth Cert & AOC.",
    },
  ],
  name_change_enabled: true,
  name_change_entries: [
    {
      bd_no: '463555',
      rank: 'MWO',
      name: 'Md Waheduzzaman',
      trade_gp: 'Log Asst (17)',
      occurrence:
        "Amdt to read the name of his Wife as 'MRS PARVIN AKHTAR' instead of 'MOSHAMMAT PARVIN AKTER'. Auth: Birth Cert and AOC.",
    },
    {
      bd_no: '467213',
      rank: 'WO',
      name: 'Md Rafiqul Islam',
      trade_gp: 'Log Asst (17)',
      occurrence:
        "Amdt to read the name of his Child as 'MD FAHIM ISLAM' instead of 'M FAHIM ISLAM'. Auth: Birth Cert and AOC.",
    },
  ],
  punishment_enabled: true,
  punishment_entries: [
    {
      bd_no: '465733',
      rank: 'WO',
      name: 'Mosarraf Hossain',
      trade_gp: 'Med Asst (20)',
      occurrence:
        "Issued with 'Letter of Displeasure' by Air Vice Marshal Md Abdullah Al-Mamun, OSP, BSP, ndc, afwc, psc, AOC BAF ZHR on 29 Oct 26. It is revealed that, on 17 Sep 26, while he was performing the duties of Personal Assistant to Senior Medical Officer, Med Sqn, Admin Wg, BAF ZHR, without obtaining prior permission from the said officer he sent an ambulance to the Main Guard Room, BAF Base Zahurul Haque to convey BD/472440 Corporal Md Julfikar Rahman, MTOF, a person under close arrest, to the Medical Squadron for necessary treatment. Therefore, Senior Medical Officer remained unaware of such conveyance. Furthermore, on the same day upon receiving the information regarding BD/472440 Corporal Md Julfikar Rahman, MTOF's escape from the custody at BNS Patenga, he again failed to inform Senior Medical Officer regarding the matter of which the said officer remained unaware. Such omissions on his part while performing the duties of a very important appointment demonstrate gross negligence and a lack of due diligence, which have therefore been viewed with concern. Auth: 00.03.1500.301.66.018.26.002/09A dt 29 Oct 26 and AOC.",
    },
    {
      bd_no: '466748',
      rank: 'WO',
      name: 'Md Jwel',
      trade_gp: 'Med Asst (20)',
      occurrence:
        "Issued with 'Letter of Displeasure' by Air Vice Marshal Md Abdullah Al-Mamun, OSP, BSP, ndc, afwc, psc, AOC BAF ZHR on 29 Oct 26. It is revealed that, on 17 Sep 26, while he was temporarily performing the duties of Personal Assistant to Senior Medical Officer, Medical Squadron, Admin Wg, BAF ZHR without prior permission from Senior Medical Officer he sent BD/472440 Corporal Md Julfikar Rahman, MTOF, a person under close arrest, to BNS Patenga by an ambulance. Additionally, he also failed to inform such conveyance to BD/465733 Warrant Officer Mosarraf Hosssain, Medical Assistant, Personal Assistant to Senior Medical Officer, BAF Base Zahurul Haque. Consequently, both the Senior Medical Officer and his Personal Assistant, WO Mosarraf, remained unaware of the matter. Furthermore, on the same day, when an officer was referred to BNS Patenga for medical treatment, he refused to provide ambulance support for conveying the officer without informing the Senior Medical Officer or obtaining his prior approval, thereby misusing his authority in determining the provision of ambulance support for patients referred to BNS Patenga. Such omissions and action on his part reflect gross negligence, abuse of entrusted authority and a serious lack of due diligence and professional responsibility while discharging the duties of an important appointment and thereby have been viewed with serious concern. Auth: 00.03.1500.301.66.018.26.002/10A dt 29 Oct 26 and AOC.",
    },
    {
      bd_no: '473073',
      rank: 'Cpl',
      name: 'Md Nazmul Alam Suza',
      trade_gp: 'MTOF (13)',
      occurrence:
        "Issued with 'Letter of Displeasure' by Air Vice Marshal Md Abdullah Al-Mamun, OSP, BSP, ndc, afwc, psc, AOC BAF ZHR on 27 Oct 2026. It is revealed that, on 06 Sep 2026, he along with BD/469219 Sgt Md. Shaheen, MTOF was performing the escort duty for BD/472440 Cpl Md Julfikar Rahman, MTOF, a person under close arrest, he failed to inform BAF authority regarding Sgt Shaheen's unlawful communication with Cpl Julfikar's wife with an intention to facilitate them a meeting. Furthermore, he unlawfully facilitated Cpl Julfikar in meeting his wife at BNS Patenga on the same date as well as failed to inform BAF authority regarding such unauthorized meeting. Such activities on his part demonstrate gross negligence in the discharge of his entrusted duties and have been viewed with serious concern. Auth: 00.03.1500.301.66.018.26.002/08A dt 27 Oct 26 and AOC.",
    },
    {
      bd_no: '476086',
      rank: 'LAC',
      name: 'Md Nurunnabi Mia',
      trade_gp: 'MTOF (13)',
      occurrence:
        "Issued with 'Letter of Displeasure' by Air Vice Marshal Md Abdullah Al-Mamun, OSP, BSP, ndc, afwc, psc, AOC BAF ZHR on 27 Oct 2026. It is revealed that, on 17 Sep 2026, he was detailed to convey BD/472440 Cpl Md Julfikar Rahman, MTOF, a person under close arrest, along with two escorts from the Main Guard Room, BAF ZHR to Medical Sqn, BAF ZHR he failed to inform the appropriate personnel of Medical Sqn, BAF ZHR regarding such arrival. Furthermore, he failed to inform the appropriate authority of Med Sqn, BAF ZHR before switching his duties as MTO with a civilian driver, CD-2912 Md. Ibrahim, MTD to convey the said person to BNS Patenga. Such actions on your part demonstrates negligence and lack of due diligence in the discharge of his entrusted duties and have been viewed with serious concern. Auth: 00.03.1500.301.66.018.26.002/07A dt 27 Oct 26 and AOC.",
    },
  ],
  part2_text: 'Nil',
  signer_name: 'SHAMIM AHMED',
  signer_rank: 'MWO',
  signer_appt: 'For AOC',
  distr_rows: DEFAULT_POR_COMBINED_DISTR,
};

export const EMPTY_POR_COMBINED_DATA: PorCombinedData = {
  ...DEFAULT_POR_COMBINED_DATA,
  serial_no: '',
  por_date: '',
  c_allce_enabled: true,
  tjra_enabled: false,
  tjra_rows: [],
  mlr_auth_enabled: false,
  mlr_auth_rows: [],
  mlr_cont_enabled: false,
  mlr_cont_rows: [],
  rec_allce_enabled: false,
  rec_allce_rows: [],
  hra_enabled: false,
  hra_rows: [],
  leave_enabled: false,
  leave_rows: [],
  occurrences_enabled: true,
  marriage_enabled: true,
  marriage_entries: [],
  child_enabled: true,
  child_entries: [],
  name_change_enabled: true,
  name_change_entries: [],
  punishment_enabled: true,
  punishment_entries: [],
  part2_text: 'Nil',
  distr_rows: DEFAULT_POR_COMBINED_DISTR,
};

function esc(str: string): string {
  return (str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export interface MarriageStructuredFields {
  wife_name: string;
  wife_father: string;
  wife_mother: string;
  wife_vill: string;
  wife_po: string;
  wife_ps: string;
  wife_dist: string;
  marriage_date: string;
  marriage_rites: string;
  marriage_auth: string;
}

export function parseMarriageOccurrenceFields(
  occurrence: string,
): MarriageStructuredFields | null {
  const text = (occurrence ?? '').trim();
  if (!text) return null;
  const re =
    /^Married\s+to\s+'([^']*)'\s+D\/O\s+(.+?)\s*&\s*(.+?),\s*Vill:\s*(.+?),\s*PO:\s*(.+?),\s*PS:\s*(.+?),\s*Dist:\s*(.+?)\s+on\s+(.+?)\s+according\s+to\s+the\s+(.+?)\.\s*Auth:\s*(.+?)\.?$/i;
  const m = re.exec(text);
  if (!m) return null;
  return {
    wife_name: m[1].trim(),
    wife_father: m[2].trim(),
    wife_mother: m[3].trim(),
    wife_vill: m[4].trim(),
    wife_po: m[5].trim(),
    wife_ps: m[6].trim(),
    wife_dist: m[7].trim(),
    marriage_date: m[8].trim(),
    marriage_rites: m[9].trim(),
    marriage_auth: m[10].trim(),
  };
}

export function buildMarriageOccurrenceText(entry: Partial<PorOccurrenceEntry>): string {
  const wName = (entry.wife_name ?? '').trim().toUpperCase();
  const wFather = (entry.wife_father ?? '').trim();
  const wMother = (entry.wife_mother ?? '').trim();
  const wVill = (entry.wife_vill ?? '').trim();
  const wPo = (entry.wife_po ?? '').trim();
  const wPs = (entry.wife_ps ?? '').trim();
  const wDist = (entry.wife_dist ?? '').trim();
  const mDate = (entry.marriage_date ?? '').trim();
  const mRites = (entry.marriage_rites ?? '').trim() || 'Islamic rites';
  const mAuth = (entry.marriage_auth ?? '').trim() || 'Nikahnama and AOC';

  const hasAny =
    wName || wFather || wMother || wVill || wPo || wPs || wDist || mDate;
  if (!hasAny) return entry.occurrence ?? '';

  const parents = [wFather, wMother].filter(Boolean).join(' & ');
  const addrParts = [
    wVill ? `Vill: ${wVill}` : '',
    wPo ? `PO: ${wPo}` : '',
    wPs ? `PS: ${wPs}` : '',
    wDist ? `Dist: ${wDist}` : '',
  ].filter(Boolean);

  const segments: string[] = [];
  segments.push(`Married to '${wName || '___'}'`);
  if (parents) segments.push(`D/O ${parents}`);
  let sentence = segments.join(' ');
  if (addrParts.length > 0) sentence += `, ${addrParts.join(', ')}`;
  if (mDate) sentence += ` on ${mDate}`;
  sentence += ` according to the ${mRites}. Auth: ${mAuth}.`;
  return sentence;
}

export function parsePorCombinedData(
  rawJson: string | undefined,
  headerOverrides?: Record<string, string>,
): PorCombinedData {
  let base: PorCombinedData = DEFAULT_POR_COMBINED_DATA;
  if (rawJson && rawJson.trim()) {
    try {
      const parsed = JSON.parse(rawJson) as Partial<PorCombinedData>;
      if (parsed && typeof parsed === 'object') {
        base = {
          ...DEFAULT_POR_COMBINED_DATA,
          ...parsed,
          tjra_rows: Array.isArray(parsed.tjra_rows) ? parsed.tjra_rows : [],
          mlr_auth_rows: Array.isArray(parsed.mlr_auth_rows) ? parsed.mlr_auth_rows : [],
          mlr_cont_rows: Array.isArray(parsed.mlr_cont_rows) ? parsed.mlr_cont_rows : [],
          rec_allce_rows: Array.isArray(parsed.rec_allce_rows) ? parsed.rec_allce_rows : [],
          hra_rows: Array.isArray(parsed.hra_rows) ? parsed.hra_rows : [],
          leave_rows: Array.isArray(parsed.leave_rows) ? parsed.leave_rows : [],
          marriage_entries: Array.isArray(parsed.marriage_entries) ? parsed.marriage_entries : [],
          child_entries: Array.isArray(parsed.child_entries) ? parsed.child_entries : [],
          name_change_entries: Array.isArray(parsed.name_change_entries)
            ? parsed.name_change_entries
            : [],
          punishment_entries: Array.isArray(parsed.punishment_entries)
            ? parsed.punishment_entries
            : [],
          distr_rows:
            Array.isArray(parsed.distr_rows) && parsed.distr_rows.length > 0
              ? parsed.distr_rows
              : DEFAULT_POR_COMBINED_DISTR,
        };
      }
    } catch {
      base = DEFAULT_POR_COMBINED_DATA;
    }
  }

  const norm = (s: string | undefined) => (s ?? '').trim();
  const normNum = (s: string | undefined) => {
    const n = Number.parseInt(norm(s), 10);
    return Number.isNaN(n) ? norm(s) : String(n);
  };

  const linkedLeaves = base.leave_rows.map((l, idx) => ({
    ...l,
    id: l.id || `lve-row-${idx + 1}`,
  }));

  const usedTjraLeaveIds = new Set<string>(
    base.tjra_rows.map((t) => t.leaveId).filter((id): id is string => Boolean(id)),
  );
  const linkedTjra = base.tjra_rows.map((t) => {
    if (t.leaveId) return t;
    const match = linkedLeaves.find(
      (l) =>
        !usedTjraLeaveIds.has(l.id) &&
        norm(l.bd_no) !== '' &&
        norm(l.bd_no) === norm(t.bd_no) &&
        normNum(l.days) === normNum(t.total),
    );
    if (match) {
      usedTjraLeaveIds.add(match.id);
      return { ...t, leaveId: match.id };
    }
    return t;
  });

  const usedMlrLeaveIds = new Set<string>(
    base.mlr_cont_rows.map((m) => m.leaveId).filter((id): id is string => Boolean(id)),
  );
  const linkedMlrCont = base.mlr_cont_rows.map((m) => {
    if (m.leaveId) return m;
    const match = linkedLeaves.find(
      (l) =>
        !usedMlrLeaveIds.has(l.id) &&
        norm(l.bd_no) !== '' &&
        norm(l.bd_no) === norm(m.bd_no) &&
        norm(l.from) === norm(m.dt_ceased),
    );
    if (match) {
      usedMlrLeaveIds.add(match.id);
      return { ...m, leaveId: match.id };
    }
    return m;
  });

  const linkedMarriages = base.marriage_entries.map((entry, idx) => {
    const id = entry.id || `mar-row-${idx + 1}`;
    const hasStructured =
      entry.wife_name !== undefined ||
      entry.wife_father !== undefined ||
      entry.marriage_date !== undefined;
    const parsedFields = !hasStructured
      ? parseMarriageOccurrenceFields(entry.occurrence)
      : null;
    return {
      ...entry,
      id,
      ...(parsedFields ?? {}),
    };
  });

  const usedMarriageIds = new Set<string>(
    base.hra_rows.map((h) => h.marriageId).filter((id): id is string => Boolean(id)),
  );
  const linkedHra = base.hra_rows.map((h) => {
    if (h.marriageId) return h;
    const match = linkedMarriages.find(
      (m) =>
        !usedMarriageIds.has(m.id) &&
        norm(m.bd_no) !== '' &&
        norm(m.bd_no) === norm(h.bd_no),
    );
    if (match) {
      usedMarriageIds.add(match.id);
      return { ...h, marriageId: match.id };
    }
    return h;
  });

  base = {
    ...base,
    leave_rows: linkedLeaves,
    tjra_rows: linkedTjra,
    mlr_cont_rows: linkedMlrCont,
    marriage_entries: linkedMarriages,
    hra_rows: linkedHra,
  };

  if (!headerOverrides) return base;
  return {
    ...base,
    unit: headerOverrides.unit !== undefined && headerOverrides.unit !== '' ? headerOverrides.unit : base.unit,
    serial_no:
      headerOverrides.serial_no !== undefined ? headerOverrides.serial_no : base.serial_no,
    por_date:
      headerOverrides.por_date !== undefined ? headerOverrides.por_date : base.por_date,
    part2_text:
      headerOverrides.part2_text !== undefined ? headerOverrides.part2_text : base.part2_text,
    signer_name:
      headerOverrides.signer_name !== undefined && headerOverrides.signer_name !== ''
        ? headerOverrides.signer_name
        : base.signer_name,
    signer_rank:
      headerOverrides.signer_rank !== undefined && headerOverrides.signer_rank !== ''
        ? headerOverrides.signer_rank
        : base.signer_rank,
    signer_appt:
      headerOverrides.signer_appt !== undefined && headerOverrides.signer_appt !== ''
        ? headerOverrides.signer_appt
        : base.signer_appt,
  };
}

interface PageChunk {
  units: number;
  html: string;
}

const MAX_PAGE_UNITS = 58;

function estimateParagraphUnits(text: string, charsPerLine = 100): number {
  const lines = Math.max(1, Math.ceil((text || '').length / charsPerLine));
  return lines * 0.95 + 0.4;
}

function estimateBoxEntryUnits(text: string): number {
  const lines = Math.max(2, Math.ceil((text || '').length / 70));
  return lines * 0.95 + 0.7;
}

function renderPageTopHeader(data: PorCombinedData, pageNumber: number): string {
  const unitVal = esc(data.unit || 'BAF Base Zahurul Haque');
  const serVal = data.serial_no ? esc(data.serial_no) : '&nbsp;';
  const dateVal = data.por_date ? esc(data.por_date) : '&nbsp;';
  return `<table class="om-layout-table" style="width: 100%; table-layout: fixed; margin: 0 0 6px 0; font-size: 10pt;">
  <tbody>
    <tr>
      <td style="width: 82%; text-align: left; vertical-align: top; padding: 0;">${unitVal}</td>
      <td style="width: 18%; text-align: left; vertical-align: top; padding: 0; line-height: 1.18;">
        <div class="om-por-meta-row" data-dots="1" style="display: flex; align-items: baseline; width: 100%;"><span style="white-space: nowrap; flex-shrink: 0;">Serial No</span><span style="flex: 1; min-width: 8px; border-bottom: 1.5px dotted #000000; margin: 0 2px 2px 2px;"></span><span style="white-space: nowrap; flex-shrink: 0;">${serVal}</span></div>
        <div class="om-por-meta-row" data-dots="1" style="display: flex; align-items: baseline; width: 100%;"><span style="white-space: nowrap; flex-shrink: 0;">Page No</span><span style="flex: 1; min-width: 8px; border-bottom: 1.5px dotted #000000; margin: 0 2px 2px 2px;"></span><span style="white-space: nowrap; flex-shrink: 0;">${pageNumber}</span></div>
        <div class="om-por-meta-row" data-dots="1" style="display: flex; align-items: baseline; width: 100%;"><span style="white-space: nowrap; flex-shrink: 0;">Date</span><span style="flex: 1; min-width: 8px; border-bottom: 1.5px dotted #000000; margin: 0 2px 2px 2px;"></span><span style="white-space: nowrap; flex-shrink: 0;">${dateVal}</span></div>
      </td>
    </tr>
  </tbody>
</table>
<div style="text-align: center; margin: 0 0 4px 0; line-height: 1.18; font-size: 10.5pt;">
  <div style="display: inline-block; text-align: center;">
    <div style="text-align: center;"><strong><u>PERSONNEL OCCURRENCE REPORTS</u></strong></div>
    <div class="om-por-title-sub" style="display: flex; justify-content: space-between; width: 100%; font-weight: 700; text-decoration: underline;"><span>BAF</span><span>:</span><span>AIRMEN</span></div>
  </div>
</div>
<table class="om-form-grid om-por-compact" style="width: 100%; table-layout: fixed; box-sizing: border-box; border-collapse: collapse; margin: 2px 0 6px 0; text-align: center; font-size: 9.5pt;">
  <tbody>
    <tr>
      <td style="width: 9%; text-align: center;">Entry No</td>
      <td style="width: 8%; text-align: center;">Svc No</td>
      <td style="width: 8%; text-align: center;">Rank</td>
      <td style="width: 16%; text-align: center;">Name &amp; Initial</td>
      <td style="width: 13%; text-align: center;">Trade &amp; Gp</td>
      <td style="width: 46%; text-align: center;">Nature of Occurrence, Dt of Eff and Auth</td>
    </tr>
  </tbody>
</table>`;
}

function renderSectionHeading(title: string): string {
  return `<p style="text-align: left; margin: 5px 0 4px 0; font-size: 10pt;"><strong><u>${esc(title)}</u></strong></p>`;
}

function renderNumberedIntro(itemNum: number, text: string): string {
  return `<p style="text-align: left; margin: 3px 0 4px 0; padding-left: 22px; text-indent: -22px; font-size: 9.5pt; line-height: 1.22;">${itemNum}.&nbsp;&nbsp;&nbsp;${esc(text)}</p>`;
}

function renderMarriageOccurrenceHtml(entry: PorOccurrenceEntry): string {
  const hasStructured =
    entry.wife_name !== undefined ||
    entry.wife_father !== undefined ||
    entry.marriage_date !== undefined;
  const parsed = !hasStructured ? parseMarriageOccurrenceFields(entry.occurrence) : null;
  const src = hasStructured ? entry : parsed;

  if (!src) {
    return esc(entry.occurrence);
  }

  const wName = (src.wife_name ?? '').trim().toUpperCase();
  const wFather = (src.wife_father ?? '').trim();
  const wMother = (src.wife_mother ?? '').trim();
  const wVill = (src.wife_vill ?? '').trim();
  const wPo = (src.wife_po ?? '').trim();
  const wPs = (src.wife_ps ?? '').trim();
  const wDist = (src.wife_dist ?? '').trim();
  const mDate = (src.marriage_date ?? '').trim();
  const mRites = (src.marriage_rites ?? '').trim() || 'Islamic rites';
  const mAuth = (src.marriage_auth ?? '').trim() || 'Nikahnama and AOC';

  const hasAny =
    wName || wFather || wMother || wVill || wPo || wPs || wDist || mDate;
  if (!hasAny) return esc(entry.occurrence);

  const parents = [wFather, wMother].filter(Boolean).map(esc).join(' &amp; ');
  const addrParts = [
    wVill ? `Vill: ${esc(wVill)}` : '',
    wPo ? `PO: ${esc(wPo)}` : '',
    wPs ? `PS: ${esc(wPs)}` : '',
    wDist ? `Dist: ${esc(wDist)}` : '',
  ].filter(Boolean);

  let html = `Married to <strong>'${esc(wName || '___')}'</strong>`;
  if (parents) html += ` D/O ${parents}`;
  if (addrParts.length > 0) html += `, ${addrParts.join(', ')}`;
  if (mDate) html += ` on <strong>${esc(mDate)}</strong>`;
  html += ` according to the ${esc(mRites)}. Auth: ${esc(mAuth)}.`;
  return html;
}

function renderBoxEntryTable(
  itemNum: number,
  entry: PorOccurrenceEntry,
  isMarriage = false,
): string {
  const leftLabel = `${itemNum}.&nbsp;&nbsp;&nbsp;BD/${esc(entry.bd_no)} ${esc(entry.rank)} ${esc(entry.name)}${entry.trade_gp ? `, ${esc(entry.trade_gp)}` : ''}`;
  const rightHtml = isMarriage
    ? renderMarriageOccurrenceHtml(entry)
    : esc(entry.occurrence);
  return `<table class="om-form-grid om-por-compact" style="width: 100%; table-layout: fixed; box-sizing: border-box; border-collapse: collapse; margin: 0 0 6px 0; font-size: 9.5pt; line-height: 1.22;">
  <tbody>
    <tr>
      <td style="width: 31%; text-align: left;">${leftLabel}</td>
      <td style="width: 69%; text-align: left;">${rightHtml}</td>
    </tr>
  </tbody>
</table>`;
}

function renderClosingBlock(data: PorCombinedData): string {
  const part2 = esc(data.part2_text || 'Nil');
  const sigName = esc((data.signer_name || 'SHAMIM AHMED').toUpperCase());
  const sigRank = esc(data.signer_rank || 'MWO');
  const sigAppt = esc(data.signer_appt || 'For AOC');
  const distrRows = (data.distr_rows?.length ? data.distr_rows : DEFAULT_POR_COMBINED_DISTR)
    .map(
      (d, idx) => `    <tr>
      <td style="width: 5%; padding: 0;">${idx + 1}.</td>
      <td style="width: 24%; padding: 0;">${esc(d.office)}</td>
      <td style="width: 4%; text-align: center; padding: 0;">-</td>
      <td style="width: 15%; padding: 0;">${esc(d.copies)}</td>
      <td style="width: 52%; padding: 0;"></td>
    </tr>`,
    )
    .join('\n');

  return `<p style="text-align: center; margin: 10px 0 8px 0; line-height: 1.25; font-size: 10pt;"><strong><u>PART &ndash; II</u></strong><br>${part2}</p>
<table class="om-layout-table" style="width: 100%; margin: 0 0 8px 0; font-size: 10pt;">
  <tbody>
    <tr>
      <td style="width: 56%;"></td>
      <td style="width: 44%; text-align: right; vertical-align: top;">
        <div class="om-right-stamp" style="display: inline-block; text-align: left;">
          <p style="text-align: left; margin: 32px 0 0 0; line-height: 1.25;"><strong>${sigName}</strong><br><span class="om-sig-sub">${sigRank}<br>${sigAppt}</span></p>
        </div>
      </td>
    </tr>
  </tbody>
</table>
<p style="margin: 0 0 2px 0; font-size: 10pt;">Distr:</p>
<table class="om-layout-table" style="width: 100%; margin: 0; font-size: 10pt;">
  <tbody>
${distrRows}
  </tbody>
</table>`;
}

export function renderPorCombinedHtml(data: PorCombinedData): string {
  const pages: string[][] = [[]];
  let currentUnits = 0;

  const pushPageBreak = () => {
    pages.push([]);
    currentUnits = 0;
  };

  const addChunk = (chunk: PageChunk) => {
    if (currentUnits > 0 && currentUnits + chunk.units > MAX_PAGE_UNITS) {
      pushPageBreak();
    }
    pages[pages.length - 1].push(chunk.html);
    currentUnits += chunk.units;
  };

  const addSplitTable = <T>(
    sectionTitle: string,
    sectionStartedRef: { started: boolean },
    introNum: number,
    introText: string,
    theadHtml: string,
    headerUnits: number,
    rows: T[],
    renderRow: (r: T) => string,
    rowUnits = 1.28,
    tableMarginStyle = 'width: 100%; table-layout: fixed; box-sizing: border-box; margin: 0 0 6px 0;',
  ) => {
    // Header/row unit weights are scaled to match the real rendered height
    // (the raw weights overestimated fixed blocks and wasted page space).
    const hdrUnits = headerUnits * 0.75;
    const rowU = rowUnits * 0.9;
    const introUnits = estimateParagraphUnits(introText);
    const minNeeded = (sectionStartedRef.started ? 0 : 1.8) + introUnits + hdrUnits + rowU * 2;
    if (currentUnits > 0 && currentUnits + minNeeded > MAX_PAGE_UNITS) {
      pushPageBreak();
      sectionStartedRef.started = false;
    }

    if (!sectionStartedRef.started) {
      addChunk({ units: 1.6, html: renderSectionHeading(sectionTitle) });
      sectionStartedRef.started = true;
    }
    addChunk({ units: introUnits, html: renderNumberedIntro(introNum, introText) });

    let idx = 0;
    while (idx < rows.length) {
      const remainingUnits = Math.max(4, MAX_PAGE_UNITS - currentUnits - hdrUnits - 1.0);
      const maxRowsHere = Math.max(1, Math.floor(remainingUnits / rowU));
      const slice = rows.slice(idx, idx + maxRowsHere);
      const tableHtml = `<table class="om-form-grid om-por-compact" style="${tableMarginStyle} border-collapse: collapse; font-size: 9.2pt; line-height: 1.15;">
  <tbody>
${theadHtml}
${slice.map(renderRow).join('\n')}
  </tbody>
</table>`;
      pages[pages.length - 1].push(tableHtml);
      currentUnits += hdrUnits + slice.length * rowU;
      idx += slice.length;
      if (idx < rows.length) {
        pushPageBreak();
        pages[pages.length - 1].push(renderSectionHeading(`${sectionTitle} (CONT'D)`));
        currentUnits += 1.6;
      }
    }
  };

  // PART-I Header on Page 1
  addChunk({
    units: 1.6,
    html: `<p style="text-align: center; margin: 2px 0 4px 0; font-size: 10.5pt;"><strong><u>PART &ndash; I</u></strong></p>`,
  });

  let itemNo = 1;
  const cSectionStarted = { started: false };
  const showCAllowances = data.c_allce_enabled !== false;
  const isLeaveVisible = data.leave_enabled;
  const isMarriageVisible = data.occurrences_enabled !== false && data.marriage_enabled !== false;

  const leaveIdSet = new Set(
    data.leave_rows.map((l) => l.id).filter((id): id is string => Boolean(id)),
  );
  const marriageIdSet = new Set(
    data.marriage_entries.map((m) => m.id).filter((id): id is string => Boolean(id)),
  );

  const visibleTjraRows = isLeaveVisible
    ? data.tjra_rows
    : data.tjra_rows.filter((r) => !(r.leaveId && leaveIdSet.has(r.leaveId)));
  const livingInLeaveIds = new Set(
    data.leave_rows
      .filter((l) => !isLeaveLivingOut(l))
      .map((l) => l.id)
      .filter((id): id is string => Boolean(id)),
  );
  const visibleMlrContRows = data.mlr_cont_rows.filter((r) => {
    // MLR Cont only applies to Living Out (L/O) personnel — L/In rows never print here.
    if (r.leaveId && livingInLeaveIds.has(r.leaveId)) return false;
    if (!isLeaveVisible && r.leaveId && leaveIdSet.has(r.leaveId)) return false;
    return true;
  });
  const visibleHraRows = isMarriageVisible
    ? data.hra_rows
    : data.hra_rows.filter((r) => !(r.marriageId && marriageIdSet.has(r.marriageId)));

  // 1. TJRA / LRA
  if (showCAllowances && data.tjra_enabled && visibleTjraRows.length > 0) {
    addSplitTable(
      "'C'- ALLCE AUTH/CEASED",
      cSectionStarted,
      itemNo++,
      data.tjra_intro,
      `    <tr>
      <th style="width: 10%; text-align: center;">BD No</th>
      <th style="width: 8%; text-align: center;">Rank</th>
      <th style="width: 28%; text-align: center;">Name</th>
      <th style="width: 17%; text-align: center;">Trade</th>
      <th style="width: 7%; text-align: center;">TJRA</th>
      <th style="width: 7%; text-align: center;">LRA</th>
      <th style="width: 7%; text-align: center;">Total</th>
      <th style="width: 16%; text-align: center;">Places</th>
    </tr>`,
      1.8,
      sortBySeniority(visibleTjraRows),
      (r) => `    <tr>
      <td style="text-align: center;">${esc(r.bd_no)}</td>
      <td style="text-align: center;">${esc(r.rank)}</td>
      <td style="text-align: left;">${esc(r.name)}</td>
      <td style="text-align: left;">${esc(r.trade)}</td>
      <td style="text-align: center;">${esc(r.tjra)}</td>
      <td style="text-align: center;">${esc(r.lra)}</td>
      <td style="text-align: center;">${esc(r.total)}</td>
      <td style="text-align: left;">${esc(r.places)}</td>
    </tr>`,
      1.26,
      'width: 100%; table-layout: fixed; box-sizing: border-box; margin: 0 0 6px 0;',
    );
  }

  // 2. MLR Auth
  if (showCAllowances && data.mlr_auth_enabled && data.mlr_auth_rows.length > 0) {
    addSplitTable(
      "'C'- ALLCE AUTH/CEASED",
      cSectionStarted,
      itemNo++,
      data.mlr_auth_intro,
      `    <tr>
      <th style="width: 14%; text-align: center;">BD No</th>
      <th style="width: 10%; text-align: center;">Rank</th>
      <th style="width: 36%; text-align: center;">Name</th>
      <th style="width: 22%; text-align: center;">Trade</th>
      <th style="width: 18%; text-align: center;">Wef</th>
    </tr>`,
      1.8,
      sortBySeniority(data.mlr_auth_rows),
      (r) => `    <tr>
      <td style="text-align: center;">${esc(r.bd_no)}</td>
      <td style="text-align: center;">${esc(r.rank)}</td>
      <td style="text-align: left;">${esc(r.name)}</td>
      <td style="text-align: left;">${esc(r.trade)}</td>
      <td style="text-align: center;">${esc(r.wef)}</td>
    </tr>`,
      1.3,
      'width: 100%; table-layout: fixed; box-sizing: border-box; margin: 0 0 6px 0;',
    );
  }

  // 3. MLR Ceased & Cont
  if (showCAllowances && data.mlr_cont_enabled && visibleMlrContRows.length > 0) {
    addSplitTable(
      "'C'- ALLCE AUTH/CEASED",
      cSectionStarted,
      itemNo++,
      data.mlr_cont_intro,
      `    <tr>
      <th style="width: 12%; text-align: center;">BD No</th>
      <th style="width: 9%; text-align: center;">Rank</th>
      <th style="width: 33%; text-align: center;">Name</th>
      <th style="width: 18%; text-align: center;">Trade</th>
      <th style="width: 14%; text-align: center;">Dt Ceased</th>
      <th style="width: 14%; text-align: center;">Dt Cont</th>
    </tr>`,
      1.8,
      sortBySeniority(visibleMlrContRows),
      (r) => `    <tr>
      <td style="text-align: center;">${esc(r.bd_no)}</td>
      <td style="text-align: center;">${esc(r.rank)}</td>
      <td style="text-align: left;">${esc(r.name)}</td>
      <td style="text-align: left;">${esc(r.trade)}</td>
      <td style="text-align: center;">${esc(r.dt_ceased)}</td>
      <td style="text-align: center;">${esc(r.dt_cont)}</td>
    </tr>`,
      1.3,
      'width: 100%; table-layout: fixed; box-sizing: border-box; margin: 0 0 6px 0;',
    );
  }

  // 4. Recreation Allowance
  if (showCAllowances && data.rec_allce_enabled && data.rec_allce_rows.length > 0) {
    addSplitTable(
      "'C'- ALLCE AUTH/CEASED",
      cSectionStarted,
      itemNo++,
      data.rec_allce_intro,
      `    <tr>
      <th rowspan="2" style="width: 12%; text-align: center; vertical-align: middle;">BD No</th>
      <th rowspan="2" style="width: 8%; text-align: center; vertical-align: middle;">Rank</th>
      <th rowspan="2" style="width: 34%; text-align: center; vertical-align: middle;">Name</th>
      <th rowspan="2" style="width: 20%; text-align: center; vertical-align: middle;">Trade</th>
      <th colspan="2" style="width: 26%; text-align: center;">Last R/L Availed</th>
    </tr>
    <tr>
      <th style="width: 13%; text-align: center;">From</th>
      <th style="width: 13%; text-align: center;">To</th>
    </tr>`,
      2.9,
      sortBySeniority(data.rec_allce_rows),
      (r) => `    <tr>
      <td style="text-align: center;">${esc(r.bd_no)}</td>
      <td style="text-align: center;">${esc(r.rank)}</td>
      <td style="text-align: left;">${esc(r.name)}</td>
      <td style="text-align: left;">${esc(r.trade)}</td>
      <td style="text-align: center;">${esc(r.last_from)}</td>
      <td style="text-align: center;">${esc(r.last_to)}</td>
    </tr>`,
      1.3,
      'width: 100%; table-layout: fixed; box-sizing: border-box; margin: 0 0 6px 0;',
    );
  }

  // 5. HRA Marriage
  if (showCAllowances && data.hra_enabled && visibleHraRows.length > 0) {
    addSplitTable(
      "'C'- ALLCE AUTH/CEASED",
      cSectionStarted,
      itemNo++,
      data.hra_intro,
      `    <tr>
      <th style="width: 14%; text-align: center;">BD No</th>
      <th style="width: 10%; text-align: center;">Rank</th>
      <th style="width: 36%; text-align: center;">Name</th>
      <th style="width: 22%; text-align: center;">Trade</th>
      <th style="width: 18%; text-align: center;">Wef</th>
    </tr>`,
      1.8,
      sortBySeniority(visibleHraRows),
      (r) => `    <tr>
      <td style="text-align: center;">${esc(r.bd_no)}</td>
      <td style="text-align: center;">${esc(r.rank)}</td>
      <td style="text-align: left;">${esc(r.name)}</td>
      <td style="text-align: left;">${esc(r.trade)}</td>
      <td style="text-align: center;">${esc(r.wef)}</td>
    </tr>`,
      1.3,
      'width: 100%; table-layout: fixed; box-sizing: border-box; margin: 0 0 6px 0;',
    );
  }

  // 6. 'K'- LEAVE
  if (data.leave_enabled && data.leave_rows.length > 0) {
    const kSectionStarted = { started: false };
    addSplitTable(
      "'K'- LEAVE",
      kSectionStarted,
      itemNo++,
      data.leave_intro,
      `    <tr>
      <th style="width: 10%; text-align: center;">BD No</th>
      <th style="width: 7%; text-align: center;">Rank</th>
      <th style="width: 26%; text-align: center;">Name</th>
      <th style="width: 17%; text-align: center;">Trade</th>
      <th style="width: 11%; text-align: center;">From</th>
      <th style="width: 11%; text-align: center;">To</th>
      <th style="width: 9%; text-align: center;">No of days</th>
      <th style="width: 9%; text-align: center;">kinds of lve</th>
    </tr>`,
      2.3,
      sortBySeniority(data.leave_rows),
      (r) => `    <tr>
      <td style="text-align: center;">${esc(r.bd_no)}</td>
      <td style="text-align: center;">${esc(r.rank)}</td>
      <td style="text-align: left;">${esc(r.name)}</td>
      <td style="text-align: left;">${esc(r.trade)}</td>
      <td style="text-align: center;">${esc(r.from)}</td>
      <td style="text-align: center;">${esc(r.to)}</td>
      <td style="text-align: center;">${esc(r.days)}</td>
      <td style="text-align: center;">${esc(r.kind)}</td>
    </tr>`,
      1.26,
      'width: 100%; table-layout: fixed; box-sizing: border-box; margin: 0 0 6px 0;',
    );
  }

  // Helper for boxed occurrence sections ('L', 'M', 'N', 'W')
  const addOccurrenceSection = (
    sectionTitle: string,
    entries: PorOccurrenceEntry[],
    isMarriage = false,
  ) => {
    if (!entries || entries.length === 0) return;
    const firstUnits = estimateBoxEntryUnits(entries[0].occurrence);
    if (currentUnits > 0 && currentUnits + 1.8 + firstUnits > MAX_PAGE_UNITS) {
      pushPageBreak();
    }
    addChunk({ units: 1.6, html: renderSectionHeading(sectionTitle) });

    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      const u = estimateBoxEntryUnits(entry.occurrence);
      if (currentUnits > 0 && currentUnits + u > MAX_PAGE_UNITS) {
        pushPageBreak();
        pages[pages.length - 1].push(renderSectionHeading(`${sectionTitle} (CONT'D)`));
        currentUnits += 1.6;
      }
      pages[pages.length - 1].push(renderBoxEntryTable(itemNo++, entry, isMarriage));
      currentUnits += u;
    }
  };

  if (data.occurrences_enabled !== false) {
    if (data.marriage_enabled !== false) {
      addOccurrenceSection("'L'- MARRIAGE/DIVORCE AND DEATH OF WIFE", sortBySeniority(data.marriage_entries), true);
    }
    if (data.child_enabled !== false) {
      addOccurrenceSection("'M'- CHILD BIRTH/DEATH", sortBySeniority(data.child_entries));
    }
    if (data.name_change_enabled !== false) {
      addOccurrenceSection("'N' CHANGE OF NAME", sortBySeniority(data.name_change_entries));
    }
    if (data.punishment_enabled !== false) {
      addOccurrenceSection("'W'- PUNISHMENT", sortBySeniority(data.punishment_entries));
    }
  }

  // Closing block (PART-II, Signatory, Distr) — keep it on the current page
  // whenever it can fit; only spill to a new page when the page is truly full.
  // Estimated from its real content: PART-II text + signature block + one
  // unit per distribution row beyond the default five.
  const closingDistrCount = (data.distr_rows?.length
    ? data.distr_rows
    : DEFAULT_POR_COMBINED_DISTR
  ).length;
  const closingPart2Lines = Math.max(
    1,
    Math.ceil((data.part2_text || 'Nil').length / 100),
  );
  const closingUnits =
    8.5 + closingDistrCount * 0.95 + (closingPart2Lines - 1) * 0.95;
  if (currentUnits > 0 && currentUnits + closingUnits > MAX_PAGE_UNITS) {
    pushPageBreak();
  }
  pages[pages.length - 1].push(renderClosingBlock(data));

  const totalPages = pages.length;
  return pages
    .map((pageChunks, idx) => {
      const pageNum = idx + 1;
      const contdFooter =
        pageNum < totalPages
          ? `<p style="text-align: right; margin: 6px 0 0 0; font-size: 9.5pt;">Cont'd to Page-${String(pageNum + 1).padStart(2, '0')}</p>`
          : '';
      return `${renderPageTopHeader(data, pageNum)}\n${pageChunks.join('\n')}${contdFooter}`;
    })
    .join('\n<hr class="om-page-break" />\n');
}
