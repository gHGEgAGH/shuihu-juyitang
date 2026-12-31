import configRaw from '../data/config.json' with { type: 'json' };
import { DEFAULT_EQUIPMENT } from '../data/equipment.ts';
import heroesRaw from '../data/heroes.json' with { type: 'json' };
import stagesRaw from '../data/stages.json' with { type: 'json' };
import {
  addChests,
  calcIdleChests,
  createEmptyChestBag,
  normalizeChestBag,
  simulateOpenChests,
  stageFirstClearChest,
  totalChestCount,
  type ChestBag,
  type ChestOpenOutcome,
  type ChestTier,
} from '../engine/chests.ts';
import { simulateBattle } from '../engine/battle.ts';
import {
  createEmptyEquipRefs,
  enhanceEquipCost,
  EQUIP_ENHANCE_MAX,
  EQUIP_SLOTS,
  equipBonusOf,
  equipInstanceBonus,
  getStageChapterNumber,
  rollEquipDef,
} from '../engine/equipment.ts';
import {
  armoryGachaCost,
  createInitialEconomyState,
  DEFAULT_ECONOMY_CONFIG,
  economyStageSilverScale,
  generateBlackMarketOffers,
  getDayKey,
  simulateConvoyBattle,
  smeltEquipValue,
  syncEconomyClock,
  type BlackMarketOffer,
  type ConvoyBattleOutcome,
  type DailyTaskId,
  type EconomyConfig,
  type EconomyReward,
  type EconomyState,
} from '../engine/economy.ts';
import {
  getEncounterById,
  maybeTriggerEncounter,
  resolveEncounterReward,
  type ActiveEncounterState,
  type ResolvedEncounterReward,
} from '../engine/encounters.ts';
import {
  addWeeklyScore,
  createInitialWeeklyEventState,
  effectiveTokenExchangeCost,
  EVENTS_CONFIG,
  getAccountDayNumber,
  getSevenDayMetricValue,
  getWeeklyEventInfo,
  syncWeeklyEventState,
  type EventRewardBundle,
  type SevenDayProgressSnapshot,
  type WeeklyEventState,
} from '../engine/events.ts';
import {
  autoArrangeLineup,
} from '../engine/formation.ts';
import { simulateOffline } from '../engine/offline.ts';
import {
  ascendCostOf,
  ascendRequiredLevel,
  bondBonus,
  buildAllyTeam,
  buildStageEnemies,
  calcPower,
  canStarUp,
  comboBonus,
  firstClearSilverReward,
  gachaPull,
  getActiveHeroCombos,
  heroFinalStats,
  idleIncome,
  idleRatePerMin,
  levelCapFor,
  resolveDefaultWishlist,
  sanitizeWishlist,
  starUp,
  starUpCost,
  type ActiveHeroCombo,
} from '../engine/progress.ts';
import { getStage, targetStageEnemyPower } from '../engine/stages.ts';
import {
  buildTowerEnemies,
  calcTowerDailySalary,
  getTowerFloor,
  TOWER_MAX_FLOOR,
  TOWER_UNLOCK_STAGE,
  towerFloorToStageDef,
  type TowerFloorDef,
} from '../engine/tower.ts';
import type {
  AccountMode,
  AscendCostEntry,
  BattleResult,
  BattleUnitInput,
  EquipDef,
  EquipInstance,
  EquipSlot,
  Faction,
  GachaPullItem,
  GachaPullResult,
  GachaState,
  GameConfig,
  HeroDef,
  HeroEquipRefs,
  OfflineSettleResult,
  StageDef,
  StarUpCostEntry,
  TeamMemberSpec,
} from '../engine/types.ts';

export const DEFAULT_CONFIG = configRaw as GameConfig;
export const DEFAULT_HEROES = heroesRaw as HeroDef[];
export const DEFAULT_STAGES = stagesRaw as StageDef[];
export {
  armoryGachaCost,
  ascendCostOf,
  ascendRequiredLevel,
  createEmptyEquipRefs,
  DEFAULT_EQUIPMENT,
  economyStageSilverScale,
  enhanceEquipCost,
  equipBonusOf,
  equipInstanceBonus,
  firstClearSilverReward,
  getStage,
  idleRatePerMin,
  levelCapFor,
  resolveDefaultWishlist,
  sanitizeWishlist,
  targetStageEnemyPower,
};

export const STARTER_HERO_IDS = [
  'hero-14', // 武松（天罡核心主C）
  'hero-40', // 宣赞（前排护盾嘲讽）
  'hero-44', // 扈三娘（控制眩晕）
] as const;

/** 正式开荒服初始资源（P0-1 3B 定稿） */
export const INITIAL_SILVER = 1200;
export const INITIAL_TALISMANS = 10;
/** 畅玩体验服初始资源与收益倍率（P0-1 1C 方案甲） */
export const SANDBOX_INITIAL_SILVER = 100000;
export const SANDBOX_INITIAL_TALISMANS = 100;
export const SANDBOX_INITIAL_TOKENS = 40;
export const SANDBOX_REWARD_MULT = 5;

export interface ModeModifiers {
  readonly mode: AccountMode;
  readonly rewardMult: number;
  readonly idleMult: number;
  readonly initialSilver: number;
  readonly initialTalismans: number;
  readonly initialTokens: number;
}

export function getModeModifiers(mode: AccountMode = 'normal'): ModeModifiers {
  if (mode === 'sandbox') {
    return {
      mode: 'sandbox',
      rewardMult: SANDBOX_REWARD_MULT,
      idleMult: SANDBOX_REWARD_MULT,
      initialSilver: SANDBOX_INITIAL_SILVER,
      initialTalismans: SANDBOX_INITIAL_TALISMANS,
      initialTokens: SANDBOX_INITIAL_TOKENS,
    };
  }
  return {
    mode: 'normal',
    rewardMult: 1,
    idleMult: 1,
    initialSilver: INITIAL_SILVER,
    initialTalismans: INITIAL_TALISMANS,
    initialTokens: 0,
  };
}

/** 前 5 关首通加送天书符（合计 20 符 + 初始 10 符 = 开局前 5 分钟 30 抽），每 10 关 Boss 另赠天书符（适配 20★ 抽卡节奏） */
export const EARLY_STAGE_TALISMANS: Readonly<Record<number, number>> = {
  1: 5,
  3: 5,
  5: 10,
  10: 10,
  20: 8,
  30: 10,
};

export function firstClearTalismanDrop(stageId: number, isBoss: boolean): number {
  return EARLY_STAGE_TALISMANS[stageId] ?? (isBoss ? 8 : 0);
}

export const MAX_LINEUP_SIZE = 5;
export const MINION_COST_RANDOM_SR = 10;
export const MINION_COST_PICK = 40;

export interface RosterHero {
  level: number;
  star: number;
  duplicates: number;
  ascend: number;
  equip: HeroEquipRefs;
}

export interface PlayerState {
  version: 1;
  silver: number;
  /** 天书符（P0-4 独立抽卡货币；老存档迁移默认 0） */
  talismans: number;
  /** 军令（升阶消耗，关卡掉落） */
  tokens: number;
  /** 已通关关卡数，0 表示已解锁第 1 关 */
  maxStage: number;
  /** 上阵好汉 heroId，最多 5 人 */
  lineup: string[];
  roster: Record<string, RosterHero>;
  /** 装备背包（已装备的也在此列表中） */
  equipment: EquipInstance[];
  /** 下一个装备唯一 ID */
  nextEquipUid: number;
  gacha: GachaState;
  /** 上次挂机结算锚点（离线/在线挂机都从这里起算，挑战/升级不再清零） */
  lastTickTs: number;
  /** 待领取挂机银两（含离线自动闯关战利品），点「领取」才计入 silver */
  pendingIdle: number;
  /** 喽啰累计数（抽到 R 档喽啰自动累计，可用于聚义换将兑换好汉同名碎片） */
  minions: number;
  /** 账号模式（normal=正常开荒服，sandbox=畅玩体验服） */
  mode?: AccountMode;
  /** 开局所选分寨阵营（用于首十连保底本阵营 SSR） */
  starterFaction?: Faction;
  /** 是否已完成新手首十连保底 */
  firstTenDone?: boolean;
  /** 已领取图鉴奖励的好汉 heroId 或里程碑 ID */
  codexClaimed?: string[];
  /** 每日免费急行军（2 小时挂机）已使用的日期键（YYYY-MM-DD） */
  quickIdleUsedDay?: string;
  /** 300 层聚义试炼塔已通关最高层（0..300；老存档缺省视为 0） */
  towerMaxFloor?: number;
  /** 每日镇塔俸禄已领取日期键（YYYY-MM-DD） */
  towerSalaryDay?: string;
  /** P1-3: 5 级梁山战利品宝箱背包 */
  chests?: ChestBag;
  /** P1-3: 当前轮开箱积分（0..999，满 1000 进下一轮） */
  chestPoints?: number;
  /** P1-3: 开箱积分当前轮次（从 1 开始） */
  chestRound?: number;
  /** P1-3: 挂机/离线待领取宝箱池（随挂机领取入袋） */
  pendingChests?: ChestBag;
  /** P2-1: 建号时间戳（用于 7 日聚义大礼逐日解锁；老存档兜底 lastTickTs） */
  createdAt?: number;
  /** P2-1: 累计开箱总数（供 7 日任务统计） */
  chestsOpenedTotal?: number;
  /** P2-1: 已领取的 7 日聚义大礼任务 ID */
  sevenDayClaimed?: string[];
  /** P2-1: 本地 3 周循环庆典进度（按 ISO 周自动切换重置） */
  weeklyEvent?: WeeklyEventState;
  /** P2-3: 上次水浒奇遇处理时间戳（控制 2~4 小时冷却） */
  lastEncounterTs?: number;
  /** P2-3: 当前挂起的水浒奇遇（角标气泡提示，永不打断推图） */
  activeEncounter?: ActiveEncounterState | null;
  /** 经济与活动状态（日课、智取生辰纲、限时黑市；老存档缺省时按需初始化） */
  economy?: EconomyState;
}

export interface AscendHeroResult {
  ok: boolean;
  nextState: PlayerState;
  cost: AscendCostEntry | null;
  error?: string;
}

export interface EquipItemResult {
  ok: boolean;
  nextState: PlayerState;
  previousOwnerId?: string | null;
  error?: string;
}

export interface UnequipItemResult {
  ok: boolean;
  nextState: PlayerState;
  error?: string;
}

export interface EnhanceEquipResult {
  ok: boolean;
  nextState: PlayerState;
  cost: number;
  error?: string;
}

export interface GachaEquipResult {
  ok: boolean;
  nextState: PlayerState;
  equip: EquipInstance | null;
  equipDef: EquipDef | null;
  cost: number;
  error?: string;
}

export interface ChallengeStageDrop {
  tokens: number;
  talismans: number;
  equip: EquipInstance | null;
}

export interface LevelUpHeroResult {
  ok: boolean;
  nextState: PlayerState;
  cost: number;
  error?: string;
}

export interface StarUpHeroResult {
  ok: boolean;
  nextState: PlayerState;
  cost: StarUpCostEntry | null;
  error?: string;
}

export interface ToggleLineupResult {
  ok: boolean;
  nextState: PlayerState;
  inLineup: boolean;
  error?: string;
}

export interface ReplaceLineupHeroOptions {
  /** 是否连带互换装备（默认 false 保持兼容，阵容编辑器默认开启） */
  swapEquip?: boolean;
}

export interface ReplaceLineupHeroResult {
  ok: boolean;
  nextState: PlayerState;
  swappedLevels?: { inLevel: number; outLevel: number };
  swappedAscends?: { inAscend: number; outAscend: number };
  swappedEquip?: boolean;
  error?: string;
}

export interface SwapLineupSlotsResult {
  ok: boolean;
  nextState: PlayerState;
  error?: string;
}

export interface SetLineupOrderResult {
  ok: boolean;
  nextState: PlayerState;
  changed: boolean;
  error?: string;
}

export interface EnrichedGachaItem extends GachaPullItem {
  isDuplicate: boolean;
  hero: HeroDef | null;
}

export interface PullGachaActionResult {
  ok: boolean;
  nextState: PlayerState;
  items: EnrichedGachaItem[];
  pullResult?: GachaPullResult;
  silverCost: number;
  talismanCost: number;
  error?: string;
}

export interface SetWishlistResult {
  ok: boolean;
  nextState: PlayerState;
  wishlist: string[];
  error?: string;
}

export interface ExchangeMinionsResult {
  ok: boolean;
  nextState: PlayerState;
  hero: HeroDef | null;
  isNew: boolean;
  cost: number;
  error?: string;
}

export interface ConvoySessionMeta {
  totalDamage: number;
  tierName: string;
  chestTier: ChestTier;
  chestCount: number;
  isNewRecord: boolean;
  grantedFreeRefresh: boolean;
  runsLeft: number;
  isReplay?: boolean;
}

export interface ChallengeStageResult {
  result: BattleResult;
  nextState: PlayerState;
  rewardSilver: number;
  isFirstClear: boolean;
  drop: ChallengeStageDrop;
  stage: StageDef;
  allyUnits: BattleUnitInput[];
  enemyUnits: BattleUnitInput[];
  convoyMeta?: ConvoySessionMeta;
}

export interface CollectIdleResult {
  nextState: PlayerState;
  settle: OfflineSettleResult;
}

export interface ClaimIdleResult {
  nextState: PlayerState;
  /** 本次实际入账的银两（整数） */
  claimed: number;
}

export interface FactionBondDetail {
  faction: Faction;
  count: number;
  bonus: number;
}

export interface CreateNewGameOptions {
  mode?: AccountMode;
  faction?: Faction;
}

