import configRaw from '../data/config.json' with { type: 'json' };
import heroesRaw from '../data/heroes.json' with { type: 'json' };
import stagesRaw from '../data/stages.json' with { type: 'json' };
import { simulateBattle } from '../engine/battle.ts';
import { simulateOffline } from '../engine/offline.ts';
import {
  bondBonus,
  buildAllyTeam,
  buildStageEnemies,
  calcPower,
  gachaPull,
  idleIncome,
  levelStats,
  starUp,
  starUpCost,
} from '../engine/progress.ts';
import type {
  BattleResult,
  BattleUnitInput,
  Faction,
  GachaPullItem,
  GachaPullResult,
  GachaState,
  GameConfig,
  HeroDef,
  OfflineSettleResult,
  StageDef,
  StarUpCostEntry,
  TeamMemberSpec,
} from '../engine/types.ts';

export const DEFAULT_CONFIG = configRaw as GameConfig;
export const DEFAULT_HEROES = heroesRaw as HeroDef[];
export const DEFAULT_STAGES = stagesRaw as StageDef[];

export const STARTER_HERO_IDS = [
  'hero-13', // 鲁智深
  'hero-14', // 武松
  'hero-22', // 李逵
  'hero-33', // 石秀
  'hero-36', // 燕青
] as const;

/** 测试期初始银两（原 500）：方便直接体验抽卡/升星/推图 */
export const INITIAL_SILVER = 100000;
export const MAX_LINEUP_SIZE = 5;
export const MINION_COST_RANDOM_SR = 10;
export const MINION_COST_PICK = 40;

export interface RosterHero {
  level: number;
  star: number;
  duplicates: number;
}

