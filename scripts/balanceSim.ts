import configRaw from '../src/data/config.json' with { type: 'json' };
import { DEFAULT_EQUIPMENT } from '../src/data/equipment.ts';
import heroesRaw from '../src/data/heroes.json' with { type: 'json' };
import stagesRaw from '../src/data/stages.json' with { type: 'json' };
import {
  CHEST_TIERS,
  normalizeChestBag,
  totalChestCount,
} from '../src/engine/chests.ts';
import { DEFAULT_ECONOMY_CONFIG } from '../src/engine/economy.ts';
import { EVENTS_CONFIG, getWeeklyEventInfo } from '../src/engine/events.ts';
import { factionCounteredBy, isFactionCounter } from '../src/engine/progress.ts';
import { getStage } from '../src/engine/stages.ts';
import { getTowerFloor, TOWER_MAX_FLOOR, TOWER_UNLOCK_STAGE } from '../src/engine/tower.ts';
import type { Faction, GameConfig, HeroDef, StageDef } from '../src/engine/types.ts';
import {
  ascendCostOf,
  ascendHero,
  ascendRequiredLevel,
  autoArrangeLineupState,
  autoClimbTower,
  autoEquipBestForHero,
  buyTokenExchangeOffer,
  challengeStage,
  challengeTowerFloor,
  checkEncounterTrigger,
  claimAllCodexRewards,
  claimDailyMilestone,
  claimDailyTask,
  claimPendingIdle,
  claimQuickIdle,
  claimSevenDayTask,
  claimTowerDailySalary,
  claimWeeklyMilestone,
  collectIdle,
  createNewGame,
  enhanceEquip,
  exchangeMinionsPick,
  levelCapFor,
  levelUpHeroBatch,
  MINION_COST_PICK,
  openChestAction,
  pullGacha,
  replaceLineupHero,
  resolveEncounterAction,
  runConvoyChallenge,
  setGachaWishlist,
  starUpHero,
  syncStateEconomy,
  teamPower,
  toggleLineup,
  type PlayerState,
} from '../src/state/gameState.ts';
import { getStarRealmMeta } from '../src/ui/heroAura.ts';

const config = configRaw as GameConfig;
const heroes = heroesRaw as HeroDef[];
const stages = stagesRaw as StageDef[];
const heroMap = new Map(heroes.map((h) => [h.id, h]));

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

export interface DaySnapshot {
  day: number;
  maxStage: number;
  towerFloor: number;
  coreHeroName: string;
  coreLevel: number;
  coreStar: number;
  coreRealm: string;
  coreAscend: number;
  teamPower: number;
  totalPulls: number;
  chestsOpened: number;
  chestRound: number;
  convoyBestDmg: number;
  silver: number;
  tokens: number;
  talismans: number;
}

export interface FullCurveSimResult {
  snapshots: DaySnapshot[];
  elapsedMs: number;
  sevenDayClaimedCount: number;
  weeklyMilestonesClaimed: number;
  tokenExchangesBought: number;
  encountersResolved: number;
  counterSwitches: number;
  maxed20StarCount: number;
}

/**
 * 五阵营克制核候选池（按优先级覆盖全阵营闭环）：
 * - hero-14 武松（步战，克智谋，初始主 C）
 * - hero-26 李俊（水军，克马军 +20%，专破步战天敌）
 * - hero-02 卢俊义（聚义，中立无被克短板 + 破甲爆发）
 * - hero-06 林冲（马军，克步战 +20%）
 * - hero-04 公孙胜（智谋，克水军 +20%）
 */
const COUNTER_CORE_POOL = ['hero-14', 'hero-26', 'hero-02', 'hero-06', 'hero-04'] as const;
const PREFERRED_SUPPORTS = [
  'hero-01', // 宋江（聚义加攻，配卢俊义触发忠义双绝 +8%）
  'hero-13', // 鲁智深（步战坦，配武松触发二龙山双豪 +6%）
  'hero-03', // 吴用（智谋群控，配公孙胜触发智法双星 +7%）
  'hero-30', // 张顺（水军全奶，配李俊触发水泊双龙 +6%）
  'hero-40', // 宣赞（初期前排坦）
  'hero-44', // 扈三娘（初期单控）
  'hero-47', // 安道全（治疗）
  'hero-37', // 朱武（增伤）
];

