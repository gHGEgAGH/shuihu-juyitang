import type { HeroDef, Rarity } from '../engine/types.ts';
import type { EnrichedGachaItem } from '../state/gameState.ts';

export const GACHA_RECENT_STORAGE_KEY = 'shuihu-gacha-recent-v1';
export const MAX_RECENT_PULLS = 8;
export const PITY_TRAIL_NODES = 12;

export interface FeaturedHeroMeta {
  name: string;
  starName: string;
  nickname: string;
  rarity: Rarity;
  tagLabel: string;
}

export interface PityTrailState {
  pityCount: number;
  hardPity: number;
  remaining: number;
  ratio: number;
  percent: number;
  litCount: number;
  nodeStates: boolean[];
}

export interface PullSummaryStats {
  ssrCount: number;
  srCount: number;
  rCount: number;
  newCount: number;
  dupCount: number;
}

export interface RecentGachaHero {
  name: string;
  rarity: Rarity;
}

const VALID_RARITIES: ReadonlySet<string> = new Set(['SSR', 'SR', 'R']);

const FALLBACK_FEATURED: FeaturedHeroMeta = {
  name: '武松',
  starName: '天伤星',
  nickname: '行者',
  rarity: 'SSR',
  tagLabel: '天伤星 · 行者武松',
};

/**
 * 从好汉定义中挑选舞台封面天罡好汉（优先武松，其次宋江或首位 SSR），
 * 缺失时回退到「天伤星 · 行者武松」。
 */
export function resolveFeaturedHero(
  heroes: ReadonlyArray<HeroDef> | null | undefined,
): FeaturedHeroMeta {
  if (!heroes || heroes.length === 0) {
    return FALLBACK_FEATURED;
  }
  const picked =
    heroes.find((h) => h.name === '武松' && h.rarity === 'SSR') ??
    heroes.find((h) => h.name === '宋江' && h.rarity === 'SSR') ??
    heroes.find((h) => h.rarity === 'SSR');

  if (!picked) {
    return FALLBACK_FEATURED;
  }

  return {
    name: picked.name,
    starName: picked.starName,
    nickname: picked.nickname,
    rarity: picked.rarity,
    tagLabel: `${picked.starName} · ${picked.nickname}${picked.name}`,
  };
}

/**
 * 按真实保底计数计算 12 节点星轨的进度百分比、游标位置与点亮状态。
 */
export function computePityTrail(
  pityCount: number,
  hardPity: number,
  nodeCount: number = PITY_TRAIL_NODES,
): PityTrailState {
  const safeHard = Math.max(1, Math.floor(hardPity));
  const safeCount = Math.max(0, Math.floor(pityCount));
  const clamped = Math.min(safeHard, safeCount);
  const ratio = clamped / safeHard;
  const percent = Math.round(ratio * 1000) / 10;
  const remaining = Math.max(1, safeHard - safeCount);
  const safeNodes = Math.max(2, Math.floor(nodeCount));

  const nodeStates: boolean[] = [];
  let litCount = 0;
  for (let i = 0; i < safeNodes; i++) {
    const threshold = i / (safeNodes - 1);
    const lit = clamped > 0 && ratio + 1e-9 >= threshold;
    nodeStates.push(lit);
    if (lit) litCount += 1;
  }

  return {
    pityCount: safeCount,
    hardPity: safeHard,
    remaining,
    ratio,
    percent,
    litCount,
    nodeStates,
  };
}

/**
 * 统计单次抽卡结果的品阶与新获/同名卡数量。
 */
export function summarizePullItems(
  items: ReadonlyArray<EnrichedGachaItem>,
): PullSummaryStats {
  let ssrCount = 0;
  let srCount = 0;
  let rCount = 0;
  let newCount = 0;
  let dupCount = 0;

  for (const item of items) {
    if (item.rarity === 'SSR') ssrCount += 1;
    else if (item.rarity === 'SR') srCount += 1;
    else rCount += 1;

    if (item.hero) {
      if (item.isDuplicate) dupCount += 1;
      else newCount += 1;
    }
  }

  return { ssrCount, srCount, rCount, newCount, dupCount };
}

/**
 * 将本次抽到的好汉（item.hero 存在）插入最近获得列表前端，按姓名去重保留最新，最多保留 max 条。
 */
export function mergeRecentPulls(
  existing: ReadonlyArray<RecentGachaHero>,
  items: ReadonlyArray<EnrichedGachaItem>,
  max: number = MAX_RECENT_PULLS,
): RecentGachaHero[] {
  let next: RecentGachaHero[] = existing.map((entry) => ({
    name: entry.name,
    rarity: entry.rarity,
  }));

  for (const item of items) {
    if (!item.hero) continue;
    const heroName = item.hero.name.trim();
    if (!heroName) continue;
    next = [
      { name: heroName, rarity: item.rarity },
      ...next.filter((entry) => entry.name !== heroName),
    ];
  }

  return next.slice(0, Math.max(0, max));
}

function getDefaultStorage(): Pick<Storage, 'getItem' | 'setItem'> | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function loadRecentPulls(
  storage: Pick<Storage, 'getItem'> | null = getDefaultStorage(),
  max: number = MAX_RECENT_PULLS,
  storageKey: string = GACHA_RECENT_STORAGE_KEY,
): RecentGachaHero[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(storageKey);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];

    const seen = new Set<string>();
    const valid: RecentGachaHero[] = [];
    for (const entry of parsed) {
      if (!entry || typeof entry !== 'object') continue;
      const rec = entry as { name?: unknown; rarity?: unknown };
      if (typeof rec.name !== 'string' || !rec.name.trim()) continue;
      if (typeof rec.rarity !== 'string' || !VALID_RARITIES.has(rec.rarity)) continue;
      const name = rec.name.trim();
      if (seen.has(name)) continue;
      seen.add(name);
      valid.push({ name, rarity: rec.rarity as Rarity });
      if (valid.length >= max) break;
    }
    return valid;
  } catch {
    return [];
  }
}

export function saveRecentPulls(
  list: ReadonlyArray<RecentGachaHero>,
  storage: Pick<Storage, 'setItem'> | null = getDefaultStorage(),
  max: number = MAX_RECENT_PULLS,
  storageKey: string = GACHA_RECENT_STORAGE_KEY,
): boolean {
  if (!storage) return false;
  try {
    storage.setItem(
      storageKey,
      JSON.stringify(list.slice(0, Math.max(0, max))),
    );
    return true;
  } catch {
    return false;
  }
}
