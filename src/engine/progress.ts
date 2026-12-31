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

function pickHeroIdForRarity(
  rarity: Rarity,
  rng: () => number,
  heroes?: ReadonlyArray<HeroDef>,
): string | null {
  if (!heroes || heroes.length === 0 || rarity === 'R') {
    return null;
  }
  const pool = heroes.filter((h) => h.rarity === rarity);
  if (pool.length === 0) return null;
  const idx = Math.min(pool.length - 1, Math.floor(rng() * pool.length));
  return pool[idx].id;
}

export function gachaPull(
  state: GachaState,
  count: number,
  config: GameConfig,
  rng: () => number,
  heroes?: ReadonlyArray<HeroDef>,
): GachaPullResult {
  const pullCount = Math.max(1, Math.floor(count));
  const { cost, rates, tenPullGuaranteeSR, hardPity } = config.gacha;
  let pityCount = Math.max(0, state.pityCount);
  let totalPulls = Math.max(0, state.totalPulls);
  const results: GachaPullItem[] = [];

  for (let i = 0; i < pullCount; i++) {
    totalPulls += 1;
    const isPity = pityCount + 1 >= hardPity;
    let rarity: Rarity;
    if (isPity) {
      rarity = 'SSR';
    } else {
      const roll = rng();
      if (roll < rates.SSR) {
        rarity = 'SSR';
      } else if (roll < rates.SSR + rates.SR) {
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
      heroId: pickHeroIdForRarity(rarity, rng, heroes),
      isPity,
      isTenPullGuarantee: false,
    });

    // Apply ten-pull SR guarantee at the end of every complete 10-pull batch
    if (tenPullGuaranteeSR && (i + 1) % 10 === 0) {
      const batchStart = i - 9;
      const batch = results.slice(batchStart, i + 1);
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

  return {
    results,
    nextState: {
      pityCount,
      totalPulls,
    },
    silverCost: cost * pullCount,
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
): BattleUnitInput[] {
  const heroMap = new Map<string, HeroDef>(heroes.map((h) => [h.id, h]));
  const resolved = members.map((m, idx) => {
    const hero = heroMap.get(m.heroId);
    if (!hero) {
      throw new Error(`Unknown heroId "${m.heroId}" in ally team`);
    }
    return { spec: m, hero, idx };
  });

  const bonus = bondBonus(
    resolved.map((r) => r.hero),
    config,
  );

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
