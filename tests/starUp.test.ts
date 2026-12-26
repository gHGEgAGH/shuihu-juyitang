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

test('buildStarUpPreview handles max star (5★) state cleanly', () => {
  const maxed = buildStarUpPreview(
    wuSong,
    { level: 60, star: DEFAULT_CONFIG.starMax, duplicates: 9 },
    99999,
    DEFAULT_CONFIG,
  );

  assert.equal(maxed.isMaxStar, true);
  assert.equal(maxed.canPromote, false);
  assert.equal(maxed.nextStar, null);
  assert.equal(maxed.nextPower, null);
  assert.equal(maxed.powerDelta, 0);
  assert.equal(maxed.cost, null);
  assert.equal(formatStarUpButtonLabel(maxed), MAX_STAR_STATUS_TEXT);
});

test('star rank tiers vary across 2★–5★ and ceremony duration stays within 1.6s', () => {
  assert.ok(
    STAR_UP_CEREMONY_DURATION_MS > 0 && STAR_UP_CEREMONY_DURATION_MS <= 1600,
    `Ceremony duration ${STAR_UP_CEREMONY_DURATION_MS}ms must be <= 1600ms`,
  );

  const tiers = [2, 3, 4, 5].map((star) => getStarRankTier(star));
  const headlines = new Set(tiers.map((t) => t.headline));
  const seals = new Set(tiers.map((t) => t.seal));
  assert.equal(headlines.size, 4);
  assert.equal(seals.size, 4);
  assert.ok(tiers[3].headline.includes(MAX_STAR_STATUS_TEXT));

  const banner = formatStarUpSuccessBanner(wuSong.name, 3, 420);
  assert.ok(banner.includes('武松'));
  assert.ok(banner.includes('3★'));
  assert.ok(banner.includes('+420'));
});
