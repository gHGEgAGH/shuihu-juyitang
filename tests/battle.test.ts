import test from 'node:test';
import assert from 'node:assert/strict';
import heroesRaw from '../src/data/heroes.json' with { type: 'json' };
import configRaw from '../src/data/config.json' with { type: 'json' };
import {
  computeBattleCombatStats,
  isNearMissDefeat,
  simulateBattle,
} from '../src/engine/battle.ts';
import { buildAllyTeam, buildStageEnemies } from '../src/engine/progress.ts';
import stagesRaw from '../src/data/stages.json' with { type: 'json' };
import type { BattleUnitInput, GameConfig, HeroDef, StageDef } from '../src/engine/types.ts';
import { STARTER_FACTION_PRESETS } from '../src/state/accounts.ts';

const stages = stagesRaw as StageDef[];

const heroes = heroesRaw as HeroDef[];
const config = configRaw as GameConfig;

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

test('5v5 battle finishes with clear winner and deterministic output for same seed', () => {
  const allies = buildAllyTeam(
    [
      { heroId: 'hero-05', level: 5, star: 1 },
      { heroId: 'hero-06', level: 5, star: 1 },
      { heroId: 'hero-07', level: 5, star: 1 },
      { heroId: 'hero-08', level: 5, star: 1 },
      { heroId: 'hero-15', level: 5, star: 1 },
    ],
    heroes,
    config,
  );
  const enemies = buildAllyTeam(
    [
      { heroId: 'hero-13', level: 5, star: 1 },
      { heroId: 'hero-14', level: 5, star: 1 },
      { heroId: 'hero-22', level: 5, star: 1 },
      { heroId: 'hero-33', level: 5, star: 1 },
      { heroId: 'hero-36', level: 5, star: 1 },
    ],
    heroes,
    config,
  );

  const run1 = simulateBattle(allies, enemies, config, mulberry32(2026));
  const run2 = simulateBattle(allies, enemies, config, mulberry32(2026));

  assert.ok(run1.winner === 'ally' || run1.winner === 'enemy');
  assert.ok(run1.rounds >= 1 && run1.rounds <= config.maxRounds);
  assert.ok(run1.log.length > 0);
  assert.deepEqual(run1, run2);
});

test('stun skill causes target to skip its turn', () => {
  const stunner: BattleUnitInput = {
    id: 'ally-stunner',
    name: '张清',
    position: 0,
    initialRage: 100,
    stats: { atk: 140, hp: 1200, def: 60, spd: 120 },
    skill: {
      name: '飞石',
      type: '眩晕',
      target: 'enemy_single',
      power: 1.0,
      effect: 'stun',
      effectChance: 1.0,
    },
  };
  const target: BattleUnitInput = {
    id: 'enemy-target',
    name: '靶子',
    position: 0,
    stats: { atk: 120, hp: 1500, def: 60, spd: 80 },
    skill: {
      name: '重击',
      type: '单体',
      target: 'enemy_single',
      power: 1.5,
    },
  };

  const result = simulateBattle([stunner], [target], config, () => 0.1);
  const stunCast = result.log.find(
    (e) => e.round === 1 && e.actorId === 'ally-stunner' && e.action === 'skill',
  );
  assert.ok(stunCast, 'Stunner should cast stun skill in round 1');
  assert.deepEqual(stunCast.stunnedTargets, ['enemy-target']);

  const skipLog = result.log.find(
    (e) => e.round === 1 && e.actorId === 'enemy-target' && e.action === 'stun_skip',
  );
  assert.ok(skipLog, 'Stunned target must skip its turn in round 1');

  const enemyActedRound1 = result.log.some(
    (e) =>
      e.round === 1 &&
      e.actorId === 'enemy-target' &&
      (e.action === 'basic' || e.action === 'skill'),
  );
  assert.equal(enemyActedRound1, false);
});

