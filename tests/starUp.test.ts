import test from 'node:test';
import assert from 'node:assert/strict';
import { calcPower, levelStats } from '../src/engine/progress.ts';
import { DEFAULT_CONFIG, DEFAULT_HEROES } from '../src/state/gameState.ts';
import {
  buildStarUpPreview,
  formatStarMultiplier,
  formatStarUpButtonLabel,
  formatStarUpSuccessBanner,
  getStarRankTier,
  MAX_STAR_STATUS_TEXT,
  STAR_UP_CEREMONY_DURATION_MS,
} from '../src/ui/starUpMeta.ts';

const wuSong = DEFAULT_HEROES.find((h) => h.id === 'hero-14')!;

test('buildStarUpPreview computes exact engine power delta, multiplier, and shortfall reasons', () => {
  const ready = buildStarUpPreview(
    wuSong,
    { level: 10, star: 1, duplicates: 1 },
    500,
    DEFAULT_CONFIG,
  );
  const expectedBefore = calcPower(levelStats(wuSong, 10, DEFAULT_CONFIG, 1), DEFAULT_CONFIG);
  const expectedAfter = calcPower(levelStats(wuSong, 10, DEFAULT_CONFIG, 2), DEFAULT_CONFIG);

  assert.equal(ready.isMaxStar, false);
  assert.equal(ready.canPromote, true);
  assert.equal(ready.nextStar, 2);
  assert.equal(ready.currentPower, expectedBefore);
  assert.equal(ready.nextPower, expectedAfter);
  assert.equal(ready.powerDelta, expectedAfter - expectedBefore);
  assert.equal(ready.dupMissing, 0);
  assert.equal(ready.silverMissing, 0);
  assert.deepEqual(ready.missingReasons, []);
  assert.equal(formatStarMultiplier(ready.currentMult), '×1');
  assert.equal(formatStarMultiplier(ready.nextMult!), '×1.25');
  assert.equal(formatStarUpButtonLabel(ready), '升星 · 碎片 1 / 500 两');

  const lackingBoth = buildStarUpPreview(
    wuSong,
    { level: 10, star: 2, duplicates: 1 },
    1200,
    DEFAULT_CONFIG,
  );
  assert.equal(lackingBoth.canPromote, false);
  assert.equal(lackingBoth.dupMissing, 1);
  assert.equal(lackingBoth.silverMissing, 800);
  assert.deepEqual(lackingBoth.missingReasons, ['碎片差 1', '银两差 800 两']);
  assert.equal(formatStarUpButtonLabel(lackingBoth), '升星 · 碎片 2 / 2000 两');
});

test('buildStarUpPreview handles 5★ -> 6★ holo milestone, 6★ -> 10★ awakening, and max star (10★) state cleanly', () => {
  assert.equal(DEFAULT_CONFIG.starMax, 10);
  assert.equal(MAX_STAR_STATUS_TEXT, '已臻天罡无极');

  const toSix = buildStarUpPreview(
    wuSong,
    { level: 60, star: 5, duplicates: 5 },
    30000,
    DEFAULT_CONFIG,
  );
  assert.equal(toSix.isMaxStar, false);
  assert.equal(toSix.canPromote, true);
  assert.equal(toSix.nextStar, 6);
  assert.deepEqual(toSix.cost, { dup: 5, silver: 30000 });
  assert.equal(formatStarUpButtonLabel(toSix), '升星 · 碎片 5 / 30000 两');

  const toSeven = buildStarUpPreview(
    wuSong,
    { level: 100, star: 6, duplicates: 5 },
    60000,
    DEFAULT_CONFIG,
  );
  assert.equal(toSeven.isMaxStar, false);
  assert.equal(toSeven.canPromote, true);
  assert.equal(toSeven.nextStar, 7);
  assert.deepEqual(toSeven.cost, { dup: 5, silver: 60000 });

  const maxed = buildStarUpPreview(
    wuSong,
    { level: 200, star: DEFAULT_CONFIG.starMax, duplicates: 99 },
    9999999,
    DEFAULT_CONFIG,
  );

  assert.equal(maxed.maxStar, 10);
  assert.equal(maxed.isMaxStar, true);
  assert.equal(maxed.canPromote, false);
  assert.equal(maxed.nextStar, null);
  assert.equal(maxed.nextPower, null);
  assert.equal(maxed.powerDelta, 0);
  assert.equal(maxed.cost, null);
  assert.equal(formatStarUpButtonLabel(maxed), MAX_STAR_STATUS_TEXT);
});

test('star rank tiers vary across 1★–10★, match 6★ holo & 7-10★ awakening copy, and ceremony duration stays within 1.6s', () => {
  assert.ok(
    STAR_UP_CEREMONY_DURATION_MS > 0 && STAR_UP_CEREMONY_DURATION_MS <= 1600,
    `Ceremony duration ${STAR_UP_CEREMONY_DURATION_MS}ms must be <= 1600ms`,
  );

  const tier1 = getStarRankTier(1);
  assert.equal(tier1.seal, '初入');
  assert.equal(tier1.seatLabel, '第 1 阶 · 初入聚义');
  assert.equal(tier1.headline, '天罡星位 · 初入聚义');
  assert.equal(tier1.flavor, '初上梁山，星位初定，一点微光随行。');

  const tiers2to10 = [2, 3, 4, 5, 6, 7, 8, 9, 10].map((star) => getStarRankTier(star));
  const headlines = new Set(tiers2to10.map((t) => t.headline));
  const seals = new Set(tiers2to10.map((t) => t.seal));
  const flavors = new Set(tiers2to10.map((t) => t.flavor));
  assert.equal(headlines.size, 9);
  assert.equal(seals.size, 9);
  assert.equal(flavors.size, 9);

  const tier5 = getStarRankTier(5);
  assert.equal(tier5.seal, '正位');
  assert.equal(tier5.seatLabel, '第 5 阶 · 星宿圆满');

  const tier6 = getStarRankTier(6);
  assert.equal(tier6.seal, '天位');
  assert.equal(tier6.seatLabel, '第 6 阶 · 炫彩金卡');
  assert.equal(tier6.headline, '天罡星位 +1 · 天虹加身');

  const tier10 = getStarRankTier(10);
  assert.equal(tier10.seal, '无极');
  assert.ok(tier10.seatLabel.includes('天罡觉醒'));

  // Clamping out-of-range stars
  assert.equal(getStarRankTier(0).star, 1);
  assert.equal(getStarRankTier(15).star, 10);

  const banner = formatStarUpSuccessBanner(wuSong.name, 6, 885);
  assert.ok(banner.includes('武松'));
  assert.ok(banner.includes('6★'));
  assert.ok(banner.includes('天虹加身'));
  assert.ok(banner.includes('+885'));
});
