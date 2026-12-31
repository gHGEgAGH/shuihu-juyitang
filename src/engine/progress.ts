import { targetStageEnemyPower } from './stages.ts';
import type {
  AscendCostEntry,
  BattleUnitInput,
  Faction,
  GachaPullItem,
  GachaPullResult,
  GachaState,
  GameConfig,
  HeroComboConfig,
  HeroDef,
  OfflineSettleResult,
  Rarity,
  StageDef,
  StarUpCostEntry,
  StarUpResult,
  StarUpState,
  Stats,
  TeamMemberSpec,
} from './types.ts';

export interface HeroFinalStatsInput {
  level: number;
  star?: number;
  ascend?: number;
  equipBonus?: Partial<Stats>;
}

export function calcPower(stats: Stats, config: GameConfig): number {
  const w = config.powerWeights;
  return Math.round(
    stats.atk * w.atk +
      stats.hp * w.hp +
      stats.def * w.def +
      stats.spd * w.spd,
  );
}

export function levelStats(
  hero: Pick<HeroDef, 'base'>,
  level: number,
  config: GameConfig,
  star = 1,
): Stats {
  const clampedLevel = Math.max(1, Math.min(config.levelCap, Math.floor(level)));
  const clampedStar = Math.max(1, Math.min(config.starMax, Math.floor(star)));
  const lvFactor =
    config.levelGrowthMode === 'exp'
      ? Math.pow(1 + config.levelGrowth, clampedLevel - 1)
      : 1 + config.levelGrowth * (clampedLevel - 1);
  const starFactor = Math.pow(config.starMult, clampedStar - 1);
  const totalFactor = lvFactor * starFactor;
  return {
    atk: Math.round(hero.base.atk * totalFactor),
    hp: Math.round(hero.base.hp * totalFactor),
    def: Math.round(hero.base.def * totalFactor),
    spd: Math.round(hero.base.spd * totalFactor),
  };
}

export function levelCapFor(
  ascend: number,
  config: Pick<GameConfig, 'levelCap' | 'ascendMax' | 'ascendLevelStep' | 'ascendThresholds'>,
): number {
  const safeAscend = Math.max(
    0,
    Math.min(config.ascendMax, Math.floor(ascend || 0)),
  );
  if (config.ascendThresholds && config.ascendThresholds.length > 0) {
    if (safeAscend < config.ascendThresholds.length) {
      return Math.min(config.levelCap, config.ascendThresholds[safeAscend]);
    }
    return config.levelCap;
  }
  return Math.min(config.levelCap, config.ascendLevelStep * (safeAscend + 1));
}

export function ascendRequiredLevel(
  curAscend: number,
  config: Pick<GameConfig, 'ascendLevelStep' | 'ascendThresholds'>,
): number {
  const idx = Math.max(0, Math.floor(curAscend || 0));
  if (config.ascendThresholds && idx < config.ascendThresholds.length) {
    return config.ascendThresholds[idx];
  }
  return config.ascendLevelStep * (idx + 1);
}

export function ascendCostOf(
  curAscend: number,
  config: Pick<GameConfig, 'ascendMax' | 'ascendCost'>,
): AscendCostEntry | null {
  if (!Number.isInteger(curAscend) || curAscend < 0 || curAscend >= config.ascendMax) {
    return null;
  }
  return config.ascendCost[String(curAscend + 1)] ?? null;
}

export type StarRealmTier = 1 | 2 | 3 | 4 | 5 | 6;

export interface StarRealmCombatPerk {
  tier: StarRealmTier;
  /** 额外基础暴击率（如 0.08 表示 +8%） */
  critBonus: number;
  /** 最终伤害倍率加成（如 0.15 表示 +15%） */
  dmgBonus: number;
  /** 额外暴击伤害倍率（如 0.2 表示暴伤 +20%） */
  critDmgBonus: number;
  /** 开局额外怒气 */
  startRageBonus: number;
  /** 第 1 回合免疫眩晕控制（仅 20★ 满星天罡无极） */
  firstTurnCcImmune: boolean;
}

