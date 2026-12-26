/**
 * 运行环境的基础路径（Vite `base`）。
 * 生产构建设为相对路径 `./` 时，站点既能部署在域名根目录，也能部署在 GitHub Pages 子路径下。
 * 单测（node 环境）无 `import.meta.env`，回退为 `/`。
 */
const ENV_BASE: string =
  (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/';

const HERO_ART_BASE = `${ENV_BASE}art/shuihu_card`;

/**
 * 根据好汉姓名拼接统一的小浣熊水浒卡面路径。
 * 写法与 src/data/codex.json 的 art 字段保持一致（在 base 为 `/` 时返回 `/art/...`）。
 */
export function heroArtUrl(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) {
    return '';
  }
  return `${HERO_ART_BASE}/${trimmed}.webp`;
}

/**
 * 给以 `/` 开头的静态资源路径补上部署基础路径（用于 codex.json 里存的绝对路径）。
 * base 为 `/` 时原样返回。
 */
export function assetUrl(path: string): string {
  if (!path.startsWith('/')) {
    return path;
  }
  if (ENV_BASE === '/') {
    return path;
  }
  return `${ENV_BASE.replace(/\/+$/, '')}${path}`;
}
