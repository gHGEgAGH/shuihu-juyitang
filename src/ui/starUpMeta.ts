import configRaw from '../data/config.json' with { type: 'json' };
import {
  calcPower,
  canStarUp,
  heroFinalStats,
  starUpCost,
} from '../engine/progress.ts';
import type {
  GameConfig,
  HeroDef,
  StarUpCostEntry,
  Stats,
} from '../engine/types.ts';
import type { RosterHero } from '../state/gameState.ts';
import { getStarRealmMeta, type StarRealmMeta } from './heroAura.ts';

const DEFAULT_STAR_MAX = (configRaw as GameConfig).starMax;

/** 升星「排座次」演出总时长（ms），严格控制 ≤ 1600ms */
export const STAR_UP_CEREMONY_DURATION_MS = 1450;
/** 弹窗内单人战力滚动时长（ms） */
export const STAR_UP_POWER_ROLL_MS = 680;
/** 朱红印章盖落延迟（ms） */
export const STAR_UP_STAMP_DELAY_MS = 420;
/** 满星状态统一文案 */
export const MAX_STAR_STATUS_TEXT = '已臻天罡无极';

export interface StarRankTier {
  star: number;
  seal: string;
  seatLabel: string;
  headline: string;
  flavor: string;
}

const STAR_RANK_TIERS: Readonly<Record<number, StarRankTier>> = {
  // 一境·聚义新锐（1~4★，1 档初光）
  1: {
    star: 1,
    seal: '初入',
    seatLabel: '一境·聚义新锐 · 1★（初光）',
    headline: '星位初定 1★ · 初入聚义',
    flavor: '初上梁山，星位初定，一点初光随行。',
  },
  2: {
    star: 2,
    seal: '落座',
    seatLabel: '一境·聚义新锐 · 2★（初光）',
    headline: '星位 +1 · 初定座次',
    flavor: '忠义堂前初定席位，水泊渐显锋芒。',
  },
  3: {
    star: 3,
    seal: '立功',
    seatLabel: '一境·聚义新锐 · 3★（初光）',
    headline: '星位 +1 · 沙场立功',
    flavor: '连破官军先锋营寨，威名初振山东。',
  },
  4: {
    star: 4,
    seal: '新锐',
    seatLabel: '一境·聚义新锐 · 4★（初光圆满）',
    headline: '星位 +1 · 新锐圆满',
    flavor: '初光境界已臻圆满，一步即踏微芒骁将！',
  },
  // 二境·梁山骁将（5~8★，2 档微芒，暴击 +4%）
  5: {
    star: 5,
    seal: '微芒',
    seatLabel: '二境·梁山骁将 · 5★（微芒破境）',
    headline: '破境 5★ · 梁山骁将',
    flavor: '微芒光环初现，战斗暴击率 +4%，独当一面！',
  },
  6: {
    star: 6,
    seal: '骁勇',
    seatLabel: '二境·梁山骁将 · 6★（微芒）',
    headline: '骁将 6★ · 勇冠三军',
    flavor: '刀枪并举破阵斩旗，八百里水泊传颂英名。',
  },
  7: {
    star: 7,
    seal: '虎威',
    seatLabel: '二境·梁山骁将 · 7★（微芒）',
    headline: '骁将 7★ · 虎威赫赫',
    flavor: '一骑当千声震山谷，敌阵望风披靡。',
  },
  8: {
    star: 8,
    seal: '大将',
    seatLabel: '二境·梁山骁将 · 8★（微芒圆满）',
    headline: '骁将 8★ · 骁将登峰',
    flavor: '微芒境大成，天罡本源觉醒近在咫尺！',
  },
  // 三境·天罡觉醒（9~12★，3 档流光，暴击 +8% / 终伤 +8%）
  9: {
    star: 9,
    seal: '觉一',
    seatLabel: '三境·天罡觉醒 · 9★（流光破境）',
    headline: '天罡觉醒 9★ · 流光初现',
    flavor: '石碣星魂苏醒！流光星环加身，暴击 +8% / 最终伤害 +8%！',
  },
  10: {
    star: 10,
    seal: '觉二',
    seatLabel: '三境·天罡觉醒 · 10★（流光）',
    headline: '天罡觉醒 10★ · 十星耀泊',
    flavor: '星辉流转水泊夜空，单核斩将势不可挡。',
  },
  11: {
    star: 11,
    seal: '觉三',
    seatLabel: '三境·天罡觉醒 · 11★（流光）',
    headline: '天罡觉醒 11★ · 破阵惊雷',
    flavor: '罡气凝练如虹，举手投足皆带破军之势。',
  },
  12: {
    star: 12,
    seal: '觉满',
    seatLabel: '三境·天罡觉醒 · 12★（流光圆满）',
    headline: '天罡觉醒 12★ · 流光大成',
    flavor: '觉醒四重圆满无瑕，蓄势迈向星宿化境！',
  },
  // 四境·星宿化境（13~16★，4 档华彩，暴击 +12% / 终伤 +15% / 开局怒 +15）
  13: {
    star: 13,
    seal: '化一',
    seatLabel: '四境·星宿化境 · 13★（华彩破境）',
    headline: '星宿化境 13★ · 华彩四芒',
    flavor: '华彩光环与流星字效解锁！开局自带额外 15 怒气！',
  },
  14: {
    star: 14,
    seal: '化二',
    seatLabel: '四境·星宿化境 · 14★（华彩）',
    headline: '星宿化境 14★ · 星河倒悬',
    flavor: '星宿伟力倾泻而出，万军丛中如入无人之境。',
  },
  15: {
    star: 15,
    seal: '化三',
    seatLabel: '四境·星宿化境 · 15★（华彩）',
    headline: '星宿化境 15★ · 威震九州',
    flavor: '忠义星光辉映大宋山河，朝廷精锐闻风丧胆。',
  },
  16: {
    star: 16,
    seal: '化满',
    seatLabel: '四境·星宿化境 · 16★（华彩圆满）',
    headline: '星宿化境 16★ · 化境圆满',
    flavor: '四芒华彩已至极巅，即将加冕天魁极尊！',
  },
  // 五境·天魁极尊（17~19★，5 档满虹，暴击 +16% / 终伤 +22% / 暴伤 +20% / 开局怒 +25）
  17: {
    star: 17,
    seal: '魁一',
    seatLabel: '五境·天魁极尊 · 17★（满虹破境）',
    headline: '天魁极尊 17★ · 满虹加冠',
    flavor: '满虹长芒飘带显现！暴伤 +20%、开局额外 25 怒气！',
  },
  18: {
    star: 18,
    seal: '魁二',
    seatLabel: '五境·天魁极尊 · 18★（满虹）',
    headline: '天魁极尊 18★ · 盖世无双',
    flavor: '百八星宿齐鸣相和，单骑纵横无人可挡。',
  },
  19: {
    star: 19,
    seal: '魁极',
    seatLabel: '五境·天魁极尊 · 19★（满虹极巅）',
    headline: '天魁极尊 19★ · 咫尺天虹',
    flavor: '距 20★ 天虹炫彩金卡仅一步之遥！',
  },
  // 六境·天罡无极（20★，6 档天虹，全游唯一炫彩金卡！）
  20: {
    star: 20,
    seal: '无极',
    seatLabel: '六境·天罡无极 · 20★（天虹炫彩金卡）',
    headline: '天罡圆满 20★ · 天虹炫彩金卡',
    flavor: '星魂登峰造极，唯一七彩天虹炫彩金卡加身，首回合免控、替天行道！',
  },
};