/**
 * 将星级线性映射到 6 大星境 / 光环档位（1..6）：
 * - 只有达到满星（star >= starMax）才进入 6 档「天虹 · 炫彩金卡」
 * - 20★ 下精确分段：1~4★ 档1、5~8★ 档2、9~12★ 档3、13~16★ 档4、17~19★ 档5、20★ 档6
 * - 6★ 兼容：1..6★ 一一对应 1..6 档
 */
export function starRealmTier(star: number, starMax: number): StarRealmTier {
  if (!Number.isFinite(star) || star <= 0) return 1;
  if (!Number.isFinite(starMax) || starMax <= 1) return 6;
  const s = Math.floor(star);
  const max = Math.floor(starMax);
  if (s >= max) return 6;
  if (max === 6) return Math.max(1, Math.min(6, s)) as StarRealmTier;
  const clamped = Math.max(1, Math.min(max - 1, s));
  const tier = 1 + Math.floor(((clamped - 1) * 5) / (max - 1));
  return Math.max(1, Math.min(5, tier)) as StarRealmTier;
}

const STAR_REALM_PERKS: Readonly<Record<StarRealmTier, StarRealmCombatPerk>> = {
  1: { tier: 1, critBonus: 0, dmgBonus: 0, critDmgBonus: 0, startRageBonus: 0, firstTurnCcImmune: false },
  2: { tier: 2, critBonus: 0.04, dmgBonus: 0, critDmgBonus: 0, startRageBonus: 0, firstTurnCcImmune: false },
  3: { tier: 3, critBonus: 0.08, dmgBonus: 0.08, critDmgBonus: 0, startRageBonus: 0, firstTurnCcImmune: false },
  4: { tier: 4, critBonus: 0.12, dmgBonus: 0.15, critDmgBonus: 0, startRageBonus: 15, firstTurnCcImmune: false },
  5: { tier: 5, critBonus: 0.16, dmgBonus: 0.22, critDmgBonus: 0.2, startRageBonus: 25, firstTurnCcImmune: false },
  6: { tier: 6, critBonus: 0.2, dmgBonus: 0.3, critDmgBonus: 0.35, startRageBonus: 35, firstTurnCcImmune: true },
};

export function getStarRealmCombatPerk(star: number, starMax: number): StarRealmCombatPerk {
  const tier = starRealmTier(star, starMax);
  return STAR_REALM_PERKS[tier];
}

/**
 * 统一好汉最终属性口径（不含队伍羁绊）：
 * round(levelStats.stat * ascendMult * (1 + equipBonus.stat))
 */
export function heroFinalStats(
  hero: Pick<HeroDef, 'base'>,
  input: HeroFinalStatsInput,
  config: GameConfig,
): Stats {
  const baseStats = levelStats(hero, input.level, config, input.star ?? 1);
  const maxAscend = config.ascendMax ?? 12;
  const safeAscend = Math.max(0, Math.min(maxAscend, Math.floor(input.ascend ?? 0)));
  const ascendMult =
    config.ascendBonusMode === 'exp'
      ? Math.pow(1 + (config.ascendBonus ?? 0), safeAscend)
      : 1 + (config.ascendBonus ?? 0) * safeAscend;
  const eb = input.equipBonus;
  return {
    atk: Math.round(baseStats.atk * ascendMult * (1 + (eb?.atk ?? 0))),
    hp: Math.round(baseStats.hp * ascendMult * (1 + (eb?.hp ?? 0))),
    def: Math.round(baseStats.def * ascendMult * (1 + (eb?.def ?? 0))),
    spd: Math.round(baseStats.spd * ascendMult * (1 + (eb?.spd ?? 0))),
  };
}

export interface ActiveHeroCombo extends HeroComboConfig {
  matchedIds: string[];
}

export const DEFAULT_FACTION_COUNTERS: Readonly<Partial<Record<Faction, Faction>>> = {
  马军: '步战',
  步战: '智谋',
  智谋: '水军',
  水军: '马军',
};

/** 阵营克制判定：马军→步战→智谋→水军→马军，聚义中立 */
export function isFactionCounter(
  attackerFaction: Faction | undefined,
  defenderFaction: Faction | undefined,
  config?: Pick<GameConfig, 'factionCounters'>,
): boolean {
  if (!attackerFaction || !defenderFaction) return false;
  const table = config?.factionCounters ?? DEFAULT_FACTION_COUNTERS;
  return table[attackerFaction] === defenderFaction;
}

