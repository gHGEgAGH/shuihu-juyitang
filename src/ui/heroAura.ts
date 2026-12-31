import type { CSSProperties } from 'react';
import configRaw from '../data/config.json' with { type: 'json' };
import { starRealmTier } from '../engine/progress.ts';
import type { GameConfig } from '../engine/types.ts';

const DEFAULT_STAR_MAX = (configRaw as GameConfig).starMax;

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
  'hero-49': { c1: '#38bdf8', c2: '#0ea5e9', c3: '#e0f2fe', motif: 'wave' }, // 单廷珪 · 圣水将·玄水苍蓝
  'hero-50': { c1: '#2dd4bf', c2: '#0f766e', c3: '#ccfbf1', motif: 'wave' }, // 童威 · 出洞蛟·蛟龙青碧
  'hero-51': { c1: '#60a5fa', c2: '#1d4ed8', c3: '#dbeafe', motif: 'wave' }, // 童猛 · 翻江蜃·沧浪银蓝
  'hero-52': { c1: '#34d399', c2: '#047857', c3: '#fef08a', motif: 'holy' }, // 孟康 · 玉幡竿·玉舟翠金
  'hero-53': { c1: '#94a3b8', c2: '#475569', c3: '#f8fafc', motif: 'ink' }, // 裴宣 · 铁面孔目·玄铁冷银
  'hero-54': { c1: '#fbbf24', c2: '#f97316', c3: '#fef3c7', motif: 'flow' }, // 乐和 · 铁叫子·金声赤金
  'hero-55': { c1: '#d97706', c2: '#92400e', c3: '#fde68a', motif: 'flow' }, // 孙新 · 小尉迟·古铜玄甲
  'hero-56': { c1: '#fb7185', c2: '#e11d48', c3: '#fde047', motif: 'flame' }, // 顾大嫂 · 母大虫·虎啸丹红
  'hero-57': { c1: '#f97316', c2: '#ef4444', c3: '#fef08a', motif: 'thunder' }, // 凌振 · 轰天雷·雷火赤金
  'hero-58': { c1: '#818cf8', c2: '#6366f1', c3: '#e0e7ff', motif: 'star' }, // 蒋敬 · 神算子·星算靛蓝
  'hero-59': { c1: '#ef4444', c2: '#f97316', c3: '#fde047', motif: 'flame' }, // 魏定国 · 神火将·烈火赤炎
  'hero-60': { c1: '#a855f7', c2: '#6b21a8', c3: '#e9d5ff', motif: 'thunder' }, // 樊瑞 · 混世魔王·魔道玄紫
  'hero-61': { c1: '#fbbf24', c2: '#f59e0b', c3: '#fef3c7', motif: 'flow' }, // 欧鹏 · 摩云金翅
  'hero-62': { c1: '#f97316', c2: '#dc2626', c3: '#fed7aa', motif: 'flame' }, // 邓飞 · 火眼狻猊
  'hero-63': { c1: '#eab308', c2: '#b45309', c3: '#fef08a', motif: 'flow' }, // 燕顺 · 锦毛虎
  'hero-64': { c1: '#f59e0b', c2: '#78350f', c3: '#fde68a', motif: 'ink' }, // 杨林 · 锦豹子
  'hero-65': { c1: '#ef4444', c2: '#b91c1c', c3: '#fecaca', motif: 'flame' }, // 吕方 · 小温侯
  'hero-66': { c1: '#e2e8f0', c2: '#94a3b8', c3: '#ffffff', motif: 'snow' }, // 郭盛 · 赛仁贵
  'hero-67': { c1: '#34d399', c2: '#059669', c3: '#d1fae5', motif: 'holy' }, // 皇甫端 · 紫髯伯
  'hero-68': { c1: '#fb923c', c2: '#9a3412', c3: '#ffedd5', motif: 'flame' }, // 王英 · 矮脚虎
  'hero-69': { c1: '#dc2626', c2: '#450a0a', c3: '#fca5a5', motif: 'ink' }, // 鲍旭 · 丧门神
  'hero-70': { c1: '#fca5a5', c2: '#b91c1c', c3: '#fef2f2', motif: 'flame' }, // 孔明 · 毛头星
  'hero-71': { c1: '#fb923c', c2: '#ea580c', c3: '#fef08a', motif: 'flame' }, // 孔亮 · 独火星
  'hero-72': { c1: '#38bdf8', c2: '#0369a1', c3: '#bae6fd', motif: 'flow' }, // 项充 · 八臂哪吒
  'hero-73': { c1: '#60a5fa', c2: '#1e40af', c3: '#dbeafe', motif: 'flow' }, // 李衮 · 飞天大圣
  'hero-74': { c1: '#f8fafc', c2: '#cbd5e1', c3: '#e11d48', motif: 'holy' }, // 金大坚 · 玉臂匠
  'hero-75': { c1: '#a78bfa', c2: '#6d28d9', c3: '#ede9fe', motif: 'star' }, // 马麟 · 铁笛仙
  'hero-76': { c1: '#5eead4', c2: '#0d9488', c3: '#f0fdfa', motif: 'wave' }, // 侯健 · 通臂猿
  'hero-77': { c1: '#d97706', c2: '#78350f', c3: '#fef3c7', motif: 'flow' }, // 陈达 · 跳涧虎
  'hero-78': { c1: '#86efac', c2: '#15803d', c3: '#dcfce7', motif: 'ink' }, // 杨春 · 白花蛇
  'hero-79': { c1: '#cbd5e1', c2: '#64748b', c3: '#f8fafc', motif: 'snow' }, // 郑天寿 · 白面郎君
  'hero-80': { c1: '#14b8a6', c2: '#115e59', c3: '#99f6e4', motif: 'wave' }, // 陶宗旺 · 九尾龟
  'hero-81': { c1: '#93c5fd', c2: '#3b82f6', c3: '#fef9c3', motif: 'rain' }, // 宋清 · 铁扇子
  'hero-82': { c1: '#fdba74', c2: '#c2410c', c3: '#ffedd5', motif: 'flow' }, // 龚旺 · 花项虎
  'hero-83': { c1: '#a3e635', c2: '#4d7c0f', c3: '#ecfccb', motif: 'ink' }, // 丁得孙 · 中箭虎
  'hero-84': { c1: '#3b82f6', c2: '#1d4ed8', c3: '#bfdbfe', motif: 'wave' }, // 穆春 · 小遮拦
  'hero-85': { c1: '#f87171', c2: '#991b1b', c3: '#fee2e2', motif: 'ink' }, // 曹正 · 操刀鬼
  'hero-86': { c1: '#38bdf8', c2: '#075985', c3: '#e0f2fe', motif: 'wave' }, // 宋万 · 云里金刚
  'hero-87': { c1: '#22d3ee', c2: '#0e7490', c3: '#cffafe', motif: 'wave' }, // 杜迁 · 摸着天
  'hero-88': { c1: '#fbbf24', c2: '#92400e', c3: '#fef3c7', motif: 'flow' }, // 薛永 · 病大虫
  'hero-89': { c1: '#fcd34d', c2: '#d97706', c3: '#fffbeb', motif: 'holy' }, // 施恩 · 金眼彪
  'hero-90': { c1: '#f472b6', c2: '#9d174d', c3: '#fce7f3', motif: 'flow' }, // 李忠 · 打虎将
  'hero-91': { c1: '#f97316', c2: '#9a3412', c3: '#ffedd5', motif: 'flame' }, // 周通 · 小霸王
  'hero-92': { c1: '#f59e0b', c2: '#451a03', c3: '#fde68a', motif: 'flame' }, // 汤隆 · 金钱豹子
  'hero-93': { c1: '#c084fc', c2: '#581c87', c3: '#f3e8ff', motif: 'ink' }, // 杜兴 · 鬼脸儿
  'hero-94': { c1: '#4ade80', c2: '#166534', c3: '#dcfce7', motif: 'flow' }, // 邹渊 · 出林龙
  'hero-95': { c1: '#34d399', c2: '#065f46', c3: '#d1fae5', motif: 'flow' }, // 邹润 · 独角龙
  'hero-96': { c1: '#06b6d4', c2: '#164e63', c3: '#cffafe', motif: 'wave' }, // 朱贵 · 旱地忽律
  'hero-97': { c1: '#84cc16', c2: '#3f6212', c3: '#ecfccb', motif: 'ink' }, // 朱富 · 笑面虎
  'hero-98': { c1: '#64748b', c2: '#1e293b', c3: '#e2e8f0', motif: 'ink' }, // 蔡福 · 铁臂膊
  'hero-99': { c1: '#f472b6', c2: '#be185d', c3: '#fdf2f8', motif: 'holy' }, // 蔡庆 · 一枝花
  'hero-100': { c1: '#a855f7', c2: '#581c87', c3: '#f3e8ff', motif: 'ink' }, // 李立 · 催命判官
  'hero-101': { c1: '#2dd4bf', c2: '#115e59', c3: '#ccfbf1', motif: 'flow' }, // 李云 · 青眼虎
  'hero-102': { c1: '#94a3b8', c2: '#334155', c3: '#f1f5f9', motif: 'flow' }, // 焦挺 · 没面目
  'hero-103': { c1: '#a8a29e', c2: '#57534e', c3: '#f5f5f4', motif: 'flow' }, // 石勇 · 石将军
  'hero-104': { c1: '#4ade80', c2: '#14532d', c3: '#bbf7d0', motif: 'ink' }, // 张青 · 菜园子
  'hero-105': { c1: '#38bdf8', c2: '#0284c7', c3: '#e0f2fe', motif: 'wave' }, // 王定六 · 活闪婆
  'hero-106': { c1: '#facc15', c2: '#ca8a04', c3: '#fef9c3', motif: 'holy' }, // 郁保四 · 险道神
  'hero-107': { c1: '#e2e8f0', c2: '#64748b', c3: '#fde047', motif: 'rain' }, // 白胜 · 白日鼠
  'hero-108': { c1: '#fde047', c2: '#eab308', c3: '#ffffff', motif: 'star' }, // 段景住 · 金毛犬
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

