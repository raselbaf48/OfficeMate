import Dexie, { Table } from 'dexie';
import {
  DEFAULT_BAF_RANKS,
  DEFAULT_BAF_RANKS_BN,
  DEFAULT_BAF_TRADES,
  DEFAULT_BAF_TRADES_BN,
  DEFAULT_SETTINGS,
  INITIAL_PERSONNEL,
} from '../data/seedData';
import { AppSettings, LoginLogEntry, Person, SignupRequest } from '../types/models';
import {
  AirmanUpsertPayload,
  isBanglaScriptText,
  normalizeBdNo,
  toEnglishRank,
  toEnglishTrade,
} from '../utils/airmenDatabase';
import { transliterateToBangla } from '../utils/bengaliPhonetic';

export const LOGIN_LOGS_UPDATED_EVENT = 'officemate:login-logs-updated';
export const MEMBERS_UPDATED_EVENT = 'officemate:members-updated';
export const GLOBAL_SETTINGS_UPDATED_EVENT = 'officemate:global-settings-updated';

const AUTH_SYNC_CHANNEL = 'officemate_auth_sync_v1';

function emitAuthSyncEvent(eventName: string): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(eventName));
  }
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      const ch = new BroadcastChannel(AUTH_SYNC_CHANNEL);
      ch.postMessage({ type: eventName });
      ch.close();
    } catch {
      // Ignore BroadcastChannel errors
    }
  }
}

export function subscribeCrossTabAuthSync(
  onMembersChanged: () => void,
  onSettingsChanged: () => void,
  onLogsChanged?: () => void,
): () => void {
  if (typeof BroadcastChannel === 'undefined') return () => {};
  try {
    const ch = new BroadcastChannel(AUTH_SYNC_CHANNEL);
    ch.onmessage = (event: MessageEvent<{ type?: string }>) => {
      const kind = event.data?.type;
      if (kind === MEMBERS_UPDATED_EVENT) onMembersChanged();
      else if (kind === GLOBAL_SETTINGS_UPDATED_EVENT) onSettingsChanged();
      else if (kind === LOGIN_LOGS_UPDATED_EVENT && onLogsChanged) onLogsChanged();
    };
    return () => ch.close();
  } catch {
    return () => {};
  }
}

class GlobalAuthDB extends Dexie {
  members!: Table<Person, string>;
  settings!: Table<AppSettings, string>;
  signupRequests!: Table<SignupRequest, string>;
  loginLogs!: Table<LoginLogEntry, string>;

  constructor() {
    super('officemate_global_auth');
    this.version(1).stores({
      members: 'id, bd_no, rank, name, unit, trade',
      settings: 'id',
    });
    this.version(2).stores({
      members: 'id, bd_no, rank, name, unit, trade',
      settings: 'id',
      signupRequests: 'id, bdNo, status, updatedAt',
    });
    this.version(3).stores({
      members: 'id, bd_no, rank, name, unit, trade',
      settings: 'id',
      signupRequests: 'id, bdNo, status, updatedAt',
      loginLogs: 'id, bdNo, status, timestamp',
    });
  }
}

const authDb = new GlobalAuthDB();

class AuthRegistryService {
  private seeded = false;
  private upsertQueue: Promise<unknown> = Promise.resolve();

  async seedIfNeeded(): Promise<void> {
    if (this.seeded) return;

    const settingsCount = await authDb.settings.count();
    if (settingsCount === 0) {
      await authDb.settings.put(DEFAULT_SETTINGS);
    }

    const memberCount = await authDb.members.count();
    if (memberCount === 0) {
      await authDb.members.bulkPut(INITIAL_PERSONNEL);
    }

    this.seeded = true;
  }

  async getMembers(): Promise<Person[]> {
    await this.seedIfNeeded();
    return authDb.members.orderBy('name').toArray();
  }

  async saveMember(person: Person): Promise<void> {
    await this.seedIfNeeded();
    const cleanBd = normalizeBdNo(person.bd_no) || person.bd_no.trim();
    const all = await authDb.members.toArray();
    const duplicate = all.find(
      (m) => normalizeBdNo(m.bd_no) === cleanBd && m.id !== person.id,
    );
    const record: Person = duplicate
      ? {
          ...duplicate,
          ...person,
          id: duplicate.id,
          bd_no: cleanBd,
          updatedAt: new Date().toISOString(),
        }
      : {
          ...person,
          bd_no: cleanBd,
          updatedAt: new Date().toISOString(),
        };
    await authDb.members.put(record);
    emitAuthSyncEvent(MEMBERS_UPDATED_EVENT);
  }

