import test from 'node:test';
import assert from 'node:assert/strict';
import { computeBattleCombatStats } from '../src/engine/battle.ts';
import {
  buildConvoyBattleSession,
  createNewGame,
  DEFAULT_CONFIG,
  DEFAULT_EQUIPMENT,
  DEFAULT_HEROES,
  runConvoyChallenge,
  syncStateEconomy,
} from '../src/state/gameState.ts';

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

test('P2-补完2 buildConvoyBattleSession adapts 10-round Convoy battle for full-screen BattleView and supports zero-cost replay without blocking 3 daily runs', () => {
  const t0 = new Date(2026, 11, 31, 10, 0, 0).getTime();
  const rng = mulberry32(20261231);
  let state = syncStateEconomy(createNewGame(t0), t0, rng);

  // Run 1 via full-screen BattleView session
  const run1 = runConvoyChallenge(
    state,
    t0,
    rng,
    DEFAULT_CONFIG,
    DEFAULT_HEROES,
    DEFAULT_EQUIPMENT,
  );
  assert.equal(run1.ok, true);
  assert.ok(run1.outcome?.battleResult);
  assert.equal(run1.outcome!.enemyUnits.length, 5);
  assert.equal(run1.outcome!.enemyUnits[0].name, '杨志');

  const session1 = buildConvoyBattleSession(run1);
  assert.ok(session1);
  assert.equal(session1!.stage.chapter, '智取生辰纲');
  assert.equal(session1!.result.rounds, run1.outcome!.rounds);
  assert.equal(session1!.allyUnits.length, state.lineup.length);
  assert.equal(session1!.enemyUnits.length, 5);
  assert.ok(session1!.convoyMeta);
  assert.equal(session1!.convoyMeta!.totalDamage, run1.outcome!.totalDamage);
  assert.equal(session1!.convoyMeta!.tierName, run1.outcome!.tier.name);
  assert.equal(session1!.convoyMeta!.runsLeft, 2);
  assert.equal(session1!.convoyMeta!.grantedFreeRefresh, true);
  assert.equal(session1!.convoyMeta!.isReplay, false);

  // BattleView DPS stats compute cleanly from convoy battleResult
  const dps = computeBattleCombatStats(session1!.result);
  const sumAllyDmg = dps.allies.reduce((acc, u) => acc + u.damageDealt, 0);
  assert.equal(sumAllyDmg, run1.outcome!.totalDamage);
  assert.ok(dps.mvpAllyId);

  // Replay session marks isReplay=true so BattleView skips double-commit and never consumes another daily run
  const replay = buildConvoyBattleSession(run1, { isReplay: true });
  assert.ok(replay?.convoyMeta?.isReplay);
  assert.equal(replay!.convoyMeta!.runsLeft, 2);

  // Daily 3-run flow still completes cleanly and 4th run is rejected (buildConvoyBattleSession -> null)
  state = session1!.nextState;
  const run2 = runConvoyChallenge(state, t0, rng, DEFAULT_CONFIG, DEFAULT_HEROES, DEFAULT_EQUIPMENT);
  assert.equal(run2.ok, true);
  assert.equal(buildConvoyBattleSession(run2)?.convoyMeta?.runsLeft, 1);
  state = run2.nextState;

  const run3 = runConvoyChallenge(state, t0, rng, DEFAULT_CONFIG, DEFAULT_HEROES, DEFAULT_EQUIPMENT);
  assert.equal(run3.ok, true);
  assert.equal(buildConvoyBattleSession(run3)?.convoyMeta?.runsLeft, 0);
  state = run3.nextState;

  const run4 = runConvoyChallenge(state, t0, rng, DEFAULT_CONFIG, DEFAULT_HEROES, DEFAULT_EQUIPMENT);
  assert.equal(run4.ok, false);
  assert.equal(buildConvoyBattleSession(run4), null);
});