export function createNewGame(
  now: number = Date.now(),
  starterHeroIds: ReadonlyArray<string> = STARTER_HERO_IDS,
  starterLevel: number = 1,
  options?: CreateNewGameOptions,
): PlayerState {
  const ids = starterHeroIds.length > 0 ? starterHeroIds.slice(0, MAX_LINEUP_SIZE) : [...STARTER_HERO_IDS];
  const initLv = Math.max(1, Math.min(10, Math.floor(starterLevel)));
  const mode: AccountMode = options?.mode === 'sandbox' ? 'sandbox' : 'normal';
  const mods = getModeModifiers(mode);
  const roster: Record<string, RosterHero> = {};
  for (const id of ids) {
    roster[id] = {
      level: initLv,
      star: 1,
      duplicates: 0,
      ascend: 0,
      equip: createEmptyEquipRefs(),
    };
  }
  return {
    version: 1,
    silver: mods.initialSilver,
    talismans: mods.initialTalismans,
    tokens: mods.initialTokens,
    maxStage: 0,
    lineup: [...ids],
    roster,
    equipment: [],
    nextEquipUid: 1,
    gacha: {
      pityCount: 0,
      totalPulls: 0,
      wishlist: resolveDefaultWishlist(DEFAULT_HEROES, options?.faction, 5),
    },
    lastTickTs: now,
    pendingIdle: 0,
    minions: 0,
    mode,
    ...(options?.faction ? { starterFaction: options.faction } : {}),
    firstTenDone: false,
    codexClaimed: [],
    towerMaxFloor: 0,
    chests: createEmptyChestBag(),
    chestPoints: 0,
    chestRound: 1,
    pendingChests: createEmptyChestBag(),
    createdAt: now,
    chestsOpenedTotal: 0,
    sevenDayClaimed: [],
    weeklyEvent: createInitialWeeklyEventState(now),
  };
}

export function levelUpCost(curLevel: number): number {
  const lv = Math.max(1, Math.floor(curLevel));
  return Math.round(100 * Math.pow(1.054, lv - 1));
}

export interface BatchLevelUpResult {
  ok: boolean;
  nextState: PlayerState;
  levelsGained: number;
  totalCost: number;
  error?: string;
}

/** 批量升级（升 5 级 / 一键升满当前阶上限） */
export function levelUpHeroBatch(
  state: PlayerState,
  heroId: string,
  steps: number | 'max',
  config: GameConfig = DEFAULT_CONFIG,
): BatchLevelUpResult {
  const limit = steps === 'max' ? config.levelCap : Math.max(1, Math.floor(steps));
  let cur = state;
  let levelsGained = 0;
  let totalCost = 0;
  let lastError: string | undefined;

  for (let i = 0; i < limit; i++) {
    const r = levelUpHero(cur, heroId, config);
    if (!r.ok) {
      lastError = r.error;
      break;
    }
    cur = r.nextState;
    levelsGained += 1;
    totalCost += r.cost;
  }

  if (levelsGained === 0) {
    return {
      ok: false,
      nextState: state,
      levelsGained: 0,
      totalCost: 0,
      error: lastError ?? '无法继续升级',
    };
  }

  return {
    ok: true,
    nextState: cur,
    levelsGained,
    totalCost,
  };
}

export interface HeroInvestedResources {
  silver: number;
  tokens: number;
}

/** 计算单名好汉投入在等级与升阶上的全部资源（用于 100% 免费归元重生） */
export function calcHeroInvestedResources(
  entry: Pick<RosterHero, 'level' | 'ascend'>,
  config: GameConfig = DEFAULT_CONFIG,
): HeroInvestedResources {
  let silver = 0;
  let tokens = 0;
  const lv = Math.max(1, Math.floor(entry.level));
  for (let l = 1; l < lv; l++) {
    silver += levelUpCost(l);
  }
  const asc = Math.max(0, Math.floor(entry.ascend ?? 0));
  for (let a = 0; a < asc; a++) {
    const cost = ascendCostOf(a, config);
    if (cost) {
      silver += cost.silver;
      tokens += cost.tokens;
    }
  }
  return { silver, tokens };
}

export interface ResetHeroProgressResult {
  ok: boolean;
  nextState: PlayerState;
  refundSilver: number;
  refundTokens: number;
  error?: string;
}

/** 免费归元（重生）：退回 Lv.1 / 0 阶，100% 返还所有投入的银两与军令（星级、碎片、装备保留） */
export function resetHeroProgress(
  state: PlayerState,
  heroId: string,
  config: GameConfig = DEFAULT_CONFIG,
): ResetHeroProgressResult {
  const entry = state.roster[heroId];
  if (!entry) {
    return { ok: false, nextState: state, refundSilver: 0, refundTokens: 0, error: '未拥有该好汉' };
  }
  if (entry.level <= 1 && (entry.ascend ?? 0) <= 0) {
    return {
      ok: false,
      nextState: state,
      refundSilver: 0,
      refundTokens: 0,
      error: '该好汉为 Lv.1 · 0 阶，无需归元',
    };
  }
  const invested = calcHeroInvestedResources(entry, config);
  const nextState: PlayerState = {
    ...state,
    silver: state.silver + invested.silver,
    tokens: state.tokens + invested.tokens,
    roster: {
      ...state.roster,
      [heroId]: {
        ...entry,
        level: 1,
        ascend: 0,
      },
    },
  };
  return {
    ok: true,
    nextState,
    refundSilver: invested.silver,
    refundTokens: invested.tokens,
  };
}

export interface AutoEquipHeroResult {
  ok: boolean;
  nextState: PlayerState;
  equippedCount: number;
  error?: string;
}

/** 为指定好汉一键穿戴背包（未穿戴）中最优的兵器/护甲/坐骑 */
export function autoEquipBestForHero(
  state: PlayerState,
  heroId: string,
  config: GameConfig = DEFAULT_CONFIG,
  equipmentDefs: ReadonlyArray<EquipDef> = DEFAULT_EQUIPMENT,
): AutoEquipHeroResult {
  const entry = state.roster[heroId];
  if (!entry) {
    return { ok: false, nextState: state, equippedCount: 0, error: '未拥有该好汉' };
  }
  const defMap = new Map(equipmentDefs.map((d) => [d.id, d]));
  const stepBonus = config.equipEnhanceStepBonus ?? 0.08;
  const scoreOf = (inst: EquipInstance): number => {
    const def = defMap.get(inst.defId);
    if (!def) return -1;
    const b = equipInstanceBonus(inst, equipmentDefs, stepBonus);
    return def.quality * 1000 + inst.level * 25 + (b.atk + b.hp + b.def + b.spd) * 100;
  };

  // 收集其他好汉已穿戴的 uid，不抢队友装备
  const wornByOthers = new Set<number>();
  for (const [otherId, other] of Object.entries(state.roster)) {
    if (otherId === heroId || !other.equip) continue;
    for (const s of EQUIP_SLOTS) {
      if (other.equip[s] != null) wornByOthers.add(other.equip[s]!);
    }
  }

  let cur = state;
  let equippedCount = 0;

  for (const slot of EQUIP_SLOTS) {
    const curUid = cur.roster[heroId]?.equip?.[slot] ?? null;
    const curInst = curUid != null ? cur.equipment.find((e) => e.uid === curUid) ?? null : null;
    const curScore = curInst ? scoreOf(curInst) : -1;

    let best: EquipInstance | null = null;
    let bestScore = curScore;
    for (const inst of cur.equipment) {
      if (wornByOthers.has(inst.uid)) continue;
      const def = defMap.get(inst.defId);
      if (!def || def.slot !== slot) continue;
      const sc = scoreOf(inst);
      if (sc > bestScore) {
        bestScore = sc;
        best = inst;
      }
    }

    if (best && best.uid !== curUid) {
      const r = equipItem(cur, heroId, best.uid, equipmentDefs);
      if (r.ok) {
        cur = r.nextState;
        equippedCount += 1;
      }
    }
  }

  if (equippedCount === 0) {
    return {
      ok: false,
      nextState: state,
      equippedCount: 0,
      error: '当前已是背包中闲置装备的最优穿戴',
    };
  }
  return { ok: true, nextState: cur, equippedCount };
}

export function levelUpHero(
  state: PlayerState,
  heroId: string,
  config: GameConfig = DEFAULT_CONFIG,
): LevelUpHeroResult {
  const entry = state.roster[heroId];
  if (!entry) {
    return {
      ok: false,
      nextState: state,
      cost: 0,
      error: '未拥有该好汉',
    };
  }
  if (!Number.isInteger(entry.level) || entry.level < 1) {
    return {
      ok: false,
      nextState: state,
      cost: 0,
      error: '好汉等级异常',
    };
  }
  const cap = levelCapFor(entry.ascend ?? 0, config);
  if (entry.level >= cap) {
    return {
      ok: false,
      nextState: state,
      cost: 0,
      error: `已达当前阶等级上限（Lv.${cap}），升阶后可继续升级`,
    };
  }
  const cost = levelUpCost(entry.level);
  if (state.silver < cost) {
    return {
      ok: false,
      nextState: state,
      cost,
      error: `银两不足（需 ${cost} 两）`,
    };
  }
  const nextState: PlayerState = bumpDailyProgress(
    {
      ...state,
      silver: state.silver - cost,
      roster: {
        ...state.roster,
        [heroId]: {
          ...entry,
          level: entry.level + 1,
        },
      },
    },
    'levelup',
    1,
  );
  return {
    ok: true,
    nextState,
    cost,
  };
}

export function starUpHero(
  state: PlayerState,
  heroId: string,
  config: GameConfig = DEFAULT_CONFIG,
): StarUpHeroResult {
  const entry = state.roster[heroId];
  if (!entry) {
    return {
      ok: false,
      nextState: state,
      cost: null,
      error: '未拥有该好汉',
    };
  }
  const cost = starUpCost(entry.star, config);
  if (!cost) {
    return {
      ok: false,
      nextState: state,
      cost: null,
      error: `已达最高星级（${config.starMax}★）`,
    };
  }
  const res = starUp(
    {
      star: entry.star,
      duplicates: entry.duplicates,
      silver: state.silver,
    },
    config,
  );
  if (!res.ok) {
    const reasons: string[] = [];
    if (entry.duplicates < cost.dup) {
      reasons.push(`缺同名卡 ${cost.dup - entry.duplicates} 张`);
    }
    if (state.silver < cost.silver) {
      reasons.push(`缺银两 ${cost.silver - state.silver} 两`);
    }
    return {
      ok: false,
      nextState: state,
      cost,
      error: reasons.join('，') || '升星条件不足',
    };
  }

  const nextState: PlayerState = {
    ...state,
    silver: res.silver,
    roster: {
      ...state.roster,
      [heroId]: {
        ...entry,
        star: res.star,
        duplicates: res.duplicates,
      },
    },
  };
  return {
    ok: true,
    nextState,
    cost,
  };
}

export function ascendHero(
  state: PlayerState,
  heroId: string,
  config: GameConfig = DEFAULT_CONFIG,
): AscendHeroResult {
  const entry = state.roster[heroId];
  if (!entry) {
    return {
      ok: false,
      nextState: state,
      cost: null,
      error: '未拥有该好汉',
    };
  }
  const curAscend = entry.ascend ?? 0;
  if (curAscend >= config.ascendMax) {
    return {
      ok: false,
      nextState: state,
      cost: null,
      error: '已达最高阶',
    };
  }
  const cost = ascendCostOf(curAscend, config);
  if (!cost) {
    return {
      ok: false,
      nextState: state,
      cost: null,
      error: '已达最高阶',
    };
  }
  const reqLevel = ascendRequiredLevel(curAscend, config);
  if (entry.level < reqLevel) {
    return {
      ok: false,
      nextState: state,
      cost,
      error: `需等级 Lv.${reqLevel}`,
    };
  }
  if (state.tokens < cost.tokens) {
    return {
      ok: false,
      nextState: state,
      cost,
      error: `军令不足，还差 ${cost.tokens - state.tokens}`,
    };
  }
  if (state.silver < cost.silver) {
    return {
      ok: false,
      nextState: state,
      cost,
      error: `银两不足，还差 ${cost.silver - state.silver}`,
    };
  }

  const nextState: PlayerState = {
    ...state,
    silver: state.silver - cost.silver,
    tokens: state.tokens - cost.tokens,
    roster: {
      ...state.roster,
      [heroId]: {
        ...entry,
        ascend: curAscend + 1,
      },
    },
  };

  return {
    ok: true,
    nextState,
    cost,
  };
}

export function equipItem(
  state: PlayerState,
  heroId: string,
  uid: number,
  equipmentDefs: ReadonlyArray<EquipDef> = DEFAULT_EQUIPMENT,
): EquipItemResult {
  const target = state.roster[heroId];
  if (!target) {
    return {
      ok: false,
      nextState: state,
      error: '未拥有该好汉',
    };
  }
  const inst = state.equipment.find((e) => e.uid === uid);
  if (!inst) {
    return {
      ok: false,
      nextState: state,
      error: '装备不存在',
    };
  }
  const def = equipmentDefs.find((d) => d.id === inst.defId);
  if (!def) {
    return {
      ok: false,
      nextState: state,
      error: '装备配置异常',
    };
  }

  const slot = def.slot;
  const targetEquip = target.equip ?? createEmptyEquipRefs();
  if (targetEquip[slot] === uid) {
    return {
      ok: true,
      nextState: state,
      previousOwnerId: heroId,
    };
  }

  let previousOwnerId: string | null = null;
  const nextRoster: Record<string, RosterHero> = { ...state.roster };

  for (const [otherId, otherEntry] of Object.entries(state.roster)) {
    if (otherId === heroId) continue;
    const otherEquip = otherEntry.equip;
    if (!otherEquip) continue;
    let clearedSlot: EquipSlot | null = null;
    for (const s of EQUIP_SLOTS) {
      if (otherEquip[s] === uid) {
        clearedSlot = s;
        break;
      }
    }
    if (clearedSlot) {
      previousOwnerId = otherId;
      nextRoster[otherId] = {
        ...otherEntry,
        equip: {
          ...otherEquip,
          [clearedSlot]: null,
        },
      };
    }
  }

  nextRoster[heroId] = {
    ...target,
    equip: {
      ...targetEquip,
      [slot]: uid,
    },
  };

  return {
    ok: true,
    nextState: {
      ...state,
      roster: nextRoster,
    },
    previousOwnerId,
  };
}

export function unequipItem(
  state: PlayerState,
  heroId: string,
  slot: EquipSlot,
): UnequipItemResult {
  const target = state.roster[heroId];
  if (!target) {
    return {
      ok: false,
      nextState: state,
      error: '未拥有该好汉',
    };
  }
  if (!EQUIP_SLOTS.includes(slot)) {
    return {
      ok: false,
      nextState: state,
      error: '无效装备槽位',
    };
  }
  const curEquip = target.equip ?? createEmptyEquipRefs();
  if (curEquip[slot] === null) {
    return {
      ok: true,
      nextState: state,
    };
  }
  const nextState: PlayerState = {
    ...state,
    roster: {
      ...state.roster,
      [heroId]: {
        ...target,
        equip: {
          ...curEquip,
          [slot]: null,
        },
      },
    },
  };
  return {
    ok: true,
    nextState,
  };
}

