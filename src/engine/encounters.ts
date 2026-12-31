import encountersRaw from '../data/encounters.json' with { type: 'json' };
import type { ChestBag } from './chests.ts';
import { idleRatePerMin } from './progress.ts';
import type { GameConfig } from './types.ts';

export interface EncounterRewardDef {
  silverMinutes?: number;
  talismans?: number;
  tokens?: number;
  minions?: number;
  chests?: Partial<ChestBag>;
}

export interface EncounterChoiceDef {
  label: string;
  flavor: string;
  reward: EncounterRewardDef;
}

export interface EncounterDef {
  id: string;
  title: string;
  scene: string;
  desc: string;
  choices: [EncounterChoiceDef, EncounterChoiceDef];
}

export interface ActiveEncounterState {
  id: string;
  triggeredAt: number;
}

export interface ResolvedEncounterReward {
  silver: number;
  talismans: number;
  tokens: number;
  minions: number;
  chests: Partial<ChestBag>;
  choiceLabel: string;
}

export const ENCOUNTERS: ReadonlyArray<EncounterDef> = encountersRaw as EncounterDef[];

/** 奇遇冷却窗口：2 小时内不触发，2~4 小时概率递增，满 4 小时必触发 */
export const ENCOUNTER_MIN_COOLDOWN_MS = 2 * 3600 * 1000;
export const ENCOUNTER_MAX_COOLDOWN_MS = 4 * 3600 * 1000;

export function getEncounterById(id: string): EncounterDef | null {
  return ENCOUNTERS.find((e) => e.id === id) ?? null;
}

export function computeEncounterTriggerChance(elapsedMs: number): number {
  if (!Number.isFinite(elapsedMs) || elapsedMs < ENCOUNTER_MIN_COOLDOWN_MS) {
    return 0;
  }
  if (elapsedMs >= ENCOUNTER_MAX_COOLDOWN_MS) {
    return 1;
  }
  const progress =
    (elapsedMs - ENCOUNTER_MIN_COOLDOWN_MS) /
    (ENCOUNTER_MAX_COOLDOWN_MS - ENCOUNTER_MIN_COOLDOWN_MS);
  return 0.25 + progress * 0.55;
}

/**
 * 纯函数判定是否触发水浒奇遇：
 * - 已有待处理奇遇时直接返回 null（不覆盖、无副作用）
 * - 冷却不足或概率未命中返回 null（零副作用，绝不打断自动连推）
 * - 命中时随机抽取 12 个江湖奇遇之一，挂到角标气泡等玩家空闲再点开
 */
export function maybeTriggerEncounter(
  activeEncounter: ActiveEncounterState | null | undefined,
  lastEncounterTs: number | undefined,
  now: number,
  rng: () => number = Math.random,
  pool: ReadonlyArray<EncounterDef> = ENCOUNTERS,
): ActiveEncounterState | null {
  if (activeEncounter || pool.length === 0) return null;
  const elapsedMs = now - (lastEncounterTs ?? 0);
  const chance = computeEncounterTriggerChance(elapsedMs);
  if (chance <= 0) return null;
  if (chance < 1 && rng() >= chance) return null;
  const idx = Math.min(pool.length - 1, Math.floor(rng() * pool.length));
  return {
    id: pool[idx].id,
    triggeredAt: now,
  };
}

export function resolveEncounterReward(
  encounter: EncounterDef,
  choiceIndex: 0 | 1,
  maxStage: number,
  config: GameConfig,
  rewardMult = 1,
): ResolvedEncounterReward {
  const choice = encounter.choices[choiceIndex];
  const rw = choice.reward;
  const rate = idleRatePerMin(Math.max(1, maxStage), config);
  const silver = rw.silverMinutes
    ? Math.max(100, Math.round(rate * rw.silverMinutes * rewardMult))
    : 0;
  return {
    silver,
    talismans: rw.talismans ?? 0,
    tokens: rw.tokens ?? 0,
    minions: rw.minions ?? 0,
    chests: rw.chests ?? {},
    choiceLabel: choice.label,
  };
}
