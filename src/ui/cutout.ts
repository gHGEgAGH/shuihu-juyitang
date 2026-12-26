import heroesRaw from '../data/heroes.json' with { type: 'json' };
import type { BattleLogEntry, HeroDef } from '../engine/types.ts';
import { assetUrl } from './heroArt.ts';

const heroes = heroesRaw as HeroDef[];

const HERO_ID_BY_NAME = new Map<string, string>(
  heroes.map((hero) => [hero.name, hero.id]),
);

export const ULT_CUTIN_DURATION_MS = 1000;
export const ULT_CUTIN_REDUCED_DURATION_MS = 300;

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
 * 判断该角色是否在 48 位可玩好汉（有透明底抠图素材）之列。
 */
export function hasHeroCutout(name: string): boolean {
  const trimmed = name.trim();
  if (!trimmed) {
    return false;
  }
  return HERO_ID_BY_NAME.has(trimmed);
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
 * 生成大招全屏演出文案：仅含星级与技能名，不含任何技能描述、倍率或类型标签。
 */
export function ultCaption(
  star: number,
  skillName: string,
  starMax = 6,
): UltCaption {
  const clampedMax =
    Number.isFinite(starMax) && starMax >= 1 ? Math.floor(starMax) : 6;
  const safeStar = Number.isFinite(star)
    ? Math.max(1, Math.min(clampedMax, Math.floor(star)))
    : 1;
  return {
    star: safeStar,
    starsText: '★'.repeat(safeStar),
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