/** 找出当前上阵阵容中练度最高的主核 heroId */
function getActiveCoreId(state: PlayerState): string {
  let bestId = state.lineup[0] ?? 'hero-14';
  let bestScore = -1;
  for (const id of state.lineup) {
    const e = state.roster[id];
    if (!e) continue;
    const isPool = (COUNTER_CORE_POOL as readonly string[]).includes(id) ? 1000 : 0;
    const score = e.level * 100 + e.star * 25 + (e.ascend ?? 0) * 50 + isPool;
    if (score > bestScore) {
      bestScore = score;
      bestId = id;
    }
  }
  return bestId;
}

/** 根据当前各核满星进度自动轮换心愿单主格（避免 20★ 满星后溢出浪费抽卡与喽啰换将） */
function rotateSmartWishlist(state: PlayerState): PlayerState {
  const unmaxed = COUNTER_CORE_POOL.filter(
    (id) => (state.roster[id]?.star ?? 0) < config.starMax,
  );
  const maxed = COUNTER_CORE_POOL.filter(
    (id) => (state.roster[id]?.star ?? 0) >= config.starMax,
  );
  const desired = [...unmaxed, ...maxed].slice(0, 5);
  const curList = state.gacha.wishlist ?? [];
  if (
    curList.length === desired.length &&
    curList.every((id, idx) => id === desired[idx])
  ) {
    return state;
  }
  const res = setGachaWishlist(state, desired, heroes);
  return res.ok ? res.nextState : state;
}

/** 分析敌阵主流阵营（1 号位 Boss/先锋权重 1.5，其余 1.0） */
export function getDominantEnemyFaction(
  enemyHeroIds: ReadonlyArray<string>,
): Faction | null {
  const scores = new Map<Faction, number>();
  enemyHeroIds.forEach((id, idx) => {
    const def = heroMap.get(id);
    if (!def) return;
    const weight = idx === 0 ? 1.5 : 1.0;
    scores.set(def.faction, (scores.get(def.faction) ?? 0) + weight);
  });
  let best: Faction | null = null;
  let bestScore = -1;
  for (const [fac, sc] of scores.entries()) {
    if (sc > bestScore) {
      bestScore = sc;
      best = fac;
    }
  }
  return best;
}

/**
 * 智能阵营克制换核 AI：
 * - 当敌方主流阵营克制当前主核，或遭遇卡关（forceAdapt=true）时，
 *   从已拥有且星级足够的高星五阵营核心中挑选「克制敌方 +20%」或「中立聚义无被克」副核，
 *   通过游戏内原生的无损替换 replaceLineupHero(swapEquip=true) 一键继承等级/阶数/神兵破关。
 */