export interface StarRealmMeta {
  tier: HeroAuraTier;
  name: string;
  shortName: string;
  glyph: string;
  minStar: number;
  maxStar: number;
  perkSummary: string;
}

/**
 * 20★ 六大星境元数据（与 6 档光环 1..6 严格一一对应，仅 20★ 满星进入 6 档「天虹 · 炫彩金卡」）
 */
export const STAR_REALMS: readonly StarRealmMeta[] = [
  {
    tier: 1,
    name: '聚义新锐',
    shortName: '初光',
    glyph: '★',
    minStar: 1,
    maxStar: 4,
    perkSummary: '初入星位，每星全属性 ×1.15',
  },
  {
    tier: 2,
    name: '梁山骁将',
    shortName: '微芒',
    glyph: '✦',
    minStar: 5,
    maxStar: 8,
    perkSummary: '微芒光环 · 战斗暴击率 +4%',
  },
  {
    tier: 3,
    name: '天罡觉醒',
    shortName: '流光',
    glyph: '◆',
    minStar: 9,
    maxStar: 12,
    perkSummary: '流光星环 · 暴击率 +8% / 最终伤害 +8%',
  },
  {
    tier: 4,
    name: '星宿化境',
    shortName: '华彩',
    glyph: '❖',
    minStar: 13,
    maxStar: 16,
    perkSummary: '华彩四芒 · 暴击 +12% / 终伤 +15% / 开局怒气 +15',
  },
  {
    tier: 5,
    name: '天魁极尊',
    shortName: '满虹',
    glyph: '♛',
    minStar: 17,
    maxStar: 19,
    perkSummary: '满虹飘带 · 暴击 +16% / 终伤 +22% / 暴伤 +20% / 开局怒气 +25',
  },
  {
    tier: 6,
    name: '天罡无极',
    shortName: '天虹',
    glyph: '♛',
    minStar: 20,
    maxStar: 20,
    perkSummary: '唯一炫彩金卡 · 暴击 +20% / 终伤 +30% / 暴伤 +35% / 开局怒 +35 / 首回合免控',
  },
] as const;

