import test from 'node:test';
import assert from 'node:assert/strict';
import configRaw from '../src/data/config.json' with { type: 'json' };
import heroesRaw from '../src/data/heroes.json' with { type: 'json' };
import { simulateBattle } from '../src/engine/battle.ts';
import {
  buildAllyTeam,
  comboBonus,
  factionCounteredBy,
  getActiveHeroCombos,
  getFactionCounterBonus,
  isFactionCounter,
} from '../src/engine/progress.ts';
import type { BattleUnitInput, GameConfig, HeroDef } from '../src/engine/types.ts';
import {
  createNewGame,
  getLineupBonds,
  teamPower,
} from '../src/state/gameState.ts';

const config = configRaw as GameConfig;
const heroes = heroesRaw as HeroDef[];

function makeUnit(
  id: string,
  name: string,
  faction: HeroDef['faction'],
): BattleUnitInput {
  return {
    id,
    name,
    faction,
    stats: { atk: 200, hp: 5000, def: 80, spd: 120 },
    skill: { name: '测试斩', type: '单体', target: 'enemy_single', power: 2.0 },
  };
}

test('P2-2 faction counter cycle 马军→步战→智谋→水军→马军 (+20%), 聚义 neutral, logs 【克制+20%】 and boosts actual damage by 20%', () => {
  // Verify full cycle + neutrality
  assert.equal(isFactionCounter('马军', '步战', config), true);
  assert.equal(isFactionCounter('步战', '智谋', config), true);
  assert.equal(isFactionCounter('智谋', '水军', config), true);
  assert.equal(isFactionCounter('水军', '马军', config), true);
  assert.equal(isFactionCounter('马军', '水军', config), false);
  assert.equal(isFactionCounter('聚义', '马军', config), false);
  assert.equal(isFactionCounter('马军', '聚义', config), false);
  assert.equal(getFactionCounterBonus('马军', '步战', config), 0.2);
  assert.equal(getFactionCounterBonus('聚义', '步战', config), 0);
  assert.equal(factionCounteredBy('马军', config), '水军');
  assert.equal(factionCounteredBy('聚义', config), null);

  // Deterministic battle damage check: fixed rng=0.5 (no variance bias, no crit)
  const fixedRng = () => 0.5;
  const counterBattle = simulateBattle(
    [makeUnit('ally-0', '林冲', '马军')],
    [makeUnit('enemy-0', '武松', '步战')],
    config,
    fixedRng,
  );
  const neutralBattle = simulateBattle(
    [makeUnit('ally-0', '林冲', '马军')],
    [makeUnit('enemy-0', '宋江', '聚义')],
    config,
    fixedRng,
  );

  const counterFirstHit = counterBattle.log.find(
    (e) => e.actorId === 'ally-0' && e.action === 'basic',
  );
  const neutralFirstHit = neutralBattle.log.find(
    (e) => e.actorId === 'ally-0' && e.action === 'basic',
  );
  assert.ok(counterFirstHit && neutralFirstHit);
  assert.equal(counterFirstHit.counterBonus, true);
  assert.ok(counterFirstHit.detail.includes('【克制+20%】'));
  assert.equal(neutralFirstHit.counterBonus, undefined);
  assert.ok(!neutralFirstHit.detail.includes('【克制+20%】'));

  const ratio = (counterFirstHit.damage ?? 0) / (neutralFirstHit.damage ?? 1);
  assert.ok(
    Math.abs(ratio - 1.2) < 0.02,
    `expected +20% counter damage ratio, got ${ratio.toFixed(4)}`,
  );
});

test('P2-2 classic Water Margin hero combos activate correctly and stack with faction bonds in buildAllyTeam & teamPower', () => {
  assert.ok((config.heroCombos?.length ?? 0) >= 6, 'should have at least 6 classic combos');

  // 1) 五虎上将 requires 3 of 5
  assert.equal(getActiveHeroCombos(['hero-05', 'hero-06'], config).length, 0);
  const wuhu = getActiveHeroCombos(['hero-05', 'hero-06', 'hero-07'], config);
  assert.equal(wuhu.length, 1);
  assert.equal(wuhu[0].id, 'wuhu');
  assert.equal(comboBonus(['hero-05', 'hero-06', 'hero-07'], config), 0.08);

  // 2) 忠义双绝 (宋江+卢俊义) + 主仆忠魂 (卢俊义+燕青) can stack cross-faction!
  const dual = getActiveHeroCombos(['hero-01', 'hero-02', 'hero-36'], config);
  assert.equal(dual.length, 2);
  assert.equal(comboBonus(['hero-01', 'hero-02', 'hero-36'], config), 0.15);

  // 3) Reflected in getLineupBonds, teamPower, and buildAllyTeam
  const base = createNewGame(1000, ['hero-01', 'hero-02']);
  const bonds = getLineupBonds(base, config, heroes);
  assert.equal(bonds.combos.length, 1);
  assert.equal(bonds.combos[0].name, '忠义双绝');
  // 聚义×2 (+5%) + 忠义双绝 (+8%) = +13%
  assert.equal(bonds.totalBonus, 0.13);

  const noComboState = createNewGame(1000, ['hero-01', 'hero-10']); // both 聚义 SSR, no combo
  const noComboBonds = getLineupBonds(noComboState, config, heroes);
  assert.equal(noComboBonds.combos.length, 0);
  assert.equal(noComboBonds.totalBonus, 0.05);

  const unitsWithCombo = buildAllyTeam(
    [{ heroId: 'hero-01', level: 10 }, { heroId: 'hero-02', level: 10 }],
    heroes,
    config,
  );
  const unitsSolo = buildAllyTeam([{ heroId: 'hero-01', level: 10 }], heroes, config);
  // 宋江 in combo gets +13% ATK over solo 宋江
  assert.ok(unitsWithCombo[0].stats.atk > Math.round(unitsSolo[0].stats.atk * 1.1));
  assert.ok(teamPower(base, config, heroes) > 0);
});
