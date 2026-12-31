import test from 'node:test';
import assert from 'node:assert/strict';
import {
  adaptLineupForEnemies,
  getDominantEnemyFaction,
  runFullCurveSim,
} from '../scripts/balanceSim.ts';
import { createEmptyEquipRefs, createNewGame } from '../src/state/gameState.ts';

test('P2-补完3 balanceSim counter-switching AI adapts to enemy faction and breaks past S168/F192 wall smoothly across D1..D30', () => {
  // 1) Unit-test dominant enemy faction & counter swap: 马军-heavy enemy triggers 水军(李俊) swap over 步战(武松)
  const horseEnemies = ['hero-05', 'hero-06', 'hero-07', 'hero-08', 'hero-15'];
  assert.equal(getDominantEnemyFaction(horseEnemies), '马军');

  const s0 = createNewGame(1_700_000_000_000);
  const prepared = {
    ...s0,
    roster: {
      ...s0.roster,
      'hero-14': { level: 200, star: 20, duplicates: 0, ascend: 10, equip: createEmptyEquipRefs() },
      'hero-26': { level: 1, star: 18, duplicates: 0, ascend: 0, equip: createEmptyEquipRefs() },
    },
  };
  const adapted = adaptLineupForEnemies(prepared, horseEnemies, false);
  assert.equal(adapted.switched, true);
  assert.equal(adapted.chosenCoreId, 'hero-26');
  assert.ok(adapted.nextState.lineup.includes('hero-26'));
  // Lossless swap transferred Lv.200 & ascend 10 to 李俊!
  assert.equal(adapted.nextState.roster['hero-26'].level, 200);
  assert.equal(adapted.nextState.roster['hero-26'].ascend, 10);

  // 2) Full 30-day simulation breaks past the previous fixed-步战 S168 / F192 barrier cleanly
  const sim = runFullCurveSim(30, 20261231);
  assert.equal(sim.snapshots.length, 30);
  const d7 = sim.snapshots[6];
  const d14 = sim.snapshots[13];
  const d30 = sim.snapshots[29];

  assert.ok(sim.counterSwitches > 0, `expected counter AI switches > 0, got ${sim.counterSwitches}`);
  assert.ok(d30.maxStage > 180, `expected D30 maxStage > 180 past old S168 wall, got S${d30.maxStage}`);
  assert.ok(d30.towerFloor > 200, `expected D30 towerFloor > 200 past old F192 wall, got F${d30.towerFloor}`);
  assert.ok(d14.coreStar >= 18, `expected D14 coreStar >= 18, got ${d14.coreStar}`);
  assert.equal(d30.coreStar, 20);
  assert.ok(d7.maxStage < d30.maxStage);
  assert.ok(sim.maxed20StarCount >= 2, `expected multi-core >= 2 maxed 20★ heroes by D30, got ${sim.maxed20StarCount}`);
});
