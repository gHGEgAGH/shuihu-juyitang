const HERO_ART_BASE = '/art/shuihu_card';

/**
 * 根据好汉姓名拼接统一的小浣熊水浒卡面路径。
 * 写法与 src/data/codex.json 的 art 字段保持一致。
 */
export function heroArtUrl(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) {
    return '';
  }
  return `${HERO_ART_BASE}/${trimmed}.webp`;
}