export function getStarRealmMeta(
  star: number,
  starMax: number = DEFAULT_STAR_MAX,
): StarRealmMeta {
  const tier = heroAuraTier(star, { starMax });
  return STAR_REALMS[tier - 1] ?? STAR_REALMS[0];
}

/**
 * 20★ 防破版紧凑星标格式化：
 * - 当 starMax <= 6（兼容自定义/测试）时保留 1..6 颗 '★'
 * - 当 starMax > 6（默认 20★ 体系）时按六大星境分段压缩显示，单行最多 4 枚星符 + 星数，永不挤爆移动端
 *   1~4★: ★..★★★★ | 5~8★: ✦ 5★..✦✦✦✦ 8★ | 9~12★: ◆ 9★..◆◆◆◆ 12★
 *   13~16★: ❖ 13★..❖❖❖❖ 16★ | 17~19★: ♛ 17★..♛♛♛ 19★ | 20★: ♛♛♛♛ 20★
 */
export function formatCompactStars(
  star: number,
  starMax: number = DEFAULT_STAR_MAX,
): string {
  const safeMax =
    Number.isFinite(starMax) && starMax >= 1 ? Math.floor(starMax) : DEFAULT_STAR_MAX;
  const safeStar = Number.isFinite(star)
    ? Math.max(1, Math.min(safeMax, Math.floor(star)))
    : 1;
  if (safeMax <= 6) {
    return '★'.repeat(safeStar);
  }
  const tier = starRealmTier(safeStar, safeMax);
  const realm = STAR_REALMS[tier - 1];
  if (tier === 1) {
    return '★'.repeat(Math.min(4, safeStar));
  }
  if (tier === 6) {
    return `${realm.glyph.repeat(4)} ${safeStar}★`;
  }
  const offset =
    safeMax === 20
      ? Math.max(1, Math.min(4, safeStar - realm.minStar + 1))
      : Math.max(1, Math.min(4, ((safeStar - 1) % 4) + 1));
  return `${realm.glyph.repeat(offset)} ${safeStar}★`;
}

