import configRaw from '../data/config.json' with { type: 'json' };
import heroesRaw from '../data/heroes.json' with { type: 'json' };
import stagesRaw from '../data/stages.json' with { type: 'json' };
import { simulateBattle } from '../engine/battle.ts';
import {
  bondBonus,
  buildAllyTeam,
  buildStageEnemies,
  calcPower,
  gachaPull,
  levelStats,
  offlineSettle,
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
  lastTickTs: number;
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
  };

  return {
    ok: true,
    nextState,
    items,
    pullResult,
    silverCost: pullResult.silverCost,
  };
}

export function challengeStage(
  state: PlayerState,
  stageId: number,
  rng: () => number = Math.random,
  config: GameConfig = DEFAULT_CONFIG,
  heroes: ReadonlyArray<HeroDef> = DEFAULT_HEROES,
  stages: ReadonlyArray<StageDef> = DEFAULT_STAGES,
  now: number = Date.now(),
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

  const nextState: PlayerState = {
    ...state,
    silver: state.silver + rewardSilver,
    maxStage: nextMaxStage,
    lastTickTs: now,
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

export function collectIdle(
  state: PlayerState,
  now: number,
  rng?: () => number,
  config: GameConfig = DEFAULT_CONFIG,
): CollectIdleResult {
  void rng;
  const effectiveStage = Math.max(1, state.maxStage);
  const settle = offlineSettle(state.lastTickTs, now, effectiveStage, config);
  if (settle.silver <= 0) {
    return {
      nextState: state,
      settle,
    };
  }
  const nextState: PlayerState = {
    ...state,
    silver: state.silver + settle.silver,
    lastTickTs: now,
  };
  return {
    nextState,
    settle,
  };
}
