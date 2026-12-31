export type TemplateCategory =
  | 'Leave'
  | 'Allowance'
  | 'Certificate'
  | 'Application'
  | 'Letter'
  | 'Other';

export type FieldType =
  | 'text'
  | 'number'
  | 'date'
  | 'select'
  | 'textarea'
  | 'rank'
  | 'person'
  | 'signer'
  | 'auto';

export type AutoFormulaType = 'add_years' | 'add_days' | 'days_between' | 'cycle_end_3yr';

export type PersonProperty = 'bd_no' | 'rank' | 'name' | 'unit' | 'trade';

export type SignerProperty = 'bd_no' | 'rank' | 'name' | 'designation' | 'unit';

export interface AutoCalcConfig {
  formula: AutoFormulaType;
  sourceKey: string;
  secondaryKey?: string;
  offset?: number;
}

export interface ValidationRule {
  kind: 'bd_no' | 'after_field';
  afterFieldKey?: string;
}

export interface TemplateField {
  id: string;
  key: string;
  label: string;
  type: FieldType;
  required: boolean;
  defaultValue: string;
  options?: string[];
  helpText?: string;
  personProperty?: PersonProperty;
  signerRole?: string;
  signerProperty?: SignerProperty;
  autoConfig?: AutoCalcConfig;
  validation?: ValidationRule;
}

export interface PageMargins {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface PageSettings {
  size: 'A4' | 'Legal';
  margins: PageMargins;
  fontFamily: string;
  fontSize: number; // in pt
  lineHeight: number;
  headerText: string;
  footerText: string;
  showSignatureBlock: boolean;
  showCountersigned: boolean;
}

export interface Template {
  id: string;
  name: string;
  category: TemplateCategory;
  description: string;
  bodyHtml: string;
  fields: TemplateField[];
  pageSettings: PageSettings;
  isBuiltIn?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Person {
  id: string;
  bd_no: string;
  rank: string;
  name: string;
  name_bn?: string;
  unit: string;
  trade: string;
  phone?: string;
  /** Living status: 'L/In' or 'L/O'. */
  living_status?: string;
  /** Permanent address — district only. */
  permanent_district?: string;
  /** Permanent district, Bangla (auto-filled from the English district). */
  permanent_district_bn?: string;
  notes?: string;
  loginPin?: string;
  loginPinHash?: string;
  loginDisabled?: boolean;
  pinUpdatedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export type SignupRequestStatus = 'pending' | 'approved' | 'rejected';

export interface SignupRequest {
  id: string;
  bdNo: string;
  pinHash: string;
  rank: string;
  name: string;
  nameBn?: string;
  trade: string;
  unit: string;
  status: SignupRequestStatus;
  createdAt: string;
  updatedAt: string;
}

export interface Signer {
  id: string;
  role: string;
  bd_no: string;
  rank: string;
  name: string;
  designation: string;
  unit: string;
  isDefault?: boolean;
}

export interface GeneratedDocument {
  id: string;
  templateId: string;
  templateName: string;
  category: TemplateCategory;
  personId?: string;
  personSummary: {
    bd_no: string;
    rank: string;
    name: string;
  };
  values: Record<string, string>;
  renderedHtml: string;
  createdAt: string;
  updatedAt: string;
}

export type DateFormatOption =
  | 'DD Mon YY'
  | 'DD MMM YYYY'
  | 'DD/MM/YYYY'
  | 'YYYY-MM-DD';

export type ThemeMode = 'light' | 'dark' | 'system';
export type AnimationPace = 'relaxed' | 'normal' | 'minimal';

export interface RegisteredOffice {
  id: string;
  unitName: string;
  command?: string;
  createdAt: string;
}

export interface LoggedInSession {
  bd_no: string;
  rank: string;
  name: string;
  trade: string;
  unit: string;
  role: 'member' | 'master';
}

export type LoginLogStatus = 'success' | 'failed';
export type LoginLogRole = 'member' | 'master';

export interface LoginLogEntry {
  id: string;
  bdNo: string;
  rank: string;
  name: string;
  unit: string;
  role: LoginLogRole;
  status: LoginLogStatus;
  reason?: string;
  device: string;
  timestamp: string;
  source?: 'firebase' | 'local';
}

export interface AppSettings {
  id: 'default';
  defaultUnit: string;
  dateFormat: DateFormatOption;
  defaultFont: string;
  defaultFontSize: number;
  ranks: string[];
  ranksBn?: string[];
  trades?: string[];
  tradesBn?: string[];
  pinEnabled: boolean;
  pinCode: string;
  loginPortalEnabled?: boolean;
  defaultMemberPin?: string;
  masterUserId?: string;
  masterPasswordHash?: string;
  masterPinUpdatedAt?: string;
  registeredOffices?: RegisteredOffice[];
  backupReminderDays: number;
  lastBackupAt?: string;
  themeMode?: ThemeMode;
  animationPace?: AnimationPace;
}

export interface StoredDownload {
  id: string;
  filename: string;
  mimeType: string;
  size: number;
  kind: string;
  createdAt: string;
  blob: Blob;
}

export type NavRoute =
  | 'templates'
  | 'builder'
  | 'upload'
  | 'generate'
  | 'personnel'
  | 'batch'
  | 'history'
  | 'downloads'
  | 'settings'
  | 'tdy-register'
  | 'tdy-offr'
  | 'tdy-airmen'
  | 'tdy-prottoyon';
