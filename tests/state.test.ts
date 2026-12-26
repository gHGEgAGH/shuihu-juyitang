import test from 'node:test';
import assert from 'node:assert/strict';
import configRaw from '../src/data/config.json' with { type: 'json' };
import heroesRaw from '../src/data/heroes.json' with { type: 'json' };
import stagesRaw from '../src/data/stages.json' with { type: 'json' };
import { calcPower, levelStats } from '../src/engine/progress.ts';
import type { GameConfig, HeroDef, StageDef } from '../src/engine/types.ts';
import {
  challengeStage,
  collectIdle,
  createNewGame,
  INITIAL_SILVER,
  levelUpCost,
  levelUpHero,
  pullGacha,
  STARTER_HERO_IDS,
  starUpHero,
  teamPower,
  toggleLineup,
} from '../src/state/gameState.ts';
import { load, reset, save, SAVE_KEY, type StorageLike } from '../src/state/storage.ts';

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

test('createNewGame initializes INITIAL_SILVER silver, 5 starter heroes, stage 0, and gacha counters', () => {
  const now = 1_700_000_000_000;
  const state = createNewGame(now);

  assert.equal(state.version, 1);
  assert.equal(state.silver, INITIAL_SILVER);
  assert.equal(state.maxStage, 0);
  assert.deepEqual(state.lineup, ['hero-13', 'hero-14', 'hero-22', 'hero-33', 'hero-36']);
  assert.equal(Object.keys(state.roster).length, 5);
  for (const id of STARTER_HERO_IDS) {
    assert.deepEqual(state.roster[id], { level: 1, star: 1, duplicates: 0 });
  }
  assert.deepEqual(state.gacha, { pityCount: 0, totalPulls: 0 });
  assert.equal(state.lastTickTs, now);
});

test('levelUpHero deducts 20*curLevel silver, enforces levelCap, and rejects invalid calls without deducting silver', () => {
  assert.equal(levelUpCost(1), 20);
  assert.equal(levelUpCost(15), 300);

  const s0 = createNewGame(1000);
  const up1 = levelUpHero(s0, 'hero-14', config);
  assert.equal(up1.ok, true);
  assert.equal(up1.cost, 20);
  assert.equal(up1.nextState.silver, INITIAL_SILVER - 20);
  assert.equal(up1.nextState.roster['hero-14'].level, 2);
  // Original state untouched
  assert.equal(s0.silver, INITIAL_SILVER);
  assert.equal(s0.roster['hero-14'].level, 1);

  // Unknown hero -> fails without deducting silver
  const badHero = levelUpHero(up1.nextState, 'hero-999', config);
  assert.equal(badHero.ok, false);
  assert.ok(badHero.error);
  assert.equal(badHero.nextState.silver, INITIAL_SILVER - 20);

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
    silver: 99999,
    roster: {
      ...s0.roster,
      'hero-14': { level: config.levelCap, star: 1, duplicates: 0 },
    },
  };
  const atCap = levelUpHero(capped, 'hero-14', config);
  assert.equal(atCap.ok, false);
  assert.ok(atCap.error);
  assert.equal(atCap.nextState.silver, 99999);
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
      'hero-14': { level: 1, star: 1, duplicates: 2 },
    },
  };
  const promoted = starUpHero(ready, 'hero-14', config);
  assert.equal(promoted.ok, true);
  assert.equal(promoted.nextState.silver, 100);
  assert.equal(promoted.nextState.roster['hero-14'].star, 2);
  assert.equal(promoted.nextState.roster['hero-14'].duplicates, 1);
});

