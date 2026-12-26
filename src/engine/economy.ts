import economyRaw from '../data/economy.json' with { type: 'json' };
import { simulateBattle } from './battle.ts';
import type {
  BattleLogEntry,
  BattleUnitInput,
  EquipDef,
  GameConfig,
  HeroDef,
} from './types.ts';

export type DailyTaskId = 'battle' | 'gacha' | 'levelup' | 'equip' | 'convoy';

export interface EconomyReward {
  silver: number;
  tokens: number;
  minions: number;
}

export interface DailyTaskDef {
  id: DailyTaskId;
  title: string;
  desc: string;
  target: number;
  reward: EconomyReward;
}

export interface DailyMilestoneDef {
  id: string;
  needClaimed: number;
  title: string;
  reward: EconomyReward;
}

export interface ConvoyTierDef {
  id: string;
  name: string;
  minDamage: number;
  silver: number;
  tokens: number;
}

export interface EconomyConfig {
  dailyTasks: DailyTaskDef[];
  dailyMilestones: DailyMilestoneDef[];
  convoy: {
    dailyLimit: number;
    maxRounds: number;
    tiers: ConvoyTierDef[];
  };
  blackMarket: {
    cycleHours: number;
    slotCount: number;
    dailyManualRefreshMax: number;
    manualRefreshCost: number;
    smeltSilverByQuality: Record<string, number>;
  };
}

export type MarketCurrency = 'silver' | 'minions';
export type MarketOfferKind = 'tokens' | 'idle_boost' | 'hero_shard' | 'equip';

export interface BlackMarketOffer {
  id: string;
  kind: MarketOfferKind;
  title: string;
  subtitle: string;
  currency: MarketCurrency;
  price: number;
  originalPrice: number;
  /** 折扣标签，如 5 表示 5 折 */
  discountFold: number;
  purchased: boolean;
  /** 根据 kind 携带目标数据 */
  amount?: number;
  heroId?: string;
  equipDefId?: string;
  badge?: string;
}

export interface EconomyState {
  dayKey: string;
  dailyProgress: Record<DailyTaskId, number>;
  dailyClaimed: DailyTaskId[];
  milestonesClaimed: string[];
  convoyRunsUsed: number;
  convoyBestDamage: number;
  marketCycleId: number;
  marketOffers: BlackMarketOffer[];
  marketRefreshUsed: number;
  marketFreeRefresh: number;
}

export interface ConvoyBattleOutcome {
  totalDamage: number;
  rounds: number;
  tier: ConvoyTierDef;
  rewardSilver: number;
  rewardTokens: number;
  log: BattleLogEntry[];
}

export const DEFAULT_ECONOMY_CONFIG = economyRaw as EconomyConfig;

