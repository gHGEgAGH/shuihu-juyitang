import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_ECONOMY_CONFIG,
  getDayKey,
  getMarketCycleId,
  smeltEquipValue,
} from '../src/engine/economy.ts';
import {
  buyBlackMarketOffer,
  challengeStage,
  claimDailyMilestone,
  claimDailyTask,
  createNewGame,
  DEFAULT_CONFIG,
  DEFAULT_EQUIPMENT,
  DEFAULT_HEROES,
  DEFAULT_STAGES,
  equipItem,
  gachaEquip,
  getDailyRedDotCount,
  levelUpHero,
  pullGacha,
  refreshBlackMarket,
  runConvoyChallenge,
  smeltEquipment,
  syncStateEconomy,
} from '../src/state/gameState.ts';
import { load, save, type StorageLike } from '../src/state/storage.ts';

function makeSeededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

function createMemoryStorage(): StorageLike {
  const store = new Map<string, string>();
  return {
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
    removeItem(key: string) {
      store.delete(key);
    },
  };
}

test('daily tasks track actions automatically, grant rewards + milestones, and reset on next day', () => {
  const t0 = new Date(2026, 11, 26, 10, 0, 0).getTime();
  const rng = makeSeededRng(20261226);
  let state = syncStateEconomy({ ...createNewGame(t0), silver: 10000 }, t0, rng);

  // 1) 抽卡 1 次 → gacha 任务完成 (1/1)
  state = pullGacha(state, 1, rng).nextState;
  assert.equal(state.economy?.dailyProgress.gacha, 1);
  assert.equal(getDailyRedDotCount(state, t0), 1);

  const claimGacha = claimDailyTask(state, 'gacha', t0);
  assert.equal(claimGacha.ok, true);
  assert.equal(claimGacha.nextState.silver, state.silver + 300);
  assert.equal(claimGacha.nextState.tokens, state.tokens + 1);
  state = claimGacha.nextState;

  // 重复领取应拒绝
  assert.equal(claimDailyTask(state, 'gacha', t0).ok, false);

  // 2) 升级 3 次 → levelup 完成
  state = levelUpHero(state, 'hero-14').nextState;
  state = levelUpHero(state, 'hero-14').nextState;
  state = levelUpHero(state, 'hero-14').nextState;
  state = claimDailyTask(state, 'levelup', t0).nextState;

  // 3) 抽装备 1 次 → equip 完成，此时已领 3 项，可开「三课圆满」里程碑
  state = gachaEquip(state, rng).nextState;
  state = claimDailyTask(state, 'equip', t0).nextState;
  assert.equal(state.economy?.dailyClaimed.length, 3);

  const m3 = claimDailyMilestone(state, 'm3', t0);
  assert.equal(m3.ok, true);
  assert.equal(m3.nextState.silver, state.silver + 800);
  assert.equal(m3.nextState.tokens, state.tokens + 2);
  state = m3.nextState;

  // 跨自然日后日课重置
  const nextDay = new Date(2026, 11, 27, 9, 0, 0).getTime();
  const rolled = syncStateEconomy(state, nextDay, rng);
  assert.equal(rolled.economy?.dayKey, getDayKey(nextDay));
  assert.equal(rolled.economy?.dailyClaimed.length, 0);
  assert.equal(rolled.economy?.dailyProgress.gacha, 0);
  assert.equal(rolled.economy?.milestonesClaimed.length, 0);
});

test('runConvoyChallenge computes 10-round damage, awards tier silver/tokens, enforces daily limit, and grants free market refresh on first run', () => {
  const t0 = new Date(2026, 11, 26, 12, 0, 0).getTime();
  const rng = makeSeededRng(108);
  let state = syncStateEconomy({ ...createNewGame(t0), silver: 10000 }, t0, rng);

  const run1 = runConvoyChallenge(state, t0, rng, DEFAULT_CONFIG, DEFAULT_HEROES, DEFAULT_EQUIPMENT);
  assert.equal(run1.ok, true);
  assert.ok(run1.outcome && run1.outcome.totalDamage > 0);
  assert.equal(run1.grantedFreeRefresh, true);
  assert.equal(run1.nextState.economy?.convoyRunsUsed, 1);
  assert.equal(run1.nextState.economy?.marketFreeRefresh, 1);
  assert.equal(run1.nextState.economy?.dailyProgress.convoy, 1);
  assert.equal(run1.nextState.silver, state.silver + run1.outcome.rewardSilver);
  assert.equal(run1.nextState.tokens, state.tokens + run1.outcome.rewardTokens);
  state = run1.nextState;

  // 第 2、3 次不再送免费刷新；第 4 次达到每日上限被拒绝
  const run2 = runConvoyChallenge(state, t0, rng);
  assert.equal(run2.ok, true);
  assert.equal(run2.grantedFreeRefresh, false);
  state = run2.nextState;

  const run3 = runConvoyChallenge(state, t0, rng);
  assert.equal(run3.ok, true);
  state = run3.nextState;

  const run4 = runConvoyChallenge(state, t0, rng);
  assert.equal(run4.ok, false);
  assert.equal(run4.nextState, state);
});

