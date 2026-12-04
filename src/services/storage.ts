import Dexie, { Table } from 'dexie';
import {
  DEFAULT_BAF_RANKS,
  DEFAULT_BAF_RANKS_BN,
  DEFAULT_BAF_TRADES,
  DEFAULT_BAF_TRADES_BN,
  DEFAULT_SETTINGS,
  INITIAL_PERSONNEL,
  INITIAL_SIGNERS,
  INITIAL_TEMPLATES,
} from '../data/seedData';
import {
  AppSettings,
  GeneratedDocument,
  Person,
  Signer,
  StoredDownload,
  Template,
} from '../types/models';
import {
  AirmanUpsertPayload,
  isBanglaScriptText,
  normalizeBdNo,
  toEnglishRank,
  toEnglishTrade,
} from '../utils/airmenDatabase';
import { transliterateToBangla } from '../utils/bengaliPhonetic';
import { normalizeUserScopeKey } from '../utils/userScopedStorage';

export interface OfficeMateBackupPayload {
  version: number;
  exportedAt: string;
  templates: Template[];
  personnel: Person[];
  signers: Signer[];
  documents: GeneratedDocument[];
  settings: AppSettings;
}

export interface StorageService {
  setActiveUser(
    userKey: string,
    seedMember?: Person | null,
    globalSettings?: AppSettings,
  ): Promise<void>;
  getActiveUserKey(): string;
  seedInitialData(): Promise<void>;
  getTemplates(): Promise<Template[]>;
  getTemplate(id: string): Promise<Template | undefined>;
  saveTemplate(template: Template): Promise<void>;
  deleteTemplate(id: string): Promise<void>;

  getPeople(): Promise<Person[]>;
  savePerson(person: Person): Promise<void>;
  upsertPersonByBdNo(
    input: AirmanUpsertPayload,
    settings?: Pick<AppSettings, 'ranks' | 'ranksBn' | 'trades' | 'tradesBn' | 'defaultUnit'>,
  ): Promise<Person | null>;
  bulkSavePeople(people: Person[]): Promise<void>;
  deletePerson(id: string): Promise<void>;

  getSigners(): Promise<Signer[]>;
  saveSigner(signer: Signer): Promise<void>;
  deleteSigner(id: string): Promise<void>;

  getDocuments(): Promise<GeneratedDocument[]>;
  saveDocument(doc: GeneratedDocument): Promise<void>;
  deleteDocument(id: string): Promise<void>;

  getSettings(): Promise<AppSettings>;
  saveSettings(settings: AppSettings): Promise<void>;

  saveDownload(record: StoredDownload): Promise<void>;
  getDownloads(): Promise<StoredDownload[]>;
  deleteDownload(id: string): Promise<void>;
  clearDownloads(): Promise<void>;

  exportBackup(): Promise<OfficeMateBackupPayload>;
  importBackup(payload: OfficeMateBackupPayload): Promise<void>;
}

class OfficeMateDB extends Dexie {
  templates!: Table<Template, string>;
  personnel!: Table<Person, string>;
  signers!: Table<Signer, string>;
  documents!: Table<GeneratedDocument, string>;
  settings!: Table<AppSettings, string>;
  downloads!: Table<StoredDownload, string>;

  constructor(dbName: string) {
    super(dbName);
    this.version(1).stores({
      templates: 'id, name, category, updatedAt',
      personnel: 'id, bd_no, rank, name, unit, trade',
      signers: 'id, role, name, isDefault',
      documents: 'id, templateId, personId, createdAt',
      settings: 'id',
    });
    this.version(2).stores({
      downloads: 'id, createdAt',
    });
  }
}

class DexieStorageService implements StorageService {
  private currentScope = 'default';
  private dbByScope = new Map<string, OfficeMateDB>();
  private seededScopes = new Set<string>();
  private seedMemberByScope = new Map<string, Person | null>();
  private globalSettingsByScope = new Map<string, AppSettings>();
  private upsertQueue: Promise<unknown> = Promise.resolve();

