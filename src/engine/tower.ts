import towerRaw from '../data/tower.json' with { type: 'json' };
import type {
  BattleUnitInput,
  GameConfig,
  HeroDef,
  StageDef,
  StageEnemyDef,
} from './types.ts';

export type ChestTierId = 'wood' | 'iron' | 'silver' | 'gold' | 'jade';

export interface TowerBossMeta {
  floor: number;
  tierName: string;
  bossHeroId: string;
  affix: string;
  tip: string;
}

export interface TowerConfigData {
  maxFloor: number;
  unlockStage: number;
  bossFloors: TowerBossMeta[];
}

export const TOWER_CONFIG = towerRaw as TowerConfigData;
export const TOWER_MAX_FLOOR = TOWER_CONFIG.maxFloor;
export const TOWER_UNLOCK_STAGE = TOWER_CONFIG.unlockStage;

export interface TowerReward {
  silver: number;
  tokens: number;
  talismans: number;
  wishlistShards: number;
  equipMinQuality?: 2 | 3 | 4 | 5;
  chestTier: ChestTierId;
  chestCount: number;
  milestoneBadge?: string;
}

export interface TowerFloorDef {
  floor: number;
  tierIndex: number; // 1..30
  tierName: string;
  name: string;
  isBoss: boolean;
  isElite: boolean;
  affix?: string;
  tip: string;
  targetPower: number;
  enemies: StageEnemyDef[];
  reward: TowerReward;
}

export interface TowerDailySalary {
  silver: number;
  tokens: number;
  talismans: number;
  chestTier: ChestTierId;
  chestCount: number;
}