export interface StarRealmTrackInfo {
  realm: StarRealmMeta;
  slots: number[];
  glyph: string;
}

/**
 * 为升星弹窗与排座次演出提供「当前星境分段槽位」（最多 4 槽），避免 20 颗星挤成一长排。
 */
export function getStarRealmTrack(
  focusStar: number,
  starMax: number = DEFAULT_STAR_MAX,
): StarRealmTrackInfo {
  const safeMax =
    Number.isFinite(starMax) && starMax >= 1 ? Math.floor(starMax) : DEFAULT_STAR_MAX;
  const safeStar = Number.isFinite(focusStar)
    ? Math.max(1, Math.min(safeMax, Math.floor(focusStar)))
    : 1;
  const realm = getStarRealmMeta(safeStar, safeMax);
  if (safeMax <= 6) {
    return {
      realm,
      slots: Array.from({ length: safeMax }, (_, i) => i + 1),
      glyph: '★',
    };
  }
  if (safeMax === 20) {
    const slots: number[] = [];
    for (let s = realm.minStar; s <= realm.maxStar; s += 1) {
      slots.push(s);
    }
    return { realm, slots, glyph: realm.glyph };
  }
  // 任意非 20 自定义大星级：按 4 星一组切片
  const groupStart = Math.floor((safeStar - 1) / 4) * 4 + 1;
  const groupEnd = Math.min(safeMax, groupStart + 3);
  const slots: number[] = [];
  for (let s = groupStart; s <= groupEnd; s += 1) {
    slots.push(s);
  }
  return { realm, slots, glyph: realm.glyph };
}

/**
 * 将星级按比例线性映射为 1..6 档虹光强度：
 * - star <= 0 / NaN / 负数兜底为 1 档（初光）
 * - 默认跟随 config.json 的 starMax（20★）：1~4★ 档1、5~8★ 档2、9~12★ 档3、13~16★ 档4、17~19★ 档5、20★ 档6
 * - 只有达到满星（star >= starMax）才进入 6 档「天虹」
 */
export function heroAuraTier(
  star: number,
  config?: { starMax: number },
): HeroAuraTier {
  if (!Number.isFinite(star) || star <= 0) {
    return 1;
  }
  const starMax =
    typeof config?.starMax === 'number' && Number.isFinite(config.starMax) && config.starMax >= 1
      ? config.starMax
      : DEFAULT_STAR_MAX;
  return starRealmTier(star, starMax);
}

export function hasHeroAura(
  star: number,
  config: { starMax: number } = { starMax: DEFAULT_STAR_MAX },
): boolean {
  if (!Number.isFinite(star) || !Number.isFinite(config.starMax)) {
    return false;
  }
  return star >= 1 && config.starMax >= 1;
}

/**
 * 判断某星级是否达到「炫彩金卡」满星阈值：严格按「满星 = config.starMax」判定（20★ 才 true）。
 */
export function isHoloStar(
  star: number,
  config: Pick<GameConfig, 'starMax'> = { starMax: DEFAULT_STAR_MAX },
): boolean {
  if (!Number.isFinite(star) || !Number.isFinite(config.starMax)) {
    return false;
  }
  if (config.starMax < 1) {
    return false;
  }
  return star >= config.starMax;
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
