import type { PlayerState, RosterHero } from './gameState.ts';
import { MAX_LINEUP_SIZE } from './gameState.ts';

export const SAVE_KEY = 'shuihu-save-v1';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function getDefaultStorage(): StorageLike | null {
  try {
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis) {
      return globalThis.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

function isValidRosterHero(value: unknown): value is RosterHero {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.level === 'number' &&
    Number.isFinite(v.level) &&
    v.level >= 1 &&
    typeof v.star === 'number' &&
    Number.isFinite(v.star) &&
    v.star >= 1 &&
    typeof v.duplicates === 'number' &&
    Number.isFinite(v.duplicates) &&
    v.duplicates >= 0
  );
}

function isValidPlayerState(value: unknown): value is PlayerState {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  if (v.version !== 1) return false;
  if (typeof v.silver !== 'number' || !Number.isFinite(v.silver) || v.silver < 0) {
    return false;
  }
  if (
    typeof v.maxStage !== 'number' ||
    !Number.isFinite(v.maxStage) ||
    v.maxStage < 0
  ) {
    return false;
  }
  if (
    !Array.isArray(v.lineup) ||
    v.lineup.length > MAX_LINEUP_SIZE ||
    !v.lineup.every((id) => typeof id === 'string')
  ) {
    return false;
  }
  if (!v.roster || typeof v.roster !== 'object' || Array.isArray(v.roster)) {
    return false;
  }
  const rosterEntries = Object.entries(v.roster as Record<string, unknown>);
  for (const [, entry] of rosterEntries) {
    if (!isValidRosterHero(entry)) return false;
  }
  if (!v.gacha || typeof v.gacha !== 'object' || Array.isArray(v.gacha)) {
    return false;
  }
  const gacha = v.gacha as Record<string, unknown>;
  if (
    typeof gacha.pityCount !== 'number' ||
    !Number.isFinite(gacha.pityCount) ||
    gacha.pityCount < 0 ||
    typeof gacha.totalPulls !== 'number' ||
    !Number.isFinite(gacha.totalPulls) ||
    gacha.totalPulls < 0
  ) {
    return false;
  }
  if (typeof v.lastTickTs !== 'number' || !Number.isFinite(v.lastTickTs)) {
    return false;
  }
  // pendingIdle 为后加字段：老存档缺省视为 0，存在时必须是非负有限数
  if (
    v.pendingIdle !== undefined &&
    (typeof v.pendingIdle !== 'number' ||
      !Number.isFinite(v.pendingIdle) ||
      v.pendingIdle < 0)
  ) {
    return false;
  }
  // minions 为后加字段：老存档缺省视为 0，存在时必须是非负有限数
  if (
    v.minions !== undefined &&
    (typeof v.minions !== 'number' ||
      !Number.isFinite(v.minions) ||
      v.minions < 0)
  ) {
    return false;
  }
  return true;
}

export function load(storage?: StorageLike): PlayerState | null {
  const store = storage ?? getDefaultStorage();
  if (!store) return null;
  try {
    const raw = store.getItem(SAVE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!isValidPlayerState(parsed)) return null;
    // 老存档迁移：补 pendingIdle / minions 默认值
    return {
      ...parsed,
      pendingIdle: typeof parsed.pendingIdle === 'number' ? parsed.pendingIdle : 0,
      minions: typeof parsed.minions === 'number' ? parsed.minions : 0,
    };
  } catch {
    return null;
  }
}

export function save(state: PlayerState, storage?: StorageLike): boolean {
  const store = storage ?? getDefaultStorage();
  if (!store) return false;
  try {
    store.setItem(SAVE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function reset(storage?: StorageLike): boolean {
  const store = storage ?? getDefaultStorage();
  if (!store) return false;
  try {
    store.removeItem(SAVE_KEY);
    return true;
  } catch {
    return false;
  }
}
