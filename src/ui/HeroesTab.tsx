import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import {
  enhanceEquipCost,
  EQUIP_ENHANCE_MAX,
  EQUIP_SLOTS,
  equipBonusOf,
  equipInstanceBonus,
} from '../engine/equipment.ts';
import {
  ascendCostOf,
  ascendRequiredLevel,
  calcPower,
  heroFinalStats,
  levelCapFor,
} from '../engine/progress.ts';
import type {
  EquipDef,
  EquipInstance,
  EquipSlot,
  GameConfig,
  HeroDef,
  Skill,
  Stats,
} from '../engine/types.ts';
import type { GachaEquipResult, PlayerState } from '../state/gameState.ts';
import {
  armoryGachaCost,
  calcHeroInvestedResources,
  DEFAULT_EQUIPMENT,
  getLineupBonds,
  levelUpCost,
  MAX_LINEUP_SIZE,
} from '../state/gameState.ts';
import { heroArtUrl } from './heroArt.ts';
import HeroAura from './HeroAura.tsx';
import {
  formatCompactStars,
  getStarRealmMeta,
  heroAuraProps,
  isHoloStar,
  type HeroAuraPropsResult,
} from './heroAura.ts';
import { computeIdleFloatDelay } from './motion.ts';
import ReplaceLineupModal from './ReplaceLineupModal.tsx';
import StarUpModal from './StarUpModal.tsx';
import {
  buildStarUpPreview,
  formatStarUpButtonLabel,
  formatStarUpSuccessBanner,
} from './starUpMeta.ts';

interface HeroesTabProps {
  state: PlayerState;
  config: GameConfig;
  heroes: ReadonlyArray<HeroDef>;
  onLevelUp: (heroId: string) => { ok: boolean; error?: string };
  onLevelUpBatch: (
    heroId: string,
    steps: number | 'max',
  ) => { ok: boolean; levelsGained: number; totalCost: number; error?: string };
  onResetHero: (
    heroId: string,
  ) => { ok: boolean; refundSilver: number; refundTokens: number; error?: string };
  onAutoEquipHero: (
    heroId: string,
  ) => { ok: boolean; equippedCount: number; error?: string };
  onStarUp: (heroId: string) => { ok: boolean; error?: string };
  onAscendHero: (heroId: string) => { ok: boolean; error?: string };
  onEquipItem: (
    heroId: string,
    uid: number,
  ) => { ok: boolean; previousOwnerId?: string | null; error?: string };
  onUnequipItem: (
    heroId: string,
    slot: EquipSlot,
  ) => { ok: boolean; error?: string };
  onEnhanceEquip: (uid: number) => { ok: boolean; cost: number; error?: string };
  onGachaEquip: () => GachaEquipResult;
  onToggleLineup: (heroId: string) => { ok: boolean; error?: string };
  onReplaceLineup: (
    inHeroId: string,
    outHeroId: string,
  ) => {
    ok: boolean;
    swappedLevels?: { inLevel: number; outLevel: number };
    error?: string;
  };
}

const ASCEND_LABELS = [
  '未升阶',
  '一阶',
  '二阶',
  '三阶',
  '四阶',
  '五阶',
  '六阶',
  '七阶',
  '八阶',
  '九阶',
  '十阶',
  '十一阶',
  '十二阶',
] as const;

const ASCEND_TRAIT_HINTS: Readonly<Record<number, string>> = {
  1: '先声夺人：开局自带50怒气（辅助/控制70怒气）',
  2: '嗜血战意：输出15%吸血 / 坦克10%减伤',
  3: '追斩破阵：单体击杀80%溢出传递 / 群攻+15%',
  4: '破釜沉舟：抗控+25% + 首次濒死锁1血满怒反杀',
  5: '天罡破军：暴击+10% + 大招伤害+15%',
};

function ascendTraitHint(nextAscend: number): string {
  if (ASCEND_TRAIT_HINTS[nextAscend]) return ASCEND_TRAIT_HINTS[nextAscend];
  return `天罡极境：大招倍率再 +10%（输出嗜血 +2%）`;
}

const SLOT_LABELS: Readonly<Record<EquipSlot, { name: string; icon: string }>> = {
  weapon: { name: '兵器', icon: '🗡️' },
  armor: { name: '护甲', icon: '🛡️' },
  mount: { name: '坐骑', icon: '🐎' },
};

function formatAscendLabel(ascend: number): string {
  const idx = Math.max(0, Math.min(ASCEND_LABELS.length - 1, Math.floor(ascend || 0)));
  return ASCEND_LABELS[idx];
}

function formatPct(val: number): string {
  const pct = Math.round(val * 1000) / 10;
  return Number.isInteger(pct) ? `${pct}%` : `${pct.toFixed(1)}%`;
}

function formatBonusSummary(bonus: Partial<Stats>): string {
  const parts: string[] = [];
  if (bonus.atk && bonus.atk > 0) parts.push(`攻 +${formatPct(bonus.atk)}`);
  if (bonus.hp && bonus.hp > 0) parts.push(`血 +${formatPct(bonus.hp)}`);
  if (bonus.def && bonus.def > 0) parts.push(`防 +${formatPct(bonus.def)}`);
  if (bonus.spd && bonus.spd > 0) parts.push(`速 +${formatPct(bonus.spd)}`);
  return parts.join(' · ') || '无加成';
}

function describeSkill(skill: Skill): string {
  const pct = Math.round(skill.power * 100);
  switch (skill.type) {
    case '单体':
      return `对敌方前排造成 ${pct}% 攻击伤害${skill.effect === 'execute' ? '（目标低血量触发斩杀增伤）' : skill.effect === 'defDown' ? '并降低防御' : skill.effect === 'poison' ? '并附带中毒' : skill.effect === 'crit' ? '，高概率暴击' : ''}`;
    case '群攻':
      return `对敌方全体造成 ${pct}% 攻击伤害${skill.effect === 'healSelf' ? '并回复自身生命' : skill.effect === 'taunt' ? '并嘲讽敌人' : skill.effect === 'spdDown' ? '并降低敌方速度' : skill.effect === 'selfDamage' ? '（附带少量反噬）' : ''}`;
    case '眩晕':
      return `造成 ${pct}% 攻击伤害，有 ${Math.round((skill.effectChance ?? 1) * 100)}% 概率眩晕目标`;
    case '治疗':
      return `${skill.target === 'ally_all' ? '为己方全体' : '为血量最低队友'}回复 ${pct}% 攻击力生命`;
    case '加攻':
      return `提升${skill.target === 'self' ? '自身' : '己方全体'}攻击 ${pct}%${skill.effect === 'rageUp' ? '并回复怒气' : skill.effect === 'spdUp' ? '并提升速度' : ''}`;
    case '护盾':
      return `为${skill.target === 'ally_all' ? '己方全体' : '自身'}施加 ${pct}% 攻击力护盾${skill.effect === 'taunt' ? '并嘲讽' : skill.effect === 'counter' ? '并进入反击' : skill.effect === 'reflect' ? '并反弹伤害' : skill.effect === 'cleanseDefUp' ? '，驱散减益并加防' : ''}`;
    case '切后排':
      return `突袭敌方后排造成 ${pct}% 攻击伤害${skill.effect === 'poison' ? '并附带中毒' : skill.effect === 'rageSteal' ? '并偷取怒气' : skill.effect === 'counter' ? '并进入反击' : ''}`;
    case '连击':
      return `连续发动 2 次打击，合计造成 ${pct}% 攻击伤害${skill.effect === 'poison' ? '并附带中毒' : ''}`;
    default:
      return `${skill.type}技能（倍率 ${pct}%）`;
  }
}

