import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import configRaw from '../src/data/config.json' with { type: 'json' };
import type { GameConfig } from '../src/engine/types.ts';
import { isHoloStar } from '../src/ui/heroAura.ts';

const defaultConfig = configRaw as GameConfig;

test('isHoloStar returns false for 1..5★ and true for 6★..10★ under default config (holoStarThreshold=6, starMax=10)', () => {
  assert.equal(defaultConfig.starMax, 10);
  assert.equal(defaultConfig.holoStarThreshold, 6);

  for (const star of [1, 2, 3, 4, 5]) {
    assert.equal(
      isHoloStar(star, defaultConfig),
      false,
      `expected ${star}★ to not be holo`,
    );
  }

  for (const star of [6, 7, 8, 9, 10, 99]) {
    assert.equal(isHoloStar(star, defaultConfig), true, `expected ${star}★ to be holo`);
  }
});

test('isHoloStar handles invalid stars and custom starMax cleanly', () => {
  assert.equal(isHoloStar(0, defaultConfig), false);
  assert.equal(isHoloStar(-2, defaultConfig), false);
  assert.equal(isHoloStar(Number.NaN, defaultConfig), false);
  assert.equal(isHoloStar(Number.POSITIVE_INFINITY, defaultConfig), false);

  assert.equal(isHoloStar(4, { starMax: 5 }), false);
  assert.equal(isHoloStar(5, { starMax: 5 }), true);
  assert.equal(isHoloStar(6, { starMax: 5 }), true);

  assert.equal(isHoloStar(6, { starMax: 0 }), false);
  assert.equal(isHoloStar(6, { starMax: -1 }), false);
  assert.equal(isHoloStar(6, { starMax: Number.NaN }), false);
});

test('src/index.css defines holo gold card styles, 6★ rainbow aura layers, and reduced-motion rules', () => {
  const css = readFileSync(resolve('src/index.css'), 'utf8');

  assert.match(css, /\.holo-frame\b/);
  assert.match(css, /\.holo-frame::before\b/);
  assert.match(css, /\.holo-frame::after\b/);
  assert.match(css, /\.holo-card\b/);
  assert.match(css, /\.hero-card--holo\b/);
  assert.match(css, /\.holo-seal\b/);
  assert.match(css, /\.standee-card\.standee-card--holo\b/);
  assert.match(css, /\.hero-aura-prism-ring\b/);
  assert.match(css, /\.hero-aura-prism-conic\b/);
  assert.match(css, /\.hero-aura-gold-sparks\b/);
  assert.match(css, /@media\s*\(prefers-reduced-motion:\s*reduce\)[\s\S]*?\.holo-frame::before/);
});

test('all 5 target UI modules wire isHoloStar and holo card classes', () => {
  const targets = [
    'src/ui/HeroesTab.tsx',
    'src/ui/JuyitangTab.tsx',
    'src/ui/GachaTab.tsx',
    'src/ui/BattleView.tsx',
    'src/ui/StarUpModal.tsx',
  ];

  for (const relPath of targets) {
    const src = readFileSync(resolve(relPath), 'utf8');
    assert.match(src, /\bisHoloStar\b/, `${relPath} should use isHoloStar`);
    assert.match(src, /holo-(frame|card|seal)/, `${relPath} should apply holo styles`);
  }
});
