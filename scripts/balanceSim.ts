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
import { TOWER_MAX_FLOOR, TOWER_UNLOCK_STAGE } from '../src/engine/tower.ts';
import type { GameConfig, HeroDef, StageDef } from '../src/engine/types.ts';
import {
  ascendCostOf,
  ascendHero,
  ascendRequiredLevel,
  autoArrangeLineupState,
  autoClimbTower,
  autoEquipBestForHero,
  buyTokenExchangeOffer,
  challengeStage,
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
  resolveEncounterAction,
  runConvoyChallenge,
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
}

const CORE_HERO_ID = 'hero-14'; // 武松（步战单核主 C）
const PREFERRED_SUPPORTS = ['hero-40', 'hero-44', 'hero-37', 'hero-47', 'hero-01', 'hero-03'];

function ensureFullLineup(state: PlayerState): PlayerState {
  let cur = state;
  if (cur.lineup.length < 5) {
    // 优先补齐优质控制/增伤/治疗挂件，再补任意已拥有好汉
    const candidates = [
      ...PREFERRED_SUPPORTS,
      ...Object.keys(cur.roster).filter((id) => !PREFERRED_SUPPORTS.includes(id)),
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

/** 5A 单核养成策略：全力倾注主 C（升星 → 突破 → 升级 → 穿装与强装），4 名挂件拉至 Lv.10 1阶解锁先声夺人与忠义遗志 */
function investSingleCore(state: PlayerState): PlayerState {
  let cur = ensureFullLineup(state);

  // 1) 主 C 升星（优先把同名碎片变现为星级倍率与星境词条）
  for (let i = 0; i < 20; i += 1) {
    const r = starUpHero(cur, CORE_HERO_ID, config);
    if (!r.ok) break;
    cur = r.nextState;
  }

  // 2) 工具人升至 Lv.10 + 1阶（仅当银两充裕且主 C 已经起飞时，解锁开局 50/70 怒与忠义遗志）
  const coreEntry = cur.roster[CORE_HERO_ID];
  if (coreEntry && coreEntry.level >= 20) {
    for (const id of cur.lineup) {
      if (id === CORE_HERO_ID) continue;
      const e = cur.roster[id];
      if (!e) continue;
      if (e.level < 10 && cur.silver > 5000) {
        const up = levelUpHeroBatch(cur, id, 10 - e.level, config);
        if (up.ok) cur = up.nextState;
      }
      if ((cur.roster[id]?.ascend ?? 0) === 0 && (cur.roster[id]?.level ?? 1) >= 10 && cur.tokens >= 6) {
        const asc = ascendHero(cur, id, config);
        if (asc.ok) cur = asc.nextState;
      }
    }
  }

  // 3) 主 C 交替升满当前阶等级 + 升阶突破
  for (let guard = 0; guard < 15; guard += 1) {
    const e = cur.roster[CORE_HERO_ID];
    if (!e) break;
    const cap = levelCapFor(e.ascend ?? 0, config);
    let progressed = false;
    if (e.level < cap) {
      const up = levelUpHeroBatch(cur, CORE_HERO_ID, 'max', config);
      if (up.ok) {
        cur = up.nextState;
        progressed = true;
      }
    }
    const afterLv = cur.roster[CORE_HERO_ID]!;
    const reqLv = ascendRequiredLevel(afterLv.ascend ?? 0, config);
    const ascCost = ascendCostOf(afterLv.ascend ?? 0, config);
    if (
      ascCost &&
      afterLv.level >= reqLv &&
      cur.tokens >= ascCost.tokens &&
      cur.silver >= ascCost.silver
    ) {
      const asc = ascendHero(cur, CORE_HERO_ID, config);
      if (asc.ok) {
        cur = asc.nextState;
        progressed = true;
      }
    }
    if (!progressed) break;
  }

  // 4) 主 C 一键穿戴最优神兵，并用余钱强化主 C 3 件装备（留少量银两缓冲）
  const eqRes = autoEquipBestForHero(cur, CORE_HERO_ID, config, DEFAULT_EQUIPMENT);
  if (eqRes.ok) cur = eqRes.nextState;

  const coreEquip = cur.roster[CORE_HERO_ID]?.equip;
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

  // 5) 当主 C 突破 Lv.160+ 且资源充裕时，同步培养 2 号副核与全队挂件冲击高塔 300 层！
  const afterCore = cur.roster[CORE_HERO_ID];
  if (afterCore && afterCore.level >= 160) {
    for (const id of cur.lineup) {
      if (id === CORE_HERO_ID) continue;
      for (let i = 0; i < 10; i += 1) {
        const sr = starUpHero(cur, id, config);
        if (!sr.ok) break;
        cur = sr.nextState;
      }
      const targetCap = Math.min(afterCore.level, levelCapFor(cur.roster[id]?.ascend ?? 0, config));
      if ((cur.roster[id]?.level ?? 1) < targetCap && cur.silver > 500_000) {
        const up = levelUpHeroBatch(cur, id, 'max', config);
        if (up.ok) cur = up.nextState;
      }
      const subEntry = cur.roster[id];
      if (subEntry) {
        const reqLv = ascendRequiredLevel(subEntry.ascend ?? 0, config);
        const ascCost = ascendCostOf(subEntry.ascend ?? 0, config);
        if (ascCost && subEntry.level >= reqLv && cur.tokens >= ascCost.tokens + 30 && cur.silver >= ascCost.silver) {
          const asc = ascendHero(cur, id, config);
          if (asc.ok) cur = asc.nextState;
        }
      }
      const eq = autoEquipBestForHero(cur, id, config, DEFAULT_EQUIPMENT);
      if (eq.ok) cur = eq.nextState;
    }
  } else {
    for (const id of cur.lineup) {
      if (id === CORE_HERO_ID) continue;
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
  let cur = state;

  // 1) 领取全部图鉴首录与里程碑奖励（反哺天书符与全局属性）
  const codex = claimAllCodexRewards(cur, heroes);
  if (codex.ok) cur = codex.nextState;

  // 2) 天书符十连 / 单抽（传入 now 计入寻访周积分）
  while ((cur.talismans ?? 0) >= 10) {
    const r = pullGacha(cur, 10, rng, config, heroes, now);
    if (!r.ok) break;
    cur = r.nextState;
  }
  while ((cur.talismans ?? 0) >= 1 && cur.gacha.totalPulls >= 10) {
    const r = pullGacha(cur, 1, rng, config, heroes, now);
    if (!r.ok) break;
    cur = r.nextState;
  }

  // 3) 喽啰 40 换 1 主 C 本体碎片
  while (cur.minions >= MINION_COST_PICK) {
    const ex = exchangeMinionsPick(cur, CORE_HERO_ID, heroes);
    if (!ex.ok) break;
    cur = ex.nextState;
  }

  // 4) 抽到新将后再领一次图鉴
  const codex2 = claimAllCodexRewards(cur, heroes);
  if (codex2.ok) cur = codex2.nextState;

  return cur;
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

  // 1) 7 日聚义大礼：领取所有已解锁且达标任务
  for (const t of EVENTS_CONFIG.sevenDayTasks) {
    const res = claimSevenDayTask(cur, t.id, now, heroes, DEFAULT_EQUIPMENT);
    if (res.ok) cur = res.nextState;
  }

  // 2) 军令兑换坊出口：全队均完成升阶或预留足够全队升阶军令后，再把溢出结余军令兑换为玉匣/金箱/天书符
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

  // 3) 3 周循环庆典：领取当周已达标里程碑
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

function pushMainStages(state: PlayerState, rng: () => number, maxSteps = 30): PlayerState {
  let cur = state;
  let losses = 0;
  for (let i = 0; i < maxSteps; i += 1) {
    const nextStageId = cur.maxStage + 1;
    const res = challengeStage(cur, nextStageId, rng, config, heroes, stages, DEFAULT_EQUIPMENT, rng);
    cur = res.nextState;
    if (res.result.winner === 'ally') {
      losses = 0;
    } else {
      losses += 1;
      if (losses >= 3) break;
    }
  }
  return cur;
}

/**
 * 运行 D1 ~ D30 全闭环数值模拟（20★ 六大星境 + 12阶/Lv.240 + 5A 单核 + 6A 天书符 + 无尽主线 + 300层塔 + 5级宝箱 + 10档生辰纲）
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
  let totalChestsOpened = 0;
  let weeklyMilestonesClaimed = 0;
  let tokenExchangesBought = 0;
  let encountersResolved = 0;
  const snapshots: DaySnapshot[] = [];

  for (let day = 1; day <= days; day += 1) {
    state = syncStateEconomy(state, now, rng);

    // 早间：若非第 1 天，先收隔夜 8 小时满载挂机（必爆 1 银箱 + 16 木匣）
    if (day > 1) {
      const morningIdle = collectIdle(state, now, rng, config);
      state = claimPendingIdle(morningIdle.nextState, now, config).nextState;
    }

    // 每日免费 2 小时急行军（+4 木匣）
    const q = claimQuickIdle(state, now, config);
    if (q.ok) state = q.nextState;

    // 每日镇塔俸禄
    const sal = claimTowerDailySalary(state, now);
    if (sal.ok) state = sal.nextState;

    // 循环：开箱 → 抽卡/换将/图鉴 → 7日/周活动/军令兑换 → 单核养成 → 推主线 → 爬塔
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
      state = pushMainStages(state, rng, 25);

      if (state.maxStage >= TOWER_UNLOCK_STAGE && (state.towerMaxFloor ?? 0) < TOWER_MAX_FLOOR) {
        let towerStuck = 0;
        for (let k = 0; k < 5; k += 1) {
          const climb = autoClimbTower(state, 15, rng, config, heroes, DEFAULT_EQUIPMENT);
          state = climb.nextState;
          if (!climb.ok) {
            towerStuck += 1;
            if (towerStuck >= 3) break; // 无体力无限重试，允许重试赌控场破关
          } else {
            towerStuck = 0;
          }
        }
      }
    }

    // 生辰纲每日 3 次劫镖（吃满高档银两/军令/天书符/宝箱）
    for (let c = 0; c < DEFAULT_ECONOMY_CONFIG.convoy.dailyLimit; c += 1) {
      const conv = runConvoyChallenge(state, now, rng, config, heroes, DEFAULT_EQUIPMENT);
      if (!conv.ok) break;
      state = conv.nextState;
    }

    // 领取已完成日课 + 里程碑（含每日 +3 天书符）
    for (const task of DEFAULT_ECONOMY_CONFIG.dailyTasks) {
      const ct = claimDailyTask(state, task.id, now);
      if (ct.ok) state = ct.nextState;
    }
    for (const ms of DEFAULT_ECONOMY_CONFIG.dailyMilestones) {
      const cm = claimDailyMilestone(state, ms.id, now);
      if (cm.ok) state = cm.nextState;
    }

    // 晚间再收 1 次 8 小时白班挂机 + 江湖奇遇被动检测 + 收尾开箱养成推进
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
    state = pushMainStages(state, rng, 20);
    if (state.maxStage >= TOWER_UNLOCK_STAGE && (state.towerMaxFloor ?? 0) < TOWER_MAX_FLOOR) {
      const climb = autoClimbTower(state, 15, rng, config, heroes, DEFAULT_EQUIPMENT);
      state = climb.nextState;
    }

    const core = state.roster[CORE_HERO_ID]!;
    const realm = getStarRealmMeta(core.star, config.starMax);
    snapshots.push({
      day,
      maxStage: state.maxStage,
      towerFloor: state.towerMaxFloor ?? 0,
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

    // 推进至次日早间（间隔 16 小时，次日早间收菜受 8h 封顶保护）
    now += 16 * 3600 * 1000;
  }

  return {
    snapshots,
    elapsedMs: performance.now() - tStart,
    sevenDayClaimedCount: state.sevenDayClaimed?.length ?? 0,
    weeklyMilestonesClaimed,
    tokenExchangesBought,
    encountersResolved,
  };
}

function formatNum(n: number): string {
  if (n >= 1e8) return `${(n / 1e8).toFixed(2)}亿`;
  if (n >= 1e4) return `${(n / 1e4).toFixed(1)}万`;
  return n.toLocaleString();
}

// CLI 直接执行 `npm run sim`
const isDirectRun =
  typeof process !== 'undefined' &&
  process.argv[1] &&
  process.argv[1].replace(/\\/g, '/').endsWith('scripts/balanceSim.ts');

if (isDirectRun) {
  const res = runFullCurveSim(30, 20261231);
  const checkpoints = new Set([1, 3, 7, 14, 21, 30]);
  console.log('\n=== 《水浒·聚义堂》P2 全闭环数值模拟（20★/12阶/60好汉 + 7日礼/3周活动/军令兑换/阵营克制/小羁绊/奇遇） ===');
  console.log(
    '天数 | 主线关 | 试炼塔 | 主C练度(级/星/境/阶) | 队伍战力 | 累计抽数 | 开箱/轮 | 生辰最高伤',
  );
  console.log('-'.repeat(92));
  for (const s of res.snapshots) {
    if (!checkpoints.has(s.day)) continue;
    console.log(
      `D${String(s.day).padStart(2, '0')}  | ` +
        `S${String(s.maxStage).padStart(3, ' ')}   | ` +
        `F${String(s.towerFloor).padStart(3, ' ')}   | ` +
        `Lv.${String(s.coreLevel).padStart(3, ' ')} ${String(s.coreStar).padStart(2, ' ')}★(${s.coreRealm}) ${String(s.coreAscend).padStart(2, ' ')}阶 | ` +
        `${formatNum(s.teamPower).padStart(8, ' ')} | ` +
        `${String(s.totalPulls).padStart(6, ' ')}抽 | ` +
        `${String(s.chestsOpened).padStart(4, ' ')}/R${s.chestRound} | ` +
        `${formatNum(s.convoyBestDmg)}`,
    );
  }
  const d30 = res.snapshots[res.snapshots.length - 1];
  console.log('-'.repeat(92));
  console.log(
    `模拟耗时 ${res.elapsedMs.toFixed(0)}ms | D30 剩余资源：银两 ${formatNum(d30.silver)} / 军令 ${d30.tokens} / 天书符 ${d30.talismans}`,
  );
  console.log(
    `P2 活动指标：7日任务领 ${res.sevenDayClaimedCount}/21 项 | 周庆典里程碑 ${res.weeklyMilestonesClaimed} 次 | 军令兑换 ${res.tokenExchangesBought} 次 | 奇遇处理 ${res.encountersResolved} 次\n`,
  );
}
