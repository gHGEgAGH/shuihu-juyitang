import test from 'node:test';
import assert from 'node:assert/strict';
import configRaw from '../src/data/config.json' with { type: 'json' };
import heroesRaw from '../src/data/heroes.json' with { type: 'json' };
import stagesRaw from '../src/data/stages.json' with { type: 'json' };
import { calcPower, firstClearSilverReward, idleRatePerMin, levelStats } from '../src/engine/progress.ts';
import type { GameConfig, HeroDef, StageDef } from '../src/engine/types.ts';
import {
  challengeStage,
  claimDailyMilestone,
  claimPendingIdle,
  collectIdle,
  createNewGame,
  INITIAL_SILVER,
  levelUpCost,
  levelUpHero,
  pendingIdleAmount,
  pullGacha,
  settleOffline,
  STARTER_HERO_IDS,
  starUpHero,
  syncStateEconomy,
  teamPower,
  toggleLineup,
} from '../src/state/gameState.ts';
import { load, reset, save, SAVE_KEY, type StorageLike } from '../src/state/storage.ts';
import { heroAuraTier, isHoloStar } from '../src/ui/heroAura.ts';

const config = configRaw as GameConfig;
const heroes = heroesRaw as HeroDef[];
const stages = stagesRaw as StageDef[];

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function createMemoryStorage(): StorageLike & { store: Map<string, string> } {
  const store = new Map<string, string>();
  return {
    store,
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
    removeItem(key: string) {
      store.delete(key);
    },
  };
}

test('createNewGame initializes INITIAL_SILVER silver, 10 talismans, 3 starter heroes (3B), stage 0, and gacha counters', () => {
  const now = 1_700_000_000_000;
  const state = createNewGame(now);

  assert.equal(state.version, 1);
  assert.equal(state.silver, INITIAL_SILVER);
  assert.equal(state.talismans, 10);
  assert.equal(state.maxStage, 0);
  assert.deepEqual(state.lineup, ['hero-14', 'hero-40', 'hero-44']);
  assert.equal(Object.keys(state.roster).length, 3);
  for (const id of STARTER_HERO_IDS) {
    assert.deepEqual(state.roster[id], {
      level: 1,
      star: 1,
      duplicates: 0,
      ascend: 0,
      equip: { weapon: null, armor: null, mount: null },
    });
  }
  assert.equal(state.gacha.pityCount, 0);
  assert.equal(state.gacha.totalPulls, 0);
  assert.equal(state.gacha.wishlist?.length, 5);
  assert.equal(state.lastTickTs, now);
  assert.equal(state.mode, 'normal');
});

test('levelUpHero deducts round(100*1.054^(lv-1)) silver, enforces levelCap, and rejects invalid calls without deducting silver', () => {
  assert.equal(levelUpCost(1), 100);
  assert.equal(levelUpCost(15), Math.round(100 * Math.pow(1.054, 14)));

  const s0 = createNewGame(1000);
  const up1 = levelUpHero(s0, 'hero-14', config);
  assert.equal(up1.ok, true);
  assert.equal(up1.cost, 100);
  assert.equal(up1.nextState.silver, INITIAL_SILVER - 100);
  assert.equal(up1.nextState.roster['hero-14'].level, 2);
  // Original state untouched
  assert.equal(s0.silver, INITIAL_SILVER);
  assert.equal(s0.roster['hero-14'].level, 1);

  // Unknown hero -> fails without deducting silver
  const badHero = levelUpHero(up1.nextState, 'hero-999', config);
  assert.equal(badHero.ok, false);
  assert.ok(badHero.error);
  assert.equal(badHero.nextState.silver, INITIAL_SILVER - 100);

  // Insufficient silver -> fails without deducting silver
  const broke = { ...up1.nextState, silver: 10 };
  const noMoney = levelUpHero(broke, 'hero-14', config);
  assert.equal(noMoney.ok, false);
  assert.ok(noMoney.error);
  assert.equal(noMoney.nextState.silver, 10);
  assert.equal(noMoney.nextState.roster['hero-14'].level, 2);

  // Level cap -> fails without deducting silver
  const capped = {
    ...s0,
    silver: 99999999,
    roster: {
      ...s0.roster,
      'hero-14': {
        level: config.levelCap,
        star: 1,
        duplicates: 0,
        ascend: config.ascendMax,
        equip: { weapon: null, armor: null, mount: null },
      },
    },
  };
  const atCap = levelUpHero(capped, 'hero-14', config);
  assert.equal(atCap.ok, false);
  assert.ok(atCap.error);
  assert.equal(atCap.nextState.silver, 99999999);
  assert.equal(atCap.nextState.roster['hero-14'].level, config.levelCap);
});