export function enhanceEquip(
  state: PlayerState,
  uid: number,
  config: GameConfig = DEFAULT_CONFIG,
  equipmentDefs: ReadonlyArray<EquipDef> = DEFAULT_EQUIPMENT,
): EnhanceEquipResult {
  const idx = state.equipment.findIndex((e) => e.uid === uid);
  if (idx === -1) {
    return {
      ok: false,
      nextState: state,
      cost: 0,
      error: '装备不存在',
    };
  }
  const inst = state.equipment[idx];
  const def = equipmentDefs.find((d) => d.id === inst.defId);
  if (!def) {
    return {
      ok: false,
      nextState: state,
      cost: 0,
      error: '装备配置异常',
    };
  }
  const maxLv = config.equipEnhanceMax ?? EQUIP_ENHANCE_MAX;
  if (inst.level >= maxLv) {
    return {
      ok: false,
      nextState: state,
      cost: 0,
      error: `已达最高强化等级（+${maxLv}）`,
    };
  }
  const cost = enhanceEquipCost(def.quality, inst.level, config);
  if (state.silver < cost) {
    return {
      ok: false,
      nextState: state,
      cost,
      error: `银两不足，还差 ${cost - state.silver}`,
    };
  }

  const nextEquipment = state.equipment.map((item, i) =>
    i === idx ? { ...item, level: item.level + 1 } : item,
  );
  const nextState: PlayerState = bumpDailyProgress(
    {
      ...state,
      silver: state.silver - cost,
      equipment: nextEquipment,
    },
    'equip',
    1,
  );

  return {
    ok: true,
    nextState,
    cost,
  };
}

export function gachaEquip(
  state: PlayerState,
  rng: () => number = Math.random,
  config: GameConfig = DEFAULT_CONFIG,
  equipmentDefs: ReadonlyArray<EquipDef> = DEFAULT_EQUIPMENT,
): GachaEquipResult {
  const cost = armoryGachaCost(state.maxStage, config);
  if (state.silver < cost) {
    return {
      ok: false,
      nextState: state,
      equip: null,
      equipDef: null,
      cost,
      error: '银两不足',
    };
  }
  const weights = config.equipGacha?.weights ?? {
    '1': 55,
    '2': 28,
    '3': 12,
    '4': 4,
    '5': 1,
  };
  const def = rollEquipDef(weights, rng, equipmentDefs);
  if (!def) {
    return {
      ok: false,
      nextState: state,
      equip: null,
      equipDef: null,
      cost,
      error: '暂无可抽取装备',
    };
  }

  const equip: EquipInstance = {
    uid: state.nextEquipUid,
    defId: def.id,
    level: 0,
  };

  const nextState: PlayerState = bumpDailyProgress(
    {
      ...state,
      silver: state.silver - cost,
      equipment: [...state.equipment, equip],
      nextEquipUid: state.nextEquipUid + 1,
    },
    'equip',
    1,
  );

  return {
    ok: true,
    nextState,
    equip,
    equipDef: def,
    cost,
  };
}

export function toggleLineup(
  state: PlayerState,
  heroId: string,
): ToggleLineupResult {
  const idx = state.lineup.indexOf(heroId);
  if (idx !== -1) {
    const nextLineup = state.lineup.filter((id) => id !== heroId);
    return {
      ok: true,
      nextState: {
        ...state,
        lineup: nextLineup,
      },
      inLineup: false,
    };
  }

  if (!state.roster[heroId]) {
    return {
      ok: false,
      nextState: state,
      inLineup: false,
      error: '未拥有该好汉，无法上阵',
    };
  }

  if (state.lineup.length >= MAX_LINEUP_SIZE) {
    return {
      ok: false,
      nextState: state,
      inLineup: false,
      error: `上阵人数已满（最多 ${MAX_LINEUP_SIZE} 人），请先下阵一位好汉`,
    };
  }

  return {
    ok: true,
    nextState: {
      ...state,
      lineup: [...state.lineup, heroId],
    },
    inLineup: true,
  };
}

export function replaceLineupHero(
  state: PlayerState,
  inHeroId: string,
  outHeroId: string,
  options?: ReplaceLineupHeroOptions,
): ReplaceLineupHeroResult {
  if (inHeroId === outHeroId) {
    return {
      ok: false,
      nextState: state,
      error: '不能用同一位好汉替换自己',
    };
  }

  const inEntry = state.roster[inHeroId];
  if (!inEntry) {
    return {
      ok: false,
      nextState: state,
      error: '未拥有该好汉，无法替换上阵',
    };
  }

  const outIdx = state.lineup.indexOf(outHeroId);
  if (outIdx === -1) {
    return {
      ok: false,
      nextState: state,
      error: '目标好汉不在当前阵容中',
    };
  }

  if (state.lineup.includes(inHeroId)) {
    return {
      ok: false,
      nextState: state,
      error: '该好汉已在当前阵容中',
    };
  }

  const outEntry = state.roster[outHeroId];
  if (!outEntry) {
    return {
      ok: false,
      nextState: state,
      error: '目标好汉不在名册中',
    };
  }

  const nextLineup = [...state.lineup];
  nextLineup[outIdx] = inHeroId;

  const inLevel = outEntry.level;
  const outLevel = inEntry.level;
  const inAscend = outEntry.ascend ?? 0;
  const outAscend = inEntry.ascend ?? 0;
  const doSwapEquip = Boolean(options?.swapEquip);

  const inEquip = doSwapEquip
    ? { ...(outEntry.equip ?? createEmptyEquipRefs()) }
    : inEntry.equip;
  const outEquip = doSwapEquip
    ? { ...(inEntry.equip ?? createEmptyEquipRefs()) }
    : outEntry.equip;

  const nextState: PlayerState = {
    ...state,
    lineup: nextLineup,
    roster: {
      ...state.roster,
      [inHeroId]: {
        ...inEntry,
        level: inLevel,
        ascend: inAscend,
        equip: inEquip,
      },
      [outHeroId]: {
        ...outEntry,
        level: outLevel,
        ascend: outAscend,
        equip: outEquip,
      },
    },
  };

  return {
    ok: true,
    nextState,
    swappedLevels: { inLevel, outLevel },
    swappedAscends: { inAscend, outAscend },
    swappedEquip: doSwapEquip,
  };
}

export function swapLineupSlots(
  state: PlayerState,
  indexA: number,
  indexB: number,
): SwapLineupSlotsResult {
  if (
    !Number.isInteger(indexA) ||
    !Number.isInteger(indexB) ||
    indexA < 0 ||
    indexB < 0 ||
    indexA >= state.lineup.length ||
    indexB >= state.lineup.length
  ) {
    return {
      ok: false,
      nextState: state,
      error: '阵位索引越界',
    };
  }
  if (indexA === indexB) {
    return {
      ok: false,
      nextState: state,
      error: '请选择不同的两个阵位',
    };
  }
  const nextLineup = [...state.lineup];
  const tmp = nextLineup[indexA];
  nextLineup[indexA] = nextLineup[indexB];
  nextLineup[indexB] = tmp;

  return {
    ok: true,
    nextState: {
      ...state,
      lineup: nextLineup,
    },
  };
}

export function setLineupOrder(
  state: PlayerState,
  nextOrder: ReadonlyArray<string>,
): SetLineupOrderResult {
  if (nextOrder.length !== state.lineup.length) {
    return {
      ok: false,
      nextState: state,
      changed: false,
      error: '阵容人数不一致',
    };
  }
  const curSet = new Set(state.lineup);
  const nextSet = new Set(nextOrder);
  if (curSet.size !== nextSet.size) {
    return {
      ok: false,
      nextState: state,
      changed: false,
      error: '阵容包含重复好汉',
    };
  }
  for (const id of nextOrder) {
    if (!curSet.has(id)) {
      return {
        ok: false,
        nextState: state,
        changed: false,
        error: '只能重排当前已上阵好汉',
      };
    }
  }
  const changed = nextOrder.some((id, idx) => id !== state.lineup[idx]);
  if (!changed) {
    return {
      ok: true,
      nextState: state,
      changed: false,
    };
  }
  return {
    ok: true,
    nextState: {
      ...state,
      lineup: [...nextOrder],
    },
    changed: true,
  };
}

export function autoArrangeLineupState(
  state: PlayerState,
  heroes: ReadonlyArray<HeroDef> = DEFAULT_HEROES,
): SetLineupOrderResult {
  const heroMap = new Map(heroes.map((h) => [h.id, h]));
  const arranged = autoArrangeLineup(state.lineup, heroMap, state.roster);
  return setLineupOrder(state, arranged);
}

export function setGachaWishlist(
  state: PlayerState,
  wishlist: ReadonlyArray<string>,
  heroes: ReadonlyArray<HeroDef> = DEFAULT_HEROES,
  config: GameConfig = DEFAULT_CONFIG,
): SetWishlistResult {
  const maxSize = config.gacha.wishlistSize ?? 5;
  const ssrSet = new Set(heroes.filter((h) => h.rarity === 'SSR').map((h) => h.id));
  const unique: string[] = [];
  const seen = new Set<string>();
  for (const id of wishlist) {
    if (!ssrSet.has(id)) {
      return {
        ok: false,
        nextState: state,
        wishlist: state.gacha.wishlist ?? [],
        error: '心愿单仅可选择天罡 SSR 好汉',
      };
    }
    if (!seen.has(id)) {
      seen.add(id);
      unique.push(id);
      if (unique.length >= maxSize) break;
    }
  }
  const normalized = sanitizeWishlist(unique, heroes, state.starterFaction, maxSize);
  return {
    ok: true,
    nextState: {
      ...state,
      gacha: {
        ...state.gacha,
        wishlist: normalized,
      },
    },
    wishlist: normalized,
  };
}

export function pullGacha(
  state: PlayerState,
  count: 1 | 10,
  rng: () => number = Math.random,
  config: GameConfig = DEFAULT_CONFIG,
  heroes: ReadonlyArray<HeroDef> = DEFAULT_HEROES,
  now: number = Date.now(),
): PullGachaActionResult {
  const usesTalismans = config.gacha.currency === 'talismans';
  const totalCost = config.gacha.cost * count;
  const silverCost = usesTalismans ? 0 : totalCost;
  const talismanCost = usesTalismans ? totalCost : 0;

  if (usesTalismans) {
    const ownedTalismans = state.talismans ?? 0;
    if (ownedTalismans < talismanCost) {
      return {
        ok: false,
        nextState: state,
        items: [],
        silverCost: 0,
        talismanCost,
        error: `天书符不足（需 ${talismanCost} 张）`,
      };
    }
  } else if (state.silver < silverCost) {
    return {
      ok: false,
      nextState: state,
      items: [],
      silverCost,
      talismanCost: 0,
      error: `银两不足（需 ${silverCost} 两）`,
    };
  }

  const applyFirstTenProtection = count === 10 && !state.firstTenDone;
  const pullResult = gachaPull(state.gacha, count, config, rng, heroes, {
    firstTenFaction: applyFirstTenProtection
      ? (state.starterFaction ?? '步战')
      : undefined,
    preferredFaction: state.starterFaction,
  });
  const heroMap = new Map<string, HeroDef>(heroes.map((h) => [h.id, h]));
  const nextRoster: Record<string, RosterHero> = { ...state.roster };
  const items: EnrichedGachaItem[] = [];
  let addedMinions = 0;

  for (const item of pullResult.results) {
    if (item.heroId) {
      const existing = nextRoster[item.heroId];
      if (existing) {
        nextRoster[item.heroId] = {
          ...existing,
          duplicates: existing.duplicates + 1,
        };
        items.push({
          ...item,
          isDuplicate: true,
          hero: heroMap.get(item.heroId) ?? null,
        });
      } else {
        nextRoster[item.heroId] = {
          level: 1,
          star: 1,
          duplicates: 0,
          ascend: 0,
          equip: createEmptyEquipRefs(),
        };
        items.push({
          ...item,
          isDuplicate: false,
          hero: heroMap.get(item.heroId) ?? null,
        });
      }
    } else {
      addedMinions += 1;
      items.push({
        ...item,
        isDuplicate: false,
        hero: null,
      });
    }
  }

  const nextState: PlayerState = bumpDailyProgress(
    {
      ...state,
      silver: state.silver - pullResult.silverCost,
      talismans: (state.talismans ?? 0) - pullResult.talismanCost,
      roster: nextRoster,
      gacha: pullResult.nextState,
      minions: state.minions + addedMinions,
      firstTenDone: state.firstTenDone || applyFirstTenProtection,
      weeklyEvent: addWeeklyScore(state.weeklyEvent, now, 'gacha_week', count),
    },
    'gacha',
    1,
  );

  return {
    ok: true,
    nextState,
    items,
    pullResult,
    silverCost: pullResult.silverCost,
    talismanCost: pullResult.talismanCost,
  };
}

function grantHeroFragment(
  state: PlayerState,
  hero: HeroDef,
  cost: number,
): ExchangeMinionsResult {
  const existing = state.roster[hero.id];
  const isNew = !existing;
  // 修复送双份 Bug：未拥有时仅招募本体（duplicates: 0），已拥有才 +1 同名碎片
  const nextEntry: RosterHero = existing
    ? {
        ...existing,
        duplicates: existing.duplicates + 1,
      }
    : {
        level: 1,
        star: 1,
        duplicates: 0,
        ascend: 0,
        equip: createEmptyEquipRefs(),
      };

  const nextState: PlayerState = {
    ...state,
    minions: state.minions - cost,
    roster: {
      ...state.roster,
      [hero.id]: nextEntry,
    },
  };

  return {
    ok: true,
    nextState,
    hero,
    isNew,
    cost,
  };
}

