import test from 'node:test';
import assert from 'node:assert/strict';
import configRaw from '../src/data/config.json' with { type: 'json' };
import heroesRaw from '../src/data/heroes.json' with { type: 'json' };
import { gachaPull } from '../src/engine/progress.ts';
import type { GameConfig, GachaState, HeroDef } from '../src/engine/types.ts';
import { createNewGame, pullGacha, setGachaWishlist } from '../src/state/gameState.ts';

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

test('P0-4 6A Monte Carlo (1000 SSR cycles): avg 18-22 pulls/SSR, max 30 hard pity, 0% off-banner, 40%/15%x4 wishlist weights', () => {
  const rng = mulberry32(20261231);
  const wishlist = ['hero-14', 'hero-06', 'hero-02', 'hero-04', 'hero-01'];
  const wishlistSet = new Set(wishlist);

  const cycles = 1000;
  let totalPulls = 0;
  let maxPullsForOneSsr = 0;
  let offBannerCount = 0;
  const slotHits = [0, 0, 0, 0, 0];

  let gState: GachaState = { pityCount: 0, totalPulls: 0, wishlist };
  for (let c = 0; c < cycles; c++) {
    let pullsThisCycle = 0;
    while (true) {
      pullsThisCycle += 1;
      const res = gachaPull(gState, 1, config, rng, heroes);
      gState = res.nextState;
      const item = res.results[0];
      assert.equal(res.silverCost, 0, 'Talisman gacha must not cost silver');
      assert.equal(res.talismanCost, 1);
      if (item.rarity === 'SSR') {
        totalPulls += pullsThisCycle;
        if (pullsThisCycle > maxPullsForOneSsr) {
          maxPullsForOneSsr = pullsThisCycle;
        }
        assert.ok(item.heroId !== null);
        if (!wishlistSet.has(item.heroId!)) {
          offBannerCount += 1;
        } else {
          const idx = wishlist.indexOf(item.heroId!);
          slotHits[idx] += 1;
        }
        break;
      }
      assert.ok(pullsThisCycle < 30, 'Must never exceed 30-pull hard pity');
    }
  }

  const avgPullsPerSsr = totalPulls / cycles;
  assert.ok(
    avgPullsPerSsr >= 18 && avgPullsPerSsr <= 22,
    `Expected avg pulls/SSR in [18, 22], got ${avgPullsPerSsr.toFixed(2)}`,
  );
  assert.ok(maxPullsForOneSsr <= 30, `Max pulls for SSR ${maxPullsForOneSsr} must be <= 30`);
  assert.equal(offBannerCount, 0, 'Off-banner SSR count must be strictly 0 (100% wishlist)');

  // 1 主心愿 40% + 4 副心愿各 15%
  const mainRatio = slotHits[0] / cycles;
  assert.ok(
    mainRatio >= 0.34 && mainRatio <= 0.46,
    `Main wishlist slot hit ratio ${(mainRatio * 100).toFixed(1)}% should be ~40%`,
  );
  for (let i = 1; i < 5; i++) {
    const subRatio = slotHits[i] / cycles;
    assert.ok(
      subRatio >= 0.1 && subRatio <= 0.2,
      `Sub wishlist slot ${i} hit ratio ${(subRatio * 100).toFixed(1)}% should be ~15%`,
    );
  }
});

test('P0-4 newbie first ten-pull guarantees faction SSR and setGachaWishlist validates SSR-only slots', () => {
  const s0 = createNewGame(1_700_000_000_000, undefined, 1, {
    mode: 'normal',
    faction: '马军',
  });
  assert.equal(s0.talismans, 10);
  assert.equal(s0.firstTenDone, false);

  // Even with worst RNG (0.99), first ten-pull must yield an SSR of 马军!
  const firstTen = pullGacha(s0, 10, () => 0.99, config, heroes);
  assert.equal(firstTen.ok, true);
  assert.equal(firstTen.nextState.silver, s0.silver, 'Silver must remain untouched');
  assert.equal(firstTen.nextState.talismans, 0);
  assert.equal(firstTen.nextState.firstTenDone, true);
  const ssrItem = firstTen.items.find((it) => it.rarity === 'SSR');
  assert.ok(ssrItem && ssrItem.hero, 'First ten-pull must guarantee an SSR');
  assert.equal(ssrItem!.hero!.faction, '马军');

  // setGachaWishlist rejects SR heroes and accepts valid SSR heroes
  const badWl = setGachaWishlist(firstTen.nextState, ['hero-40'], heroes, config);
  assert.equal(badWl.ok, false);
  const goodWl = setGachaWishlist(
    firstTen.nextState,
    ['hero-02', 'hero-01', 'hero-03', 'hero-04', 'hero-05'],
    heroes,
    config,
  );
  assert.equal(goodWl.ok, true);
  assert.deepEqual(goodWl.nextState.gacha.wishlist, [
    'hero-02',
    'hero-01',
    'hero-03',
    'hero-04',
    'hero-05',
  ]);
});