export function getDayKey(ts: number): string {
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getMarketCycleId(
  ts: number,
  cycleHours: number = DEFAULT_ECONOMY_CONFIG.blackMarket.cycleHours,
): number {
  const ms = Math.max(1, cycleHours) * 3600 * 1000;
  return Math.floor(Math.max(0, ts) / ms);
}

export function getMarketNextRefreshTs(
  ts: number,
  cycleHours: number = DEFAULT_ECONOMY_CONFIG.blackMarket.cycleHours,
): number {
  const ms = Math.max(1, cycleHours) * 3600 * 1000;
  return (getMarketCycleId(ts, cycleHours) + 1) * ms;
}

export function createEmptyDailyProgress(): Record<DailyTaskId, number> {
  return {
    battle: 0,
    gacha: 0,
    levelup: 0,
    equip: 0,
    convoy: 0,
  };
}

function pickRandom<T>(list: ReadonlyArray<T>, rng: () => number): T {
  const idx = Math.min(list.length - 1, Math.max(0, Math.floor(rng() * list.length)));
  return list[idx];
}

const EQUIP_SLOT_LABEL: Record<string, string> = {
  weapon: '兵器',
  armor: '护甲',
  mount: '坐骑',
};

export function equipSlotLabel(slot: string): string {
  return EQUIP_SLOT_LABEL[slot] ?? slot;
}

/**
 * 生成 6 格十字坡限时黑市货架（纯函数、可复现）：
 * 1. 稀缺军令包（4–6 折，银两）
 * 2. 急行军令（立刻结算 1 小时当前关卡挂机银两，喽啰或银两）
 * 3. 天罡 SSR 好汉碎片（4–7 折，银两）
 * 4. 地煞 SR 好汉碎片（4–6 折，喽啰）
 * 5. 精/宝装备直购（4–7 折，银两）
 * 6. 宝/传高品质装备直购（5–7 折，银两）
 */
export function generateBlackMarketOffers(
  heroes: ReadonlyArray<HeroDef>,
  equipmentDefs: ReadonlyArray<EquipDef>,
  rng: () => number = Math.random,
  cycleTag: string = 'm',
): BlackMarketOffer[] {
  const offers: BlackMarketOffer[] = [];
  const ssrHeroes = heroes.filter((h) => h.rarity === 'SSR');
  const srHeroes = heroes.filter((h) => h.rarity === 'SR');
  const midEquips = equipmentDefs.filter((e) => e.quality === 3 || e.quality === 4);
  const highEquips = equipmentDefs.filter((e) => e.quality === 4 || e.quality === 5);

  // 1) 军令包（3–5 枚）
  const tokenAmt = 3 + Math.floor(rng() * 3);
  const tokenOrig = tokenAmt * 600;
  const tokenFold = 4 + Math.floor(rng() * 3); // 4~6 折
  offers.push({
    id: `${cycleTag}-tokens`,
    kind: 'tokens',
    title: `梁山军令 ×${tokenAmt}`,
    subtitle: '好汉升阶突破紧缺军令',
    currency: 'silver',
    originalPrice: tokenOrig,
    price: Math.round((tokenOrig * tokenFold) / 10),
    discountFold: tokenFold,
    purchased: false,
    amount: tokenAmt,
    badge: '紧俏',
  });

  // 2) 急行军令（立刻结算 1 小时挂机收益）
  const useMinions = rng() < 0.5;
  offers.push({
    id: `${cycleTag}-boost`,
    kind: 'idle_boost',
    title: '急行军令（1小时挂机）',
    subtitle: '立刻获得当前关卡 60 分钟挂机银两',
    currency: useMinions ? 'minions' : 'silver',
    originalPrice: useMinions ? 8 : 500,
    price: useMinions ? 4 : 250,
    discountFold: 5,
    purchased: false,
    amount: 60,
    badge: '5折',
  });

  // 3) SSR 天罡碎片（银两折扣）
  if (ssrHeroes.length > 0) {
    const hero = pickRandom(ssrHeroes, rng);
    const fold = 4 + Math.floor(rng() * 4); // 4~7 折
    const orig = 2400;
    offers.push({
      id: `${cycleTag}-ssr-${hero.id}`,
      kind: 'hero_shard',
      title: `${hero.name} 同名碎片 ×1`,
      subtitle: `${hero.starName}·${hero.faction} SSR（未拥有直接招募）`,
      currency: 'silver',
      originalPrice: orig,
      price: Math.round((orig * fold) / 10),
      discountFold: fold,
      purchased: false,
      heroId: hero.id,
      amount: 1,
      badge: '天罡',
    });
  }

  // 4) SR 地煞碎片（喽啰特惠，给喽啰新出口）
  if (srHeroes.length > 0) {
    const hero = pickRandom(srHeroes, rng);
    const fold = 5 + Math.floor(rng() * 2); // 5~6 折
    const orig = 12;
    offers.push({
      id: `${cycleTag}-sr-${hero.id}`,
      kind: 'hero_shard',
      title: `${hero.name} 同名碎片 ×1`,
      subtitle: `${hero.starName}·${hero.faction} SR（喽啰特惠）`,
      currency: 'minions',
      originalPrice: orig,
      price: Math.max(5, Math.round((orig * fold) / 10)),
      discountFold: fold,
      purchased: false,
      heroId: hero.id,
      amount: 1,
      badge: '地煞',
    });
  }

  // 5) 精/宝装备直购
  if (midEquips.length > 0) {
    const eq = pickRandom(midEquips, rng);
    const orig = eq.quality === 4 ? 2600 : 1500;
    const fold = 4 + Math.floor(rng() * 4); // 4~7 折
    offers.push({
      id: `${cycleTag}-eq1-${eq.id}`,
      kind: 'equip',
      title: `${eq.qualityName}·${eq.name}`,
      subtitle: `${equipSlotLabel(eq.slot)} · 直购免抽`,
      currency: 'silver',
      originalPrice: orig,
      price: Math.round((orig * fold) / 10),
      discountFold: fold,
      purchased: false,
      equipDefId: eq.id,
      badge: eq.qualityName,
    });
  }

  // 6) 宝/传高品质装备直购
  if (highEquips.length > 0) {
    const eq = pickRandom(highEquips, rng);
    const orig = eq.quality === 5 ? 5200 : 2800;
    const fold = 5 + Math.floor(rng() * 3); // 5~7 折
    offers.push({
      id: `${cycleTag}-eq2-${eq.id}`,
      kind: 'equip',
      title: `${eq.qualityName}·${eq.name}`,
      subtitle: `${equipSlotLabel(eq.slot)} · 稀世奇珍`,
      currency: 'silver',
      originalPrice: orig,
      price: Math.round((orig * fold) / 10),
      discountFold: fold,
      purchased: false,
      equipDefId: eq.id,
      badge: eq.quality === 5 ? '传说' : '珍宝',
    });
  }

  return offers;
}

export function createInitialEconomyState(
  now: number,
  heroes: ReadonlyArray<HeroDef>,
  equipmentDefs: ReadonlyArray<EquipDef>,
  rng: () => number = Math.random,
  econConfig: EconomyConfig = DEFAULT_ECONOMY_CONFIG,
): EconomyState {
  const cycleId = getMarketCycleId(now, econConfig.blackMarket.cycleHours);
  return {
    dayKey: getDayKey(now),
    dailyProgress: createEmptyDailyProgress(),
    dailyClaimed: [],
    milestonesClaimed: [],
    convoyRunsUsed: 0,
    convoyBestDamage: 0,
    marketCycleId: cycleId,
    marketOffers: generateBlackMarketOffers(heroes, equipmentDefs, rng, `c${cycleId}`),
    marketRefreshUsed: 0,
    marketFreeRefresh: 0,
  };
}

/**
 * 同步自然日与 4 小时黑市周期（纯函数）：
 * - 跨日：重置日课进度/领取、生辰纲次数、黑市手动刷新次数（保留历史最高伤与赠送免费刷新）
 * - 跨 4 小时周期：自动生成新一期 6 格黑市货架
 */
export function syncEconomyClock(
  economy: EconomyState,
  now: number,
  heroes: ReadonlyArray<HeroDef>,
  equipmentDefs: ReadonlyArray<EquipDef>,
  rng: () => number = Math.random,
  econConfig: EconomyConfig = DEFAULT_ECONOMY_CONFIG,
): EconomyState {
  const nextDayKey = getDayKey(now);
  const nextCycleId = getMarketCycleId(now, econConfig.blackMarket.cycleHours);
  const dayChanged = nextDayKey > economy.dayKey;
  const cycleChanged = nextCycleId > economy.marketCycleId || economy.marketOffers.length === 0;

  if (!dayChanged && !cycleChanged) return economy;

  return {
    ...economy,
    ...(dayChanged
      ? {
          dayKey: nextDayKey,
          dailyProgress: createEmptyDailyProgress(),
          dailyClaimed: [],
          milestonesClaimed: [],
          convoyRunsUsed: 0,
          marketRefreshUsed: 0,
        }
      : {}),
    ...(cycleChanged
      ? {
          marketCycleId: nextCycleId,
          marketOffers: generateBlackMarketOffers(
            heroes,
            equipmentDefs,
            rng,
            `c${nextCycleId}`,
          ),
        }
      : {}),
  };
}

export function smeltEquipValue(
  quality: number,
  enhanceLevel: number,
  econConfig: EconomyConfig = DEFAULT_ECONOMY_CONFIG,
): number {
  const base = econConfig.blackMarket.smeltSilverByQuality[String(quality)] ?? 150;
  // 强化过的装备额外返还部分强化投入（按等级递进）
  const enhanceRefund =
    enhanceLevel > 0 ? Math.round(enhanceLevel * quality * 90) : 0;
  return base + enhanceRefund;
}

export function resolveConvoyTier(
  totalDamage: number,
  econConfig: EconomyConfig = DEFAULT_ECONOMY_CONFIG,
): ConvoyTierDef {
  const tiers = econConfig.convoy.tiers;
  let picked = tiers[0];
  for (const t of tiers) {
    if (totalDamage >= t.minDamage) {
      picked = t;
    }
  }
  return picked;
}

/**
 * 智取生辰纲：构造高血低攻的押镖官军 5 人阵，复用 simulateBattle 跑 10 回合，
 * 统计我方累计输出总伤害并按档位结算银两 + 军令。
 */
export function simulateConvoyBattle(
  allyUnits: ReadonlyArray<BattleUnitInput>,
  config: GameConfig,
  rng: () => number = Math.random,
  econConfig: EconomyConfig = DEFAULT_ECONOMY_CONFIG,
): ConvoyBattleOutcome {
  const convoyEnemies: BattleUnitInput[] = [
    {
      id: 'convoy-0',
      name: '押镖前锋·杨志部',
      position: 0,
      stats: { atk: 45, hp: 32000, def: 45, spd: 70 },
      skill: { name: '护镖铁盾', type: '护盾', target: 'self', power: 0.6 },
    },
    {
      id: 'convoy-1',
      name: '禁军护卫',
      position: 1,
      stats: { atk: 42, hp: 32000, def: 42, spd: 68 },
      skill: { name: '列阵防守', type: '单体', target: 'enemy_single', power: 1.0 },
    },
    {
      id: 'convoy-2',
      name: '生辰金银车',
      position: 2,
      stats: { atk: 20, hp: 50000, def: 30, spd: 50 },
      skill: { name: '金玉满堂', type: '加攻', target: 'self', power: 0.05 },
    },
    {
      id: 'convoy-3',
      name: '府衙老都管',
      position: 3,
      stats: { atk: 38, hp: 28000, def: 38, spd: 65 },
      skill: { name: '催促赶路', type: '单体', target: 'enemy_single', power: 1.0 },
    },
    {
      id: 'convoy-4',
      name: '押运虞候',
      position: 4,
      stats: { atk: 40, hp: 28000, def: 38, spd: 66 },
      skill: { name: '长枪戒备', type: '单体', target: 'enemy_single', power: 1.0 },
    },
  ];

  const convoyConfig: GameConfig = {
    ...config,
    maxRounds: econConfig.convoy.maxRounds,
  };
  const battle = simulateBattle(allyUnits, convoyEnemies, convoyConfig, rng);

  let totalDamage = 0;
  for (const entry of battle.log) {
    if (entry.actorSide === 'ally' && typeof entry.damage === 'number' && entry.damage > 0) {
      totalDamage += entry.damage;
    }
  }

  const tier = resolveConvoyTier(totalDamage, econConfig);
  return {
    totalDamage,
    rounds: battle.rounds,
    tier,
    rewardSilver: tier.silver,
    rewardTokens: tier.tokens,
    log: battle.log,
  };
}
