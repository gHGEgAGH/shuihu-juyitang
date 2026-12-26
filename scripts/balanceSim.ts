import configRaw from '../src/data/config.json' with { type: 'json' };
import { DEFAULT_EQUIPMENT } from '../src/data/equipment.ts';
import heroesRaw from '../src/data/heroes.json' with { type: 'json' };
import stagesRaw from '../src/data/stages.json' with { type: 'json' };
import { simulateBattle } from '../src/engine/battle.ts';
import {
  enhanceEquipCost,
  EQUIP_ENHANCE_MAX,
  EQUIP_SLOTS,
  equipBonusOf,
  equipInstanceBonus,
} from '../src/engine/equipment.ts';
import {
  ascendCostOf,
  bondBonus,
  buildAllyTeam,
  buildStageEnemies,
  calcPower,
  canStarUp,
  heroFinalStats,
  idleIncome,
  levelCapFor,
} from '../src/engine/progress.ts';
import type {
  EquipDef,
  EquipInstance,
  Faction,
  GameConfig,
  HeroDef,
  StageDef,
  TeamMemberSpec,
} from '../src/engine/types.ts';
import {
  ascendHero,
  challengeStage,
  claimPendingIdle,
  collectIdle,
  createNewGame,
  enhanceEquip,
  equipItem,
  gachaEquip,
  levelUpCost,
  levelUpHero,
  MAX_LINEUP_SIZE,
  pullGacha,
  starUpHero,
  teamPower,
  toggleLineup,
  type PlayerState,
} from '../src/state/gameState.ts';

// ===== 可配置模拟参数 =====
export interface SimOptions {
  /** 首达胜率评估对战局数 */
  evalTrials: number;
  /** 固定随机种子（确保可复现） */
  seed: number;
  /** 挂机推进时间步长（分钟） */
  idleStepMinutes: number;
  /** 单关最大允许挂机小时数（超过则判定卡死并终止该关循环） */
  maxStageIdleHours: number;
  /** 阵容最低等级达到该值后开始穿插十连抽 */
  gachaStartLevel: number;
  /** 达到 gachaStartLevel 后，每提升多少级执行一次十连抽 */
  gachaEveryLevels: number;
  /** 是否打印详细 30 关表 */
  verbose: boolean;
}

export const DEFAULT_SIM_OPTIONS: SimOptions = {
  evalTrials: 200,
  seed: 20261226,
  idleStepMinutes: 5,
  maxStageIdleHours: 24,
  gachaStartLevel: 10,
  gachaEveryLevels: 6,
  verbose: true,
};

export interface StageSimRow {
  stageId: number;
  chapter: string;
  name: string;
  isBoss: boolean;
  stageScale: number;
  firstReachPower: number;
  firstReachAvgLevel: number;
  firstReachWinRate: number;
  firstReachAvgRounds: number;
  stageIdleMinutes: number;
  cumIdleMinutes: number;
  clearPower: number;
  clearAvgLevel: number;
  attempts: number;
  cleared: boolean;
}

