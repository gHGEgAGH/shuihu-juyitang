import type { CSSProperties } from 'react';
import type { GameConfig } from '../engine/types.ts';

export const HERO_AURA_MOTIFS = [
  'flow',
  'star',
  'flame',
  'thunder',
  'wave',
  'snow',
  'rain',
  'holy',
  'ink',
] as const;

export type HeroAuraMotif = (typeof HERO_AURA_MOTIFS)[number];

export type HeroAuraTier = 1 | 2 | 3 | 4 | 5 | 6;

export type HeroAuraRayStyle = 'none' | 'short' | 'long' | 'full';

export interface HeroAura {
  c1: string;
  c2: string;
  c3: string;
  motif: HeroAuraMotif;
}

export interface HeroAuraTierConfig {
  tier: HeroAuraTier;
  label: string;
  power: number;
  size: string;
  spinSec: number;
  hasHalo: boolean;
  hasSubLayers: boolean;
  hasRing: boolean;
  ringWidth: number;
  rayCount: 0 | 4 | 8;
  rayStyle: HeroAuraRayStyle;
  ribbonCount: 0 | 1 | 4;
  hasRing2: boolean;
  hasWheel: boolean;
  hasBloom: boolean;
  hasPrismaticFrame: boolean;
  glow: HeroAuraTier;
  hasStarTextFlow: boolean;
}

export interface HeroAuraPropsResult {
  className: string;
  style: CSSProperties;
  motif: HeroAuraMotif;
  tier: HeroAuraTier;
  tierConfig: HeroAuraTierConfig;
}

export const HERO_AURA_TIERS: Record<HeroAuraTier, HeroAuraTierConfig> = {
  1: {
    tier: 1,
    label: '初光',
    power: 0.18,
    size: '104%',
    spinSec: 0,
    hasHalo: false,
    hasSubLayers: false,
    hasRing: false,
    ringWidth: 0,
    rayCount: 0,
    rayStyle: 'none',
    ribbonCount: 0,
    hasRing2: false,
    hasWheel: false,
    hasBloom: false,
    hasPrismaticFrame: false,
    glow: 1,
    hasStarTextFlow: false,
  },
  2: {
    tier: 2,
    label: '微芒',
    power: 0.3,
    size: '110%',
    spinSec: 20,
    hasHalo: true,
    hasSubLayers: false,
    hasRing: false,
    ringWidth: 0,
    rayCount: 0,
    rayStyle: 'none',
    ribbonCount: 0,
    hasRing2: false,
    hasWheel: false,
    hasBloom: false,
    hasPrismaticFrame: false,
    glow: 2,
    hasStarTextFlow: false,
  },
  3: {
    tier: 3,
    label: '流光',
    power: 0.42,
    size: '116%',
    spinSec: 14,
    hasHalo: true,
    hasSubLayers: true,
    hasRing: true,
    ringWidth: 1.5,
    rayCount: 0,
    rayStyle: 'none',
    ribbonCount: 0,
    hasRing2: false,
    hasWheel: false,
    hasBloom: false,
    hasPrismaticFrame: false,
    glow: 3,
    hasStarTextFlow: false,
  },
  4: {
    tier: 4,
    label: '华彩',
    power: 0.56,
    size: '122%',
    spinSec: 10,
    hasHalo: true,
    hasSubLayers: true,
    hasRing: true,
    ringWidth: 2.5,
    rayCount: 4,
    rayStyle: 'short',
    ribbonCount: 0,
    hasRing2: false,
    hasWheel: false,
    hasBloom: false,
    hasPrismaticFrame: false,
    glow: 4,
    hasStarTextFlow: true,
  },
  5: {
    tier: 5,
    label: '满虹',
    power: 0.7,
    size: '128%',
    spinSec: 7,
    hasHalo: true,
    hasSubLayers: true,
    hasRing: true,
    ringWidth: 3,
    rayCount: 4,
    rayStyle: 'long',
    ribbonCount: 1,
    hasRing2: false,
    hasWheel: false,
    hasBloom: false,
    hasPrismaticFrame: false,
    glow: 5,
    hasStarTextFlow: true,
  },
  6: {
    tier: 6,
    label: '天虹',
    power: 0.84,
    size: '136%',
    spinSec: 4.4,
    hasHalo: true,
    hasSubLayers: true,
    hasRing: true,
    ringWidth: 3,
    rayCount: 8,
    rayStyle: 'full',
    ribbonCount: 4,
    hasRing2: true,
    hasWheel: true,
    hasBloom: true,
    hasPrismaticFrame: true,
    glow: 6,
    hasStarTextFlow: true,
  },
};

