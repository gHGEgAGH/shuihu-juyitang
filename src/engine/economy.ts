import configRaw from '../data/config.json' with { type: 'json' };
import economyRaw from '../data/economy.json' with { type: 'json' };
import { simulateBattle } from './battle.ts';
import type { ChestTier } from './chests.ts';
import { idleRatePerMin } from './progress.ts';
import type {
  BattleLogEntry,
  BattleResult,
  BattleUnitInput,
  EquipDef,
  GameConfig,
  HeroDef,
} from './types.ts';

const DEFAULT_GAME_CONFIG = configRaw as GameConfig;

export type DailyTaskId = 'battle' | 'gacha' | 'levelup' | 'equip' | 'convoy';

export interface EconomyReward {
  silver: number;
  tokens: number;
  minions: number;
  talismans?: number;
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
  talismans?: number;
  chestTier?: ChestTier;
  chestCount?: number;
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
export type MarketOfferKind = 'tokens' | 'idle_boost' | 'hero_shard' | 'equip' | 'talismans';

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
  rewardTalismans: number;
  chestTier: ChestTier;
  chestCount: number;
  log: BattleLogEntry[];
  battleResult: BattleResult;
  allyUnits: BattleUnitInput[];
  enemyUnits: BattleUnitInput[];
}

/**
 * P1-4 经济闭环动态缩放倍率：按当前 maxStage 挂机速率与第 1 关挂机速率之比缩放，
 * 确保日课、限时黑市、生辰纲与军械库在前中后期（S1~S300+）始终维持健康价值、不崩塌。
 */
export function economyStageSilverScale(
  maxStage: number,
  config: GameConfig = DEFAULT_GAME_CONFIG,
): number {
  const s = Math.max(1, Math.floor(maxStage));
  if (s <= 1) return 1;
  const baseRate = Math.max(1, idleRatePerMin(1, config));
  const curRate = Math.max(baseRate, idleRatePerMin(s, config));
  return Math.max(1, curRate / baseRate);
}

