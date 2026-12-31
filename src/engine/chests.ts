import chestsRaw from '../data/chests.json' with { type: 'json' };
import { idleRatePerMin } from './progress.ts';
import type { EquipDef, GameConfig, HeroDef } from './types.ts';

export const CHEST_TIERS = ['wood', 'iron', 'silver', 'gold', 'jade'] as const;
export type ChestTier = (typeof CHEST_TIERS)[number];
export type ChestBag = Record<ChestTier, number>;

export interface ChestTierDef {
  id: ChestTier;
  name: string;
  icon: string;
  points: number;
  idleMinutes: number;
  talismanChance: number;
  talismanMin: number;
  talismanMax: number;
  tokenChance: number;
  tokenMin: number;
  tokenMax: number;
  equipChance: number;
  equipMinQuality: number;
  equipMaxQuality: number;
  shardChance: number;
  shardPool: 'none' | 'sr' | 'ssr' | 'wishlist';
}

export interface ChestMilestoneDef {
  points: number;
  title: string;
  talismans: number;
  tokens: number;
  bonusChestTier: ChestTier;
  bonusChestCount: number;
  wishlistShards: number;
}

export interface ChestConfigData {
  cyclePoints: number;
  tiers: ChestTierDef[];
  milestones: ChestMilestoneDef[];
}

export const CHEST_CONFIG = chestsRaw as ChestConfigData;
export const CHEST_CYCLE_POINTS = CHEST_CONFIG.cyclePoints;

export function createEmptyChestBag(): ChestBag {
  return { wood: 0, iron: 0, silver: 0, gold: 0, jade: 0 };
}

export function normalizeChestBag(raw?: Partial<Record<ChestTier, number>> | null): ChestBag {
  return {
    wood: Math.max(0, Math.floor(raw?.wood ?? 0)),
    iron: Math.max(0, Math.floor(raw?.iron ?? 0)),
    silver: Math.max(0, Math.floor(raw?.silver ?? 0)),
    gold: Math.max(0, Math.floor(raw?.gold ?? 0)),
    jade: Math.max(0, Math.floor(raw?.jade ?? 0)),
  };
}

export function addChests(
  bag: Partial<Record<ChestTier, number>> | undefined,
  delta: Partial<Record<ChestTier, number>>,
): ChestBag {
  const base = normalizeChestBag(bag);
  for (const t of CHEST_TIERS) {
    const add = Math.floor(delta[t] ?? 0);
    if (add > 0) base[t] += add;
  }
  return base;
}

export function totalChestCount(bag?: Partial<Record<ChestTier, number>> | null): number {
  if (!bag) return 0;
  return CHEST_TIERS.reduce((sum, t) => sum + Math.max(0, Math.floor(bag[t] ?? 0)), 0);
}

export function getChestDef(tier: ChestTier): ChestTierDef {
  return CHEST_CONFIG.tiers.find((d) => d.id === tier) ?? CHEST_CONFIG.tiers[0];
}

/** 主线首通宝箱掉落（复刷旧关严禁调用此函数，复刷恒为 0） */
export function stageFirstClearChest(
  stageId: number,
  isBoss: boolean,
): { tier: ChestTier; count: number } {
  const id = Math.max(1, Math.floor(stageId));
  if (id % 100 === 0) return { tier: 'jade', count: id >= 300 ? 2 : 1 };
  if (id % 50 === 0) return { tier: 'gold', count: id >= 150 ? 2 : 1 };
  if (isBoss) return { tier: 'silver', count: 1 };
  if (id % 5 === 0) return { tier: 'iron', count: 1 };
  return { tier: 'wood', count: id % 2 === 1 ? 1 : 0 };
}

/** 挂机产箱规则：每 30 分钟产 1 个木匣，满 8 小时封顶必额外爆 1 个银箱 */
export function calcIdleChests(effectiveMinutes: number, capped: boolean): ChestBag {
  const bag = createEmptyChestBag();
  const mins = Math.max(0, effectiveMinutes);
  const woodCount = Math.floor(mins / 30);
  if (woodCount > 0) bag.wood = woodCount;
  if (capped) bag.silver = 1;
  return bag;
}

function randInt(min: number, max: number, rng: () => number): number {
  if (max <= min) return min;
  return min + Math.floor(rng() * (max - min + 1));
}

export interface ChestOpenContext {
  maxStage: number;
  config: GameConfig;
  heroes: ReadonlyArray<HeroDef>;
  equipmentDefs: ReadonlyArray<EquipDef>;
  wishlist: ReadonlyArray<string>;
  rewardMult: number;
}

export interface ChestOpenOutcome {
  openedCount: number;
  tier: ChestTier;
  silver: number;
  tokens: number;
  talismans: number;
  equipDefIds: string[];
  heroShardIds: string[];
  pointsGained: number;
  nextPoints: number;
  nextRound: number;
  milestonesTriggered: ChestMilestoneDef[];
  bonusChests: ChestBag;
}