test('starUpHero promotes hero using engine starUp and rejects missing duplicates or silver', () => {
  const s0 = createNewGame(1000);
  const failNoDup = starUpHero(s0, 'hero-14', config);
  assert.equal(failNoDup.ok, false);
  assert.ok(failNoDup.error);
  assert.equal(failNoDup.nextState.silver, INITIAL_SILVER);

  const ready = {
    ...s0,
    silver: 600,
    roster: {
      ...s0.roster,
      'hero-14': {
        level: 1,
        star: 1,
        duplicates: 2,
        ascend: 0,
        equip: { weapon: null, armor: null, mount: null },
      },
    },
  };
  const promoted = starUpHero(ready, 'hero-14', config);
  assert.equal(promoted.ok, true);
  assert.equal(promoted.nextState.silver, 100);
  assert.equal(promoted.nextState.roster['hero-14'].star, 2);
  assert.equal(promoted.nextState.roster['hero-14'].duplicates, 1);
});

test('toggleLineup supports removing, adding, unowned rejection, and 5-hero cap', () => {
  const s0 = createNewGame(1000, ['hero-13', 'hero-14', 'hero-22', 'hero-33', 'hero-36']);
  // Add an extra owned hero hero-01 not in lineup
  const withSixth = {
    ...s0,
    roster: {
      ...s0.roster,
      'hero-01': {
        level: 1,
        star: 1,
        duplicates: 0,
        ascend: 0,
        equip: { weapon: null, armor: null, mount: null },
      },
    },
  };

  // Already at 5 -> adding hero-01 returns error
  const fullErr = toggleLineup(withSixth, 'hero-01');
  assert.equal(fullErr.ok, false);
  assert.ok(fullErr.error);
  assert.equal(fullErr.nextState.lineup.length, 5);

  // Unowned hero -> error
  const unownedErr = toggleLineup(withSixth, 'hero-02');
  assert.equal(unownedErr.ok, false);
  assert.ok(unownedErr.error);

  // Remove hero-36 -> lineup becomes 4
  const removed = toggleLineup(withSixth, 'hero-36');
  assert.equal(removed.ok, true);
  assert.equal(removed.inLineup, false);
  assert.equal(removed.nextState.lineup.length, 4);
  assert.equal(removed.nextState.lineup.includes('hero-36'), false);

  // Now add hero-01 -> lineup becomes 5
  const added = toggleLineup(removed.nextState, 'hero-01');
  assert.equal(added.ok, true);
  assert.equal(added.inLineup, true);
  assert.equal(added.nextState.lineup.length, 5);
  assert.equal(added.nextState.lineup.includes('hero-01'), true);
});

