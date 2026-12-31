import test from 'node:test';
import assert from 'node:assert/strict';
import heroesRaw from '../src/data/heroes.json' with { type: 'json' };
import configRaw from '../src/data/config.json' with { type: 'json' };
import stagesRaw from '../src/data/stages.json' with { type: 'json' };
import {
  BATTLE_LOG_STEP_MS,
  MAX_CONSECUTIVE_LOSSES,
  MAX_OFFLINE_BATTLES,
  simulateOffline,
  type OfflinePushState,
} from '../src/engine/offline.ts';
import { firstClearSilverReward, idleIncome } from '../src/engine/progress.ts';
import type { GameConfig, HeroDef, StageDef } from '../src/engine/types.ts';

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

function assertClose(actual: number, expected: number, eps = 1e-4): void {
  assert.ok(
    Math.abs(actual - expected) <= eps,
    `expected ${expected} ± ${eps}, got ${actual}`,
  );
}

/** 初始 5 人步战阵容，与 createNewGame 一致 */
const STARTER_LINEUP = ['hero-13', 'hero-14', 'hero-22', 'hero-33', 'hero-36'];
const T0 = 1_700_000_000_000;

function rosterOf(level: number, star: number): Record<string, { level: number; star: number }> {
  return Object.fromEntries(STARTER_LINEUP.map((id) => [id, { level, star }]));
}

function makeState(overrides: Partial<OfflinePushState> = {}): OfflinePushState {
  return {
    maxStage: 0,
    lineup: STARTER_LINEUP,
    roster: rosterOf(1, 1),
    lastTickTs: T0,
    ...overrides,
  };
}

test('simulateOffline: 离线不足一场战斗时长时不推进关卡，只结算挂机', () => {
  const s = makeState();
  const outcome = simulateOffline(
    s,
    s.lastTickTs + 1000,
    config,
    heroes,
    stages,
    mulberry32(1),
  );

  assert.equal(outcome.push, null);
  assert.equal(outcome.maxStage, 0);
  assert.equal(outcome.battleSilver, 0);
  assertClose(outcome.effectiveMinutes, 1000 / 60000);
  assertClose(outcome.idleSilver, idleIncome(1, 1000 / 60000, config));
});

test('simulateOffline: 自动闯关按正常速度逐关推进（不跳关），战利品按首通指数公式结算', () => {
  // Lv10 1★ 初始阵容：2 小时离线可实打实推进若干关，随后卡关
  const s = makeState({ roster: rosterOf(10, 1) });
  const twoHours = s.lastTickTs + 2 * 3600 * 1000;
  const outcome = simulateOffline(s, twoHours, config, heroes, stages, mulberry32(20261226));

  assert.ok(outcome.push);
  const push = outcome.push!;
  assert.equal(push.startStage, 0);
  assert.equal(push.battles, push.wins + push.losses);
  assert.equal(push.wins, push.clearedStages.length);
  assert.ok(push.clearedStages.length >= 5, 'should clear several stages offline');
  // 每一关都真实打过：通关关卡从 1 起连续递增（不是跳关）
  push.clearedStages.forEach((stageId, idx) => {
    assert.equal(stageId, idx + 1);
  });
  assert.equal(push.endStage, push.clearedStages.length);
  assert.equal(outcome.maxStage, push.endStage);
  assert.equal(
    push.battleSilver,
    push.clearedStages.reduce((acc, id) => acc + firstClearSilverReward(id, id % 10 === 0, config), 0),
  );

  // 离线时长全部计入挂机，且随着关卡推进，平均收益高于第 1 关速率
  assertClose(outcome.effectiveMinutes, 120);
  assert.ok(outcome.idleSilver > idleIncome(1, 120, config));
});

test('simulateOffline: 有限模式满级可全通 30 关；无尽模式强队可越过第 30 关继续推进', () => {
  const finiteCfg: GameConfig = { ...config, endlessStages: false };
  const s = makeState({ roster: rosterOf(60, 5) });
  const outcome = simulateOffline(
    s,
    s.lastTickTs + 2 * 3600 * 1000,
    finiteCfg,
    heroes,
    stages,
    mulberry32(99),
  );

  assert.ok(outcome.push);
  const push = outcome.push!;
  assert.equal(push.stoppedReason, 'all_cleared');
  assert.equal(push.wins, stages.length);
  assert.equal(push.losses, 0);
  assert.equal(push.battles, stages.length);
  assert.equal(push.endStage, stages.length);
  assert.equal(outcome.maxStage, stages.length);
  assert.deepEqual(
    push.clearedStages,
    stages.map((st) => st.id),
  );
  assert.equal(
    push.battleSilver,
    stages.reduce((acc, st) => acc + firstClearSilverReward(st.id, st.isBoss, finiteCfg), 0),
  );

  // 无尽模式下直接推进突破第 30 关
  const endlessOut = simulateOffline(
    s,
    s.lastTickTs + 2 * 3600 * 1000,
    config,
    heroes,
    stages,
    mulberry32(99),
  );
  assert.ok(endlessOut.maxStage > 30, `endless offline push should surpass S30 (got ${endlessOut.maxStage})`);
});

