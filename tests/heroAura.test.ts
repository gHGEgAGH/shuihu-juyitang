import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import heroesRaw from '../src/data/heroes.json' with { type: 'json' };
import type { HeroDef } from '../src/engine/types.ts';
import {
  formatCompactStars,
  getHeroAura,
  getStarRealmTrack,
  hasHeroAura,
  HERO_AURA,
  HERO_AURA_MOTIFS,
  HERO_AURA_TIERS,
  heroAuraMotifClass,
  heroAuraProps,
  heroAuraTier,
  heroAuraVars,
  type HeroAuraTier,
} from '../src/ui/heroAura.ts';

const heroes = heroesRaw as HeroDef[];
const HEX_COLOR_RE = /^#[0-9a-f]{6}$/;
const VALID_MOTIFS = new Set<string>(HERO_AURA_MOTIFS);

test('HERO_AURA covers all 108 playable heroes with valid 3-color hex palettes and motifs', () => {
  assert.equal(heroes.length, 108);
  assert.equal(Object.keys(HERO_AURA).length, 108);

  for (const hero of heroes) {
    const aura = getHeroAura(hero.id);
    assert.ok(aura, `missing aura entry for ${hero.id} (${hero.name})`);
    assert.match(aura.c1, HEX_COLOR_RE, `${hero.id} c1 invalid: ${aura.c1}`);
    assert.match(aura.c2, HEX_COLOR_RE, `${hero.id} c2 invalid: ${aura.c2}`);
    assert.match(aura.c3, HEX_COLOR_RE, `${hero.id} c3 invalid: ${aura.c3}`);
    assert.equal(
      VALID_MOTIFS.has(aura.motif),
      true,
      `${hero.id} motif invalid: ${aura.motif}`,
    );
  }
});

test('getHeroAura returns null for unknown or prototype hero ids', () => {
  assert.equal(getHeroAura('hero-999'), null);
  assert.equal(getHeroAura('unknown'), null);
  assert.equal(getHeroAura(''), null);
  assert.equal(getHeroAura('toString'), null);
});

test('heroAuraTier maps 20★ linearly across 1..6 (only 20★ reaches tier 6), supports legacy 6★ and custom starMax', () => {
  // Default 20★ exact buckets: 1~4→1, 5~8→2, 9~12→3, 13~16→4, 17~19→5, 20→6
  for (let s = 1; s <= 4; s += 1) assert.equal(heroAuraTier(s), 1);
  for (let s = 5; s <= 8; s += 1) assert.equal(heroAuraTier(s), 2);
  for (let s = 9; s <= 12; s += 1) assert.equal(heroAuraTier(s), 3);
  for (let s = 13; s <= 16; s += 1) assert.equal(heroAuraTier(s), 4);
  for (let s = 17; s <= 19; s += 1) assert.equal(heroAuraTier(s), 5);
  assert.equal(heroAuraTier(20), 6);
  assert.equal(heroAuraTier(25), 6);
  assert.equal(heroAuraTier(0), 1);

  // Explicit starMax = 6 maps 1..6 directly
  assert.equal(heroAuraTier(1, { starMax: 6 }), 1);
  assert.equal(heroAuraTier(2, { starMax: 6 }), 2);
  assert.equal(heroAuraTier(3, { starMax: 6 }), 3);
  assert.equal(heroAuraTier(4, { starMax: 6 }), 4);
  assert.equal(heroAuraTier(5, { starMax: 6 }), 5);
  assert.equal(heroAuraTier(6, { starMax: 6 }), 6);
  assert.equal(heroAuraTier(7, { starMax: 6 }), 6);
  assert.equal(heroAuraTier(0, { starMax: 6 }), 1);
  assert.equal(heroAuraTier(-3, { starMax: 6 }), 1);
  assert.equal(heroAuraTier(Number.NaN, { starMax: 6 }), 1);

  // Proportional mapping when starMax varies (only star >= starMax hits tier 6)
  assert.equal(heroAuraTier(1, { starMax: 5 }), 1);
  assert.equal(heroAuraTier(4, { starMax: 5 }), 4);
  assert.equal(heroAuraTier(5, { starMax: 5 }), 6);
  assert.equal(heroAuraTier(1, { starMax: 3 }), 1);
  assert.equal(heroAuraTier(2, { starMax: 3 }), 3);
  assert.equal(heroAuraTier(3, { starMax: 3 }), 6);
  assert.equal(heroAuraTier(1, { starMax: 1 }), 6);

  // Compact 20★ formatter & realm slot track stay compact
  assert.equal(formatCompactStars(1, 20), '★');
  assert.equal(formatCompactStars(4, 20), '★★★★');
  assert.equal(formatCompactStars(5, 20), '✦ 5★');
  assert.equal(formatCompactStars(12, 20), '◆◆◆◆ 12★');
  assert.equal(formatCompactStars(16, 20), '❖❖❖❖ 16★');
  assert.equal(formatCompactStars(19, 20), '♛♛♛ 19★');
  assert.equal(formatCompactStars(20, 20), '♛♛♛♛ 20★');
  for (let s = 1; s <= 20; s += 1) {
    const track = getStarRealmTrack(s, 20);
    assert.ok(track.slots.length >= 1 && track.slots.length <= 4, `track at ${s}★ must have <=4 slots`);
    assert.ok(track.slots.includes(s));
  }
});

