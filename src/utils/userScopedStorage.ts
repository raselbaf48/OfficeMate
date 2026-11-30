import { NavRoute } from '../types/models';
import { normalizeBdNo } from './airmenDatabase';

export interface WorkspaceResumeState {
  route: NavRoute;
  selectedTemplateId: string | null;
  activeSection?: string;
  formExpanded?: boolean;
  updatedAt: string;
}

const RESUME_STATE_PREFIX = 'officemate_resume_state_v1__';
const USER_STORAGE_PREFIX = 'officemate_u_';

let currentUserScope = 'default';

export function normalizeUserScopeKey(rawScope?: string | null): string {
  const cleaned = normalizeBdNo(rawScope ?? '') || (rawScope ?? '').trim();
  const safe = cleaned.replace(/[^a-zA-Z0-9_-]/g, '_');
  return safe || 'default';
}

export function setActiveUserScope(scope: string): string {
  currentUserScope = normalizeUserScopeKey(scope);
  return currentUserScope;
}

export function getActiveUserScope(): string {
  return currentUserScope;
}

export function getScopedStorageKey(baseKey: string, scopeOverride?: string): string {
  const scope = scopeOverride ? normalizeUserScopeKey(scopeOverride) : currentUserScope;
  return `${USER_STORAGE_PREFIX}${scope}__${baseKey}`;
}

export function loadWorkspaceResumeState(scope: string): WorkspaceResumeState | null {
  try {
    const key = `${RESUME_STATE_PREFIX}${normalizeUserScopeKey(scope)}`;
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<WorkspaceResumeState>;
    if (!parsed || typeof parsed !== 'object' || !parsed.route) return null;
    return {
      route: parsed.route,
      selectedTemplateId: parsed.selectedTemplateId ?? null,
      activeSection: parsed.activeSection,
      formExpanded: parsed.formExpanded,
      updatedAt: parsed.updatedAt || new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function saveWorkspaceResumeState(
  scope: string,
  patch: Partial<WorkspaceResumeState>,
): void {
  try {
    const normScope = normalizeUserScopeKey(scope);
    const key = `${RESUME_STATE_PREFIX}${normScope}`;
    const existing = loadWorkspaceResumeState(normScope);
    const next: WorkspaceResumeState = {
      route: patch.route ?? existing?.route ?? 'generate',
      selectedTemplateId:
        patch.selectedTemplateId !== undefined
          ? patch.selectedTemplateId
          : (existing?.selectedTemplateId ?? 'tpl-jsi-8-80'),
      activeSection:
        patch.activeSection !== undefined
          ? patch.activeSection
          : existing?.activeSection,
      formExpanded:
        patch.formExpanded !== undefined
          ? patch.formExpanded
          : existing?.formExpanded,
      updatedAt: new Date().toISOString(),
    };
    localStorage.setItem(key, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
}

export interface RecentLoginEntry {
  bdNo: string;
  label?: string;
  lastUsedAt: string;
}

const RECENT_LOGIN_IDS_KEY = 'officemate_recent_login_ids_v1';

export function getRecentLoginIds(): RecentLoginEntry[] {
  try {
    const raw = localStorage.getItem(RECENT_LOGIN_IDS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is RecentLoginEntry =>
          Boolean(item) &&
          typeof item === 'object' &&
          typeof (item as RecentLoginEntry).bdNo === 'string' &&
          (item as RecentLoginEntry).bdNo.trim().length > 0,
      )
      .slice(0, 3);
  } catch {
    return [];
  }
}

export function saveRecentLoginId(bdNoRaw: string, label?: string): RecentLoginEntry[] {
  const cleanBd = normalizeBdNo(bdNoRaw) || bdNoRaw.trim();
  if (!cleanBd) return getRecentLoginIds();

  const existing = getRecentLoginIds().filter(
    (entry) => entry.bdNo.toLowerCase() !== cleanBd.toLowerCase(),
  );
  const next: RecentLoginEntry[] = [
    {
      bdNo: cleanBd,
      label: label?.trim() || undefined,
      lastUsedAt: new Date().toISOString(),
    },
    ...existing,
  ].slice(0, 3);

  try {
    localStorage.setItem(RECENT_LOGIN_IDS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  return next;
}

export function removeRecentLoginId(bdNoRaw: string): RecentLoginEntry[] {
  const cleanBd = normalizeBdNo(bdNoRaw) || bdNoRaw.trim();
  const next = getRecentLoginIds().filter(
    (entry) => entry.bdNo.toLowerCase() !== cleanBd.toLowerCase(),
  );

  try {
    localStorage.setItem(RECENT_LOGIN_IDS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  return next;
}