function renderStars(star: number, maxStar: number): string {
  return formatCompactStars(star, maxStar);
}

function starTextAuraClass(aura: HeroAuraPropsResult | null): string {
  if (!aura || aura.tier < 4) return 'star-text';
  return `star-text star-text-aura star-text-aura-s${aura.tier}`;
}

const MAX_ROSTER_AMBIENT_CARDS = 12;

function HeroPortrait({
  heroId,
  name,
  nickname,
  starName,
  star,
  config,
  rarity,
  variant,
  liveMotion = false,
  motionSeed = 0,
}: {
  heroId: string;
  name: string;
  nickname: string;
  starName?: string;
  star: number;
  config: Pick<GameConfig, 'starMax'>;
  rarity: HeroDef['rarity'];
  variant: 'thumb' | 'detail';
  liveMotion?: boolean;
  motionSeed?: number | string;
}) {
  const src = heroArtUrl(name);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const showImg = Boolean(src) && failedSrc !== src;
  const sealChar = name.slice(0, 1) || '将';
  const floatDelayMs = computeIdleFloatDelay(motionSeed, 3600);
  const sheenDelayMs = computeIdleFloatDelay(motionSeed, 5200);
  const aura = heroAuraProps(heroId, star, config);
  const hasAura = aura !== null;
  const isHolo = isHoloStar(star, config);

  const frameStyle: CSSProperties | undefined =
    liveMotion || hasAura
      ? ({
          ...(liveMotion
            ? {
                '--float-delay': `${floatDelayMs}ms`,
                '--sheen-delay': `${sheenDelayMs}ms`,
              }
            : {}),
          ...(hasAura ? aura.style : {}),
        } as CSSProperties)
      : undefined;

  const frame = (
    <div
      className={`hero-art-frame hero-art-${variant} hero-art-rarity-${rarity} ${
        liveMotion ? 'card-art-float card-art-sheen' : ''
      } ${hasAura ? `hero-art-aura-s${aura.tier}` : ''} ${
        isHolo ? 'holo-frame' : ''
      }`}
      style={frameStyle}
    >
      {showImg ? (
        <img
          src={src}
          alt={`${nickname}·${name}`}
          className="hero-art-img"
          loading="lazy"
          onError={() => setFailedSrc(src)}
        />
      ) : (
        <div
          className={`hero-art-fallback hero-art-fallback-${variant} hero-art-fallback-${rarity}`}
          aria-label={`${nickname}·${name}`}
        >
          <span className="hero-art-seal">{sealChar}</span>
          {variant === 'detail' && starName && (
            <span className="hero-art-star">{starName}</span>
          )}
        </div>
      )}
      {isHolo && variant === 'detail' && (
        <span className="holo-seal holo-seal--corner">炫彩金卡</span>
      )}
    </div>
  );

  if (!hasAura) {
    return frame;
  }

  return (
    <div className="hero-art-aura-wrap">
      <HeroAura
        heroId={heroId}
        star={star}
        config={config}
        size={variant === 'detail' ? 'lg' : 'sm'}
      />
      {frame}
    </div>
  );
}

