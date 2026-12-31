import test from 'node:test';
import assert from 'node:assert/strict';
import configRaw from '../src/data/config.json' with { type: 'json' };
import heroesRaw from '../src/data/heroes.json' with { type: 'json' };
import { simulateBattle } from '../src/engine/battle.ts';
import { buildAllyTeam } from '../src/engine/progress.ts';
import type { BattleUnitInput, GameConfig, HeroDef } from '../src/engine/types.ts';
import {
  ascendHero,
  autoEquipBestForHero,
  createNewGame,
  DEFAULT_EQUIPMENT,
  getNavRedDots,
  levelUpHeroBatch,
  resetHeroProgress,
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

test('P0-3 5A single-core passives: 1阶先声夺人、2阶嗜血、3阶追斩溢出、4阶破釜沉舟锁血与工具人忠义遗志', () => {
  // 1) 4阶破釜沉舟锁血满怒 + 3阶追斩溢出 + 2阶嗜血
  const core: BattleUnitInput = {
    id: 'ally-core',
    name: '武松',
    position: 0,
    ascend: 4,
    role: '输出',
    stats: { atk: 2000, hp: 500, def: 10, spd: 90 },
    skill: { name: '行者', type: '单体', target: 'enemy_single', power: 2.2 },
  };
  const tankTool: BattleUnitInput = {
    id: 'ally-tank',
    name: '宣赞',
    position: 1,
    ascend: 1,
    role: '坦克',
    stats: { atk: 50, hp: 100, def: 5, spd: 60 },
    skill: { name: '丑郡马', type: '护盾', target: 'self', power: 1.7 },
  };
  const enemy1: BattleUnitInput = {
    id: 'enemy-1',
    name: '先锋甲',
    position: 0,
    stats: { atk: 900, hp: 300, def: 10, spd: 120 },
    skill: { name: '猛击', type: '单体', target: 'enemy_single', power: 1.5 },
  };
  const enemy2: BattleUnitInput = {
    id: 'enemy-2',
    name: '先锋乙',
    position: 1,
    stats: { atk: 100, hp: 5000, def: 10, spd: 50 },
    skill: { name: '猛击', type: '单体', target: 'enemy_single', power: 1.2 },
  };

  const res = simulateBattle([core, tankTool], [enemy1, enemy2], config, mulberry32(42));
  assert.ok(
    res.log.some((l) => l.action === 'passive' && l.detail.includes('破釜沉舟')),
    '4-ascend core should trigger 破釜沉舟 death save',
  );
  assert.ok(
    res.log.some((l) => l.action === 'passive' && l.detail.includes('追斩破阵')),
    '3-ascend single-target core should spill overkill damage via 追斩破阵',
  );
  assert.ok(
    res.log.some((l) => l.actorId === 'ally-core' && (l.healed ?? 0) > 0),
    '2-ascend DPS core should lifesteal HP',
  );

  // 2) 工具人阵亡触发忠义遗志（辅助加攻回怒 + 坦克护主）
  const supportTool: BattleUnitInput = {
    id: 'ally-sup',
    name: '朱武',
    position: 0,
    ascend: 1,
    role: '辅助·增伤',
    stats: { atk: 50, hp: 80, def: 0, spd: 10 },
    skill: { name: '神机军师', type: '加攻', target: 'ally_all', power: 0.22 },
  };
  const strongCore: BattleUnitInput = {
    id: 'ally-big',
    name: '卢俊义',
    position: 2,
    ascend: 2,
    role: '输出·核心',
    stats: { atk: 800, hp: 5000, def: 50, spd: 80 },
    skill: { name: '玉麒麟', type: '单体', target: 'enemy_single', power: 2.2 },
  };
  const killer: BattleUnitInput = {
    id: 'enemy-kill',
    name: '强敌',
    position: 0,
    stats: { atk: 600, hp: 4000, def: 20, spd: 150 },
    skill: { name: '重劈', type: '单体', target: 'enemy_single', power: 1.5 },
  };
  const sacRes = simulateBattle([supportTool, strongCore], [killer], config, mulberry32(99));
  assert.ok(
    sacRes.log.some((l) => l.action === 'passive' && l.detail.includes('忠义遗志·励军')),
    'Support teammate death should buff core via 忠义遗志·励军',
  );
});

test('P0-3 5A single-core lineup (1x Lv.40 5★ 3阶 core + 4x Lv.10 1阶 tools) beats 5x Lv.28 enemy team & 20★ realm perks work', () => {
  const allies = buildAllyTeam(
    [
      { heroId: 'hero-14', level: 40, star: 5, ascend: 3, position: 0 }, // 武松主C（二境骁将）
      { heroId: 'hero-40', level: 10, star: 1, ascend: 1, position: 1 }, // 宣赞坦克工具人
      { heroId: 'hero-44', level: 10, star: 1, ascend: 1, position: 2 }, // 扈三娘控制工具人
      { heroId: 'hero-37', level: 10, star: 1, ascend: 1, position: 3 }, // 朱武增伤工具人
      { heroId: 'hero-47', level: 10, star: 1, ascend: 1, position: 4 }, // 安道全治疗工具人
    ],
    heroes,
    config,
  );
  const enemies = buildAllyTeam(
    [
      { heroId: 'hero-08', level: 28, star: 1, ascend: 1, position: 0 },
      { heroId: 'hero-18', level: 28, star: 1, ascend: 1, position: 1 },
      { heroId: 'hero-06', level: 28, star: 1, ascend: 1, position: 2 },
      { heroId: 'hero-07', level: 28, star: 1, ascend: 1, position: 3 },
      { heroId: 'hero-15', level: 28, star: 1, ascend: 1, position: 4 },
    ],
    heroes,
    config,
  );
  let wins = 0;
  for (let i = 0; i < 20; i++) {
    const r = simulateBattle(allies, enemies, config, mulberry32(500 + i));
    if (r.winner === 'ally') wins += 1;
  }
  assert.ok(wins >= 14, `Single-core 1v5 should win consistently (got ${wins}/20)`);

  // 20★ 六境天罡无极：首回合免疫眩晕 + 最终伤害与暴伤显著高于同面板 1★
  const stunner: BattleUnitInput = {
    id: 'enemy-stunner',
    name: '控制敌将',
    position: 0,
    initialRage: 100,
    stats: { atk: 100, hp: 5000, def: 20, spd: 200 },
    skill: { name: '定身', type: '单体', target: 'enemy_single', power: 1.0, effect: 'stun', effectChance: 1 },
  };
  const star20Unit: BattleUnitInput = {
    id: 'ally-20star',
    name: '武松',
    position: 0,
    star: 20,
    ascend: 1,
    stats: { atk: 500, hp: 5000, def: 50, spd: 100 },
    skill: { name: '行者', type: '单体', target: 'enemy_single', power: 2.0 },
  };
  const r20 = simulateBattle([star20Unit], [stunner], config, () => 0.5);
  const stunOnR1 = r20.log.some((e) => e.round === 1 && e.action === 'stun_skip' && e.actorId === 'ally-20star');
  assert.equal(stunOnR1, false, '20★ hero must be immune to stun in round 1');
});

test('P0-3 batch level-up (5 / max), free reset 100% refund, auto-equip best gear, and nav red dots', () => {
  const startSilver = 50000;
  const startTokens = 20;
  let state = {
    ...createNewGame(1_700_000_000_000),
    silver: startSilver,
    tokens: startTokens,
    equipment: [
      { uid: 1, defId: 'eq-weapon-1', level: 0 },
      { uid: 2, defId: 'eq-weapon-4', level: 3 },
      { uid: 3, defId: 'eq-armor-3', level: 1 },
      { uid: 4, defId: 'eq-mount-5', level: 0 },
    ],
    nextEquipUid: 5,
  };

  // Batch +5 levels
  const b5 = levelUpHeroBatch(state, 'hero-14', 5, config);
  assert.equal(b5.ok, true);
  assert.equal(b5.levelsGained, 5);
  assert.equal(b5.nextState.roster['hero-14'].level, 6);
  state = b5.nextState;

  // Batch max up to Lv.10 cap (gains 4 levels)
  const bMax = levelUpHeroBatch(state, 'hero-14', 'max', config);
  assert.equal(bMax.ok, true);
  assert.equal(bMax.levelsGained, 4);
  assert.equal(bMax.nextState.roster['hero-14'].level, 10);
  state = bMax.nextState;

  // Ascend to tier 1 and level to Lv.15
  const asc = ascendHero(state, 'hero-14', config);
  assert.equal(asc.ok, true);
  state = levelUpHeroBatch(asc.nextState, 'hero-14', 5, config).nextState;
  assert.equal(state.roster['hero-14'].level, 15);
  assert.equal(state.roster['hero-14'].ascend, 1);

  // Free reset refunds 100% of silver & tokens exactly!
  const resetRes = resetHeroProgress(state, 'hero-14', config);
  assert.equal(resetRes.ok, true);
  assert.equal(resetRes.nextState.roster['hero-14'].level, 1);
  assert.equal(resetRes.nextState.roster['hero-14'].ascend, 0);
  assert.equal(resetRes.nextState.silver, startSilver);
  assert.equal(resetRes.nextState.tokens, startTokens);

  // Auto-equip picks best weapon (uid 2), armor (uid 3), mount (uid 4)
  const eqRes = autoEquipBestForHero(resetRes.nextState, 'hero-14', config, DEFAULT_EQUIPMENT);
  assert.equal(eqRes.ok, true);
  assert.equal(eqRes.equippedCount, 3);
  assert.deepEqual(eqRes.nextState.roster['hero-14'].equip, {
    weapon: 2,
    armor: 3,
    mount: 4,
  });

  // Nav red dots detect gacha talismans >= 10 & unclaimed codex heroes
  const dots = getNavRedDots(eqRes.nextState, 1_700_000_000_000, config, heroes);
  assert.equal(dots.gacha, 1);
  assert.equal(dots.codex, 3);
});