export function adaptLineupForEnemies(
  state: PlayerState,
  enemyHeroIds: ReadonlyArray<string>,
  forceAdapt = false,
): { nextState: PlayerState; switched: boolean; chosenCoreId: string } {
  const activeCoreId = getActiveCoreId(state);
  const activeDef = heroMap.get(activeCoreId);
  const activeEntry = state.roster[activeCoreId];
  if (!activeDef || !activeEntry) {
    return { nextState: state, switched: false, chosenCoreId: activeCoreId };
  }

  const enemyDom = getDominantEnemyFaction(enemyHeroIds);
  if (!enemyDom) {
    return { nextState: state, switched: false, chosenCoreId: activeCoreId };
  }

  const isDisadvantaged = isFactionCounter(enemyDom, activeDef.faction, config);
  const isAlreadyCounter = isFactionCounter(activeDef.faction, enemyDom, config);
  if (!isDisadvantaged && (!forceAdapt || isAlreadyCounter)) {
    return { nextState: state, switched: false, chosenCoreId: activeCoreId };
  }

  const idealFaction = factionCounteredBy(enemyDom, config);
  // 允许候选副核星级最多低于当前主核 4 星（克制 +20% 约等价于 2.5~3 星优势），且至少 5★ 以上才值得接棒
  const minViableStar = Math.max(5, activeEntry.star - 4);

  let bestCandidateId = activeCoreId;
  let bestScore = -1e9;

  for (const id of COUNTER_CORE_POOL) {
    const entry = state.roster[id];
    const def = heroMap.get(id);
    if (!entry || !def) continue;
    if (id !== activeCoreId && entry.star < minViableStar) continue;

    // 阵营匹配权衡：克制敌方(+20%伤害) > 聚义中立/互不克 > 被敌方克制(-20%相对劣势)
    let tacticalScore = entry.star * 12;
    if (idealFaction && def.faction === idealFaction) {
      tacticalScore += 55;
    } else if (def.faction === '聚义') {
      tacticalScore += 22;
    } else if (isFactionCounter(enemyDom, def.faction, config)) {
      tacticalScore -= 48;
    }
    // 单体/破甲/高伤技能在推高难单核时略占优
    if (def.id === 'hero-02' || def.id === 'hero-14' || def.id === 'hero-06') {
      tacticalScore += 6;
    }

    if (tacticalScore > bestScore) {
      bestScore = tacticalScore;
      bestCandidateId = id;
    }
  }

  if (bestCandidateId === activeCoreId) {
    return { nextState: state, switched: false, chosenCoreId: activeCoreId };
  }

  // 若目标克制核在备战席：直接无损换上阵（继承等级、阶数与全部神兵）
  if (!state.lineup.includes(bestCandidateId)) {
    const rep = replaceLineupHero(state, bestCandidateId, activeCoreId, {
      swapEquip: true,
    });
    if (rep.ok) {
      const arranged = autoArrangeLineupState(rep.nextState, heroes);
      return {
        nextState: arranged.ok ? arranged.nextState : rep.nextState,
        switched: true,
        chosenCoreId: bestCandidateId,
      };
    }
  }

  return { nextState: state, switched: false, chosenCoreId: activeCoreId };
}

function ensureFullLineup(state: PlayerState): PlayerState {
  let cur = state;
  if (cur.lineup.length < 5) {
    const candidates = [
      ...COUNTER_CORE_POOL,
      ...PREFERRED_SUPPORTS,
      ...Object.keys(cur.roster),
    ];
    for (const id of candidates) {
      if (cur.lineup.length >= 5) break;
      if (!cur.roster[id] || cur.lineup.includes(id)) continue;
      const r = toggleLineup(cur, id);
      if (r.ok) cur = r.nextState;
    }
    const arranged = autoArrangeLineupState(cur, heroes);
    if (arranged.ok) cur = arranged.nextState;
  }
  return cur;
}

