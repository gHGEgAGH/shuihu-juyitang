import type { HeroDef, StageDef, StageEnemyDef } from './types.ts';

export interface ChapterTheme {
  readonly chapterIndex: number; // 1..10
  readonly chapter: string;
  readonly bg: '山门擂台' | '水泊渡口' | '官道城关';
  readonly stageNames: readonly [
    string,
    string,
    string,
    string,
    string,
    string,
    string,
    string,
    string,
    string,
  ];
  readonly bossHeroId: string;
  readonly eliteHeroId: string;
}

/** 10 大经典水浒章节（S1~S100，第 1~3 章沿用 stages.json 手工配置，第 4~10 章由此生成；101+ 关按周目循环） */
export const CLASSIC_CHAPTERS: readonly ChapterTheme[] = [
  {
    chapterIndex: 1,
    chapter: '祝家庄',
    bg: '山门擂台',
    stageNames: [
      '祝家外哨',
      '盘陀路伏兵',
      '独龙冈前营',
      '祝彪巡哨',
      '李家庄接应阵',
      '扈家庄援军',
      '祝虎铁骑',
      '庄门箭楼',
      '栾廷玉教场',
      '三打祝家庄',
    ],
    bossHeroId: 'hero-18',
    eliteHeroId: 'hero-11',
  },
  {
    chapterIndex: 2,
    chapter: '曾头市',
    bg: '水泊渡口',
    stageNames: [
      '法华寺斥候',
      '曾家五虎哨',
      '陷坑林阵',
      '凌州援兵',
      '曾涂铁甲营',
      '曾索先锋队',
      '北寨壕沟',
      '夜袭法华寺',
      '史文恭护卫',
      '踏平曾头市',
    ],
    bossHeroId: 'hero-06',
    eliteHeroId: 'hero-07',
  },
  {
    chapterIndex: 3,
    chapter: '东平府',
    bg: '官道城关',
    stageNames: [
      '官道哨卡',
      '东平外城',
      '双枪先锋营',
      '府衙亲兵',
      '城门死战',
      '东昌飞石阵',
      '没羽箭暗伏',
      '城头箭雨',
      '程太守中军',
      '决战东平府',
    ],
    bossHeroId: 'hero-15',
    eliteHeroId: 'hero-16',
  },
  {
    chapterIndex: 4,
    chapter: '大名府',
    bg: '官道城关',
    stageNames: [
      '翠云楼暗哨',
      '留守司卫队',
      '元宵花灯伏',
      '李成先锋军',
      '闻达铁骑阵',
      '东门破关战',
      '索超急先锋',
      '大名府校场',
      '梁中书亲卫',
      '智破大名府',
    ],
    bossHeroId: 'hero-19',
    eliteHeroId: 'hero-17',
  },
  {
    chapterIndex: 5,
    chapter: '梁山保卫战',
    bg: '水泊渡口',
    stageNames: [
      '芦苇荡前哨',
      '金沙滩抢滩',
      '鸭嘴滩伏击',
      '关胜先锋营',
      '凌振轰天雷',
      '水寨连环船',
      '呼延灼连环马',
      '朱贵酒店密战',
      '水泊总攻',
      '血战金沙滩',
    ],
    bossHeroId: 'hero-08',
    eliteHeroId: 'hero-05',
  },
  {
    chapterIndex: 6,
    chapter: '童贯十万禁军',
    bg: '山门擂台',
    stageNames: [
      '济州官军哨',
      '酆美先锋营',
      '毕胜右翼阵',
      '十面埋伏阵',
      '禁军铁甲卫',
      '九宫八卦阵',
      '中军鼓角震',
      '御林虎贲营',
      '童贯亲卫队',
      '两赢童枢密',
    ],
    bossHeroId: 'hero-07',
    eliteHeroId: 'hero-12',
  },
  {
    chapterIndex: 7,
    chapter: '高俅水军大征',
    bg: '水泊渡口',
    stageNames: [
      '海鳅战船哨',
      '党世雄前队',
      '牛邦喜中军',
      '十节度先锋',
      '水下凿船战',
      '火攻连环舟',
      '王焕铁骑营',
      '韩存保亲卫',
      '太尉楼船阵',
      '三败高太尉',
    ],
    bossHeroId: 'hero-26',
    eliteHeroId: 'hero-30',
  },
  {
    chapterIndex: 8,
    chapter: '辽国混天象阵',
    bg: '官道城关',
    stageNames: [
      '檀州边关哨',
      '蓟州铁骑营',
      '霸州守城战',
      '阿里奇先锋',
      '太乙混天阵',
      '太阳阵破门',
      '太阴阵夜袭',
      '琼妖纳延军',
      '兀颜光亲卫',
      '大破混天象阵',
    ],
    bossHeroId: 'hero-04',
    eliteHeroId: 'hero-09',
  },
  {
    chapterIndex: 9,
    chapter: '平叛河北淮西',
    bg: '山门擂台',
    stageNames: [
      '盖州先锋哨',
      '壶关铁壁阵',
      '昭德城强攻',
      '乔道清法阵',
      '琼英飞石营',
      '宛州水陆战',
      '山南府中军',
      '荆南精锐营',
      '杜壆绝命阵',
      '凯旋定南北',
    ],
    bossHeroId: 'hero-02',
    eliteHeroId: 'hero-14',
  },
  {
    chapterIndex: 10,
    chapter: '征方腊·江南终战',
    bg: '官道城关',
    stageNames: [
      '润州渡江战',
      '常州城下伏',
      '苏州石宝营',
      '杭州北关门',
      '涌金门血战',
      '乌龙岭险道',
      '睦州铁骑阵',
      '清溪洞外关',
      '帮源洞死守',
      '荡平方腊·百回终章',
    ],
    bossHeroId: 'hero-01',
    eliteHeroId: 'hero-13',
  },
] as const;

