import test from 'node:test';
import assert from 'node:assert/strict';
import configRaw from '../src/data/config.json' with { type: 'json' };
import heroesRaw from '../src/data/heroes.json' with { type: 'json' };
import stagesRaw from '../src/data/stages.json' with { type: 'json' };
import type { GameConfig, HeroDef, StageDef } from '../src/engine/types.ts';
import {
  createAccount,
  deleteAccount,
  ensureAccountRegistry,
  exportAccountCode,
  getAccountSummary,
  hashPin,
  importAccountCode,
  loadAccountState,
  renameAccount,
  resetAccountSave,
  saveAccountState,
  STARTER_FACTION_PRESETS,
  verifyPin,
} from '../src/state/accounts.ts';
import {
  challengeStage,
  createNewGame,
  getLineupBonds,
  levelUpHero,
  settleOffline,
} from '../src/state/gameState.ts';
import { save, type StorageLike } from '../src/state/storage.ts';

const config = configRaw as GameConfig;
const heroes = heroesRaw as HeroDef[];
const stages = stagesRaw as StageDef[];
const heroMap = new Map(heroes.map((h) => [h.id, h]));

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

function makeSeededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

test('all 5 starter faction presets follow 3B (1 SSR core + 2 SR supports, Lv.1) and can clear Stage 1', () => {
  assert.equal(STARTER_FACTION_PRESETS.length, 5);
  for (const preset of STARTER_FACTION_PRESETS) {
    assert.equal(preset.heroIds.length, 3);
    assert.equal(preset.starterLevel, 1);
    const state = createNewGame(1_700_000_000_000, preset.heroIds, preset.starterLevel, {
      mode: 'normal',
      faction: preset.faction,
    });
    const coreDef = heroMap.get(preset.coreHeroId);
    assert.ok(coreDef, `missing core hero ${preset.coreHeroId}`);
    assert.equal(coreDef.rarity, 'SSR');
    assert.equal(coreDef.faction, preset.faction);
    const srCount = preset.heroIds.filter((id) => heroMap.get(id)?.rarity === 'SR').length;
    assert.equal(srCount, 2, `${preset.faction} should include 2 SR teammates`);

    // 确认每个 3B 开局流派在 Lv.1 都能顺畅打通第 1 关
    let wins = 0;
    const rng = makeSeededRng(20261226);
    for (let i = 0; i < 20; i++) {
      const res = challengeStage(state, 1, rng, config, heroes, stages);
      if (res.result.winner === 'ally') wins += 1;
    }
    assert.ok(wins >= 15, `${preset.faction} 3B starter team should reliably clear Stage 1 (got ${wins}/20)`);
  }
});

test('dual-mode accounts isolate normal vs sandbox (100k silver, 100 talismans, 40 tokens, 5x rewards)', () => {
  const mem = createMemoryStorage();
  const t0 = 1_700_000_000_000;
  let reg = ensureAccountRegistry(t0, mem);

  const norm = createAccount(reg, { name: '正统开荒', faction: '步战', mode: 'normal' }, t0, mem);
  assert.equal(norm.ok, true);
  assert.equal(norm.account?.mode, 'normal');
  assert.equal(norm.state?.silver, 1200);
  assert.equal(norm.state?.talismans, 10);
  assert.equal(norm.state?.tokens, 0);
  reg = norm.registry;

  const sb = createAccount(reg, { name: '畅玩体验', faction: '马军', mode: 'sandbox' }, t0, mem);
  assert.equal(sb.ok, true);
  assert.equal(sb.account?.mode, 'sandbox');
  assert.equal(sb.state?.silver, 100000);
  assert.equal(sb.state?.talismans, 100);
  assert.equal(sb.state?.tokens, 40);
  assert.equal(sb.state?.mode, 'sandbox');

  // 体验服首通奖励享 5 倍银两倍率，且第 1 关首通加送 5 天书符
  const rng = makeSeededRng(77);
  const normClear = challengeStage(norm.state!, 1, rng, config, heroes, stages);
  const sbClear = challengeStage(sb.state!, 1, makeSeededRng(77), config, heroes, stages);
  assert.equal(normClear.result.winner, 'ally');
  assert.equal(sbClear.result.winner, 'ally');
  assert.equal(sbClear.rewardSilver, normClear.rewardSilver * 5);
  assert.equal(normClear.drop.talismans, 5);
  assert.equal(normClear.nextState.talismans, 15);
  assert.equal(sbClear.nextState.talismans, 105);

  // 导出与导入完整保留 mode 字段
  const code = exportAccountCode(sb.account!, sbClear.nextState);
  const imp = importAccountCode(code, sb.registry, t0 + 5000, mem);
  assert.equal(imp.ok, true);
  assert.equal(imp.account?.mode, 'sandbox');
  assert.equal(imp.state?.mode, 'sandbox');
});