/** 5A 单核优先 + 后期多阵营克制副核协同养成策略 */
function investSingleCore(state: PlayerState): PlayerState {
  let cur = ensureFullLineup(state);
  const coreId = getActiveCoreId(cur);

  // 1) 主核 + 所有已拥有克制副核优先升星（随时保证备战克制副核星级跟得上）
  for (const id of [coreId, ...COUNTER_CORE_POOL]) {
    if (!cur.roster[id]) continue;
    for (let i = 0; i < 20; i += 1) {
      const r = starUpHero(cur, id, config);
      if (!r.ok) break;
      cur = r.nextState;
    }
  }

  // 2) 工具人升至 Lv.10 + 1阶（解锁先声夺人 50/70 怒 + 忠义遗志）
  const coreEntry = cur.roster[coreId];
  if (coreEntry && coreEntry.level >= 20) {
    for (const id of cur.lineup) {
      if (id === coreId) continue;
      const e = cur.roster[id];
      if (!e) continue;
      if (e.level < 10 && cur.silver > 5000) {
        const up = levelUpHeroBatch(cur, id, 10 - e.level, config);
        if (up.ok) cur = up.nextState;
      }
      if (
        (cur.roster[id]?.ascend ?? 0) === 0 &&
        (cur.roster[id]?.level ?? 1) >= 10 &&
        cur.tokens >= 6
      ) {
        const asc = ascendHero(cur, id, config);
        if (asc.ok) cur = asc.nextState;
      }
    }
  }

  // 3) 主核交替升满当前阶等级 + 升阶突破
  for (let guard = 0; guard < 15; guard += 1) {
    const e = cur.roster[coreId];
    if (!e) break;
    const cap = levelCapFor(e.ascend ?? 0, config);
    let progressed = false;
    if (e.level < cap) {
      const up = levelUpHeroBatch(cur, coreId, 'max', config);
      if (up.ok) {
        cur = up.nextState;
        progressed = true;
      }
    }
    const afterLv = cur.roster[coreId]!;
    const reqLv = ascendRequiredLevel(afterLv.ascend ?? 0, config);
    const ascCost = ascendCostOf(afterLv.ascend ?? 0, config);
    if (
      ascCost &&
      afterLv.level >= reqLv &&
      cur.tokens >= ascCost.tokens &&
      cur.silver >= ascCost.silver
    ) {
      const asc = ascendHero(cur, coreId, config);
      if (asc.ok) {
        cur = asc.nextState;
        progressed = true;
      }
    }
    if (!progressed) break;
  }

  // 4) 主核一键穿戴最优神兵并强化
  const eqRes = autoEquipBestForHero(cur, coreId, config, DEFAULT_EQUIPMENT);
  if (eqRes.ok) cur = eqRes.nextState;

  const coreEquip = cur.roster[coreId]?.equip;
  if (coreEquip) {
    const uids = [coreEquip.weapon, coreEquip.armor, coreEquip.mount].filter(
      (u): u is number => typeof u === 'number',
    );
    for (let round = 0; round < 30; round += 1) {
      let enhancedAny = false;
      for (const uid of uids) {
        const enh = enhanceEquip(cur, uid, config, DEFAULT_EQUIPMENT);
        if (enh.ok) {
          cur = enh.nextState;
          enhancedAny = true;
        }
      }
      if (!enhancedAny) break;
    }
  }

  // 5) 当主核突破 Lv.160+ 且资源充裕时，拉起全队 4 名副核/挂件冲击高难无尽与 300 层塔
  const afterCore = cur.roster[coreId];
  if (afterCore && afterCore.level >= 160) {
    for (const id of cur.lineup) {
      if (id === coreId) continue;
      for (let i = 0; i < 10; i += 1) {
        const sr = starUpHero(cur, id, config);
        if (!sr.ok) break;
        cur = sr.nextState;
      }
      const targetCap = Math.min(
        afterCore.level,
        levelCapFor(cur.roster[id]?.ascend ?? 0, config),
      );
      if ((cur.roster[id]?.level ?? 1) < targetCap && cur.silver > 500_000) {
        const up = levelUpHeroBatch(cur, id, 'max', config);
        if (up.ok) cur = up.nextState;
      }
      const subEntry = cur.roster[id];
      if (subEntry) {
        const reqLv = ascendRequiredLevel(subEntry.ascend ?? 0, config);
        const ascCost = ascendCostOf(subEntry.ascend ?? 0, config);
        if (
          ascCost &&
          subEntry.level >= reqLv &&
          cur.tokens >= ascCost.tokens + 30 &&
          cur.silver >= ascCost.silver
        ) {
          const asc = ascendHero(cur, id, config);
          if (asc.ok) cur = asc.nextState;
        }
      }
      const eq = autoEquipBestForHero(cur, id, config, DEFAULT_EQUIPMENT);
      if (eq.ok) cur = eq.nextState;
      if (afterCore.level >= 200 && cur.silver > 2_000_000) {
        const subEq = cur.roster[id]?.equip;
        if (subEq) {
          const suids = [subEq.weapon, subEq.armor, subEq.mount].filter(
            (u): u is number => typeof u === 'number',
          );
          for (let r = 0; r < 15; r += 1) {
            let enhAny = false;
            for (const uid of suids) {
              if (cur.silver < 2_000_000) break;
              const enh = enhanceEquip(cur, uid, config, DEFAULT_EQUIPMENT);
              if (enh.ok) {
                cur = enh.nextState;
                enhAny = true;
              }
            }
            if (!enhAny) break;
          }
        }
      }
    }
  } else {
    for (const id of cur.lineup) {
      if (id === coreId) continue;
      const r = starUpHero(cur, id, config);
      if (r.ok) cur = r.nextState;
    }
  }

  return cur;
}