export function getFactionCounterBonus(
  attackerFaction: Faction | undefined,
  defenderFaction: Faction | undefined,
  config?: Pick<GameConfig, 'factionCounters' | 'factionCounterBonus'>,
): number {
  if (!isFactionCounter(attackerFaction, defenderFaction, config)) return 0;
  return config?.factionCounterBonus ?? 0.2;
}

/** 获取某个敌方阵营被谁克制（用于布阵弹窗策略提示） */
export function factionCounteredBy(
  targetFaction: Faction,
  config?: Pick<GameConfig, 'factionCounters'>,
): Faction | null {
  const table = config?.factionCounters ?? DEFAULT_FACTION_COUNTERS;
  for (const [atk, def] of Object.entries(table)) {
    if (def === targetFaction) return atk as Faction;
  }
  return null;
}

/** 返回当前上阵英雄激活的所有水浒经典小羁绊 */
export function getActiveHeroCombos(
  heroIds: ReadonlyArray<string>,
  config?: Pick<GameConfig, 'heroCombos'>,
): ActiveHeroCombo[] {
  const combos = config?.heroCombos;
  if (!combos || combos.length === 0 || heroIds.length === 0) return [];
  const present = new Set(heroIds);
  const active: ActiveHeroCombo[] = [];
  for (const c of combos) {
    const matchedIds = c.heroIds.filter((id) => present.has(id));
    if (matchedIds.length >= c.minCount) {
      active.push({ ...c, matchedIds });
    }
  }
  return active;
}

/** 小羁绊总属性加成（如 0.06 表示全队攻防血速 +6%） */
export function comboBonus(
  heroIds: ReadonlyArray<string>,
  config?: Pick<GameConfig, 'heroCombos'>,
): number {
  const total = getActiveHeroCombos(heroIds, config).reduce(
    (acc, c) => acc + c.bonus,
    0,
  );
  return Math.round(total * 10000) / 10000;
}

export function bondBonus(
  team: ReadonlyArray<{ faction: Faction }>,
  config: GameConfig,
): number {
  const counts = new Map<Faction, number>();
  for (const member of team) {
    counts.set(member.faction, (counts.get(member.faction) ?? 0) + 1);
  }
  const sortedBonds = [...config.bonds].sort((a, b) => b.count - a.count);
  let totalBonus = 0;
  for (const count of counts.values()) {
    const matched = sortedBonds.find((b) => count >= b.count);
    if (matched) {
      totalBonus += matched.bonus;
    }
  }
  return Math.round(totalBonus * 10000) / 10000;
}

export function applyBondBonus(stats: Stats, bonus: number): Stats {
  const mult = 1 + bonus;
  return {
    atk: Math.round(stats.atk * mult),
    hp: Math.round(stats.hp * mult),
    def: Math.round(stats.def * mult),
    spd: Math.round(stats.spd * mult),
  };
}

export function starUpCost(
  curStar: number,
  config: GameConfig,
): StarUpCostEntry | null {
  if (curStar < 1 || curStar >= config.starMax) {
    return null;
  }
  const nextKey = String(curStar + 1);
  return config.starUpCost[nextKey] ?? null;
}

export function canStarUp(
  curStar: number,
  duplicates: number,
  silver: number,
  config: GameConfig,
): boolean {
  const cost = starUpCost(curStar, config);
  if (!cost) return false;
  return duplicates >= cost.dup && silver >= cost.silver;
}

export function starUp(
  state: StarUpState,
  config: GameConfig,
): StarUpResult {
  const cost = starUpCost(state.star, config);
  if (!cost || !canStarUp(state.star, state.duplicates, state.silver, config)) {
    return {
      ok: false,
      star: state.star,
      duplicates: state.duplicates,
      silver: state.silver,
      cost,
    };
  }
  return {
    ok: true,
    star: state.star + 1,
    duplicates: state.duplicates - cost.dup,
    silver: state.silver - cost.silver,
    cost,
  };
}

const FACTION_CORE_SSR: Readonly<Record<Faction, string>> = {
  步战: 'hero-14', // 武松
  马军: 'hero-06', // 林冲
  水军: 'hero-26', // 李俊
  智谋: 'hero-04', // 公孙胜
  聚义: 'hero-02', // 卢俊义
};

