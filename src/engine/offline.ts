import { DEFAULT_EQUIPMENT } from '../data/equipment.ts';
import { simulateBattle } from './battle.ts';
import {
  addChests,
  calcIdleChests,
  createEmptyChestBag,
  stageFirstClearChest,
  type ChestBag,
} from './chests.ts';
import { equipBonusOf } from './equipment.ts';
import {
  buildAllyTeam,
  buildStageEnemies,
  firstClearSilverReward,
  idleIncome,
} from './progress.ts';
import { getStage } from './stages.ts';
import type {
  EquipDef,
  EquipInstance,
  GameConfig,
  HeroDef,
  HeroEquipRefs,
  OfflineAutoPushReport,
  StageDef,
  TeamMemberSpec,
} from './types.ts';

/** 战斗回放每步时长（ms），与 BattleView 1x 播放速度一致＝正常速度 */
export const BATTLE_LOG_STEP_MS = 240;
/** 单次离线结算最多模拟的战斗场次（防止超长离线拖慢主线程） */
export const MAX_OFFLINE_BATTLES = 300;
/** 同一关连续失败达到上限后停止自动闯关，剩余时间转为挂机（P1-1 压降至 10 防止无尽模式卡顿） */
export const MAX_CONSECUTIVE_LOSSES = 10;

export interface OfflinePushState {
  /** 已通关关卡数，0 表示已解锁第 1 关 */
  maxStage: number;
  lineup: ReadonlyArray<string>;
  roster: Readonly<
    Record<
      string,
      {
        level: number;
        star: number;
        ascend?: number;
        equip?: HeroEquipRefs;
      }
    >
  >;
  equipment?: ReadonlyArray<EquipInstance>;
  lastTickTs: number;
}

export interface OfflineOutcome {
  elapsedMinutes: number;
  effectiveMinutes: number;
  capped: boolean;
  idleSilver: number;
  battleSilver: number;
  battleTokens: number;
  battleTalismans: number;
  /** 离线挂机 + 首通累计获得的宝箱 */
  chests: ChestBag;
  /** 离线自动闯关推进后的已通关关卡数 */
  maxStage: number;
  push: OfflineAutoPushReport | null;
}

function buildOfflineAllyTeam(
  state: OfflinePushState,
  config: GameConfig,
  heroes: ReadonlyArray<HeroDef>,
  equipmentDefs: ReadonlyArray<EquipDef>,
) {
  if (state.lineup.length === 0) return null;
  const stepBonus = config.equipEnhanceStepBonus ?? 0.1;
  const members: TeamMemberSpec[] = [];
  for (let i = 0; i < state.lineup.length; i++) {
    const heroId = state.lineup[i];
    const owned = state.roster[heroId];
    if (!owned) return null;
    members.push({
      heroId,
      level: owned.level,
      star: owned.star,
      ascend: owned.ascend ?? 0,
      equipBonus: equipBonusOf(owned.equip, state.equipment, equipmentDefs, stepBonus),
      position: i,
    });
  }
  try {
    return buildAllyTeam(members, heroes, config);
  } catch {
    return null;
  }
}

/**
 * 离线时间轴模拟（纯函数）：
 * 1. 从 lastTickTs 起按「正常战斗回放速度」逐场模拟挑战当前未通关的下一关：
 *    赢了记首通战利品并解锁下一关，输了原地重试，直到离线时间用完 / 连续失败达上限 /
 *    通关全部关卡 / 达单次场次上限；
 * 2. 全程（含战斗期间）按当时所在关卡速率结算挂机银两；
 * 3. 超出 offlineCapHours 的部分（若配置了封顶）不计收益。
 */