export function exchangeMinionsRandomSr(
  state: PlayerState,
  rng: () => number = Math.random,
  config: GameConfig = DEFAULT_CONFIG,
  heroes: ReadonlyArray<HeroDef> = DEFAULT_HEROES,
): ExchangeMinionsResult {
  void config;
  if (state.minions < MINION_COST_RANDOM_SR) {
    return {
      ok: false,
      nextState: state,
      hero: null,
      isNew: false,
      cost: MINION_COST_RANDOM_SR,
      error: `喽啰不足（需 ${MINION_COST_RANDOM_SR} 张）`,
    };
  }

  const srPool = heroes.filter((h) => h.rarity === 'SR');
  if (srPool.length === 0) {
    return {
      ok: false,
      nextState: state,
      hero: null,
      isNew: false,
      cost: MINION_COST_RANDOM_SR,
      error: '暂无可兑换地煞好汉',
    };
  }

  const rawIdx = Math.floor(rng() * srPool.length);
  const idx = Math.max(0, Math.min(srPool.length - 1, rawIdx));
  const hero = srPool[idx];

  return grantHeroFragment(state, hero, MINION_COST_RANDOM_SR);
}

export function exchangeMinionsPick(
  state: PlayerState,
  heroId: string,
  config: GameConfig = DEFAULT_CONFIG,
  heroes: ReadonlyArray<HeroDef> = DEFAULT_HEROES,
): ExchangeMinionsResult {
  void config;
  if (state.minions < MINION_COST_PICK) {
    return {
      ok: false,
      nextState: state,
      hero: null,
      isNew: false,
      cost: MINION_COST_PICK,
      error: `喽啰不足（需 ${MINION_COST_PICK} 张）`,
    };
  }

  const hero = heroes.find((h) => h.id === heroId);
  if (!hero) {
    return {
      ok: false,
      nextState: state,
      hero: null,
      isNew: false,
      cost: MINION_COST_PICK,
      error: '无效好汉',
    };
  }

  return grantHeroFragment(state, hero, MINION_COST_PICK);
}

const DEFAULT_CHAPTER_WEIGHTS: Readonly<Record<string, Record<string, number>>> = {
  '1': { '1': 55, '2': 28, '3': 12, '4': 4, '5': 1 },
  '2': { '1': 46, '2': 30, '3': 16, '4': 6, '5': 2 },
  '3': { '1': 36, '2': 30, '3': 22, '4': 9, '5': 3 },
};

export function challengeStage(
  state: PlayerState,
  stageId: number,
  rng: () => number = Math.random,
  config: GameConfig = DEFAULT_CONFIG,
  heroes: ReadonlyArray<HeroDef> = DEFAULT_HEROES,
  stages: ReadonlyArray<StageDef> = DEFAULT_STAGES,
  equipmentDefs: ReadonlyArray<EquipDef> = DEFAULT_EQUIPMENT,
  dropRng: () => number = rng,
): ChallengeStageResult {
  const isEndless = config.endlessStages === true;
  const stage = isEndless
    ? getStage(stageId, stages, heroes)
    : stages.find((s) => s.id === stageId);
  if (!stage || stageId < 1) {
    throw new Error(`无效关卡：第 ${stageId} 关不存在`);
  }
  if (stageId > state.maxStage + 1) {
    throw new Error(`第 ${stageId} 关尚未解锁`);
  }
  if (state.lineup.length === 0) {
    throw new Error('请至少上阵一位好汉后再发起挑战');
  }

  const stepBonus = config.equipEnhanceStepBonus ?? 0.1;
  const members: TeamMemberSpec[] = state.lineup.map((heroId, idx) => {
    const owned = state.roster[heroId];
    if (!owned) {
      throw new Error(`上阵好汉 ${heroId} 不在名册中`);
    }
    return {
      heroId,
      level: owned.level,
      star: owned.star,
      ascend: owned.ascend ?? 0,
      equipBonus: equipBonusOf(owned.equip, state.equipment, equipmentDefs, stepBonus),
      position: idx,
    };
  });

  const allyUnits = buildAllyTeam(members, heroes, config, codexStatBonus(state, heroes));
  const enemyUnits = buildStageEnemies(stage, heroes, config);
  const result = simulateBattle(allyUnits, enemyUnits, config, rng);

  const won = result.winner === 'ally';
  const isFirstClear = won && stageId === state.maxStage + 1;
  const isFrontierAttempt =
    stageId === state.maxStage + 1 || (!isEndless && state.maxStage >= stages.length);
  const mods = getModeModifiers(state.mode);
  // P0-5 拍板铁律：重复刷已通关主线关，银两、军令、装备、天书符全部为 0 收益（仅作演武复盘）
  const baseSilver = isFirstClear ? firstClearSilverReward(stageId, stage.isBoss, config) : 0;
  const rewardSilver = Math.round(baseSilver * mods.rewardMult);
  const nextMaxStage = isFirstClear
    ? isEndless
      ? state.maxStage + 1
      : Math.min(stages.length, state.maxStage + 1)
    : state.maxStage;

  let dropTokens = 0;
  let dropTalismans = 0;
  let dropEquip: EquipInstance | null = null;
  let nextChests = state.chests;
  let nextEquipment = state.equipment;
  let nextEquipUid = state.nextEquipUid;

  if (isFirstClear) {
    const dropCfg = config.stageDrop;
    dropTokens = stage.isBoss
      ? (dropCfg?.tokenFirstBoss ?? 3)
      : (dropCfg?.tokenFirstNormal ?? 1);
    dropTalismans = firstClearTalismanDrop(stageId, stage.isBoss);
    const stageChest = stageFirstClearChest(stageId, stage.isBoss);
    nextChests =
      stageChest.count > 0
        ? addChests(state.chests, { [stageChest.tier]: stageChest.count })
        : normalizeChestBag(state.chests);

    const equipChance = dropCfg?.equipFirstChance ?? 0.2;
    if (equipChance >= 1 || (equipChance > 0 && dropRng() < equipChance)) {
      const chapterKey = String(Math.min(3, getStageChapterNumber(stageId)));
      const weights =
        dropCfg?.chapterWeights?.[chapterKey] ??
        DEFAULT_CHAPTER_WEIGHTS[chapterKey] ??
        DEFAULT_CHAPTER_WEIGHTS['1'];
      const rolledDef = rollEquipDef(weights, dropRng, equipmentDefs);
      if (rolledDef) {
        dropEquip = {
          uid: nextEquipUid,
          defId: rolledDef.id,
          level: 0,
        };
        nextEquipment = [...state.equipment, dropEquip];
        nextEquipUid += 1;
      }
    }
  }

  // 注意：挑战最新主线关无论胜负均计入日课（防卡关玩家完不成日课），复刷旧关不重置挂机锚点
  const baseNextState: PlayerState = {
    ...state,
    silver: state.silver + rewardSilver,
    talismans: (state.talismans ?? 0) + dropTalismans,
    tokens: state.tokens + dropTokens,
    maxStage: nextMaxStage,
    chests: nextChests ?? createEmptyChestBag(),
    equipment: nextEquipment,
    nextEquipUid,
  };
  const nextState: PlayerState = isFrontierAttempt
    ? bumpDailyProgress(baseNextState, 'battle', 1)
    : baseNextState;

  return {
    result,
    nextState,
    rewardSilver,
    isFirstClear,
    drop: {
      tokens: dropTokens,
      talismans: dropTalismans,
      equip: dropEquip,
    },
    stage,
    allyUnits,
    enemyUnits,
  };
}

/**
 * 计算当前上阵队伍总战力。
 * 口径：先对每位上阵好汉按当前 level/star/ascend/equip 计算 heroFinalStats 并调用 calcPower 求单人战力，
 * 将所有上阵好汉单人战力求和后，再统一叠加上阵阵营的 bondBonus 加成（总和 × (1 + bondBonus)）并四舍五入。
 */
export function teamPower(
  state: PlayerState,
  config: GameConfig = DEFAULT_CONFIG,
  heroes: ReadonlyArray<HeroDef> = DEFAULT_HEROES,
  equipmentDefs: ReadonlyArray<EquipDef> = DEFAULT_EQUIPMENT,
): number {
  if (state.lineup.length === 0) return 0;
  const heroMap = new Map<string, HeroDef>(heroes.map((h) => [h.id, h]));
  const stepBonus = config.equipEnhanceStepBonus ?? 0.1;

  const activeHeroes: HeroDef[] = [];
  let rawSum = 0;

  for (const heroId of state.lineup) {
    const hero = heroMap.get(heroId);
    const entry = state.roster[heroId];
    if (!hero || !entry) continue;
    activeHeroes.push(hero);
    const equipBonus = equipBonusOf(entry.equip, state.equipment, equipmentDefs, stepBonus);
    const stats = heroFinalStats(
      hero,
      {
        level: entry.level,
        star: entry.star,
        ascend: entry.ascend ?? 0,
        equipBonus,
      },
      config,
    );
    rawSum += calcPower(stats, config);
  }

  if (activeHeroes.length === 0) return 0;
  const bonus =
    bondBonus(activeHeroes, config) +
    comboBonus(
      activeHeroes.map((h) => h.id),
      config,
    ) +
    codexStatBonus(state, heroes);
  return Math.round(rawSum * (1 + bonus));
}

export interface CodexMilestoneDef {
  readonly id: string;
  readonly needOwned: number;
  readonly statBonus: number;
  readonly silver: number;
  readonly talismans: number;
  readonly label: string;
}

export const CODEX_MILESTONES: readonly CodexMilestoneDef[] = [
  { id: 'ms-10', needOwned: 10, statBonus: 0.03, silver: 1000, talismans: 3, label: '聚义十将' },
  { id: 'ms-20', needOwned: 20, statBonus: 0.06, silver: 2500, talismans: 5, label: '群雄二十' },
  { id: 'ms-30', needOwned: 30, statBonus: 0.1, silver: 5000, talismans: 8, label: '天罡过半' },
  { id: 'ms-48', needOwned: 48, statBonus: 0.15, silver: 10000, talismans: 15, label: '百八初录' },
  { id: 'ms-60', needOwned: 60, statBonus: 0.18, silver: 18000, talismans: 20, label: '六十豪杰' },
  { id: 'ms-80', needOwned: 80, statBonus: 0.22, silver: 30000, talismans: 25, label: '八十聚义' },
  { id: 'ms-108', needOwned: 108, statBonus: 0.28, silver: 80000, talismans: 40, label: '百八全录' },
] as const;

export function countOwnedPlayableHeroes(
  roster: PlayerState['roster'],
  heroes: ReadonlyArray<HeroDef> = DEFAULT_HEROES,
): number {
  const validSet = new Set(heroes.map((h) => h.id));
  let count = 0;
  for (const id of Object.keys(roster)) {
    if (validSet.has(id)) count += 1;
  }
  return count;
}

/** 图鉴收藏全局属性加成：收集满 10 / 20 / 30 / 48 位好汉永久提升全队 +3% / +6% / +10% / +15% */
export function codexStatBonus(
  state: Pick<PlayerState, 'roster'>,
  heroes: ReadonlyArray<HeroDef> = DEFAULT_HEROES,
): number {
  const owned = countOwnedPlayableHeroes(state.roster, heroes);
  let best = 0;
  for (const ms of CODEX_MILESTONES) {
    if (owned >= ms.needOwned) best = ms.statBonus;
  }
  return best;
}

export interface ClaimCodexResult {
  ok: boolean;
  nextState: PlayerState;
  silverGained: number;
  talismansGained: number;
  claimedCount: number;
  error?: string;
}

export function claimCodexHeroReward(
  state: PlayerState,
  heroId: string,
  heroes: ReadonlyArray<HeroDef> = DEFAULT_HEROES,
): ClaimCodexResult {
  const hero = heroes.find((h) => h.id === heroId);
  if (!hero || !state.roster[heroId]) {
    return {
      ok: false,
      nextState: state,
      silverGained: 0,
      talismansGained: 0,
      claimedCount: 0,
      error: '尚未收录该好汉',
    };
  }
  const claimed = state.codexClaimed ?? [];
  if (claimed.includes(heroId)) {
    return {
      ok: false,
      nextState: state,
      silverGained: 0,
      talismansGained: 0,
      claimedCount: 0,
      error: '已领取该好汉收录奖励',
    };
  }
  const mods = getModeModifiers(state.mode);
  const silverGained = Math.round((hero.rarity === 'SSR' ? 800 : 300) * mods.rewardMult);
  const talismansGained = 1;
  const nextState: PlayerState = {
    ...state,
    silver: state.silver + silverGained,
    talismans: (state.talismans ?? 0) + talismansGained,
    codexClaimed: [...claimed, heroId],
  };
  return { ok: true, nextState, silverGained, talismansGained, claimedCount: 1 };
}

export function claimCodexMilestone(
  state: PlayerState,
  milestoneId: string,
  heroes: ReadonlyArray<HeroDef> = DEFAULT_HEROES,
): ClaimCodexResult {
  const ms = CODEX_MILESTONES.find((m) => m.id === milestoneId);
  if (!ms) {
    return {
      ok: false,
      nextState: state,
      silverGained: 0,
      talismansGained: 0,
      claimedCount: 0,
      error: '里程碑不存在',
    };
  }
  const claimed = state.codexClaimed ?? [];
  if (claimed.includes(milestoneId)) {
    return {
      ok: false,
      nextState: state,
      silverGained: 0,
      talismansGained: 0,
      claimedCount: 0,
      error: '该里程碑奖励已领取',
    };
  }
  const owned = countOwnedPlayableHeroes(state.roster, heroes);
  if (owned < ms.needOwned) {
    return {
      ok: false,
      nextState: state,
      silverGained: 0,
      talismansGained: 0,
      claimedCount: 0,
      error: `需收录 ${ms.needOwned} 位好汉（当前 ${owned} 位）`,
    };
  }
  const mods = getModeModifiers(state.mode);
  const silverGained = Math.round(ms.silver * mods.rewardMult);
  const nextState: PlayerState = {
    ...state,
    silver: state.silver + silverGained,
    talismans: (state.talismans ?? 0) + ms.talismans,
    codexClaimed: [...claimed, milestoneId],
  };
  return {
    ok: true,
    nextState,
    silverGained,
    talismansGained: ms.talismans,
    claimedCount: 1,
  };
}