  private getDb(scope = this.currentScope): OfficeMateDB {
    let instance = this.dbByScope.get(scope);
    if (!instance) {
      const dbName =
        scope === 'default'
          ? 'officemate_db'
          : `officemate_workspace_${scope}`;
      instance = new OfficeMateDB(dbName);
      this.dbByScope.set(scope, instance);
    }
    return instance;
  }

  getActiveUserKey(): string {
    return this.currentScope;
  }

  async setActiveUser(
    userKey: string,
    seedMember?: Person | null,
    globalSettings?: AppSettings,
  ): Promise<void> {
    const scope = normalizeUserScopeKey(userKey);
    this.currentScope = scope;
    if (seedMember !== undefined) {
      this.seedMemberByScope.set(scope, seedMember);
    }
    if (globalSettings !== undefined) {
      this.globalSettingsByScope.set(scope, globalSettings);
    }
    await this.seedInitialData();
  }

  async seedInitialData(): Promise<void> {
    const scope = this.currentScope;
    if (this.seededScopes.has(scope)) return;

    const db = this.getDb(scope);
    const inheritedGlobal = this.globalSettingsByScope.get(scope);
    const seedMember = this.seedMemberByScope.get(scope);

    const settingsCount = await db.settings.count();
    if (settingsCount === 0) {
      const memberUnit = seedMember?.unit?.trim();
      const initialSettings: AppSettings = {
        ...DEFAULT_SETTINGS,
        ...(inheritedGlobal
          ? {
              defaultUnit: memberUnit || inheritedGlobal.defaultUnit || DEFAULT_SETTINGS.defaultUnit,
              dateFormat: inheritedGlobal.dateFormat || DEFAULT_SETTINGS.dateFormat,
              ranks: inheritedGlobal.ranks?.length
                ? inheritedGlobal.ranks
                : DEFAULT_BAF_RANKS,
              ranksBn: inheritedGlobal.ranksBn?.length
                ? inheritedGlobal.ranksBn
                : DEFAULT_BAF_RANKS_BN,
              trades: inheritedGlobal.trades?.length
                ? inheritedGlobal.trades
                : DEFAULT_BAF_TRADES,
              tradesBn: inheritedGlobal.tradesBn?.length
                ? inheritedGlobal.tradesBn
                : DEFAULT_BAF_TRADES_BN,
              themeMode: inheritedGlobal.themeMode ?? DEFAULT_SETTINGS.themeMode,
              animationPace:
                inheritedGlobal.animationPace ?? DEFAULT_SETTINGS.animationPace,
              loginPortalEnabled:
                inheritedGlobal.loginPortalEnabled ?? DEFAULT_SETTINGS.loginPortalEnabled,
            }
          : memberUnit
            ? { defaultUnit: memberUnit }
            : {}),
        id: 'default',
        pinEnabled: false,
        pinCode: '',
      };
      await db.settings.put(initialSettings);
    } else {
      const existingSettings = await db.settings.get('default');
      if (existingSettings) {
        let changed = false;
        const patched = { ...existingSettings };
        if (patched.defaultFont === 'Times New Roman') {
          patched.defaultFont = 'Arial';
          patched.defaultFontSize = 12;
          changed = true;
        }
        const isLegacyDefaultRanks =
          Array.isArray(patched.ranks) &&
          patched.ranks.length >= 10 &&
          patched.ranks[0] === 'AC2' &&
          patched.ranks.includes('AVM');
        if (isLegacyDefaultRanks || !Array.isArray(patched.ranks) || patched.ranks.length === 0) {
          patched.ranks = [...DEFAULT_BAF_RANKS];
          changed = true;
        }
        if (!Array.isArray(patched.ranksBn) || patched.ranksBn.length === 0) {
          patched.ranksBn = [...DEFAULT_BAF_RANKS_BN];
          changed = true;
        }
        if (!Array.isArray(patched.trades) || patched.trades.length === 0) {
          patched.trades = [...DEFAULT_BAF_TRADES];
          changed = true;
        }
        if (!Array.isArray(patched.tradesBn) || patched.tradesBn.length === 0) {
          patched.tradesBn = [...DEFAULT_BAF_TRADES_BN];
          changed = true;
        }
        if (changed) {
          await db.settings.put(patched);
        }
      }
    }

    const templatesCount = await db.templates.count();
    if (templatesCount === 0) {
      await db.templates.bulkPut(INITIAL_TEMPLATES);
    } else {
      for (const latestTpl of INITIAL_TEMPLATES) {
        const existingTpl = await db.templates.get(latestTpl.id);
        if (!existingTpl || existingTpl.updatedAt !== latestTpl.updatedAt) {
          await db.templates.put(latestTpl);
        }
      }
    }

    const signersCount = await db.signers.count();
    if (signersCount === 0) {
      await db.signers.bulkPut(INITIAL_SIGNERS);
    } else {
      const existingClerk = await db.signers.get('signer-clerk-1');
      if (existingClerk && existingClerk.bd_no === '445210') {
        const updatedClerk = INITIAL_SIGNERS.find((s) => s.id === 'signer-clerk-1');
        if (updatedClerk) await db.signers.put(updatedClerk);
      }
    }

    const peopleCount = await db.personnel.count();
    if (peopleCount === 0) {
      if (scope === 'default' || scope === 'master') {
        await db.personnel.bulkPut(INITIAL_PERSONNEL);
      } else if (seedMember) {
        await db.personnel.put({
          ...seedMember,
          id: seedMember.id || `person-${scope}`,
        });
      }
    }

    this.seededScopes.add(scope);
  }