  async upsertMemberFromAppEntry(
    input: AirmanUpsertPayload,
    settings?: Pick<AppSettings, 'ranks' | 'ranksBn' | 'trades' | 'tradesBn' | 'defaultUnit'>,
  ): Promise<Person | null> {
    const task = this.upsertQueue.then(() =>
      this.performUpsertMemberFromAppEntry(input, settings),
    );
    this.upsertQueue = task.catch(() => undefined);
    return task;
  }

  private async performUpsertMemberFromAppEntry(
    input: AirmanUpsertPayload,
    settings?: Pick<AppSettings, 'ranks' | 'ranksBn' | 'trades' | 'tradesBn' | 'defaultUnit'>,
  ): Promise<Person | null> {
    await this.seedIfNeeded();
    const normBd = normalizeBdNo(input.bd_no);
    if (!normBd || normBd.length < 3) return null;

    const all = await authDb.members.toArray();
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
      await authDb.members.put(created);
      emitAuthSyncEvent(MEMBERS_UPDATED_EVENT);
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
    await authDb.members.put(updated);
    emitAuthSyncEvent(MEMBERS_UPDATED_EVENT);
    return updated;
  }

  async bulkSaveMembers(people: Person[]): Promise<void> {
    await this.seedIfNeeded();
    if (people.length === 0) return;
    await authDb.members.bulkPut(people);
    emitAuthSyncEvent(MEMBERS_UPDATED_EVENT);
  }

  async deleteMember(id: string): Promise<void> {
    await this.seedIfNeeded();
    await authDb.members.delete(id);
    emitAuthSyncEvent(MEMBERS_UPDATED_EVENT);
  }

  async getSignupRequests(): Promise<SignupRequest[]> {
    await this.seedIfNeeded();
    return authDb.signupRequests.orderBy('updatedAt').reverse().toArray();
  }

  async getSignupRequestByBdNo(bdNo: string): Promise<SignupRequest | undefined> {
    await this.seedIfNeeded();
    const cleanBd = normalizeBdNo(bdNo) || bdNo.trim();
    const all = await authDb.signupRequests.toArray();
    return all.find((r) => (normalizeBdNo(r.bdNo) || r.bdNo.trim()) === cleanBd);
  }

  async saveSignupRequest(req: SignupRequest): Promise<void> {
    await this.seedIfNeeded();
    const cleanBd = normalizeBdNo(req.bdNo) || req.bdNo.trim();
    const record: SignupRequest = {
      ...req,
      id: req.id || `signup-${cleanBd}`,
      bdNo: cleanBd,
      updatedAt: req.updatedAt || new Date().toISOString(),
    };
    await authDb.signupRequests.put(record);
  }

  async deleteSignupRequest(id: string): Promise<void> {
    await this.seedIfNeeded();
    await authDb.signupRequests.delete(id);
  }

  async getGlobalSettings(): Promise<AppSettings> {
    await this.seedIfNeeded();
    const s = await authDb.settings.get('default');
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

  async saveGlobalSettings(settings: AppSettings): Promise<void> {
    await this.seedIfNeeded();
    await authDb.settings.put({ ...settings, id: 'default' });
    emitAuthSyncEvent(GLOBAL_SETTINGS_UPDATED_EVENT);
  }

  async addLoginLog(entry: LoginLogEntry): Promise<LoginLogEntry> {
    await this.seedIfNeeded();
    await authDb.loginLogs.put(entry);
    const total = await authDb.loginLogs.count();
    if (total > 400) {
      const oldest = await authDb.loginLogs
        .orderBy('timestamp')
        .limit(total - 400)
        .primaryKeys();
      if (oldest.length > 0) {
        await authDb.loginLogs.bulkDelete(oldest);
      }
    }
    emitAuthSyncEvent(LOGIN_LOGS_UPDATED_EVENT);
    return entry;
  }

  async getLoginLogs(limitCount = 250): Promise<LoginLogEntry[]> {
    await this.seedIfNeeded();
    return authDb.loginLogs
      .orderBy('timestamp')
      .reverse()
      .limit(limitCount)
      .toArray();
  }

  async clearLoginLogs(): Promise<void> {
    await this.seedIfNeeded();
    await authDb.loginLogs.clear();
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(LOGIN_LOGS_UPDATED_EVENT));
    }
  }
}

export const authRegistry = new AuthRegistryService();