export function claimAllCodexRewards(
  state: PlayerState,
  heroes: ReadonlyArray<HeroDef> = DEFAULT_HEROES,
): ClaimCodexResult {
  let cur = state;
  let silverGained = 0;
  let talismansGained = 0;
  let claimedCount = 0;

  for (const hero of heroes) {
    if (cur.roster[hero.id] && !(cur.codexClaimed ?? []).includes(hero.id)) {
      const r = claimCodexHeroReward(cur, hero.id, heroes);
      if (r.ok) {
        cur = r.nextState;
        silverGained += r.silverGained;
        talismansGained += r.talismansGained;
        claimedCount += 1;
      }
    }
  }
  for (const ms of CODEX_MILESTONES) {
    if (!(cur.codexClaimed ?? []).includes(ms.id)) {
      const r = claimCodexMilestone(cur, ms.id, heroes);
      if (r.ok) {
        cur = r.nextState;
        silverGained += r.silverGained;
        talismansGained += r.talismansGained;
        claimedCount += 1;
      }
    }
  }

  if (claimedCount === 0) {
    return {
      ok: false,
      nextState: state,
      silverGained: 0,
      talismansGained: 0,
      claimedCount: 0,
      error: '暂无可领取的图鉴奖励',
    };
  }
  return { ok: true, nextState: cur, silverGained, talismansGained, claimedCount };
}

export function getLineupBonds(
  state: PlayerState,
  config: GameConfig = DEFAULT_CONFIG,
  heroes: ReadonlyArray<HeroDef> = DEFAULT_HEROES,
): { totalBonus: number; details: FactionBondDetail[]; combos: ActiveHeroCombo[] } {
  const heroMap = new Map<string, HeroDef>(heroes.map((h) => [h.id, h]));
  const counts = new Map<Faction, number>();
  const activeHeroes: HeroDef[] = [];

  for (const heroId of state.lineup) {
    const hero = heroMap.get(heroId);
    if (!hero || !state.roster[heroId]) continue;
    activeHeroes.push(hero);
    counts.set(hero.faction, (counts.get(hero.faction) ?? 0) + 1);
  }

  const sortedBonds = [...config.bonds].sort((a, b) => b.count - a.count);
  const details: FactionBondDetail[] = [];
  for (const [faction, count] of counts.entries()) {
    const matched = sortedBonds.find((b) => count >= b.count);
    if (matched) {
      details.push({ faction, count, bonus: matched.bonus });
    }
  }

  const activeIds = activeHeroes.map((h) => h.id);
  const combos = getActiveHeroCombos(activeIds, config);
  const totalBonus =
    Math.round((bondBonus(activeHeroes, config) + comboBonus(activeIds, config)) * 10000) /
    10000;

  return {
    totalBonus,
    details,
    combos,
  };
}

/** 把 lastTickTs → now 的挂机时间折算成银两（按 offlineCapHours 封顶，0 表示不封顶；体验服享 ×5 倍率） */
function accrueIdleSilver(
  state: PlayerState,
  now: number,
  config: GameConfig,
): { minutes: number; effectiveMinutes: number; capped: boolean; silver: number } {
  const elapsedMinutes = Math.max(0, now - state.lastTickTs) / 60000;
  const unlimited = config.offlineCapHours <= 0;
  const capMinutes = unlimited ? Infinity : config.offlineCapHours * 60;
  const effectiveMinutes = Math.min(elapsedMinutes, capMinutes);
  const capped = !unlimited && elapsedMinutes > capMinutes;
  const mods = getModeModifiers(state.mode);
  const silver = idleIncome(Math.max(1, state.maxStage), effectiveMinutes, config) * mods.idleMult;
  return { minutes: elapsedMinutes, effectiveMinutes, capped, silver };
}

/** 当前可领取的挂机银两 = 已存待领 + 从 lastTickTs 起在线实时累积的部分（不修改存档） */
export function pendingIdleAmount(
  state: PlayerState,
  now: number,
  config: GameConfig = DEFAULT_CONFIG,
): number {
  const { silver } = accrueIdleSilver(state, now, config);
  return state.pendingIdle + silver;
}

/**
 * 纯挂机结算（只算挂机收益、不模拟战斗，供数值模拟脚本/测试使用）：
 * 把 lastTickTs → now 的挂机银两累积进 pendingIdle（待领取），不直接入账。
 */
export function collectIdle(
  state: PlayerState,
  now: number,
  rng?: () => number,
  config: GameConfig = DEFAULT_CONFIG,
): CollectIdleResult {
  void rng;
  const acc = accrueIdleSilver(state, now, config);
  const idleChests = calcIdleChests(acc.effectiveMinutes, acc.capped);
  const nextState: PlayerState = {
    ...state,
    pendingIdle: state.pendingIdle + acc.silver,
    pendingChests: addChests(state.pendingChests, idleChests),
    lastTickTs: Math.max(state.lastTickTs, now),
  };
  return {
    nextState,
    settle: {
      elapsedMinutes: acc.minutes,
      effectiveMinutes: acc.effectiveMinutes,
      capped: acc.capped,
      silver: Math.floor(acc.silver),
      idleSilver: Math.floor(acc.silver),
      battleSilver: 0,
      chestsCount: totalChestCount(idleChests),
      push: null,
    },
  };
}

/**
 * 离线/回前台结算：
 * - 离线期间自动闯关（真实战斗模拟，赢了才进下一关，输了重复挑战直到时间耗尽或卡关）；
 * - 全程按所在关卡速率累积挂机银两；
 * - 全部收益进 pendingIdle（待领取），点领取才入账。
 */
export function settleOffline(
  state: PlayerState,
  now: number,
  rng: () => number = Math.random,
  config: GameConfig = DEFAULT_CONFIG,
  heroes: ReadonlyArray<HeroDef> = DEFAULT_HEROES,
  stages: ReadonlyArray<StageDef> = DEFAULT_STAGES,
  equipmentDefs: ReadonlyArray<EquipDef> = DEFAULT_EQUIPMENT,
): CollectIdleResult {
  const outcome = simulateOffline(
    state,
    now,
    config,
    heroes,
    stages,
    rng,
    equipmentDefs,
  );
  const mods = getModeModifiers(state.mode);
  const scaledIdle = outcome.idleSilver * mods.idleMult;
  const scaledBattle = Math.round(outcome.battleSilver * mods.rewardMult);
  const total = scaledIdle + scaledBattle;
  const nextState: PlayerState = {
    ...state,
    maxStage: outcome.maxStage,
    pendingIdle: state.pendingIdle + total,
    pendingChests: addChests(state.pendingChests, outcome.chests),
    tokens: state.tokens + outcome.battleTokens,
    talismans: (state.talismans ?? 0) + outcome.battleTalismans,
    lastTickTs: Math.max(state.lastTickTs, now),
  };
  return {
    nextState,
    settle: {
      elapsedMinutes: outcome.elapsedMinutes,
      effectiveMinutes: outcome.effectiveMinutes,
      capped: outcome.capped,
      silver: Math.floor(total),
      idleSilver: Math.floor(scaledIdle),
      battleSilver: scaledBattle,
      battleTokens: outcome.battleTokens,
      battleTalismans: outcome.battleTalismans,
      chestsCount: totalChestCount(outcome.chests),
      push: outcome.push ? { ...outcome.push, battleSilver: scaledBattle } : null,
    },
  };
}

/** 领取待领挂机银两与待领挂机宝箱：入账到 silver/chests，保留小数余量并重置计时锚点 */
export function claimPendingIdle(
  state: PlayerState,
  now: number,
  config: GameConfig = DEFAULT_CONFIG,
): ClaimIdleResult {
  const acc = accrueIdleSilver(state, now, config);
  const pool = state.pendingIdle + acc.silver;
  const claimed = Math.floor(pool);
  const liveChests = calcIdleChests(acc.effectiveMinutes, acc.capped);
  const allPendingChests = addChests(state.pendingChests, liveChests);
  const hasChests = totalChestCount(allPendingChests) > 0;
  const nextState: PlayerState = {
    ...state,
    silver: state.silver + claimed,
    pendingIdle: Math.max(0, pool - claimed),
    chests: hasChests ? addChests(state.chests, allPendingChests) : normalizeChestBag(state.chests),
    pendingChests: createEmptyChestBag(),
    lastTickTs: Math.max(state.lastTickTs, now),
  };
  return { nextState, claimed };
}

export interface QuickIdleResult {
  ok: boolean;
  nextState: PlayerState;
  silverGained: number;
  error?: string;
}

export const QUICK_IDLE_MINUTES = 120;

export function isQuickIdleAvailable(state: PlayerState, now: number = Date.now()): boolean {
  return state.quickIdleUsedDay !== getDayKey(now);
}

/** P1-1：每日 1 次免费「急行军」，立即领取 2 小时挂机银两（体验服 ×5） */
export function claimQuickIdle(
  state: PlayerState,
  now: number = Date.now(),
  config: GameConfig = DEFAULT_CONFIG,
): QuickIdleResult {
  const dayKey = getDayKey(now);
  if (state.quickIdleUsedDay === dayKey) {
    return {
      ok: false,
      nextState: state,
      silverGained: 0,
      error: '今日免费急行军已使用，明日零点重置',
    };
  }
  const mods = getModeModifiers(state.mode);
  const silverGained = Math.max(
    1,
    Math.floor(idleIncome(Math.max(1, state.maxStage), QUICK_IDLE_MINUTES, config) * mods.idleMult),
  );
  return {
    ok: true,
    nextState: {
      ...state,
      silver: state.silver + silverGained,
      chests: addChests(state.chests, { wood: 4 }),
      quickIdleUsedDay: dayKey,
    },
    silverGained,
  };
}

// =========================================================
// P1-2: 300 层「聚义试炼塔」（无体力无限重试 + 仅首通领奖 + 每日镇塔俸禄）
// =========================================================

export interface ChallengeTowerResult extends ChallengeStageResult {
  towerFloor: TowerFloorDef;
  wishlistShardsGained: number;
  wishlistHeroId: string | null;
}

export interface TowerAutoClimbResult {
  ok: boolean;
  nextState: PlayerState;
  floorsCleared: number;
  startFloor: number;
  endFloor: number;
  totalSilver: number;
  totalTokens: number;
  totalTalismans: number;
  totalWishlistShards: number;
  error?: string;
}

export interface TowerSalaryResult {
  ok: boolean;
  nextState: PlayerState;
  silver: number;
  tokens: number;
  talismans: number;
  error?: string;
}

export function isTowerSalaryAvailable(state: PlayerState, now: number = Date.now()): boolean {
  return (state.towerMaxFloor ?? 0) > 0 && state.towerSalaryDay !== getDayKey(now);
}

/** 挑战聚义试炼塔指定层（无体力限制，败北不扣任何次数，仅首通发奖，复刷旧层全 0 收益） */
export function challengeTowerFloor(
  state: PlayerState,
  floor: number,
  rng: () => number = Math.random,
  config: GameConfig = DEFAULT_CONFIG,
  heroes: ReadonlyArray<HeroDef> = DEFAULT_HEROES,
  equipmentDefs: ReadonlyArray<EquipDef> = DEFAULT_EQUIPMENT,
  dropRng: () => number = rng,
): ChallengeTowerResult {
  const curMaxFloor = state.towerMaxFloor ?? 0;
  if (state.maxStage < TOWER_UNLOCK_STAGE && curMaxFloor <= 0) {
    throw new Error(`主线通关第 ${TOWER_UNLOCK_STAGE} 关后解锁聚义试炼塔`);
  }
  if (!Number.isInteger(floor) || floor < 1 || floor > TOWER_MAX_FLOOR) {
    throw new Error(`无效塔层：第 ${floor} 层不存在`);
  }
  if (floor > curMaxFloor + 1) {
    throw new Error(`第 ${floor} 层尚未解锁（请先通关第 ${curMaxFloor + 1} 层）`);
  }
  if (state.lineup.length === 0) {
    throw new Error('请至少上阵一位好汉后再挑战试炼塔');
  }

  const floorDef = getTowerFloor(floor, heroes);
  const stepBonus = config.equipEnhanceStepBonus ?? 0.1;
  const members: TeamMemberSpec[] = state.lineup.map((heroId, idx) => {
    const owned = state.roster[heroId];
    if (!owned) throw new Error(`上阵好汉 ${heroId} 不在名册中`);
    return {
      heroId,
      level: owned.level,
      star: owned.star,
      ascend: owned.ascend ?? 0,
      equipBonus: equipBonusOf(owned.equip, state.equipment, equipmentDefs, stepBonus),
      position: idx,
    };
  });

  const allyUnits = buildAllyTeam(members, heroes, config, codexStatBonus(state, heroes));
  const enemyUnits = buildTowerEnemies(floorDef, heroes, config);
  const result = simulateBattle(allyUnits, enemyUnits, config, rng);

  const won = result.winner === 'ally';
  const isFirstClear = won && floor === curMaxFloor + 1;
  const mods = getModeModifiers(state.mode);

  let rewardSilver = 0;
  let dropTokens = 0;
  let dropTalismans = 0;
  let dropEquip: EquipInstance | null = null;
  let wishlistShardsGained = 0;
  let wishlistHeroId: string | null = null;
  let nextRoster = state.roster;
  let nextChests = state.chests;
  let nextEquipment = state.equipment;
  let nextEquipUid = state.nextEquipUid;

  if (isFirstClear) {
    const rw = floorDef.reward;
    rewardSilver = Math.round(rw.silver * mods.rewardMult);
    dropTokens = rw.tokens;
    dropTalismans = rw.talismans;
    nextChests =
      rw.chestCount > 0
        ? addChests(state.chests, { [rw.chestTier]: rw.chestCount })
        : normalizeChestBag(state.chests);

    if (rw.wishlistShards > 0) {
      const targetId =
        state.gacha.wishlist?.[0] ??
        state.lineup.find((id) => heroes.find((h) => h.id === id)?.rarity === 'SSR') ??
        'hero-14';
      const existing = state.roster[targetId];
      wishlistHeroId = targetId;
      wishlistShardsGained = rw.wishlistShards;
      if (existing) {
        nextRoster = {
          ...state.roster,
          [targetId]: { ...existing, duplicates: existing.duplicates + rw.wishlistShards },
        };
      } else {
        nextRoster = {
          ...state.roster,
          [targetId]: {
            level: 1,
            star: 1,
            duplicates: Math.max(0, rw.wishlistShards - 1),
            ascend: 0,
            equip: createEmptyEquipRefs(),
          },
        };
      }
    }

    if (rw.equipMinQuality) {
      const candidates = equipmentDefs.filter((e) => e.quality >= rw.equipMinQuality!);
      const picked =
        candidates.length > 0
          ? candidates[Math.floor(dropRng() * candidates.length)]
          : null;
      if (picked) {
        dropEquip = { uid: nextEquipUid, defId: picked.id, level: 0 };
        nextEquipment = [...state.equipment, dropEquip];
        nextEquipUid += 1;
      }
    }
  }

  const nextMaxFloor = isFirstClear ? floor : curMaxFloor;
  const baseNext: PlayerState = {
    ...state,
    silver: state.silver + rewardSilver,
    tokens: state.tokens + dropTokens,
    talismans: (state.talismans ?? 0) + dropTalismans,
    towerMaxFloor: nextMaxFloor,
    chests: nextChests ?? createEmptyChestBag(),
    roster: nextRoster,
    equipment: nextEquipment,
    nextEquipUid,
  };
  // 挑战试炼塔（无论胜负）计入日课 battle 进度，彻底防止卡关日课死锁
  const nextState = bumpDailyProgress(baseNext, 'battle', 1);

  return {
    result,
    nextState,
    rewardSilver,
    isFirstClear,
    drop: {
      tokens: dropTokens,
      talismans: dropTalismans,
      equip: dropEquip,
    },
    stage: towerFloorToStageDef(floorDef),
    allyUnits,
    enemyUnits,
    towerFloor: floorDef,
    wishlistShardsGained,
    wishlistHeroId,
  };
}