function spendGachaAndRewards(
  state: PlayerState,
  rng: () => number,
  now: number,
): PlayerState {
  let cur = rotateSmartWishlist(state);

  // 1) 领取全部图鉴首录与里程碑奖励（反哺天书符与全局属性）
  const codex = claimAllCodexRewards(cur, heroes);
  if (codex.ok) cur = codex.nextState;

  // 2) 天书符十连 / 单抽（传入 now 计入寻访周积分）
  while ((cur.talismans ?? 0) >= 10) {
    cur = rotateSmartWishlist(cur);
    const r = pullGacha(cur, 10, rng, config, heroes, now);
    if (!r.ok) break;
    cur = r.nextState;
  }
  while ((cur.talismans ?? 0) >= 1 && cur.gacha.totalPulls >= 10) {
    cur = rotateSmartWishlist(cur);
    const r = pullGacha(cur, 1, rng, config, heroes, now);
    if (!r.ok) break;
    cur = r.nextState;
  }

  // 3) 喽啰 40 换 1 当前主心愿未满 20★ 的克制核本体碎片
  while (cur.minions >= MINION_COST_PICK) {
    cur = rotateSmartWishlist(cur);
    const targetHeroId = cur.gacha.wishlist?.[0] ?? getActiveCoreId(cur);
    const ex = exchangeMinionsPick(cur, targetHeroId, heroes);
    if (!ex.ok) break;
    cur = ex.nextState;
  }

  // 4) 抽到新将后再领一次图鉴
  const codex2 = claimAllCodexRewards(cur, heroes);
  if (codex2.ok) cur = codex2.nextState;

  return rotateSmartWishlist(cur);
}

function openAllChests(
  state: PlayerState,
  rng: () => number,
  now: number,
): { nextState: PlayerState; opened: number } {
  let cur = state;
  let opened = 0;
  for (let pass = 0; pass < 6; pass += 1) {
    const bag = normalizeChestBag(cur.chests);
    if (totalChestCount(bag) === 0) break;
    for (const tier of CHEST_TIERS) {
      const cnt = bag[tier];
      if (cnt > 0) {
        const res = openChestAction(
          cur,
          tier,
          'all',
          rng,
          config,
          heroes,
          DEFAULT_EQUIPMENT,
          now,
        );
        if (res.ok && res.outcome) {
          cur = res.nextState;
          opened += res.outcome.openedCount;
        }
      }
    }
  }
  return { nextState: cur, opened };
}

function claimP2EventsAndTokenSink(
  state: PlayerState,
  now: number,
): {
  nextState: PlayerState;
  weeklyClaimedDelta: number;
  tokenBoughtDelta: number;
} {
  let cur = state;
  let weeklyClaimedDelta = 0;
  let tokenBoughtDelta = 0;

  // 1) 7 日聚义大礼
  for (const t of EVENTS_CONFIG.sevenDayTasks) {
    const res = claimSevenDayTask(cur, t.id, now, heroes, DEFAULT_EQUIPMENT);
    if (res.ok) cur = res.nextState;
  }

  // 2) 军令兑换坊出口：全队均完成升阶或预留足够全队升阶军令后，把溢出结余军令兑换为玉匣/金箱/天书符
  const allLineupMaxAsc = cur.lineup.every(
    (id) => (cur.roster[id]?.ascend ?? 0) >= config.ascendMax,
  );
  const reserveTokens = allLineupMaxAsc ? 40 : 450;
  const priorityOffers = [
    'tok-jade-chest',
    'tok-gold-chest',
    'tok-talismans',
    'tok-silver-chest',
  ];
  for (const offerId of priorityOffers) {
    for (let k = 0; k < 10; k += 1) {
      if (cur.tokens <= reserveTokens) break;
      const buy = buyTokenExchangeOffer(cur, offerId, now);
      if (!buy.ok) break;
      cur = buy.nextState;
      tokenBoughtDelta += 1;
    }
  }

  // 3) 3 周循环庆典里程碑
  const weeklyInfo = getWeeklyEventInfo(now);
  for (const ms of weeklyInfo.theme.milestones) {
    const res = claimWeeklyMilestone(cur, ms.id, now, heroes, DEFAULT_EQUIPMENT);
    if (res.ok) {
      cur = res.nextState;
      weeklyClaimedDelta += 1;
    }
  }

  return { nextState: cur, weeklyClaimedDelta, tokenBoughtDelta };
}

