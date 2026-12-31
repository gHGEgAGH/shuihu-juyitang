import test from 'node:test';
import assert from 'node:assert/strict';
import heroesRaw from '../src/data/heroes.json' with { type: 'json' };
import configRaw from '../src/data/config.json' with { type: 'json' };
import {
  applyBondBonus,
  bondBonus,
  calcPower,
  canStarUp,
  gachaPull,
  idleIncome,
  idleRatePerMin,
  levelStats,
  offlineSettle,
  starUp,
  starUpCost,
} from '../src/engine/progress.ts';
import type { GameConfig, HeroDef } from '../src/engine/types.ts';

const heroes = heroesRaw as HeroDef[];
const config = configRaw as GameConfig;
const wusong = heroes.find((h) => h.name === '武松')!;

test('calcPower and levelStats scale exponentially with level (1.032^(lv-1)) and star (1.15^(star-1))', () => {
  const lv1 = levelStats(wusong, 1, config, 1);
  assert.deepEqual(lv1, { atk: 160, hp: 1200, def: 70, spd: 105 });
  assert.equal(calcPower(lv1, config), 980);

  // Lv11: 1.032^10
  const lv11 = levelStats(wusong, 11, config, 1);
  const f11 = Math.pow(1 + config.levelGrowth, 10);
  assert.deepEqual(lv11, {
    atk: Math.round(160 * f11),
    hp: Math.round(1200 * f11),
    def: Math.round(70 * f11),
    spd: Math.round(105 * f11),
  });

  // Clamped at levelCap (240)
  const lvCap = levelStats(wusong, config.levelCap, config, 1);
  const lvOver = levelStats(wusong, config.levelCap + 50, config, 1);
  assert.deepEqual(lvOver, lvCap);

  // 20-star multiplier: 1.15^19 = 14.23x
  const lv1Star20 = levelStats(wusong, 1, config, 20);
  assert.equal(lv1Star20.atk, Math.round(160 * Math.pow(config.starMult, 19)));
  assert.equal(lv1Star20.hp, Math.round(1200 * Math.pow(config.starMult, 19)));
  assert.ok(calcPower(lv1Star20, config) > calcPower(lv1, config) * 14);
});

test('bondBonus computes 2 / 3 / 5 faction thresholds and combinations', () => {
  assert.equal(
    bondBonus(
      [
        { faction: '聚义' },
        { faction: '马军' },
        { faction: '水军' },
        { faction: '智谋' },
        { faction: '步战' },
      ],
      config,
    ),
    0,
  );
  assert.equal(
    bondBonus([{ faction: '马军' }, { faction: '马军' }], config),
    0.05,
  );
  assert.equal(
    bondBonus(
      [{ faction: '步战' }, { faction: '步战' }, { faction: '步战' }],
      config,
    ),
    0.1,
  );
  assert.equal(
    bondBonus(
      [
        { faction: '马军' },
        { faction: '马军' },
        { faction: '马军' },
        { faction: '马军' },
        { faction: '马军' },
      ],
      config,
    ),
    0.2,
  );
  // 2 + 3 combo = 0.05 + 0.10 = 0.15
  assert.equal(
    bondBonus(
      [
        { faction: '聚义' },
        { faction: '聚义' },
        { faction: '水军' },
        { faction: '水军' },
        { faction: '水军' },
      ],
      config,
    ),
    0.15,
  );

  const boosted = applyBondBonus(wusong.base, 0.2);
  assert.equal(boosted.atk, 192);
  assert.equal(boosted.hp, 1440);
});

test('starUpCost, canStarUp, and starUp enforce requirements up to 20★ max star', () => {
  assert.deepEqual(starUpCost(1, config), { dup: 1, silver: 500 });
  assert.deepEqual(starUpCost(2, config), { dup: 1, silver: 1200 });
  assert.deepEqual(starUpCost(3, config), { dup: 1, silver: 2500 });
  assert.deepEqual(starUpCost(4, config), { dup: 2, silver: 5000 });
  assert.deepEqual(starUpCost(8, config), { dup: 3, silver: 38000 });
  assert.deepEqual(starUpCost(12, config), { dup: 4, silver: 195000 });
  assert.deepEqual(starUpCost(16, config), { dup: 6, silver: 950000 });
  assert.deepEqual(starUpCost(19, config), { dup: 8, silver: 3000000 });
  assert.equal(starUpCost(20, config), null);

  assert.equal(canStarUp(1, 0, 500, config), false);
  assert.equal(canStarUp(1, 1, 499, config), false);
  assert.equal(canStarUp(1, 1, 500, config), true);
  assert.equal(canStarUp(19, 7, 3000000, config), false);
  assert.equal(canStarUp(19, 8, 2999999, config), false);
  assert.equal(canStarUp(19, 8, 3000000, config), true);
  assert.equal(canStarUp(20, 99, 99999999, config), false);

  const initial = { star: 1, duplicates: 2, silver: 2000 };
  const step1 = starUp(initial, config);
  assert.equal(step1.ok, true);
  assert.equal(step1.star, 2);
  assert.equal(step1.duplicates, 1);
  assert.equal(step1.silver, 1500);
  // Original state is not mutated
  assert.equal(initial.star, 1);

  const step2 = starUp(
    { star: step1.star, duplicates: step1.duplicates, silver: step1.silver },
    config,
  );
  assert.equal(step2.ok, true);
  assert.equal(step2.star, 3);
  assert.equal(step2.duplicates, 0);
  assert.equal(step2.silver, 300);

  const step3 = starUp(
    { star: step2.star, duplicates: step2.duplicates, silver: step2.silver },
    config,
  );
  assert.equal(step3.ok, false);
  assert.equal(step3.star, 3);
});

