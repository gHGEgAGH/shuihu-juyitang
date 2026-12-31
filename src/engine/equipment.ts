import { DEFAULT_EQUIPMENT } from '../data/equipment.ts';
import type {
  EquipDef,
  EquipInstance,
  EquipQuality,
  EquipSlot,
  GameConfig,
  HeroEquipRefs,
  Stats,
} from './types.ts';

export const EQUIP_SLOTS: ReadonlyArray<EquipSlot> = ['weapon', 'armor', 'mount'];
export const EQUIP_ENHANCE_MAX = 30;
export const EQUIP_ENHANCE_STEP_BONUS = 0.08;
export const EQUIP_ENHANCE_BASE_COST = 150;
export const EQUIP_ENHANCE_EXP_BASE = 1.18;

export function createEmptyEquipRefs(): HeroEquipRefs {
  return { weapon: null, armor: null, mount: null };
}

function roundDecimal(v: number): number {
  return Math.round(v * 1e6) / 1e6;
}

export function equipInstanceBonus(
  inst: Pick<EquipInstance, 'defId' | 'level'>,
  equipmentDefs: ReadonlyArray<EquipDef> = DEFAULT_EQUIPMENT,
  stepBonus: number = EQUIP_ENHANCE_STEP_BONUS,
): Stats {
  const def = equipmentDefs.find((d) => d.id === inst.defId);
  if (!def) return { atk: 0, hp: 0, def: 0, spd: 0 };
  const lv = Math.max(0, Math.floor(inst.level || 0));
  const mult = 1 + stepBonus * lv;
  return {
    atk: roundDecimal((def.bonus.atk ?? 0) * mult),
    hp: roundDecimal((def.bonus.hp ?? 0) * mult),
    def: roundDecimal((def.bonus.def ?? 0) * mult),
    spd: roundDecimal((def.bonus.spd ?? 0) * mult),
  };
}

/**
 * 计算单名好汉当前装备带来的四维小数加成：{ atk, hp, def, spd }。
 * 每件装备加成 × (1 + 0.10 × level)，再按属性相加。
 */
export function equipBonusOf(
  equipRefs: HeroEquipRefs | null | undefined,
  inventory: ReadonlyArray<EquipInstance> | null | undefined,
  equipmentDefs: ReadonlyArray<EquipDef> = DEFAULT_EQUIPMENT,
  stepBonus: number = EQUIP_ENHANCE_STEP_BONUS,
): Stats {
  const total: Stats = { atk: 0, hp: 0, def: 0, spd: 0 };
  if (!equipRefs || !inventory || inventory.length === 0) {
    return total;
  }

  const instMap = new Map<number, EquipInstance>();
  for (const item of inventory) {
    instMap.set(item.uid, item);
  }
  const defMap = new Map<string, EquipDef>();
  for (const def of equipmentDefs) {
    defMap.set(def.id, def);
  }

  for (const slot of EQUIP_SLOTS) {
    const uid = equipRefs[slot];
    if (uid == null) continue;
    const inst = instMap.get(uid);
    if (!inst) continue;
    const def = defMap.get(inst.defId);
    if (!def) continue;
    const lv = Math.max(0, Math.floor(inst.level || 0));
    const mult = 1 + stepBonus * lv;
    total.atk += (def.bonus.atk ?? 0) * mult;
    total.hp += (def.bonus.hp ?? 0) * mult;
    total.def += (def.bonus.def ?? 0) * mult;
    total.spd += (def.bonus.spd ?? 0) * mult;
  }

  return {
    atk: roundDecimal(total.atk),
    hp: roundDecimal(total.hp),
    def: roundDecimal(total.def),
    spd: roundDecimal(total.spd),
  };
}

export function enhanceEquipCost(
  quality: number,
  curLevel: number,
  config?: Pick<GameConfig, 'equipEnhanceBaseCost' | 'equipEnhanceExpBase'>,
): number {
  const base = config?.equipEnhanceBaseCost ?? EQUIP_ENHANCE_BASE_COST;
  const expBase = config?.equipEnhanceExpBase ?? EQUIP_ENHANCE_EXP_BASE;
  if (expBase > 1) {
    return Math.round(base * quality * Math.pow(expBase, Math.max(0, curLevel)));
  }
  return Math.round(base * quality * (curLevel + 1));
}

export function rollEquipQuality(
  weights: Readonly<Record<string, number>>,
  rng: () => number,
): EquipQuality {
  const qualities: EquipQuality[] = [1, 2, 3, 4, 5];
  let total = 0;
  for (const q of qualities) {
    total += Math.max(0, weights[String(q)] ?? 0);
  }
  if (total <= 0) return 1;
  let roll = rng() * total;
  for (const q of qualities) {
    const w = Math.max(0, weights[String(q)] ?? 0);
    if (roll < w) return q;
    roll -= w;
  }
  return 5;
}

export function rollEquipDef(
  weights: Readonly<Record<string, number>>,
  rng: () => number,
  equipmentDefs: ReadonlyArray<EquipDef> = DEFAULT_EQUIPMENT,
): EquipDef | null {
  if (equipmentDefs.length === 0) return null;
  const quality = rollEquipQuality(weights, rng);
  let pool = equipmentDefs.filter((d) => d.quality === quality);
  if (pool.length === 0) {
    pool = [...equipmentDefs];
  }
  const idx = Math.max(0, Math.min(pool.length - 1, Math.floor(rng() * pool.length)));
  return pool[idx] ?? null;
}

export function getStageChapterNumber(stageId: number): 1 | 2 | 3 {
  if (stageId <= 10) return 1;
  if (stageId <= 20) return 2;
  return 3;
}