export const HERO_AURA: Record<string, HeroAura> = {
  'hero-01': { c1: '#8fd6ff', c2: '#b9f0e6', c3: '#ffd98a', motif: 'rain' }, // 宋江 · 及时雨·雨后天青
  'hero-02': { c1: '#fff0b8', c2: '#7fe3c0', c3: '#d9a441', motif: 'holy' }, // 卢俊义 · 玉麒麟·玉白翠金
  'hero-03': { c1: '#b79cff', c2: '#6fa8ff', c3: '#ffffff', motif: 'star' }, // 吴用 · 智多星·星辉紫蓝
  'hero-04': { c1: '#8f7bff', c2: '#7be0ff', c3: '#ffe66e', motif: 'thunder' }, // 公孙胜 · 入云龙·云雷紫金
  'hero-05': { c1: '#3fe08a', c2: '#7ff2c2', c3: '#ffd36e', motif: 'flow' }, // 关胜 · 青龙偃月·青龙碧
  'hero-06': { c1: '#cfe8ff', c2: '#7fb6ff', c3: '#ffffff', motif: 'snow' }, // 林冲 · 豹子头·雪夜银蓝
  'hero-07': { c1: '#ff7a3c', c2: '#ffd05a', c3: '#ff3d5a', motif: 'flame' }, // 秦明 · 霹雳火·烈焰橙红
  'hero-08': { c1: '#d9a441', c2: '#f2e2b0', c3: '#9a6a2e', motif: 'flow' }, // 呼延灼 · 双鞭·熟铜金
  'hero-09': { c1: '#9fe6a0', c2: '#ffe38a', c3: '#7fd8ff', motif: 'flow' }, // 花荣 · 小李广·箭羽青金
  'hero-10': { c1: '#b98cff', c2: '#ffd77a', c3: '#ff9ee0', motif: 'flow' }, // 柴进 · 小旋风·贵紫金
  'hero-11': { c1: '#ffd77a', c2: '#d98a3c', c3: '#fff0c8', motif: 'flow' }, // 李应 · 扑天雕·雕羽金褐
  'hero-12': { c1: '#ff7a8a', c2: '#ffd7a0', c3: '#c2364a', motif: 'flow' }, // 朱仝 · 美髯公·丹红赤金
  'hero-13': { c1: '#ffd34e', c2: '#ffb347', c3: '#8ff2b0', motif: 'holy' }, // 鲁智深 · 花和尚·佛金禅翠
  'hero-14': { c1: '#ffb347', c2: '#ff5a3c', c3: '#ffe9a8', motif: 'flame' }, // 武松 · 行者·虎焰金橙
  'hero-15': { c1: '#ff9ec2', c2: '#9fd8ff', c3: '#ffffff', motif: 'flow' }, // 董平 · 双枪将·银红
  'hero-16': { c1: '#a8c8d8', c2: '#e8f2ff', c3: '#7fa0b8', motif: 'star' }, // 张清 · 没羽箭·飞石青白
  'hero-17': { c1: '#4fd6c0', c2: '#2f8f9a', c3: '#d9c08a', motif: 'flow' }, // 杨志 · 青面兽·青面靛青
  'hero-18': { c1: '#ffd84a', c2: '#fff6c2', c3: '#c9922a', motif: 'holy' }, // 徐宁 · 金枪手·金枪鎏金
  'hero-19': { c1: '#ff5a3c', c2: '#ffa24a', c3: '#ffe07a', motif: 'flame' }, // 索超 · 急先锋·赤焰
  'hero-20': { c1: '#7ef2c8', c2: '#b9f7ff', c3: '#ffffff', motif: 'flow' }, // 戴宗 · 神行太保·御风青白
  'hero-21': { c1: '#ff4a4a', c2: '#ff8a4a', c3: '#7a1a1a', motif: 'flame' }, // 刘唐 · 赤发鬼·赤发炎
  'hero-22': { c1: '#3a3a44', c2: '#ff4a3c', c3: '#9a8f8f', motif: 'ink' }, // 李逵 · 黑旋风·玄墨赤
  'hero-23': { c1: '#3fd0ff', c2: '#ffd36e', c3: '#ff6a8a', motif: 'flow' }, // 史进 · 九纹龙·龙纹青金
  'hero-24': { c1: '#3a5bd9', c2: '#7a9cff', c3: '#d9e2ff', motif: 'flow' }, // 穆弘 · 没遮拦·玄蓝
  'hero-25': { c1: '#b48cff', c2: '#ffffff', c3: '#7fd8ff', motif: 'thunder' }, // 雷横 · 插翅虎·雷紫白
  'hero-26': { c1: '#2f8fff', c2: '#5fe0d0', c3: '#ffffff', motif: 'wave' }, // 李俊 · 混江龙·江蓝水青
  'hero-27': { c1: '#3fc9a6', c2: '#86e6c8', c3: '#0b3f45', motif: 'wave' }, // 阮小二 · 立地太岁·水绿
  'hero-28': { c1: '#2f6fd9', c2: '#ff9a3c', c3: '#ffe0a0', motif: 'wave' }, // 张横 · 船火儿·夜江渔火
  'hero-29': { c1: '#2f9a8a', c2: '#5fc9a6', c3: '#1a3a3a', motif: 'wave' }, // 阮小五 · 短命二郎·暗青
  'hero-30': { c1: '#bfeaff', c2: '#ffffff', c3: '#5fc8ff', motif: 'wave' }, // 张顺 · 浪里白条·白浪冰蓝
  'hero-31': { c1: '#6a5cff', c2: '#9cf2ff', c3: '#2a1b6a', motif: 'ink' }, // 阮小七 · 活阎罗·幽蓝鬼火
  'hero-32': { c1: '#9fb8c8', c2: '#d9e6f0', c3: '#4a6a80', motif: 'flow' }, // 杨雄 · 病关索·冷青
  'hero-33': { c1: '#ff5a6a', c2: '#e8eef7', c3: '#8a1f2f', motif: 'flow' }, // 石秀 · 拼命三郎·血银
  'hero-34': { c1: '#6fe06a', c2: '#c8ff8a', c3: '#1f4a2a', motif: 'ink' }, // 解珍 · 两头蛇·蛇毒绿
  'hero-35': { c1: '#b9e05a', c2: '#e8ff9a', c3: '#3a4a1f', motif: 'ink' }, // 解宝 · 双尾蝎·蝎毒黄绿
  'hero-36': { c1: '#7fb8ff', c2: '#ff9ee0', c3: '#ffffff', motif: 'flow' }, // 燕青 · 浪子·蝶翼蓝粉
  'hero-37': { c1: '#c8b48a', c2: '#7a8fff', c3: '#f0e2c0', motif: 'flow' }, // 朱武 · 神机军师·谋士灰金
  'hero-38': { c1: '#d9b45a', c2: '#a8823c', c3: '#7f9aa8', motif: 'flow' }, // 黄信 · 镇三山·土黄铁青
  'hero-39': { c1: '#7f8fa0', c2: '#cfd8e0', c3: '#4a5560', motif: 'flow' }, // 孙立 · 病尉迟·玄铁银
  'hero-40': { c1: '#a86a4a', c2: '#d9a06a', c3: '#5a2a1a', motif: 'flow' }, // 宣赞 · 丑郡马·古铜
  'hero-41': { c1: '#5fd0c0', c2: '#a8f2e0', c3: '#d9b45a', motif: 'flow' }, // 郝思文 · 井木犴·木青
  'hero-42': { c1: '#ffd05a', c2: '#ff7a5a', c3: '#fff0b8', motif: 'flame' }, // 韩滔 · 百胜将·金赤
  'hero-43': { c1: '#6fc8ff', c2: '#ffffff', c3: '#b9a8ff', motif: 'flow' }, // 彭玘 · 天目将·天青白
  'hero-44': { c1: '#4fe0d0', c2: '#ffb3cf', c3: '#ffffff', motif: 'flow' }, // 扈三娘 · 一丈青·青碧桃粉
  'hero-45': { c1: '#c050ff', c2: '#ff5a7a', c3: '#2a0a2a', motif: 'ink' }, // 孙二娘 · 母夜叉·夜叉紫红
  'hero-46': { c1: '#7a8f6a', c2: '#b9a8ff', c3: '#1a1a22', motif: 'ink' }, // 时迁 · 鼓上蚤·夜行灰紫
  'hero-47': { c1: '#8ff2c0', c2: '#d9ffe8', c3: '#ffd77a', motif: 'holy' }, // 安道全 · 神医·药青玉白
  'hero-48': { c1: '#4a4a58', c2: '#f2ead8', c3: '#d94a3c', motif: 'ink' }, // 萧让 · 圣手书生·墨纸朱印
};