/** 生成默认 5 格天罡心愿单（1 主心愿 + 4 副心愿，优先所选分寨主 C 与同阵营天罡） */
export function resolveDefaultWishlist(
  heroes: ReadonlyArray<HeroDef>,
  preferredFaction?: Faction,
  size = 5,
): string[] {
  const ssrPool = heroes.filter((h) => h.rarity === 'SSR');
  if (ssrPool.length === 0) return [];
  const picked: string[] = [];
  const seen = new Set<string>();
  const add = (id: string | undefined) => {
    if (!id || seen.has(id) || picked.length >= size) return;
    if (ssrPool.some((h) => h.id === id)) {
      seen.add(id);
      picked.push(id);
    }
  };
  if (preferredFaction) {
    add(FACTION_CORE_SSR[preferredFaction]);
    for (const h of ssrPool) {
      if (h.faction === preferredFaction) add(h.id);
    }
  }
  for (const id of ['hero-14', 'hero-06', 'hero-02', 'hero-04', 'hero-13', 'hero-01']) {
    add(id);
  }
  for (const h of ssrPool) {
    add(h.id);
  }
  return picked.slice(0, size);
}

/** 规范化 5 格心愿单：仅保留有效唯一 SSR，不足 5 格时用默认天罡补齐 */
export function sanitizeWishlist(
  rawWishlist: ReadonlyArray<string> | undefined,
  heroes: ReadonlyArray<HeroDef>,
  preferredFaction?: Faction,
  size = 5,
): string[] {
  const ssrSet = new Set(heroes.filter((h) => h.rarity === 'SSR').map((h) => h.id));
  const out: string[] = [];
  const seen = new Set<string>();
  if (rawWishlist) {
    for (const id of rawWishlist) {
      if (ssrSet.has(id) && !seen.has(id)) {
        seen.add(id);
        out.push(id);
        if (out.length >= size) break;
      }
    }
  }
  if (out.length < size) {
    const defaults = resolveDefaultWishlist(heroes, preferredFaction, Math.max(size, 10));
    for (const id of defaults) {
      if (!seen.has(id)) {
        seen.add(id);
        out.push(id);
        if (out.length >= size) break;
      }
    }
  }
  return out;
}

function pickSsrFromWishlist(
  wishlist: ReadonlyArray<string>,
  rng: () => number,
  mainWeight: number,
  subWeight: number,
): string | null {
  if (wishlist.length === 0) return null;
  if (wishlist.length === 1) return wishlist[0];
  const weights = wishlist.map((_, idx) => (idx === 0 ? mainWeight : subWeight));
  const total = weights.reduce((a, b) => a + b, 0);
  if (total <= 0) return wishlist[0];
  let roll = rng() * total;
  for (let i = 0; i < wishlist.length; i++) {
    if (roll < weights[i]) return wishlist[i];
    roll -= weights[i];
  }
  return wishlist[wishlist.length - 1];
}

function pickHeroIdForRarity(
  rarity: Rarity,
  rng: () => number,
  heroes?: ReadonlyArray<HeroDef>,
  wishlist?: ReadonlyArray<string>,
  mainWeight = 0.4,
  subWeight = 0.15,
): string | null {
  if (!heroes || heroes.length === 0 || rarity === 'R') {
    return null;
  }
  if (rarity === 'SSR' && wishlist && wishlist.length > 0) {
    const picked = pickSsrFromWishlist(wishlist, rng, mainWeight, subWeight);
    if (picked) return picked;
  }
  const pool = heroes.filter((h) => h.rarity === rarity);
  if (pool.length === 0) return null;
  const idx = Math.min(pool.length - 1, Math.floor(rng() * pool.length));
  return pool[idx].id;
}

export interface GachaPullOptions {
  /** 新手首次十连保底本阵营 SSR */
  firstTenFaction?: Faction;
  /** 覆盖心愿单（默认读取 state.wishlist） */
  preferredFaction?: Faction;
}

