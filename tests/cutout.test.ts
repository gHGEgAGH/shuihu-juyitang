import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import heroesRaw from '../src/data/heroes.json' with { type: 'json' };
import type { BattleLogEntry, HeroDef } from '../src/engine/types.ts';
import {
  COMPACT_CUTIN_MAX_PER_BATTLE,
  cutoutUrl,
  findHeroIdByName,
  hasHeroCutout,
  isUltLogEntry,
  resolveUltCutinDuration,
  shouldTriggerUltCutin,
  ULT_CUTIN_DURATION_MS,
  ULT_CUTIN_REDUCED_DURATION_MS,
  ultCaption,
  ultDedupeKey,
} from '../src/ui/cutout.ts';

const heroes = heroesRaw as HeroDef[];
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, '..');

test('cutoutUrl encodes hero names with BASE_URL prefix and handles blank input', () => {
  assert.equal(
    cutoutUrl('武松'),
    `/art/cutout/${encodeURIComponent('武松')}.webp`,
  );
  assert.equal(
    cutoutUrl(' 鲁智深 '),
    `/art/cutout/${encodeURIComponent('鲁智深')}.webp`,
  );
  assert.equal(cutoutUrl(''), '');
  assert.equal(cutoutUrl('   '), '');
});

test('all 48 original heroes resolve to existing cutout webp files and new 地煞 fall back gracefully', () => {
  assert.equal(heroes.length, 108);
  const original48 = heroes.slice(0, 48);
  const batch1Disha = heroes.slice(48);
  for (const hero of original48) {
    assert.equal(hasHeroCutout(hero.name), true, `expected cutout for ${hero.name}`);
    assert.equal(findHeroIdByName(hero.name), hero.id);
    const url = cutoutUrl(hero.name);
    const decodedRel = decodeURIComponent(url.replace(/^\//, ''));
    const fullPath = path.join(projectRoot, 'public', decodedRel);
    assert.equal(
      fs.existsSync(fullPath),
      true,
      `missing cutout file for ${hero.name}: ${fullPath}`,
    );
  }
  for (const hero of batch1Disha) {
    assert.equal(findHeroIdByName(hero.name), hero.id);
    assert.equal(hasHeroCutout(hero.name), false, `new 地煞 ${hero.name} uses text+aura fallback`);
  }
  assert.equal(hasHeroCutout('山贼喽啰'), false);
  assert.equal(hasHeroCutout(''), false);
  assert.equal(findHeroIdByName('山贼喽啰'), null);
});

test('ultCaption formats compact 20★ stars without overflow and preserves 6★ compatibility', () => {
  // Default 20★ compact display: 1~4★ uses ★, 5~20★ uses segmented realm glyph + star count
  const cap3 = ultCaption(3, '  及时雨  ');
  assert.deepEqual(cap3, {
    star: 3,
    starsText: '★★★',
    skillName: '及时雨',
  });
  assert.deepEqual(Object.keys(cap3).sort(), ['skillName', 'star', 'starsText']);

  const cap6Default = ultCaption(6, '倒拔垂杨柳');
  assert.deepEqual(cap6Default, {
    star: 6,
    starsText: '✦✦ 6★',
    skillName: '倒拔垂杨柳',
  });

  const cap20 = ultCaption(20, '行者');
  assert.deepEqual(cap20, {
    star: 20,
    starsText: '♛♛♛♛ 20★',
    skillName: '行者',
  });

  // Never overflows across 1..20★
  for (let s = 1; s <= 20; s += 1) {
    const c = ultCaption(s, '测试大招');
    assert.equal(c.star, s);
    assert.ok(c.starsText.length <= 9, `star ${s} text "${c.starsText}" must stay compact`);
  }

  // Backward-compatible explicit starMax = 6
  const cap6Legacy = ultCaption(6, '倒拔垂杨柳', 6);
  assert.deepEqual(cap6Legacy, {
    star: 6,
    starsText: '★★★★★★',
    skillName: '倒拔垂杨柳',
  });

  // Clamping & invalid star fallback
  assert.equal(ultCaption(0, '豹子头').starsText, '★');
  assert.equal(ultCaption(-2, '豹子头').star, 1);
  assert.equal(ultCaption(Number.NaN, '豹子头').star, 1);
  assert.equal(ultCaption(25, '豹子头').star, 20);
  assert.equal(ultCaption(9, '豹子头', 6).starsText, '★★★★★★');
});

test('isUltLogEntry, ultDedupeKey, and resolveUltCutinDuration match battle log contract', () => {
  const skillEntry: BattleLogEntry = {
    round: 3,
    actorId: 'ally-0-hero-13',
    actorName: '鲁智深',
    actorSide: 'ally',
    action: 'skill',
    skillName: '倒拔垂杨柳',
    skillType: '群攻',
    targets: ['stage-1-enemy-0-hero-40'],
    damage: 420,
    detail: '鲁智深 施放【倒拔垂杨柳】群攻，共造成 420 点伤害',
  };
  const basicEntry: BattleLogEntry = {
    round: 1,
    actorId: 'ally-0-hero-13',
    actorName: '鲁智深',
    actorSide: 'ally',
    action: 'basic',
    targets: ['stage-1-enemy-0-hero-40'],
    damage: 150,
    detail: '鲁智深 普攻 宣赞，造成 150 点伤害',
  };
  const counterEntry: BattleLogEntry = {
    round: 2,
    actorId: 'stage-1-enemy-0-hero-40',
    actorName: '宣赞',
    actorSide: 'enemy',
    action: 'counter',
    targets: ['ally-0-hero-13'],
    damage: 80,
    detail: '宣赞 反击 鲁智深 造成 80 点伤害',
  };

  assert.equal(isUltLogEntry(skillEntry), true);
  assert.equal(isUltLogEntry(basicEntry), false);
  assert.equal(isUltLogEntry(counterEntry), false);
  assert.equal(isUltLogEntry(null), false);
  assert.equal(
    ultDedupeKey(skillEntry),
    'ally-0-hero-13::倒拔垂杨柳',
  );
  assert.equal(resolveUltCutinDuration(false), ULT_CUTIN_DURATION_MS);
  assert.equal(resolveUltCutinDuration(true), ULT_CUTIN_REDUCED_DURATION_MS);
  assert.ok(ULT_CUTIN_DURATION_MS >= 600 && ULT_CUTIN_DURATION_MS <= 800);
  assert.equal(ULT_CUTIN_REDUCED_DURATION_MS, 300);

  // P0-2 compact Cutin mode: max 2 per battle, only core ally / boss enemy once each
  assert.equal(COMPACT_CUTIN_MAX_PER_BATTLE, 2);
  const played = new Set<string>();
  assert.equal(
    shouldTriggerUltCutin(skillEntry, {
      mode: 'off',
      playedCount: 0,
      coreAllyId: 'ally-0-hero-13',
      bossEnemyId: null,
      playedActors: played,
    }),
    false,
  );
  assert.equal(
    shouldTriggerUltCutin(skillEntry, {
      mode: 'compact',
      playedCount: 0,
      coreAllyId: 'ally-0-hero-13',
      bossEnemyId: null,
      playedActors: played,
    }),
    true,
  );
  assert.equal(
    shouldTriggerUltCutin(skillEntry, {
      mode: 'compact',
      playedCount: 0,
      coreAllyId: 'ally-1-hero-14',
      bossEnemyId: null,
      playedActors: played,
    }),
    false,
  );
  played.add('ally-0-hero-13');
  assert.equal(
    shouldTriggerUltCutin(skillEntry, {
      mode: 'compact',
      playedCount: 1,
      coreAllyId: 'ally-0-hero-13',
      bossEnemyId: null,
      playedActors: played,
    }),
    false,
  );
});
