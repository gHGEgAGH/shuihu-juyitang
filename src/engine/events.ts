import eventsRaw from '../data/events.json' with { type: 'json' };
import type { ChestTier } from './chests.ts';

export type SevenDayMetric =
  | 'loginDay'
  | 'maxStage'
  | 'towerMaxFloor'
  | 'totalPulls'
  | 'maxStar'
  | 'maxAscend'
  | 'convoyBest'
  | 'chestsOpened'
  | 'ownedHeroes';

export interface EventRewardBundle {
  silver?: number;
  tokens?: number;
  talismans?: number;
  wishlistShards?: number;
  equipQuality?: 3 | 4 | 5;
  chestTier?: ChestTier;
  chestCount?: number;
}

export interface SevenDayTaskDef {
  id: string;
  day: number; // 1..7
  title: string;
  desc: string;
  metric: SevenDayMetric;
  target: number;
  reward: EventRewardBundle;
}

export type WeeklyEventType = 'chest_week' | 'gacha_week' | 'market_week';

export interface WeeklyMilestoneDef {
  id: string;
  target: number;
  title: string;
  reward: EventRewardBundle;
}

export interface WeeklyThemeDef {
  id: WeeklyEventType;
  name: string;
  badge: string;
  desc: string;
  scoreUnit: string;
  milestones: WeeklyMilestoneDef[];
}

export interface TokenExchangeOfferDef {
  id: string;
  title: string;
  desc: string;
  tokenCost: number;
  weeklyLimit: number;
  scorePoints: number;
  reward: EventRewardBundle;
}

export interface EventsConfigData {
  sevenDayTasks: SevenDayTaskDef[];
  weeklyThemes: Record<WeeklyEventType, WeeklyThemeDef>;
  tokenExchangeShop: TokenExchangeOfferDef[];
}

export interface WeeklyEventState {
  weekKey: string;
  score: number;
  claimed: string[];
  shopBought: Record<string, number>;
}

export interface IsoWeekInfo {
  weekKey: string;
  isoYear: number;
  isoWeek: number;
  /** 连续周序，用于稳定模 3 轮换（不因跨年跳变） */
  epochWeekIndex: number;
  type: WeeklyEventType;
  theme: WeeklyThemeDef;
}

export const EVENTS_CONFIG = eventsRaw as EventsConfigData;
export const WEEKLY_ROTATION: readonly WeeklyEventType[] = [
  'chest_week',
  'gacha_week',
  'market_week',
];

const MS_PER_DAY = 86_400_000;
const MS_PER_WEEK = 7 * MS_PER_DAY;

/** 按建号时间计算当前是第几天（1..∞，自然日维度，避免 23:55 建号次日 00:05 仍算第 1 天） */
export function getAccountDayNumber(createdAt: number, now: number): number {
  const start = new Date(createdAt);
  const cur = new Date(now);
  const startMidnight = Date.UTC(start.getFullYear(), start.getMonth(), start.getDate());
  const curMidnight = Date.UTC(cur.getFullYear(), cur.getMonth(), cur.getDate());
  const diffDays = Math.floor((curMidnight - startMidnight) / MS_PER_DAY);
  return Math.max(1, diffDays + 1);
}

/**
 * 纯函数计算自然周信息与 3 周循环庆典类型（周一 00:00 切换）：
 * - 使用距 1970-01-05（首个周一）的连续整周数模 3 轮换，跨年永不断档；
 * - 开箱周 → 寻访周 → 鬼市周 无缝循环。
 */
export function getWeeklyEventInfo(now: number): IsoWeekInfo {
  const d = new Date(now);
  const localMidnightUtc = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  const dayOfWeek = (new Date(localMidnightUtc).getUTCDay() + 6) % 7; // Mon=0 .. Sun=6
  const mondayUtc = localMidnightUtc - dayOfWeek * MS_PER_DAY;

  // 1970-01-05 00:00 UTC is Monday (epoch day 4)
  const EPOCH_MONDAY = 4 * MS_PER_DAY;
  const epochWeekIndex = Math.floor((mondayUtc - EPOCH_MONDAY) / MS_PER_WEEK);

  // ISO year & ISO week number (Thursday of the current week determines ISO year)
  const thursday = new Date(mondayUtc + 3 * MS_PER_DAY);
  const isoYear = thursday.getUTCFullYear();
  const jan4 = Date.UTC(isoYear, 0, 4);
  const jan4Dow = (new Date(jan4).getUTCDay() + 6) % 7;
  const week1Monday = jan4 - jan4Dow * MS_PER_DAY;
  const isoWeek = Math.floor((mondayUtc - week1Monday) / MS_PER_WEEK) + 1;

  const weekKey = `${isoYear}-W${String(isoWeek).padStart(2, '0')}`;
  const rotIdx = ((epochWeekIndex % 3) + 3) % 3;
  const type = WEEKLY_ROTATION[rotIdx];
  return {
    weekKey,
    isoYear,
    isoWeek,
    epochWeekIndex,
    type,
    theme: EVENTS_CONFIG.weeklyThemes[type],
  };
}

export function createInitialWeeklyEventState(now: number): WeeklyEventState {
  return {
    weekKey: getWeeklyEventInfo(now).weekKey,
    score: 0,
    claimed: [],
    shopBought: {},
  };
}

export function syncWeeklyEventState(
  current: WeeklyEventState | undefined,
  now: number,
): WeeklyEventState {
  const info = getWeeklyEventInfo(now);
  if (!current || current.weekKey !== info.weekKey) {
    return {
      weekKey: info.weekKey,
      score: 0,
      claimed: [],
      shopBought: {},
    };
  }
  return current;
}

/** 仅当本周活动类型匹配时累加周庆典积分（开箱周自带 1.5× 积分倍率） */
export function addWeeklyScore(
  current: WeeklyEventState | undefined,
  now: number,
  sourceType: WeeklyEventType,
  rawPoints: number,
): WeeklyEventState {
  const synced = syncWeeklyEventState(current, now);
  if (rawPoints <= 0) return synced;
  const info = getWeeklyEventInfo(now);
  if (info.type !== sourceType) return synced;
  const gained =
    sourceType === 'chest_week'
      ? Math.max(1, Math.ceil(rawPoints * 1.5))
      : Math.floor(rawPoints);
  return {
    ...synced,
    score: synced.score + gained,
  };
}

/** 计算常驻军令兑换坊单价（鬼市周期间自动享 7 折特惠！） */
export function effectiveTokenExchangeCost(
  offer: TokenExchangeOfferDef,
  now: number,
): { cost: number; discounted: boolean } {
  const info = getWeeklyEventInfo(now);
  if (info.type === 'market_week') {
    return { cost: Math.max(1, Math.round(offer.tokenCost * 0.7)), discounted: true };
  }
  return { cost: offer.tokenCost, discounted: false };
}

export interface SevenDayProgressSnapshot {
  loginDay: number;
  maxStage: number;
  towerMaxFloor: number;
  totalPulls: number;
  maxStar: number;
  maxAscend: number;
  convoyBest: number;
  chestsOpened: number;
  ownedHeroes: number;
}

export function getSevenDayMetricValue(
  metric: SevenDayMetric,
  snap: SevenDayProgressSnapshot,
): number {
  return snap[metric] ?? 0;
}