export function gachaPull(
  state: GachaState,
  count: number,
  config: GameConfig,
  rng: () => number,
  heroes?: ReadonlyArray<HeroDef>,
  options?: GachaPullOptions,
): GachaPullResult {
  const pullCount = Math.max(1, Math.floor(count));
  const {
    currency = 'silver',
    cost,
    rates,
    tenPullGuaranteeSR,
    softPityStart,
    softPityStep = 0,
    hardPity,
    wishlistSize = 0,
    wishlistMainWeight = 0.4,
    wishlistSubWeight = 0.15,
  } = config.gacha;
  let pityCount = Math.max(0, state.pityCount);
  let totalPulls = Math.max(0, state.totalPulls);
  const results: GachaPullItem[] = [];

  const effectiveWishlist =
    heroes && heroes.length > 0 && (wishlistSize > 0 || (state.wishlist && state.wishlist.length > 0))
      ? sanitizeWishlist(
          state.wishlist,
          heroes,
          options?.preferredFaction ?? options?.firstTenFaction,
          wishlistSize > 0 ? wishlistSize : state.wishlist?.length ?? 5,
        )
      : undefined;

  for (let i = 0; i < pullCount; i++) {
    totalPulls += 1;
    const pullSinceLast = pityCount + 1;
    const isHardPity = pullSinceLast >= hardPity;
    let rarity: Rarity;
    if (isHardPity) {
      rarity = 'SSR';
    } else {
      const effectiveSsrRate =
        softPityStart && softPityStep > 0 && pullSinceLast >= softPityStart
          ? Math.min(1, rates.SSR + (pullSinceLast - softPityStart + 1) * softPityStep)
          : rates.SSR;
      const roll = rng();
      if (roll < effectiveSsrRate) {
        rarity = 'SSR';
      } else if (roll < effectiveSsrRate + rates.SR) {
        rarity = 'SR';
      } else {
        rarity = 'R';
      }
    }

    if (rarity === 'SSR') {
      pityCount = 0;
    } else {
      pityCount += 1;
    }

    results.push({
      rarity,
      heroId: pickHeroIdForRarity(
        rarity,
        rng,
        heroes,
        effectiveWishlist,
        wishlistMainWeight,
        wishlistSubWeight,
      ),
      isPity: isHardPity,
      isTenPullGuarantee: false,
    });

    // Apply ten-pull SR guarantee (and newbie first-ten SSR guarantee) at end of every complete 10-pull batch
    if ((i + 1) % 10 === 0) {
      const batchStart = i - 9;
      const batch = results.slice(batchStart, i + 1);
      if (options?.firstTenFaction && i === 9 && !batch.some((item) => item.rarity === 'SSR')) {
        const factionSsr =
          heroes?.filter(
            (h) => h.rarity === 'SSR' && h.faction === options.firstTenFaction,
          ) ?? [];
        const preferredPool = effectiveWishlist
          ? effectiveWishlist.filter((id) => factionSsr.some((h) => h.id === id))
          : [];
        const chosenId =
          preferredPool.length > 0
            ? preferredPool[0]
            : factionSsr.length > 0
              ? factionSsr[Math.floor(rng() * factionSsr.length)].id
              : pickHeroIdForRarity('SSR', rng, heroes, effectiveWishlist, wishlistMainWeight, wishlistSubWeight);
        results[i] = {
          rarity: 'SSR',
          heroId: chosenId,
          isPity: false,
          isTenPullGuarantee: true,
        };
        pityCount = 0;
      } else if (tenPullGuaranteeSR) {
        const hasSROrBetter = batch.some(
          (item) => item.rarity === 'SR' || item.rarity === 'SSR',
        );
        if (!hasSROrBetter) {
          results[i] = {
            rarity: 'SR',
            heroId: pickHeroIdForRarity('SR', rng, heroes),
            isPity: false,
            isTenPullGuarantee: true,
          };
        }
      }
    }
  }

  const totalCost = cost * pullCount;
  return {
    results,
    nextState: {
      pityCount,
      totalPulls,
      ...(state.wishlist !== undefined ? { wishlist: [...state.wishlist] } : {}),
    },
    silverCost: currency === 'talismans' ? 0 : totalCost,
    talismanCost: currency === 'talismans' ? totalCost : 0,
  };
}

