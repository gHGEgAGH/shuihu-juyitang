import test from 'node:test';
import assert from 'node:assert/strict';
import configRaw from '../src/data/config.json' with { type: 'json' };
import heroesRaw from '../src/data/heroes.json' with { type: 'json' };
import type { GameConfig, HeroDef } from '../src/engine/types.ts';
import { heroFinalStats, levelCapFor, levelStats } from '../src/engine/progress.ts';
import {
  ascendHero,
  createNewGame,
  levelUpHero,
  teamPower,
} from '../src/state/gameState.ts';

const config = configRaw as GameConfig;
const heroes = heroesRaw as HeroDef[];
const HERO_ID = 'hero-14';

function withHero(
  overrides: Partial<{ level: number; ascend: number }>,
  silver = 100_000,
  tokens = 10,
) {
  const base = createNewGame(1_700_000_000_000);
  return {
    ...base,
    silver,
    tokens,
    roster: {
      ...base.roster,
      [HERO_ID]: { ...base.roster[HERO_ID], ...overrides },
    },
  };
}

test('levelCapFor scales with ascend thresholds (10..240) and caps at config.levelCap', () => {
  assert.equal(levelCapFor(0, config), 10);
  assert.equal(levelCapFor(1, config), 20);
  assert.equal(levelCapFor(2, config), 40);
  assert.equal(levelCapFor(10, config), 200);
  assert.equal(levelCapFor(12, config), config.levelCap);
  assert.equal(levelCapFor(99, config), config.levelCap);
  assert.equal(levelCapFor(-3, config), 10);
});

test('ascendHero succeeds, deducts silver/tokens, increments ascend and is immutable', () => {
  const state = withHero({ level: 10, ascend: 0 }, 5000, 3);
  const res = ascendHero(state, HERO_ID, config);
  assert.equal(res.ok, true);
  assert.equal(res.nextState.roster[HERO_ID].ascend, 1);
  const cost = config.ascendCost['1'];
  assert.equal(res.nextState.silver, 5000 - cost.silver);
  assert.equal(res.nextState.tokens, 3 - cost.tokens);
  // original state untouched
  assert.equal(state.roster[HERO_ID].ascend, 0);
  assert.equal(state.silver, 5000);
});

test('ascendHero rejects insufficient level / tokens / silver / max ascend', () => {
  const lowLvState = withHero({ level: 9, ascend: 0 });
  const lowLv = ascendHero(lowLvState, HERO_ID, config);
  assert.equal(lowLv.ok, false);
  assert.match(lowLv.error ?? '', /Lv\.10/);
  assert.equal(lowLv.nextState, lowLvState);

  const noTokens = ascendHero(withHero({ level: 10, ascend: 0 }, 100_000, 0), HERO_ID, config);
  assert.equal(noTokens.ok, false);
  assert.match(noTokens.error ?? '', /军令不足/);

  const noSilver = ascendHero(withHero({ level: 10, ascend: 0 }, 0, 5), HERO_ID, config);
  assert.equal(noSilver.ok, false);
  assert.match(noSilver.error ?? '', /银两不足/);

  const maxed = ascendHero(
    withHero({ level: config.levelCap, ascend: config.ascendMax }, 10_000_000, 500),
    HERO_ID,
    config,
  );
  assert.equal(maxed.ok, false);
  assert.match(maxed.error ?? '', /最高阶/);

  // failed calls must not mutate the input state
  const state = withHero({ level: 10, ascend: 0 }, 100_000, 0);
  const res = ascendHero(state, HERO_ID, config);
  assert.equal(res.nextState, state);
  assert.equal(state.roster[HERO_ID].ascend, 0);
});

test('levelUpHero follows the ascend-gated level cap', () => {
  // ascend 0 -> cap Lv.10
  const atCap = withHero({ level: 10, ascend: 0 }, 100_000, 10);
  const blocked = levelUpHero(atCap, HERO_ID, config);
  assert.equal(blocked.ok, false);
  assert.match(blocked.error ?? '', /Lv\.10/);

  // after ascending to 1 -> can level again
  const ascended = ascendHero(atCap, HERO_ID, config);
  assert.equal(ascended.ok, true);
  const up = levelUpHero(ascended.nextState, HERO_ID, config);
  assert.equal(up.ok, true);
  assert.equal(up.nextState.roster[HERO_ID].level, 11);

  // ascend 1 -> cap Lv.20
  const cap20 = withHero({ level: 20, ascend: 1 }, 100_000, 10);
  const blocked20 = levelUpHero(cap20, HERO_ID, config);
  assert.equal(blocked20.ok, false);
  assert.match(blocked20.error ?? '', /Lv\.20/);
});

test('heroFinalStats applies exponential ascend bonus (1.15^ascend) and rounding', () => {
  const hero = heroes.find((h) => h.id === HERO_ID)!;
  const base = levelStats(hero, 12, config, 2);
  const got = heroFinalStats(hero, { level: 12, star: 2, ascend: 3, equipBonus: {} }, config);
  const mult = Math.pow(1 + config.ascendBonus, 3);
  assert.equal(got.atk, Math.round(base.atk * mult));
  assert.equal(got.hp, Math.round(base.hp * mult));
  assert.equal(got.def, Math.round(base.def * mult));
  assert.equal(got.spd, Math.round(base.spd * mult));
});

test('ascending raises teamPower', () => {
  const before = withHero({ level: 10, ascend: 0 }, 100_000, 10);
  const after = ascendHero(before, HERO_ID, config).nextState;
  assert.ok(teamPower(after, config, heroes) > teamPower(before, config, heroes));
});