function deterministicRng(seed: number): () => number {
  let a = (seed ^ 0x85ebca6b) >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function towerSegmentDeltaLog(from: number, to: number, base: number): number {
  if (to < from) return 0;
  const count = to - from + 1;
  const bosses = Math.floor(to / 10) - Math.floor((from - 1) / 10);
  const elitesAndBosses = Math.floor(to / 5) - Math.floor((from - 1) / 5);
  const elitesOnly = elitesAndBosses - bosses;
  const normals = count - bosses - elitesOnly;
  return base * (normals * 1.0 + elitesOnly * 1.35 + bosses * 2.0);
}

/**
 * 300 层聚义试炼塔敌阵总战力曲线（严格单调递增，O(1) 计算）：
 * F1 = 2,000 → F10 ≈ 3,444 → F50 ≈ 37,338 → F100 ≈ 245,703 → F150 ≈ 1.62M
 * → F200 ≈ 7.40M → F250 ≈ 33.86M → F300 ≈ 1.55 亿（适配 20★ / 12阶 / Lv.240 满配登顶）
 */
export function towerEnemyPower(floor: number): number {
  const f = Math.max(1, Math.min(TOWER_MAX_FLOOR, Math.floor(floor)));
  if (f === 1) return 2000;
  let logP = Math.log(2000);
  logP += towerSegmentDeltaLog(2, Math.min(f, 50), 0.072);
  if (f > 50) logP += towerSegmentDeltaLog(51, Math.min(f, 150), 0.038);
  if (f > 150) logP += towerSegmentDeltaLog(151, Math.min(f, 300), 0.0185);
  return Math.round(Math.exp(logP));
}

/**
 * 每层首通奖励（20★ 体系校准）：
 * 300 层全通累计：银两 ~8.08 亿、军令 ~1,092 枚、天书符 ~495 张、心愿天罡碎片 11 枚 + 大量宝箱与神兵
 */
export function towerFloorReward(floor: number): TowerReward {
  const f = Math.max(1, Math.min(TOWER_MAX_FLOOR, Math.floor(floor)));
  const isBoss = f % 10 === 0;
  const isElite = !isBoss && f % 5 === 0;

  const silver = Math.round(
    140 * Math.pow(f, 0.85) * Math.pow(1.022, f - 1) * (isBoss ? 2.2 : isElite ? 1.4 : 1.0),
  );
  const tokens = isBoss
    ? Math.min(20, 3 + Math.floor(f / 20) * 2)
    : isElite
      ? 2 + Math.floor(f / 120)
      : f % 2 === 0
        ? 1 + Math.floor(f / 150)
        : 1;

  let talismans = isBoss ? 4 + Math.floor(f / 35) : isElite ? 1 : f % 3 === 0 ? 1 : 0;
  let wishlistShards = 0;
  let equipMinQuality: 2 | 3 | 4 | 5 | undefined;
  let chestTier: ChestTierId = 'wood';
  let chestCount = f % 2 === 1 ? 1 : 0;
  let milestoneBadge: string | undefined;

  if (f === 300) {
    talismans += 5;
    wishlistShards = 3;
    equipMinQuality = 5;
    chestTier = 'jade';
    chestCount = 3;
    milestoneBadge = '梁山战神';
  } else if (f === 250 || f === 200) {
    talismans += 3;
    wishlistShards = 2;
    equipMinQuality = 5;
    chestTier = 'jade';
    chestCount = 2;
  } else if (f === 150) {
    talismans += 2;
    wishlistShards = 1;
    equipMinQuality = 5;
    chestTier = 'jade';
    chestCount = 1;
  } else if (f === 100) {
    talismans += 2;
    wishlistShards = 1;
    equipMinQuality = 4;
    chestTier = 'jade';
    chestCount = 1;
  } else if (f === 50) {
    talismans += 1;
    wishlistShards = 1;
    equipMinQuality = 3;
    chestTier = 'gold';
    chestCount = 1;
  } else if (isBoss) {
    if (f >= 160) {
      chestTier = 'gold';
      chestCount = f >= 240 ? 2 : 1;
      equipMinQuality = f >= 220 ? 4 : 3;
    } else if (f >= 60) {
      chestTier = 'silver';
      chestCount = 2;
      equipMinQuality = 3;
    } else {
      chestTier = 'silver';
      chestCount = 1;
      equipMinQuality = 2;
    }
  } else if (isElite) {
    chestTier = f >= 150 ? 'silver' : 'iron';
    chestCount = 1;
  } else {
    chestTier = f >= 180 ? 'iron' : 'wood';
    chestCount = f % 2 === 1 ? 1 : 0;
  }

  return {
    silver,
    tokens,
    talismans,
    wishlistShards,
    ...(equipMinQuality ? { equipMinQuality } : {}),
    chestTier,
    chestCount,
    ...(milestoneBadge ? { milestoneBadge } : {}),
  };
}

export function getTowerFloor(
  floor: number,
  heroes: ReadonlyArray<HeroDef>,
): TowerFloorDef {
  const f = Math.max(1, Math.min(TOWER_MAX_FLOOR, Math.floor(floor)));
  const tierIndex = Math.ceil(f / 10); // 1..30
  const bossMeta =
    TOWER_CONFIG.bossFloors[tierIndex - 1] ?? TOWER_CONFIG.bossFloors[0];
  const isBoss = f % 10 === 0;
  const isElite = !isBoss && f % 5 === 0;

  const rng = deterministicRng(f * 1597334677 + tierIndex * 3812015801);
  const ssrIds = heroes.filter((h) => h.rarity === 'SSR').map((h) => h.id);
  const allIds = heroes.map((h) => h.id);
  const pool = isBoss || f >= 50 ? (ssrIds.length >= 5 ? ssrIds : allIds) : allIds;

  const picked: string[] = [];
  if (isBoss && allIds.includes(bossMeta.bossHeroId)) {
    picked.push(bossMeta.bossHeroId);
  }
  let guard = 0;
  while (picked.length < 5 && guard < 200) {
    guard += 1;
    const candidate = pool[Math.floor(rng() * pool.length)];
    if (candidate && !picked.includes(candidate)) {
      picked.push(candidate);
    }
  }
  while (picked.length < 5 && allIds.length > 0) {
    picked.push(allIds[picked.length % allIds.length]);
  }

  const displayLevel = Math.min(240, Math.max(1, Math.round(5 + f * 0.78)));
  const enemies: StageEnemyDef[] = picked.map((heroId, idx) => ({
    heroId,
    level: idx === 0 && isBoss ? Math.min(240, displayLevel + 5) : displayLevel,
  }));

  const bossHero = heroes.find((h) => h.id === bossMeta.bossHeroId);
  const name = isBoss
    ? `第 ${f} 层首领 · ${bossHero?.name ?? '镇塔大将'}【${bossMeta.affix}】`
    : isElite
      ? `第 ${f} 层精英 · ${bossMeta.tierName.split('·')[1] ?? '聚义试炼'}`
      : `第 ${f} 层 · ${bossMeta.tierName.split('·')[1] ?? '聚义试炼'}`;

  return {
    floor: f,
    tierIndex,
    tierName: bossMeta.tierName,
    name,
    isBoss,
    isElite,
    affix: isBoss ? bossMeta.affix : undefined,
    tip: bossMeta.tip,
    targetPower: towerEnemyPower(f),
    enemies,
    reward: towerFloorReward(f),
  };
}

export function buildTowerEnemies(
  floorDef: TowerFloorDef,
  heroes: ReadonlyArray<HeroDef>,
  config: GameConfig,
): BattleUnitInput[] {
  const heroMap = new Map<string, HeroDef>(heroes.map((h) => [h.id, h]));
  const resolved = floorDef.enemies.map((spec, idx) => {
    const hero = heroMap.get(spec.heroId);
    if (!hero) {
      throw new Error(`Unknown heroId "${spec.heroId}" in tower floor ${floorDef.floor}`);
    }
    const slotWeight = floorDef.isBoss ? (idx === 0 ? 1.36 : 0.91) : 1.0;
    const spdScale = Math.min(2.6, 0.88 + 0.006 * floorDef.floor);
    const spd = Math.max(
      40,
      Math.round(
        hero.base.spd *
          spdScale *
          (floorDef.affix === '疾风' ? 1.15 : floorDef.affix === '雷霆' ? 1.08 : 1.0),
      ),
    );
    return { hero, idx, slotWeight, spd };
  });

  const w = config.powerWeights;
  const totalSpdPower = resolved.reduce((acc, r) => acc + r.spd * w.spd, 0);
  const rawNonSpdPower = resolved.reduce(
    (acc, r) =>
      acc +
      r.slotWeight *
        (r.hero.base.atk * w.atk + r.hero.base.hp * w.hp + r.hero.base.def * w.def),
    0,
  );
  const targetNonSpd = Math.max(250, floorDef.targetPower - totalSpdPower);
  const scale = rawNonSpdPower > 0 ? targetNonSpd / rawNonSpdPower : 1;

  return resolved.map(({ hero, idx, slotWeight, spd }) => {
    const unitScale = scale * slotWeight;
    const atkAffix =
      floorDef.affix === '狂攻'
        ? 1.12
        : floorDef.affix === '雷霆'
          ? 1.08
          : floorDef.affix === '铁壁' || floorDef.affix === '护盾'
            ? 0.92
            : 1.0;
    const hpAffix =
      floorDef.affix === '霸体' || floorDef.affix === '护盾'
        ? 1.12
        : floorDef.affix === '狂攻'
          ? 0.92
          : 1.0;
    const defAffix = floorDef.affix === '铁壁' ? 1.16 : 1.0;
    return {
      id: `tower-${floorDef.floor}-enemy-${idx}-${hero.id}`,
      name: hero.name,
      position: idx,
      skill: hero.skill,
      role: hero.role,
      faction: hero.faction,
      isBoss: floorDef.isBoss,
      stats: {
        atk: Math.max(1, Math.round(hero.base.atk * unitScale * atkAffix)),
        hp: Math.max(1, Math.round(hero.base.hp * unitScale * hpAffix)),
        def: Math.max(1, Math.round(hero.base.def * unitScale * defAffix)),
        spd,
      },
    };
  });
}

/** 将试炼塔层适配为 BattleView 可直接播放的 StageDef */
export function towerFloorToStageDef(floorDef: TowerFloorDef): StageDef {
  const bgs = ['山门擂台', '水泊渡口', '官道城关'] as const;
  return {
    id: floorDef.floor,
    chapter: `试炼塔·${floorDef.tierName}`,
    name: floorDef.name,
    bg: bgs[(floorDef.tierIndex - 1) % bgs.length],
    isBoss: floorDef.isBoss,
    isElite: floorDef.isElite,
    affix: floorDef.affix,
    targetPower: floorDef.targetPower,
    enemies: floorDef.enemies,
  };
}

/** 每日镇塔俸禄（按已通最高层数每日一键领取 1 次） */
export function calcTowerDailySalary(towerMaxFloor: number): TowerDailySalary {
  const f = Math.max(0, Math.min(TOWER_MAX_FLOOR, Math.floor(towerMaxFloor)));
  if (f <= 0) {
    return { silver: 0, tokens: 0, talismans: 0, chestTier: 'wood', chestCount: 0 };
  }
  const silver = Math.round(300 * Math.pow(f, 0.9) * Math.pow(1.015, Math.min(f, 300)));
  const tokens = Math.max(1, Math.min(12, 1 + Math.floor(f / 25)));
  const talismans = f >= 200 ? 3 : f >= 100 ? 2 : f >= 30 ? 1 : 0;
  const chestTier: ChestTierId = f >= 200 ? 'silver' : f >= 80 ? 'iron' : 'wood';
  const chestCount = f >= 150 ? 2 : 1;
  return { silver, tokens, talismans, chestTier, chestCount };
}