test('pullGacha deducts talismans (not silver), respects 5-slot wishlist, converts duplicates, and updates pity counters', () => {
  const s0 = {
    ...createNewGame(1000),
    talismans: 15,
    firstTenDone: true,
    gacha: {
      pityCount: 0,
      totalPulls: 0,
      wishlist: ['hero-01', 'hero-02', 'hero-03', 'hero-04', 'hero-05'],
    },
  };

  // Insufficient talismans for 10-pull (5 < 10)
  const poor = { ...s0, talismans: 5 };
  const failTen = pullGacha(poor, 10, () => 0.5, config, heroes);
  assert.equal(failTen.ok, false);
  assert.ok(failTen.error);
  assert.equal(failTen.nextState.talismans, 5);
  assert.equal(failTen.nextState.silver, s0.silver);

  // Controlled single pull: roll 0.005 -> SSR; next rng 0 -> wishlist[0] = hero-01 (new hero)
  const seq1 = [0.005, 0.0];
  let idx1 = 0;
  const pullNew = pullGacha(s0, 1, () => seq1[idx1++] ?? 0.5, config, heroes);
  assert.equal(pullNew.ok, true);
  assert.equal(pullNew.silverCost, 0);
  assert.equal(pullNew.talismanCost, 1);
  assert.equal(pullNew.nextState.silver, s0.silver);
  assert.equal(pullNew.nextState.talismans, 14);
  assert.equal(pullNew.nextState.gacha.totalPulls, 1);
  assert.equal(pullNew.nextState.gacha.pityCount, 0);
  assert.equal(pullNew.items[0].hero?.id, 'hero-01');
  assert.equal(pullNew.items[0].isDuplicate, false);
  assert.deepEqual(pullNew.nextState.roster['hero-01'], {
    level: 1,
    star: 1,
    duplicates: 0,
    ascend: 0,
    equip: { weapon: null, armor: null, mount: null },
  });

  // Pull hero-01 again -> duplicates increments to 1
  const seq2 = [0.005, 0.0];
  let idx2 = 0;
  const pullDup = pullGacha(
    pullNew.nextState,
    1,
    () => seq2[idx2++] ?? 0.5,
    config,
    heroes,
  );
  assert.equal(pullDup.ok, true);
  assert.equal(pullDup.nextState.silver, s0.silver);
  assert.equal(pullDup.nextState.talismans, 13);
  assert.equal(pullDup.items[0].isDuplicate, true);
  assert.equal(pullDup.nextState.roster['hero-01'].duplicates, 1);

  // Ten-pull with worst RNG -> deducts 10 talismans, pityCount += 10, guarantees at least 1 SR hero added
  const tenRes = pullGacha(pullDup.nextState, 10, () => 0.99, config, heroes);
  assert.equal(tenRes.ok, true);
  assert.equal(tenRes.silverCost, 0);
  assert.equal(tenRes.talismanCost, 10);
  assert.equal(tenRes.nextState.silver, s0.silver);
  assert.equal(tenRes.nextState.talismans, 3);
  assert.equal(tenRes.nextState.gacha.pityCount, 10);
  assert.equal(tenRes.nextState.gacha.totalPulls, 12);
  assert.ok(tenRes.items.some((it) => it.rarity === 'SR' && it.hero !== null));
});

test('challengeStage advances maxStage on first clear, grants 0 silver/drops on repeat clear, and leaves input state unmutated', () => {
  const s0 = createNewGame(1000);
  const firstRun = challengeStage(s0, 1, mulberry32(101), config, heroes, stages);

  assert.equal(firstRun.result.winner, 'ally');
  assert.equal(firstRun.isFirstClear, true);
  const expectedS1 = firstClearSilverReward(1, false, config);
  assert.equal(firstRun.rewardSilver, expectedS1);
  assert.equal(firstRun.drop.talismans, 5);
  assert.equal(firstRun.nextState.maxStage, 1);
  assert.equal(firstRun.nextState.silver, INITIAL_SILVER + expectedS1);
  assert.equal(firstRun.nextState.talismans, s0.talismans + 5);
  // 挑战不再重置挂机计时锚点（回归：以前会被清零）
  assert.equal(firstRun.nextState.lastTickTs, s0.lastTickTs);
  // Original state must not be mutated
  assert.equal(s0.maxStage, 0);
  assert.equal(s0.silver, INITIAL_SILVER);
  assert.equal(s0.lastTickTs, 1000);

  // Repeat stage 1 -> P0-5 拍板：重复刷已通关关卡全 0 收益（0银两/0军令/0装备/0天书符）
  const repeatRun = challengeStage(
    firstRun.nextState,
    1,
    mulberry32(102),
    config,
    heroes,
    stages,
  );
  assert.equal(repeatRun.result.winner, 'ally');
  assert.equal(repeatRun.isFirstClear, false);
  assert.equal(repeatRun.rewardSilver, 0);
  assert.equal(repeatRun.drop.tokens, 0);
  assert.equal(repeatRun.drop.talismans, 0);
  assert.equal(repeatRun.drop.equip, null);
  assert.equal(repeatRun.nextState.maxStage, 1);
  assert.equal(repeatRun.nextState.silver, firstRun.nextState.silver);
  assert.equal(repeatRun.nextState.tokens, firstRun.nextState.tokens);
  assert.equal(repeatRun.nextState.talismans, firstRun.nextState.talismans);
  assert.equal(repeatRun.nextState.equipment.length, firstRun.nextState.equipment.length);
  assert.equal(repeatRun.nextState.lastTickTs, s0.lastTickTs);
});