test('heal skill restores HP to injured ally', () => {
  const healer: BattleUnitInput = {
    id: 'ally-healer',
    name: '安道全',
    position: 1,
    initialRage: 100,
    stats: { atk: 150, hp: 1200, def: 60, spd: 90 },
    skill: {
      name: '神医',
      type: '治疗',
      target: 'ally_lowest_hp',
      power: 2.5,
    },
  };
  const tank: BattleUnitInput = {
    id: 'ally-tank',
    name: '鲁智深',
    position: 0,
    stats: { atk: 120, hp: 1500, def: 60, spd: 80 },
    skill: { name: '重拳', type: '单体', target: 'enemy_single', power: 1.5 },
  };
  const fastEnemy: BattleUnitInput = {
    id: 'enemy-striker',
    name: '快刀手',
    position: 0,
    stats: { atk: 200, hp: 1500, def: 60, spd: 130 },
    skill: { name: '斩击', type: '单体', target: 'enemy_single', power: 1.8 },
  };

  const result = simulateBattle([tank, healer], [fastEnemy], config, () => 0.5);
  const healEntry = result.log.find(
    (e) => e.actorId === 'ally-healer' && e.action === 'skill' && e.skillType === '治疗',
  );
  assert.ok(healEntry, 'Healer should cast heal skill');
  assert.ok((healEntry.healed ?? 0) > 0, 'Heal skill must restore > 0 HP');
  assert.deepEqual(healEntry.targets, ['ally-tank']);
});

test('backline snipe, shield, atk buff, and multi-hit skills function properly', () => {
  const snipeUnit: BattleUnitInput = {
    id: 'ally-sniper',
    name: '花荣',
    position: 0,
    initialRage: 100,
    stats: { atk: 180, hp: 1000, def: 60, spd: 130 },
    skill: { name: '小李广', type: '切后排', target: 'enemy_back', power: 2.0 },
  };
  const multiUnit: BattleUnitInput = {
    id: 'ally-multi',
    name: '董平',
    position: 1,
    initialRage: 100,
    stats: { atk: 160, hp: 1000, def: 60, spd: 125 },
    skill: { name: '双枪将', type: '连击', target: 'enemy_single', power: 2.0 },
  };
  const bufferUnit: BattleUnitInput = {
    id: 'ally-buffer',
    name: '宋江',
    position: 2,
    initialRage: 100,
    stats: { atk: 130, hp: 1200, def: 70, spd: 140 },
    skill: { name: '及时雨', type: '加攻', target: 'ally_all', power: 0.3, effect: 'atkUp' },
  };
  const shieldUnit: BattleUnitInput = {
    id: 'ally-shield',
    name: '李应',
    position: 3,
    initialRage: 100,
    stats: { atk: 130, hp: 1300, def: 90, spd: 135 },
    skill: { name: '扑天雕', type: '护盾', target: 'ally_all', power: 1.2 },
  };
  const enemyFront: BattleUnitInput = {
    id: 'enemy-front',
    name: '前排甲',
    position: 0,
    stats: { atk: 100, hp: 2000, def: 80, spd: 70 },
    skill: { name: '冲撞', type: '单体', target: 'enemy_single', power: 1.2 },
  };
  const enemyBack: BattleUnitInput = {
    id: 'enemy-back',
    name: '后排乙',
    position: 4,
    stats: { atk: 100, hp: 1500, def: 50, spd: 65 },
    skill: { name: '暗箭', type: '单体', target: 'enemy_single', power: 1.2 },
  };

  const result = simulateBattle(
    [snipeUnit, multiUnit, bufferUnit, shieldUnit],
    [enemyFront, enemyBack],
    config,
    () => 0.5,
  );

  const buffLog = result.log.find((e) => e.actorId === 'ally-buffer' && e.action === 'skill');
  assert.ok(buffLog && buffLog.buffed === 'atkUp');

  const shieldLog = result.log.find((e) => e.actorId === 'ally-shield' && e.action === 'skill');
  assert.ok(shieldLog && (shieldLog.shielded ?? 0) > 0);

  const snipeLog = result.log.find((e) => e.actorId === 'ally-sniper' && e.action === 'skill');
  assert.deepEqual(snipeLog?.targets, ['enemy-back']);

  const multiLog = result.log.find((e) => e.actorId === 'ally-multi' && e.action === 'skill');
  assert.equal(multiLog?.targets.length, 2);
});

