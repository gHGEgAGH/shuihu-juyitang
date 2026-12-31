import test from 'node:test';
import assert from 'node:assert/strict';
import configRaw from '../src/data/config.json' with { type: 'json' };
import heroesRaw from '../src/data/heroes.json' with { type: 'json' };
import {
  armoryGachaCost,
  DEFAULT_ECONOMY_CONFIG,
  economyStageSilverScale,
  generateBlackMarketOffers,
  resolveConvoyTier,
} from '../src/engine/economy.ts';
import type { GameConfig, HeroDef } from '../src/engine/types.ts';
import {
  claimDailyTask,
  createEmptyEquipRefs,
  createNewGame,
  DEFAULT_EQUIPMENT,
  runConvoyChallenge,
  syncStateEconomy,
} from '../src/state/gameState.ts';

const config = configRaw as GameConfig;
const heroes = heroesRaw as HeroDef[];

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

test('P1-4 Convoy upgrades to 10 tiers up to 100M+ damage and endgame 20★ core breaks 100M+ tier', () => {
  const tiers = DEFAULT_ECONOMY_CONFIG.convoy.tiers;
  assert.equal(tiers.length, 10);
  assert.equal(tiers[tiers.length - 1].minDamage, 100_000_000);
  assert.equal(resolveConvoyTier(120_000_000).id, 'mythic');

  const t0 = 1_700_000_000_000;
  const endgameState = syncStateEconomy(
    {
      ...createNewGame(t0),
      maxStage: 300,
      lineup: ['hero-14', 'hero-40', 'hero-37', 'hero-44', 'hero-47'],
      roster: {
        'hero-14': { level: 240, star: 20, duplicates: 0, ascend: 12, equip: createEmptyEquipRefs() },
        'hero-40': { level: 20, star: 4, duplicates: 0, ascend: 1, equip: createEmptyEquipRefs() },
        'hero-37': { level: 20, star: 4, duplicates: 0, ascend: 1, equip: createEmptyEquipRefs() },
        'hero-44': { level: 20, star: 4, duplicates: 0, ascend: 1, equip: createEmptyEquipRefs() },
        'hero-47': { level: 20, star: 4, duplicates: 0, ascend: 1, equip: createEmptyEquipRefs() },
      },
    },
    t0,
    mulberry32(7),
  );

  const res = runConvoyChallenge(endgameState, t0, mulberry32(42), config, heroes, DEFAULT_EQUIPMENT);
  assert.equal(res.ok, true);
  assert.ok(res.outcome && res.outcome.totalDamage >= 100_000_000, `Endgame Convoy dmg should reach 100M+ (got ${res.outcome?.totalDamage})`);
  assert.equal(res.outcome!.tier.id, 'mythic');
  assert.equal(res.outcome!.rewardTalismans, 6);
  assert.equal(res.outcome!.chestTier, 'jade');
  assert.ok((res.nextState.chests?.jade ?? 0) >= 1);
});

test('P1-4 dynamic silver scaling aligns daily tasks, black market, and armory across S1 -> S100 -> S300', () => {
  assert.equal(economyStageSilverScale(1, config), 1);
  assert.ok(economyStageSilverScale(100, config) > 100);
  assert.ok(economyStageSilverScale(300, config) > 5000);

  // Armory stays 1,200 at S1 and scales meaningfully at S100
  assert.equal(armoryGachaCost(0, config), 1200);
  assert.equal(armoryGachaCost(1, config), 1200);
  assert.ok(armoryGachaCost(100, config) > 15_000);

  // Black market SSR shard price scales up at S100 so idle silver cannot buy out everything for pennies
  const m1 = generateBlackMarketOffers(heroes, DEFAULT_EQUIPMENT, () => 0.3, 's1', 1);
  const m100 = generateBlackMarketOffers(heroes, DEFAULT_EQUIPMENT, () => 0.3, 's100', 100);
  const ssr1 = m1.find((o) => o.kind === 'hero_shard' && o.currency === 'silver')!;
  const ssr100 = m100.find((o) => o.kind === 'hero_shard' && o.currency === 'silver')!;
  assert.ok(ssr100.price > ssr1.price * 100);

  // Daily task silver scales with maxStage
  const t0 = 1_700_000_000_000;
  const s100 = syncStateEconomy({ ...createNewGame(t0), maxStage: 100 }, t0, mulberry32(1));
  s100.economy!.dailyProgress.gacha = 1;
  const claim = claimDailyTask(s100, 'gacha', t0);
  assert.equal(claim.ok, true);
  assert.ok(claim.reward!.silver > 300 * 100);
});