test('challengeStage defeat grants 0 silver and does not advance maxStage', () => {
  // Put a Lv1 starter team against stage 20 boss (unlocked by setting maxStage = 19)
  const s = {
    ...createNewGame(1000),
    maxStage: 19,
  };
  const now = 8000;
  const lossRun = challengeStage(s, 20, mulberry32(2020), config, heroes, stages);

  assert.equal(lossRun.result.winner, 'enemy');
  assert.equal(lossRun.isFirstClear, false);
  assert.equal(lossRun.rewardSilver, 0);
  assert.equal(lossRun.nextState.silver, s.silver);
  assert.equal(lossRun.nextState.maxStage, 19);
  assert.equal(lossRun.nextState.lastTickTs, s.lastTickTs);
});

test('collectIdle uses stage >= 1 when maxStage=0, enforces 8h offline cap, and accrues into pendingIdle (not silver)', () => {
  const t0 = 1_700_000_000_000;
  const s0 = createNewGame(t0); // maxStage = 0 -> treated as stage 1 (4/min)

  // 12 hours elapsed -> capped at 8h (480 min); stage 1 * 4/min * 480 = 1920 silver
  const t12h = t0 + 12 * 3600 * 1000;
  const settled = collectIdle(s0, t12h, undefined, config);

  assert.equal(settled.settle.capped, true);
  assert.equal(settled.settle.effectiveMinutes, 480);
  assert.equal(settled.settle.silver, idleRatePerMin(1, config) * 480);
  // 收益进待领取池，silver 不自动增加
  assert.equal(settled.nextState.silver, INITIAL_SILVER);
  assert.equal(settled.nextState.pendingIdle, idleRatePerMin(1, config) * 480);
  assert.equal(settled.nextState.lastTickTs, t12h);

  // Higher maxStage (stage 10 -> 24/min) over 2 hours = 120 min -> 2880 silver
  const s10 = { ...s0, maxStage: 10 };
  const t2h = t0 + 2 * 3600 * 1000;
  const settled10 = collectIdle(s10, t2h, undefined, config);
  assert.equal(settled10.settle.capped, false);
  assert.equal(settled10.settle.silver, idleRatePerMin(10, config) * 120);
  assert.equal(settled10.nextState.silver, INITIAL_SILVER);
  assert.equal(settled10.nextState.pendingIdle, idleRatePerMin(10, config) * 120);
});

test('pendingIdleAmount includes live accrual and claimPendingIdle credits silver only when claimed', () => {
  const t0 = 1_700_000_000_000;
  const s0 = { ...createNewGame(t0), maxStage: 10 };

  // 0 elapsed -> 0 pending
  assert.equal(pendingIdleAmount(s0, t0, config), 0);

  // 30 min live -> 24 * 30 = 720
  const expected30m = idleRatePerMin(10, config) * 30;
  const t30m = t0 + 30 * 60 * 1000;
  assert.equal(pendingIdleAmount(s0, t30m, config), expected30m);
  // 仅仅查看不会改动存档
  assert.equal(s0.silver, INITIAL_SILVER);
  assert.equal(s0.pendingIdle, 0);

  const claimed = claimPendingIdle(s0, t30m, config);
  assert.equal(claimed.claimed, expected30m);
  assert.equal(claimed.nextState.silver, INITIAL_SILVER + expected30m);
  assert.equal(claimed.nextState.pendingIdle, 0);
  assert.equal(claimed.nextState.lastTickTs, t30m);

  // 没有可领时：claimed=0，不误动 silver/lastTickTs
  const again = claimPendingIdle(claimed.nextState, t30m, config);
  assert.equal(again.claimed, 0);
  assert.equal(again.nextState.silver, INITIAL_SILVER + expected30m);
  // 分段累积不丢小数：不足 1 两的零头留在 pendingIdle 里继续累积（1 秒 = 0.4 两）
  const tiny = claimPendingIdle(claimed.nextState, t30m + 1000, config);
  assert.equal(tiny.claimed, 0);
  assert.ok(tiny.nextState.pendingIdle > 0);
});