export function getStarRankTier(targetStar: number): StarRankTier {
  const clamped = Number.isFinite(targetStar)
    ? Math.max(1, Math.min(DEFAULT_STAR_MAX, Math.floor(targetStar)))
    : 1;
  return STAR_RANK_TIERS[clamped] ?? STAR_RANK_TIERS[DEFAULT_STAR_MAX];
}

export interface StarUpPreview {
  currentStar: number;
  nextStar: number | null;
  maxStar: number;
  isMaxStar: boolean;
  currentRealm: StarRealmMeta;
  nextRealm: StarRealmMeta | null;
  crossesRealm: boolean;
  cost: StarUpCostEntry | null;
  canPromote: boolean;
  dupOwned: number;
  dupRequired: number;
  dupMissing: number;
  silverOwned: number;
  silverRequired: number;
  silverMissing: number;
  missingReasons: string[];
  currentStats: Stats;
  nextStats: Stats | null;
  currentPower: number;
  nextPower: number | null;
  powerDelta: number;
  currentMult: number;
  nextMult: number | null;
  starMultPerStep: number;
}

export function buildStarUpPreview(
  hero: Pick<HeroDef, 'base'>,
  entry: Pick<RosterHero, 'level' | 'star' | 'duplicates'> & { ascend?: number },
  silver: number,
  config: GameConfig,
  equipBonus?: Partial<Stats>,
): StarUpPreview {
  const cost = starUpCost(entry.star, config);
  const isMaxStar = cost === null;
  const nextStar = isMaxStar ? null : entry.star + 1;

  const currentStats = heroFinalStats(
    hero,
    {
      level: entry.level,
      star: entry.star,
      ascend: entry.ascend ?? 0,
      equipBonus,
    },
    config,
  );
  const currentPower = calcPower(currentStats, config);
  const nextStats =
    nextStar !== null
      ? heroFinalStats(
          hero,
          {
            level: entry.level,
            star: nextStar,
            ascend: entry.ascend ?? 0,
            equipBonus,
          },
          config,
        )
      : null;
  const nextPower = nextStats !== null ? calcPower(nextStats, config) : null;
  const powerDelta = nextPower !== null ? nextPower - currentPower : 0;

  const dupRequired = cost ? cost.dup : 0;
  const silverRequired = cost ? cost.silver : 0;
  const dupMissing = cost ? Math.max(0, cost.dup - entry.duplicates) : 0;
  const silverMissing = cost ? Math.max(0, cost.silver - silver) : 0;

  const missingReasons: string[] = [];
  if (dupMissing > 0) {
    missingReasons.push(`碎片差 ${dupMissing}`);
  }
  if (silverMissing > 0) {
    missingReasons.push(`银两差 ${silverMissing} 两`);
  }

  const canPromote =
    !isMaxStar && canStarUp(entry.star, entry.duplicates, silver, config);

  const currentMult = Math.pow(config.starMult, Math.max(0, entry.star - 1));
  const nextMult =
    nextStar !== null
      ? Math.pow(config.starMult, Math.max(0, nextStar - 1))
      : null;

  const currentRealm = getStarRealmMeta(entry.star, config.starMax);
  const nextRealm =
    nextStar !== null ? getStarRealmMeta(nextStar, config.starMax) : null;
  const crossesRealm =
    nextRealm !== null && nextRealm.tier > currentRealm.tier;

  return {
    currentStar: entry.star,
    nextStar,
    maxStar: config.starMax,
    isMaxStar,
    currentRealm,
    nextRealm,
    crossesRealm,
    cost,
    canPromote,
    dupOwned: entry.duplicates,
    dupRequired,
    dupMissing,
    silverOwned: silver,
    silverRequired,
    silverMissing,
    missingReasons,
    currentStats,
    nextStats,
    currentPower,
    nextPower,
    powerDelta,
    currentMult,
    nextMult,
    starMultPerStep: config.starMult,
  };
}

export function formatStarMultiplier(mult: number): string {
  return `×${Number(mult.toFixed(2))}`;
}

export function formatStarUpButtonLabel(preview: StarUpPreview): string {
  if (preview.isMaxStar || !preview.cost) {
    return MAX_STAR_STATUS_TEXT;
  }
  return `升星 · 碎片 ${preview.cost.dup} / ${preview.cost.silver} 两`;
}

export function formatStarUpSuccessBanner(
  heroName: string,
  targetStar: number,
  powerDelta: number,
): string {
  const tier = getStarRankTier(targetStar);
  const deltaText =
    powerDelta > 0 ? `，单人战力 +${powerDelta.toLocaleString()}` : '';
  return `排座次礼成！${heroName}晋升 ${targetStar}★（${tier.headline}${deltaText}）`;
}