test('idleIncome and offlineSettle apply exponential rate and 8h offline cap', () => {
  // P1-1 exp formula: S1 = 4/min, S5 = 13/min, S10 = 24/min
  assert.equal(idleRatePerMin(1, config), 4);
  assert.equal(idleRatePerMin(5, config), 13);
  assert.equal(idleRatePerMin(10, config), 24);
  assert.equal(idleIncome(10, 60, config), 24 * 60);
  assert.equal(idleIncome(1, 5, config), 4 * 5);

  const t0 = 1_700_000_000_000;
  // 2 hours = 120 min, stage 5 -> 13 * 120 = 1560 silver
  const twoHours = offlineSettle(t0, t0 + 2 * 3600 * 1000, 5, config);
  assert.equal(twoHours.capped, false);
  assert.equal(twoHours.effectiveMinutes, 120);
  assert.equal(twoHours.silver, 13 * 120);

  // 12 hours is capped at 8 hours (480 min) under default P1-1 config
  const twelveHours = offlineSettle(t0, t0 + 12 * 3600 * 1000, 5, config);
  assert.equal(twelveHours.capped, true);
  assert.equal(twelveHours.effectiveMinutes, 480);
  assert.equal(twelveHours.silver, 13 * 480);

  // Unlimited mode still works when offlineCapHours <= 0
  const unlimitedConfig = { ...config, offlineCapHours: 0 };
  const unlimRes = offlineSettle(t0, t0 + 12 * 3600 * 1000, 5, unlimitedConfig);
  assert.equal(unlimRes.capped, false);
  assert.equal(unlimRes.effectiveMinutes, 720);
  assert.equal(unlimRes.silver, 13 * 720);

  // Negative elapsed time yields 0
  const backInTime = offlineSettle(t0, t0 - 60000, 10, config);
  assert.equal(backInTime.silver, 0);
  assert.equal(backInTime.effectiveMinutes, 0);
});

test('gachaPull enforces ten-pull SR guarantee, soft pity from 21st pull, and 30-pull hard SSR pity (talismans)', () => {
  const alwaysHighRng = () => 0.99; // Always rolls R naturally

  // Ten-pull guarantee: 10 pulls with worst RNG must include at least 1 SR
  const tenPull = gachaPull(
    { pityCount: 0, totalPulls: 0 },
    10,
    config,
    alwaysHighRng,
    heroes,
  );
  assert.equal(tenPull.results.length, 10);
  assert.equal(tenPull.silverCost, 0);
  assert.equal(tenPull.talismanCost, 10);
  assert.equal(tenPull.nextState.pityCount, 10);
  assert.equal(tenPull.nextState.totalPulls, 10);
  assert.ok(
    tenPull.results.some((r) => r.rarity === 'SR' || r.rarity === 'SSR'),
    'Ten pull must guarantee at least one SR',
  );
  assert.equal(tenPull.results[9].rarity, 'SR');
  assert.equal(tenPull.results[9].isTenPullGuarantee, true);
  assert.ok(tenPull.results[9].heroId !== null);

  // Hard pity across persistent state: 29 single pulls -> all R, 30th pull -> guaranteed SSR
  let gachaState = { pityCount: 0, totalPulls: 0 };
  for (let i = 1; i <= 29; i++) {
    const res = gachaPull(gachaState, 1, config, alwaysHighRng, heroes);
    assert.equal(res.results[0].rarity, 'R');
    gachaState = res.nextState;
    assert.equal(gachaState.pityCount, i);
  }
  const thirtieth = gachaPull(gachaState, 1, config, alwaysHighRng, heroes);
  assert.equal(thirtieth.results[0].rarity, 'SSR');
  assert.equal(thirtieth.results[0].isPity, true);
  assert.ok(thirtieth.results[0].heroId !== null);
  assert.equal(thirtieth.nextState.pityCount, 0);
  assert.equal(thirtieth.nextState.totalPulls, 30);

  // Natural SSR resets pity count immediately
  const luckyRng = () => 0.005; // < 0.025 -> SSR
  const lucky = gachaPull({ pityCount: 15, totalPulls: 15 }, 1, config, luckyRng, heroes);
  assert.equal(lucky.results[0].rarity, 'SSR');
  assert.equal(lucky.results[0].isPity, false);
  assert.equal(lucky.nextState.pityCount, 0);
});
