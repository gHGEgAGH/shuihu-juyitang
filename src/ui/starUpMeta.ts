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
  1: {
    star: 1,
    seal: '初入',
    seatLabel: '第 1 阶 · 初入聚义',
    headline: '天罡星位 · 初入聚义',
    flavor: '初上梁山，星位初定，一点微光随行。',
  },
  2: {
    star: 2,
    seal: '初定',
    seatLabel: '第 2 阶 · 初入聚义',
    headline: '天罡星位 +1 · 初定座次',
    flavor: '忠义堂前初定席位，星辉破云而出。',
  },
  3: {
    star: 3,
    seal: '中坚',
    seatLabel: '第 3 阶 · 梁山中坚',
    headline: '天罡星位 +1 · 梁山中坚',
    flavor: '水泊声威日隆，足堪独领一军破阵。',
  },
  4: {
    star: 4,
    seal: '上将',
    seatLabel: '第 4 阶 · 聚义上将',
    headline: '天罡星位 +1 · 聚义上将',
    flavor: '石碣星芒映照山寨，虎将威名震八方。',
  },
  5: {
    star: 5,
    seal: '正位',
    seatLabel: '第 5 阶 · 星宿圆满',
    headline: '天罡星位 +1 · 已列天罡正位',
    flavor: '星宿归位圆满无缺，梁山英名千古留芳！',
  },
  6: {
    star: 6,
    seal: '天位',
    seatLabel: '第 6 阶 · 炫彩金卡',
    headline: '天罡星位 +1 · 天虹加身',
    flavor: '星宿圆满成就炫彩金卡，七彩虹光冲霄照彻水泊！',
  },
  7: {
    star: 7,
    seal: '觉一',
    seatLabel: '天罡觉醒 · 一重',
    headline: '天罡觉醒 7★ · 破界初醒',
    flavor: '冲破六星凡胎枷锁，天罡本源觉醒初现锋芒！',
  },
  8: {
    star: 8,
    seal: '觉二',
    seatLabel: '天罡觉醒 · 二重',
    headline: '天罡觉醒 8★ · 星河倒悬',
    flavor: '忠义星火引动九天雷动，单骑横扫千军如卷席！',
  },
  9: {
    star: 9,
    seal: '觉三',
    seatLabel: '天罡觉醒 · 三重',
    headline: '天罡觉醒 9★ · 盖世无双',
    flavor: '百八星宿齐鸣相和，威名震彻大宋九州四海！',
  },
  10: {
    star: 10,
    seal: '无极',
    seatLabel: '天罡觉醒 · 十重无极',
    headline: '天罡圆满 10★ · 替天行道',
    flavor: '星魂登峰造极，梁山聚义万古绝唱！',
  },
};

export function getStarRankTier(targetStar: number): StarRankTier {
  const clamped = Number.isFinite(targetStar)
    ? Math.max(1, Math.min(10, Math.floor(targetStar)))
    : 1;
  return STAR_RANK_TIERS[clamped] ?? STAR_RANK_TIERS[10];
}

export interface StarUpPreview {
  currentStar: number;
  nextStar: number | null;
  maxStar: number;
  isMaxStar: boolean;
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

  return {
    currentStar: entry.star,
    nextStar,
    maxStar: config.starMax,
    isMaxStar,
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