test('toggleLineup supports removing, adding, unowned rejection, and 5-hero cap', () => {
  const s0 = createNewGame(1000);
  // Add an extra owned hero hero-01 not in lineup
  const withSixth = {
    ...s0,
    roster: {
      ...s0.roster,
      'hero-01': { level: 1, star: 1, duplicates: 0 },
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

test('pullGacha deducts silver, adds new heroes, converts duplicates, and updates pity counters', () => {
  const s0 = createNewGame(1000);

  // Insufficient silver for 10-pull (500 < 1000)
  const poor = { ...s0, silver: 500 };
  const failTen = pullGacha(poor, 10, () => 0.5, config, heroes);
  assert.equal(failTen.ok, false);
  assert.ok(failTen.error);
  assert.equal(failTen.nextState.silver, 500);

  // Controlled single pull: roll 0.005 -> SSR; next rng 0 -> hero-01 (new hero)
  const seq1 = [0.005, 0.0];
  let idx1 = 0;
  const pullNew = pullGacha(s0, 1, () => seq1[idx1++] ?? 0.5, config, heroes);
  assert.equal(pullNew.ok, true);
  assert.equal(pullNew.silverCost, 100);
  assert.equal(pullNew.nextState.silver, INITIAL_SILVER - 100);
  assert.equal(pullNew.nextState.gacha.totalPulls, 1);
  assert.equal(pullNew.nextState.gacha.pityCount, 0);
  assert.equal(pullNew.items[0].hero?.id, 'hero-01');
  assert.equal(pullNew.items[0].isDuplicate, false);
  assert.deepEqual(pullNew.nextState.roster['hero-01'], {
    level: 1,
    star: 1,
    duplicates: 0,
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
  assert.equal(pullDup.nextState.silver, INITIAL_SILVER - 200);
  assert.equal(pullDup.items[0].isDuplicate, true);
  assert.equal(pullDup.nextState.roster['hero-01'].duplicates, 1);

  // Ten-pull with worst RNG -> deducts 1000, pityCount += 10, guarantees at least 1 SR hero added
  const rich = { ...pullDup.nextState, silver: 2000 };
  const tenRes = pullGacha(rich, 10, () => 0.99, config, heroes);
  assert.equal(tenRes.ok, true);
  assert.equal(tenRes.silverCost, 1000);
  assert.equal(tenRes.nextState.silver, 1000);
  assert.equal(tenRes.nextState.gacha.pityCount, 10);
  assert.equal(tenRes.nextState.gacha.totalPulls, 12);
  assert.ok(tenRes.items.some((it) => it.rarity === 'SR' && it.hero !== null));
});

test('challengeStage advances maxStage on first clear, grants 30x/10x rewards, and leaves input state unmutated', () => {
  const s0 = createNewGame(1000);
  const now1 = 5000;
  const firstRun = challengeStage(s0, 1, mulberry32(101), config, heroes, stages, now1);

  assert.equal(firstRun.result.winner, 'ally');
  assert.equal(firstRun.isFirstClear, true);
  assert.equal(firstRun.rewardSilver, 30);
  assert.equal(firstRun.nextState.maxStage, 1);
  assert.equal(firstRun.nextState.silver, INITIAL_SILVER + 30);
  assert.equal(firstRun.nextState.lastTickTs, now1);
  // Original state must not be mutated
  assert.equal(s0.maxStage, 0);
  assert.equal(s0.silver, INITIAL_SILVER);
  assert.equal(s0.lastTickTs, 1000);

  // Repeat stage 1 -> reward is 10 * 1 = 10, maxStage stays 1
  const now2 = 9000;
  const repeatRun = challengeStage(
    firstRun.nextState,
    1,
    mulberry32(102),
    config,
    heroes,
    stages,
    now2,
  );
  assert.equal(repeatRun.result.winner, 'ally');
  assert.equal(repeatRun.isFirstClear, false);
  assert.equal(repeatRun.rewardSilver, 10);
  assert.equal(repeatRun.nextState.maxStage, 1);
  assert.equal(repeatRun.nextState.silver, INITIAL_SILVER + 40);
  assert.equal(repeatRun.nextState.lastTickTs, now2);
});

test('challengeStage defeat grants 0 silver and does not advance maxStage', () => {
  // Put a Lv1 starter team against stage 20 boss (unlocked by setting maxStage = 19)
  const s = {
    ...createNewGame(1000),
    maxStage: 19,
  };
  const now = 8000;
  const lossRun = challengeStage(s, 20, mulberry32(2020), config, heroes, stages, now);

  assert.equal(lossRun.result.winner, 'enemy');
  assert.equal(lossRun.isFirstClear, false);
  assert.equal(lossRun.rewardSilver, 0);
  assert.equal(lossRun.nextState.silver, s.silver);
  assert.equal(lossRun.nextState.maxStage, 19);
  assert.equal(lossRun.nextState.lastTickTs, now);
});

test('collectIdle uses stage >= 1 when maxStage=0 and has no offline cap', () => {
  const t0 = 1_700_000_000_000;
  const s0 = createNewGame(t0); // maxStage = 0 -> treated as stage 1

  // 12 hours elapsed -> no cap (720 min); stage 1 * 720 * 0.4 = 288 silver
  const t12h = t0 + 12 * 3600 * 1000;
  const settled = collectIdle(s0, t12h, undefined, config);

  assert.equal(settled.settle.capped, false);
  assert.equal(settled.settle.effectiveMinutes, 720);
  assert.equal(settled.settle.silver, 288);
  assert.equal(settled.nextState.silver, INITIAL_SILVER + 288);
  assert.equal(settled.nextState.lastTickTs, t12h);

  // Higher maxStage (e.g. stage 10) over 2 hours = 120 min -> 10 * 120 * 0.4 = 480 silver
  const s10 = { ...s0, maxStage: 10 };
  const t2h = t0 + 2 * 3600 * 1000;
  const settled10 = collectIdle(s10, t2h, undefined, config);
  assert.equal(settled10.settle.capped, false);
  assert.equal(settled10.settle.silver, 480);
  assert.equal(settled10.nextState.silver, INITIAL_SILVER + 480);
});

test('teamPower sums member powers and applies faction bondBonus', () => {
  const s0 = createNewGame(1000);
  // Starter lineup is 5 步战 heroes -> bondBonus = +20% (0.2)
  const heroMap = new Map(heroes.map((h) => [h.id, h]));
  const rawSum = s0.lineup.reduce((acc, id) => {
    const def = heroMap.get(id)!;
    return acc + calcPower(levelStats(def, 1, config, 1), config);
  }, 0);

  const powerWithBond = teamPower(s0, config, heroes);
  assert.equal(powerWithBond, Math.round(rawSum * 1.2));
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
