import test from 'node:test';
import assert from 'node:assert/strict';
import heroesRaw from '../src/data/heroes.json' with { type: 'json' };
import {
  autoArrangeLineup,
  classifyHeroRole,
  FORMATION_SLOTS,
  FRONT_ROW_SIZE,
  isFrontRowIndex,
} from '../src/engine/formation.ts';
import type { HeroDef } from '../src/engine/types.ts';
import {
  autoArrangeLineupState,
  createNewGame,
  replaceLineupHero,
  setLineupOrder,
  swapLineupSlots,
  type PlayerState,
} from '../src/state/gameState.ts';

const heroes = heroesRaw as HeroDef[];
const heroMap = new Map(heroes.map((h) => [h.id, h]));

test('FORMATION_SLOTS defines 2 front-row and 3 back-row positions, and all 48 heroes classify cleanly', () => {
  assert.equal(FORMATION_SLOTS.length, 5);
  assert.equal(FRONT_ROW_SIZE, 2);
  assert.equal(isFrontRowIndex(0), true);
  assert.equal(isFrontRowIndex(1), true);
  assert.equal(isFrontRowIndex(2), false);
  assert.equal(isFrontRowIndex(3), false);
  assert.equal(isFrontRowIndex(4), false);

  let tanks = 0;
  let dps = 0;
  let supports = 0;
  for (const h of heroes) {
    const cat = classifyHeroRole(h);
    if (cat === 'tank') tanks += 1;
    else if (cat === 'dps') dps += 1;
    else if (cat === 'support') supports += 1;
    else assert.fail(`unexpected category for ${h.name}`);
  }
  assert.ok(tanks >= 5, 'should have tanks');
  assert.ok(dps >= 15, 'should have dps');
  assert.ok(supports >= 8, 'should have supports');
  assert.equal(tanks + dps + supports, heroes.length);
});

test('autoArrangeLineup places tanks in front (0-1), core DPS in slot 2, and protects healer from back sniper (slot 4)', () => {
  // 故意打乱站位：安道全(治疗,hero-47)、卢俊义(输出·核心,hero-02)、关胜(前排坦克,hero-05)、呼延灼(坦克,hero-08)、燕青(刺客·反击,hero-36)
  const messy = ['hero-47', 'hero-02', 'hero-36', 'hero-08', 'hero-05'];
  const roster: PlayerState['roster'] = {};
  for (const id of messy) {
    roster[id] = {
      level: 10,
      star: 1,
      duplicates: 0,
      ascend: 0,
      equip: { weapon: null, armor: null, mount: null },
    };
  }

  const arranged = autoArrangeLineup(messy, heroMap, roster);
  assert.equal(arranged.length, 5);
  assert.deepEqual([...arranged].sort(), [...messy].sort());

  // 前排 0-1 必须是双坦（关胜、呼延灼）
  const frontSet = new Set(arranged.slice(0, 2));
  assert.equal(frontSet.has('hero-05'), true, '关胜 should be in front row');
  assert.equal(frontSet.has('hero-08'), true, '呼延灼 should be in front row');

  // 3号位（index 2）放最高输出核心卢俊义
  assert.equal(arranged[2], 'hero-02', '卢俊义 should take safest core DPS slot 3');

  // 4号位（index 3）保护脆皮治疗安道全，5号位（index 4）放带反击的燕青防切后排
  assert.equal(arranged[3], 'hero-47', '安道全 should be protected in slot 4');
  assert.equal(arranged[4], 'hero-36', '燕青 should guard slot 5 against back-row snipers');
});

test('swapLineupSlots swaps two positions immutably and rejects invalid indices', () => {
  const base = createNewGame(1_700_000_000_000, ['hero-13', 'hero-14', 'hero-22', 'hero-33', 'hero-36']);
  const snapshot = structuredClone(base);

  const res = swapLineupSlots(base, 0, 4);
  assert.equal(res.ok, true);
  assert.equal(res.nextState.lineup[0], base.lineup[4]);
  assert.equal(res.nextState.lineup[4], base.lineup[0]);
  assert.deepEqual(base, snapshot);

  const same = swapLineupSlots(base, 2, 2);
  assert.equal(same.ok, false);
  assert.equal(same.nextState, base);

  const oob = swapLineupSlots(base, -1, 2);
  assert.equal(oob.ok, false);
  assert.equal(oob.nextState, base);

  const oob2 = swapLineupSlots(base, 0, 5);
  assert.equal(oob2.ok, false);
  assert.equal(oob2.nextState, base);
});

