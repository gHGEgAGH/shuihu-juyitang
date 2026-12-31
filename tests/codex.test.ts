import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import codexRaw from '../src/data/codex.json' with { type: 'json' };
import heroesRaw from '../src/data/heroes.json' with { type: 'json' };
import type { HeroDef } from '../src/engine/types.ts';
import type { CodexEntry } from '../src/ui/CodexDetailModal.tsx';

const codex = codexRaw as CodexEntry[];
const heroes = heroesRaw as HeroDef[];

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, '..');

test('codex.json has 108 entries with unique consecutive codex-001..codex-108 IDs, 36 天罡 and 72 地煞', () => {
  assert.equal(codex.length, 108);

  const idSet = new Set<string>();
  const nameSet = new Set<string>();
  let tiangangCount = 0;
  let dishaCount = 0;

  for (let i = 0; i < codex.length; i++) {
    const entry = codex[i];
    const expectedId = `codex-${String(i + 1).padStart(3, '0')}`;
    assert.equal(entry.id, expectedId, `index ${i} id mismatch`);
    idSet.add(entry.id);
    nameSet.add(entry.name);

    if (i < 36) {
      assert.equal(entry.rank, '天罡');
      assert.equal(entry.rarity, 'SSR');
      tiangangCount += 1;
    } else {
      assert.equal(entry.rank, '地煞');
      assert.equal(entry.rarity, 'SR');
      dishaCount += 1;
    }
  }

  assert.equal(idSet.size, 108);
  assert.equal(nameSet.size, 108);
  assert.equal(tiangangCount, 36);
  assert.equal(dishaCount, 72);
});

test('all 108 playable heroes in heroes.json are covered exactly once and playable flags are consistent', () => {
  const heroMap = new Map(heroes.map((h) => [h.id, h]));
  const playableEntries = codex.filter((c) => c.playable);
  assert.equal(playableEntries.length, 108);

  const coveredHeroIds = new Set<string>();
  for (const entry of codex) {
    assert.equal(entry.playable, entry.heroId !== null);
    if (entry.playable) {
      assert.ok(entry.heroId, `${entry.name} missing heroId`);
      const hero = heroMap.get(entry.heroId);
      assert.ok(hero, `heroId ${entry.heroId} not found in heroes.json`);
      assert.equal(entry.name, hero.name);
      assert.equal(entry.starName, hero.starName);
      assert.equal(entry.nickname, hero.nickname);
      assert.equal(entry.rarity, hero.rarity);
      assert.equal(entry.faction, hero.faction);
      coveredHeroIds.add(entry.heroId);
    } else {
      assert.equal(entry.heroId, null);
      assert.equal(entry.faction, null);
    }
  }

  assert.equal(coveredHeroIds.size, heroes.length);
  for (const hero of heroes) {
    assert.ok(coveredHeroIds.has(hero.id), `hero ${hero.id} (${hero.name}) not covered in codex`);
  }
});

test('all 108 entries have 小浣熊水浒卡 art pointing to existing webp files under public/art/shuihu_card', () => {
  const withArt = codex.filter((c) => c.art !== null);
  assert.equal(withArt.length, 108);
  assert.equal(withArt.length, codex.length);

  for (const entry of withArt) {
    assert.equal(entry.art, `/art/shuihu_card/${entry.name}.webp`);
    const relativePath = entry.art!.replace(/^\//, '');
    const fullPath = path.join(projectRoot, 'public', relativePath);
    assert.equal(fs.existsSync(fullPath), true, `missing art file: ${fullPath}`);
    assert.equal(path.basename(fullPath, '.webp'), entry.name);
  }

  // 旧《水浒叶子》版画目录应已移除
  const yeziDir = path.join(projectRoot, 'public', 'art', 'shuihu_yezi');
  assert.equal(fs.existsSync(yeziDir), false, 'legacy shuihu_yezi art dir should be removed');
});

test('spot-check canonical nicknames for 地煞 heroes', () => {
  const byName = new Map(codex.map((c) => [c.name, c]));
  const expected: Record<string, string> = {
    朱武: '神机军师',
    扈三娘: '一丈青',
    时迁: '鼓上蚤',
    安道全: '神医',
    黄信: '镇三山',
    段景住: '金毛犬',
  };

  for (const [name, nickname] of Object.entries(expected)) {
    const entry = byName.get(name);
    assert.ok(entry, `missing codex entry for ${name}`);
    assert.equal(entry.nickname, nickname);
  }
});

test('first 36 天罡 entries match heroes.json order, name, starName, and rarity', () => {
  const tiangangHeroes = heroes.slice(0, 36);
  const tiangangCodex = codex.slice(0, 36);

  assert.equal(tiangangHeroes.length, 36);
  assert.equal(tiangangCodex.length, 36);

  for (let i = 0; i < 36; i++) {
    const h = tiangangHeroes[i];
    const c = tiangangCodex[i];
    assert.equal(c.heroId, h.id);
    assert.equal(c.name, h.name);
    assert.equal(c.starName, h.starName);
    assert.equal(c.rarity, h.rarity);
    assert.equal(c.rank, '天罡');
    assert.equal(c.playable, true);
  }
});