export const ENDLESS_BOSS_AFFIXES = ['铁壁', '狂攻', '疾风', '雷霆', '霸体'] as const;
export type EndlessBossAffix = (typeof ENDLESS_BOSS_AFFIXES)[number];

function deterministicRng(seed: number): () => number {
  let a = (seed ^ 0x9e3779b9) >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function segmentDeltaLog(from: number, to: number, base: number): number {
  if (to < from) return 0;
  const count = to - from + 1;
  const bosses = Math.floor(to / 10) - Math.floor((from - 1) / 10);
  const elitesAndBosses = Math.floor(to / 5) - Math.floor((from - 1) / 5);
  const elitesOnly = elitesAndBosses - bosses;
  const normals = count - bosses - elitesOnly;
  return base * (normals * 1.0 + elitesOnly * 1.45 + bosses * 2.2);
}

/**
 * O(1) 分段连续指数敌阵总战力目标公式（严格单调递增，彻底废除旧版倒挂 stageScale）：
 * - S1 = 1,400（确保 5 大分寨 3B Lv.1 开局稳过）
 * - S10 ≈ 2,436 | S30 ≈ 8,181 | S50 ≈ 27,480
 * - S100 ≈ 223,737 | S150 ≈ 1.82M | S200 ≈ 8.05M | S300 ≈ 1.57 亿
 * - S500 ≈ 41 亿 | S1000 ≈ 14.3 万亿（仍安全位于 JS 安全整数内）
 * 每次每 5 关精英(+1.45x 步幅) / 每 10 关 Boss(+2.2x 步幅) 拉升台阶，但全局保证 power(n+1) > power(n)。
 */
export function targetStageEnemyPower(stageId: number): number {
  const n = Math.max(1, Math.floor(stageId));
  if (n === 1) return 1400;
  let logP = Math.log(1400);
  logP += segmentDeltaLog(2, Math.min(n, 50), 0.052);
  if (n > 50) logP += segmentDeltaLog(51, Math.min(n, 150), 0.036);
  if (n > 150) logP += segmentDeltaLog(151, Math.min(n, 300), 0.0255);
  if (n > 300) logP += segmentDeltaLog(301, n, 0.014);
  return Math.round(Math.exp(logP));
}

function formatCyclePrefix(cycle: number): string {
  if (cycle <= 1) return '';
  if (cycle === 2) return '二周目·';
  if (cycle === 3) return '三周目·';
  return `第${cycle}轮·`;
}

/**
 * 纯函数确定性获取任意主线关卡定义（支持 S1~S30 手工关、S31~S100 经典十章、S101+ 无限生成）：
 * 同一 stageId 永远返回完全一致的关卡名称、敌阵配置、背景、词缀与战力目标。
 */
export function getStage(
  stageId: number,
  baseStages: ReadonlyArray<StageDef>,
  heroes: ReadonlyArray<HeroDef>,
): StageDef {
  const id = Math.max(1, Math.floor(stageId));
  const isBoss = id % 10 === 0;
  const isElite = !isBoss && id % 5 === 0;
  const targetPower = targetStageEnemyPower(id);

  // S1~S30 复用手工 stages.json 的经典名称与敌将组合，同时挂上统一单调目标战力
  if (id <= baseStages.length) {
    const base = baseStages[id - 1];
    if (base && base.id === id) {
      return {
        ...base,
        isBoss: base.isBoss || isBoss,
        isElite,
        cycle: 1,
        targetPower,
      };
    }
  }

  const cycle = Math.floor((id - 1) / 100) + 1;
  const offsetInCycle = (id - 1) % 100; // 0..99
  const chapterIdx = Math.floor(offsetInCycle / 10); // 0..9
  const stageInChapter = offsetInCycle % 10; // 0..9
  const theme = CLASSIC_CHAPTERS[chapterIdx] ?? CLASSIC_CHAPTERS[0];

  const prefix = formatCyclePrefix(cycle);
  const affix: EndlessBossAffix | undefined =
    cycle >= 2 && isBoss
      ? ENDLESS_BOSS_AFFIXES[Math.floor((id / 10 - 1) % ENDLESS_BOSS_AFFIXES.length)]
      : undefined;

  const baseName = theme.stageNames[stageInChapter] ?? `第 ${id} 关`;
  const name = affix ? `${baseName}【${affix}】` : baseName;
  const chapter = `${prefix}${theme.chapter}`;

  // 确定性挑选 5 名敌将（Boss 关第 1 位为本章代表天罡，精英关为精英将，其余按种子无放回抽取）
  const rng = deterministicRng(id * 2654435761 + cycle * 1013904223);
  const ssrIds = heroes.filter((h) => h.rarity === 'SSR').map((h) => h.id);
  const allIds = heroes.map((h) => h.id);
  const pool = isBoss || cycle >= 2 ? (ssrIds.length >= 5 ? ssrIds : allIds) : allIds;

  const picked: string[] = [];
  const leadId = isBoss ? theme.bossHeroId : isElite ? theme.eliteHeroId : null;
  if (leadId && allIds.includes(leadId)) {
    picked.push(leadId);
  }
  let guard = 0;
  while (picked.length < 5 && guard < 200) {
    guard += 1;
    const candidate = pool[Math.floor(rng() * pool.length)];
    if (candidate && !picked.includes(candidate)) {
      picked.push(candidate);
    }
  }
  while (picked.length < 5 && allIds.length > 0) {
    picked.push(allIds[picked.length % allIds.length]);
  }

  // 展示等级随关卡平滑递增（1..240+，用于 UI 显示与战力氛围）
  const displayLevel = Math.max(1, Math.round(1 + (id - 1) * 0.8 + (isBoss ? 3 : isElite ? 1 : 0)));
  const enemies: StageEnemyDef[] = picked.map((heroId, idx) => ({
    heroId,
    level: idx === 0 && isBoss ? displayLevel + 2 : displayLevel,
  }));

  return {
    id,
    chapter,
    name,
    bg: theme.bg,
    isBoss,
    isElite,
    cycle,
    affix,
    targetPower,
    enemies,
  };
}
