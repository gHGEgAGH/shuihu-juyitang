import test from 'node:test';
import assert from 'node:assert/strict';
import configRaw from '../src/data/config.json' with { type: 'json' };
import heroesRaw from '../src/data/heroes.json' with { type: 'json' };
import type { GameConfig, HeroDef } from '../src/engine/types.ts';
import {
  createNewGame,
  exchangeMinionsPick,
  exchangeMinionsRandomSr,
  MINION_COST_PICK,
  MINION_COST_RANDOM_SR,
  pullGacha,
} from '../src/state/gameState.ts';
import { load, save, SAVE_KEY, type StorageLike } from '../src/state/storage.ts';

const config = configRaw as GameConfig;
const heroes = heroesRaw as HeroDef[];
const srHeroes = heroes.filter((h) => h.rarity === 'SR');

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

test('createNewGame initializes minions to 0 and pullGacha increments minions only on R pulls', () => {
  const s0 = { ...createNewGame(1_700_000_000_000), talismans: 50, firstTenDone: true };
  assert.equal(s0.minions, 0);

  // Single R pull (roll 0.99 -> R, heroId === null) -> minions +1
  const pullR = pullGacha(s0, 1, () => 0.99, config, heroes);
  assert.equal(pullR.ok, true);
  assert.equal(pullR.items[0].rarity, 'R');
  assert.equal(pullR.items[0].heroId, null);
  assert.equal(pullR.nextState.minions, 1);
  // Original state untouched
  assert.equal(s0.minions, 0);

  // Single SSR pull (roll 0.005 -> SSR) -> minions unchanged
  const seqSsr = [0.005, 0.0];
  let ssrIdx = 0;
  const pullSsr = pullGacha(
    pullR.nextState,
    1,
    () => seqSsr[ssrIdx++] ?? 0.5,
    config,
    heroes,
  );
  assert.equal(pullSsr.ok, true);
  assert.equal(pullSsr.items[0].rarity, 'SSR');
  assert.equal(pullSsr.nextState.minions, 1);

  // Single SR pull (roll 0.05 -> SR, since SSR=0.02, SR=0.13) -> minions unchanged
  const seqSr = [0.05, 0.0];
  let srIdx = 0;
  const pullSr = pullGacha(
    pullSsr.nextState,
    1,
    () => seqSr[srIdx++] ?? 0.5,
    config,
    heroes,
  );
  assert.equal(pullSr.ok, true);
  assert.equal(pullSr.items[0].rarity, 'SR');
  assert.equal(pullSr.nextState.minions, 1);

  // Ten-pull with worst RNG -> 9 R + 1 guaranteed SR -> minions +9
  const pullTen = pullGacha(pullSr.nextState, 10, () => 0.99, config, heroes);
  assert.equal(pullTen.ok, true);
  const rCount = pullTen.items.filter((it) => it.heroId === null).length;
  assert.equal(rCount, 9);
  assert.equal(pullTen.nextState.minions, 1 + 9);
});

test('exchangeMinionsRandomSr rejects when minions < 10 without mutating state', () => {
  assert.equal(MINION_COST_RANDOM_SR, 10);

  const s0 = { ...createNewGame(1000), minions: 9 };
  const res = exchangeMinionsRandomSr(s0, () => 0, config, heroes);

  assert.equal(res.ok, false);
  assert.equal(res.error, '喽啰不足（需 10 张）');
  assert.equal(res.nextState, s0);
  assert.equal(res.hero, null);
  assert.equal(res.isNew, false);
  assert.equal(s0.minions, 9);
});

test('exchangeMinionsRandomSr deducts 10 minions, recruits unowned SR with duplicates=0 (no double-grant), increments owned duplicates, and preserves immutability', () => {
  assert.equal(srHeroes.length, 24);

  // Start with 25 minions; srHeroes[0] is unowned in createNewGame
  const targetSr = srHeroes[0];
  const s0 = { ...createNewGame(1000), minions: 25 };
  assert.equal(s0.roster[targetSr.id], undefined);

  // First exchange -> unowned SR joins roster with level=1, star=1, duplicates=0 (fixed 2-for-1 bug)
  const ex1 = exchangeMinionsRandomSr(s0, () => 0, config, heroes);
  assert.equal(ex1.ok, true);
  assert.equal(ex1.hero?.id, targetSr.id);
  assert.equal(ex1.hero?.rarity, 'SR');
  assert.equal(ex1.isNew, true);
  assert.equal(ex1.nextState.minions, 15);
  assert.deepEqual(ex1.nextState.roster[targetSr.id], {
    level: 1,
    star: 1,
    duplicates: 0,
    ascend: 0,
    equip: { weapon: null, armor: null, mount: null },
  });
  // Original state unmutated
  assert.equal(s0.minions, 25);
  assert.equal(s0.roster[targetSr.id], undefined);

  // Raise level & star before second exchange to ensure they are preserved
  const leveled = {
    ...ex1.nextState,
    roster: {
      ...ex1.nextState.roster,
      [targetSr.id]: {
        level: 8,
        star: 2,
        duplicates: 1,
        ascend: 0,
        equip: { weapon: null, armor: null, mount: null },
      },
    },
  };
  const prevRosterRef = leveled.roster;
  const prevHeroEntryRef = leveled.roster[targetSr.id];

  // Second exchange for the same SR -> duplicates becomes 2, isNew=false
  const ex2 = exchangeMinionsRandomSr(leveled, () => 0, config, heroes);
  assert.equal(ex2.ok, true);
  assert.equal(ex2.hero?.id, targetSr.id);
  assert.equal(ex2.isNew, false);
  assert.equal(ex2.nextState.minions, 5);
  assert.deepEqual(ex2.nextState.roster[targetSr.id], {
    level: 8,
    star: 2,
    duplicates: 2,
    ascend: 0,
    equip: { weapon: null, armor: null, mount: null },
  });
  // Immutability check
  assert.notEqual(ex2.nextState.roster, prevRosterRef);
  assert.notEqual(ex2.nextState.roster[targetSr.id], prevHeroEntryRef);
  assert.equal(leveled.minions, 15);
  assert.equal(leveled.roster[targetSr.id].duplicates, 1);

  // Verify upper rng boundary (0.9999) picks last SR hero safely
  const sHigh = { ...createNewGame(1000), minions: 10 };
  const exLast = exchangeMinionsRandomSr(sHigh, () => 0.9999, config, heroes);
  assert.equal(exLast.ok, true);
  assert.equal(exLast.hero?.id, srHeroes[srHeroes.length - 1].id);
  assert.equal(exLast.hero?.rarity, 'SR');
  assert.equal(exLast.nextState.minions, 0);
});

