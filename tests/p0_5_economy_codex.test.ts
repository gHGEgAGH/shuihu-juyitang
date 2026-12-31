import test from 'node:test';
import assert from 'node:assert/strict';
import configRaw from '../src/data/config.json' with { type: 'json' };
import heroesRaw from '../src/data/heroes.json' with { type: 'json' };
import stagesRaw from '../src/data/stages.json' with { type: 'json' };
import { generateBlackMarketOffers } from '../src/engine/economy.ts';
import type { GameConfig, HeroDef, StageDef } from '../src/engine/types.ts';
import {
  buyBlackMarketOffer,
  challengeStage,
  claimAllCodexRewards,
  claimCodexHeroReward,
  claimCodexMilestone,
  codexStatBonus,
  createEmptyEquipRefs,
  createNewGame,
  DEFAULT_EQUIPMENT,
  syncStateEconomy,
  teamPower,
} from '../src/state/gameState.ts';

const config = configRaw as GameConfig;
const heroes = heroesRaw as HeroDef[];
const stages = stagesRaw as StageDef[];

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test('P0-5 repeat cleared stage (normal & boss) yields strictly 0 silver, 0 tokens, 0 talismans, null equip; frontier defeat still counts for daily task', () => {
  const t0 = 1_700_000_000_000;
  const rng = mulberry32(2026);
  // 强力阵容，确保通关 Boss 第 10 关
  let state = syncStateEconomy(
    {
      ...createNewGame(t0),
      maxStage: 10,
      roster: {
        'hero-14': { level: 50, star: 4, duplicates: 0, ascend: 3, equip: createEmptyEquipRefs() },
        'hero-40': { level: 20, star: 2, duplicates: 0, ascend: 1, equip: createEmptyEquipRefs() },
        'hero-44': { level: 20, star: 2, duplicates: 0, ascend: 1, equip: createEmptyEquipRefs() },
      },
    },
    t0,
    rng,
  );

  // 重复刷普通关（第 1 关）与 Boss 关（第 10 关）10 次 -> 全部收益增量严格为 0
  for (const sid of [1, 10]) {
    for (let i = 0; i < 5; i++) {
      const beforeSilver = state.silver;
      const beforeTokens = state.tokens;
      const beforeTalismans = state.talismans;
      const beforeEquipLen = state.equipment.length;
      const r = challengeStage(state, sid, rng, config, heroes, stages, DEFAULT_EQUIPMENT, () => 0);
      assert.equal(r.result.winner, 'ally');
      assert.equal(r.isFirstClear, false);
      assert.equal(r.rewardSilver, 0);
      assert.equal(r.drop.tokens, 0);
      assert.equal(r.drop.talismans, 0);
      assert.equal(r.drop.equip, null);
      assert.equal(r.nextState.silver, beforeSilver);
      assert.equal(r.nextState.tokens, beforeTokens);
      assert.equal(r.nextState.talismans, beforeTalismans);
      assert.equal(r.nextState.equipment.length, beforeEquipLen);
      state = r.nextState;
    }
  }

  // 卡关挑战最新关（第 30 关，Lv.1 必输）仍计入日课 battle 进度
  const stuck = syncStateEconomy({ ...createNewGame(t0), maxStage: 29 }, t0, rng);
  const loss = challengeStage(stuck, 30, mulberry32(9), config, heroes, stages);
  assert.equal(loss.result.winner, 'enemy');
  assert.equal(loss.nextState.economy?.dailyProgress.battle, 1);
});

