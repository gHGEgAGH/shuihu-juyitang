import { useMemo, useState, type CSSProperties } from 'react';
import {
  calcPower,
  levelStats,
} from '../engine/progress.ts';
import type { GameConfig, HeroDef, Skill } from '../engine/types.ts';
import type { PlayerState } from '../state/gameState.ts';
import {
  getLineupBonds,
  levelUpCost,
  MAX_LINEUP_SIZE,
} from '../state/gameState.ts';
import { heroArtUrl } from './heroArt.ts';
import HeroAura from './HeroAura.tsx';
import { heroAuraProps, type HeroAuraPropsResult } from './heroAura.ts';
import { computeIdleFloatDelay } from './motion.ts';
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
  onStarUp: (heroId: string) => { ok: boolean; error?: string };
  onToggleLineup: (heroId: string) => { ok: boolean; error?: string };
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
  return '★'.repeat(star) + '☆'.repeat(Math.max(0, maxStar - star));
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
      } ${hasAura ? `hero-art-aura-s${aura.tier}` : ''}`}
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

export default function HeroesTab({
  state,
  config,
  heroes,
  onLevelUp,
  onStarUp,
  onToggleLineup,
}: HeroesTabProps) {
  const [selectedHeroId, setSelectedHeroId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [showStarUpModal, setShowStarUpModal] = useState(false);

  const heroMap = useMemo(() => new Map(heroes.map((h) => [h.id, h])), [heroes]);

  const ownedList = useMemo(() => {
    return Object.entries(state.roster)
      .map(([id, entry]) => {
        const def = heroMap.get(id);
        if (!def) return null;
        const stats = levelStats(def, entry.level, config, entry.star);
        const power = calcPower(stats, config);
        return {
          def,
          entry,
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
  }, [state.roster, state.lineup, heroMap, config]);

  const bondInfo = useMemo(
    () => getLineupBonds(state, config, heroes),
    [state, config, heroes],
  );

  const selectedItem = selectedHeroId
    ? ownedList.find((item) => item.def.id === selectedHeroId) ?? null
    : null;

  if (selectedItem) {
    const { def, entry, stats, power, inLineup } = selectedItem;
    const isMaxLevel = entry.level >= config.levelCap;
    const lvCost = levelUpCost(entry.level);
    const canLvUp = !isMaxLevel && state.silver >= lvCost;

    const starPreview = buildStarUpPreview(def, entry, state.silver, config);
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

    return (
      <section className="tab-panel hero-detail-panel">
        <div className="detail-top-row">
          <button
            type="button"
            className="btn-secondary"
            onClick={() => {
              setSelectedHeroId(null);
              setFeedback(null);
              setShowStarUpModal(false);
            }}
          >
            ← 返回好汉名册
          </button>
          <span className="muted-small">
            出战：{state.lineup.length} / {MAX_LINEUP_SIZE}
          </span>
        </div>

        <div className={`paper-card detail-hero-card rarity-border-${def.rarity}`}>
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
                </div>
              </div>
              <div className="detail-power-box">
                <div className="detail-power-meta">
                  <span className="muted-small">单人战力</span>
                  <strong className="detail-power-val">{power.toLocaleString()}</strong>
                </div>
                <span className="lv-pill">Lv.{entry.level} / {config.levelCap}</span>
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

          {/* 操作按钮 */}
          <div className="detail-actions">
            <div className="action-block">
              <button
                type="button"
                className="btn-primary full-width"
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
                {isMaxLevel ? '已达最高等级' : `升级 · 银两 ${lvCost}`}
              </button>
              {!isMaxLevel && state.silver < lvCost && (
                <div className="action-hint">
                  银两不足（还差 {lvCost - state.silver} 两）
                </div>
              )}
            </div>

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
                {inLineup ? '下阵' : lineupFull ? '上阵（阵容已满 5/5）' : '上阵'}
              </button>
              {lineupFull && (
                <div className="action-hint">
                  上阵人数已满（最多 {MAX_LINEUP_SIZE} 人），请先下阵一位好汉
                </div>
              )}
            </div>
          </div>
        </div>

        {showStarUpModal && (
          <StarUpModal
            hero={def}
            entry={entry}
            silver={state.silver}
            config={config}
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
    );
  }

  return (
    <section className="tab-panel heroes-panel">
      <div className="paper-card roster-summary">
        <div className="card-title-row">
          <h2>聚义名册（{ownedList.length} 位）</h2>
          <span className="lineup-count-pill">
            已上阵 {state.lineup.length} / {MAX_LINEUP_SIZE}
          </span>
        </div>
        <div className="bond-row">
          {bondInfo.details.length > 0 ? (
            bondInfo.details.map((b) => (
              <span key={b.faction} className="bond-tag">
                {b.faction}×{b.count} 全属性+{Math.round(b.bonus * 100)}%
              </span>
            ))
          ) : (
            <span className="muted-small">点击任意好汉查看详情、升级、升星与调整上阵</span>
          )}
        </div>
      </div>

      <div className="hero-list">
        {ownedList.map(({ def, entry, power, inLineup }, idx) => {
          const cardAura = heroAuraProps(def.id, entry.star, config);
          return (
            <button
              key={def.id}
              type="button"
              className={`hero-card rarity-border-${def.rarity}`}
              onClick={() => {
                setSelectedHeroId(def.id);
                setFeedback(null);
                setShowStarUpModal(false);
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
  );
}