/** 一键连续爬塔（连续挑战未通新层，遇首败或达上限即停） */
export function autoClimbTower(
  state: PlayerState,
  maxSteps = 10,
  rng: () => number = Math.random,
  config: GameConfig = DEFAULT_CONFIG,
  heroes: ReadonlyArray<HeroDef> = DEFAULT_HEROES,
  equipmentDefs: ReadonlyArray<EquipDef> = DEFAULT_EQUIPMENT,
): TowerAutoClimbResult {
  const startFloor = state.towerMaxFloor ?? 0;
  if (state.maxStage < TOWER_UNLOCK_STAGE && startFloor <= 0) {
    return {
      ok: false,
      nextState: state,
      floorsCleared: 0,
      startFloor,
      endFloor: startFloor,
      totalSilver: 0,
      totalTokens: 0,
      totalTalismans: 0,
      totalWishlistShards: 0,
      error: `主线通关第 ${TOWER_UNLOCK_STAGE} 关解锁聚义试炼塔`,
    };
  }
  if (startFloor >= TOWER_MAX_FLOOR) {
    return {
      ok: false,
      nextState: state,
      floorsCleared: 0,
      startFloor,
      endFloor: startFloor,
      totalSilver: 0,
      totalTokens: 0,
      totalTalismans: 0,
      totalWishlistShards: 0,
      error: '已登顶 300 层！',
    };
  }

  let cur = state;
  let floorsCleared = 0;
  let totalSilver = 0;
  let totalTokens = 0;
  let totalTalismans = 0;
  let totalWishlistShards = 0;
  const limit = Math.max(1, Math.min(30, Math.floor(maxSteps)));

  for (let i = 0; i < limit; i += 1) {
    const nextFloor = (cur.towerMaxFloor ?? 0) + 1;
    if (nextFloor > TOWER_MAX_FLOOR) break;
    const res = challengeTowerFloor(cur, nextFloor, rng, config, heroes, equipmentDefs, rng);
    if (res.result.winner !== 'ally') {
      // 保留日课计数但不扣任何次数
      cur = res.nextState;
      break;
    }
    cur = res.nextState;
    floorsCleared += 1;
    totalSilver += res.rewardSilver;
    totalTokens += res.drop.tokens;
    totalTalismans += res.drop.talismans;
    totalWishlistShards += res.wishlistShardsGained;
  }

  if (floorsCleared === 0) {
    return {
      ok: false,
      nextState: cur,
      floorsCleared: 0,
      startFloor,
      endFloor: startFloor,
      totalSilver: 0,
      totalTokens: 0,
      totalTalismans: 0,
      totalWishlistShards: 0,
      error: `第 ${startFloor + 1} 层挑战失利，建议调换挂件或强化主 C 后再试（不扣次数）`,
    };
  }

  return {
    ok: true,
    nextState: cur,
    floorsCleared,
    startFloor,
    endFloor: cur.towerMaxFloor ?? startFloor,
    totalSilver,
    totalTokens,
    totalTalismans,
    totalWishlistShards,
  };
}

/** 每日一键领取镇塔俸禄 */
export function claimTowerDailySalary(
  state: PlayerState,
  now: number = Date.now(),
): TowerSalaryResult {
  const maxFloor = state.towerMaxFloor ?? 0;
  if (maxFloor <= 0) {
    return {
      ok: false,
      nextState: state,
      silver: 0,
      tokens: 0,
      talismans: 0,
      error: '请先通关试炼塔第 1 层后再领每日俸禄',
    };
  }
  const dayKey = getDayKey(now);
  if (state.towerSalaryDay === dayKey) {
    return {
      ok: false,
      nextState: state,
      silver: 0,
      tokens: 0,
      talismans: 0,
      error: '今日镇塔俸禄已领取，明日零点重置',
    };
  }
  const salary = calcTowerDailySalary(maxFloor);
  const mods = getModeModifiers(state.mode);
  const silver = Math.round(salary.silver * mods.rewardMult);
  return {
    ok: true,
    nextState: {
      ...state,
      silver: state.silver + silver,
      tokens: state.tokens + salary.tokens,
      talismans: (state.talismans ?? 0) + salary.talismans,
      chests:
        salary.chestCount > 0
          ? addChests(state.chests, { [salary.chestTier]: salary.chestCount })
          : normalizeChestBag(state.chests),
      towerSalaryDay: dayKey,
    },
    silver,
    tokens: salary.tokens,
    talismans: salary.talismans,
  };
}

// =========================================================
// P1-3: 5 级梁山战利品宝箱开启与积分循环状态操作
// =========================================================

export interface OpenChestActionResult {
  ok: boolean;
  nextState: PlayerState;
  outcome?: ChestOpenOutcome;
  error?: string;
}

export function openChestAction(
  state: PlayerState,
  tier: ChestTier,
  count: number | 'all',
  rng: () => number = Math.random,
  config: GameConfig = DEFAULT_CONFIG,
  heroes: ReadonlyArray<HeroDef> = DEFAULT_HEROES,
  equipmentDefs: ReadonlyArray<EquipDef> = DEFAULT_EQUIPMENT,
  now: number = Date.now(),
): OpenChestActionResult {
  const bag = normalizeChestBag(state.chests);
  const owned = bag[tier] ?? 0;
  if (owned <= 0) {
    return { ok: false, nextState: state, error: '当前没有该品阶宝箱可开启' };
  }
  const toOpen =
    count === 'all' ? owned : Math.max(1, Math.min(owned, Math.floor(count)));
  const mods = getModeModifiers(state.mode);
  const wishlist = sanitizeWishlist(
    state.gacha.wishlist,
    heroes,
    state.starterFaction,
    config.gacha.wishlistSize ?? 5,
  );

  const outcome = simulateOpenChests(
    tier,
    toOpen,
    state.chestPoints ?? 0,
    state.chestRound ?? 1,
    {
      maxStage: Math.max(1, state.maxStage),
      config,
      heroes,
      equipmentDefs,
      wishlist,
      rewardMult: mods.rewardMult,
    },
    rng,
  );

  // 扣减已开宝箱，并加入积分里程碑返还的新宝箱
  const afterDeduct: ChestBag = { ...bag, [tier]: Math.max(0, owned - toOpen) };
  const nextChests = addChests(afterDeduct, outcome.bonusChests);

  // 入库开出的装备
  let nextEquipUid = state.nextEquipUid;
  const addedEquips: EquipInstance[] = outcome.equipDefIds.map((defId) => {
    const inst: EquipInstance = { uid: nextEquipUid, defId, level: 0 };
    nextEquipUid += 1;
    return inst;
  });

  // 入库开出的好汉碎片（未拥有时直接招募 duplicates=0，避免买一送二 Bug）
  let nextRoster = state.roster;
  if (outcome.heroShardIds.length > 0) {
    nextRoster = { ...state.roster };
    for (const heroId of outcome.heroShardIds) {
      const existing = nextRoster[heroId];
      if (existing) {
        nextRoster[heroId] = { ...existing, duplicates: existing.duplicates + 1 };
      } else {
        nextRoster[heroId] = {
          level: 1,
          star: 1,
          duplicates: 0,
          ascend: 0,
          equip: createEmptyEquipRefs(),
        };
      }
    }
  }

  return {
    ok: true,
    nextState: {
      ...state,
      silver: state.silver + outcome.silver,
      tokens: state.tokens + outcome.tokens,
      talismans: (state.talismans ?? 0) + outcome.talismans,
      chests: nextChests,
      chestPoints: outcome.nextPoints,
      chestRound: outcome.nextRound,
      chestsOpenedTotal: (state.chestsOpenedTotal ?? 0) + outcome.openedCount,
      weeklyEvent: addWeeklyScore(state.weeklyEvent, now, 'chest_week', outcome.pointsGained),
      roster: nextRoster,
      equipment: addedEquips.length > 0 ? [...state.equipment, ...addedEquips] : state.equipment,
      nextEquipUid,
    },
    outcome,
  };
}

// =========================================================
// P2-1: 7 日聚义大礼 + 本地 3 周循环庆典 + 常驻军令兑换坊
// =========================================================

export interface ClaimEventRewardResult {
  ok: boolean;
  nextState: PlayerState;
  error?: string;
}

function applyEventRewardBundle(
  state: PlayerState,
  bundle: EventRewardBundle,
  heroes: ReadonlyArray<HeroDef>,
  equipmentDefs: ReadonlyArray<EquipDef>,
): PlayerState {
  const mods = getModeModifiers(state.mode);
  const stageScale = economyStageSilverScale(state.maxStage, DEFAULT_CONFIG);
  const addSilver = bundle.silver
    ? Math.round(bundle.silver * Math.max(1, Math.pow(stageScale, 0.5)) * mods.rewardMult)
    : 0;
  const addTokens = bundle.tokens ?? 0;
  const addTalismans = bundle.talismans ?? 0;
  let nextChests = normalizeChestBag(state.chests);
  if (bundle.chestTier && bundle.chestCount && bundle.chestCount > 0) {
    nextChests = addChests(nextChests, { [bundle.chestTier]: bundle.chestCount });
  }

  let nextRoster = state.roster;
  if (bundle.wishlistShards && bundle.wishlistShards > 0) {
    const targetId =
      state.gacha.wishlist?.[0] ??
      state.lineup.find((id) => heroes.find((h) => h.id === id)?.rarity === 'SSR') ??
      'hero-14';
    const existing = state.roster[targetId];
    if (existing) {
      nextRoster = {
        ...state.roster,
        [targetId]: { ...existing, duplicates: existing.duplicates + bundle.wishlistShards },
      };
    } else {
      nextRoster = {
        ...state.roster,
        [targetId]: {
          level: 1,
          star: 1,
          duplicates: Math.max(0, bundle.wishlistShards - 1),
          ascend: 0,
          equip: createEmptyEquipRefs(),
        },
      };
    }
  }

  let nextEquipment = state.equipment;
  let nextEquipUid = state.nextEquipUid;
  if (bundle.equipQuality) {
    const candidates = equipmentDefs.filter((e) => e.quality >= bundle.equipQuality!);
    const picked = candidates[0];
    if (picked) {
      nextEquipment = [...state.equipment, { uid: nextEquipUid, defId: picked.id, level: 0 }];
      nextEquipUid += 1;
    }
  }

  return {
    ...state,
    silver: state.silver + addSilver,
    tokens: state.tokens + addTokens,
    talismans: (state.talismans ?? 0) + addTalismans,
    chests: nextChests,
    roster: nextRoster,
    equipment: nextEquipment,
    nextEquipUid,
  };
}

export function getSevenDaySnapshot(
  state: PlayerState,
  now: number = Date.now(),
): SevenDayProgressSnapshot {
  const entries = Object.values(state.roster);
  const maxStar = entries.reduce((m, e) => Math.max(m, e.star), 1);
  const maxAscend = entries.reduce((m, e) => Math.max(m, e.ascend ?? 0), 0);
  const created = state.createdAt ?? state.lastTickTs ?? now;
  return {
    loginDay: getAccountDayNumber(created, now),
    maxStage: state.maxStage,
    towerMaxFloor: state.towerMaxFloor ?? 0,
    totalPulls: state.gacha.totalPulls,
    maxStar,
    maxAscend,
    convoyBest: state.economy?.convoyBestDamage ?? 0,
    chestsOpened: state.chestsOpenedTotal ?? 0,
    ownedHeroes: entries.length,
  };
}

export function claimSevenDayTask(
  state: PlayerState,
  taskId: string,
  now: number = Date.now(),
  heroes: ReadonlyArray<HeroDef> = DEFAULT_HEROES,
  equipmentDefs: ReadonlyArray<EquipDef> = DEFAULT_EQUIPMENT,
): ClaimEventRewardResult {
  const def = EVENTS_CONFIG.sevenDayTasks.find((t) => t.id === taskId);
  if (!def) return { ok: false, nextState: state, error: '活动任务不存在' };
  const claimed = state.sevenDayClaimed ?? [];
  if (claimed.includes(taskId)) {
    return { ok: false, nextState: state, error: '该奖励已领取' };
  }
  const snap = getSevenDaySnapshot(state, now);
  if (snap.loginDay < def.day) {
    return { ok: false, nextState: state, error: `建号第 ${def.day} 天才可解锁该任务` };
  }
  const curVal = getSevenDayMetricValue(def.metric, snap);
  if (curVal < def.target) {
    return {
      ok: false,
      nextState: state,
      error: `尚未达成目标（${curVal}/${def.target}）`,
    };
  }
  const rewarded = applyEventRewardBundle(state, def.reward, heroes, equipmentDefs);
  return {
    ok: true,
    nextState: {
      ...rewarded,
      sevenDayClaimed: [...claimed, taskId],
    },
  };
}