export interface PlayerState {
  version: 1;
  silver: number;
  /** 已通关关卡数，0 表示已解锁第 1 关 */
  maxStage: number;
  /** 上阵好汉 heroId，最多 5 人 */
  lineup: string[];
  roster: Record<string, RosterHero>;
  gacha: GachaState;
  /** 上次挂机结算锚点（离线/在线挂机都从这里起算，挑战/升级不再清零） */
  lastTickTs: number;
  /** 待领取挂机银两（含离线自动闯关战利品），点「领取」才计入 silver */
  pendingIdle: number;
  /** 喽啰累计数（抽到 R 档喽啰自动累计，可用于聚义换将兑换好汉同名碎片） */
  minions: number;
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

export interface ChallengeStageResult {
  result: BattleResult;
  nextState: PlayerState;
  rewardSilver: number;
  isFirstClear: boolean;
  stage: StageDef;
  allyUnits: BattleUnitInput[];
  enemyUnits: BattleUnitInput[];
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

export function createNewGame(now: number = Date.now()): PlayerState {
  const roster: Record<string, RosterHero> = {};
  for (const id of STARTER_HERO_IDS) {
    roster[id] = { level: 1, star: 1, duplicates: 0 };
  }
  return {
    version: 1,
    silver: INITIAL_SILVER,
    maxStage: 0,
    lineup: [...STARTER_HERO_IDS],
    roster,
    gacha: {
      pityCount: 0,
      totalPulls: 0,
    },
    lastTickTs: now,
    pendingIdle: 0,
    minions: 0,
  };
}

export function levelUpCost(curLevel: number): number {
  return 20 * curLevel;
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
  if (entry.level >= config.levelCap) {
    return {
      ok: false,
      nextState: state,
      cost: 0,
      error: `已达等级上限（Lv.${config.levelCap}）`,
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
  const nextState: PlayerState = {
    ...state,
    silver: state.silver - cost,
    roster: {
      ...state.roster,
      [heroId]: {
        ...entry,
        level: entry.level + 1,
      },
    },
  };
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

export function pullGacha(
  state: PlayerState,
  count: 1 | 10,
  rng: () => number = Math.random,
  config: GameConfig = DEFAULT_CONFIG,
  heroes: ReadonlyArray<HeroDef> = DEFAULT_HEROES,
): PullGachaActionResult {
  const silverCost = config.gacha.cost * count;
  if (state.silver < silverCost) {
    return {
      ok: false,
      nextState: state,
      items: [],
      silverCost,
      error: `银两不足（需 ${silverCost} 两）`,
    };
  }

  const pullResult = gachaPull(state.gacha, count, config, rng, heroes);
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

  const nextState: PlayerState = {
    ...state,
    silver: state.silver - pullResult.silverCost,
    roster: nextRoster,
    gacha: pullResult.nextState,
    minions: state.minions + addedMinions,
  };

  return {
    ok: true,
    nextState,
    items,
    pullResult,
    silverCost: pullResult.silverCost,
  };
}

function grantHeroFragment(
  state: PlayerState,
  hero: HeroDef,
  cost: number,
): ExchangeMinionsResult {
  const existing = state.roster[hero.id];
  const isNew = !existing;
  const nextEntry: RosterHero = existing
    ? {
        ...existing,
        duplicates: existing.duplicates + 1,
      }
    : {
        level: 1,
        star: 1,
        duplicates: 1,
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

export function challengeStage(
  state: PlayerState,
  stageId: number,
  rng: () => number = Math.random,
  config: GameConfig = DEFAULT_CONFIG,
  heroes: ReadonlyArray<HeroDef> = DEFAULT_HEROES,
  stages: ReadonlyArray<StageDef> = DEFAULT_STAGES,
): ChallengeStageResult {
  const stage = stages.find((s) => s.id === stageId);
  if (!stage) {
    throw new Error(`无效关卡：第 ${stageId} 关不存在`);
  }
  if (stageId > state.maxStage + 1) {
    throw new Error(`第 ${stageId} 关尚未解锁`);
  }
  if (state.lineup.length === 0) {
    throw new Error('请至少上阵一位好汉后再发起挑战');
  }

  const members: TeamMemberSpec[] = state.lineup.map((heroId, idx) => {
    const owned = state.roster[heroId];
    if (!owned) {
      throw new Error(`上阵好汉 ${heroId} 不在名册中`);
    }
    return {
      heroId,
      level: owned.level,
      star: owned.star,
      position: idx,
    };
  });

  const allyUnits = buildAllyTeam(members, heroes, config);
  const enemyUnits = buildStageEnemies(stage, heroes, config);
  const result = simulateBattle(allyUnits, enemyUnits, config, rng);

  const won = result.winner === 'ally';
  const isFirstClear = won && stageId === state.maxStage + 1;
  const rewardSilver = won ? (isFirstClear ? 30 * stageId : 10 * stageId) : 0;
  const nextMaxStage = isFirstClear
    ? Math.min(stages.length, state.maxStage + 1)
    : state.maxStage;

  // 注意：挑战不再重置 lastTickTs，挂机计时不因手动战斗被清零
  const nextState: PlayerState = {
    ...state,
    silver: state.silver + rewardSilver,
    maxStage: nextMaxStage,
  };

  return {
    result,
    nextState,
    rewardSilver,
    isFirstClear,
    stage,
    allyUnits,
    enemyUnits,
  };
}

/**
 * 计算当前上阵队伍总战力。
 * 口径：先对每位上阵好汉按当前 level/star 计算 levelStats 并调用 calcPower 求单人战力，
 * 将所有上阵好汉单人战力求和后，再统一叠加上阵阵营的 bondBonus 加成（总和 × (1 + bondBonus)）并四舍五入。
 */
export function teamPower(
  state: PlayerState,
  config: GameConfig = DEFAULT_CONFIG,
  heroes: ReadonlyArray<HeroDef> = DEFAULT_HEROES,
): number {
  if (state.lineup.length === 0) return 0;
  const heroMap = new Map<string, HeroDef>(heroes.map((h) => [h.id, h]));

  const activeHeroes: HeroDef[] = [];
  let rawSum = 0;

  for (const heroId of state.lineup) {
    const hero = heroMap.get(heroId);
    const entry = state.roster[heroId];
    if (!hero || !entry) continue;
    activeHeroes.push(hero);
    const stats = levelStats(hero, entry.level, config, entry.star);
    rawSum += calcPower(stats, config);
  }

  if (activeHeroes.length === 0) return 0;
  const bonus = bondBonus(activeHeroes, config);
  return Math.round(rawSum * (1 + bonus));
}

export function getLineupBonds(
  state: PlayerState,
  config: GameConfig = DEFAULT_CONFIG,
  heroes: ReadonlyArray<HeroDef> = DEFAULT_HEROES,
): { totalBonus: number; details: FactionBondDetail[] } {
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

  return {
    totalBonus: bondBonus(activeHeroes, config),
    details,
  };
}

/** 把 lastTickTs → now 的挂机时间折算成银两（按 offlineCapHours 封顶，0 表示不封顶） */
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
  const silver = idleIncome(Math.max(1, state.maxStage), effectiveMinutes, config);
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
  const nextState: PlayerState = {
    ...state,
    pendingIdle: state.pendingIdle + acc.silver,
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
): CollectIdleResult {
  const outcome = simulateOffline(state, now, config, heroes, stages, rng);
  const total = outcome.idleSilver + outcome.battleSilver;
  const nextState: PlayerState = {
    ...state,
    maxStage: outcome.maxStage,
    pendingIdle: state.pendingIdle + total,
    lastTickTs: Math.max(state.lastTickTs, now),
  };
  return {
    nextState,
    settle: {
      elapsedMinutes: outcome.elapsedMinutes,
      effectiveMinutes: outcome.effectiveMinutes,
      capped: outcome.capped,
      silver: Math.floor(total),
      idleSilver: Math.floor(outcome.idleSilver),
      battleSilver: outcome.battleSilver,
      push: outcome.push,
    },
  };
}

/** 领取待领挂机银两：入账到 silver，保留小数余量继续累积并重置计时锚点 */
export function claimPendingIdle(
  state: PlayerState,
  now: number,
  config: GameConfig = DEFAULT_CONFIG,
): ClaimIdleResult {
  const pool = pendingIdleAmount(state, now, config);
  const claimed = Math.floor(pool);
  const nextState: PlayerState = {
    ...state,
    silver: state.silver + claimed,
    pendingIdle: Math.max(0, pool - claimed),
    lastTickTs: Math.max(state.lastTickTs, now),
  };
  return { nextState, claimed };
}