export function getHeroAura(heroId: string): HeroAura | null {
  if (!heroId || !Object.prototype.hasOwnProperty.call(HERO_AURA, heroId)) {
    return null;
  }
  return HERO_AURA[heroId] ?? null;
}

export function heroAuraVars(heroId: string): CSSProperties {
  const aura = getHeroAura(heroId);
  if (!aura) return {};
  return {
    '--aura-1': aura.c1,
    '--aura-2': aura.c2,
    '--aura-3': aura.c3,
  } as CSSProperties;
}

export function heroAuraMotifClass(heroId: string): string {
  const aura = getHeroAura(heroId);
  return aura ? `hero-aura--${aura.motif}` : '';
}

/**
 * 将星级映射为 1..6 档虹光强度：
 * - star <= 0 / NaN / 负数兜底为 1 档（初光）
 * - 默认 starMax === 6 或无 config 时直接 clamp 到 1..6
 * - 当 starMax !== 6 且 starMax > 1 时，将 [1, starMax] 线性映射到 [1, 6]（满星对应 6 档）
 * - 当 starMax === 1 时，star >= 1 直接对应 6 档天虹
 */
export function heroAuraTier(
  star: number,
  config?: { starMax: number; holoStarThreshold?: number },
): HeroAuraTier {
  if (!Number.isFinite(star) || star <= 0) {
    return 1;
  }
  const holoAt = config?.holoStarThreshold ?? 6;
  const starMax = config?.starMax;
  if (typeof starMax === 'number' && Number.isFinite(starMax) && starMax >= 1) {
    if (starMax === 1) {
      return 6;
    }
    // 当 starMax > 6（如 10★ 天罡觉醒）时，1..6★ 对应 1..6 档，6★ 及以上均满 6 档天虹
    if (starMax > holoAt) {
      return Math.max(1, Math.min(6, Math.floor(star))) as HeroAuraTier;
    }
    if (starMax !== 6) {
      const clamped = Math.max(1, Math.min(starMax, Math.floor(star)));
      const ratio = (clamped - 1) / (starMax - 1);
      return Math.max(1, Math.min(6, Math.round(1 + ratio * 5))) as HeroAuraTier;
    }
  }
  return Math.max(1, Math.min(6, Math.floor(star))) as HeroAuraTier;
}

