import type { HeroDef } from './types.ts';

export type FormationRow = 'front' | 'back';
export type HeroRoleCategory = 'tank' | 'dps' | 'support';

export interface FormationSlotMeta {
  readonly index: number;
  readonly row: FormationRow;
  readonly label: string;
  readonly shortLabel: string;
  readonly rowLabel: string;
  readonly roleHint: string;
  readonly desc: string;
}

/**
 * 5 人阵型槽位定义：1–2 号位为前排抗伤，3–5 号位为后排输出与辅助。
 * 与 battle.ts 的 pickFrontEnemy（position 升序）和 pickBackEnemy（position 降序）直接对应。
 */
export const FORMATION_SLOTS: readonly FormationSlotMeta[] = [
  {
    index: 0,
    row: 'front',
    label: '1号位',
    shortLabel: '1前',
    rowLabel: '前排',
    roleHint: '主坦抗伤',
    desc: '优先承伤与受击回怒，适合坦克/嘲讽/反击',
  },
  {
    index: 1,
    row: 'front',
    label: '2号位',
    shortLabel: '2前',
    rowLabel: '前排',
    roleHint: '副坦承伤',
    desc: '前排次位承伤，适合副坦/自疗/半肉前锋',
  },
  {
    index: 2,
    row: 'back',
    label: '3号位',
    shortLabel: '3后',
    rowLabel: '后排',
    roleHint: '中军核心',
    desc: '最安全输出位，避开正面集火与切后排',
  },
  {
    index: 3,
    row: 'back',
    label: '4号位',
    shortLabel: '4后',
    rowLabel: '后排',
    roleHint: '辅助增疗',
    desc: '安全后排位，适合治疗、加攻、回怒与控制',
  },
  {
    index: 4,
    row: 'back',
    label: '5号位',
    shortLabel: '5后',
    rowLabel: '后排',
    roleHint: '末位防切',
    desc: '敌方「切后排」首选目标，可放副C/防切单位',
  },
] as const;

export const FRONT_ROW_SIZE = 2;

export function isFrontRowIndex(index: number): boolean {
  return index >= 0 && index < FRONT_ROW_SIZE;
}

export function getFormationSlotMeta(index: number): FormationSlotMeta {
  const clamped = Math.max(0, Math.min(FORMATION_SLOTS.length - 1, Math.floor(index)));
  return FORMATION_SLOTS[clamped];
}

/**
 * 按好汉定位（role）归类为坦克 / 输出 / 辅助三大类，用于筛选与一键自动布阵。
 */
export function classifyHeroRole(hero: Pick<HeroDef, 'role'>): HeroRoleCategory {
  const role = hero.role;
  if (role.includes('坦克')) return 'tank';
  if (role.includes('辅助') || role.includes('治疗') || role.includes('控制')) {
    return 'support';
  }
  return 'dps';
}

export function roleCategoryLabel(cat: HeroRoleCategory): string {
  switch (cat) {
    case 'tank':
      return '坦克';
    case 'dps':
      return '输出';
    case 'support':
      return '辅助';
  }
}

export interface AutoArrangeHeroInfo {
  readonly id: string;
  readonly hero: HeroDef;
  readonly level: number;
  readonly star: number;
  readonly ascend?: number;
}

function durabilityScore(item: AutoArrangeHeroInfo): number {
  const lvFactor = 1 + 0.06 * Math.max(0, item.level - 1);
  const starFactor = Math.pow(1.25, Math.max(0, item.star - 1));
  const ascendFactor = 1 + 0.05 * Math.max(0, item.ascend ?? 0);
  const mult = lvFactor * starFactor * ascendFactor;
  const baseDurability = item.hero.base.hp + item.hero.base.def * 8;
  const tankBonus = classifyHeroRole(item.hero) === 'tank' ? 100_000 : 0;
  const skillTankBonus =
    item.hero.skill.effect === 'taunt' ||
    item.hero.skill.effect === 'reflect' ||
    item.hero.skill.effect === 'healSelf'
      ? 20_000
      : 0;
  // 尽量不要把脆皮辅助顶到前排，除非实在没人
  const supportPenalty = classifyHeroRole(item.hero) === 'support' ? -50_000 : 0;
  return tankBonus + skillTankBonus + supportPenalty + baseDurability * mult;
}