function pushMainStages(
  state: PlayerState,
  rng: () => number,
  maxSteps = 30,
): { nextState: PlayerState; switches: number } {
  let cur = state;
  let losses = 0;
  let switches = 0;
  for (let i = 0; i < maxSteps; i += 1) {
    const nextStageId = cur.maxStage + 1;
    const stageDef = getStage(nextStageId, stages, heroes);
    const enemyIds = stageDef.enemies.map((e) => e.heroId);

    // 战前克制检测：若被本关主流阵营克制，或首战受挫，自动切入克制副核破关
    const adapted = adaptLineupForEnemies(cur, enemyIds, losses >= 1);
    if (adapted.switched) {
      cur = adapted.nextState;
      switches += 1;
    }

    const res = challengeStage(
      cur,
      nextStageId,
      rng,
      config,
      heroes,
      stages,
      DEFAULT_EQUIPMENT,
      rng,
    );
    cur = res.nextState;
    if (res.result.winner === 'ally') {
      losses = 0;
    } else {
      losses += 1;
      if (losses >= 3) break;
    }
  }
  return { nextState: cur, switches };
}

function pushTowerFloors(
  state: PlayerState,
  rng: () => number,
  maxFloors = 35,
): { nextState: PlayerState; switches: number } {
  let cur = state;
  let switches = 0;
  if (cur.maxStage < TOWER_UNLOCK_STAGE || (cur.towerMaxFloor ?? 0) >= TOWER_MAX_FLOOR) {
    return { nextState: cur, switches };
  }

  let stuck = 0;
  let progressed = 0;
  while (progressed < maxFloors && (cur.towerMaxFloor ?? 0) < TOWER_MAX_FLOOR) {
    const nextFloor = (cur.towerMaxFloor ?? 0) + 1;
    const floorDef = getTowerFloor(nextFloor, heroes);
    const enemyIds = floorDef.enemies.map((e) => e.heroId);

    const adapted = adaptLineupForEnemies(cur, enemyIds, stuck >= 1);
    if (adapted.switched) {
      cur = adapted.nextState;
      switches += 1;
    }

    // 顺风层直接连爬，遇阻则逐层切克制核重试
    if (stuck === 0) {
      const climb = autoClimbTower(cur, 10, rng, config, heroes, DEFAULT_EQUIPMENT);
      cur = climb.nextState;
      if (climb.floorsCleared > 0) {
        progressed += climb.floorsCleared;
        continue;
      }
      stuck += 1;
    } else {
      const res = challengeTowerFloor(cur, nextFloor, rng, config, heroes, DEFAULT_EQUIPMENT);
      cur = res.nextState;
      if (res.result.winner === 'ally') {
        progressed += 1;
        stuck = 0;
      } else {
        stuck += 1;
        if (stuck >= 3) break;
      }
    }
  }
  return { nextState: cur, switches };
}

/**
 * 运行 D1 ~ D30 全闭环数值模拟（108 好汉全可玩 + 20★/12阶/Lv.240 + 5A/6A + 无尽主线 + 300层塔 + 5级宝箱 + P2活动/克制/小羁绊/奇遇 + 克制换核 AI）
 */