test('setLineupOrder and autoArrangeLineupState validate permutation and reorder cleanly', () => {
  const base = createNewGame(1_700_000_000_000, ['hero-13', 'hero-14', 'hero-22', 'hero-33', 'hero-36']);
  // 反转初始阵容
  const reversed: PlayerState = {
    ...base,
    lineup: [...base.lineup].reverse(),
  };

  const arrangedRes = autoArrangeLineupState(reversed, heroes);
  assert.equal(arrangedRes.ok, true);
  assert.equal(arrangedRes.changed, true);
  // 鲁智深（hero-13，坦克）应该排在最前面
  assert.equal(arrangedRes.nextState.lineup[0], 'hero-13');

  // 再跑一次应为无变化
  const second = autoArrangeLineupState(arrangedRes.nextState, heroes);
  assert.equal(second.ok, true);
  assert.equal(second.changed, false);
  assert.equal(second.nextState, arrangedRes.nextState);

  // 非法排列应拒绝
  const invalid = setLineupOrder(base, ['hero-01', 'hero-14', 'hero-22', 'hero-33', 'hero-36']);
  assert.equal(invalid.ok, false);
  assert.equal(invalid.nextState, base);
});

test('replaceLineupHero swaps level and ascend together, and optionally swaps equipment', () => {
  const base = createNewGame(1_700_000_000_000, ['hero-13', 'hero-14', 'hero-22', 'hero-33', 'hero-36']);
  const state: PlayerState = {
    ...base,
    equipment: [
      { uid: 1, defId: 'eq-w-3', level: 4 },
      { uid: 2, defId: 'eq-a-2', level: 2 },
    ],
    nextEquipUid: 3,
    roster: {
      ...base.roster,
      'hero-13': {
        level: 26,
        star: 3,
        duplicates: 1,
        ascend: 2,
        equip: { weapon: 1, armor: 2, mount: null },
      },
      'hero-05': {
        level: 3,
        star: 1,
        duplicates: 0,
        ascend: 0,
        equip: { weapon: null, armor: null, mount: null },
      },
    },
  };

  // 默认 swapEquip=false：互换等级和阶数，装备不动
  const resNoEquip = replaceLineupHero(state, 'hero-05', 'hero-13');
  assert.equal(resNoEquip.ok, true);
  assert.deepEqual(resNoEquip.swappedLevels, { inLevel: 26, outLevel: 3 });
  assert.deepEqual(resNoEquip.swappedAscends, { inAscend: 2, outAscend: 0 });
  assert.equal(resNoEquip.swappedEquip, false);
  assert.equal(resNoEquip.nextState.roster['hero-05'].level, 26);
  assert.equal(resNoEquip.nextState.roster['hero-05'].ascend, 2);
  assert.equal(resNoEquip.nextState.roster['hero-13'].level, 3);
  assert.equal(resNoEquip.nextState.roster['hero-13'].ascend, 0);
  assert.deepEqual(resNoEquip.nextState.roster['hero-13'].equip, {
    weapon: 1,
    armor: 2,
    mount: null,
  });

  // 开启 swapEquip=true：等级、阶数、装备全部无损转移
  const resWithEquip = replaceLineupHero(state, 'hero-05', 'hero-13', {
    swapEquip: true,
  });
  assert.equal(resWithEquip.ok, true);
  assert.equal(resWithEquip.swappedEquip, true);
  assert.deepEqual(resWithEquip.nextState.roster['hero-05'].equip, {
    weapon: 1,
    armor: 2,
    mount: null,
  });
  assert.deepEqual(resWithEquip.nextState.roster['hero-13'].equip, {
    weapon: null,
    armor: null,
    mount: null,
  });
});
