import test from 'node:test';
import assert from 'node:assert/strict';
import configRaw from '../src/data/config.json' with { type: 'json' };
import heroesRaw from '../src/data/heroes.json' with { type: 'json' };
import stagesRaw from '../src/data/stages.json' with { type: 'json' };
import {
  calcIdleChests,
  CHEST_CYCLE_POINTS,
  createEmptyChestBag,
  simulateOpenChests,
  totalChestCount,
} from '../src/engine/chests.ts';
import type { GameConfig, HeroDef, StageDef } from '../src/engine/types.ts';
import {
  challengeStage,
  claimPendingIdle,
  createNewGame,
  DEFAULT_EQUIPMENT,
  openChestAction,
  settleOffline,
} from '../src/state/gameState.ts';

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

test('P1-3 chest opening scales silver with maxStage, handles 10-pull burst, and loops 100/300/600/1000 points cleanly', () => {
  assert.equal(CHEST_CYCLE_POINTS, 1000);

  // Silver inside chest scales dynamically with maxStage
  const s10Out = simulateOpenChests(
    'silver',
    5,
    0,
    1,
    { maxStage: 10, config, heroes, equipmentDefs: DEFAULT_EQUIPMENT, wishlist: ['hero-14'], rewardMult: 1 },
    mulberry32(1),
  );
  const s100Out = simulateOpenChests(
    'silver',
    5,
    0,
    1,
    { maxStage: 100, config, heroes, equipmentDefs: DEFAULT_EQUIPMENT, wishlist: ['hero-14'], rewardMult: 1 },
    mulberry32(1),
  );
  assert.ok(s100Out.silver > s10Out.silver * 10, 'Chest silver must scale with maxStage');
  assert.equal(s10Out.pointsGained, 100);
  assert.equal(s10Out.milestonesTriggered.length, 1);
  assert.equal(s10Out.milestonesTriggered[0].points, 100);
  assert.equal(s10Out.bonusChests.iron, 2);

  // Opening 12 jade chests (1200 pts) crosses 100/300/600/1000 in round 1 AND 100 in round 2!
  const burst = simulateOpenChests(
    'jade',
    12,
    0,
    1,
    { maxStage: 100, config, heroes, equipmentDefs: DEFAULT_EQUIPMENT, wishlist: ['hero-14'], rewardMult: 1 },
    mulberry32(9),
  );
  assert.equal(burst.nextRound, 2);
  assert.equal(burst.nextPoints, 200);
  assert.equal(burst.milestonesTriggered.length, 5); // 100,300,600,1000 (R1) + 100 (R2)
  assert.equal(burst.bonusChests.jade, 1);
  assert.ok(burst.heroShardIds.length >= 13, '12 jade chests + 1000-pt milestone guarantee >=13 wishlist shards');
  assert.equal(burst.equipDefIds.length, 12);
});

test('P1-3 chest integration: first clear drops chest, repeat clear drops 0 chests, 8h idle guarantees silver chest, openChestAction updates state', () => {
  const t0 = 1_700_000_000_000;
  const s0 = createNewGame(t0);

  // First clear S1 grants 1 wood chest
  const c1 = challengeStage(s0, 1, mulberry32(42), config, heroes, stages);
  assert.equal(c1.result.winner, 'ally');
  assert.equal(c1.nextState.chests?.wood, 1);

  // Repeat clear S1 grants strictly 0 chests (P0-5 rule intact)
  const r1 = challengeStage(c1.nextState, 1, mulberry32(43), config, heroes, stages);
  assert.equal(r1.nextState.chests?.wood, 1);
  assert.equal(totalChestCount(r1.nextState.chests), totalChestCount(c1.nextState.chests));

  // 8h capped idle guarantees 16 wood chests + 1 silver chest
  const idleBag = calcIdleChests(480, true);
  assert.equal(idleBag.wood, 16);
  assert.equal(idleBag.silver, 1);

  // Offline 10h (capped 8h) parks chests in pendingChests and transfers them on claimPendingIdle
  const settled = settleOffline(s0, t0 + 10 * 3600 * 1000, mulberry32(88), config, heroes, stages);
  assert.ok(totalChestCount(settled.nextState.pendingChests) >= 17);
  assert.ok((settled.nextState.pendingChests?.silver ?? 0) >= 1);

  const claimed = claimPendingIdle(settled.nextState, t0 + 10 * 3600 * 1000, config);
  assert.equal(totalChestCount(claimed.nextState.pendingChests), 0);
  assert.ok(totalChestCount(claimed.nextState.chests) >= 17);

  // Open 10 wood chests via state action
  const beforeSilver = claimed.nextState.silver;
  const opened = openChestAction(
    { ...claimed.nextState, chests: { ...createEmptyChestBag(), jade: 10 } },
    'jade',
    10,
    mulberry32(77),
    config,
    heroes,
    DEFAULT_EQUIPMENT,
  );
  assert.equal(opened.ok, true);
  assert.equal(opened.nextState.chestRound, 2);
  assert.equal(opened.nextState.chestPoints, 0);
  assert.ok(opened.nextState.silver > beforeSilver);
  // Bonus jade chest from 1000-pt milestone is credited back into bag!
  assert.equal(opened.nextState.chests?.jade, 1);
  assert.equal(opened.nextState.chests?.gold, 1);
  assert.equal(opened.nextState.chests?.silver, 2);
  assert.equal(opened.nextState.chests?.iron, 2);
});
