import { createEmptyEquipRefs, EQUIP_ENHANCE_MAX } from '../engine/equipment.ts';
import type { EquipInstance, HeroEquipRefs } from '../engine/types.ts';
import type { PlayerState, RosterHero } from './gameState.ts';
import { DEFAULT_CONFIG, MAX_LINEUP_SIZE } from './gameState.ts';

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

function isValidEquipRef(val: unknown): val is number | null {
  return (
    val === null ||
    (typeof val === 'number' && Number.isInteger(val) && val >= 1)
  );
}

function isValidHeroEquip(value: unknown): value is HeroEquipRefs {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const v = value as Record<string, unknown>;
  return (
    isValidEquipRef(v.weapon) &&
    isValidEquipRef(v.armor) &&
    isValidEquipRef(v.mount)
  );
}

function isValidEquipInstance(value: unknown): value is EquipInstance {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const v = value as Record<string, unknown>;
  const maxLv = DEFAULT_CONFIG.equipEnhanceMax ?? EQUIP_ENHANCE_MAX;
  return (
    typeof v.uid === 'number' &&
    Number.isInteger(v.uid) &&
    v.uid >= 1 &&
    typeof v.defId === 'string' &&
    v.defId.length > 0 &&
    typeof v.level === 'number' &&
    Number.isInteger(v.level) &&
    v.level >= 0 &&
    v.level <= maxLv
  );
}

function isValidRosterHero(value: unknown): value is Partial<RosterHero> & {
  level: number;
  star: number;
  duplicates: number;
} {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const v = value as Record<string, unknown>;
  if (
    typeof v.level !== 'number' ||
    !Number.isFinite(v.level) ||
    v.level < 1 ||
    typeof v.star !== 'number' ||
    !Number.isFinite(v.star) ||
    v.star < 1 ||
    typeof v.duplicates !== 'number' ||
    !Number.isFinite(v.duplicates) ||
    v.duplicates < 0
  ) {
    return false;
  }
  // ascend 为后加字段：老存档缺省视为 0，存在时必须是 0..ascendMax 的整数
  if (
    v.ascend !== undefined &&
    (typeof v.ascend !== 'number' ||
      !Number.isInteger(v.ascend) ||
      v.ascend < 0 ||
      v.ascend > DEFAULT_CONFIG.ascendMax)
  ) {
    return false;
  }
  // equip 为后加字段：老存档缺省视为全空，存在时必须包含合法 weapon/armor/mount
  if (v.equip !== undefined && !isValidHeroEquip(v.equip)) {
    return false;
  }
  return true;
}

function isValidPlayerState(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const v = value as Record<string, unknown>;
  if (v.version !== 1) return false;
  if (typeof v.silver !== 'number' || !Number.isFinite(v.silver) || v.silver < 0) {
    return false;
  }
  // tokens 为后加字段：老存档缺省视为 0，存在时必须是非负有限数
  if (
    v.tokens !== undefined &&
    (typeof v.tokens !== 'number' || !Number.isFinite(v.tokens) || v.tokens < 0)
  ) {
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
  // equipment 为后加字段：老存档缺省视为 []
  if (
    v.equipment !== undefined &&
    (!Array.isArray(v.equipment) || !v.equipment.every(isValidEquipInstance))
  ) {
    return false;
  }
  // nextEquipUid 为后加字段：老存档缺省视为 1
  if (
    v.nextEquipUid !== undefined &&
    (typeof v.nextEquipUid !== 'number' ||
      !Number.isInteger(v.nextEquipUid) ||
      v.nextEquipUid < 1)
  ) {
    return false;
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
  // economy 为后加字段：老存档缺省视为 undefined，存在时需为普通对象
  if (
    v.economy !== undefined &&
    (typeof v.economy !== 'object' || v.economy === null || Array.isArray(v.economy))
  ) {
    return false;
  }
  return true;
}

export function parsePlayerStateJson(raw: string): PlayerState | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isValidPlayerState(parsed)) return null;

    const rawRoster = parsed.roster as Record<
      string,
      Partial<RosterHero> & { level: number; star: number; duplicates: number }
    >;
    const migratedRoster: Record<string, RosterHero> = {};
    for (const [id, entry] of Object.entries(rawRoster)) {
      migratedRoster[id] = {
        level: entry.level,
        star: entry.star,
        duplicates: entry.duplicates,
        ascend: typeof entry.ascend === 'number' ? entry.ascend : 0,
        equip: entry.equip
          ? {
              weapon: entry.equip.weapon,
              armor: entry.equip.armor,
              mount: entry.equip.mount,
            }
          : createEmptyEquipRefs(),
      };
    }

    const base = parsed as unknown as PlayerState;
    return {
      ...base,
      tokens: typeof parsed.tokens === 'number' ? parsed.tokens : 0,
      roster: migratedRoster,
      equipment: Array.isArray(parsed.equipment)
        ? (parsed.equipment as EquipInstance[])
        : [],
      nextEquipUid: typeof parsed.nextEquipUid === 'number' ? parsed.nextEquipUid : 1,
      pendingIdle: typeof parsed.pendingIdle === 'number' ? parsed.pendingIdle : 0,
      minions: typeof parsed.minions === 'number' ? parsed.minions : 0,
    };
  } catch {
    return null;
  }
}

export function loadByKey(key: string, storage?: StorageLike): PlayerState | null {
  const store = storage ?? getDefaultStorage();
  if (!store) return null;
  try {
    const raw = store.getItem(key);
    if (!raw) return null;
    return parsePlayerStateJson(raw);
  } catch {
    return null;
  }
}

export function saveByKey(
  key: string,
  state: PlayerState,
  storage?: StorageLike,
): boolean {
  const store = storage ?? getDefaultStorage();
  if (!store) return false;
  try {
    store.setItem(key, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function resetByKey(key: string, storage?: StorageLike): boolean {
  const store = storage ?? getDefaultStorage();
  if (!store) return false;
  try {
    store.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

export function load(storage?: StorageLike): PlayerState | null {
  return loadByKey(SAVE_KEY, storage);
}

export function save(state: PlayerState, storage?: StorageLike): boolean {
  return saveByKey(SAVE_KEY, state, storage);
}

export function reset(storage?: StorageLike): boolean {
  return resetByKey(SAVE_KEY, storage);
}
