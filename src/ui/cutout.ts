import configRaw from '../data/config.json' with { type: 'json' };
import heroesRaw from '../data/heroes.json' with { type: 'json' };
import type { BattleLogEntry, GameConfig, HeroDef } from '../engine/types.ts';
import { assetUrl } from './heroArt.ts';
import { formatCompactStars } from './heroAura.ts';

const DEFAULT_STAR_MAX = (configRaw as GameConfig).starMax;
const heroes = heroesRaw as HeroDef[];

const HERO_ID_BY_NAME = new Map<string, string>(
  heroes.map((hero) => [hero.name, hero.id]),
);

/** 拥有独立透明底抠图立绘（public/art/cutout/<名>.webp）的 48 位首发好汉；后续转正地煞在大招演出时自动走无抠图纯光晕文字降级 */
const CUTOUT_HERO_NAMES = new Set<string>(
  heroes
    .filter((hero) => {
      const n = Number.parseInt(hero.id.replace('hero-', ''), 10);
      return Number.isFinite(n) && n >= 1 && n <= 48;
    })
    .map((hero) => hero.name),
);

export const ULT_CUTIN_DURATION_MS = 700;
export const ULT_CUTIN_REDUCED_DURATION_MS = 300;
export const COMPACT_CUTIN_MAX_PER_BATTLE = 2;

export type CutinMode = 'compact' | 'all' | 'off';

export interface ShouldTriggerUltCutinOptions {
  mode: CutinMode;
  playedCount: number;
  coreAllyId: string | null;
  bossEnemyId: string | null;
  playedActors: ReadonlySet<string>;
}

/**
 * 判定本次大招是否应弹出全屏立绘 Cutin（P0-2 4A 精简节奏）：
 * - off：永不弹全屏（仅场上快闪技能横幅）
 * - all：每次大招都弹全屏（仍受连续同人去重保护）
 * - compact（默认）：每场最多 2 次，仅触发我方主 C 首次大招 + 敌方首领/最强将首次大招
 */
export function shouldTriggerUltCutin(
  entry: BattleLogEntry | null | undefined,
  opts: ShouldTriggerUltCutinOptions,
): boolean {
  if (!isUltLogEntry(entry)) return false;
  if (opts.mode === 'off') return false;
  if (opts.mode === 'all') return true;
  if (opts.playedCount >= COMPACT_CUTIN_MAX_PER_BATTLE) return false;
  if (opts.playedActors.has(entry.actorId)) return false;
  return entry.actorId === opts.coreAllyId || entry.actorId === opts.bossEnemyId;
}

export interface UltCaption {
  star: number;
  starsText: string;
  skillName: string;
}

/**
 * 拼接好汉透明底抠图立绘路径，复用 heroArt.ts 的 assetUrl() 自动适配 BASE_URL。
 */
export function cutoutUrl(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) {
    return '';
  }
  return assetUrl(`/art/cutout/${encodeURIComponent(trimmed)}.webp`);
}

/**
 * 判断该角色是否拥有透明底抠图立绘素材（首发 48 位好汉）。
 */
export function hasHeroCutout(name: string): boolean {
  const trimmed = name.trim();
  if (!trimmed) {
    return false;
  }
  return CUTOUT_HERO_NAMES.has(trimmed);
}

/**
 * 按中文名反查好汉 heroId（用于给无 heroId 的敌方同名单位补足角色光晕）。
 */
export function findHeroIdByName(name: string): string | null {
  const trimmed = name.trim();
  if (!trimmed) {
    return null;
  }
  return HERO_ID_BY_NAME.get(trimmed) ?? null;
}

/**
 * 生成大招全屏演出文案：仅含紧凑星级标识与技能名，不含冗长描述；
 * 20★ 体系下按六大星境压缩为最多 4 枚星符 + 星数，永不破版。
 */
export function ultCaption(
  star: number,
  skillName: string,
  starMax: number = DEFAULT_STAR_MAX,
): UltCaption {
  const clampedMax =
    Number.isFinite(starMax) && starMax >= 1 ? Math.floor(starMax) : DEFAULT_STAR_MAX;
  const safeStar = Number.isFinite(star)
    ? Math.max(1, Math.min(clampedMax, Math.floor(star)))
    : 1;
  return {
    star: safeStar,
    starsText: formatCompactStars(safeStar, clampedMax),
    skillName: skillName.trim(),
  };
}

/**
 * 读取 battle.ts 日志结构，判定该条日志是否为大招（技能）释放事件。
 */
export function isUltLogEntry(
  entry: BattleLogEntry | null | undefined,
): entry is BattleLogEntry & { action: 'skill'; skillName: string } {
  return Boolean(
    entry &&
      entry.action === 'skill' &&
      typeof entry.skillName === 'string' &&
      entry.skillName.trim().length > 0,
  );
}

/**
 * 同一场战斗内用于防止同一单位连续重复播同一条大招演出的去重键。
 */
export function ultDedupeKey(
  entry: Pick<BattleLogEntry, 'actorId' | 'skillName'>,
): string {
  return `${entry.actorId}::${(entry.skillName ?? '').trim()}`;
}

export function resolveUltCutinDuration(reducedMotion: boolean): number {
  return reducedMotion ? ULT_CUTIN_REDUCED_DURATION_MS : ULT_CUTIN_DURATION_MS;
}