/**
 * 每分钟挂机银两速率：
 * - idleFormulaMode === 'exp'（P1-1 定稿）：4 × n^0.7 × 1.018^(n-1)（350 关后缓坡 1.012 防溢出）
 * - 否则保持旧版线性 stage × idlePerMinPerStage 以兼容旧配置单测
 */
export function idleRatePerMin(
  stageIndex: number,
  config: GameConfig,
): number {
  const stage = Math.max(0, Math.floor(stageIndex));
  if (stage <= 0) return 0;
  if (config.idleFormulaMode === 'exp') {
    const capped = Math.min(stage, 350);
    let rate = 4 * Math.pow(capped, 0.7) * Math.pow(1.018, capped - 1);
    if (stage > 350) {
      rate *= Math.pow(1.012, stage - 350);
    }
    return Math.max(1, Math.round(rate));
  }
  return Math.round(stage * config.idlePerMinPerStage * 1e6) / 1e6;
}

export function firstClearSilverReward(
  stageId: number,
  isBoss: boolean,
  config: GameConfig,
): number {
  const id = Math.max(1, Math.floor(stageId));
  if (config.idleFormulaMode === 'exp') {
    const isElite = !isBoss && id % 5 === 0;
    const rate = idleRatePerMin(id, config);
    const mult = isBoss ? 2.5 : isElite ? 1.5 : 1.0;
    return Math.round(rate * 30 * mult);
  }
  return 30 * id;
}

export function idleIncome(
  stageIndex: number,
  minutes: number,
  config: GameConfig,
): number {
  const stage = Math.max(0, stageIndex);
  const mins = Math.max(0, minutes);
  if (config.idleFormulaMode === 'exp') {
    const raw = idleRatePerMin(stage, config) * mins;
    return Math.round(raw * 1e6) / 1e6;
  }
  const raw = stage * mins * config.idlePerMinPerStage;
  return Math.round(raw * 1e6) / 1e6;
}

export function offlineSettle(
  lastTs: number,
  now: number,
  stageIndex: number,
  config: GameConfig,
): OfflineSettleResult {
  const elapsedMs = Math.max(0, now - lastTs);
  const elapsedMinutes = elapsedMs / 60000;
  // offlineCapHours <= 0 表示不封顶（挂机收益无上限）
  const unlimited = config.offlineCapHours <= 0;
  const capMinutes = unlimited ? Infinity : config.offlineCapHours * 60;
  const effectiveMinutes = unlimited ? elapsedMinutes : Math.min(elapsedMinutes, capMinutes);
  const capped = !unlimited && elapsedMinutes > capMinutes;
  const silver = Math.floor(idleIncome(stageIndex, effectiveMinutes, config));
  return {
    elapsedMinutes,
    effectiveMinutes,
    capped,
    silver,
    idleSilver: silver,
    battleSilver: 0,
    push: null,
  };
}