function AscendConfirmModal({
  hero,
  curAscend,
  curCap,
  nextCap,
  curBonusPct,
  nextBonusPct,
  silverCost,
  tokenCost,
  silverOwned,
  tokensOwned,
  onConfirm,
  onClose,
}: {
  hero: HeroDef;
  curAscend: number;
  curCap: number;
  nextCap: number;
  curBonusPct: number;
  nextBonusPct: number;
  silverCost: number;
  tokenCost: number;
  silverOwned: number;
  tokensOwned: number;
  onConfirm: () => void;
  onClose: () => void;
}) {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`${hero.name}升阶确认`}
      onClick={onClose}
    >
      <div
        className={`modal-card ascend-modal-card rarity-border-${hero.rarity}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="replace-modal-head">
          <div className="replace-modal-head-left">
            <span className="modal-seal">突破</span>
            <h2>好汉升阶确认</h2>
          </div>
          <button
            type="button"
            className="btn-icon"
            aria-label="关闭弹窗"
            onClick={onClose}
          >
            ×
          </button>
        </div>

        <div className="ascend-modal-summary">
          <div className="ascend-modal-hero">
            <strong>
              {hero.nickname} · {hero.name}
            </strong>
            <span className="ascend-step-pill">
              {formatAscendLabel(curAscend)} → {formatAscendLabel(curAscend + 1)}
            </span>
          </div>
          <div className="ascend-gain-list">
            <div className="ascend-gain-row">
              <span>四维属性加成</span>
              <strong>
                +{curBonusPct}% → +{nextBonusPct}%
              </strong>
            </div>
            <div className="ascend-gain-row">
              <span>等级上限解锁</span>
              <strong>
                Lv.{curCap} → Lv.{nextCap}
              </strong>
            </div>
          </div>
        </div>

        <div className="ascend-cost-panel">
          <div className="ascend-cost-row">
            <span>🎖️ 军令消耗</span>
            <strong>
              {tokensOwned} / {tokenCost}
            </strong>
          </div>
          <div className="ascend-cost-row">
            <span>🪙 银两消耗</span>
            <strong>
              {silverOwned.toLocaleString()} / {silverCost.toLocaleString()} 两
            </strong>
          </div>
        </div>

        <div className="starup-modal-footer">
          <button type="button" className="btn-secondary" onClick={onClose}>
            取消
          </button>
          <button
            type="button"
            className="btn-gold starup-confirm-btn"
            onClick={onConfirm}
          >
            确认升阶
          </button>
        </div>
      </div>
    </div>
  );
}

function EquipSlotModal({
  hero,
  slot,
  currentUid,
  equipment,
  equipDefMap,
  equipOwnerMap,
  heroMap,
  silver,
  config,
  onEquip,
  onUnequip,
  onEnhance,
  onOpenArmory,
  onClose,
}: {
  hero: HeroDef;
  slot: EquipSlot;
  currentUid: number | null;
  equipment: ReadonlyArray<EquipInstance>;
  equipDefMap: ReadonlyMap<string, EquipDef>;
  equipOwnerMap: ReadonlyMap<number, string>;
  heroMap: ReadonlyMap<string, HeroDef>;
  silver: number;
  config: GameConfig;
  onEquip: (uid: number) => void;
  onUnequip: () => void;
  onEnhance: (uid: number) => void;
  onOpenArmory: () => void;
  onClose: () => void;
}) {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const slotInfo = SLOT_LABELS[slot];
  const maxLv = config.equipEnhanceMax ?? EQUIP_ENHANCE_MAX;
  const stepBonus = config.equipEnhanceStepBonus ?? 0.1;

  const items = useMemo(() => {
    return equipment
      .map((inst) => {
        const def = equipDefMap.get(inst.defId);
        if (!def || def.slot !== slot) return null;
        return { inst, def };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)
      .sort((a, b) => {
        if (a.inst.uid === currentUid) return -1;
        if (b.inst.uid === currentUid) return 1;
        if (a.def.quality !== b.def.quality) return b.def.quality - a.def.quality;
        if (a.inst.level !== b.inst.level) return b.inst.level - a.inst.level;
        return a.inst.uid - b.inst.uid;
      });
  }, [equipment, equipDefMap, slot, currentUid]);

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`选择${slotInfo.name}`}
      onClick={onClose}
    >
      <div
        className="modal-card equip-modal-card"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="replace-modal-head">
          <div className="replace-modal-head-left">
            <span className="modal-seal">{slotInfo.name}</span>
            <h2>
              {hero.name} · {slotInfo.name}槽位
            </h2>
          </div>
          <button
            type="button"
            className="btn-icon"
            aria-label="关闭弹窗"
            onClick={onClose}
          >
            ×
          </button>
        </div>

        <div className="equip-modal-topbar">
          <span className="muted-small">
            背包中共有 {items.length} 件{slotInfo.name}
          </span>
          <span className="equip-silver-pill">
            🪙 {silver.toLocaleString()} 两
          </span>
        </div>

        {items.length === 0 ? (
          <div className="equip-empty-box">
            <p className="muted-text">
              背包中暂无{slotInfo.name}，可通过挑战关卡掉落或前往军械库抽取获得。
            </p>
            <button
              type="button"
              className="btn-gold"
              onClick={() => {
                onClose();
                onOpenArmory();
              }}
            >
              前往军械库
            </button>
          </div>
        ) : (
          <div className="equip-modal-list">
            {items.map(({ inst, def }) => {
              const isEquippedHere = inst.uid === currentUid;
              const ownerId = equipOwnerMap.get(inst.uid) ?? null;
              const ownerHero = ownerId ? heroMap.get(ownerId) : null;
              const bonus = equipInstanceBonus(inst, DEFAULT_EQUIPMENT, stepBonus);
              const isMaxEnhance = inst.level >= maxLv;
              const enhCost = enhanceEquipCost(def.quality, inst.level, config);
              const canEnhance = !isMaxEnhance && silver >= enhCost;

              return (
                <div
                  key={inst.uid}
                  className={`equip-item-row equip-border-q${def.quality} ${
                    isEquippedHere ? 'equip-item-active' : ''
                  }`}
                >
                  <div className="equip-item-main">
                    <div className="equip-item-head">
                      <span className={`equip-q-badge equip-q${def.quality}`}>
                        {def.qualityName}
                      </span>
                      <strong className={`equip-item-name equip-text-q${def.quality}`}>
                        {def.name}
                      </strong>
                      <span className="equip-lv-tag">+{inst.level}</span>
                      {isEquippedHere ? (
                        <span className="equip-worn-tag equip-worn-self">已装备</span>
                      ) : ownerHero ? (
                        <span className="equip-worn-tag equip-worn-other">
                          已装·{ownerHero.name}
                        </span>
                      ) : null}
                    </div>
                    <div className="equip-item-bonus">
                      {formatBonusSummary(bonus)}
                    </div>
                  </div>

                  <div className="equip-item-actions">
                    {isEquippedHere ? (
                      <button
                        type="button"
                        className="btn-outline-danger equip-act-btn"
                        onClick={onUnequip}
                      >
                        卸下
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="btn-primary equip-act-btn"
                        onClick={() => onEquip(inst.uid)}
                      >
                        {ownerHero ? '换装' : '装备'}
                      </button>
                    )}

                    <button
                      type="button"
                      className="btn-secondary equip-act-btn"
                      disabled={!canEnhance}
                      title={
                        isMaxEnhance
                          ? `已达最高强化 +${maxLv}`
                          : silver < enhCost
                            ? `银两不足，还差 ${enhCost - silver} 两`
                            : `强化至 +${inst.level + 1}（加成再提升 10%）`
                      }
                      onClick={() => onEnhance(inst.uid)}
                    >
                      {isMaxEnhance
                        ? '已满级'
                        : silver < enhCost
                          ? `缺${enhCost - silver}两`
                          : `强化 ${enhCost}两`}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <div className="replace-modal-footer">
          <button
            type="button"
            className="btn-secondary full-width"
            onClick={onClose}
          >
            取消
          </button>
        </div>
      </div>
    </div>
  );
}

function ArmoryModal({
  state,
  config,
  equipDefMap,
  equipOwnerMap,
  heroMap,
  lastPull,
  onPullEquip,
  onClose,
}: {
  state: PlayerState;
  config: GameConfig;
  equipDefMap: ReadonlyMap<string, EquipDef>;
  equipOwnerMap: ReadonlyMap<number, string>;
  heroMap: ReadonlyMap<string, HeroDef>;
  lastPull: { equip: EquipInstance; def: EquipDef } | null;
  onPullEquip: () => void;
  onClose: () => void;
}) {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const gachaCost = armoryGachaCost(state.maxStage, config);
  const canAfford = state.silver >= gachaCost;
  const stepBonus = config.equipEnhanceStepBonus ?? 0.1;

  const sortedBag = useMemo(() => {
    return [...state.equipment]
      .map((inst) => ({ inst, def: equipDefMap.get(inst.defId) ?? null }))
      .filter((x): x is { inst: EquipInstance; def: EquipDef } => x.def !== null)
      .sort((a, b) => {
        if (a.def.quality !== b.def.quality) return b.def.quality - a.def.quality;
        if (a.inst.level !== b.inst.level) return b.inst.level - a.inst.level;
        return b.inst.uid - a.inst.uid;
      });
  }, [state.equipment, equipDefMap]);

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="军械库"
      onClick={onClose}
    >
      <div
        className="modal-card armory-modal-card"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="replace-modal-head">
          <div className="replace-modal-head-left">
            <span className="modal-seal">军械</span>
            <h2>梁山军械库</h2>
          </div>
          <button
            type="button"
            className="btn-icon"
            aria-label="关闭弹窗"
            onClick={onClose}
          >
            ×
          </button>
        </div>

        <p className="armory-desc">
          消耗银两锻造抽取兵器、护甲、坐骑三类装备。品质概率：凡品 55% · 良品 28% · 精品 12% · 宝品 4% · 传品 1%。装备可强化至 +10（每级加成 +10%）。
        </p>

        <div className="armory-action-box">
          <div className="equip-modal-topbar">
            <span className="muted-small">当前银两</span>
            <span className="equip-silver-pill">
              🪙 {state.silver.toLocaleString()} 两
            </span>
          </div>
          <button
            type="button"
            className="btn-gold full-width"
            disabled={!canAfford}
            onClick={onPullEquip}
          >
            {gachaCost.toLocaleString()} 银两 · 抽取装备
          </button>
          {!canAfford && (
            <div className="action-hint hint-lacking">
              银两不足，还差 {(gachaCost - state.silver).toLocaleString()} 两
            </div>
          )}
        </div>

        {lastPull && (
          <div className={`armory-result-card equip-border-q${lastPull.def.quality}`}>
            <span className="muted-small">最近获得</span>
            <div className="armory-result-main">
              <span className={`equip-q-badge equip-q${lastPull.def.quality}`}>
                {lastPull.def.qualityName}
              </span>
              <strong className={`equip-text-q${lastPull.def.quality}`}>
                {lastPull.def.name}
              </strong>
              <span className="faction-mini">
                {SLOT_LABELS[lastPull.def.slot].name}
              </span>
            </div>
            <div className="equip-item-bonus">
              {formatBonusSummary(
                equipInstanceBonus(lastPull.equip, DEFAULT_EQUIPMENT, stepBonus),
              )}
            </div>
          </div>
        )}

        <div className="armory-bag-section">
          <div className="card-title-row">
            <h3>背包装备（{sortedBag.length} 件）</h3>
            <span className="muted-small">点好汉详情可穿戴/强化</span>
          </div>
          {sortedBag.length === 0 ? (
            <div className="muted-small">背包空空如也，快抽取一件神兵吧！</div>
          ) : (
            <div className="armory-bag-list">
              {sortedBag.map(({ inst, def }) => {
                const ownerId = equipOwnerMap.get(inst.uid);
                const ownerHero = ownerId ? heroMap.get(ownerId) : null;
                return (
                  <div key={inst.uid} className="armory-bag-row">
                    <div className="armory-bag-left">
                      <span className={`equip-q-badge equip-q${def.quality}`}>
                        {def.qualityName}
                      </span>
                      <strong className={`equip-text-q${def.quality}`}>
                        {def.name}
                      </strong>
                      <span className="equip-lv-tag">+{inst.level}</span>
                    </div>
                    <div className="armory-bag-right">
                      <span className="muted-small">
                        {SLOT_LABELS[def.slot].name}
                      </span>
                      {ownerHero && (
                        <span className="equip-worn-tag equip-worn-other">
                          {ownerHero.name}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="replace-modal-footer">
          <button
            type="button"
            className="btn-secondary full-width"
            onClick={onClose}
          >
            关闭
          </button>
        </div>
      </div>
    </div>
  );
}

export default function HeroesTab({
  state,
  config,
  heroes,
  onLevelUp,
  onLevelUpBatch,
  onResetHero,
  onAutoEquipHero,
  onStarUp,
  onAscendHero,
  onEquipItem,
  onUnequipItem,
  onEnhanceEquip,
  onGachaEquip,
  onToggleLineup,
  onReplaceLineup,
}: HeroesTabProps) {
  const [selectedHeroId, setSelectedHeroId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [showStarUpModal, setShowStarUpModal] = useState(false);
  const [showAscendModal, setShowAscendModal] = useState(false);
  const [showReplaceModal, setShowReplaceModal] = useState(false);
  const [confirmingResetHero, setConfirmingResetHero] = useState(false);
  const [activeEquipSlot, setActiveEquipSlot] = useState<EquipSlot | null>(null);
  const [showArmoryModal, setShowArmoryModal] = useState(false);
  const [lastArmoryPull, setLastArmoryPull] = useState<{
    equip: EquipInstance;
    def: EquipDef;
  } | null>(null);
  const [toast, setToast] = useState<{
    id: number;
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => {
      setToast((cur) => (cur?.id === toast.id ? null : cur));
    }, 3200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const heroMap = useMemo(() => new Map(heroes.map((h) => [h.id, h])), [heroes]);
  const equipDefMap = useMemo(
    () => new Map(DEFAULT_EQUIPMENT.map((d) => [d.id, d])),
    [],
  );
  const equipInstMap = useMemo(
    () => new Map(state.equipment.map((e) => [e.uid, e])),
    [state.equipment],
  );
  const equipOwnerMap = useMemo(() => {
    const map = new Map<number, string>();
    for (const [heroId, entry] of Object.entries(state.roster)) {
      if (!entry.equip) continue;
      for (const slot of EQUIP_SLOTS) {
        const uid = entry.equip[slot];
        if (uid != null) map.set(uid, heroId);
      }
    }
    return map;
  }, [state.roster]);

  const stepBonus = config.equipEnhanceStepBonus ?? 0.1;

  const ownedList = useMemo(() => {
    return Object.entries(state.roster)
      .map(([id, entry]) => {
        const def = heroMap.get(id);
        if (!def) return null;
        const equipBonus = equipBonusOf(
          entry.equip,
          state.equipment,
          DEFAULT_EQUIPMENT,
          stepBonus,
        );
        const stats = heroFinalStats(
          def,
          {
            level: entry.level,
            star: entry.star,
            ascend: entry.ascend ?? 0,
            equipBonus,
          },
          config,
        );
        const power = calcPower(stats, config);
        return {
          def,
          entry,
          equipBonus,
          stats,
          power,
          inLineup: state.lineup.includes(id),
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null)
      .sort((a, b) => {
        const rA = a.def.rarity === 'SSR' ? 2 : 1;
        const rB = b.def.rarity === 'SSR' ? 2 : 1;
        if (rA !== rB) return rB - rA;
        if (a.power !== b.power) return b.power - a.power;
        return a.def.id.localeCompare(b.def.id);
      });
  }, [state.roster, state.lineup, state.equipment, heroMap, config, stepBonus]);

  const bondInfo = useMemo(
    () => getLineupBonds(state, config, heroes),
    [state, config, heroes],
  );

  const selectedItem = selectedHeroId
    ? ownedList.find((item) => item.def.id === selectedHeroId) ?? null
    : null;

  const pushToast = (type: 'ok' | 'err', text: string) => {
    setToast({ id: Date.now() + Math.random(), type, text });
  };

  const handleArmoryPull = () => {
    const res = onGachaEquip();
    if (res.ok && res.equip && res.equipDef) {
      setLastArmoryPull({ equip: res.equip, def: res.equipDef });
      pushToast('ok', `军械库获得 ${res.equipDef.qualityName}·${res.equipDef.name}！`);
    } else {
      pushToast('err', res.error ?? '抽取失败');
    }
  };

  const toastEl = toast ? (
    <div
      key={toast.id}
      className={`top-toast ${toast.type === 'ok' ? 'top-toast-ok' : 'top-toast-err'}`}
      role={toast.type === 'ok' ? 'status' : 'alert'}
      onClick={() => setToast(null)}
    >
      {toast.text}
    </div>
  ) : null;

  const armoryModalEl = showArmoryModal ? (
    <ArmoryModal
      state={state}
      config={config}
      equipDefMap={equipDefMap}
      equipOwnerMap={equipOwnerMap}
      heroMap={heroMap}
      lastPull={lastArmoryPull}
      onPullEquip={handleArmoryPull}
      onClose={() => setShowArmoryModal(false)}
    />
  ) : null;

  if (selectedItem) {
    const { def, entry, equipBonus, stats, power, inLineup } = selectedItem;
    const curAscend = entry.ascend ?? 0;
    const curCap = levelCapFor(curAscend, config);
    const isMaxGlobalLevel = entry.level >= config.levelCap;
    const isAtTierCap = entry.level >= curCap;
    const lvCost = levelUpCost(entry.level);
    const canLvUp = !isAtTierCap && state.silver >= lvCost;

    const ascendCost = ascendCostOf(curAscend, config);
    const isMaxAscend = curAscend >= config.ascendMax || ascendCost === null;
    const nextAscend = isMaxAscend ? curAscend : curAscend + 1;
    const reqAscendLv = ascendRequiredLevel(curAscend, config);
    const curAscendPct = Math.round((Math.pow(1 + config.ascendBonus, curAscend) - 1) * 100);
    const nextAscendPct = Math.round((Math.pow(1 + config.ascendBonus, nextAscend) - 1) * 100);
    const nextCap = levelCapFor(nextAscend, config);
    const invested = calcHeroInvestedResources(entry, config);
    const canResetHero = entry.level > 1 || curAscend > 0;

    let ascendReason = '';
    if (isMaxAscend) {
      ascendReason = '已达最高阶';
    } else if (entry.level < reqAscendLv) {
      ascendReason = `需等级 Lv.${reqAscendLv}`;
    } else if (state.tokens < ascendCost.tokens) {
      ascendReason = `军令不足，还差 ${ascendCost.tokens - state.tokens}`;
    } else if (state.silver < ascendCost.silver) {
      ascendReason = `银两不足，还差 ${(ascendCost.silver - state.silver).toLocaleString()}`;
    }
    const canAscend = !isMaxAscend && ascendReason === '';

    const starPreview = buildStarUpPreview(
      def,
      entry,
      state.silver,
      config,
      equipBonus,
    );
    const { isMaxStar, canPromote } = starPreview;
    const starBtnLabel = formatStarUpButtonLabel(starPreview);

    let starHint = '';
    if (isMaxStar) {
      starHint = `已达最高星级（${config.starMax}★），星宿归位圆满`;
    } else if (canPromote) {
      starHint = '满足排座次升星条件，点击预览收益并确认！';
    } else {
      starHint = `${starPreview.missingReasons.join(' / ')}（点击可预览收益）`;
    }

    const lineupFull = !inLineup && state.lineup.length >= MAX_LINEUP_SIZE;
    const detailAura = heroAuraProps(def.id, entry.star, config);
    const isDetailHolo = isHoloStar(entry.star, config);

    return (
      <>
        {toastEl}
        <section className="tab-panel hero-detail-panel">
          <div className="detail-top-row">
            <button
              type="button"
              className="btn-secondary"
              onClick={() => {
                setSelectedHeroId(null);
                setFeedback(null);
                setShowStarUpModal(false);
                setShowAscendModal(false);
                setShowReplaceModal(false);
                setConfirmingResetHero(false);
                setActiveEquipSlot(null);
              }}
            >
              ← 返回好汉名册
            </button>
            <div className="detail-top-pills">
              <span className="token-pill">🎖️ 军令 {state.tokens}</span>
              <span className="muted-small">
                出战：{state.lineup.length} / {MAX_LINEUP_SIZE}
              </span>
            </div>
          </div>

          <div
            className={`paper-card detail-hero-card rarity-border-${def.rarity} ${
              isDetailHolo ? 'holo-card' : ''
            }`}
          >
            <div className="detail-header">
              <HeroPortrait
                heroId={def.id}
                name={def.name}
                nickname={def.nickname}
                starName={def.starName}
                star={entry.star}
                config={config}
                rarity={def.rarity}
                variant="detail"
                liveMotion
                motionSeed={def.id}
              />
              <div className="detail-header-info">
                <div>
                  <div className="detail-badges">
                    <span className={`rarity-tag rarity-${def.rarity}`}>
                      {def.rarity === 'SSR' ? '天罡 SSR' : '地煞 SR'}
                    </span>
                    <span className="faction-tag">{def.faction}</span>
                    <span className="role-tag">{def.role}</span>
                    <span className={`ascend-tag ${curAscend > 0 ? 'ascend-tag-lit' : ''}`}>
                      {formatAscendLabel(curAscend)}
                    </span>
                  </div>
                  <h2 className="detail-name">
                    <span className="hero-nickname">{def.nickname}</span> · {def.name}
                  </h2>
                  <div className="detail-star-name">
                    {def.starName} ｜{' '}
                    <span
                      className={starTextAuraClass(detailAura)}
                      style={
                        detailAura && detailAura.tier >= 4
                          ? detailAura.style
                          : undefined
                      }
                    >
                      {renderStars(entry.star, config.starMax)}
                    </span>
                    <span className="star-realm-chip">
                      {getStarRealmMeta(entry.star, config.starMax).name}
                    </span>
                  </div>
                </div>
                <div className="detail-power-box">
                  <div className="detail-power-meta">
                    <span className="muted-small">单人战力</span>
                    <strong className="detail-power-val">{power.toLocaleString()}</strong>
                  </div>
                  <span className="lv-pill">
                    Lv.{entry.level} / {curCap}
                  </span>
                </div>
              </div>
            </div>

            {/* 四维 */}
            <div className="stats-grid">
              <div className="stat-cell">
                <span className="stat-label">⚔️ 攻击 ATK</span>
                <strong>{stats.atk}</strong>
              </div>
              <div className="stat-cell">
                <span className="stat-label">❤️ 生命 HP</span>
                <strong>{stats.hp}</strong>
              </div>
              <div className="stat-cell">
                <span className="stat-label">🛡️ 防御 DEF</span>
                <strong>{stats.def}</strong>
              </div>
              <div className="stat-cell">
                <span className="stat-label">💨 速度 SPD</span>
                <strong>{stats.spd}</strong>
              </div>
            </div>

            {/* 技能 */}
            <div className="skill-box">
              <div className="skill-head">
                <strong>大招：【{def.skill.name}】</strong>
                <span className="skill-type-pill">{def.skill.type}</span>
              </div>
              <p className="skill-desc">{describeSkill(def.skill)}</p>
            </div>

            {/* 装备区（3 槽位 + 一键穿装） */}
            <div className="equip-section">
              <div className="equip-section-head">
                <strong>好汉装备</strong>
                <div className="equip-head-right">
                  <span className="muted-small">
                    {equipBonus.atk > 0 ||
                    equipBonus.hp > 0 ||
                    equipBonus.def > 0 ||
                    equipBonus.spd > 0
                      ? formatBonusSummary(equipBonus)
                      : '点击槽位穿戴或强化'}
                  </span>
                  <button
                    type="button"
                    className="btn-secondary mini-action-btn"
                    onClick={() => {
                      const res = onAutoEquipHero(def.id);
                      if (res.ok) {
                        const text = `为 ${def.name} 一键穿戴 ${res.equippedCount} 件最优装备！`;
                        pushToast('ok', text);
                        setFeedback({ type: 'ok', text });
                      } else {
                        pushToast('err', res.error ?? '暂无更优闲置装备');
                      }
                    }}
                  >
                    ✨ 一键穿装
                  </button>
                </div>
              </div>
              <div className="equip-slot-grid">
                {EQUIP_SLOTS.map((slot) => {
                  const uid = entry.equip?.[slot] ?? null;
                  const inst = uid != null ? equipInstMap.get(uid) ?? null : null;
                  const equipDef = inst ? equipDefMap.get(inst.defId) ?? null : null;
                  const bonus =
                    inst && equipDef
                      ? equipInstanceBonus(inst, DEFAULT_EQUIPMENT, stepBonus)
                      : null;
                  const slotMeta = SLOT_LABELS[slot];

                  return (
                    <button
                      key={slot}
                      type="button"
                      className={`equip-slot-card ${
                        equipDef
                          ? `equip-slot-filled equip-border-q${equipDef.quality}`
                          : 'equip-slot-empty'
                      }`}
                      onClick={() => setActiveEquipSlot(slot)}
                    >
                      <div className="equip-slot-top">
                        <span className="equip-slot-label">
                          {slotMeta.icon} {slotMeta.name}
                        </span>
                        {inst && (
                          <span className="equip-lv-tag">+{inst.level}</span>
                        )}
                      </div>
                      {equipDef && bonus ? (
                        <>
                          <div className={`equip-slot-name equip-text-q${equipDef.quality}`}>
                            {equipDef.name}
                          </div>
                          <div className="equip-slot-meta">
                            <span className={`equip-q-dot equip-q${equipDef.quality}`}>
                              {equipDef.qualityName}
                            </span>
                            <span className="equip-slot-bonus">
                              {formatBonusSummary(bonus)}
                            </span>
                          </div>
                        </>
                      ) : (
                        <div className="equip-slot-none">未装备</div>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 升阶区 */}
            <div className="ascend-section">
              <div className="ascend-section-head">
                <div className="ascend-title-wrap">
                  <strong>好汉升阶</strong>
                  <span className={`ascend-tag ${curAscend > 0 ? 'ascend-tag-lit' : ''}`}>
                    {formatAscendLabel(curAscend)}
                  </span>
                </div>
                <span className="muted-small">持有军令：{state.tokens}</span>
              </div>

              {isMaxAscend || !ascendCost ? (
                <div className="muted-small">
                  已达最高阶（{formatAscendLabel(config.ascendMax)}），当前四维 +{curAscendPct}%，等级上限 Lv.{curCap}。
                </div>
              ) : (
                <>
                  <div className="ascend-effect-row">
                    <span>
                      下一阶（{formatAscendLabel(nextAscend)}）：四维{' '}
                      <strong>
                        +{curAscendPct}% → +{nextAscendPct}%
                      </strong>
                    </span>
                    <span>
                      等级上限 <strong>Lv.{curCap} → Lv.{nextCap}</strong>
                    </span>
                  </div>
                  <div className="ascend-trait-banner">
                    ⚡ 突破解锁：{ascendTraitHint(nextAscend)}
                  </div>

                  <div className="ascend-req-grid">
                    <span
                      className={`ascend-req-chip ${
                        entry.level >= reqAscendLv ? 'req-ok' : 'req-lack'
                      }`}
                    >
                      需 Lv.{reqAscendLv}（当前 Lv.{entry.level}）
                    </span>
                    <span
                      className={`ascend-req-chip ${
                        state.tokens >= ascendCost.tokens ? 'req-ok' : 'req-lack'
                      }`}
                    >
                      军令 {state.tokens}/{ascendCost.tokens}
                      {state.tokens < ascendCost.tokens
                        ? `（差${ascendCost.tokens - state.tokens}）`
                        : ''}
                    </span>
                    <span
                      className={`ascend-req-chip ${
                        state.silver >= ascendCost.silver ? 'req-ok' : 'req-lack'
                      }`}
                    >
                      银两 {ascendCost.silver.toLocaleString()}
                      {state.silver < ascendCost.silver
                        ? `（差${(ascendCost.silver - state.silver).toLocaleString()}）`
                        : ''}
                    </span>
                  </div>

                  <button
                    type="button"
                    className={`${canAscend ? 'btn-gold' : 'btn-secondary'} full-width`}
                    disabled={!canAscend}
                    onClick={() => setShowAscendModal(true)}
                  >
                    {canAscend
                      ? `升阶至${formatAscendLabel(nextAscend)} · ${ascendCost.silver.toLocaleString()}两 / ${ascendCost.tokens}军令`
                      : `升阶（${ascendReason}）`}
                  </button>
                  {!canAscend && (
                    <div className="action-hint hint-lacking">{ascendReason}</div>
                  )}
                </>
              )}
            </div>

            {/* 持有同名碎片 */}
            <div className="dup-bar">
              <span>持有同名碎片（升星材料）：</span>
              <strong>{entry.duplicates}</strong>
            </div>

            {feedback && (
              <div
                className={`feedback-banner ${
                  feedback.type === 'ok' ? 'feedback-ok' : 'feedback-err'
                }`}
              >
                {feedback.text}
              </div>
            )}

            {/* 操作按钮（支持 升级×1 / 升5级 / 一键升满 + 免费归元重生） */}
            <div className="detail-actions">
              <div className="action-block">
                <div className="batch-lv-row">
                  <button
                    type="button"
                    className="btn-primary batch-lv-btn"
                    disabled={!canLvUp}
                    onClick={() => {
                      const res = onLevelUp(def.id);
                      setFeedback(
                        res.ok
                          ? { type: 'ok', text: `${def.name} 升至 Lv.${entry.level + 1}！` }
                          : { type: 'err', text: res.error ?? '升级失败' },
                      );
                    }}
                  >
                    {isMaxGlobalLevel
                      ? '已满级'
                      : isAtTierCap
                        ? `阶上限 Lv.${curCap}`
                        : `升1级 (${lvCost}两)`}
                  </button>
                  <button
                    type="button"
                    className="btn-secondary batch-lv-btn"
                    disabled={!canLvUp}
                    onClick={() => {
                      const res = onLevelUpBatch(def.id, 5);
                      setFeedback(
                        res.ok
                          ? {
                              type: 'ok',
                              text: `${def.name} 连升 ${res.levelsGained} 级（共耗 ${res.totalCost.toLocaleString()} 两）！`,
                            }
                          : { type: 'err', text: res.error ?? '无法批量升级' },
                      );
                    }}
                  >
                    升5级
                  </button>
                  <button
                    type="button"
                    className="btn-gold batch-lv-btn"
                    disabled={!canLvUp}
                    onClick={() => {
                      const res = onLevelUpBatch(def.id, 'max');
                      setFeedback(
                        res.ok
                          ? {
                              type: 'ok',
                              text: `${def.name} 一键连升 ${res.levelsGained} 级（共耗 ${res.totalCost.toLocaleString()} 两）！`,
                            }
                          : { type: 'err', text: res.error ?? '无法一键升级' },
                      );
                    }}
                  >
                    升至上限
                  </button>
                </div>
                {isAtTierCap && !isMaxGlobalLevel && (
                  <div className="action-hint hint-lacking">
                    已达当前阶等级上限（Lv.{curCap}），升阶后可继续升级
                  </div>
                )}
                {!isAtTierCap && state.silver < lvCost && (
                  <div className="action-hint">
                    银两不足（还差 {lvCost - state.silver} 两）
                  </div>
                )}
              </div>

              {canResetHero && (
                <div className="action-block">
                  {!confirmingResetHero ? (
                    <button
                      type="button"
                      className="btn-secondary full-width"
                      onClick={() => setConfirmingResetHero(true)}
                    >
                      ♻️ 免费归元重生（100% 返还 {invested.silver.toLocaleString()} 两
                      {invested.tokens > 0 ? ` + ${invested.tokens} 军令` : ''}）
                    </button>
                  ) : (
                    <div className="reset-hero-confirm-box">
                      <div className="muted-small">
                        将 {def.name} 退回 Lv.1 · 0阶，100% 返还{' '}
                        <strong>{invested.silver.toLocaleString()} 两</strong>
                        {invested.tokens > 0 ? ` 与 ${invested.tokens} 军令` : ''}（保留星级与装备）？
                      </div>
                      <div className="batch-lv-row">
                        <button
                          type="button"
                          className="btn-primary batch-lv-btn"
                          onClick={() => {
                            const res = onResetHero(def.id);
                            setConfirmingResetHero(false);
                            if (res.ok) {
                              const text = `${def.name} 免费归元成功！返还 ${res.refundSilver.toLocaleString()} 两${
                                res.refundTokens > 0 ? `、军令 ${res.refundTokens}` : ''
                              }`;
                              pushToast('ok', text);
                              setFeedback({ type: 'ok', text });
                            } else {
                              pushToast('err', res.error ?? '归元失败');
                            }
                          }}
                        >
                          确认免费归元
                        </button>
                        <button
                          type="button"
                          className="btn-secondary batch-lv-btn"
                          onClick={() => setConfirmingResetHero(false)}
                        >
                          取消
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="action-block">
                <button
                  type="button"
                  className={`${
                    isMaxStar
                      ? 'btn-star-maxed'
                      : canPromote
                        ? 'btn-gold'
                        : 'btn-star-insufficient'
                  } full-width`}
                  disabled={isMaxStar}
                  onClick={() => {
                    if (isMaxStar) return;
                    setShowStarUpModal(true);
                  }}
                >
                  {starBtnLabel}
                </button>
                <div
                  className={`action-hint ${
                    canPromote
                      ? 'hint-ready'
                      : !isMaxStar
                        ? 'hint-lacking'
                        : ''
                  }`}
                >
                  {starHint}
                </div>
              </div>

              <div className="action-block">
                {lineupFull ? (
                  <>
                    <button
                      type="button"
                      className="btn-primary full-width"
                      onClick={() => setShowReplaceModal(true)}
                    >
                      替换上阵
                    </button>
                    <div className="action-hint">
                      阵容已满（{state.lineup.length}/{MAX_LINEUP_SIZE}），点击选择一位场上好汉替换并互换等级
                    </div>
                  </>
                ) : (
                  <button
                    type="button"
                    className={`${inLineup ? 'btn-outline-danger' : 'btn-secondary'} full-width`}
                    onClick={() => {
                      const res = onToggleLineup(def.id);
                      if (res.ok) {
                        setFeedback({
                          type: 'ok',
                          text: inLineup ? `${def.name} 已下阵休整` : `${def.name} 已披挂上阵！`,
                        });
                      } else {
                        setFeedback({
                          type: 'err',
                          text: res.error ?? '上阵失败',
                        });
                      }
                    }}
                  >
                    {inLineup ? '下阵' : '上阵'}
                  </button>
                )}
              </div>
            </div>
          </div>

          {showAscendModal && ascendCost && !isMaxAscend && (
            <AscendConfirmModal
              hero={def}
              curAscend={curAscend}
              curCap={curCap}
              nextCap={nextCap}
              curBonusPct={curAscendPct}
              nextBonusPct={nextAscendPct}
              silverCost={ascendCost.silver}
              tokenCost={ascendCost.tokens}
              silverOwned={state.silver}
              tokensOwned={state.tokens}
              onConfirm={() => {
                const res = onAscendHero(def.id);
                setShowAscendModal(false);
                if (res.ok) {
                  const text = `${def.name} 突破成功，晋升${formatAscendLabel(nextAscend)}（等级上限 Lv.${nextCap}）！`;
                  pushToast('ok', text);
                  setFeedback({ type: 'ok', text });
                } else {
                  const text = res.error ?? '升阶失败';
                  pushToast('err', text);
                  setFeedback({ type: 'err', text });
                }
              }}
              onClose={() => setShowAscendModal(false)}
            />
          )}

          {activeEquipSlot && (
            <EquipSlotModal
              hero={def}
              slot={activeEquipSlot}
              currentUid={entry.equip?.[activeEquipSlot] ?? null}
              equipment={state.equipment}
              equipDefMap={equipDefMap}
              equipOwnerMap={equipOwnerMap}
              heroMap={heroMap}
              silver={state.silver}
              config={config}
              onEquip={(uid) => {
                const res = onEquipItem(def.id, uid);
                if (res.ok) {
                  const inst = equipInstMap.get(uid);
                  const equipDef = inst ? equipDefMap.get(inst.defId) : null;
                  const prevHero =
                    res.previousOwnerId && res.previousOwnerId !== def.id
                      ? heroMap.get(res.previousOwnerId)
                      : null;
                  const text = equipDef
                    ? `${def.name} 装备了 ${equipDef.name}${prevHero ? `（已从${prevHero.name}卸下）` : ''}`
                    : `${def.name} 已更换装备`;
                  pushToast('ok', text);
                  setFeedback({ type: 'ok', text });
                  setActiveEquipSlot(null);
                } else {
                  pushToast('err', res.error ?? '装备失败');
                }
              }}
              onUnequip={() => {
                const res = onUnequipItem(def.id, activeEquipSlot);
                if (res.ok) {
                  const text = `${def.name} 已卸下${SLOT_LABELS[activeEquipSlot].name}`;
                  pushToast('ok', text);
                  setFeedback({ type: 'ok', text });
                  setActiveEquipSlot(null);
                } else {
                  pushToast('err', res.error ?? '卸下失败');
                }
              }}
              onEnhance={(uid) => {
                const inst = equipInstMap.get(uid);
                const equipDef = inst ? equipDefMap.get(inst.defId) : null;
                const res = onEnhanceEquip(uid);
                if (res.ok) {
                  const nextLv = (inst?.level ?? 0) + 1;
                  const text = `${equipDef?.name ?? '装备'} 强化至 +${nextLv}（消耗 ${res.cost} 两）`;
                  pushToast('ok', text);
                  setFeedback({ type: 'ok', text });
                } else {
                  pushToast('err', res.error ?? '强化失败');
                }
              }}
              onOpenArmory={() => setShowArmoryModal(true)}
              onClose={() => setActiveEquipSlot(null)}
            />
          )}

          {showReplaceModal && (
            <ReplaceLineupModal
              inHero={def}
              lineup={state.lineup}
              roster={state.roster}
              equipment={state.equipment}
              heroMap={heroMap}
              config={config}
              onSelectReplace={(outHero) => {
                const res = onReplaceLineup(def.id, outHero.id);
                setShowReplaceModal(false);
                if (res.ok) {
                  const inheritedLv =
                    res.swappedLevels?.inLevel ?? state.roster[outHero.id]?.level ?? entry.level;
                  const text = `${def.name} 替换 ${outHero.name} 上阵，继承 Lv.${inheritedLv}`;
                  pushToast('ok', text);
                  setFeedback({ type: 'ok', text });
                } else {
                  const text = res.error ?? '替换上阵失败';
                  pushToast('err', text);
                  setFeedback({ type: 'err', text });
                }
              }}
              onClose={() => setShowReplaceModal(false)}
            />
          )}

          {showStarUpModal && (
            <StarUpModal
              hero={def}
              entry={entry}
              silver={state.silver}
              config={config}
              equipBonus={equipBonus}
              onConfirmStarUp={(heroId, targetStar, powerDelta) => {
                const res = onStarUp(heroId);
                setFeedback(
                  res.ok
                    ? {
                        type: 'ok',
                        text: formatStarUpSuccessBanner(
                          def.name,
                          targetStar,
                          powerDelta,
                        ),
                      }
                    : { type: 'err', text: res.error ?? '升星失败' },
                );
                return res;
              }}
              onClose={() => setShowStarUpModal(false)}
            />
          )}
        </section>
        {armoryModalEl}
      </>
    );
  }

  return (
    <>
      {toastEl}
      <section className="tab-panel heroes-panel">
        <div className="paper-card roster-summary">
          <div className="card-title-row">
            <h2>聚义名册（{ownedList.length} 位）</h2>
            <div className="roster-summary-right">
              <span className="token-pill">🎖️ 军令 {state.tokens}</span>
              <span className="lineup-count-pill">
                已上阵 {state.lineup.length} / {MAX_LINEUP_SIZE}
              </span>
              <button
                type="button"
                className="btn-gold armory-trigger-btn"
                onClick={() => setShowArmoryModal(true)}
              >
                ⚔️ 军械库
              </button>
            </div>
          </div>
          <div className="bond-row">
            {bondInfo.details.length > 0 ? (
              bondInfo.details.map((b) => (
                <span key={b.faction} className="bond-tag">
                  {b.faction}×{b.count} 全属性+{Math.round(b.bonus * 100)}%
                </span>
              ))
            ) : (
              <span className="muted-small">点击任意好汉查看详情、升级、升阶、装备与调整上阵</span>
            )}
          </div>
        </div>

        <div className="hero-list">
          {ownedList.map(({ def, entry, power, inLineup }, idx) => {
            const cardAura = heroAuraProps(def.id, entry.star, config);
            const isCardHolo = isHoloStar(entry.star, config);
            const curAscend = entry.ascend ?? 0;
            return (
              <button
                key={def.id}
                type="button"
                className={`hero-card rarity-border-${def.rarity} ${
                  isCardHolo ? 'holo-card hero-card--holo' : ''
                }`}
                onClick={() => {
                  setSelectedHeroId(def.id);
                  setFeedback(null);
                  setShowStarUpModal(false);
                  setShowAscendModal(false);
                  setShowReplaceModal(false);
                  setActiveEquipSlot(null);
                }}
              >
                <div className="hero-card-left">
                  <HeroPortrait
                    heroId={def.id}
                    name={def.name}
                    nickname={def.nickname}
                    star={entry.star}
                    config={config}
                    rarity={def.rarity}
                    variant="thumb"
                    liveMotion={idx < MAX_ROSTER_AMBIENT_CARDS}
                    motionSeed={def.id}
                  />
                  <div className="hero-card-info">
                    <div className="hero-card-top">
                      <span className={`rarity-tag rarity-${def.rarity}`}>
                        {def.rarity}
                      </span>
                      <strong className="hero-card-name">{def.name}</strong>
                      <span className="hero-card-nick">{def.nickname}</span>
                      {curAscend > 0 && (
                        <span className="ascend-mini">{formatAscendLabel(curAscend)}</span>
                      )}
                      {isCardHolo && (
                        <span className="holo-seal holo-seal--tag">炫彩金卡</span>
                      )}
                      {inLineup && <span className="deployed-stamp">出战</span>}
                    </div>
                    <div className="hero-card-meta">
                      <span
                        className={starTextAuraClass(cardAura)}
                        style={
                          cardAura && cardAura.tier >= 4
                            ? cardAura.style
                            : undefined
                        }
                      >
                        {renderStars(entry.star, config.starMax)}
                      </span>
                      <span>Lv.{entry.level}</span>
                      <span className="faction-mini">{def.faction}</span>
                      {entry.duplicates > 0 && (
                        <span className="dup-mini">同名卡×{entry.duplicates}</span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="hero-card-right">
                  <span className="muted-small">战力</span>
                  <strong className="hero-card-power">{power.toLocaleString()}</strong>
                </div>
              </button>
            );
          })}
        </div>
      </section>
      {armoryModalEl}
    </>
  );
}