/** 军械库抽装备动态成本（S1 仍为 1,200 两，随主线推进温和放大，避免后期 1 分钟挂机无限抽爆） */
export function armoryGachaCost(
  maxStage: number,
  config: GameConfig = DEFAULT_GAME_CONFIG,
): number {
  const base = config.equipGachaCost ?? config.equipGacha?.cost ?? 1200;
  const scale = economyStageSilverScale(maxStage, config);
  if (scale <= 1) return base;
  return Math.round((base * Math.pow(scale, 0.65)) / 50) * 50;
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
 * 生成 6 格十字坡限时黑市货架（纯函数、可复现；价格随 maxStage 动态微调）：
 * 1. 稀缺军令包（4–6 折，银两）
 * 2. 急行军令（立刻结算 4 小时挂机银两，保底稳赚，喽啰或银两）
 * 3. 天书符折扣包（2–3 张天书符，银两）
 * 4. 天罡 SSR 好汉碎片（4–7 折，银两）
 * 5. 地煞 SR 好汉碎片（5–6 折，喽啰特惠）
 * 6. 精/宝/传高品质装备直购（4–7 折，银两）
 */
export function generateBlackMarketOffers(
  heroes: ReadonlyArray<HeroDef>,
  equipmentDefs: ReadonlyArray<EquipDef>,
  rng: () => number = Math.random,
  cycleTag: string = 'm',
  maxStage: number = 1,
): BlackMarketOffer[] {
  const offers: BlackMarketOffer[] = [];
  const ssrHeroes = heroes.filter((h) => h.rarity === 'SSR');
  const srHeroes = heroes.filter((h) => h.rarity === 'SR');
  const highEquips = equipmentDefs.filter((e) => e.quality >= 3);
  // P1-4: 黑市银两价格与挂机速率动态联动（前期温和，中后期防银两通胀白菜价）
  const priceScale = economyStageSilverScale(maxStage, DEFAULT_GAME_CONFIG);
  const scaleSilver = (base: number) => Math.max(50, Math.round((base * priceScale) / 10) * 10);

  // 1) 军令包（3–5 枚）
  const tokenAmt = 3 + Math.floor(rng() * 3);
  const tokenOrig = scaleSilver(tokenAmt * 600);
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

  // 2) 急行军令（立刻结算 4 小时挂机收益，保底稳赚不亏）
  const useMinions = rng() < 0.5;
  const boostOrig = useMinions ? 8 : scaleSilver(400);
  offers.push({
    id: `${cycleTag}-boost`,
    kind: 'idle_boost',
    title: '急行军令（4小时挂机）',
    subtitle: '立刻获得 4 小时挂机银两（保底稳赚）',
    currency: useMinions ? 'minions' : 'silver',
    originalPrice: boostOrig,
    price: useMinions ? 4 : Math.round(boostOrig * 0.5),
    discountFold: 5,
    purchased: false,
    amount: 240,
    badge: '稳赚',
  });

  // 3) 天书符特惠包（2–3 符，银两限购调节阀）
  const talismanAmt = 2 + Math.floor(rng() * 2);
  const talismanOrig = scaleSilver(talismanAmt * 500);
  const talismanFold = 5 + Math.floor(rng() * 2);
  offers.push({
    id: `${cycleTag}-talismans`,
    kind: 'talismans',
    title: `石碣天书符 ×${talismanAmt}`,
    subtitle: '限时折价购符，石碣寻访专用',
    currency: 'silver',
    originalPrice: talismanOrig,
    price: Math.round((talismanOrig * talismanFold) / 10),
    discountFold: talismanFold,
    purchased: false,
    amount: talismanAmt,
    badge: '天书',
  });

  // 4) SSR 天罡碎片（银两折扣，动态缩放）
  if (ssrHeroes.length > 0) {
    const hero = pickRandom(ssrHeroes, rng);
    const fold = 4 + Math.floor(rng() * 4); // 4~7 折
    const orig = scaleSilver(2400);
    offers.push({
      id: `${cycleTag}-ssr-${hero.id}`,
      kind: 'hero_shard',
      title: `${hero.name} 同名碎片 ×1`,
      subtitle: `${hero.starName}·${hero.faction} SSR（未拥有招募本体）`,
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

  // 5) SR 地煞碎片（喽啰特惠，给喽啰新出口）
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

  // 6) 精/宝/传高品质装备直购
  if (highEquips.length > 0) {
    const eq = pickRandom(highEquips, rng);
    const baseOrig = eq.quality === 5 ? 5200 : eq.quality === 4 ? 2800 : 1500;
    const orig = scaleSilver(baseOrig);
    const fold = 5 + Math.floor(rng() * 3); // 5~7 折
    offers.push({
      id: `${cycleTag}-eq2-${eq.id}`,
      kind: 'equip',
      title: `${eq.qualityName}·${eq.name}`,
      subtitle: `${equipSlotLabel(eq.slot)} · 直购免抽`,
      currency: 'silver',
      originalPrice: orig,
      price: Math.round((orig * fold) / 10),
      discountFold: fold,
      purchased: false,
      equipDefId: eq.id,
      badge: eq.quality === 5 ? '传说' : eq.quality === 4 ? '珍宝' : '精品',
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
  maxStage: number = 1,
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
    marketOffers: generateBlackMarketOffers(heroes, equipmentDefs, rng, `c${cycleId}`, maxStage),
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
  maxStage: number = 1,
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
            maxStage,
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
  const teamAtkSum = allyUnits.reduce((acc, u) => acc + Math.max(1, u.stats.atk), 0);
  // 随玩家输出动态撑大镖车血量池，确保 Lv.240 20★ 满配队也能打满 10 回合冲破 1 亿伤害
  const hpPool = Math.max(32000, Math.round(teamAtkSum * 160));
  const cartHp = Math.max(50000, Math.round(hpPool * 1.6));
  const convoyEnemies: BattleUnitInput[] = [
    {
      id: 'convoy-0-hero-17',
      name: '杨志',
      position: 0,
      role: '坦克',
      faction: '马军',
      isBoss: true,
      stats: { atk: 45, hp: hpPool, def: 45, spd: 70 },
      skill: { name: '青面护镖盾', type: '护盾', target: 'self', power: 0.6 },
    },
    {
      id: 'convoy-1',
      name: '禁军护卫',
      position: 1,
      role: '坦克',
      stats: { atk: 42, hp: hpPool, def: 42, spd: 68 },
      skill: { name: '列阵防守', type: '单体', target: 'enemy_single', power: 1.0 },
    },
    {
      id: 'convoy-2',
      name: '生辰金银车',
      position: 2,
      isBoss: true,
      stats: { atk: 20, hp: cartHp, def: 30, spd: 50 },
      skill: { name: '金玉满堂', type: '加攻', target: 'self', power: 0.05 },
    },
    {
      id: 'convoy-3',
      name: '府衙老都管',
      position: 3,
      stats: { atk: 38, hp: hpPool, def: 38, spd: 65 },
      skill: { name: '催促赶路', type: '单体', target: 'enemy_single', power: 1.0 },
    },
    {
      id: 'convoy-4',
      name: '押运虞候',
      position: 4,
      stats: { atk: 40, hp: hpPool, def: 38, spd: 66 },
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
    rewardTalismans: tier.talismans ?? 0,
    chestTier: tier.chestTier ?? 'wood',
    chestCount: tier.chestCount ?? 1,
    log: battle.log,
    battleResult: battle,
    allyUnits: [...allyUnits],
    enemyUnits: convoyEnemies,
  };
}