test('P0-5 Black Market fixes: idle_boost is strictly profitable across stages, SSR shard no double-grant, talismans pack works', () => {
  const t0 = 1_700_000_000_000;
  for (const maxStage of [1, 5, 10, 30, 100]) {
    // rng returning 0.8 ensures silver currency on idle_boost (useMinions = rng() < 0.5 -> false)
    const offers = generateBlackMarketOffers(heroes, DEFAULT_EQUIPMENT, () => 0.8, `s${maxStage}`, maxStage);
    const boost = offers.find((o) => o.kind === 'idle_boost')!;
    assert.equal(boost.currency, 'silver');
    const st = {
      ...syncStateEconomy(createNewGame(t0), t0, () => 0.8),
      maxStage,
      silver: 100_000,
    };
    st.economy!.marketOffers = offers;
    const bought = buyBlackMarketOffer(st, boost.id, t0, config, heroes, DEFAULT_EQUIPMENT);
    assert.equal(bought.ok, true);
    const netGain = bought.nextState.silver - st.silver;
    assert.ok(
      netGain >= Math.round(boost.price * 0.6),
      `Stage ${maxStage} idle_boost must be >1.6x cost (price=${boost.price}, netGain=${netGain})`,
    );
  }

  // Buying unowned SSR shard recruits hero with duplicates=0 (no 2-for-1 bug) + talismans offer adds talismans
  const rng = mulberry32(77);
  let state = syncStateEconomy({ ...createNewGame(t0), silver: 100_000 }, t0, rng);
  const ssrOffer = state.economy!.marketOffers.find(
    (o) => o.kind === 'hero_shard' && o.currency === 'silver' && o.heroId && !state.roster[o.heroId],
  );
  if (ssrOffer && ssrOffer.heroId) {
    const res = buyBlackMarketOffer(state, ssrOffer.id, t0, config, heroes, DEFAULT_EQUIPMENT);
    assert.equal(res.ok, true);
    assert.equal(res.nextState.roster[ssrOffer.heroId].duplicates, 0);
    state = res.nextState;
  }

  const talOffer = state.economy!.marketOffers.find((o) => o.kind === 'talismans')!;
  const beforeTal = state.talismans;
  const talBuy = buyBlackMarketOffer(state, talOffer.id, t0, config, heroes, DEFAULT_EQUIPMENT);
  assert.equal(talBuy.ok, true);
  assert.equal(talBuy.nextState.talismans, beforeTal + (talOffer.amount ?? 0));
});

test('P0-5 Codex rewards: per-hero SSR/SR first-unlock rewards, milestone rewards, and permanent global stat bonus', () => {
  const s0 = createNewGame(1_700_000_000_000); // owns hero-14 (SSR), hero-40 (SR), hero-44 (SR)
  const rHero = claimCodexHeroReward(s0, 'hero-14', heroes);
  assert.equal(rHero.ok, true);
  assert.equal(rHero.silverGained, 800);
  assert.equal(rHero.talismansGained, 1);
  assert.equal(rHero.nextState.silver, s0.silver + 800);
  assert.equal(rHero.nextState.talismans, s0.talismans + 1);

  // Duplicate claim rejected
  assert.equal(claimCodexHeroReward(rHero.nextState, 'hero-14', heroes).ok, false);

  // Claim remaining 2 SR heroes in one click
  const rAll = claimAllCodexRewards(rHero.nextState, heroes);
  assert.equal(rAll.ok, true);
  assert.equal(rAll.claimedCount, 2);
  assert.equal(rAll.silverGained, 600);
  assert.equal(rAll.talismansGained, 2);

  // Own 10 heroes -> +3% global stat bonus raises teamPower & unlocks ms-10 milestone
  const beforePower = teamPower(rAll.nextState, config, heroes);
  const roster10 = { ...rAll.nextState.roster };
  for (let i = 1; i <= 10; i++) {
    const id = `hero-${String(i).padStart(2, '0')}`;
    if (!roster10[id]) {
      roster10[id] = { level: 1, star: 1, duplicates: 0, ascend: 0, equip: createEmptyEquipRefs() };
    }
  }
  const s10 = { ...rAll.nextState, roster: roster10 };
  assert.equal(codexStatBonus(s10, heroes), 0.03);
  const afterPower = teamPower(s10, config, heroes);
  assert.ok(afterPower > beforePower, `Codex +3% bonus must boost teamPower (${beforePower} -> ${afterPower})`);

  // Combat ally units also receive the +3% codex global stat bonus
  const b0 = challengeStage(rAll.nextState, 1, mulberry32(42), config, heroes, stages);
  const b10 = challengeStage(s10, 1, mulberry32(42), config, heroes, stages);
  assert.ok(
    b10.result.allies[0].maxHp > b0.result.allies[0].maxHp,
    `Codex +3% bonus must boost battle maxHp (${b0.result.allies[0].maxHp} -> ${b10.result.allies[0].maxHp})`,
  );

  const ms = claimCodexMilestone(s10, 'ms-10', heroes);
  assert.equal(ms.ok, true);
  assert.equal(ms.silverGained, 1000);
  assert.equal(ms.talismansGained, 3);
  assert.equal(claimCodexMilestone(ms.nextState, 'ms-10', heroes).ok, false);
});