export function claimWeeklyMilestone(
  state: PlayerState,
  milestoneId: string,
  now: number = Date.now(),
  heroes: ReadonlyArray<HeroDef> = DEFAULT_HEROES,
  equipmentDefs: ReadonlyArray<EquipDef> = DEFAULT_EQUIPMENT,
): ClaimEventRewardResult {
  const info = getWeeklyEventInfo(now);
  const weekly = syncWeeklyEventState(state.weeklyEvent, now);
  const ms = info.theme.milestones.find((m) => m.id === milestoneId);
  if (!ms) return { ok: false, nextState: state, error: '本周庆典档位不存在' };
  if (weekly.claimed.includes(milestoneId)) {
    return { ok: false, nextState: state, error: '该档位奖励本周已领取' };
  }
  if (weekly.score < ms.target) {
    return {
      ok: false,
      nextState: state,
      error: `积分不足（${weekly.score}/${ms.target}）`,
    };
  }
  const rewarded = applyEventRewardBundle(state, ms.reward, heroes, equipmentDefs);
  return {
    ok: true,
    nextState: {
      ...rewarded,
      weeklyEvent: {
        ...weekly,
        claimed: [...weekly.claimed, milestoneId],
      },
    },
  };
}

/** 常驻「军令兑换坊」：满阶玩家将结余军令兑换为银/金/玉宝箱与天书符（鬼市周享 7 折且计周积分） */
export function buyTokenExchangeOffer(
  state: PlayerState,
  offerId: string,
  now: number = Date.now(),
  heroes: ReadonlyArray<HeroDef> = DEFAULT_HEROES,
  equipmentDefs: ReadonlyArray<EquipDef> = DEFAULT_EQUIPMENT,
): ClaimEventRewardResult {
  const offer = EVENTS_CONFIG.tokenExchangeShop.find((o) => o.id === offerId);
  if (!offer) return { ok: false, nextState: state, error: '兑换项不存在' };
  const weekly = syncWeeklyEventState(state.weeklyEvent, now);
  const bought = weekly.shopBought[offer.id] ?? 0;
  if (bought >= offer.weeklyLimit) {
    return { ok: false, nextState: state, error: '本周限购次数已用完' };
  }
  const { cost } = effectiveTokenExchangeCost(offer, now);
  if (state.tokens < cost) {
    return { ok: false, nextState: state, error: `军令不足（需 ${cost} 枚）` };
  }
  const deducted: PlayerState = { ...state, tokens: state.tokens - cost };
  const rewarded = applyEventRewardBundle(deducted, offer.reward, heroes, equipmentDefs);
  const nextWeeklyBase: WeeklyEventState = {
    ...weekly,
    shopBought: { ...weekly.shopBought, [offer.id]: bought + 1 },
  };
  const nextWeekly = addWeeklyScore(nextWeeklyBase, now, 'market_week', offer.scorePoints);
  return {
    ok: true,
    nextState: {
      ...rewarded,
      weeklyEvent: nextWeekly,
    },
  };
}

export function getEventsRedDotCount(
  state: PlayerState,
  now: number = Date.now(),
): { sevenDay: number; weekly: number } {
  const snap = getSevenDaySnapshot(state, now);
  const claimed7 = new Set(state.sevenDayClaimed ?? []);
  let sevenDay = 0;
  for (const t of EVENTS_CONFIG.sevenDayTasks) {
    if (
      t.day <= snap.loginDay &&
      !claimed7.has(t.id) &&
      getSevenDayMetricValue(t.metric, snap) >= t.target
    ) {
      sevenDay += 1;
    }
  }

  const info = getWeeklyEventInfo(now);
  const weeklyState = syncWeeklyEventState(state.weeklyEvent, now);
  let weekly = 0;
  for (const ms of info.theme.milestones) {
    if (!weeklyState.claimed.includes(ms.id) && weeklyState.score >= ms.target) {
      weekly += 1;
    }
  }
  return { sevenDay, weekly };
}


// =========================================================
// D20: 江湖营生（梁山日课 + 智取生辰纲 + 十字坡限时黑市 + 铁匠熔炉）
// =========================================================

function bumpDailyProgress(
  state: PlayerState,
  taskId: DailyTaskId,
  delta: number = 1,
): PlayerState {
  if (!state.economy || delta <= 0) return state;
  const prev = state.economy.dailyProgress[taskId] ?? 0;
  return {
    ...state,
    economy: {
      ...state.economy,
      dailyProgress: {
        ...state.economy.dailyProgress,
        [taskId]: prev + delta,
      },
    },
  };
}

export function syncStateEconomy(
  state: PlayerState,
  now: number = Date.now(),
  rng: () => number = Math.random,
  heroes: ReadonlyArray<HeroDef> = DEFAULT_HEROES,
  equipmentDefs: ReadonlyArray<EquipDef> = DEFAULT_EQUIPMENT,
  econConfig: EconomyConfig = DEFAULT_ECONOMY_CONFIG,
): PlayerState {
  const cur = state.economy;
  const effStage = Math.max(1, state.maxStage);
  const nextEconomy = cur
    ? syncEconomyClock(cur, now, heroes, equipmentDefs, rng, econConfig, effStage)
    : createInitialEconomyState(now, heroes, equipmentDefs, rng, econConfig, effStage);
  if (nextEconomy === cur) return state;
  return {
    ...state,
    economy: nextEconomy,
  };
}

export interface ClaimDailyResult {
  ok: boolean;
  nextState: PlayerState;
  reward?: EconomyReward;
  error?: string;
}

export function claimDailyTask(
  state: PlayerState,
  taskId: DailyTaskId,
  now: number = Date.now(),
  econConfig: EconomyConfig = DEFAULT_ECONOMY_CONFIG,
): ClaimDailyResult {
  const synced = syncStateEconomy(state, now);
  const econ = synced.economy!;
  const taskDef = econConfig.dailyTasks.find((t) => t.id === taskId);
  if (!taskDef) {
    return { ok: false, nextState: state, error: '日课任务不存在' };
  }
  if (econ.dailyClaimed.includes(taskId)) {
    return { ok: false, nextState: state, error: '该日课奖励已领取' };
  }
  const prog = econ.dailyProgress[taskId] ?? 0;
  if (prog < taskDef.target) {
    return {
      ok: false,
      nextState: state,
      error: `尚未完成（${prog}/${taskDef.target}）`,
    };
  }
  const mods = getModeModifiers(synced.mode);
  const stageScale = economyStageSilverScale(synced.maxStage, DEFAULT_CONFIG);
  const scaledSilver = Math.round(taskDef.reward.silver * stageScale * mods.rewardMult);
  const scaledTalismans = Math.round((taskDef.reward.talismans ?? 0) * mods.rewardMult);
  const nextState: PlayerState = {
    ...synced,
    silver: synced.silver + scaledSilver,
    tokens: synced.tokens + taskDef.reward.tokens,
    minions: synced.minions + taskDef.reward.minions,
    talismans: (synced.talismans ?? 0) + scaledTalismans,
    economy: {
      ...econ,
      dailyClaimed: [...econ.dailyClaimed, taskId],
    },
  };
  return {
    ok: true,
    nextState,
    reward: { ...taskDef.reward, silver: scaledSilver, talismans: scaledTalismans || undefined },
  };
}

export function claimDailyMilestone(
  state: PlayerState,
  milestoneId: string,
  now: number = Date.now(),
  econConfig: EconomyConfig = DEFAULT_ECONOMY_CONFIG,
): ClaimDailyResult {
  const synced = syncStateEconomy(state, now);
  const econ = synced.economy!;
  const def = econConfig.dailyMilestones.find((m) => m.id === milestoneId);
  if (!def) {
    return { ok: false, nextState: state, error: '宝箱不存在' };
  }
  if (econ.milestonesClaimed.includes(milestoneId)) {
    return { ok: false, nextState: state, error: '该宝箱已领取' };
  }
  if (econ.dailyClaimed.length < def.needClaimed) {
    return {
      ok: false,
      nextState: state,
      error: `需先完成并领取 ${def.needClaimed} 项日课`,
    };
  }
  const mods = getModeModifiers(synced.mode);
  const stageScale = economyStageSilverScale(synced.maxStage, DEFAULT_CONFIG);
  const scaledSilver = Math.round(def.reward.silver * stageScale * mods.rewardMult);
  const scaledTalismans = Math.round((def.reward.talismans ?? 0) * mods.rewardMult);
  const nextState: PlayerState = {
    ...synced,
    silver: synced.silver + scaledSilver,
    tokens: synced.tokens + def.reward.tokens,
    minions: synced.minions + def.reward.minions,
    talismans: (synced.talismans ?? 0) + scaledTalismans,
    economy: {
      ...econ,
      milestonesClaimed: [...econ.milestonesClaimed, milestoneId],
    },
  };
  return {
    ok: true,
    nextState,
    reward: { ...def.reward, silver: scaledSilver, talismans: scaledTalismans || undefined },
  };
}

export interface ConvoyChallengeResult {
  ok: boolean;
  nextState: PlayerState;
  outcome?: ConvoyBattleOutcome;
  grantedFreeRefresh?: boolean;
  isNewRecord?: boolean;
  error?: string;
}

export function runConvoyChallenge(
  state: PlayerState,
  now: number = Date.now(),
  rng: () => number = Math.random,
  config: GameConfig = DEFAULT_CONFIG,
  heroes: ReadonlyArray<HeroDef> = DEFAULT_HEROES,
  equipmentDefs: ReadonlyArray<EquipDef> = DEFAULT_EQUIPMENT,
  econConfig: EconomyConfig = DEFAULT_ECONOMY_CONFIG,
): ConvoyChallengeResult {
  if (state.lineup.length === 0) {
    return { ok: false, nextState: state, error: '请先上阵至少 1 位好汉' };
  }
  const synced = syncStateEconomy(state, now, rng, heroes, equipmentDefs, econConfig);
  const econ = synced.economy!;
  if (econ.convoyRunsUsed >= econConfig.convoy.dailyLimit) {
    return {
      ok: false,
      nextState: state,
      error: `今日生辰纲挑战次数已用完（${econConfig.convoy.dailyLimit}/${econConfig.convoy.dailyLimit}）`,
    };
  }

  const stepBonus = config.equipEnhanceStepBonus ?? 0.1;
  const members: TeamMemberSpec[] = synced.lineup
    .filter((id) => Boolean(synced.roster[id]))
    .map((id, idx) => {
      const entry = synced.roster[id];
      return {
        heroId: id,
        level: entry.level,
        star: entry.star,
        ascend: entry.ascend ?? 0,
        equipBonus: equipBonusOf(entry.equip, synced.equipment, equipmentDefs, stepBonus),
        position: idx,
      };
    });
  const allyUnits = buildAllyTeam(members, heroes, config, codexStatBonus(synced, heroes));
  const outcome = simulateConvoyBattle(allyUnits, config, rng, econConfig);

  const mods = getModeModifiers(synced.mode);
  const stageScale = Math.pow(economyStageSilverScale(synced.maxStage, config), 0.45);
  const scaledSilver = Math.round(outcome.rewardSilver * stageScale * mods.rewardMult);
  const finalOutcome = { ...outcome, rewardSilver: scaledSilver };

  const isFirstToday = econ.convoyRunsUsed === 0;
  const isNewRecord = outcome.totalDamage > econ.convoyBestDamage;

  const updated: PlayerState = bumpDailyProgress(
    {
      ...synced,
      silver: synced.silver + scaledSilver,
      tokens: synced.tokens + outcome.rewardTokens,
      talismans: (synced.talismans ?? 0) + outcome.rewardTalismans,
      chests: addChests(synced.chests, { [outcome.chestTier]: outcome.chestCount }),
      economy: {
        ...econ,
        convoyRunsUsed: econ.convoyRunsUsed + 1,
        convoyBestDamage: Math.max(econ.convoyBestDamage, outcome.totalDamage),
        marketFreeRefresh: econ.marketFreeRefresh + (isFirstToday ? 1 : 0),
      },
    },
    'convoy',
    1,
  );

  return {
    ok: true,
    nextState: updated,
    outcome: finalOutcome,
    grantedFreeRefresh: isFirstToday,
    isNewRecord,
  };
}

/** 将智取生辰纲单次战果包装成标准 BattleView 会话（支持全屏立绘播报与无消耗回放） */
export function buildConvoyBattleSession(
  res: ConvoyChallengeResult,
  options?: { isReplay?: boolean; econConfig?: EconomyConfig },
): ChallengeStageResult | null {
  if (!res.ok || !res.outcome) return null;
  const out = res.outcome;
  const econCfg = options?.econConfig ?? DEFAULT_ECONOMY_CONFIG;
  const used = res.nextState.economy?.convoyRunsUsed ?? 0;
  const runsLeft = Math.max(0, econCfg.convoy.dailyLimit - used);

  const stage: StageDef = {
    id: 1,
    chapter: '智取生辰纲',
    name: '黄泥冈十回合劫镖',
    bg: '山门擂台',
    isBoss: true,
    enemies: out.enemyUnits.map((u, idx) => ({
      heroId: idx === 0 ? 'hero-17' : u.id,
      level: 100,
    })),
  };

  return {
    result: out.battleResult,
    nextState: res.nextState,
    rewardSilver: out.rewardSilver,
    isFirstClear: true,
    drop: {
      tokens: out.rewardTokens,
      talismans: out.rewardTalismans,
      equip: null,
    },
    stage,
    allyUnits: out.allyUnits,
    enemyUnits: out.enemyUnits,
    convoyMeta: {
      totalDamage: out.totalDamage,
      tierName: out.tier.name,
      chestTier: out.chestTier,
      chestCount: out.chestCount,
      isNewRecord: Boolean(res.isNewRecord),
      grantedFreeRefresh: Boolean(res.grantedFreeRefresh),
      runsLeft,
      isReplay: Boolean(options?.isReplay),
    },
  };
}

export interface BuyMarketOfferResult {
  ok: boolean;
  nextState: PlayerState;
  offer?: BlackMarketOffer;
  gainText?: string;
  error?: string;
}