test('ensureAccountRegistry migrates legacy shuihu-save-v1 losslessly into default account', () => {
  const mem = createMemoryStorage();
  const legacy = createNewGame(1_700_000_000_000);
  const leveled = levelUpHero(legacy, 'hero-14', config).nextState;
  const progressed = { ...leveled, maxStage: 7, silver: 54321 };
  save(progressed, mem);

  const reg = ensureAccountRegistry(1_700_000_060_000, mem);
  assert.equal(reg.accounts.length, 1);
  assert.equal(reg.accounts[0].id, 'acc-legacy');
  assert.equal(reg.lastAccountId, 'acc-legacy');

  const migratedState = loadAccountState(reg.accounts[0], 1_700_000_060_000, mem);
  assert.equal(migratedState.maxStage, 7);
  assert.equal(migratedState.silver, 54321);
  assert.equal(migratedState.roster['hero-14'].level, 2);
});

test('multi-account states are fully isolated and offline auto-push settles independently per account', () => {
  const mem = createMemoryStorage();
  const t0 = 1_700_000_000_000;
  let reg = ensureAccountRegistry(t0, mem);

  // 创建账号 A（步战）与账号 B（马军）
  const createdA = createAccount(reg, { name: '林教头', faction: '马军', pin: '1234' }, t0, mem);
  assert.equal(createdA.ok, true);
  reg = createdA.registry;
  const accA = createdA.account!;
  assert.equal(verifyPin('1234', accA.pinHash), true);
  assert.equal(verifyPin('9999', accA.pinHash), false);
  assert.notEqual(accA.pinHash, '1234');
  assert.equal(accA.pinHash, hashPin('1234'));

  const createdB = createAccount(reg, { name: '浪里白条', faction: '水军' }, t0, mem);
  assert.equal(createdB.ok, true);
  reg = createdB.registry;
  const accB = createdB.account!;

  // 账号 B 独立升级，不影响账号 A
  let stateB = loadAccountState(accB, t0, mem);
  stateB = levelUpHero(stateB, 'hero-26', config).nextState;
  saveAccountState(accB.id, stateB, mem);

  const stateAInitial = loadAccountState(accA, t0, mem);
  assert.deepEqual(stateAInitial.lineup, ['hero-06', 'hero-40', 'hero-38']);
  assert.equal(stateAInitial.roster['hero-26'], undefined);

  // 2 小时后：查看账号 A 门户离线预览 + 登录触发离线自动闯关结算
  const t2h = t0 + 2 * 3600 * 1000;
  const summaryA = getAccountSummary(accA, t2h, config, heroes, mem);
  assert.equal(summaryA.offlineMinutes, 120);
  assert.ok(summaryA.estimatedPendingIdle > 0);

  const settledA = settleOffline(
    stateAInitial,
    t2h,
    makeSeededRng(20261226),
    config,
    heroes,
    stages,
  );
  assert.ok(settledA.settle.push && settledA.settle.push.battles > 0);
  assert.ok(settledA.nextState.maxStage >= 1, 'Account A should auto-push at least Stage 1 while offline');
  assert.ok(settledA.nextState.pendingIdle > 0, 'Account A should accrue offline pendingIdle');

  // 重置账号 B 不影响账号 A，改名与删除正常工作
  saveAccountState(accA.id, settledA.nextState, mem);
  const resetB = resetAccountSave(accB, t2h, mem);
  assert.equal(resetB.roster['hero-26'].level, 1);
  assert.ok(loadAccountState(accA, t2h, mem).maxStage >= 1);

  const renamed = renameAccount(reg, accA.id, '豹子头林冲', mem);
  assert.equal(renamed.ok, true);
  assert.equal(renamed.registry.accounts.find((a) => a.id === accA.id)?.name, '豹子头林冲');

  const afterDel = deleteAccount(renamed.registry, accB.id, mem);
  assert.equal(afterDel.accounts.length, 1);
  assert.equal(afterDel.accounts[0].id, accA.id);
});

test('exportAccountCode and importAccountCode round-trip full account save and reject corrupt codes', () => {
  const mem = createMemoryStorage();
  const t0 = 1_700_000_000_000;
  let reg = ensureAccountRegistry(t0, mem);
  const created = createAccount(reg, { name: '智多星', faction: '智谋' }, t0, mem);
  reg = created.registry;
  const acc = created.account!;
  const state = { ...created.state!, maxStage: 12, silver: 88888 };

  const code = exportAccountCode(acc, state);
  assert.ok(code.startsWith('SHJY1:'));

  const imported = importAccountCode(code, reg, t0 + 1000, mem);
  assert.equal(imported.ok, true);
  assert.equal(imported.account?.name, '智多星');
  assert.equal(imported.account?.faction, '智谋');
  assert.equal(imported.state?.maxStage, 12);
  assert.equal(imported.state?.silver, 88888);

  const bad = importAccountCode('INVALID_CODE', reg, t0 + 2000, mem);
  assert.equal(bad.ok, false);
  assert.ok(bad.error);
});
