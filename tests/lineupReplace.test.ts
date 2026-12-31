import test from 'node:test';
import assert from 'node:assert/strict';
import configRaw from '../src/data/config.json' with { type: 'json' };
import heroesRaw from '../src/data/heroes.json' with { type: 'json' };
import { bondBonus, calcPower, comboBonus, levelStats } from '../src/engine/progress.ts';
import type { GameConfig, HeroDef } from '../src/engine/types.ts';
import {
  createNewGame,
  replaceLineupHero,
  teamPower,
  toggleLineup,
  type PlayerState,
} from '../src/state/gameState.ts';
import { load, save, type StorageLike } from '../src/state/storage.ts';

const config = configRaw as GameConfig;
const heroes = heroesRaw as HeroDef[];

function createMemoryStorage(): StorageLike {
  const store = new Map<string, string>();
  return {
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

function makeFullStateWithBench(): PlayerState {
  const base = createNewGame(1_700_000_000_000, ['hero-13', 'hero-14', 'hero-22', 'hero-33', 'hero-36']);
  return {
    ...base,
    roster: {
      'hero-13': { level: 10, star: 2, duplicates: 1, ascend: 0, equip: { weapon: null, armor: null, mount: null } },
      'hero-14': { level: 12, star: 1, duplicates: 0, ascend: 0, equip: { weapon: null, armor: null, mount: null } },
      'hero-22': { level: 18, star: 3, duplicates: 2, ascend: 0, equip: { weapon: null, armor: null, mount: null } },
      'hero-33': { level: 8, star: 1, duplicates: 0, ascend: 0, equip: { weapon: null, armor: null, mount: null } },
      'hero-36': { level: 15, star: 2, duplicates: 3, ascend: 0, equip: { weapon: null, armor: null, mount: null } },
      'hero-01': { level: 4, star: 2, duplicates: 5, ascend: 0, equip: { weapon: null, armor: null, mount: null } },
    },
  };
}

test('replaceLineupHero replaces in-place on a full 5-hero lineup, swaps levels only, and leaves original state immutable', () => {
  const before = makeFullStateWithBench();
  const snapshot = structuredClone(before);

  const res = replaceLineupHero(before, 'hero-01', 'hero-22');

  assert.equal(res.ok, true);
  assert.equal(res.error, undefined);
  assert.deepEqual(res.swappedLevels, { inLevel: 18, outLevel: 4 });

  // Order & slot preserved: hero-22 at index 2 becomes hero-01
  assert.deepEqual(res.nextState.lineup, [
    'hero-13',
    'hero-14',
    'hero-01',
    'hero-33',
    'hero-36',
  ]);

  // Only level swapped; star & duplicates kept intact
  assert.deepEqual(res.nextState.roster['hero-01'], {
    level: 18,
    star: 2,
    duplicates: 5,
    ascend: 0,
    equip: { weapon: null, armor: null, mount: null },
  });
  assert.deepEqual(res.nextState.roster['hero-22'], {
    level: 4,
    star: 3,
    duplicates: 2,
    ascend: 0,
    equip: { weapon: null, armor: null, mount: null },
  });

  // Other lineup members untouched
  assert.deepEqual(res.nextState.roster['hero-13'], before.roster['hero-13']);
  assert.deepEqual(res.nextState.roster['hero-14'], before.roster['hero-14']);
  assert.deepEqual(res.nextState.roster['hero-33'], before.roster['hero-33']);
  assert.deepEqual(res.nextState.roster['hero-36'], before.roster['hero-36']);

  // Original state completely unmutated
  assert.deepEqual(before, snapshot);
  assert.notEqual(res.nextState, before);
  assert.notEqual(res.nextState.lineup, before.lineup);
  assert.notEqual(res.nextState.roster, before.roster);
});

test('replaceLineupHero also succeeds when lineup is not full and keeps lineup length unchanged', () => {
  const full = makeFullStateWithBench();
  const partial: PlayerState = {
    ...full,
    lineup: ['hero-13', 'hero-14', 'hero-22'],
  };

  const res = replaceLineupHero(partial, 'hero-36', 'hero-14');

  assert.equal(res.ok, true);
  assert.deepEqual(res.swappedLevels, { inLevel: 12, outLevel: 15 });
  assert.equal(res.nextState.lineup.length, 3);
  assert.deepEqual(res.nextState.lineup, ['hero-13', 'hero-36', 'hero-22']);
  assert.equal(res.nextState.roster['hero-36'].level, 12);
  assert.equal(res.nextState.roster['hero-14'].level, 15);
  // Original lineup untouched
  assert.deepEqual(partial.lineup, ['hero-13', 'hero-14', 'hero-22']);
});

test('replaceLineupHero rejects invalid inputs and returns original state unchanged', () => {
  const state = makeFullStateWithBench();
  const snapshot = structuredClone(state);

  // 1. Self-replacement
  const selfRes = replaceLineupHero(state, 'hero-14', 'hero-14');
  assert.equal(selfRes.ok, false);
  assert.equal(selfRes.nextState, state);
  assert.ok(selfRes.error);

  // 2. Unowned inHeroId
  const unownedRes = replaceLineupHero(state, 'hero-02', 'hero-14');
  assert.equal(unownedRes.ok, false);
  assert.equal(unownedRes.nextState, state);
  assert.ok(unownedRes.error?.includes('未拥有'));

  // 3. outHeroId not in lineup (owned on bench or completely unknown)
  const outNotInLineup = replaceLineupHero(state, 'hero-01', 'hero-01');
  assert.equal(outNotInLineup.ok, false);
  assert.equal(outNotInLineup.nextState, state);

  const stateWithTwoBench: PlayerState = {
    ...state,
    roster: {
      ...state.roster,
      'hero-03': { level: 5, star: 1, duplicates: 0, ascend: 0, equip: { weapon: null, armor: null, mount: null } },
    },
  };
  const outBenchRes = replaceLineupHero(stateWithTwoBench, 'hero-01', 'hero-03');
  assert.equal(outBenchRes.ok, false);
  assert.equal(outBenchRes.nextState, stateWithTwoBench);
  assert.ok(outBenchRes.error);

  // 4. inHeroId already in lineup
  const alreadyInRes = replaceLineupHero(state, 'hero-13', 'hero-14');
  assert.equal(alreadyInRes.ok, false);
  assert.equal(alreadyInRes.nextState, state);
  assert.ok(alreadyInRes.error);

  // Original state never mutated
  assert.deepEqual(state, snapshot);
});

test('teamPower after replaceLineupHero matches the swapped lineup and equals pre-swap power for equivalent heroes or round-trip', () => {
  const before = makeFullStateWithBench();
  const beforePower = teamPower(before, config, heroes);

  // Replace hero-36 (Lv.15, 步战) with hero-01 (Lv.4, 聚义)
  const res = replaceLineupHero(before, 'hero-01', 'hero-36');
  assert.equal(res.ok, true);

  const heroMap = new Map(heroes.map((h) => [h.id, h]));
  const activeHeroes = res.nextState.lineup.map((id) => heroMap.get(id)!);
  const expectedRaw = res.nextState.lineup.reduce((acc, id) => {
    const def = heroMap.get(id)!;
    const entry = res.nextState.roster[id];
    return acc + calcPower(levelStats(def, entry.level, config, entry.star), config);
  }, 0);
  const expectedPower = Math.round(
    expectedRaw * (1 + bondBonus(activeHeroes, config) + comboBonus(res.nextState.lineup, config)),
  );
  assert.equal(teamPower(res.nextState, config, heroes), expectedPower);

  // Swapping back restores exact pre-swap teamPower
  const roundTrip = replaceLineupHero(res.nextState, 'hero-36', 'hero-01');
  assert.equal(roundTrip.ok, true);
  assert.equal(teamPower(roundTrip.nextState, config, heroes), beforePower);

  // Equal-stat / equal-faction swap preserves identical teamPower directly
  const baseHero = heroes.find((h) => h.id === 'hero-36')!;
  const twinHero: HeroDef = { ...baseHero, id: 'hero-twin', name: '分身' };
  const twinHeroes = [...heroes, twinHero];
  const twinState: PlayerState = {
    ...before,
    roster: {
      ...before.roster,
      'hero-twin': {
        level: 1,
        star: before.roster['hero-36'].star,
        duplicates: 0,
        ascend: 0,
        equip: { weapon: null, armor: null, mount: null },
      },
    },
  };
  const twinBeforePower = teamPower(twinState, config, twinHeroes);
  const twinSwapped = replaceLineupHero(twinState, 'hero-twin', 'hero-36');
  assert.equal(twinSwapped.ok, true);
  assert.equal(teamPower(twinSwapped.nextState, config, twinHeroes), twinBeforePower);
});

test('toggleLineup keeps rejecting full lineup and replaced state round-trips through storage', () => {
  const full = makeFullStateWithBench();
  const toggleRes = toggleLineup(full, 'hero-01');
  assert.equal(toggleRes.ok, false);
  assert.equal(toggleRes.nextState, full);
  assert.equal(toggleRes.nextState.lineup.length, 5);

  const replaced = replaceLineupHero(full, 'hero-01', 'hero-22');
  assert.equal(replaced.ok, true);
  const mem = createMemoryStorage();
  assert.equal(save(replaced.nextState, mem), true);
  assert.deepEqual(load(mem), replaced.nextState);
});