test('HERO_AURA_TIERS strictly increases power (<= 0.85), size, spin speed, and 1..6 layer unlocks', () => {
  const tiers: HeroAuraTier[] = [1, 2, 3, 4, 5, 6];
  let prevPower = 0;
  let prevSizePct = 0;
  let prevSpin = Number.POSITIVE_INFINITY;

  for (const t of tiers) {
    const cfg = HERO_AURA_TIERS[t];
    assert.equal(cfg.tier, t);
    assert.ok(cfg.power > prevPower, `tier ${t} power must increase`);
    assert.ok(cfg.power <= 0.85, `tier ${t} power must stay <= 0.85`);
    prevPower = cfg.power;

    const sizePct = Number.parseFloat(cfg.size);
    assert.ok(sizePct > prevSizePct, `tier ${t} size must increase`);
    prevSizePct = sizePct;

    if (t === 1) {
      assert.equal(cfg.spinSec, 0);
    } else {
      assert.ok(cfg.spinSec > 0 && cfg.spinSec < prevSpin, `tier ${t} spin must speed up`);
      prevSpin = cfg.spinSec;
    }

    assert.equal(cfg.hasHalo, t >= 2);
    assert.equal(cfg.hasSubLayers, t >= 3);
    assert.equal(cfg.hasRing, t >= 3);
    assert.equal(cfg.glow, t);
    assert.equal(cfg.hasStarTextFlow, t >= 4);
  }

  // Exact element unlocks per tier
  assert.equal(HERO_AURA_TIERS[1].rayCount, 0);
  assert.equal(HERO_AURA_TIERS[3].ringWidth, 1.5);
  assert.equal(HERO_AURA_TIERS[4].ringWidth, 2.5);
  assert.equal(HERO_AURA_TIERS[4].rayCount, 4);
  assert.equal(HERO_AURA_TIERS[4].rayStyle, 'short');
  assert.equal(HERO_AURA_TIERS[4].ribbonCount, 0);

  assert.equal(HERO_AURA_TIERS[5].ringWidth, 3);
  assert.equal(HERO_AURA_TIERS[5].rayCount, 4);
  assert.equal(HERO_AURA_TIERS[5].rayStyle, 'long');
  assert.equal(HERO_AURA_TIERS[5].ribbonCount, 1);
  assert.equal(HERO_AURA_TIERS[5].hasRing2, false);
  assert.equal(HERO_AURA_TIERS[5].hasWheel, false);
  assert.equal(HERO_AURA_TIERS[5].hasBloom, false);

  assert.equal(HERO_AURA_TIERS[6].label, '天虹');
  assert.equal(HERO_AURA_TIERS[6].rayCount, 8);
  assert.equal(HERO_AURA_TIERS[6].rayStyle, 'full');
  assert.equal(HERO_AURA_TIERS[6].ribbonCount, 4);
  assert.equal(HERO_AURA_TIERS[6].hasRing2, true);
  assert.equal(HERO_AURA_TIERS[6].hasWheel, true);
  assert.equal(HERO_AURA_TIERS[6].hasBloom, true);
  assert.equal(HERO_AURA_TIERS[6].hasPrismaticFrame, true);
});