test('simulateOffline: 同一随机种子结果可复现', () => {
  const s = makeState();
  const now = s.lastTickTs + 3600 * 1000;
  const a = simulateOffline(s, now, config, heroes, stages, mulberry32(777));
  const b = simulateOffline(s, now, config, heroes, stages, mulberry32(777));
  assert.deepEqual(a, b);
});

test('simulateOffline: 时间不够打完一场时不会推进关卡', () => {
  const s = makeState();
  // 只给 1 个回放步长的时间（远小于任意一场完整战斗）
  const tooShort = simulateOffline(
    s,
    s.lastTickTs + BATTLE_LOG_STEP_MS,
    config,
    heroes,
    stages,
    mulberry32(555),
  );
  assert.equal(tooShort.push, null);
  assert.equal(tooShort.maxStage, 0);

  // 同一初始状态给 60 秒就能打完若干场
  const enough = simulateOffline(
    s,
    s.lastTickTs + 60_000,
    config,
    heroes,
    stages,
    mulberry32(555),
  );
  assert.ok(enough.push);
  assert.ok(enough.push!.battles >= 1);
});

test('simulateOffline: 打不过的关卡反复重试，连续失败达上限后停止自动闯关、剩余时间转挂机', () => {
  // Lv1 3B 初始阵容挑战第 30 关（Boss）必打不过，连续失败后停止自动闯关
  const s = makeState({
    maxStage: 29,
    lineup: ['hero-14', 'hero-40', 'hero-44'],
    roster: {
      'hero-14': { level: 1, star: 1 },
      'hero-40': { level: 1, star: 1 },
      'hero-44': { level: 1, star: 1 },
    },
  });
  const now = s.lastTickTs + 6 * 3600 * 1000;
  const outcome = simulateOffline(s, now, config, heroes, stages, mulberry32(4040));

  assert.ok(outcome.push);
  const push = outcome.push!;
  assert.equal(push.endStage, 29);
  assert.equal(push.wins, 0);
  assert.equal(push.clearedStages.length, 0);
  assert.equal(push.stoppedReason, 'stuck');
  assert.equal(push.losses, MAX_CONSECUTIVE_LOSSES);
  assert.equal(push.battles, MAX_CONSECUTIVE_LOSSES);
  // 卡关后剩余时间仍在挂机计息（按第 29 关速率）
  assertClose(outcome.effectiveMinutes, 360);
  assertClose(outcome.idleSilver, idleIncome(29, 360, config), 1e-3);
});

test('simulateOffline: 有限模式通关全部关卡后不再模拟战斗，只挂机；未上阵同样只挂机', () => {
  const now = T0 + 3600 * 1000;
  const finiteCfg: GameConfig = { ...config, endlessStages: false };

  const cleared = makeState({ maxStage: stages.length });
  const done = simulateOffline(cleared, now, finiteCfg, heroes, stages, mulberry32(9));
  assert.equal(done.push, null);
  assert.equal(done.maxStage, stages.length);
  assertClose(done.idleSilver, idleIncome(stages.length, 60, finiteCfg));

  const empty = makeState({ lineup: [] });
  const noLineup = simulateOffline(empty, now, config, heroes, stages, mulberry32(9));
  assert.equal(noLineup.push, null);
  assert.equal(noLineup.maxStage, 0);
  assertClose(noLineup.idleSilver, idleIncome(1, 60, config));
});

test('simulateOffline: 单次自动闯关场次有上限，8h 封顶兜住离线时长', () => {
  const s = makeState();
  // 离线 24 小时：受 8h 封顶与场次上限双重保护
  const outcome = simulateOffline(
    s,
    s.lastTickTs + 24 * 3600 * 1000,
    config,
    heroes,
    stages,
    mulberry32(2026),
  );
  assert.ok(outcome.push);
  const push = outcome.push!;
  assert.ok(push.battles <= MAX_OFFLINE_BATTLES);
  assert.ok(
    ['time', 'stuck', 'all_cleared', 'battle_cap'].includes(push.stoppedReason),
  );
  assert.equal(outcome.capped, true);
  assertClose(outcome.effectiveMinutes, 8 * 60);
});

test('simulateOffline: offlineCapHours>0 时超出封顶的时长不产出任何收益', () => {
  const cappedConfig = { ...config, offlineCapHours: 8 };
  const s = makeState();
  const outcome = simulateOffline(
    s,
    s.lastTickTs + 12 * 3600 * 1000,
    cappedConfig,
    heroes,
    stages,
    mulberry32(31337),
  );
  assert.equal(outcome.capped, true);
  assertClose(outcome.effectiveMinutes, 480);
  assertClose(outcome.elapsedMinutes, 720);
});