  async getTemplates(): Promise<Template[]> {
    await this.seedInitialData();
    return this.getDb().templates.orderBy('updatedAt').reverse().toArray();
  }

  async getTemplate(id: string): Promise<Template | undefined> {
    await this.seedInitialData();
    return this.getDb().templates.get(id);
  }

  async saveTemplate(template: Template): Promise<void> {
    await this.seedInitialData();
    await this.getDb().templates.put({
      ...template,
      updatedAt: new Date().toISOString(),
    });
  }

  async deleteTemplate(id: string): Promise<void> {
    await this.seedInitialData();
    await this.getDb().templates.delete(id);
  }

  async getPeople(): Promise<Person[]> {
    await this.seedInitialData();
    return this.getDb().personnel.orderBy('name').toArray();
  }

  async savePerson(person: Person): Promise<void> {
    await this.seedInitialData();
    await this.getDb().personnel.put({
      ...person,
      updatedAt: new Date().toISOString(),
    });
  }

  async upsertPersonByBdNo(
    input: AirmanUpsertPayload,
    settings?: Pick<AppSettings, 'ranks' | 'ranksBn' | 'trades' | 'tradesBn' | 'defaultUnit'>,
  ): Promise<Person | null> {
    const task = this.upsertQueue.then(() => this.performUpsertPersonByBdNo(input, settings));
    this.upsertQueue = task.catch(() => undefined);
    return task;
  }