test('settleOffline auto-pushes stages with real battles and parks all gains into pendingIdle until claimed', () => {
  const t0 = 1_700_000_000_000;
  const s0 = createNewGame(t0);
  const t2h = t0 + 2 * 3600 * 1000;

  const { nextState, settle } = settleOffline(
    s0,
    t2h,
    mulberry32(20261226),
    config,
    heroes,
    stages,
  );

  assert.ok(settle.push, 'should have run offline auto battles');
  const push = settle.push!;
  assert.equal(push.startStage, 0);
  assert.equal(push.battles, push.wins + push.losses);
  assert.equal(push.wins, push.clearedStages.length);
  // 不跳关：新通关关卡从 maxStage+1 起连续递增
  push.clearedStages.forEach((stageId, idx) => {
    assert.equal(stageId, push.startStage + idx + 1);
  });
  assert.equal(push.endStage, push.startStage + push.clearedStages.length);
  assert.equal(nextState.maxStage, push.endStage);
  assert.equal(
    push.battleSilver,
    push.clearedStages.reduce((acc, id) => acc + firstClearSilverReward(id, id % 10 === 0, config), 0),
  );
  // 收益全部进待领取池，silver 不自动入账
  assert.equal(nextState.silver, INITIAL_SILVER);
  assert.ok(nextState.pendingIdle >= settle.silver);
  assert.ok(nextState.pendingIdle < settle.silver + 1);
  assert.equal(settle.silver, Math.floor(settle.idleSilver + settle.battleSilver));
  assert.equal(nextState.lastTickTs, t2h);

  // 点领取才入账
  const claimed = claimPendingIdle(nextState, t2h, config);
  assert.equal(claimed.claimed, Math.floor(nextState.pendingIdle));
  assert.equal(claimed.nextState.silver, INITIAL_SILVER + claimed.claimed);
});

test('teamPower sums member powers and applies faction bondBonus + hero comboBonus', () => {
  const s0 = createNewGame(1000, ['hero-13', 'hero-14', 'hero-22', 'hero-33', 'hero-36']);
  // Starter lineup is 5 步战 heroes (+20%) + 二龙山双豪 (鲁智深+武松 +6%) = +26%
  const heroMap = new Map(heroes.map((h) => [h.id, h]));
  const rawSum = s0.lineup.reduce((acc, id) => {
    const def = heroMap.get(id)!;
    return acc + calcPower(levelStats(def, 1, config, 1), config);
  }, 0);

  const powerWithBond = teamPower(s0, config, heroes);
  assert.equal(powerWithBond, Math.round(rawSum * 1.26));
  assert.ok(powerWithBond > rawSum);

  // Empty lineup yields 0
  const emptyState = { ...s0, lineup: [] };
  assert.equal(teamPower(emptyState, config, heroes), 0);
});

test('storage save/load round-trips PlayerState, validates version/JSON, handles errors, and resets', () => {
  const mem = createMemoryStorage();
  assert.equal(load(mem), null);

  const s0 = createNewGame(1_700_000_000_000);
  assert.equal(save(s0, mem), true);
  assert.ok(mem.store.has(SAVE_KEY));

  const loaded = load(mem);
  assert.deepEqual(loaded, s0);

  // Corrupted JSON -> null
  mem.setItem(SAVE_KEY, '{not-valid-json');
  assert.equal(load(mem), null);

  // Wrong schema version -> null
  mem.setItem(SAVE_KEY, JSON.stringify({ ...s0, version: 2 }));
  assert.equal(load(mem), null);

  // Reset clears saved key
  assert.equal(save(s0, mem), true);
  assert.equal(reset(mem), true);
  assert.equal(load(mem), null);

  // Throwing storage -> save/load/reset do not throw
  const brokenStorage: StorageLike = {
    getItem() {
      throw new Error('denied');
    },
    setItem() {
      throw new Error('quota exceeded');
    },
    removeItem() {
      throw new Error('denied');
    },
  };
  assert.equal(save(s0, brokenStorage), false);
  assert.equal(load(brokenStorage), null);
  assert.equal(reset(brokenStorage), false);
});


