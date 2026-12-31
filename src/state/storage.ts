import { normalizeChestBag, type ChestBag } from '../engine/chests.ts';
import { createEmptyEquipRefs, EQUIP_ENHANCE_MAX } from '../engine/equipment.ts';
import type { ActiveEncounterState } from '../engine/encounters.ts';
import type { WeeklyEventState } from '../engine/events.ts';
import type { AccountMode, EquipInstance, Faction, HeroEquipRefs } from '../engine/types.ts';
import type { PlayerState, RosterHero } from './gameState.ts';
import { DEFAULT_CONFIG, MAX_LINEUP_SIZE } from './gameState.ts';

const VALID_MODES: ReadonlySet<string> = new Set(['normal', 'sandbox']);
const VALID_FACTIONS: ReadonlySet<string> = new Set(['聚义', '马军', '水军', '智谋', '步战']);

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
  // star 在老存档中为 1..6（升级至 20★ 体系后保留原星级数值不变、仅放开上限至 starMax）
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
  // talismans 为后加字段：老存档缺省视为 0，存在时必须是非负有限数
  if (
    v.talismans !== undefined &&
    (typeof v.talismans !== 'number' || !Number.isFinite(v.talismans) || v.talismans < 0)
  ) {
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
  if (
    gacha.wishlist !== undefined &&
    (!Array.isArray(gacha.wishlist) || !gacha.wishlist.every((id) => typeof id === 'string'))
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
  if (v.mode !== undefined && (typeof v.mode !== 'string' || !VALID_MODES.has(v.mode))) {
    return false;
  }
  if (
    v.starterFaction !== undefined &&
    (typeof v.starterFaction !== 'string' || !VALID_FACTIONS.has(v.starterFaction))
  ) {
    return false;
  }
  if (v.firstTenDone !== undefined && typeof v.firstTenDone !== 'boolean') {
    return false;
  }
  if (
    v.codexClaimed !== undefined &&
    (!Array.isArray(v.codexClaimed) || !v.codexClaimed.every((id) => typeof id === 'string'))
  ) {
    return false;
  }
  if (v.quickIdleUsedDay !== undefined && typeof v.quickIdleUsedDay !== 'string') {
    return false;
  }
  if (
    v.towerMaxFloor !== undefined &&
    (typeof v.towerMaxFloor !== 'number' ||
      !Number.isFinite(v.towerMaxFloor) ||
      v.towerMaxFloor < 0)
  ) {
    return false;
  }
  if (v.towerSalaryDay !== undefined && typeof v.towerSalaryDay !== 'string') {
    return false;
  }
  if (
    v.chestPoints !== undefined &&
    (typeof v.chestPoints !== 'number' || !Number.isFinite(v.chestPoints) || v.chestPoints < 0)
  ) {
    return false;
  }
  if (
    v.chestRound !== undefined &&
    (typeof v.chestRound !== 'number' || !Number.isFinite(v.chestRound) || v.chestRound < 1)
  ) {
    return false;
  }
  if (
    v.chests !== undefined &&
    (typeof v.chests !== 'object' || v.chests === null || Array.isArray(v.chests))
  ) {
    return false;
  }
  if (
    v.pendingChests !== undefined &&
    (typeof v.pendingChests !== 'object' || v.pendingChests === null || Array.isArray(v.pendingChests))
  ) {
    return false;
  }
  if (
    v.createdAt !== undefined &&
    (typeof v.createdAt !== 'number' || !Number.isFinite(v.createdAt) || v.createdAt < 0)
  ) {
    return false;
  }
  if (
    v.chestsOpenedTotal !== undefined &&
    (typeof v.chestsOpenedTotal !== 'number' ||
      !Number.isFinite(v.chestsOpenedTotal) ||
      v.chestsOpenedTotal < 0)
  ) {
    return false;
  }
  if (
    v.sevenDayClaimed !== undefined &&
    (!Array.isArray(v.sevenDayClaimed) ||
      !v.sevenDayClaimed.every((id) => typeof id === 'string'))
  ) {
    return false;
  }
  if (
    v.weeklyEvent !== undefined &&
    (typeof v.weeklyEvent !== 'object' || v.weeklyEvent === null || Array.isArray(v.weeklyEvent))
  ) {
    return false;
  }
  if (
    v.lastEncounterTs !== undefined &&
    (typeof v.lastEncounterTs !== 'number' ||
      !Number.isFinite(v.lastEncounterTs) ||
      v.lastEncounterTs < 0)
  ) {
    return false;
  }
  if (
    v.activeEncounter !== undefined &&
    v.activeEncounter !== null &&
    (typeof v.activeEncounter !== 'object' ||
      Array.isArray(v.activeEncounter) ||
      typeof (v.activeEncounter as Record<string, unknown>).id !== 'string' ||
      typeof (v.activeEncounter as Record<string, unknown>).triggeredAt !== 'number')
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
    const rawGacha = parsed.gacha as { pityCount: number; totalPulls: number; wishlist?: string[] };
    const mode: AccountMode = parsed.mode === 'sandbox' ? 'sandbox' : 'normal';
    const starterFaction =
      typeof parsed.starterFaction === 'string' && VALID_FACTIONS.has(parsed.starterFaction)
        ? (parsed.starterFaction as Faction)
        : undefined;
    return {
      ...base,
      talismans: typeof parsed.talismans === 'number' ? parsed.talismans : 0,
      tokens: typeof parsed.tokens === 'number' ? parsed.tokens : 0,
      roster: migratedRoster,
      equipment: Array.isArray(parsed.equipment)
        ? (parsed.equipment as EquipInstance[])
        : [],
      nextEquipUid: typeof parsed.nextEquipUid === 'number' ? parsed.nextEquipUid : 1,
      gacha: {
        pityCount: rawGacha.pityCount,
        totalPulls: rawGacha.totalPulls,
        wishlist: Array.isArray(rawGacha.wishlist) ? [...rawGacha.wishlist] : [],
      },
      pendingIdle: typeof parsed.pendingIdle === 'number' ? parsed.pendingIdle : 0,
      minions: typeof parsed.minions === 'number' ? parsed.minions : 0,
      mode,
      ...(starterFaction ? { starterFaction } : {}),
      firstTenDone: typeof parsed.firstTenDone === 'boolean' ? parsed.firstTenDone : false,
      codexClaimed: Array.isArray(parsed.codexClaimed)
        ? [...(parsed.codexClaimed as string[])]
        : [],
      ...(typeof parsed.quickIdleUsedDay === 'string'
        ? { quickIdleUsedDay: parsed.quickIdleUsedDay }
        : {}),
      towerMaxFloor:
        typeof parsed.towerMaxFloor === 'number' ? Math.floor(parsed.towerMaxFloor) : 0,
      ...(typeof parsed.towerSalaryDay === 'string'
        ? { towerSalaryDay: parsed.towerSalaryDay }
        : {}),
      chests: normalizeChestBag(parsed.chests as Partial<ChestBag> | undefined),
      chestPoints:
        typeof parsed.chestPoints === 'number' ? Math.floor(parsed.chestPoints) : 0,
      chestRound:
        typeof parsed.chestRound === 'number' ? Math.max(1, Math.floor(parsed.chestRound)) : 1,
      pendingChests: normalizeChestBag(parsed.pendingChests as Partial<ChestBag> | undefined),
      createdAt:
        typeof parsed.createdAt === 'number' && Number.isFinite(parsed.createdAt)
          ? parsed.createdAt
          : base.lastTickTs,
      chestsOpenedTotal:
        typeof parsed.chestsOpenedTotal === 'number'
          ? Math.max(0, Math.floor(parsed.chestsOpenedTotal))
          : 0,
      sevenDayClaimed: Array.isArray(parsed.sevenDayClaimed)
        ? [...(parsed.sevenDayClaimed as string[])]
        : [],
      ...(parsed.weeklyEvent && typeof parsed.weeklyEvent === 'object'
        ? {
            weeklyEvent: {
              weekKey: String((parsed.weeklyEvent as Partial<WeeklyEventState>).weekKey ?? ''),
              score: Math.max(
                0,
                Math.floor(Number((parsed.weeklyEvent as Partial<WeeklyEventState>).score ?? 0)),
              ),
              claimed: Array.isArray((parsed.weeklyEvent as Partial<WeeklyEventState>).claimed)
                ? [...((parsed.weeklyEvent as Partial<WeeklyEventState>).claimed as string[])]
                : [],
              shopBought:
                (parsed.weeklyEvent as Partial<WeeklyEventState>).shopBought &&
                typeof (parsed.weeklyEvent as Partial<WeeklyEventState>).shopBought === 'object'
                  ? {
                      ...((parsed.weeklyEvent as Partial<WeeklyEventState>).shopBought as Record<
                        string,
                        number
                      >),
                    }
                  : {},
            },
          }
        : {}),
      ...(typeof parsed.lastEncounterTs === 'number' && Number.isFinite(parsed.lastEncounterTs)
        ? { lastEncounterTs: parsed.lastEncounterTs }
        : {}),
      ...(parsed.activeEncounter && typeof parsed.activeEncounter === 'object'
        ? {
            activeEncounter: {
              id: String((parsed.activeEncounter as ActiveEncounterState).id),
              triggeredAt: Number((parsed.activeEncounter as ActiveEncounterState).triggeredAt),
            },
          }
        : parsed.activeEncounter === null
          ? { activeEncounter: null }
          : {}),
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
