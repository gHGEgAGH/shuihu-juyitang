import test from 'node:test';
import assert from 'node:assert/strict';
import configRaw from '../src/data/config.json' with { type: 'json' };
import heroesRaw from '../src/data/heroes.json' with { type: 'json' };
import { createEmptyChestBag } from '../src/engine/chests.ts';
import {
  effectiveTokenExchangeCost,
  EVENTS_CONFIG,
  getAccountDayNumber,
  getWeeklyEventInfo,
} from '../src/engine/events.ts';
import type { GameConfig, HeroDef } from '../src/engine/types.ts';
import {
  buyTokenExchangeOffer,
  claimSevenDayTask,
  claimWeeklyMilestone,
  createNewGame,
  DEFAULT_EQUIPMENT,
  openChestAction,
  pullGacha,
} from '../src/state/gameState.ts';
import { load, save, type StorageLike } from '../src/state/storage.ts';

const config = configRaw as GameConfig;
const heroes = heroesRaw as HeroDef[];

function createMemoryStorage(): StorageLike {
  const m = new Map<string, string>();
  return {
    getItem: (k) => (m.has(k) ? m.get(k)! : null),
    setItem: (k, v) => {
      m.set(k, v);
    },
    removeItem: (k) => {
      m.delete(k);
    },
  };
}

test('P2-1 Seven-Day event unlocks strictly by account day (D1..D7) and awards shards, gear, and jade chests', () => {
  const day1 = new Date(2026, 11, 1, 10, 0, 0).getTime();
  const day3 = new Date(2026, 11, 3, 10, 0, 0).getTime();
  const day7 = new Date(2026, 11, 7, 10, 0, 0).getTime();

  assert.equal(getAccountDayNumber(day1, day1), 1);
  assert.equal(getAccountDayNumber(day1, day3), 3);
  assert.equal(getAccountDayNumber(day1, day7), 7);

  let state = {
    ...createNewGame(day1),
    maxStage: 100,
    towerMaxFloor: 50,
    gacha: { pityCount: 0, totalPulls: 100, wishlist: ['hero-14', 'hero-06', 'hero-02', 'hero-04', 'hero-01'] },
  };

  // On Day 1: D1 login task claimable, D3 task locked!
  const d1 = claimSevenDayTask(state, 'd1-login', day1);
  assert.equal(d1.ok, true);
  assert.equal(d1.nextState.talismans, state.talismans + 3);
  assert.equal(d1.nextState.chests?.iron, 2);
  state = d1.nextState;

  // Duplicate claim blocked
  assert.equal(claimSevenDayTask(state, 'd1-login', day1).ok, false);

  // D3 task rejected on Day 1, unlocked on Day 3 -> grants Q4 gear!
  assert.equal(claimSevenDayTask(state, 'd3-stage', day1).ok, false);
  const d3 = claimSevenDayTask(state, 'd3-stage', day3);
  assert.equal(d3.ok, true);
  assert.equal(d3.nextState.equipment.length, state.equipment.length + 1);
  state = d3.nextState;

  // D7 task unlocked on Day 7 -> grants jade chest + talismans
  assert.equal(claimSevenDayTask(state, 'd7-stage', day3).ok, false);
  const d7 = claimSevenDayTask(state, 'd7-stage', day7);
  assert.equal(d7.ok, true);
  assert.equal(d7.nextState.chests?.jade, 1);

  // Persist & reload cleanly
  const mem = createMemoryStorage();
  assert.equal(save(d7.nextState, mem), true);
  const loaded = load(mem);
  assert.ok(loaded);
  assert.deepEqual(loaded!.sevenDayClaimed, d7.nextState.sevenDayClaimed);
});