test('load() migrates legacy saves without pendingIdle/talismans/mode/wishlist/codexClaimed cleanly', () => {
  const mem = createMemoryStorage();
  const s0 = createNewGame(1_700_000_000_000);
  const legacy: Record<string, unknown> = { ...s0 };
  delete legacy.pendingIdle;
  delete legacy.talismans;
  delete legacy.mode;
  delete legacy.firstTenDone;
  delete legacy.codexClaimed;
  legacy.gacha = { pityCount: 5, totalPulls: 12 };
  mem.setItem(SAVE_KEY, JSON.stringify(legacy));

  const loaded = load(mem);
  assert.ok(loaded);
  assert.equal(loaded!.pendingIdle, 0);
  assert.equal(loaded!.talismans, 0);
  assert.equal(loaded!.mode, 'normal');
  assert.equal(loaded!.firstTenDone, false);
  assert.deepEqual(loaded!.codexClaimed, []);
  assert.deepEqual(loaded!.gacha.wishlist, []);
  assert.equal(loaded!.silver, s0.silver);

  mem.setItem(SAVE_KEY, JSON.stringify({ ...s0, pendingIdle: -5 }));
  assert.equal(load(mem), null);
  mem.setItem(SAVE_KEY, JSON.stringify({ ...s0, pendingIdle: 'oops' }));
  assert.equal(load(mem), null);
  mem.setItem(SAVE_KEY, JSON.stringify({ ...s0, talismans: -3 }));
  assert.equal(load(mem), null);
  mem.setItem(SAVE_KEY, JSON.stringify({ ...s0, mode: 'cheater' }));
  assert.equal(load(mem), null);
});

test('20★ migration preserves legacy 6★ heroes intact, maps 6★ to tier 2 (non-holo), allows 6★->7★, and daily milestones award talismans', () => {
  const mem = createMemoryStorage();
  const t0 = 1_700_000_000_000;
  const s0 = createNewGame(t0);
  const legacy6Star = {
    ...s0,
    silver: 100_000,
    roster: {
      ...s0.roster,
      'hero-14': { ...s0.roster['hero-14'], level: 60, star: 6, duplicates: 5, ascend: 5 },
    },
  };
  mem.setItem(SAVE_KEY, JSON.stringify(legacy6Star));

  const loaded = load(mem);
  assert.ok(loaded);
  assert.equal(loaded!.roster['hero-14'].star, 6);
  assert.equal(heroAuraTier(6, config), 2);
  assert.equal(isHoloStar(6, config), false);
  assert.equal(isHoloStar(20, config), true);

  // Legacy 6★ hero can seamlessly promote to 7★ under the 20★ system
  const promoted = starUpHero(loaded!, 'hero-14', config);
  assert.equal(promoted.ok, true);
  assert.equal(promoted.nextState.roster['hero-14'].star, 7);

  // Daily milestones m3 (+1) and m5 (+2) award talismans
  const econReady = syncStateEconomy(loaded!, t0);
  econReady.economy!.dailyClaimed = ['battle', 'gacha', 'levelup', 'equip', 'convoy'];
  const beforeTal = econReady.talismans;
  const m3 = claimDailyMilestone(econReady, 'm3', t0);
  assert.equal(m3.ok, true);
  assert.equal(m3.reward?.talismans, 1);
  assert.equal(m3.nextState.talismans, beforeTal + 1);
  const m5 = claimDailyMilestone(m3.nextState, 'm5', t0);
  assert.equal(m5.ok, true);
  assert.equal(m5.reward?.talismans, 2);
  assert.equal(m5.nextState.talismans, beforeTal + 3);
});