export function buyBlackMarketOffer(
  state: PlayerState,
  offerId: string,
  now: number = Date.now(),
  config: GameConfig = DEFAULT_CONFIG,
  heroes: ReadonlyArray<HeroDef> = DEFAULT_HEROES,
  equipmentDefs: ReadonlyArray<EquipDef> = DEFAULT_EQUIPMENT,
  econConfig: EconomyConfig = DEFAULT_ECONOMY_CONFIG,
): BuyMarketOfferResult {
  const synced = syncStateEconomy(state, now, Math.random, heroes, equipmentDefs, econConfig);
  const econ = synced.economy!;
  const idx = econ.marketOffers.findIndex((o) => o.id === offerId);
  if (idx === -1) {
    return { ok: false, nextState: state, error: '该黑市货品已下架或不存在' };
  }
  const offer = econ.marketOffers[idx];
  if (offer.purchased) {
    return { ok: false, nextState: state, error: '该货品本期已限购 1 次' };
  }

  let nextSilver = synced.silver;
  let nextMinions = synced.minions;
  if (offer.currency === 'silver') {
    if (nextSilver < offer.price) {
      return { ok: false, nextState: state, error: `银两不足（需 ${offer.price} 两）` };
    }
    nextSilver -= offer.price;
  } else {
    if (nextMinions < offer.price) {
      return { ok: false, nextState: state, error: `喽啰不足（需 ${offer.price} 个）` };
    }
    nextMinions -= offer.price;
  }

  let nextTokens = synced.tokens;
  let nextTalismans = synced.talismans ?? 0;
  let nextRoster = synced.roster;
  let nextEquipment = synced.equipment;
  let nextEquipUid = synced.nextEquipUid;
  let gainText = offer.title;
  const mods = getModeModifiers(synced.mode);

  if (offer.kind === 'tokens') {
    const amt = offer.amount ?? 1;
    nextTokens += amt;
    gainText = `获得军令 ×${amt}`;
  } else if (offer.kind === 'talismans') {
    const amt = offer.amount ?? 1;
    nextTalismans += amt;
    gainText = `获得天书符 ×${amt}`;
  } else if (offer.kind === 'idle_boost') {
    const mins = offer.amount ?? 240;
    const rawIdle = Math.round(
      idleIncome(Math.max(1, synced.maxStage), mins, config) * mods.idleMult,
    );
    // 修复亏本坑：确保急行军令（4h 挂机）在任意关卡买入皆保底稳赚（>1.8× 成本）
    const minProfitable =
      offer.currency === 'silver' ? Math.round(offer.price * 1.8) : 400;
    const bonusSilver = Math.max(minProfitable, rawIdle);
    nextSilver += bonusSilver;
    gainText = `急行军结算 +${bonusSilver.toLocaleString()} 两银子`;
  } else if (offer.kind === 'hero_shard' && offer.heroId) {
    const hero = heroes.find((h) => h.id === offer.heroId);
    const existing = synced.roster[offer.heroId];
    if (existing) {
      nextRoster = {
        ...synced.roster,
        [offer.heroId]: {
          ...existing,
          duplicates: existing.duplicates + (offer.amount ?? 1),
        },
      };
      gainText = `获得 ${hero?.name ?? offer.heroId} 碎片 ×${offer.amount ?? 1}`;
    } else {
      // 修复买未拥有好汉白送双份漏洞：招募本体（duplicates: 0）
      nextRoster = {
        ...synced.roster,
        [offer.heroId]: {
          level: 1,
          star: 1,
          duplicates: 0,
          ascend: 0,
          equip: createEmptyEquipRefs(),
        },
      };
      gainText = `招募新好汉 ${hero?.name ?? offer.heroId} 加入名册`;
    }
  } else if (offer.kind === 'equip' && offer.equipDefId) {
    const def = equipmentDefs.find((d) => d.id === offer.equipDefId);
    if (!def) {
      return { ok: false, nextState: state, error: '装备数据异常' };
    }
    nextEquipment = [
      ...synced.equipment,
      { uid: nextEquipUid, defId: def.id, level: 0 },
    ];
    nextEquipUid += 1;
    gainText = `获得 ${def.qualityName}·${def.name}`;
  }

  const nextOffers = econ.marketOffers.map((o, i) =>
    i === idx ? { ...o, purchased: true } : o,
  );

  const nextState: PlayerState = {
    ...synced,
    silver: nextSilver,
    talismans: nextTalismans,
    tokens: nextTokens,
    minions: nextMinions,
    roster: nextRoster,
    equipment: nextEquipment,
    nextEquipUid,
    weeklyEvent: addWeeklyScore(synced.weeklyEvent, now, 'market_week', 25),
    economy: {
      ...econ,
      marketOffers: nextOffers,
    },
  };

  return { ok: true, nextState, offer, gainText };
}

export interface RefreshMarketResult {
  ok: boolean;
  nextState: PlayerState;
  usedFree: boolean;
  cost: number;
  error?: string;
}

export function refreshBlackMarket(
  state: PlayerState,
  now: number = Date.now(),
  rng: () => number = Math.random,
  heroes: ReadonlyArray<HeroDef> = DEFAULT_HEROES,
  equipmentDefs: ReadonlyArray<EquipDef> = DEFAULT_EQUIPMENT,
  econConfig: EconomyConfig = DEFAULT_ECONOMY_CONFIG,
): RefreshMarketResult {
  const synced = syncStateEconomy(state, now, rng, heroes, equipmentDefs, econConfig);
  const econ = synced.economy!;

  let usedFree = false;
  let cost = 0;
  let nextSilver = synced.silver;
  let nextFree = econ.marketFreeRefresh;
  let nextUsed = econ.marketRefreshUsed;

  if (nextFree > 0) {
    usedFree = true;
    nextFree -= 1;
  } else {
    if (nextUsed >= econConfig.blackMarket.dailyManualRefreshMax) {
      return {
        ok: false,
        nextState: state,
        usedFree: false,
        cost: 0,
        error: `今日手动刷新次数已达上限（${econConfig.blackMarket.dailyManualRefreshMax} 次）`,
      };
    }
    cost = econConfig.blackMarket.manualRefreshCost;
    if (nextSilver < cost) {
      return {
        ok: false,
        nextState: state,
        usedFree: false,
        cost,
        error: `银两不足（需 ${cost} 两）`,
      };
    }
    nextSilver -= cost;
    nextUsed += 1;
  }

  const freshOffers = generateBlackMarketOffers(
    heroes,
    equipmentDefs,
    rng,
    `r${econ.marketCycleId}-${nextUsed}-${nextFree}-${Math.floor(rng() * 1e5)}`,
    Math.max(1, synced.maxStage),
  );

  const nextState: PlayerState = {
    ...synced,
    silver: nextSilver,
    economy: {
      ...econ,
      marketOffers: freshOffers,
      marketRefreshUsed: nextUsed,
      marketFreeRefresh: nextFree,
    },
  };

  return { ok: true, nextState, usedFree, cost };
}

export interface SmeltEquipmentResult {
  ok: boolean;
  nextState: PlayerState;
  smeltedCount: number;
  silverGained: number;
  error?: string;
}

export function smeltEquipment(
  state: PlayerState,
  uids: ReadonlyArray<number>,
  now: number = Date.now(),
  equipmentDefs: ReadonlyArray<EquipDef> = DEFAULT_EQUIPMENT,
  econConfig: EconomyConfig = DEFAULT_ECONOMY_CONFIG,
): SmeltEquipmentResult {
  if (uids.length === 0) {
    return { ok: false, nextState: state, smeltedCount: 0, silverGained: 0, error: '未选择要熔炼的装备' };
  }
  const synced = syncStateEconomy(state, now);
  const equippedSet = new Set<number>();
  for (const entry of Object.values(synced.roster)) {
    if (entry.equip?.weapon) equippedSet.add(entry.equip.weapon);
    if (entry.equip?.armor) equippedSet.add(entry.equip.armor);
    if (entry.equip?.mount) equippedSet.add(entry.equip.mount);
  }

  const targetSet = new Set(uids);
  const defMap = new Map(equipmentDefs.map((d) => [d.id, d]));
  let silverGained = 0;
  let smeltedCount = 0;
  const remaining: EquipInstance[] = [];

  for (const item of synced.equipment) {
    if (targetSet.has(item.uid)) {
      if (equippedSet.has(item.uid)) {
        return {
          ok: false,
          nextState: state,
          smeltedCount: 0,
          silverGained: 0,
          error: '已穿戴在好汉身上的装备不能直接熔炼，请先卸下',
        };
      }
      const def = defMap.get(item.defId);
      if (def) {
        silverGained += smeltEquipValue(def.quality, item.level, econConfig);
        smeltedCount += 1;
      }
    } else {
      remaining.push(item);
    }
  }

  if (smeltedCount === 0) {
    return { ok: false, nextState: state, smeltedCount: 0, silverGained: 0, error: '未找到可熔炼的闲置装备' };
  }

  const nextState: PlayerState = bumpDailyProgress(
    {
      ...synced,
      silver: synced.silver + silverGained,
      equipment: remaining,
    },
    'equip',
    1,
  );

  return {
    ok: true,
    nextState,
    smeltedCount,
    silverGained,
  };
}

export function getDailyRedDotCount(
  state: PlayerState,
  now: number = Date.now(),
  econConfig: EconomyConfig = DEFAULT_ECONOMY_CONFIG,
): number {
  const econ = state.economy;
  if (!econ) return 0;
  const synced = syncEconomyClock(econ, now, DEFAULT_HEROES, DEFAULT_EQUIPMENT);
  let count = 0;
  for (const t of econConfig.dailyTasks) {
    if (
      !synced.dailyClaimed.includes(t.id) &&
      (synced.dailyProgress[t.id] ?? 0) >= t.target
    ) {
      count += 1;
    }
  }
  for (const m of econConfig.dailyMilestones) {
    if (
      !synced.milestonesClaimed.includes(m.id) &&
      synced.dailyClaimed.length >= m.needClaimed
    ) {
      count += 1;
    }
  }
  return count;
}

export interface NavRedDots {
  juyitang: number;
  heroes: number;
  gacha: number;
  codex: number;
}

/** 聚合底部 4 大导航栏的红点数量（日课/挂机、好汉升星升阶、抽卡/换将、图鉴领奖） */
export function getNavRedDots(
  state: PlayerState,
  now: number = Date.now(),
  config: GameConfig = DEFAULT_CONFIG,
  heroes: ReadonlyArray<HeroDef> = DEFAULT_HEROES,
): NavRedDots {
  const dailyDots = getDailyRedDotCount(state, now);
  const idleReady = pendingIdleAmount(state, now, config) >= 100 ? 1 : 0;
  const chestsReady = totalChestCount(state.chests) > 0 ? 1 : 0;
  const evDots = getEventsRedDotCount(state, now);
  const encounterDot = state.activeEncounter ? 1 : 0;
  const juyitang =
    dailyDots + idleReady + chestsReady + evDots.sevenDay + evDots.weekly + encounterDot;

  let heroActionable = 0;
  for (const heroId of state.lineup) {
    const entry = state.roster[heroId];
    if (!entry) continue;
    if (canStarUp(entry.star, entry.duplicates, state.silver, config)) {
      heroActionable += 1;
    }
    const curAsc = entry.ascend ?? 0;
    const ascCost = ascendCostOf(curAsc, config);
    const reqLv = ascendRequiredLevel(curAsc, config);
    if (
      ascCost &&
      entry.level >= reqLv &&
      state.tokens >= ascCost.tokens &&
      state.silver >= ascCost.silver
    ) {
      heroActionable += 1;
    }
  }

  const gacha =
    (state.talismans ?? 0) >= 10 || state.minions >= MINION_COST_PICK ? 1 : 0;

  const claimedSet = new Set(state.codexClaimed ?? []);
  const heroSet = new Set(heroes.map((h) => h.id));
  let codex = 0;
  let ownedCount = 0;
  for (const id of Object.keys(state.roster)) {
    if (heroSet.has(id)) {
      ownedCount += 1;
      if (!claimedSet.has(id)) codex += 1;
    }
  }
  for (const ms of CODEX_MILESTONES) {
    if (ownedCount >= ms.needOwned && !claimedSet.has(ms.id)) codex += 1;
  }

  return { juyitang, heroes: heroActionable, gacha, codex };
}


// =========================================================
// P2-3: 水浒奇遇事件（2~4 小时冷却，绝不打断推图，空结果零副作用）
// =========================================================

export interface CheckEncounterResult {
  triggered: boolean;
  nextState: PlayerState;
}

export interface ResolveEncounterResult {
  ok: boolean;
  nextState: PlayerState;
  reward: ResolvedEncounterReward | null;
  error?: string;
}

/** 被动检测奇遇：未命中或已有待处理奇遇时原样返回 state 引用（严格零副作用） */
export function checkEncounterTrigger(
  state: PlayerState,
  now: number = Date.now(),
  rng: () => number = Math.random,
): CheckEncounterResult {
  const triggered = maybeTriggerEncounter(
    state.activeEncounter,
    state.lastEncounterTs ?? state.createdAt ?? state.lastTickTs,
    now,
    rng,
  );
  if (!triggered) {
    return { triggered: false, nextState: state };
  }
  return {
    triggered: true,
    nextState: {
      ...state,
      activeEncounter: triggered,
    },
  };
}

/** 处理当前挂起的江湖奇遇（甲/乙二选一），发放奖励并进入下一轮 2~4 小时冷却 */
export function resolveEncounterAction(
  state: PlayerState,
  choiceIndex: 0 | 1,
  now: number = Date.now(),
  config: GameConfig = DEFAULT_CONFIG,
): ResolveEncounterResult {
  const active = state.activeEncounter;
  if (!active) {
    return { ok: false, nextState: state, reward: null, error: '当前没有待处理的江湖奇遇' };
  }
  const encounter = getEncounterById(active.id);
  if (!encounter) {
    return {
      ok: false,
      nextState: { ...state, activeEncounter: null, lastEncounterTs: now },
      reward: null,
      error: '奇遇记录无效，已自动清理',
    };
  }
  const mods = getModeModifiers(state.mode);
  const reward = resolveEncounterReward(
    encounter,
    choiceIndex,
    state.maxStage,
    config,
    mods.rewardMult,
  );
  const nextChests =
    Object.keys(reward.chests).length > 0
      ? addChests(state.chests, reward.chests)
      : normalizeChestBag(state.chests);
  const nextState: PlayerState = {
    ...state,
    silver: state.silver + reward.silver,
    talismans: (state.talismans ?? 0) + reward.talismans,
    tokens: state.tokens + reward.tokens,
    minions: state.minions + reward.minions,
    chests: nextChests,
    activeEncounter: null,
    lastEncounterTs: now,
  };
  return { ok: true, nextState, reward };
}