test('P2-1 Weekly 3-week cycle rotates chest_week -> gacha_week -> market_week automatically across weeks and token exchange drains surplus tokens', () => {
  // Find three consecutive Mondays covering all 3 rotation themes
  const baseMon = new Date(2026, 11, 7, 10, 0, 0).getTime(); // Mon Dec 7 2026
  const weekMs = 7 * 86_400_000;
  const w0 = getWeeklyEventInfo(baseMon);
  const w1 = getWeeklyEventInfo(baseMon + weekMs);
  const w2 = getWeeklyEventInfo(baseMon + 2 * weekMs);
  const w3 = getWeeklyEventInfo(baseMon + 3 * weekMs);

  const types = new Set([w0.type, w1.type, w2.type]);
  assert.equal(types.size, 3, '3 consecutive weeks must cover all 3 event types');
  assert.equal(w3.type, w0.type, 'Week 4 must wrap back to Week 1 theme');
  assert.notEqual(w0.weekKey, w1.weekKey);

  const findWeekTs = (target: 'chest_week' | 'gacha_week' | 'market_week') => {
    for (let i = 0; i < 3; i += 1) {
      const ts = baseMon + i * weekMs;
      if (getWeeklyEventInfo(ts).type === target) return ts;
    }
    throw new Error('unreachable');
  };

  // 1) Chest week: opening chests scores 1.5x points toward weekly milestone
  const chestTs = findWeekTs('chest_week');
  let stChest = {
    ...createNewGame(chestTs),
    chests: { ...createEmptyChestBag(), jade: 2 },
  };
  const opened = openChestAction(stChest, 'jade', 2, () => 0.5, config, heroes, DEFAULT_EQUIPMENT, chestTs);
  assert.equal(opened.ok, true);
  // 2 jade = 200 raw chest points * 1.5 = 300 weekly points -> unlocks cw-1 (200)
  assert.equal(opened.nextState.weeklyEvent?.score, 300);
  const cw1 = claimWeeklyMilestone(opened.nextState, 'cw-1', chestTs);
  assert.equal(cw1.ok, true);
  assert.equal(claimWeeklyMilestone(cw1.nextState, 'cw-1', chestTs).ok, false);

  // 2) Gacha week: pulling 30 talismans scores 30 and unlocks gw-1 (auto-resets from previous week!)
  const gachaTs = findWeekTs('gacha_week');
  let stGacha = { ...cw1.nextState, talismans: 40 };
  for (let i = 0; i < 3; i += 1) {
    stGacha = pullGacha(stGacha, 10, () => 0.5, config, heroes, gachaTs).nextState;
  }
  assert.equal(stGacha.weeklyEvent?.weekKey, getWeeklyEventInfo(gachaTs).weekKey);
  assert.equal(stGacha.weeklyEvent?.score, 30);
  const gw1 = claimWeeklyMilestone(stGacha, 'gw-1', gachaTs);
  assert.equal(gw1.ok, true);

  // 3) Market week: token exchange offers 30% discount AND drains surplus tokens for jade/gold/talismans!
  const marketTs = findWeekTs('market_week');
  const jadeOffer = EVENTS_CONFIG.tokenExchangeShop.find((o) => o.id === 'tok-jade-chest')!;
  assert.equal(effectiveTokenExchangeCost(jadeOffer, marketTs).discounted, true);
  assert.equal(effectiveTokenExchangeCost(jadeOffer, chestTs).discounted, false);
  const discCost = effectiveTokenExchangeCost(jadeOffer, marketTs).cost;
  assert.ok(discCost < jadeOffer.tokenCost);

  const richTokens = { ...gw1.nextState, tokens: 500 };
  const ex = buyTokenExchangeOffer(richTokens, jadeOffer.id, marketTs);
  assert.equal(ex.ok, true);
  assert.equal(ex.nextState.tokens, 500 - discCost);
  assert.equal(ex.nextState.chests?.jade, (richTokens.chests?.jade ?? 0) + 1);
  assert.equal(ex.nextState.weeklyEvent?.score, jadeOffer.scorePoints);
});