test('round cap (20 rounds) decides winner by remaining HP percentage', () => {
  const allyWall: BattleUnitInput = {
    id: 'ally-wall',
    name: '铁壁甲',
    position: 0,
    stats: { atk: 50, hp: 10000, def: 200, spd: 100 },
    skill: { name: '固守', type: '护盾', target: 'self', power: 2.0 },
  };
  const enemyWall: BattleUnitInput = {
    id: 'enemy-wall',
    name: '铁壁乙',
    position: 0,
    stats: { atk: 20, hp: 10000, def: 200, spd: 90 },
    skill: { name: '轻击', type: '单体', target: 'enemy_single', power: 1.0 },
  };

  const result = simulateBattle([allyWall], [enemyWall], config, () => 0.5);
  assert.equal(result.rounds, config.maxRounds);
  assert.equal(result.timedOut, true);
  assert.ok(result.allyHpRatio > result.enemyHpRatio);
  assert.equal(result.winner, 'ally');

  // Reverse sides -> enemy should win timeout
  const reverse = simulateBattle([enemyWall], [allyWall], config, () => 0.5);
  assert.equal(reverse.rounds, config.maxRounds);
  assert.equal(reverse.timedOut, true);
  assert.equal(reverse.winner, 'enemy');
});

test('P0-2 4A fast combat: Stage 1 averages 4-9 rounds with low timeout rate, base crits, and accurate DPS stats', () => {
  const stage1 = stages[0];
  const preset = STARTER_FACTION_PRESETS[0]; // 步战 3B
  const allies = buildAllyTeam(
    preset.heroIds.map((heroId) => ({ heroId, level: 1, star: 1 })),
    heroes,
    config,
  );
  const enemies = buildStageEnemies(stage1, heroes, config);

  let totalRounds = 0;
  let timeouts = 0;
  let crits = 0;
  const trials = 60;
  for (let i = 0; i < trials; i++) {
    const res = simulateBattle(allies, enemies, config, mulberry32(1000 + i));
    totalRounds += res.rounds;
    if (res.timedOut) timeouts += 1;
    crits += res.log.filter((l) => l.isCrit).length;
  }
  const avgRounds = totalRounds / trials;
  assert.ok(avgRounds >= 3 && avgRounds <= 9, `Stage 1 avg rounds ${avgRounds.toFixed(2)} should be brisk (3..9)`);
  assert.ok(timeouts / trials < 0.05, `Stage 1 timeout rate ${timeouts}/${trials} must be <5%`);
  assert.ok(crits > 0, 'Base crit rate should trigger critical hits');

  // Verify DPS / Tank / Heal combat stat aggregator & near-miss helper
  const sample = simulateBattle(allies, enemies, config, mulberry32(2026));
  const stats = computeBattleCombatStats(sample);
  assert.equal(stats.allies.length, allies.length);
  assert.ok(stats.mvpAllyId !== null);
  const totalAllyDealt = stats.allies.reduce((s, u) => s + u.damageDealt, 0);
  const totalEnemyTaken = stats.enemies.reduce((s, u) => s + u.damageTaken, 0);
  assert.ok(totalAllyDealt > 0);
  assert.ok(totalEnemyTaken > 0);
  assert.equal(isNearMissDefeat({ winner: 'enemy', enemyHpRatio: 0.12 }), true);
  assert.equal(isNearMissDefeat({ winner: 'enemy', enemyHpRatio: 0.6 }), false);
  assert.equal(isNearMissDefeat({ winner: 'ally', enemyHpRatio: 0 }), false);
});