export function simulateOffline(
  state: OfflinePushState,
  now: number,
  config: GameConfig,
  heroes: ReadonlyArray<HeroDef>,
  stages: ReadonlyArray<StageDef>,
  rng: () => number = Math.random,
  equipmentDefs: ReadonlyArray<EquipDef> = DEFAULT_EQUIPMENT,
): OfflineOutcome {
  const elapsedMs = Math.max(0, now - state.lastTickTs);
  const elapsedMinutes = elapsedMs / 60000;
  const unlimited = config.offlineCapHours <= 0;
  const capMs = unlimited ? Infinity : config.offlineCapHours * 3600 * 1000;
  const effectiveMs = Math.min(elapsedMs, capMs);
  const capped = !unlimited && elapsedMs > capMs;

  const startStage = Math.max(0, state.maxStage);
  let stage = startStage;
  let cursor = 0;
  let battles = 0;
  let wins = 0;
  let losses = 0;
  let battleSilver = 0;
  let battleTokens = 0;
  let battleTalismans = 0;
  let battleChests = createEmptyChestBag();
  let consecutiveLosses = 0;
  const clearedStages: number[] = [];
  let stoppedReason: OfflineAutoPushReport['stoppedReason'] = 'time';

  let idleSilver = 0;
  let idleMinutes = 0;
  const accrueIdle = (fromMs: number, toMs: number) => {
    const from = Math.min(Math.max(0, fromMs), effectiveMs);
    const to = Math.min(Math.max(0, toMs), effectiveMs);
    if (to <= from) return;
    const minutes = (to - from) / 60000;
    idleMinutes += minutes;
    idleSilver += idleIncome(Math.max(1, stage), minutes, config);
  };

  const isEndless = config.endlessStages === true;
  const earlyTalismans: Record<number, number> = { 1: 5, 3: 5, 5: 10, 10: 10, 20: 8, 30: 10 };
  const allyUnits = buildOfflineAllyTeam(state, config, heroes, equipmentDefs);
  if (allyUnits && effectiveMs > 0) {
    while (cursor < effectiveMs) {
      if (!isEndless && stage >= stages.length) {
        stoppedReason = 'all_cleared';
        break;
      }
      if (battles >= MAX_OFFLINE_BATTLES) {
        stoppedReason = 'battle_cap';
        break;
      }
      if (consecutiveLosses >= MAX_CONSECUTIVE_LOSSES) {
        stoppedReason = 'stuck';
        break;
      }
      const frontier = isEndless
        ? getStage(stage + 1, stages, heroes)
        : stages.find((s) => s.id === stage + 1);
      if (!frontier) {
        stoppedReason = 'all_cleared';
        break;
      }
      const enemyUnits = buildStageEnemies(frontier, heroes, config);
      const result = simulateBattle(allyUnits, enemyUnits, config, rng);
      const durationMs = Math.max(1, result.log.length) * BATTLE_LOG_STEP_MS;
      if (cursor + durationMs > effectiveMs) {
        stoppedReason = 'time';
        break;
      }
      accrueIdle(cursor, cursor + durationMs);
      cursor += durationMs;
      battles += 1;
      if (result.winner === 'ally') {
        wins += 1;
        consecutiveLosses = 0;
        stage = frontier.id;
        clearedStages.push(frontier.id);
        battleSilver += firstClearSilverReward(frontier.id, frontier.isBoss, config);
        battleTokens += frontier.isBoss
          ? (config.stageDrop?.tokenFirstBoss ?? 3)
          : (config.stageDrop?.tokenFirstNormal ?? 1);
        battleTalismans += earlyTalismans[frontier.id] ?? (frontier.isBoss ? 8 : 0);
        const dropC = stageFirstClearChest(frontier.id, frontier.isBoss);
        battleChests = addChests(battleChests, { [dropC.tier]: dropC.count });
      } else {
        losses += 1;
        consecutiveLosses += 1;
      }
    }
  }
  // 剩余时间全部转为挂机
  accrueIdle(cursor, effectiveMs);
  const idleChests = calcIdleChests(idleMinutes, capped);
  const totalChests = addChests(idleChests, battleChests);

  const push: OfflineAutoPushReport | null =
    battles > 0
      ? {
          startStage,
          endStage: stage,
          battles,
          wins,
          losses,
          clearedStages,
          battleSilver,
          battleTokens,
          battleTalismans,
          stoppedReason,
        }
      : null;

  return {
    elapsedMinutes,
    effectiveMinutes: idleMinutes,
    capped,
    idleSilver,
    battleSilver,
    battleTokens,
    battleTalismans,
    chests: totalChests,
    maxStage: stage,
    push,
  };
}
