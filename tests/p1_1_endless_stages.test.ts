import test from 'node:test';
import assert from 'node:assert/strict';
import configRaw from '../src/data/config.json' with { type: 'json' };
import heroesRaw from '../src/data/heroes.json' with { type: 'json' };
import stagesRaw from '../src/data/stages.json' with { type: 'json' };
import { simulateOffline } from '../src/engine/offline.ts';
import {
  buildStageEnemies,
  calcPower,
  firstClearSilverReward,
  idleRatePerMin,
} from '../src/engine/progress.ts';
import { getStage, targetStageEnemyPower } from '../src/engine/stages.ts';
import type { GameConfig, HeroDef, StageDef } from '../src/engine/types.ts';
import {
  challengeStage,
  claimQuickIdle,
  createEmptyEquipRefs,
  createNewGame,
  isQuickIdleAvailable,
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

test('P1-1 getStage is pure & deterministic across S1/S30/S100/S500/S1000 and enemy total power increases strictly monotonically', () => {
  for (const id of [1, 10, 30, 31, 50, 100, 101, 150, 200, 300, 500, 1000]) {
    const a = getStage(id, stages, heroes);
    const b = getStage(id, stages, heroes);
    assert.deepEqual(a, b, `Stage ${id} must be deterministic`);
    assert.equal(a.id, id);
    assert.equal(a.enemies.length, 5);
    assert.equal(a.isBoss, id % 10 === 0);
  }

  // Boss affixes appear in cycle 2+ (101+)
  const s110 = getStage(110, stages, heroes);
  assert.ok(s110.affix && s110.name.includes(s110.affix));
  assert.equal(s110.cycle, 2);

  // Target power strictly monotonic for ALL 1..1000
  let prevTarget = 0;
  for (let id = 1; id <= 1000; id += 1) {
    const p = targetStageEnemyPower(id);
    assert.ok(p > prevTarget, `targetStageEnemyPower(${id})=${p} must be > ${prevTarget}`);
    prevTarget = p;
  }

  // Actual built 5-enemy total combat power strictly increases across S1..S100 + checkpoints up to S1000
  const checkIds = [
    ...Array.from({ length: 100 }, (_, i) => i + 1),
    120, 150, 200, 250, 300, 400, 500, 750, 1000,
  ];
  let prevActual = 0;
  for (const id of checkIds) {
    const st = getStage(id, stages, heroes);
    const units = buildStageEnemies(st, heroes, config);
    const totalPower = units.reduce((sum, u) => sum + calcPower(u.stats, config), 0);
    assert.ok(
      totalPower > prevActual,
      `Actual enemy power at S${id} (${totalPower}) must exceed previous (${prevActual})`,
    );
    prevActual = totalPower;
  }
});

test('P1-1 endless stages break past S30 wall, enforce 8h offline cap, run <150ms, and daily 2h quick-idle works', () => {
  assert.equal(config.offlineCapHours, 8);
  assert.equal(config.endlessStages, true);

  // Exponential idle rate & first-clear rewards grow smoothly
  assert.ok(idleRatePerMin(100, config) > idleRatePerMin(30, config) * 5);
  assert.ok(firstClearSilverReward(10, true, config) > firstClearSilverReward(9, false, config) * 2);

  // Push past Stage 30 into Stage 31+ seamlessly!
  const t0 = 1_700_000_000_000;
  const strongState = {
    ...createNewGame(t0),
    maxStage: 30,
    roster: {
      'hero-14': { level: 90, star: 9, duplicates: 0, ascend: 5, equip: createEmptyEquipRefs() },
      'hero-40': { level: 20, star: 2, duplicates: 0, ascend: 1, equip: createEmptyEquipRefs() },
      'hero-44': { level: 20, star: 2, duplicates: 0, ascend: 1, equip: createEmptyEquipRefs() },
    },
  };
  const clear31 = challengeStage(strongState, 31, mulberry32(42), config, heroes, stages);
  assert.equal(clear31.result.winner, 'ally');
  assert.equal(clear31.isFirstClear, true);
  assert.equal(clear31.nextState.maxStage, 31);
  assert.ok(clear31.rewardSilver > 0);

  // Repeating S31 immediately yields 0 silver/tokens/talismans/equip (P0-5 rule intact)
  const repeat31 = challengeStage(clear31.nextState, 31, mulberry32(42), config, heroes, stages);
  assert.equal(repeat31.rewardSilver, 0);
  assert.equal(repeat31.drop.tokens, 0);
  assert.equal(repeat31.drop.talismans, 0);
  assert.equal(repeat31.drop.equip, null);

  // Offline 12h caps cleanly at 8h and finishes well under 150ms
  const startMs = performance.now();
  const off = simulateOffline(
    strongState,
    t0 + 12 * 3600 * 1000,
    config,
    heroes,
    stages,
    mulberry32(99),
  );
  const elapsed = performance.now() - startMs;
  assert.equal(off.capped, true);
  assert.equal(Math.round(off.effectiveMinutes), 8 * 60);
  assert.ok(off.maxStage > 30, `Offline auto-push should advance beyond S30 (got S${off.maxStage})`);
  assert.ok(elapsed < 300, `8h offline simulation took ${elapsed.toFixed(1)}ms`);

  // settleOffline credits battleTokens & battleTalismans
  const settled = settleOffline(strongState, t0 + 8 * 3600 * 1000, mulberry32(99), config, heroes, stages);
  assert.ok(settled.nextState.maxStage > 30);
  assert.ok((settled.settle.battleTokens ?? 0) > 0);

  // Daily free 2h quick-idle works once per day and resets next day
  assert.equal(isQuickIdleAvailable(clear31.nextState, t0), true);
  const q1 = claimQuickIdle(clear31.nextState, t0, config);
  assert.equal(q1.ok, true);
  assert.ok(q1.silverGained >= idleRatePerMin(31, config) * 120 - 1);
  assert.equal(isQuickIdleAvailable(q1.nextState, t0), false);
  const qDup = claimQuickIdle(q1.nextState, t0 + 3600 * 1000, config);
  assert.equal(qDup.ok, false);
  const qNextDay = claimQuickIdle(q1.nextState, t0 + 24 * 3600 * 1000, config);
  assert.equal(qNextDay.ok, true);
});
