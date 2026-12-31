import test from 'node:test';
import assert from 'node:assert/strict';
import heroesRaw from '../src/data/heroes.json' with { type: 'json' };
import stagesRaw from '../src/data/stages.json' with { type: 'json' };
import configRaw from '../src/data/config.json' with { type: 'json' };
import {
  buildAllyTeam,
  buildStageEnemies,
  calcPower,
  levelStats,
} from '../src/engine/progress.ts';
import { simulateBattle } from '../src/engine/battle.ts';
import type { GameConfig, HeroDef, StageDef } from '../src/engine/types.ts';

const heroes = heroesRaw as HeroDef[];
const stages = stagesRaw as StageDef[];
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

test('heroes.json has 108 unique heroes: 36 SSR and 72 SR', () => {
  assert.equal(heroes.length, 108);
  const ssr = heroes.filter((h) => h.rarity === 'SSR');
  const sr = heroes.filter((h) => h.rarity === 'SR');
  assert.equal(ssr.length, 36);
  assert.equal(sr.length, 72);

  const ids = new Set(heroes.map((h) => h.id));
  assert.equal(ids.size, 108);
  for (let i = 1; i <= 108; i++) {
    const expectedId = `hero-${String(i).padStart(2, '0')}`;
    assert.ok(ids.has(expectedId), `Missing ${expectedId}`);
  }
});

test('heroes.json factions, nicknames, and stat ranges are valid', () => {
  const validFactions = new Set(config.factions);
  const validSkillTypes = new Set([
    '单体',
    '群攻',
    '眩晕',
    '治疗',
    '加攻',
    '护盾',
    '切后排',
    '连击',
  ]);
  const factionCounts = new Map<string, number>();

  for (const h of heroes) {
    assert.ok(validFactions.has(h.faction), `Invalid faction for ${h.name}: ${h.faction}`);
    assert.ok(h.nickname.length > 0, `Empty nickname for ${h.name}`);
    assert.ok(h.starName.length > 0, `Empty starName for ${h.name}`);
    assert.ok(validSkillTypes.has(h.skill.type), `Invalid skill type for ${h.name}: ${h.skill.type}`);
    factionCounts.set(h.faction, (factionCounts.get(h.faction) ?? 0) + 1);

    if (h.rarity === 'SSR') {
      assert.ok(h.base.atk >= 110 && h.base.atk <= 180, `${h.name} atk out of range`);
      assert.ok(h.base.hp >= 900 && h.base.hp <= 1500, `${h.name} hp out of range`);
      assert.ok(h.base.def >= 50 && h.base.def <= 110, `${h.name} def out of range`);
      assert.ok(h.base.spd >= 80 && h.base.spd <= 125, `${h.name} spd out of range`);
    }
  }

  // P2 补完全员 108 将阵营分布（36 天罡 SSR + 72 地煞 SR）：马军 26 / 步战 25 / 聚义 25 / 水军 19 / 智谋 13
  assert.equal(factionCounts.get('马军'), 26);
  assert.equal(factionCounts.get('步战'), 25);
  assert.equal(factionCounts.get('聚义'), 25);
  assert.equal(factionCounts.get('水军'), 19);
  assert.equal(factionCounts.get('智谋'), 13);

  // SR average stats are roughly 0.8x of SSR average stats
  const ssrAvgAtk =
    heroes.filter((h) => h.rarity === 'SSR').reduce((s, h) => s + h.base.atk, 0) / 36;
  const srAvgAtk =
    heroes.filter((h) => h.rarity === 'SR').reduce((s, h) => s + h.base.atk, 0) / 72;
  const ratio = srAvgAtk / ssrAvgAtk;
  assert.ok(ratio >= 0.72 && ratio <= 0.88, `SR/SSR atk ratio ${ratio} out of ~0.8 band`);

  // Spot check classic nicknames
  const byName = new Map(heroes.map((h) => [h.name, h]));
  assert.equal(byName.get('宋江')?.nickname, '及时雨');
  assert.equal(byName.get('卢俊义')?.nickname, '玉麒麟');
  assert.equal(byName.get('吴用')?.nickname, '智多星');
  assert.equal(byName.get('林冲')?.nickname, '豹子头');
  assert.equal(byName.get('武松')?.nickname, '行者');
});

