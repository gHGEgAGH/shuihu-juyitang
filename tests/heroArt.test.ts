import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import codexRaw from '../src/data/codex.json' with { type: 'json' };
import heroesRaw from '../src/data/heroes.json' with { type: 'json' };
import type { HeroDef } from '../src/engine/types.ts';
import type { CodexEntry } from '../src/ui/CodexDetailModal.tsx';
import { heroArtUrl } from '../src/ui/heroArt.ts';

const heroes = heroesRaw as HeroDef[];
const codex = codexRaw as CodexEntry[];

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, '..');

test('heroArtUrl formats standard card path and handles blank input', () => {
  assert.equal(heroArtUrl('宋江'), '/art/shuihu_card/宋江.webp');
  assert.equal(heroArtUrl(' 扈三娘 '), '/art/shuihu_card/扈三娘.webp');
  assert.equal(heroArtUrl(''), '');
  assert.equal(heroArtUrl('   '), '');
});

test('all 108 playable heroes resolve to existing webp card files via heroArtUrl', () => {
  assert.equal(heroes.length, 108);
  for (const hero of heroes) {
    const url = heroArtUrl(hero.name);
    assert.equal(url, `/art/shuihu_card/${hero.name}.webp`);
    const fullPath = path.join(projectRoot, 'public', url.replace(/^\//, ''));
    assert.equal(fs.existsSync(fullPath), true, `missing art for ${hero.name}: ${fullPath}`);
  }
});

test('heroArtUrl output matches codex.json art field for all 108 entries', () => {
  assert.equal(codex.length, 108);
  for (const entry of codex) {
    assert.equal(heroArtUrl(entry.name), entry.art);
  }
});