test('hasHeroAura triggers for star >= 1 when config.starMax >= 1', () => {
  assert.equal(hasHeroAura(1, { starMax: 6 }), true);
  assert.equal(hasHeroAura(5, { starMax: 6 }), true);
  assert.equal(hasHeroAura(6, { starMax: 6 }), true);
  assert.equal(hasHeroAura(7, { starMax: 6 }), true);
  assert.equal(hasHeroAura(0, { starMax: 6 }), false);
  assert.equal(hasHeroAura(-1, { starMax: 6 }), false);
  assert.equal(hasHeroAura(1, { starMax: 0 }), false);
  assert.equal(hasHeroAura(0, { starMax: 0 }), false);
});

test('heroAuraVars, heroAuraMotifClass, and heroAuraProps produce tiered CSS vars and classes', () => {
  assert.deepEqual(heroAuraVars('hero-01'), {
    '--aura-1': '#8fd6ff',
    '--aura-2': '#b9f0e6',
    '--aura-3': '#ffd98a',
  });
  assert.deepEqual(heroAuraVars('hero-unknown'), {});

  assert.equal(heroAuraMotifClass('hero-01'), 'hero-aura--rain');
  assert.equal(heroAuraMotifClass('hero-14'), 'hero-aura--flame');
  assert.equal(heroAuraMotifClass('hero-30'), 'hero-aura--wave');
  assert.equal(heroAuraMotifClass('hero-unknown'), '');

  assert.equal(heroAuraProps('hero-unknown', 6, { starMax: 6 }), null);
  assert.equal(heroAuraProps('hero-unknown', 1, { starMax: 6 }), null);
  assert.equal(heroAuraProps('hero-06', 0, { starMax: 6 }), null);

  const tier1Aura = heroAuraProps('hero-06', 1, { starMax: 6 });
  assert.deepEqual(tier1Aura, {
    className: 'hero-aura hero-aura--s1 hero-aura--snow',
    style: {
      '--aura-1': '#cfe8ff',
      '--aura-2': '#7fb6ff',
      '--aura-3': '#ffffff',
      '--aura-power': '0.18',
      '--aura-size': '104%',
      '--aura-spin': '0s',
      '--aura-ring-w': '0px',
    },
    motif: 'snow',
    tier: 1,
    tierConfig: HERO_AURA_TIERS[1],
  });

  const maxAura = heroAuraProps('hero-06', 6, { starMax: 6 });
  assert.deepEqual(maxAura, {
    className: 'hero-aura hero-aura--s6 hero-aura--snow',
    style: {
      '--aura-1': '#cfe8ff',
      '--aura-2': '#7fb6ff',
      '--aura-3': '#ffffff',
      '--aura-power': '0.84',
      '--aura-size': '136%',
      '--aura-spin': '4.4s',
      '--aura-ring-w': '3px',
    },
    motif: 'snow',
    tier: 6,
    tierConfig: HERO_AURA_TIERS[6],
  });
});

test('src/index.css defines distinct CSS rules for all 6 aura tiers, 6★ elements, frames, and card glows', () => {
  const css = readFileSync(resolve('src/index.css'), 'utf8');
  for (const t of [1, 2, 3, 4, 5, 6]) {
    assert.match(css, new RegExp(`\\.hero-aura--s${t}\\b`));
    assert.match(css, new RegExp(`\\.hero-art-aura-s${t}\\b`));
    assert.match(css, new RegExp(`\\.starup-frame-f${t}\\b`));
  }
  assert.match(css, /\.hero-aura-ring\b/);
  assert.match(css, /\.hero-aura-ring2\b/);
  assert.match(css, /\.hero-aura-wheel\b/);
  assert.match(css, /\.hero-aura-bloom\b/);
  assert.match(css, /\.hero-aura-ribbons\b/);
  assert.match(css, /opacity:\s*var\(--aura-power/);
  assert.match(css, /var\(--aura-size/);
  assert.match(css, /var\(--aura-spin/);
});