export function hasHeroAura(
  star: number,
  config: { starMax: number },
): boolean {
  if (!Number.isFinite(star) || !Number.isFinite(config.starMax)) {
    return false;
  }
  return star >= 1 && config.starMax >= 1;
}

/**
 * 判断某星级是否达到「炫彩金卡」阈值（默认 6★ 里程碑，7~10★ 天罡觉醒保持炫彩金卡效果）。
 * 若自定义 starMax < 6，则以 starMax 为阈值保持向后兼容。
 */
export function isHoloStar(
  star: number,
  config: Pick<GameConfig, 'starMax' | 'holoStarThreshold'>,
): boolean {
  if (!Number.isFinite(star) || !Number.isFinite(config.starMax)) {
    return false;
  }
  if (config.starMax < 1) {
    return false;
  }
  const threshold = Math.min(config.starMax, config.holoStarThreshold ?? 6);
  return star >= threshold;
}

export function heroAuraProps(
  heroId: string,
  star: number,
  config: { starMax: number },
): HeroAuraPropsResult | null {
  if (!hasHeroAura(star, config)) {
    return null;
  }
  const aura = getHeroAura(heroId);
  if (!aura) {
    return null;
  }
  const tier = heroAuraTier(star, config);
  const tierConfig = HERO_AURA_TIERS[tier];
  return {
    className: `hero-aura hero-aura--s${tier} hero-aura--${aura.motif}`,
    style: {
      ...heroAuraVars(heroId),
      '--aura-power': String(tierConfig.power),
      '--aura-size': tierConfig.size,
      '--aura-spin': `${tierConfig.spinSec}s`,
      '--aura-ring-w': `${tierConfig.ringWidth}px`,
    } as CSSProperties,
    motif: aura.motif,
    tier,
    tierConfig,
  };
}