export function runFullCurveSim(days = 30, seed = 20261231): FullCurveSimResult {
  const tStart = performance.now();
  const rng = mulberry32(seed);
  let now = new Date(2026, 11, 1, 9, 0, 0).getTime();

  let state = syncStateEconomy(
    createNewGame(now, undefined, 1, { mode: 'normal', faction: '步战' }),
    now,
    rng,
  );
  // 初始化即设定覆盖五阵营克制闭环的 5 格心愿单
  state = rotateSmartWishlist(state);

  let totalChestsOpened = 0;
  let weeklyMilestonesClaimed = 0;
  let tokenExchangesBought = 0;
  let encountersResolved = 0;
  let counterSwitches = 0;
  const snapshots: DaySnapshot[] = [];

  for (let day = 1; day <= days; day += 1) {
    state = syncStateEconomy(state, now, rng);

    if (day > 1) {
      const morningIdle = collectIdle(state, now, rng, config);
      state = claimPendingIdle(morningIdle.nextState, now, config).nextState;
    }

    const q = claimQuickIdle(state, now, config);
    if (q.ok) state = q.nextState;

    const sal = claimTowerDailySalary(state, now);
    if (sal.ok) state = sal.nextState;

    for (let wave = 0; wave < 3; wave += 1) {
      const o = openAllChests(state, rng, now);
      state = o.nextState;
      totalChestsOpened += o.opened;

      state = spendGachaAndRewards(state, rng, now);
      state = investSingleCore(state);

      const ev = claimP2EventsAndTokenSink(state, now);
      state = ev.nextState;
      weeklyMilestonesClaimed += ev.weeklyClaimedDelta;
      tokenExchangesBought += ev.tokenBoughtDelta;

      state = investSingleCore(state);
      const mp = pushMainStages(state, rng, 25);
      state = mp.nextState;
      counterSwitches += mp.switches;

      const tp = pushTowerFloors(state, rng, 35);
      state = tp.nextState;
      counterSwitches += tp.switches;
    }

    // 生辰纲每日 3 次劫镖（对阵前锋杨志为马军，自动适配水军/高伤核）
    for (let c = 0; c < DEFAULT_ECONOMY_CONFIG.convoy.dailyLimit; c += 1) {
      const conv = runConvoyChallenge(state, now, rng, config, heroes, DEFAULT_EQUIPMENT);
      if (!conv.ok) break;
      state = conv.nextState;
    }

    for (const task of DEFAULT_ECONOMY_CONFIG.dailyTasks) {
      const ct = claimDailyTask(state, task.id, now);
      if (ct.ok) state = ct.nextState;
    }
    for (const ms of DEFAULT_ECONOMY_CONFIG.dailyMilestones) {
      const cm = claimDailyMilestone(state, ms.id, now);
      if (cm.ok) state = cm.nextState;
    }

    now += 8 * 3600 * 1000;
    const eveIdle = collectIdle(state, now, rng, config);
    state = claimPendingIdle(eveIdle.nextState, now, config).nextState;

    const enc = checkEncounterTrigger(state, now, rng);
    if (enc.triggered) {
      const resEnc = resolveEncounterAction(enc.nextState, day % 2 === 0 ? 0 : 1, now, config);
      if (resEnc.ok) {
        state = resEnc.nextState;
        encountersResolved += 1;
      }
    }

    const o2 = openAllChests(state, rng, now);
    state = o2.nextState;
    totalChestsOpened += o2.opened;
    state = spendGachaAndRewards(state, rng, now);
    const ev2 = claimP2EventsAndTokenSink(state, now);
    state = ev2.nextState;
    weeklyMilestonesClaimed += ev2.weeklyClaimedDelta;
    tokenExchangesBought += ev2.tokenBoughtDelta;
    state = investSingleCore(state);

    const mp2 = pushMainStages(state, rng, 20);
    state = mp2.nextState;
    counterSwitches += mp2.switches;

    const tp2 = pushTowerFloors(state, rng, 25);
    state = tp2.nextState;
    counterSwitches += tp2.switches;

    const activeCoreId = getActiveCoreId(state);
    const core = state.roster[activeCoreId]!;
    const coreDef = heroMap.get(activeCoreId);
    const realm = getStarRealmMeta(core.star, config.starMax);
    snapshots.push({
      day,
      maxStage: state.maxStage,
      towerFloor: state.towerMaxFloor ?? 0,
      coreHeroName: coreDef?.name ?? activeCoreId,
      coreLevel: core.level,
      coreStar: core.star,
      coreRealm: realm.shortName,
      coreAscend: core.ascend ?? 0,
      teamPower: teamPower(state, config, heroes, DEFAULT_EQUIPMENT),
      totalPulls: state.gacha.totalPulls,
      chestsOpened: totalChestsOpened,
      chestRound: state.chestRound ?? 1,
      convoyBestDmg: state.economy?.convoyBestDamage ?? 0,
      silver: state.silver,
      tokens: state.tokens,
      talismans: state.talismans ?? 0,
    });

    now += 16 * 3600 * 1000;
  }

  const maxed20StarCount = Object.values(state.roster).filter(
    (e) => e.star >= config.starMax,
  ).length;

  return {
    snapshots,
    elapsedMs: performance.now() - tStart,
    sevenDayClaimedCount: state.sevenDayClaimed?.length ?? 0,
    weeklyMilestonesClaimed,
    tokenExchangesBought,
    encountersResolved,
    counterSwitches,
    maxed20StarCount,
  };
}

