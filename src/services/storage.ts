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
  Template,
} from '../types/models';
import {
  AirmanUpsertPayload,
  isBanglaScriptText,
  normalizeBdNo,
  toEnglishRank,
  toEnglishTrade,
} from '../utils/airmenDatabase';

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

  exportBackup(): Promise<OfficeMateBackupPayload>;
  importBackup(payload: OfficeMateBackupPayload): Promise<void>;
}

class OfficeMateDB extends Dexie {
  templates!: Table<Template, string>;
  personnel!: Table<Person, string>;
  signers!: Table<Signer, string>;
  documents!: Table<GeneratedDocument, string>;
  settings!: Table<AppSettings, string>;

  constructor() {
    super('officemate_db');
    this.version(1).stores({
      templates: 'id, name, category, updatedAt',
      personnel: 'id, bd_no, rank, name, unit, trade',
      signers: 'id, role, name, isDefault',
      documents: 'id, templateId, personId, createdAt',
      settings: 'id',
    });
  }
}

const db = new OfficeMateDB();

class DexieStorageService implements StorageService {
  private seeded = false;

  async seedInitialData(): Promise<void> {
    if (this.seeded) return;
    const settingsCount = await db.settings.count();
    if (settingsCount === 0) {
      await db.settings.put(DEFAULT_SETTINGS);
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
      await db.personnel.bulkPut(INITIAL_PERSONNEL);
    }

    this.seeded = true;
  }

  async getTemplates(): Promise<Template[]> {
    await this.seedInitialData();
    return db.templates.orderBy('updatedAt').reverse().toArray();
  }

  async getTemplate(id: string): Promise<Template | undefined> {
    await this.seedInitialData();
    return db.templates.get(id);
  }

  async saveTemplate(template: Template): Promise<void> {
    await db.templates.put({
      ...template,
      updatedAt: new Date().toISOString(),
    });
  }

  async deleteTemplate(id: string): Promise<void> {
    await db.templates.delete(id);
  }

  async getPeople(): Promise<Person[]> {
    await this.seedInitialData();
    return db.personnel.orderBy('name').toArray();
  }

  async savePerson(person: Person): Promise<void> {
    await db.personnel.put({
      ...person,
      updatedAt: new Date().toISOString(),
    });
  }

  async upsertPersonByBdNo(
    input: AirmanUpsertPayload,
    settings?: Pick<AppSettings, 'ranks' | 'ranksBn' | 'trades' | 'tradesBn' | 'defaultUnit'>,
  ): Promise<Person | null> {
    await this.seedInitialData();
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
        unit: incomingUnit || settings?.defaultUnit || DEFAULT_SETTINGS.defaultUnit,
        trade: incomingTrade,
        phone: '',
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
    const nextUnit = incomingUnit || existing.unit || settings?.defaultUnit || DEFAULT_SETTINGS.defaultUnit;
    const nextBd = existing.bd_no || normBd;

    if (
      nextBd === existing.bd_no &&
      nextRank === existing.rank &&
      nextName === existing.name &&
      (nextNameBn ?? '') === (existing.name_bn ?? '') &&
      nextTrade === existing.trade &&
      nextUnit === existing.unit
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
      updatedAt: now,
    };
    await db.personnel.put(updated);
    return updated;
  }

  async bulkSavePeople(people: Person[]): Promise<void> {
    await db.personnel.bulkPut(people);
  }

  async deletePerson(id: string): Promise<void> {
    await db.personnel.delete(id);
  }

  async getSigners(): Promise<Signer[]> {
    await this.seedInitialData();
    return db.signers.toArray();
  }

  async saveSigner(signer: Signer): Promise<void> {
    await db.signers.put(signer);
  }

  async deleteSigner(id: string): Promise<void> {
    await db.signers.delete(id);
  }

  async getDocuments(): Promise<GeneratedDocument[]> {
    await this.seedInitialData();
    return db.documents.orderBy('createdAt').reverse().toArray();
  }

  async saveDocument(doc: GeneratedDocument): Promise<void> {
    await db.documents.put({
      ...doc,
      updatedAt: new Date().toISOString(),
    });
  }

  async deleteDocument(id: string): Promise<void> {
    await db.documents.delete(id);
  }

  async getSettings(): Promise<AppSettings> {
    await this.seedInitialData();
    const s = await db.settings.get('default');
    if (!s) return DEFAULT_SETTINGS;
    return {
      ...DEFAULT_SETTINGS,
      ...s,
      ranks: s.ranks?.length ? s.ranks : DEFAULT_BAF_RANKS,
      ranksBn: s.ranksBn?.length ? s.ranksBn : DEFAULT_BAF_RANKS_BN,
      trades: s.trades?.length ? s.trades : DEFAULT_BAF_TRADES,
      tradesBn: s.tradesBn?.length ? s.tradesBn : DEFAULT_BAF_TRADES_BN,
    };
  }

  async saveSettings(settings: AppSettings): Promise<void> {
    await db.settings.put({ ...settings, id: 'default' });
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
