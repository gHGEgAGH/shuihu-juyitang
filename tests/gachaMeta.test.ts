import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_HEROES, type EnrichedGachaItem } from '../src/state/gameState.ts';
import {
  computePityTrail,
  GACHA_RECENT_STORAGE_KEY,
  loadRecentPulls,
  MAX_RECENT_PULLS,
  mergeRecentPulls,
  resolveFeaturedHero,
  saveRecentPulls,
  summarizePullItems,
} from '../src/ui/gachaMeta.ts';

function createMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    setItem(key: string, value: string) {
      map.set(key, value);
    },
  };
}

test('resolveFeaturedHero selects 武松 from DEFAULT_HEROES and falls back cleanly', () => {
  const fromDefault = resolveFeaturedHero(DEFAULT_HEROES);
  assert.equal(fromDefault.name, '武松');
  assert.equal(fromDefault.starName, '天伤星');
  assert.equal(fromDefault.tagLabel, '天伤星 · 行者武松');

  const withoutWusong = DEFAULT_HEROES.filter((h) => h.name !== '武松');
  const secondChoice = resolveFeaturedHero(withoutWusong);
  assert.equal(secondChoice.name, '宋江');
  assert.equal(secondChoice.tagLabel, '天魁星 · 及时雨宋江');

  const fallback = resolveFeaturedHero([]);
  assert.equal(fallback.name, '武松');
  assert.equal(fallback.tagLabel, '天伤星 · 行者武松');
});

test('computePityTrail computes ratio, remaining pulls, and lit star nodes accurately', () => {
  const zero = computePityTrail(0, 60);
  assert.equal(zero.percent, 0);
  assert.equal(zero.remaining, 60);
  assert.equal(zero.litCount, 0);
  assert.equal(zero.nodeStates.length, 12);

  const five = computePityTrail(5, 60);
  assert.equal(five.remaining, 55);
  assert.equal(five.percent, 8.3);
  assert.equal(five.litCount, 1);
  assert.equal(five.nodeStates[0], true);
  assert.equal(five.nodeStates[1], false);

  const half = computePityTrail(30, 60);
  assert.equal(half.remaining, 30);
  assert.equal(half.percent, 50);
  assert.equal(half.litCount, 6);

  const full = computePityTrail(60, 60);
  assert.equal(full.remaining, 1);
  assert.equal(full.percent, 100);
  assert.equal(full.litCount, 12);
});

test('summarizePullItems counts rarities, new heroes, and duplicates accurately', () => {
  const wusong = DEFAULT_HEROES.find((h) => h.name === '武松')!;
  const srHero = DEFAULT_HEROES.find((h) => h.rarity === 'SR')!;

  const items: EnrichedGachaItem[] = [
    {
      rarity: 'SSR',
      heroId: wusong.id,
      isPity: true,
      isTenPullGuarantee: false,
      isDuplicate: false,
      hero: wusong,
    },
    {
      rarity: 'SR',
      heroId: srHero.id,
      isPity: false,
      isTenPullGuarantee: true,
      isDuplicate: true,
      hero: srHero,
    },
    {
      rarity: 'R',
      heroId: null,
      isPity: false,
      isTenPullGuarantee: false,
      isDuplicate: false,
      hero: null,
    },
    {
      rarity: 'R',
      heroId: null,
      isPity: false,
      isTenPullGuarantee: false,
      isDuplicate: false,
      hero: null,
    },
  ];

  const summary = summarizePullItems(items);
  assert.deepEqual(summary, {
    ssrCount: 1,
    srCount: 1,
    rCount: 2,
    newCount: 1,
    dupCount: 1,
  });
});

test('recent pulls merge, deduplicate keeping latest, cap at 8, and round-trip storage safely', () => {
  const heroes = DEFAULT_HEROES.slice(0, 10);
  const items: EnrichedGachaItem[] = [
    ...heroes.map((hero) => ({
      rarity: hero.rarity,
      heroId: hero.id,
      isPity: false,
      isTenPullGuarantee: false,
      isDuplicate: false,
      hero,
    })),
    {
      rarity: 'R' as const,
      heroId: null,
      isPity: false,
      isTenPullGuarantee: false,
      isDuplicate: false,
      hero: null,
    },
    {
      rarity: heroes[0].rarity,
      heroId: heroes[0].id,
      isPity: false,
      isTenPullGuarantee: false,
      isDuplicate: true,
      hero: heroes[0],
    },
  ];

  const merged = mergeRecentPulls([], items);
  assert.equal(merged.length, MAX_RECENT_PULLS);
  // 最后一个重复抽到的 heroes[0] 应排在最前且去重
  assert.equal(merged[0].name, heroes[0].name);
  assert.equal(
    merged.filter((entry) => entry.name === heroes[0].name).length,
    1,
  );

  const storage = createMemoryStorage();
  assert.equal(saveRecentPulls(merged, storage), true);
  assert.deepEqual(loadRecentPulls(storage), merged);

  // 非法 JSON 与异常条目安全降级
  storage.setItem(GACHA_RECENT_STORAGE_KEY, '{broken');
  assert.deepEqual(loadRecentPulls(storage), []);

  storage.setItem(
    GACHA_RECENT_STORAGE_KEY,
    JSON.stringify([
      { name: '宋江', rarity: 'SSR' },
      { name: '宋江', rarity: 'SR' },
      { name: '', rarity: 'SSR' },
      { name: '非法', rarity: 'UR' },
      null,
    ]),
  );
  assert.deepEqual(loadRecentPulls(storage), [{ name: '宋江', rarity: 'SSR' }]);

  const brokenStorage = {
    getItem() {
      throw new Error('blocked');
    },
    setItem() {
      throw new Error('blocked');
    },
  };
  assert.deepEqual(loadRecentPulls(brokenStorage), []);
  assert.equal(saveRecentPulls(merged, brokenStorage), false);
});
