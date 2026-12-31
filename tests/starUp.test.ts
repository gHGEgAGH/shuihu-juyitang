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
  assert.equal(formatStarMultiplier(ready.nextMult!), '×1.15');
  assert.equal(formatStarUpButtonLabel(ready), '升星 · 碎片 1 / 500 两');

  const lackingBoth = buildStarUpPreview(
    wuSong,
    { level: 10, star: 4, duplicates: 1 },
    3200,
    DEFAULT_CONFIG,
  );
  assert.equal(lackingBoth.canPromote, false);
  assert.equal(lackingBoth.dupMissing, 1);
  assert.equal(lackingBoth.silverMissing, 1800);
  assert.equal(lackingBoth.crossesRealm, true);
  assert.equal(lackingBoth.nextRealm?.tier, 2);
  assert.deepEqual(lackingBoth.missingReasons, ['碎片差 1', '银两差 1800 两']);
  assert.equal(formatStarUpButtonLabel(lackingBoth), '升星 · 碎片 2 / 5000 两');
});

test('buildStarUpPreview handles 20★ realm breakthroughs (4→5★, 8→9★, 19→20★ holo) and max star (20★) cleanly', () => {
  assert.equal(DEFAULT_CONFIG.starMax, 20);
  assert.equal(MAX_STAR_STATUS_TEXT, '已臻天罡无极');

  const toAwaken = buildStarUpPreview(
    wuSong,
    { level: 80, star: 8, duplicates: 3 },
    38000,
    DEFAULT_CONFIG,
  );
  assert.equal(toAwaken.isMaxStar, false);
  assert.equal(toAwaken.canPromote, true);
  assert.equal(toAwaken.nextStar, 9);
  assert.equal(toAwaken.crossesRealm, true);
  assert.equal(toAwaken.nextRealm?.tier, 3);
  assert.deepEqual(toAwaken.cost, { dup: 3, silver: 38000 });
  assert.equal(formatStarUpButtonLabel(toAwaken), '升星 · 碎片 3 / 38000 两');

  const toHolo = buildStarUpPreview(
    wuSong,
    { level: 240, star: 19, duplicates: 8 },
    3000000,
    DEFAULT_CONFIG,
  );
  assert.equal(toHolo.isMaxStar, false);
  assert.equal(toHolo.canPromote, true);
  assert.equal(toHolo.nextStar, 20);
  assert.equal(toHolo.crossesRealm, true);
  assert.equal(toHolo.nextRealm?.tier, 6);
  assert.deepEqual(toHolo.cost, { dup: 8, silver: 3000000 });

  const maxed = buildStarUpPreview(
    wuSong,
    { level: 240, star: DEFAULT_CONFIG.starMax, duplicates: 99 },
    99999999,
    DEFAULT_CONFIG,
  );

  assert.equal(maxed.maxStar, 20);
  assert.equal(maxed.isMaxStar, true);
  assert.equal(maxed.canPromote, false);
  assert.equal(maxed.nextStar, null);
  assert.equal(maxed.nextPower, null);
  assert.equal(maxed.powerDelta, 0);
  assert.equal(maxed.cost, null);
  assert.equal(formatStarUpButtonLabel(maxed), MAX_STAR_STATUS_TEXT);
});

test('star rank tiers vary across 1★–20★, match 6 realms & 20★ holo copy, and ceremony duration stays within 1.6s', () => {
  assert.ok(
    STAR_UP_CEREMONY_DURATION_MS > 0 && STAR_UP_CEREMONY_DURATION_MS <= 1600,
    `Ceremony duration ${STAR_UP_CEREMONY_DURATION_MS}ms must be <= 1600ms`,
  );

  const tier1 = getStarRankTier(1);
  assert.equal(tier1.seal, '初入');
  assert.ok(tier1.seatLabel.includes('聚义新锐'));

  const tiers2to20 = Array.from({ length: 19 }, (_, i) => getStarRankTier(i + 2));
  const headlines = new Set(tiers2to20.map((t) => t.headline));
  const seals = new Set(tiers2to20.map((t) => t.seal));
  const flavors = new Set(tiers2to20.map((t) => t.flavor));
  assert.equal(headlines.size, 19);
  assert.equal(seals.size, 19);
  assert.equal(flavors.size, 19);

  const tier9 = getStarRankTier(9);
  assert.ok(tier9.seatLabel.includes('天罡觉醒'));

  const tier13 = getStarRankTier(13);
  assert.ok(tier13.seatLabel.includes('星宿化境'));

  const tier17 = getStarRankTier(17);
  assert.ok(tier17.seatLabel.includes('天魁极尊'));

  const tier20 = getStarRankTier(20);
  assert.equal(tier20.seal, '无极');
  assert.ok(tier20.seatLabel.includes('天虹炫彩金卡'));
  assert.ok(tier20.headline.includes('20★'));

  // Clamping out-of-range stars
  assert.equal(getStarRankTier(0).star, 1);
  assert.equal(getStarRankTier(25).star, 20);

  const banner = formatStarUpSuccessBanner(wuSong.name, 20, 88888);
  assert.ok(banner.includes('武松'));
  assert.ok(banner.includes('20★'));
  assert.ok(banner.includes('天虹炫彩金卡'));
  assert.ok(banner.includes('+88,888'));
});
