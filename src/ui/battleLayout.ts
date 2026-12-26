import { stageBgUrl, type StageBgName } from './stageBg.ts';

export interface BandRect {
  readonly top: number;
  readonly bottom: number;
  readonly height: number;
}

export interface SceneBandLayout extends BandRect {
  readonly featherTop: number;
  readonly featherBottom: number;
  readonly feetY: number;
  readonly hpY: number;
}

export interface DualSceneBands {
  readonly top: string;
  readonly bottom: string;
}

/**
 * 基准竖屏画布尺寸（390×844 @1x，对应预览稿 780×1688 @2x）。
 */
export const BATTLE_VIEWPORT = {
  width: 390,
  height: 844,
} as const;

export const HUD_BAND: BandRect = {
  top: 12,
  bottom: 52,
  height: 40,
};

/** 上方场景带（敌方） */
export const TOP_BAND: SceneBandLayout = {
  top: 69,
  bottom: 288.5,
  height: 219.5,
  featherTop: 35,
  featherBottom: 20,
  feetY: 279.5,
  hpY: 281.5,
};

/** 中间播报条 */
export const SPOTLIGHT_BAND: BandRect = {
  top: 300,
  bottom: 342,
  height: 42,
};

/** 中间滚动战报区 */
export const LOG_BAND: BandRect = {
  top: 350,
  bottom: 561,
  height: 211,
};

/** 下方场景带（我方） */
export const BOT_BAND: SceneBandLayout = {
  top: 575,
  bottom: 794.5,
  height: 219.5,
  featherTop: 35,
  featherBottom: 12,
  feetY: 784.5,
  hpY: 783.5,
};

/** 敌方 5 槽位中心 X（px @390 宽） */
export const ENEMY_SLOTS_X = [48, 120, 195, 270, 342] as const;
export const ENEMY_STANDEE_WIDTH = 63;
export const ENEMY_HP_BAR_WIDTH = 48;

/** 我方 5 槽位中心 X（px @390 宽） */
export const ALLY_SLOTS_X = [41, 118, 195, 272, 349] as const;
export const ALLY_STANDEE_WIDTH = 79;
export const ALLY_HP_BAR_WIDTH = 64;

/**
 * 上下两条场景带必须强制使用同一个场景底图，绝不拼接两个不同场景。
 */
export function battleBands(bg: StageBgName): DualSceneBands {
  const url = stageBgUrl(bg);
  return {
    top: url,
    bottom: url,
  };
}

/**
 * 计算第 index 个单位在 390 基准宽下的中心 X。
 * 满编 5 人直接取预设槽位；少于 5 人时对称居中排布。
 */
export function slotCenterX(
  side: 'enemy' | 'ally',
  index: number,
  total: number,
): number {
  const slots = side === 'enemy' ? ENEMY_SLOTS_X : ALLY_SLOTS_X;
  if (total <= 1) return slots[2];
  if (total === 2) return index === 0 ? slots[1] : slots[3];
  if (total === 3) return slots[Math.min(2, Math.max(0, index)) + 1];
  if (total === 5) return slots[Math.min(4, Math.max(0, index))];

  const first = slots[0];
  const last = slots[slots.length - 1];
  const clamped = Math.min(total - 1, Math.max(0, index));
  return Math.round((first + ((last - first) * clamped) / (total - 1)) * 10) / 10;
}

/**
 * 将 390 基准宽下的像素值换算为百分比，适配 360px–480px 竖屏容器。
 */
export function toViewportWidthPercent(px: number): number {
  return Math.round((px / BATTLE_VIEWPORT.width) * 10000) / 100;
}
