import type {
  AscendCostEntry,
  BattleUnitInput,
  Faction,
  GachaPullItem,
  GachaPullResult,
  GachaState,
  GameConfig,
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

/**
 * 统一好汉最终属性口径（不含队伍羁绊）：
 * round(levelStats.stat * (1 + ascendBonus * ascend) * (1 + equipBonus.stat))
 */
export function heroFinalStats(
  hero: Pick<HeroDef, 'base'>,
  input: HeroFinalStatsInput,
  config: GameConfig,
): Stats {
  const baseStats = levelStats(hero, input.level, config, input.star ?? 1);
  const maxAscend = config.ascendMax ?? 10;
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

export function idleIncome(
  stageIndex: number,
  minutes: number,
  config: GameConfig,
): number {
  const stage = Math.max(0, stageIndex);
  const mins = Math.max(0, minutes);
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
    ) + Math.max(0, extraTeamBonus);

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
      ascend: spec.ascend ?? 0,
      role: hero.role,
      faction: hero.faction,
      stats,
    };
  });
}
