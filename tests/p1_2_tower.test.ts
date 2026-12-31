import test from 'node:test';
import assert from 'node:assert/strict';
import configRaw from '../src/data/config.json' with { type: 'json' };
import heroesRaw from '../src/data/heroes.json' with { type: 'json' };
import {
  buildTowerEnemies,
  calcTowerDailySalary,
  getTowerFloor,
  TOWER_MAX_FLOOR,
  TOWER_UNLOCK_STAGE,
  towerEnemyPower,
  towerFloorReward,
} from '../src/engine/tower.ts';
import { calcPower } from '../src/engine/progress.ts';
import type { GameConfig, HeroDef } from '../src/engine/types.ts';
import {
  autoClimbTower,
  challengeTowerFloor,
  claimTowerDailySalary,
  createEmptyEquipRefs,
  createNewGame,
  isTowerSalaryAvailable,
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

test('P1-2 300-floor tower curve is strictly monotonic, deterministic, and rewards scale richly to F300', () => {
  assert.equal(TOWER_MAX_FLOOR, 300);
  assert.equal(TOWER_UNLOCK_STAGE, 10);

  let prevPower = 0;
  let totalSilver = 0;
  let totalTokens = 0;
  let totalTalismans = 0;
  let totalShards = 0;

  for (let f = 1; f <= TOWER_MAX_FLOOR; f += 1) {
    const p = towerEnemyPower(f);
    assert.ok(p > prevPower, `towerEnemyPower(${f})=${p} must exceed ${prevPower}`);
    prevPower = p;

    const rw = towerFloorReward(f);
    totalSilver += rw.silver;
    totalTokens += rw.tokens;
    totalTalismans += rw.talismans;
    totalShards += rw.wishlistShards;
  }

  assert.equal(towerEnemyPower(1), 2000);
  assert.ok(towerEnemyPower(300) > 100_000_000, 'F300 should be endgame (>100M)');
  assert.ok(totalTalismans >= 470 && totalTalismans <= 550, `300F total talismans=${totalTalismans}`);
  assert.ok(totalTokens >= 1000, `300F total tokens=${totalTokens}`);
  assert.ok(totalSilver >= 700_000_000, `300F total silver=${totalSilver}`);
  assert.ok(totalShards >= 10, `300F wishlist shards=${totalShards}`);

  // Deterministic generation & actual enemy team power smoothness across key floors
  let prevActual = 0;
  for (const f of [1, 10, 20, 50, 100, 150, 200, 250, 300]) {
    const a = getTowerFloor(f, heroes);
    const b = getTowerFloor(f, heroes);
    assert.deepEqual(a, b);
    const units = buildTowerEnemies(a, heroes, config);
    const actualPwr = units.reduce((s, u) => s + calcPower(u.stats, config), 0);
    assert.ok(actualPwr > prevActual, `Actual power at F${f} (${actualPwr}) must > ${prevActual}`);
    prevActual = actualPwr;
  }
});

test('P1-2 tower enforces unlock at S10, first-clear-only rewards, unlimited free retries, daily salary, and auto-climb', () => {
  const t0 = 1_700_000_000_000;
  // Locked before S10
  const lockedState = createNewGame(t0);
  assert.throws(() => challengeTowerFloor(lockedState, 1, mulberry32(1), config, heroes));

  // Unlocked at S10 with strong Lv.45 5★ 3阶 core
  const state = syncStateEconomy(
    {
      ...createNewGame(t0),
      maxStage: 10,
      roster: {
        'hero-14': { level: 45, star: 5, duplicates: 0, ascend: 3, equip: createEmptyEquipRefs() },
        'hero-40': { level: 15, star: 2, duplicates: 0, ascend: 1, equip: createEmptyEquipRefs() },
        'hero-44': { level: 15, star: 2, duplicates: 0, ascend: 1, equip: createEmptyEquipRefs() },
      },
    },
    t0,
    mulberry32(7),
  );

  // First clear F1 -> grants silver + tokens + advances towerMaxFloor to 1
  const f1 = challengeTowerFloor(state, 1, mulberry32(11), config, heroes);
  assert.equal(f1.result.winner, 'ally');
  assert.equal(f1.isFirstClear, true);
  assert.equal(f1.nextState.towerMaxFloor, 1);
  assert.ok(f1.rewardSilver > 0);
  assert.ok(f1.drop.tokens > 0);

  // Repeating already-cleared F1 -> strictly 0 silver, 0 tokens, 0 talismans, null equip
  const repeatF1 = challengeTowerFloor(f1.nextState, 1, mulberry32(12), config, heroes);
  assert.equal(repeatF1.result.winner, 'ally');
  assert.equal(repeatF1.isFirstClear, false);
  assert.equal(repeatF1.rewardSilver, 0);
  assert.equal(repeatF1.drop.tokens, 0);
  assert.equal(repeatF1.drop.talismans, 0);
  assert.equal(repeatF1.drop.equip, null);
  assert.equal(repeatF1.nextState.silver, f1.nextState.silver);
  assert.equal(repeatF1.nextState.tokens, f1.nextState.tokens);
  assert.equal(repeatF1.nextState.talismans, f1.nextState.talismans);

  // Auto-climb pushes multiple floors cleanly without stamina limits
  const climb = autoClimbTower(f1.nextState, 10, mulberry32(22), config, heroes);
  assert.equal(climb.ok, true);
  assert.ok(climb.floorsCleared >= 5, `should auto-climb >=5 floors (got ${climb.floorsCleared})`);
  assert.equal(climb.nextState.towerMaxFloor, 1 + climb.floorsCleared);
  assert.ok(climb.totalTalismans > 0);

  // Defeat on a too-high floor deducts NO resources/attempts and still counts for daily battle task!
  const weakAtF50 = syncStateEconomy(
    { ...createNewGame(t0), maxStage: 10, towerMaxFloor: 49 },
    t0,
    mulberry32(9),
  );
  const loss1 = challengeTowerFloor(weakAtF50, 50, mulberry32(1), config, heroes);
  const loss2 = challengeTowerFloor(loss1.nextState, 50, mulberry32(2), config, heroes);
  assert.equal(loss1.result.winner, 'enemy');
  assert.equal(loss2.result.winner, 'enemy');
  assert.equal(loss2.nextState.silver, weakAtF50.silver);
  assert.equal(loss2.nextState.towerMaxFloor, 49);
  assert.equal(loss2.nextState.economy?.dailyProgress.battle, 2);

  // Daily tower salary works once per day and resets next day
  assert.equal(isTowerSalaryAvailable(climb.nextState, t0), true);
  const sal = claimTowerDailySalary(climb.nextState, t0);
  assert.equal(sal.ok, true);
  assert.equal(sal.silver, calcTowerDailySalary(climb.nextState.towerMaxFloor ?? 0).silver);
  assert.equal(claimTowerDailySalary(sal.nextState, t0 + 3600 * 1000).ok, false);
  assert.equal(claimTowerDailySalary(sal.nextState, t0 + 24 * 3600 * 1000).ok, true);
});