export interface SimSummary {
  rows: StageSimRow[];
  totalIdleHours: number;
  maxStageIdleHours: number;
  maxStageIdleId: number;
  highWinRateStages: number[];
  lowWinRateStages: number[];
  allCleared: boolean;
  finalPower: number;
  finalPulls: number;
  elapsedMs: number;
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * 从当前已拥有名册中挑选出综合战力（含阵营羁绊）最高的 5 人阵容，
 * 并按承伤能力排序（坦克/高血防在前排，刺客/脆皮在后排）。
 */
function pickOptimalLineupIds(
  state: PlayerState,
  heroes: ReadonlyArray<HeroDef>,
  config: GameConfig,
): string[] {
  const heroMap = new Map<string, HeroDef>(heroes.map((h) => [h.id, h]));
  const ownedIds = Object.keys(state.roster).filter((id) => heroMap.has(id));
  if (ownedIds.length <= MAX_LINEUP_SIZE) {
    if (
      state.lineup.length === ownedIds.length &&
      ownedIds.every((id) => state.lineup.includes(id))
    ) {
      return [...state.lineup];
    }
    return sortLineupPositions(ownedIds, state, heroMap, config);
  }

  interface Candidate {
    id: string;
    hero: HeroDef;
    power: number;
  }

  const stepBonus = config.equipEnhanceStepBonus ?? 0.1;
  const candidates: Candidate[] = ownedIds.map((id) => {
    const hero = heroMap.get(id)!;
    const entry = state.roster[id];
    const equipBonus = equipBonusOf(
      entry.equip,
      state.equipment,
      DEFAULT_EQUIPMENT,
      stepBonus,
    );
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
    return {
      id,
      hero,
      power: calcPower(stats, config),
    };
  });
  candidates.sort((a, b) => b.power - a.power || a.id.localeCompare(b.id));

  const byFaction = new Map<Faction, Candidate[]>();
  for (const f of config.factions) {
    byFaction.set(f, []);
  }
  for (const c of candidates) {
    byFaction.get(c.hero.faction)?.push(c);
  }

  let bestTeam: Candidate[] = candidates.slice(0, MAX_LINEUP_SIZE);
  let bestScore = scoreTeam(bestTeam, config);

  const tryTeam = (team: Candidate[]) => {
    if (team.length !== MAX_LINEUP_SIZE) return;
    const score = scoreTeam(team, config);
    if (score > bestScore) {
      bestScore = score;
      bestTeam = team;
    }
  };

  const fillRemaining = (picked: Candidate[], need: number): Candidate[] => {
    const used = new Set(picked.map((p) => p.id));
    const res = [...picked];
    for (const c of candidates) {
      if (res.length >= picked.length + need) break;
      if (!used.has(c.id)) {
        res.push(c);
        used.add(c.id);
      }
    }
    return res;
  };

  const factions = config.factions;
  // 5-same faction
  for (const f of factions) {
    const list = byFaction.get(f) ?? [];
    if (list.length >= 5) {
      tryTeam(list.slice(0, 5));
    }
  }
  // 3 + 2 or 3 + top 2
  for (const f1 of factions) {
    const l1 = byFaction.get(f1) ?? [];
    if (l1.length < 3) continue;
    const base3 = l1.slice(0, 3);
    tryTeam(fillRemaining(base3, 2));
    for (const f2 of factions) {
      if (f2 === f1) continue;
      const l2 = byFaction.get(f2) ?? [];
      if (l2.length >= 2) {
        tryTeam([...base3, ...l2.slice(0, 2)]);
      }
    }
  }
  // 2 + 2 + top 1, or 2 + top 3
  for (let i = 0; i < factions.length; i++) {
    const l1 = byFaction.get(factions[i]) ?? [];
    if (l1.length < 2) continue;
    const base2 = l1.slice(0, 2);
    tryTeam(fillRemaining(base2, 3));
    for (let j = i + 1; j < factions.length; j++) {
      const l2 = byFaction.get(factions[j]) ?? [];
      if (l2.length >= 2) {
        tryTeam(fillRemaining([...base2, ...l2.slice(0, 2)], 1));
      }
    }
  }

  const bestIds = bestTeam.map((c) => c.id);
  if (
    state.lineup.length === bestIds.length &&
    bestIds.every((id) => state.lineup.includes(id))
  ) {
    return [...state.lineup];
  }

  return sortLineupPositions(bestIds, state, heroMap, config);
}

function scoreTeam(
  team: ReadonlyArray<{ hero: HeroDef; power: number }>,
  config: GameConfig,
): number {
  const raw = team.reduce((acc, item) => acc + item.power, 0);
  const bonus = bondBonus(
    team.map((item) => item.hero),
    config,
  );
  return Math.round(raw * (1 + bonus));
}

function sortLineupPositions(
  ids: string[],
  state: PlayerState,
  heroMap: Map<string, HeroDef>,
  config: GameConfig,
): string[] {
  const stepBonus = config.equipEnhanceStepBonus ?? 0.1;
  return [...ids].sort((a, b) => {
    const ha = heroMap.get(a)!;
    const hb = heroMap.get(b)!;
    const ea = state.roster[a];
    const eb = state.roster[b];
    const sa = heroFinalStats(
      ha,
      {
        level: ea.level,
        star: ea.star,
        ascend: ea.ascend ?? 0,
        equipBonus: equipBonusOf(ea.equip, state.equipment, DEFAULT_EQUIPMENT, stepBonus),
      },
      config,
    );
    const sb = heroFinalStats(
      hb,
      {
        level: eb.level,
        star: eb.star,
        ascend: eb.ascend ?? 0,
        equipBonus: equipBonusOf(eb.equip, state.equipment, DEFAULT_EQUIPMENT, stepBonus),
      },
      config,
    );
    const tankA = sa.hp + sa.def * 6;
    const tankB = sb.hp + sb.def * 6;
    return tankB - tankA || a.localeCompare(b);
  });
}

/**
 * 通过 gameState.toggleLineup 同步阵容到最优 5 人（复用状态函数，不绕过校验）。
 */
function syncOptimalLineup(
  state: PlayerState,
  heroes: ReadonlyArray<HeroDef>,
  config: GameConfig,
): PlayerState {
  const desired = pickOptimalLineupIds(state, heroes, config);
  if (
    desired.length === state.lineup.length &&
    desired.every((id, i) => state.lineup[i] === id)
  ) {
    return state;
  }

  let next = state;
  for (const id of [...next.lineup]) {
    const res = toggleLineup(next, id);
    if (res.ok) next = res.nextState;
  }
  for (const id of desired) {
    const res = toggleLineup(next, id);
    if (res.ok) next = res.nextState;
  }
  return next;
}

function avgLineupLevel(state: PlayerState): number {
  if (state.lineup.length === 0) return 0;
  const total = state.lineup.reduce(
    (sum, id) => sum + (state.roster[id]?.level ?? 1),
    0,
  );
  return total / state.lineup.length;
}

function minLineupLevel(state: PlayerState): number {
  if (state.lineup.length === 0) return 0;
  return Math.min(...state.lineup.map((id) => state.roster[id]?.level ?? 1));
}

function equipScore(
  inst: EquipInstance,
  defMap: ReadonlyMap<string, EquipDef>,
  stepBonus: number,
): number {
  const def = defMap.get(inst.defId);
  if (!def) return 0;
  const b = equipInstanceBonus(inst, DEFAULT_EQUIPMENT, stepBonus);
  return def.quality * 100 + (b.atk + b.hp + b.def + b.spd) * 100 + inst.level * 2;
}

/**
 * 自动将背包中同槽位品质/加成更高的装备穿给当前上阵最强好汉。
 */
function autoEquipBestGear(
  state: PlayerState,
  heroes: ReadonlyArray<HeroDef>,
  config: GameConfig,
): { nextState: PlayerState; changed: boolean } {
  if (state.equipment.length === 0 || state.lineup.length === 0) {
    return { nextState: state, changed: false };
  }
  const heroMap = new Map<string, HeroDef>(heroes.map((h) => [h.id, h]));
  const defMap = new Map<string, EquipDef>(DEFAULT_EQUIPMENT.map((d) => [d.id, d]));
  const instMap = new Map<number, EquipInstance>(
    state.equipment.map((e) => [e.uid, e]),
  );
  const stepBonus = config.equipEnhanceStepBonus ?? 0.1;

  // 按裸身战力（含阶/星/级）降序排列上阵好汉，优先把最好装备给主力输出/最强好汉
  const rankedLineup = [...state.lineup].sort((a, b) => {
    const ha = heroMap.get(a);
    const hb = heroMap.get(b);
    const ea = state.roster[a];
    const eb = state.roster[b];
    if (!ha || !hb || !ea || !eb) return a.localeCompare(b);
    const pa = calcPower(
      heroFinalStats(ha, { level: ea.level, star: ea.star, ascend: ea.ascend ?? 0 }, config),
      config,
    );
    const pb = calcPower(
      heroFinalStats(hb, { level: eb.level, star: eb.star, ascend: eb.ascend ?? 0 }, config),
      config,
    );
    return pb - pa || a.localeCompare(b);
  });

  let cur = state;
  let changed = false;

  for (const slot of EQUIP_SLOTS) {
    const pool = cur.equipment
      .filter((inst) => defMap.get(inst.defId)?.slot === slot)
      .sort(
        (a, b) =>
          equipScore(b, defMap, stepBonus) - equipScore(a, defMap, stepBonus) ||
          a.uid - b.uid,
      );

    for (let i = 0; i < rankedLineup.length && i < pool.length; i++) {
      const heroId = rankedLineup[i];
      const desired = pool[i];
      const currentUid = cur.roster[heroId]?.equip?.[slot] ?? null;
      if (currentUid === desired.uid) continue;

      const curInst = currentUid != null ? instMap.get(currentUid) : null;
      const curScore = curInst ? equipScore(curInst, defMap, stepBonus) : -1;
      const desiredScore = equipScore(desired, defMap, stepBonus);
      if (desiredScore > curScore) {
        const res = equipItem(cur, heroId, desired.uid, DEFAULT_EQUIPMENT);
        if (res.ok) {
          cur = res.nextState;
          changed = true;
        }
      }
    }
  }

  return { nextState: cur, changed };
}

/**
 * 银两消费策略：
 * 0. 拿到装备自动给当前最强好汉穿上；
 * 1. 先检查上阵主力是否满足升星条件（有同名卡且银两足够），立即升星；
 * 2. 达到当前阶等级上限且军令+银两足够时，立即升阶；
 * 3. 达到抽卡阶段里程碑且满十连费用时，穿插十连抽；
 * 4. 持续把主力阵容中未达当前阶上限、等级最低的好汉升级；
 * 5. 银两富余时去军械库抽装备，并适度强化主力已穿装备。
 */
function spendSilver(
  state: PlayerState,
  config: GameConfig,
  heroes: ReadonlyArray<HeroDef>,
  gachaRng: () => number,
  options: SimOptions,
  armoryTracker: { pulls: number },
): { nextState: PlayerState; upgraded: boolean } {
  let cur = syncOptimalLineup(state, heroes, config);
  let upgraded = false;
  const eq0 = autoEquipBestGear(cur, heroes, config);
  if (eq0.changed) {
    cur = eq0.nextState;
    upgraded = true;
  }

  const defMap = new Map<string, EquipDef>(DEFAULT_EQUIPMENT.map((d) => [d.id, d]));
  const equipGachaCost = config.equipGachaCost ?? config.equipGacha?.cost ?? 1200;
  const maxEnhance = config.equipEnhanceMax ?? EQUIP_ENHANCE_MAX;
  let guard = 0;

  while (guard++ < 500) {
    let didAction = false;

    // 1. 优先升星主力
    for (const heroId of cur.lineup) {
      const entry = cur.roster[heroId];
      if (entry && canStarUp(entry.star, entry.duplicates, cur.silver, config)) {
        const res = starUpHero(cur, heroId, config);
        if (res.ok) {
          cur = res.nextState;
          upgraded = true;
          didAction = true;
        }
      }
    }
    if (didAction) {
      cur = syncOptimalLineup(cur, heroes, config);
      cur = autoEquipBestGear(cur, heroes, config).nextState;
      continue;
    }

    // 2. 达到里程碑时穿插十连抽（或在全队满级后持续十连抽）
    const minLv = minLineupLevel(cur);
    const allMaxLevel = minLv >= config.levelCap;
    const targetPulls =
      minLv >= options.gachaStartLevel
        ? (Math.floor((minLv - options.gachaStartLevel) / options.gachaEveryLevels) + 1) * 10
        : 0;
    const tenPullCost = config.gacha.cost * 10;
    const needTenPull = allMaxLevel || cur.gacha.totalPulls < targetPulls;

    if (needTenPull) {
      if (cur.silver >= tenPullCost) {
        const pullRes = pullGacha(cur, 10, gachaRng, config, heroes);
        if (pullRes.ok) {
          cur = syncOptimalLineup(pullRes.nextState, heroes, config);
          cur = autoEquipBestGear(cur, heroes, config).nextState;
          upgraded = true;
          didAction = true;
          continue;
        }
      } else {
        break;
      }
    }


    // 3. 升阶优先：等级达到升阶门槛且军令/银两够 → 立即升阶（四维 +8%）
    const heroMapLocal = new Map<string, HeroDef>(heroes.map((h) => [h.id, h]));
    const ascendCandidates = cur.lineup
      .map((heroId) => ({ heroId, entry: cur.roster[heroId] }))
      .filter((x): x is { heroId: string; entry: NonNullable<typeof x.entry> } => {
        if (!x.entry) return false;
        const curAsc = x.entry.ascend ?? 0;
        if (curAsc >= config.ascendMax) return false;
        const reqLevel = config.ascendLevelStep * (curAsc + 1);
        if (x.entry.level < reqLevel) return false;
        const cost = ascendCostOf(curAsc, config);
        return !!cost && cur.tokens >= cost.tokens && cur.silver >= cost.silver;
      })
      .sort(
        (a, b) =>
          (a.entry.ascend ?? 0) - (b.entry.ascend ?? 0) ||
          (heroMapLocal.get(b.heroId)?.base.atk ?? 0) -
            (heroMapLocal.get(a.heroId)?.base.atk ?? 0),
      );
    if (ascendCandidates.length > 0) {
      const target = ascendCandidates[0];
      const res = ascendHero(cur, target.heroId, config);
      if (res.ok) {
        cur = res.nextState;
        upgraded = true;
        didAction = true;
        continue;
      }
    }

    // 4. 把主力阵容中等级最低的好汉升级（银两不够则等待）
    if (!allMaxLevel) {
      let lowestId: string | null = null;
      let lowestLv = Infinity;
      for (const heroId of cur.lineup) {
        const entry = cur.roster[heroId];
        if (!entry) continue;
        const cap = levelCapFor(entry.ascend ?? 0, config);
        if (entry.level < cap && entry.level < lowestLv) {
          lowestLv = entry.level;
          lowestId = heroId;
        }
      }
      if (lowestId) {
        if (cur.silver >= levelUpCost(lowestLv)) {
          const upRes = levelUpHero(cur, lowestId, config);
          if (upRes.ok) {
            cur = upRes.nextState;
            upgraded = true;
            didAction = true;
            continue;
          }
        } else {
          break;
        }
      }
    }

    if (!didAction) break;
  }

  cur = syncOptimalLineup(cur, heroes, config);
  const eqEnd = autoEquipBestGear(cur, heroes, config);
  if (eqEnd.changed) {
    cur = eqEnd.nextState;
    upgraded = true;
  }
  return { nextState: cur, upgraded };
}

/**
 * 对当前阵容挑战指定关卡跑 N 场固定种子对战，统计胜率与平均回合数。
 */
function evaluateWinRate(
  state: PlayerState,
  stage: StageDef,
  config: GameConfig,
  heroes: ReadonlyArray<HeroDef>,
  trials: number,
  seed: number,
): { winRate: number; avgRounds: number } {
  const stepBonus = config.equipEnhanceStepBonus ?? 0.1;
  const members: TeamMemberSpec[] = state.lineup.map((heroId, idx) => {
    const owned = state.roster[heroId];
    return {
      heroId,
      level: owned.level,
      star: owned.star,
      ascend: owned.ascend ?? 0,
      equipBonus: equipBonusOf(owned.equip, state.equipment, DEFAULT_EQUIPMENT, stepBonus),
      position: idx,
    };
  });
  const allyUnits = buildAllyTeam(members, heroes, config);
  const enemyUnits = buildStageEnemies(stage, heroes, config);

  let wins = 0;
  let totalRounds = 0;
  for (let i = 0; i < trials; i++) {
    const rng = mulberry32((seed + i * 2654435761) >>> 0);
    const res = simulateBattle(allyUnits, enemyUnits, config, rng);
    if (res.winner === 'ally') wins += 1;
    totalRounds += res.rounds;
  }
  return {
    winRate: wins / trials,
    avgRounds: totalRounds / trials,
  };
}

export function runBalanceSimulation(
  config: GameConfig = configRaw as GameConfig,
  heroes: ReadonlyArray<HeroDef> = heroesRaw as HeroDef[],
  stages: ReadonlyArray<StageDef> = stagesRaw as StageDef[],
  partialOptions: Partial<SimOptions> = {},
): SimSummary {
  const startPerf = Date.now();
  const options: SimOptions = { ...DEFAULT_SIM_OPTIONS, ...partialOptions };

  const startTs = 1_700_000_000_000;
  let currentTs = startTs;
  let state = createNewGame(startTs);
  // 平衡模拟固定按原始 500 初始银两基线，不受测试期 INITIAL_SILVER 调整影响，保证历史结果可复现
  state = { ...state, silver: 500 };
  state = syncOptimalLineup(state, heroes, config);

  const battleRng = mulberry32(options.seed);
  const gachaRng = mulberry32((options.seed ^ 0x9e3779b9) >>> 0);
  const dropRng = mulberry32((options.seed ^ 0x517cc1b7) >>> 0);
  const armoryTracker = { pulls: 0 };

  const rows: StageSimRow[] = [];
  let cumIdleMinutes = 0;
  let allCleared = true;

  for (const stage of stages) {
    // 除第 1 关新号首战外，推进到新关卡前先把已有银两（首通奖/余钱）投入养成
    if (stage.id > 1) {
      const spent = spendSilver(state, config, heroes, gachaRng, options, armoryTracker);
      state = spent.nextState;
    }

    const firstReachPower = teamPower(state, config, heroes);
    const firstReachAvgLevel = avgLineupLevel(state);
    const evalSeed = (options.seed + stage.id * 10007) >>> 0;
    const evalRes = evaluateWinRate(
      state,
      stage,
      config,
      heroes,
      options.evalTrials,
      evalSeed,
    );

    let stageIdleMinutes = 0;
    let attempts = 0;
    let cleared = false;

    // 第一次挑战
    attempts += 1;
    let challenge = challengeStage(
      state,
      stage.id,
      battleRng,
      config,
      heroes,
      stages,
      DEFAULT_EQUIPMENT,
      dropRng,
    );
    state = challenge.nextState;

    if (challenge.result.winner === 'ally') {
      cleared = true;
    } else {
      // 打不过：进入「挂机攒银两 -> 升级/升星/抽卡 -> 再战」循环
      // 若身上恰好还有未花银两（例如第 1 关初始 500 两），先花一次再战
      const maxStageIdleMinutes = options.maxStageIdleHours * 60;
      const preSpent = spendSilver(state, config, heroes, gachaRng, options, armoryTracker);
      if (preSpent.upgraded) {
        state = preSpent.nextState;
        attempts += 1;
        challenge = challengeStage(
          state,
          stage.id,
          battleRng,
          config,
          heroes,
          stages,
          DEFAULT_EQUIPMENT,
          dropRng,
        );
        state = challenge.nextState;
        if (challenge.result.winner === 'ally') {
          cleared = true;
        }
      }

      const stepMs = options.idleStepMinutes * 60_000;
      while (!cleared && stageIdleMinutes < maxStageIdleMinutes) {
        currentTs += stepMs;
        stageIdleMinutes += options.idleStepMinutes;
        cumIdleMinutes += options.idleStepMinutes;

        // 严格通过 collectIdle + idleIncome 口径结算挂机银两
        const effectiveStage = Math.max(1, state.maxStage);
        const expectedRate = idleIncome(effectiveStage, 1, config);
        void expectedRate;
        const settled = collectIdle(state, currentTs, undefined, config);
        // collectIdle 只累积到待领池，这里立刻领取入账（模拟手动领取）
        state = claimPendingIdle(settled.nextState, currentTs, config).nextState;

        const spent = spendSilver(state, config, heroes, gachaRng, options, armoryTracker);
        state = spent.nextState;

        // 有实际养成提升时再发起挑战，避免无养成 SL 刷胜率
        if (spent.upgraded) {
          attempts += 1;
          challenge = challengeStage(
            state,
            stage.id,
            battleRng,
            config,
            heroes,
            stages,
            DEFAULT_EQUIPMENT,
            dropRng,
          );
          state = challenge.nextState;
          if (challenge.result.winner === 'ally') {
            cleared = true;
          }
        }
      }
    }

    if (!cleared) {
      allCleared = false;
    }

    rows.push({
      stageId: stage.id,
      chapter: stage.chapter,
      name: stage.name,
      isBoss: stage.isBoss,
      stageScale: stage.stageScale ?? 1,
      firstReachPower,
      firstReachAvgLevel,
      firstReachWinRate: evalRes.winRate,
      firstReachAvgRounds: evalRes.avgRounds,
      stageIdleMinutes,
      cumIdleMinutes,
      clearPower: teamPower(state, config, heroes),
      clearAvgLevel: avgLineupLevel(state),
      attempts,
      cleared,
    });

    if (!cleared) {
      break;
    }
  }

  let maxStageIdleMinutes = 0;
  let maxStageIdleId = 0;
  const highWinRateStages: number[] = [];
  const lowWinRateStages: number[] = [];

  for (const r of rows) {
    if (r.stageIdleMinutes > maxStageIdleMinutes) {
      maxStageIdleMinutes = r.stageIdleMinutes;
      maxStageIdleId = r.stageId;
    }
    if (r.firstReachWinRate > 0.85) highWinRateStages.push(r.stageId);
    if (r.firstReachWinRate < 0.15) lowWinRateStages.push(r.stageId);
  }

  const elapsedMs = Date.now() - startPerf;
  return {
    rows,
    totalIdleHours: cumIdleMinutes / 60,
    maxStageIdleHours: maxStageIdleMinutes / 60,
    maxStageIdleId,
    highWinRateStages,
    lowWinRateStages,
    allCleared,
    finalPower: teamPower(state, config, heroes),
    finalPulls: state.gacha.totalPulls,
    elapsedMs,
  };
}

function padRight(str: string, width: number): string {
  // 粗略按东亚宽字符占 2 列对齐
  let visual = 0;
  for (const ch of str) {
    visual += ch.charCodeAt(0) > 0x2e7f ? 2 : 1;
  }
  return str + ' '.repeat(Math.max(0, width - visual));
}

export function printSimReport(summary: SimSummary, options: SimOptions): void {
  const header = [
    padRight('关卡', 5),
    padRight('名称', 18),
    padRight('首达战力', 9),
    padRight('均级', 6),
    padRight('首达胜率', 9),
    padRight('单关挂机(m)', 11),
    padRight('累计挂机(m)', 11),
    padRight('均回合', 7),
    padRight('scale', 7),
    padRight('状态', 6),
  ].join(' | ');
  const sep = '-'.repeat(header.length + 14);

  console.log(
    `=== 水浒聚义堂 30 关自动数值平衡模拟 (N=${options.evalTrials}, seed=${options.seed}) ===`,
  );
  console.log(header);
  console.log(sep);

  for (const r of summary.rows) {
    const label = r.isBoss ? `${r.name}[B]` : r.name;
    const line = [
      padRight(`#${String(r.stageId).padStart(2, '0')}`, 5),
      padRight(label, 18),
      padRight(String(r.firstReachPower), 9),
      padRight(r.firstReachAvgLevel.toFixed(1), 6),
      padRight(`${(r.firstReachWinRate * 100).toFixed(1)}%`, 9),
      padRight(String(r.stageIdleMinutes), 11),
      padRight(String(r.cumIdleMinutes), 11),
      padRight(r.firstReachAvgRounds.toFixed(1), 7),
      padRight(r.stageScale.toFixed(3), 7),
      padRight(r.cleared ? '通关' : '卡死', 6),
    ].join(' | ');
    console.log(line);
  }

  console.log(sep);
  console.log('=== 汇总 ===');
  console.log(
    `通关状态: ${summary.allCleared ? '全部 30 关通关' : `止步第 ${summary.rows.length} 关（未通关）`}`,
  );
  console.log(`通关 30 关累计挂机小时数: ${summary.totalIdleHours.toFixed(2)} h (${Math.round(summary.totalIdleHours * 60)} min)`);
  console.log(
    `最大单关卡关小时数: ${summary.maxStageIdleHours.toFixed(2)} h (第 ${summary.maxStageIdleId} 关)`,
  );
  console.log(
    `胜率过高 (>85%) 关卡 (${summary.highWinRateStages.length} 关): ${
      summary.highWinRateStages.length > 0 ? summary.highWinRateStages.join(', ') : '无'
    }`,
  );
  console.log(
    `胜率过低 (<15%) 关卡 (${summary.lowWinRateStages.length} 关): ${
      summary.lowWinRateStages.length > 0 ? summary.lowWinRateStages.join(', ') : '无'
    }`,
  );
  console.log(
    `最终战力: ${summary.finalPower} | 累计抽卡: ${summary.finalPulls} 抽 | 模拟耗时: ${(summary.elapsedMs / 1000).toFixed(2)}s`,
  );
}

function parseCliArgs(argv: string[]): Partial<SimOptions> {
  const out: Partial<SimOptions> = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const next = argv[i + 1];
    if ((arg === '--trials' || arg === '-n') && next) {
      out.evalTrials = Math.max(1, Number(next));
      i++;
    } else if (arg === '--seed' && next) {
      out.seed = Number(next) >>> 0;
      i++;
    } else if (arg === '--step' && next) {
      out.idleStepMinutes = Math.max(1, Number(next));
      i++;
    } else if (arg === '--max-stage-hours' && next) {
      out.maxStageIdleHours = Math.max(1, Number(next));
      i++;
    } else if (arg === '--gacha-start' && next) {
      out.gachaStartLevel = Math.max(1, Number(next));
      i++;
    } else if (arg === '--gacha-every' && next) {
      out.gachaEveryLevels = Math.max(1, Number(next));
      i++;
    }
  }
  return out;
}

const isMain =
  typeof process !== 'undefined' &&
  process.argv[1] !== undefined &&
  process.argv[1].replace(/\\/g, '/').endsWith('balanceSim.ts');

if (isMain) {
  const cli = parseCliArgs(process.argv.slice(2));
  const opts: SimOptions = { ...DEFAULT_SIM_OPTIONS, ...cli };
  const summary = runBalanceSimulation(
    configRaw as GameConfig,
    heroesRaw as HeroDef[],
    stagesRaw as StageDef[],
    opts,
  );
  if (opts.verbose) {
    printSimReport(summary, opts);
  }
}