test('exchangeMinionsPick validates minion cost and heroId, and updates roster immutably for both owned and unowned heroes', () => {
  assert.equal(MINION_COST_PICK, 40);

  // Insufficient minions (< 40) -> rejected
  const sLow = { ...createNewGame(1000), minions: 39 };
  const failLow = exchangeMinionsPick(sLow, 'hero-01', config, heroes);
  assert.equal(failLow.ok, false);
  assert.equal(failLow.error, '喽啰不足（需 40 张）');
  assert.equal(failLow.nextState, sLow);
  assert.equal(sLow.minions, 39);

  // Invalid heroId -> rejected without deducting minions
  const sReady = { ...createNewGame(1000), minions: 85 };
  const failBadId = exchangeMinionsPick(sReady, 'hero-nonexistent', config, heroes);
  assert.equal(failBadId.ok, false);
  assert.equal(failBadId.error, '无效好汉');
  assert.equal(failBadId.nextState, sReady);
  assert.equal(sReady.minions, 85);

  // Pick unowned SSR hero-01 (宋江) -> joins roster with { level: 1, star: 1, duplicates: 0 }
  assert.equal(sReady.roster['hero-01'], undefined);
  const pickNew = exchangeMinionsPick(sReady, 'hero-01', config, heroes);
  assert.equal(pickNew.ok, true);
  assert.equal(pickNew.hero?.id, 'hero-01');
  assert.equal(pickNew.hero?.name, '宋江');
  assert.equal(pickNew.isNew, true);
  assert.equal(pickNew.nextState.minions, 45);
  assert.deepEqual(pickNew.nextState.roster['hero-01'], {
    level: 1,
    star: 1,
    duplicates: 0,
    ascend: 0,
    equip: { weapon: null, armor: null, mount: null },
  });
  // Original state unmutated
  assert.equal(sReady.minions, 85);
  assert.equal(sReady.roster['hero-01'], undefined);

  // Pick already-owned starter hero-14 (武松) -> duplicates increments 0 -> 1
  const prevWusong = pickNew.nextState.roster['hero-14'];
  const pickOwned = exchangeMinionsPick(pickNew.nextState, 'hero-14', config, heroes);
  assert.equal(pickOwned.ok, true);
  assert.equal(pickOwned.hero?.id, 'hero-14');
  assert.equal(pickOwned.isNew, false);
  assert.equal(pickOwned.nextState.minions, 5);
  assert.deepEqual(pickOwned.nextState.roster['hero-14'], {
    level: prevWusong.level,
    star: prevWusong.star,
    duplicates: prevWusong.duplicates + 1,
    ascend: prevWusong.ascend,
    equip: prevWusong.equip,
  });
  // Previous state unmutated
  assert.equal(pickNew.nextState.minions, 45);
  assert.equal(pickNew.nextState.roster['hero-14'].duplicates, 0);
});

test('storage load() migrates legacy saves without minions to 0, round-trips valid minions, and rejects negative/NaN/invalid values', () => {
  const mem = createMemoryStorage();
  const s0 = { ...createNewGame(1_700_000_000_000), minions: 27 };

  // Valid round-trip
  assert.equal(save(s0, mem), true);
  const roundTrip = load(mem);
  assert.ok(roundTrip);
  assert.equal(roundTrip!.minions, 27);

  // Legacy save without minions -> migrated to 0
  const legacy: Record<string, unknown> = { ...s0 };
  delete legacy.minions;
  mem.setItem(SAVE_KEY, JSON.stringify(legacy));
  const migrated = load(mem);
  assert.ok(migrated);
  assert.equal(migrated!.minions, 0);
  assert.equal(migrated!.silver, s0.silver);

  // Negative minions -> invalid (null)
  mem.setItem(SAVE_KEY, JSON.stringify({ ...s0, minions: -1 }));
  assert.equal(load(mem), null);

  // NaN (serializes to null in JSON) -> invalid (null)
  mem.setItem(SAVE_KEY, JSON.stringify({ ...s0, minions: Number.NaN }));
  assert.equal(load(mem), null);

  // Non-number string -> invalid (null)
  mem.setItem(SAVE_KEY, JSON.stringify({ ...s0, minions: '10' }));
  assert.equal(load(mem), null);
});