/**
 * 纯函数开箱 + 积分循环结算（100/300/600/1000 档位循环，满 1000 自动进下一轮并结转溢出积分）
 */
export function simulateOpenChests(
  tier: ChestTier,
  count: number,
  currentPoints: number,
  currentRound: number,
  ctx: ChestOpenContext,
  rng: () => number = Math.random,
): ChestOpenOutcome {
  const def = getChestDef(tier);
  const n = Math.max(0, Math.floor(count));
  const effStage = Math.max(1, ctx.maxStage);
  const rate = idleRatePerMin(effStage, ctx.config);

  let silver = 0;
  let tokens = 0;
  let talismans = 0;
  const equipDefIds: string[] = [];
  const heroShardIds: string[] = [];
  const bonusChests = createEmptyChestBag();
  const milestonesTriggered: ChestMilestoneDef[] = [];

  const srPool = ctx.heroes.filter((h) => h.rarity === 'SR');
  const ssrPool = ctx.heroes.filter((h) => h.rarity === 'SSR');
  const validWishlist = ctx.wishlist.filter((id) => ssrPool.some((h) => h.id === id));
  const equipCandidates = ctx.equipmentDefs.filter(
    (e) => e.quality >= def.equipMinQuality && e.quality <= def.equipMaxQuality,
  );

  for (let i = 0; i < n; i += 1) {
    // 1. 银两（按当前 maxStage 挂机分钟折算 × 模式倍率）
    silver += Math.max(1, Math.round(rate * def.idleMinutes * ctx.rewardMult));

    // 2. 天书符
    if (def.talismanChance >= 1 || rng() < def.talismanChance) {
      talismans += randInt(def.talismanMin, def.talismanMax, rng);
    }

    // 3. 军令
    if (def.tokenChance >= 1 || rng() < def.tokenChance) {
      tokens += randInt(def.tokenMin, def.tokenMax, rng);
    }

    // 4. 装备惊喜
    if (equipCandidates.length > 0 && (def.equipChance >= 1 || rng() < def.equipChance)) {
      const picked = equipCandidates[Math.floor(rng() * equipCandidates.length)];
      if (picked) equipDefIds.push(picked.id);
    }

    // 5. 碎片惊喜
    if (def.shardPool !== 'none' && (def.shardChance >= 1 || rng() < def.shardChance)) {
      if (def.shardPool === 'sr' && srPool.length > 0) {
        heroShardIds.push(srPool[Math.floor(rng() * srPool.length)].id);
      } else if (def.shardPool === 'ssr' && ssrPool.length > 0) {
        heroShardIds.push(ssrPool[Math.floor(rng() * ssrPool.length)].id);
      } else if (def.shardPool === 'wishlist') {
        const wl = validWishlist.length > 0 ? validWishlist : ssrPool.map((h) => h.id);
        if (wl.length > 0) {
          // 优先主心愿（50% 主位 / 50% 其余心愿）
          const chosen =
            wl.length === 1 || rng() < 0.5
              ? wl[0]
              : wl[1 + Math.floor(rng() * (wl.length - 1))];
          heroShardIds.push(chosen);
        }
      }
    }
  }

  // 6. 积分循环（支持一次连开跨越多档甚至跨多轮）
  const pointsGained = n * def.points;
  const cycle = Math.max(100, CHEST_CYCLE_POINTS);
  let pts = Math.max(0, Math.floor(currentPoints));
  let round = Math.max(1, Math.floor(currentRound));
  let remaining = pointsGained;

  const sortedMilestones = [...CHEST_CONFIG.milestones].sort((a, b) => a.points - b.points);

  while (remaining > 0) {
    const toEndOfCycle = cycle - pts;
    const step = Math.min(remaining, toEndOfCycle);
    const prevPts = pts;
    pts += step;
    remaining -= step;

    for (const ms of sortedMilestones) {
      if (prevPts < ms.points && pts >= ms.points) {
        milestonesTriggered.push(ms);
        talismans += ms.talismans;
        tokens += ms.tokens;
        bonusChests[ms.bonusChestTier] += ms.bonusChestCount;
        if (ms.wishlistShards > 0) {
          const primaryId = validWishlist[0] ?? ssrPool[0]?.id;
          if (primaryId) {
            for (let k = 0; k < ms.wishlistShards; k += 1) {
              heroShardIds.push(primaryId);
            }
          }
        }
      }
    }

    if (pts >= cycle) {
      pts = 0;
      round += 1;
    }
  }

  return {
    openedCount: n,
    tier,
    silver,
    tokens,
    talismans,
    equipDefIds,
    heroShardIds,
    pointsGained,
    nextPoints: pts,
    nextRound: round,
    milestonesTriggered,
    bonusChests,
  };
}