test('武松 Lv1 base stats and power strictly match DESIGN.md (power = 980)', () => {
  const wusong = heroes.find((h) => h.name === '武松');
  assert.ok(wusong, '武松 not found');
  assert.deepEqual(wusong.base, { atk: 160, hp: 1200, def: 70, spd: 105 });
  const lv1Stats = levelStats(wusong, 1, config, 1);
  assert.equal(calcPower(lv1Stats, config), 980);
});

test('stages.json has 30 stages, 3 bosses (10/20/30), and 5 valid enemies per stage', () => {
  assert.equal(stages.length, 30);
  const heroIds = new Set(heroes.map((h) => h.id));
  const bosses = stages.filter((s) => s.isBoss);
  assert.equal(bosses.length, 3);
  assert.deepEqual(
    bosses.map((b) => b.id),
    [10, 20, 30],
  );

  const chapters = new Set(stages.map((s) => s.chapter));
  assert.equal(chapters.size, 3);

  for (let i = 0; i < stages.length; i++) {
    const stage = stages[i];
    assert.equal(stage.id, i + 1);
    assert.equal(stage.enemies.length, 5);
    for (const enemy of stage.enemies) {
      assert.ok(heroIds.has(enemy.heroId), `Unknown heroId ${enemy.heroId} in stage ${stage.id}`);
      assert.ok(enemy.level >= 1 && enemy.level <= config.levelCap);
    }
  }
});

test('starter team clears early stages and maxed Lv60 5-star team clears stage 30', () => {
  // DESIGN.md 步战肉搏: 鲁智深 + 武松 + 李逵 + 石秀 + 燕青
  const starterIds = ['hero-13', 'hero-14', 'hero-22', 'hero-33', 'hero-36'];
  const lv1Allies = buildAllyTeam(
    starterIds.map((heroId) => ({ heroId, level: 1, star: 1 })),
    heroes,
    config,
  );

  // Stage 1 must be clearable by a fresh Lv1 starter team
  const stage1 = stages[0];
  const stage1Result = simulateBattle(
    lv1Allies,
    buildStageEnemies(stage1, heroes, config),
    config,
    mulberry32(101),
  );
  assert.equal(
    stage1Result.winner,
    'ally',
    `Starter Lv1 team should clear stage 1 (${stage1.name})`,
  );

  // After spending initial silver (~Lv4), starter team clears stages 2 and 3
  const lv4Allies = buildAllyTeam(
    starterIds.map((heroId) => ({ heroId, level: 4, star: 1 })),
    heroes,
    config,
  );
  for (const stageId of [2, 3]) {
    const stage = stages[stageId - 1];
    const enemies = buildStageEnemies(stage, heroes, config);
    const result = simulateBattle(lv4Allies, enemies, config, mulberry32(100 + stageId));
    assert.equal(
      result.winner,
      'ally',
      `Starter Lv4 team should clear stage ${stageId} (${stage.name})`,
    );
  }

  // Maxed Lv60 5-star team vs Stage 30 Boss
  const endgameIds = ['hero-05', 'hero-06', 'hero-07', 'hero-08', 'hero-15'];
  const maxedAllies = buildAllyTeam(
    endgameIds.map((heroId) => ({ heroId, level: 60, star: 5 })),
    heroes,
    config,
  );
  const boss30 = buildStageEnemies(stages[29], heroes, config);
  const bossResult = simulateBattle(maxedAllies, boss30, config, mulberry32(3030));
  assert.equal(bossResult.winner, 'ally', 'Maxed Lv60 5-star team should clear Stage 30 Boss');
});
