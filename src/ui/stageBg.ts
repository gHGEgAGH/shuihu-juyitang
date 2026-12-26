export const STAGE_BG_NAMES = [
  '山门擂台',
  '演武庭院',
  '月夜石台',
] as const;

export type StageBgName = (typeof STAGE_BG_NAMES)[number];

export const STAGE_BG_SET: ReadonlySet<string> = new Set(STAGE_BG_NAMES);

export const DEFAULT_STAGE_BG: StageBgName = '山门擂台';

const ENV_BASE: string =
  (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/';
const STAGE_BG_BASE = `${ENV_BASE}art/bg`;

export function isValidStageBg(bg: string): bg is StageBgName {
  return STAGE_BG_SET.has(bg);
}

/**
 * 根据古装场景名拼接底图路径（不带后缀）。
 */
export function stageBgUrl(bg: string): string {
  const trimmed = bg.trim();
  if (!trimmed) {
    return '';
  }
  return `${STAGE_BG_BASE}/${trimmed}.webp`;
}

/**
 * 从关卡对象安全读取合法场景名，缺省时回退到「山门擂台」。
 */
export function resolveStageBg(
  stage: { bg?: string } | null | undefined,
): StageBgName {
  const raw = stage?.bg?.trim();
  if (raw && isValidStageBg(raw)) {
    return raw;
  }
  return DEFAULT_STAGE_BG;
}