function offenseScore(item: AutoArrangeHeroInfo): number {
  const lvFactor = 1 + 0.06 * Math.max(0, item.level - 1);
  const starFactor = Math.pow(1.25, Math.max(0, item.star - 1));
  const ascendFactor = 1 + 0.05 * Math.max(0, item.ascend ?? 0);
  const mult = lvFactor * starFactor * ascendFactor;
  const cat = classifyHeroRole(item.hero);
  const dpsBonus = cat === 'dps' ? 50_000 : 0;
  const coreBonus = item.hero.role.includes('核心') ? 10_000 : 0;
  return dpsBonus + coreBonus + item.hero.base.atk * mult;
}

function backGuardScore(item: AutoArrangeHeroInfo): number {
  const cat = classifyHeroRole(item.hero);
  // 5号位容易被「切后排」，优先放非治疗/带反击或较肉的单位来抗切，保护脆皮奶妈/核心
  const isHealer = item.hero.role.includes('治疗');
  const hasCounter = item.hero.skill.effect === 'counter' || item.hero.skill.effect === 'reflect';
  const baseDurability = item.hero.base.hp + item.hero.base.def * 8;
  let score = baseDurability;
  if (hasCounter) score += 40_000;
  if (cat === 'tank') score += 30_000;
  if (isHealer) score -= 40_000;
  if (cat === 'support') score -= 15_000;
  return score;
}

/**
 * 一键按定位自动布阵（纯函数）：
 * - 前排（1–2 号位）：优先坦克，按坦度/承伤能力排序，最肉站 1 号位。
 * - 后排（3–5 号位）：
 *   - 3 号位（中军最安全位）放最高输出 C 位；
 *   - 4 号位（安全辅助位）放治疗/增益/控制辅助；
 *   - 5 号位（末位防切）放后排中最耐打或带反击的单位，减少脆皮辅助被切后排秒杀的风险。
 * 只重排当前 lineup 内的已有成员，不增删成员。
 */
export function autoArrangeLineup(
  lineup: ReadonlyArray<string>,
  heroMap: ReadonlyMap<string, HeroDef>,
  roster: Readonly<Record<string, { level: number; star: number; ascend?: number }>>,
): string[] {
  if (lineup.length <= 1) return [...lineup];

  const items: AutoArrangeHeroInfo[] = [];
  const unknownIds: string[] = [];

  for (const id of lineup) {
    const hero = heroMap.get(id);
    const entry = roster[id];
    if (hero && entry) {
      items.push({
        id,
        hero,
        level: entry.level,
        star: entry.star,
        ascend: entry.ascend ?? 0,
      });
    } else {
      unknownIds.push(id);
    }
  }

  if (items.length <= 1) return [...lineup];

  const frontCount = Math.min(FRONT_ROW_SIZE, items.length);
  const byDurability = [...items].sort((a, b) => {
    const diff = durabilityScore(b) - durabilityScore(a);
    return diff !== 0 ? diff : a.id.localeCompare(b.id);
  });

  const front = byDurability.slice(0, frontCount);
  const frontSet = new Set(front.map((x) => x.id));
  const backPool = items.filter((x) => !frontSet.has(x.id));

  let backOrdered: AutoArrangeHeroInfo[] = [];
  if (backPool.length === 1) {
    backOrdered = backPool;
  } else if (backPool.length === 2) {
    // 3号位放高输出 C 位，4号位放辅助/副位
    const sorted = [...backPool].sort((a, b) => {
      const diff = offenseScore(b) - offenseScore(a);
      return diff !== 0 ? diff : a.id.localeCompare(b.id);
    });
    backOrdered = sorted;
  } else if (backPool.length >= 3) {
    // 先挑 3 号位：最高输出 C 位
    const byOffense = [...backPool].sort((a, b) => {
      const diff = offenseScore(b) - offenseScore(a);
      return diff !== 0 ? diff : a.id.localeCompare(b.id);
    });
    const slot3 = byOffense[0];
    const remaining = backPool.filter((x) => x.id !== slot3.id);

    // 剩下的人里挑 5 号位（防切后排，选最耐打/反击的）
    const byGuard = [...remaining].sort((a, b) => {
      const diff = backGuardScore(b) - backGuardScore(a);
      return diff !== 0 ? diff : a.id.localeCompare(b.id);
    });
    const slot5 = byGuard[0];
    const middle = remaining.filter((x) => x.id !== slot5.id);
    backOrdered = [slot3, ...middle, slot5];
  }

  return [...front.map((x) => x.id), ...backOrdered.map((x) => x.id), ...unknownIds];
}