function formatNum(n: number): string {
  if (n >= 1e8) return `${(n / 1e8).toFixed(2)}亿`;
  if (n >= 1e4) return `${(n / 1e4).toFixed(1)}万`;
  return n.toLocaleString();
}

const isDirectRun =
  typeof process !== 'undefined' &&
  process.argv[1] &&
  process.argv[1].replace(/\\/g, '/').endsWith('scripts/balanceSim.ts');

if (isDirectRun) {
  const res = runFullCurveSim(30, 20261231);
  const checkpoints = new Set([1, 3, 7, 14, 21, 30]);
  console.log('\n=== 《水浒·聚义堂》P2 补完全闭环数值模拟（108全将 + 五阵营智能克制换核 AI） ===');
  console.log(
    '天数 | 主线关 | 试炼塔 | 当前主核练度(将/级/星/境/阶) | 队伍战力 | 累计抽数 | 开箱/轮 | 生辰最高伤',
  );
  console.log('-'.repeat(102));
  for (const s of res.snapshots) {
    if (!checkpoints.has(s.day)) continue;
    console.log(
      `D${String(s.day).padStart(2, '0')}  | ` +
        `S${String(s.maxStage).padStart(3, ' ')}   | ` +
        `F${String(s.towerFloor).padStart(3, ' ')}   | ` +
        `${s.coreHeroName.padEnd(3, '　')} Lv.${String(s.coreLevel).padStart(3, ' ')} ${String(s.coreStar).padStart(2, ' ')}★(${s.coreRealm}) ${String(s.coreAscend).padStart(2, ' ')}阶 | ` +
        `${formatNum(s.teamPower).padStart(8, ' ')} | ` +
        `${String(s.totalPulls).padStart(6, ' ')}抽 | ` +
        `${String(s.chestsOpened).padStart(4, ' ')}/R${s.chestRound} | ` +
        `${formatNum(s.convoyBestDmg)}`,
    );
  }
  const d30 = res.snapshots[res.snapshots.length - 1];
  console.log('-'.repeat(102));
  console.log(
    `模拟耗时 ${res.elapsedMs.toFixed(0)}ms | D30 剩余资源：银两 ${formatNum(d30.silver)} / 军令 ${d30.tokens} / 天书符 ${d30.talismans}`,
  );
  console.log(
    `P2 活动与克制 AI：7日领 ${res.sevenDayClaimedCount}/21 | 周里程碑 ${res.weeklyMilestonesClaimed} 次 | 军令兑换 ${res.tokenExchangesBought} 次 | 奇遇 ${res.encountersResolved} 次 | 克制换核 ${res.counterSwitches} 次 | 20★满星将 ${res.maxed20StarCount} 位\n`,
  );
}