  private async performUpsertPersonByBdNo(
    input: AirmanUpsertPayload,
    settings?: Pick<AppSettings, 'ranks' | 'ranksBn' | 'trades' | 'tradesBn' | 'defaultUnit'>,
  ): Promise<Person | null> {
    await this.seedInitialData();
    const db = this.getDb();
    const normBd = normalizeBdNo(input.bd_no);
    if (!normBd || normBd.length < 3) return null;

    const all = await db.personnel.toArray();
    const existing = all.find((p) => normalizeBdNo(p.bd_no) === normBd);

    const incomingRank = toEnglishRank(input.rank, settings?.ranks, settings?.ranksBn);
    const incomingTrade = toEnglishTrade(input.trade, settings?.trades, settings?.tradesBn);
    const rawName = (input.name ?? '').trim();
    const incomingNameEn = rawName && !isBanglaScriptText(rawName) ? rawName : '';
    const rawNameBn = (input.name_bn ?? '').trim();
    const incomingNameBn = rawNameBn || (isBanglaScriptText(rawName) ? rawName : '');
    const incomingUnit = (input.unit ?? '').trim();
    const now = new Date().toISOString();

    if (!existing) {
      if (!incomingNameEn && !incomingNameBn) return null;
      const created: Person = {
        id: `person-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        bd_no: normBd,
        rank: incomingRank,
        name: incomingNameEn || incomingNameBn,
        name_bn: incomingNameBn || undefined,
        unit: incomingUnit || settings?.defaultUnit || '',
        trade: incomingTrade,
        phone: (input.phone ?? '').trim(),
        permanent_district: (input.permanent_district ?? '').trim() || undefined,
        permanent_district_bn: (input.permanent_district ?? '').trim()
          ? transliterateToBangla((input.permanent_district ?? '').trim())
          : undefined,
        notes: '',
        createdAt: now,
        updatedAt: now,
      };
      await db.personnel.put(created);
      return created;
    }

    const nextRank = incomingRank || existing.rank;
    const nextName = incomingNameEn || existing.name;
    const nextNameBn = incomingNameBn || existing.name_bn;
    const nextTrade = incomingTrade || existing.trade;
    const nextUnit =
      incomingUnit && (!existing.unit || !isBanglaScriptText(incomingUnit))
        ? incomingUnit
        : existing.unit || incomingUnit || settings?.defaultUnit || '';
    const nextBd = existing.bd_no || normBd;
    const incomingPhone = (input.phone ?? '').trim();
    const nextPhone = incomingPhone || existing.phone;
    const incomingDistrict = (input.permanent_district ?? '').trim();
    const nextDistrict = incomingDistrict || existing.permanent_district;
    const nextDistrictBn = incomingDistrict
      ? transliterateToBangla(incomingDistrict)
      : existing.permanent_district_bn;

    if (
      nextBd === existing.bd_no &&
      nextRank === existing.rank &&
      nextName === existing.name &&
      (nextNameBn ?? '') === (existing.name_bn ?? '') &&
      nextTrade === existing.trade &&
      nextUnit === existing.unit &&
      (nextPhone ?? '') === (existing.phone ?? '') &&
      (nextDistrict ?? '') === (existing.permanent_district ?? '')
    ) {
      return existing;
    }

    const updated: Person = {
      ...existing,
      bd_no: nextBd,
      rank: nextRank,
      name: nextName,
      name_bn: nextNameBn,
      trade: nextTrade,
      unit: nextUnit,
      phone: nextPhone,
      permanent_district: nextDistrict,
      permanent_district_bn: nextDistrictBn,
      updatedAt: now,
    };
    await db.personnel.put(updated);
    return updated;
  }

  async bulkSavePeople(people: Person[]): Promise<void> {
    await this.seedInitialData();
    await this.getDb().personnel.bulkPut(people);
  }

  async deletePerson(id: string): Promise<void> {
    await this.seedInitialData();
    await this.getDb().personnel.delete(id);
  }

  async getSigners(): Promise<Signer[]> {
    await this.seedInitialData();
    return this.getDb().signers.toArray();
  }

  async saveSigner(signer: Signer): Promise<void> {
    await this.seedInitialData();
    await this.getDb().signers.put(signer);
  }

  async deleteSigner(id: string): Promise<void> {
    await this.seedInitialData();
    await this.getDb().signers.delete(id);
  }

  async getDocuments(): Promise<GeneratedDocument[]> {
    await this.seedInitialData();
    return this.getDb().documents.orderBy('createdAt').reverse().toArray();
  }

  async saveDocument(doc: GeneratedDocument): Promise<void> {
    await this.seedInitialData();
    await this.getDb().documents.put({
      ...doc,
      updatedAt: new Date().toISOString(),
    });
  }

  async deleteDocument(id: string): Promise<void> {
    await this.seedInitialData();
    await this.getDb().documents.delete(id);
  }

  async getSettings(): Promise<AppSettings> {
    await this.seedInitialData();
    const s = await this.getDb().settings.get('default');
    if (!s) return DEFAULT_SETTINGS;
    return {
      ...DEFAULT_SETTINGS,
      ...s,
      ranks: s.ranks?.length ? s.ranks : DEFAULT_BAF_RANKS,
      ranksBn: s.ranksBn?.length ? s.ranksBn : DEFAULT_BAF_RANKS_BN,
      trades: s.trades?.length ? s.trades : DEFAULT_BAF_TRADES,
      tradesBn: s.tradesBn?.length ? s.tradesBn : DEFAULT_BAF_TRADES_BN,
      loginPortalEnabled: s.loginPortalEnabled ?? DEFAULT_SETTINGS.loginPortalEnabled,
      defaultMemberPin: s.defaultMemberPin || DEFAULT_SETTINGS.defaultMemberPin,
      masterUserId: s.masterUserId || DEFAULT_SETTINGS.masterUserId,
      registeredOffices: s.registeredOffices?.length
        ? s.registeredOffices
        : DEFAULT_SETTINGS.registeredOffices,
    };
  }

  async saveSettings(settings: AppSettings): Promise<void> {
    await this.seedInitialData();
    await this.getDb().settings.put({ ...settings, id: 'default' });
  }

  async saveDownload(record: StoredDownload): Promise<void> {
    const db = this.getDb();
    await db.downloads.put(record);
  }

  async getDownloads(): Promise<StoredDownload[]> {
    const db = this.getDb();
    const all = await db.downloads.toArray();
    return all.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async deleteDownload(id: string): Promise<void> {
    const db = this.getDb();
    await db.downloads.delete(id);
  }

  async clearDownloads(): Promise<void> {
    const db = this.getDb();
    await db.downloads.clear();
  }

  async exportBackup(): Promise<OfficeMateBackupPayload> {
    const [templates, personnel, signers, documents, settings] = await Promise.all([
      this.getTemplates(),
      this.getPeople(),
      this.getSigners(),
      this.getDocuments(),
      this.getSettings(),
    ]);

    const now = new Date().toISOString();
    await this.saveSettings({ ...settings, lastBackupAt: now });

    return {
      version: 1,
      exportedAt: now,
      templates,
      personnel,
      signers,
      documents,
      settings: { ...settings, lastBackupAt: now },
    };
  }

  async importBackup(payload: OfficeMateBackupPayload): Promise<void> {
    if (!payload || typeof payload !== 'object' || !Array.isArray(payload.templates)) {
      throw new Error('Invalid OfficeMate backup JSON file.');
    }

    const db = this.getDb();
    await db.transaction(
      'rw',
      [db.templates, db.personnel, db.signers, db.documents, db.settings],
      async () => {
        await db.templates.clear();
        await db.personnel.clear();
        await db.signers.clear();
        await db.documents.clear();
        await db.settings.clear();

        if (payload.templates?.length) await db.templates.bulkPut(payload.templates);
        if (payload.personnel?.length) await db.personnel.bulkPut(payload.personnel);
        if (payload.signers?.length) await db.signers.bulkPut(payload.signers);
        if (payload.documents?.length) await db.documents.bulkPut(payload.documents);
        await db.settings.put({
          ...(payload.settings || DEFAULT_SETTINGS),
          id: 'default',
        });
      },
    );
  }
}

export const storage: StorageService = new DexieStorageService();