test('black market supports limited-time offers, 4h auto refresh, free/paid manual refresh cap, and single-purchase limits', () => {
  const t0 = new Date(2026, 11, 26, 8, 0, 0).getTime();
  const rng = makeSeededRng(777);
  let state = syncStateEconomy({ ...createNewGame(t0), silver: 10000, minions: 20 }, t0, rng);
  assert.equal(state.economy?.marketOffers.length, 6);

  // 购买军令包
  const tokenOffer = state.economy!.marketOffers.find((o) => o.kind === 'tokens')!;
  const bought = buyBlackMarketOffer(state, tokenOffer.id, t0);
  assert.equal(bought.ok, true);
  assert.equal(bought.nextState.tokens, state.tokens + (tokenOffer.amount ?? 0));
  assert.equal(bought.nextState.silver, state.silver - tokenOffer.price);
  state = bought.nextState;

  // 同一货品不可重复购买
  assert.equal(buyBlackMarketOffer(state, tokenOffer.id, t0).ok, false);

  // 赠送 1 次免费刷新后优先消耗免费次数，不扣银两
  state = {
    ...state,
    economy: { ...state.economy!, marketFreeRefresh: 1 },
  };
  const silverBeforeFree = state.silver;
  const freeRef = refreshBlackMarket(state, t0, rng);
  assert.equal(freeRef.ok, true);
  assert.equal(freeRef.usedFree, true);
  assert.equal(freeRef.cost, 0);
  assert.equal(freeRef.nextState.silver, silverBeforeFree);
  state = freeRef.nextState;

  // 手动付费刷新最多 3 次
  for (let i = 0; i < DEFAULT_ECONOMY_CONFIG.blackMarket.dailyManualRefreshMax; i++) {
    const r = refreshBlackMarket(state, t0, rng);
    assert.equal(r.ok, true);
    assert.equal(r.usedFree, false);
    assert.equal(r.cost, DEFAULT_ECONOMY_CONFIG.blackMarket.manualRefreshCost);
    state = r.nextState;
  }
  const over = refreshBlackMarket(state, t0, rng);
  assert.equal(over.ok, false);

  // 4 小时后自动切新周期、生成新货架
  const t4h = t0 + 4 * 3600 * 1000;
  const nextCycleState = syncStateEconomy(state, t4h, rng);
  assert.equal(nextCycleState.economy?.marketCycleId, getMarketCycleId(t4h));
  assert.equal(nextCycleState.economy?.marketOffers.every((o) => !o.purchased), true);
});

test('smeltEquipment converts unequipped gear to silver, rejects equipped gear, and persists economy through storage', () => {
  const t0 = new Date(2026, 11, 26, 14, 0, 0).getTime();
  const rng = makeSeededRng(42);
  let state = syncStateEconomy({ ...createNewGame(t0), silver: 10000 }, t0, rng);
  state = {
    ...state,
    equipment: [
      { uid: 1, defId: 'eq-weapon-1', level: 0 },
      { uid: 2, defId: 'eq-armor-2', level: 2 },
    ],
    nextEquipUid: 3,
  };
  // 把 uid=1 穿给武松
  state = equipItem(state, 'hero-14', 1).nextState;

  // 尝试熔炼已穿戴装备应拒绝
  const bad = smeltEquipment(state, [1], t0);
  assert.equal(bad.ok, false);
  assert.equal(bad.nextState, state);

  // 熔炼闲置 uid=2（良品 quality=2, +2 强化）
  const expectedVal = smeltEquipValue(2, 2);
  const ok = smeltEquipment(state, [2], t0);
  assert.equal(ok.ok, true);
  assert.equal(ok.smeltedCount, 1);
  assert.equal(ok.silverGained, expectedVal);
  assert.equal(ok.nextState.equipment.length, 1);
  assert.equal(ok.nextState.silver, state.silver + expectedVal);
  assert.equal(ok.nextState.economy?.dailyProgress.equip, 1);

  // 顺便验证 challengeStage 自动累计 battle 日课 + storage 完整读写
  const battled = challengeStage(ok.nextState, 1, rng, DEFAULT_CONFIG, DEFAULT_HEROES, DEFAULT_STAGES).nextState;
  assert.equal(battled.economy?.dailyProgress.battle, 1);

  const mem = createMemoryStorage();
  assert.equal(save(battled, mem), true);
  const loaded = load(mem);
  assert.deepEqual(loaded, battled);
});