export function buildStageEnemies(
  stage: StageDef,
  heroes: ReadonlyArray<HeroDef>,
  config: GameConfig,
): BattleUnitInput[] {
  const heroMap = new Map<string, HeroDef>(heroes.map((h) => [h.id, h]));

  // P1-1 无尽单调曲线：按 targetStageEnemyPower 标定 5 敌总战力，彻底消除倒挂 stageScale
  if (config.endlessStages || typeof stage.targetPower === 'number') {
    const targetPower = stage.targetPower ?? targetStageEnemyPower(stage.id);
    const resolved = stage.enemies.map((enemySpec, idx) => {
      const hero = heroMap.get(enemySpec.heroId);
      if (!hero) {
        throw new Error(`Unknown heroId "${enemySpec.heroId}" in stage ${stage.id}`);
      }
      const slotWeight = stage.isBoss ? (idx === 0 ? 1.32 : 0.92) : 1.0;
      const spdScale = Math.min(2.6, 0.85 + 0.007 * Math.min(stage.id, 240));
      const spd = Math.max(
        35,
        Math.round(
          hero.base.spd *
            spdScale *
            (stage.affix === '疾风' ? 1.15 : stage.affix === '雷霆' ? 1.1 : 1.0),
        ),
      );
      return { hero, idx, slotWeight, spd };
    });

    const w = config.powerWeights;
    const totalSpdPower = resolved.reduce((acc, r) => acc + r.spd * w.spd, 0);
    const rawNonSpdPower = resolved.reduce(
      (acc, r) =>
        acc +
        r.slotWeight *
          (r.hero.base.atk * w.atk + r.hero.base.hp * w.hp + r.hero.base.def * w.def),
      0,
    );
    const targetNonSpd = Math.max(200, targetPower - totalSpdPower);
    const scale = rawNonSpdPower > 0 ? targetNonSpd / rawNonSpdPower : 1;

    return resolved.map(({ hero, idx, slotWeight, spd }) => {
      const unitScale = scale * slotWeight;
      const atkAffix =
        stage.affix === '狂攻'
          ? 1.12
          : stage.affix === '雷霆'
            ? 1.08
            : stage.affix === '铁壁'
              ? 0.92
              : 1.0;
      const hpAffix = stage.affix === '霸体' ? 1.12 : stage.affix === '狂攻' ? 0.92 : 1.0;
      const defAffix = stage.affix === '铁壁' ? 1.15 : 1.0;
      return {
        id: `stage-${stage.id}-enemy-${idx}-${hero.id}`,
        name: hero.name,
        position: idx,
        skill: hero.skill,
        role: hero.role,
        faction: hero.faction,
        isBoss: stage.isBoss,
        stats: {
          atk: Math.max(1, Math.round(hero.base.atk * unitScale * atkAffix)),
          hp: Math.max(1, Math.round(hero.base.hp * unitScale * hpAffix)),
          def: Math.max(1, Math.round(hero.base.def * unitScale * defAffix)),
          spd,
        },
      };
    });
  }

  const stageMult =
    Math.pow(config.stageGrowth, stage.id) *
    (stage.isBoss ? config.bossMult : 1) *
    (stage.stageScale ?? 1);

  return stage.enemies.map((enemySpec, idx) => {
    const hero = heroMap.get(enemySpec.heroId);
    if (!hero) {
      throw new Error(
        `Unknown heroId "${enemySpec.heroId}" in stage ${stage.id}`,
      );
    }
    const lvStats = levelStats(hero, enemySpec.level, config, 1);
    return {
      id: `stage-${stage.id}-enemy-${idx}-${hero.id}`,
      name: hero.name,
      position: idx,
      skill: hero.skill,
      role: hero.role,
      faction: hero.faction,
      isBoss: stage.isBoss,
      stats: {
        atk: Math.max(1, Math.round(lvStats.atk * stageMult)),
        hp: Math.max(1, Math.round(lvStats.hp * stageMult)),
        def: Math.max(1, Math.round(lvStats.def * stageMult)),
        spd: Math.max(1, Math.round(lvStats.spd * Math.min(1.5, Math.max(0.75, Math.sqrt(stageMult))))),
      },
    };
  });
}

export function buildAllyTeam(
  members: ReadonlyArray<TeamMemberSpec>,
  heroes: ReadonlyArray<HeroDef>,
  config: GameConfig,
  extraTeamBonus = 0,
): BattleUnitInput[] {
  const heroMap = new Map<string, HeroDef>(heroes.map((h) => [h.id, h]));
  const resolved = members.map((m, idx) => {
    const hero = heroMap.get(m.heroId);
    if (!hero) {
      throw new Error(`Unknown heroId "${m.heroId}" in ally team`);
    }
    return { spec: m, hero, idx };
  });

  const bonus =
    bondBonus(
      resolved.map((r) => r.hero),
      config,
    ) +
    comboBonus(
      resolved.map((r) => r.hero.id),
      config,
    ) +
    Math.max(0, extraTeamBonus);

  return resolved.map(({ spec, hero, idx }) => {
    const baseStats = heroFinalStats(
      hero,
      {
        level: spec.level,
        star: spec.star ?? 1,
        ascend: spec.ascend ?? 0,
        equipBonus: spec.equipBonus,
      },
      config,
    );
    const stats = applyBondBonus(baseStats, bonus);
    return {
      id: `ally-${idx}-${hero.id}`,
      name: hero.name,
      position: spec.position ?? idx,
      skill: hero.skill,
      star: spec.star ?? 1,
      ascend: spec.ascend ?? 0,
      role: hero.role,
      faction: hero.faction,
      stats,
    };
  });
}
