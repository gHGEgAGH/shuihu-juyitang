import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import type { GameConfig, HeroDef, Stats } from '../engine/types.ts';
import type { RosterHero } from '../state/gameState.ts';
import { heroArtUrl } from './heroArt.ts';
import HeroAura from './HeroAura.tsx';
import {
  getStarRealmTrack,
  heroAuraProps,
  heroAuraTier,
  heroAuraVars,
  isHoloStar,
  STAR_REALMS,
} from './heroAura.ts';
import { prefersReducedMotion, useAnimatedNumber } from './motion.ts';
import { sfx } from './sfx.ts';
import {
  buildStarUpPreview,
  formatStarMultiplier,
  getStarRankTier,
  MAX_STAR_STATUS_TEXT,
  STAR_UP_CEREMONY_DURATION_MS,
  STAR_UP_POWER_ROLL_MS,
  STAR_UP_STAMP_DELAY_MS,
  type StarRankTier,
} from './starUpMeta.ts';

interface StarUpModalProps {
  hero: HeroDef;
  entry: RosterHero;
  silver: number;
  config: GameConfig;
  equipBonus?: Partial<Stats>;
  onConfirmStarUp: (
    heroId: string,
    targetStar: number,
    powerDelta: number,
  ) => { ok: boolean; error?: string };
  onClose: () => void;
}

interface CeremonySnapshot {
  fromStar: number;
  toStar: number;
  beforePower: number;
  afterPower: number;
  powerDelta: number;
  tier: StarRankTier;
}

function ModalHeroPortrait({
  hero,
  size,
  className,
  style,
  isHolo = false,
  showHoloSeal = false,
}: {
  hero: HeroDef;
  size: 'preview' | 'ceremony';
  className?: string;
  style?: CSSProperties;
  isHolo?: boolean;
  showHoloSeal?: boolean;
}) {
  const src = heroArtUrl(hero.name);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const showImg = Boolean(src) && failedSrc !== src;
  const sealChar = hero.name.slice(0, 1) || '将';

  return (
    <div
      className={`starup-portrait starup-portrait-${size} hero-art-rarity-${hero.rarity}${
        isHolo ? ' holo-frame' : ''
      }${className ? ` ${className}` : ''}`}
      style={style}
    >
      {showImg ? (
        <img
          src={src}
          alt={`${hero.nickname}·${hero.name}`}
          className="hero-art-img"
          onError={() => setFailedSrc(src)}
        />
      ) : (
        <div
          className={`hero-art-fallback hero-art-fallback-${hero.rarity}`}
          aria-label={`${hero.nickname}·${hero.name}`}
        >
          <span className="hero-art-seal starup-portrait-seal">{sealChar}</span>
          <span className="hero-art-star">{hero.starName}</span>
        </div>
      )}
      {isHolo && showHoloSeal && (
        <span className="holo-seal holo-seal--corner">炫彩金卡</span>
      )}
    </div>
  );
}

function CeremonyView({
  hero,
  maxStar,
  snapshot,
  onSkip,
}: {
  hero: HeroDef;
  maxStar: number;
  snapshot: CeremonySnapshot;
  onSkip: () => void;
}) {
  const displayPower = useAnimatedNumber(
    snapshot.afterPower,
    STAR_UP_POWER_ROLL_MS,
    { startFrom: snapshot.beforePower },
  );

  const ceremonyTrack = getStarRealmTrack(snapshot.toStar, maxStar);
  const igniteDelayMs = Math.min(ceremonyTrack.slots.length - 1, 4) * 65 + 120;
  const stampDelayMs = Math.max(STAR_UP_STAMP_DELAY_MS, igniteDelayMs + 200);
  const auraConfig = { starMax: maxStar };
  const aura = heroAuraProps(hero.id, snapshot.toStar, auraConfig);
  const frameTier = aura?.tier ?? heroAuraTier(snapshot.toStar, auraConfig);
  const auraVars = aura?.style ?? heroAuraVars(hero.id);
  const isTargetHolo = isHoloStar(snapshot.toStar, auraConfig);

  return (
    <div
      className="modal-card starup-ceremony-card"
      role="button"
      tabIndex={0}
      aria-label="排座次升星演出，点击可跳过"
      onClick={(e) => {
        e.stopPropagation();
        onSkip();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape') {
          e.preventDefault();
          onSkip();
        }
      }}
    >
      <div className="starup-ceremony-top-tag">
        <span className="modal-seal">排座次</span>
        <span className="starup-seat-pill">{snapshot.tier.seatLabel}</span>
      </div>

      <div className="starup-ceremony-portrait-wrap">
        <HeroAura
          heroId={hero.id}
          star={snapshot.toStar}
          config={auraConfig}
          size="ceremony"
        />
        {frameTier === 6 || isTargetHolo ? (
          <div className="starup-frame-f6" style={auraVars}>
            <ModalHeroPortrait
              hero={hero}
              size="ceremony"
              isHolo={isTargetHolo}
              showHoloSeal={isTargetHolo}
            />
          </div>
        ) : (
          <ModalHeroPortrait
            hero={hero}
            size="ceremony"
            className={`starup-frame-f${frameTier}`}
            style={auraVars}
          />
        )}
        <div
          className="starup-seal-stamp"
          style={
            {
              '--stamp-delay': `${stampDelayMs}ms`,
            } as CSSProperties
          }
          aria-hidden="true"
        >
          {snapshot.tier.seal}
        </div>
      </div>

      <div className="starup-ceremony-stars" aria-label={`晋升至 ${snapshot.toStar} 星`}>
        {ceremonyTrack.slots.map((slot, idx) => {
          const isKept = slot <= snapshot.fromStar;
          const isIgnited = slot === snapshot.toStar;
          const stateClass = isKept
            ? 'starup-ceremony-star-kept'
            : isIgnited
              ? 'starup-ceremony-star-ignite'
              : 'starup-ceremony-star-empty';

          return (
            <span
              key={slot}
              className={`starup-ceremony-star ${stateClass}`}
              style={
                {
                  '--star-delay': `${Math.min(idx, 4) * 65}ms`,
                  '--ignite-delay': `${igniteDelayMs}ms`,
                } as CSSProperties
              }
            >
              {isKept || isIgnited ? ceremonyTrack.glyph : '☆'}
            </span>
          );
        })}
      </div>

      <div className="starup-ceremony-copy">
        <h2 className="starup-ceremony-headline">{snapshot.tier.headline}</h2>
        <p className="starup-ceremony-hero">
          <span className="hero-nickname">{hero.nickname}</span> · {hero.name}
          <span className="starup-ceremony-step">
            {' '}
            （{snapshot.fromStar}★ → {snapshot.toStar}★）
          </span>
        </p>
        <p className="starup-ceremony-flavor">{snapshot.tier.flavor}</p>
      </div>

      <div className="starup-ceremony-power">
        <span className="muted-small">单人战力</span>
        <strong className="starup-ceremony-power-val">
          {displayPower.toLocaleString()}
        </strong>
        {snapshot.powerDelta > 0 && (
          <span className="starup-power-delta-pill">
            +{snapshot.powerDelta.toLocaleString()}
          </span>
        )}
      </div>

      <div className="starup-skip-hint">点击任意位置可跳过演出</div>
    </div>
  );
}

export default function StarUpModal({
  hero,
  entry,
  silver,
  config,
  equipBonus,
  onConfirmStarUp,
  onClose,
}: StarUpModalProps) {
  const [phase, setPhase] = useState<'confirm' | 'ceremony'>('confirm');
  const [snapshot, setSnapshot] = useState<CeremonySnapshot | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const committedRef = useRef(false);
  const timerRef = useRef<number | null>(null);

  const preview = useMemo(
    () => buildStarUpPreview(hero, entry, silver, config, equipBonus),
    [hero, entry, silver, config, equipBonus],
  );

  const finishCeremony = useCallback(
    (snap: CeremonySnapshot) => {
      if (committedRef.current) return;
      committedRef.current = true;
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      onConfirmStarUp(hero.id, snap.toStar, snap.powerDelta);
      onClose();
    },
    [hero.id, onConfirmStarUp, onClose],
  );

  // 自动在演出结束后提交升星并关闭弹窗
  useEffect(() => {
    if (phase !== 'ceremony' || !snapshot) return;
    timerRef.current = window.setTimeout(() => {
      finishCeremony(snapshot);
    }, STAR_UP_CEREMONY_DURATION_MS);

    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [phase, snapshot, finishCeremony]);

  // Esc 快捷键：确认阶段关闭，演出阶段立即跳过并结算
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (phase === 'ceremony' && snapshot) {
        finishCeremony(snapshot);
      } else if (phase === 'confirm') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [phase, snapshot, finishCeremony, onClose]);

  const handleConfirmClick = () => {
    if (phase !== 'confirm' || committedRef.current) return;
    if (preview.isMaxStar || !preview.canPromote || preview.nextStar === null || preview.nextPower === null) {
      return;
    }

    const nextSnap: CeremonySnapshot = {
      fromStar: preview.currentStar,
      toStar: preview.nextStar,
      beforePower: preview.currentPower,
      afterPower: preview.nextPower,
      powerDelta: preview.powerDelta,
      tier: getStarRankTier(preview.nextStar),
    };

    if (prefersReducedMotion()) {
      committedRef.current = true;
      const res = onConfirmStarUp(hero.id, nextSnap.toStar, nextSnap.powerDelta);
      if (res.ok) {
        onClose();
      } else {
        committedRef.current = false;
        setSubmitError(res.error ?? '升星失败');
      }
      return;
    }

    setSubmitError(null);
    sfx.starUp();
    setSnapshot(nextSnap);
    setPhase('ceremony');
  };

  const handleBackdropClick = () => {
    if (phase === 'ceremony' && snapshot) {
      finishCeremony(snapshot);
      return;
    }
    if (phase === 'confirm') {
      onClose();
    }
  };

  const focusStar = preview.nextStar ?? preview.currentStar;
  const realmTrack = getStarRealmTrack(focusStar, preview.maxStar);

  return (
    <div
      className="modal-backdrop starup-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`${hero.name}排座次升星`}
      onClick={handleBackdropClick}
    >
      {phase === 'ceremony' && snapshot ? (
        <CeremonyView
          hero={hero}
          maxStar={preview.maxStar}
          snapshot={snapshot}
          onSkip={() => finishCeremony(snapshot)}
        />
      ) : (
        <div
          className={`modal-card starup-modal-card rarity-border-${hero.rarity}`}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="starup-modal-head">
            <div className="starup-modal-head-left">
              <span className="modal-seal">排座次</span>
              <h2>好汉升星确认</h2>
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

          {/* 好汉身份 + 星位进度 */}
          <div className="starup-hero-banner">
            <ModalHeroPortrait
              hero={hero}
              size="preview"
              isHolo={isHoloStar(entry.star, config)}
            />
            <div className="starup-hero-meta">
              <div className="detail-badges">
                <span className={`rarity-tag rarity-${hero.rarity}`}>
                  {hero.rarity === 'SSR' ? '天罡 SSR' : '地煞 SR'}
                </span>
                <span className="faction-tag">{hero.faction}</span>
                <span className="role-tag">Lv.{entry.level}</span>
              </div>
              <div className="starup-hero-name">
                <span className="hero-nickname">{hero.nickname}</span> · {hero.name}
              </div>
              <div className="starup-hero-starname">{hero.starName}</div>

              <div className="starup-star-track-row">
                <div
                  className="starup-star-slots"
                  aria-label={
                    preview.isMaxStar
                      ? `已满星 ${preview.maxStar} 星`
                      : `当前 ${preview.currentStar} 星，即将晋升 ${preview.nextStar} 星`
                  }
                >
                  {realmTrack.slots.map((slot) => {
                    const isFilled = slot <= preview.currentStar;
                    const isNext = !preview.isMaxStar && slot === preview.nextStar;
                    return (
                      <span
                        key={slot}
                        className={`starup-slot ${
                          isFilled
                            ? 'starup-slot-filled'
                            : isNext
                              ? 'starup-slot-next'
                              : 'starup-slot-empty'
                        }`}
                      >
                        {isFilled || isNext ? realmTrack.glyph : '☆'}
                      </span>
                    );
                  })}
                </div>
                <span className="starup-star-step-pill">
                  {preview.isMaxStar
                    ? `${preview.maxStar}★ 满星`
                    : `${preview.currentStar}★ → ${preview.nextStar}★`}
                </span>
              </div>
              {preview.maxStar > 6 && (
                <div className="starup-realm-stepper" aria-label="六大星境进度">
                  {STAR_REALMS.map((r) => {
                    const reached = preview.currentStar >= r.minStar;
                    const isCurrent = preview.currentRealm.tier === r.tier;
                    const isNextRealm = preview.crossesRealm && preview.nextRealm?.tier === r.tier;
                    return (
                      <span
                        key={r.tier}
                        className={`starup-realm-pill ${
                          isNextRealm
                            ? 'starup-realm-pill-next'
                            : isCurrent
                              ? 'starup-realm-pill-cur'
                              : reached
                                ? 'starup-realm-pill-done'
                                : ''
                        }`}
                        title={`${r.name}（${r.minStar === r.maxStar ? `${r.minStar}★` : `${r.minStar}~${r.maxStar}★`}）：${r.perkSummary}`}
                      >
                        {r.shortName}
                      </span>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {preview.isMaxStar ? (
            <div className="starup-maxed-box">
              <div className="starup-maxed-title">
                <span className="starup-maxed-seal">正位</span>
                <strong>{MAX_STAR_STATUS_TEXT}</strong>
              </div>
              <p className="muted-text">
                {hero.name}已臻 {preview.maxStar}★ 圆满之境，当前星级倍率{' '}
                <strong>{formatStarMultiplier(preview.currentMult)}</strong>
                （每星 ×{preview.starMultPerStep}），单人战力{' '}
                <strong>{preview.currentPower.toLocaleString()}</strong>。
              </p>
            </div>
          ) : (
            <>
              {/* 收益预览 */}
              <div className="starup-section starup-gain-box">
                <div className="starup-section-head">
                  <span className="starup-section-title">收益预览</span>
                  <span className="starup-mult-badge">
                    星级倍率 {formatStarMultiplier(preview.currentMult)} →{' '}
                    {formatStarMultiplier(preview.nextMult!)}（×
                    {preview.starMultPerStep}/星）
                  </span>
                </div>

                  <div className="starup-power-preview">
                    <span className="starup-power-label">单人战力</span>
                    <div className="starup-power-numbers">
                      <span className="starup-power-before">
                        {preview.currentPower.toLocaleString()}
                      </span>
                      <span className="starup-arrow" aria-hidden="true">
                        →
                      </span>
                      <strong className="starup-power-after">
                        {preview.nextPower!.toLocaleString()}
                      </strong>
                      <span className="starup-power-delta-pill">
                        +{preview.powerDelta.toLocaleString()}
                      </span>
                    </div>
                  </div>
                  {preview.crossesRealm && preview.nextRealm && (
                    <div className="starup-realm-break-banner">
                      ✨ 破境解锁【{preview.nextRealm.name} · {preview.nextRealm.shortName}】：
                      {preview.nextRealm.perkSummary}
                    </div>
                  )}

                {preview.nextStats && (
                  <div className="starup-stats-preview">
                    <div className="starup-stat-item">
                      <span>攻</span>
                      <strong>
                        {preview.currentStats.atk}→{preview.nextStats.atk}
                      </strong>
                      <em>+{preview.nextStats.atk - preview.currentStats.atk}</em>
                    </div>
                    <div className="starup-stat-item">
                      <span>血</span>
                      <strong>
                        {preview.currentStats.hp}→{preview.nextStats.hp}
                      </strong>
                      <em>+{preview.nextStats.hp - preview.currentStats.hp}</em>
                    </div>
                    <div className="starup-stat-item">
                      <span>防</span>
                      <strong>
                        {preview.currentStats.def}→{preview.nextStats.def}
                      </strong>
                      <em>+{preview.nextStats.def - preview.currentStats.def}</em>
                    </div>
                    <div className="starup-stat-item">
                      <span>速</span>
                      <strong>
                        {preview.currentStats.spd}→{preview.nextStats.spd}
                      </strong>
                      <em>+{preview.nextStats.spd - preview.currentStats.spd}</em>
                    </div>
                  </div>
                )}
              </div>

              {/* 消耗清单 */}
              <div className="starup-section starup-cost-box">
                <div className="starup-section-head">
                  <span className="starup-section-title">消耗清单</span>
                  <span className="muted-small">现有 / 所需</span>
                </div>

                <div className="starup-cost-list">
                  <div
                    className={`starup-cost-row ${
                      preview.dupMissing > 0
                        ? 'starup-cost-lacking'
                        : 'starup-cost-ready'
                    }`}
                  >
                    <span className="starup-cost-name">同名碎片</span>
                    <span className="starup-cost-val">
                      <strong>
                        {preview.dupOwned} / {preview.dupRequired}
                      </strong>
                      {preview.dupMissing > 0 ? (
                        <em className="starup-cost-lack-tag">
                          差 {preview.dupMissing}
                        </em>
                      ) : (
                        <em className="starup-cost-ok-tag">充足</em>
                      )}
                    </span>
                  </div>

                  <div
                    className={`starup-cost-row ${
                      preview.silverMissing > 0
                        ? 'starup-cost-lacking'
                        : 'starup-cost-ready'
                    }`}
                  >
                    <span className="starup-cost-name">🪙 银两</span>
                    <span className="starup-cost-val">
                      <strong>
                        {preview.silverOwned.toLocaleString()} /{' '}
                        {preview.silverRequired.toLocaleString()}
                      </strong>
                      {preview.silverMissing > 0 ? (
                        <em className="starup-cost-lack-tag">
                          差 {preview.silverMissing.toLocaleString()} 两
                        </em>
                      ) : (
                        <em className="starup-cost-ok-tag">充足</em>
                      )}
                    </span>
                  </div>
                </div>
              </div>

              {!preview.canPromote && preview.missingReasons.length > 0 && (
                <div className="starup-shortfall-banner" role="status">
                  尚缺材料：{preview.missingReasons.join(' / ')}
                </div>
              )}

              {submitError && (
                <div className="feedback-banner feedback-err">{submitError}</div>
              )}
            </>
          )}

          <div className="starup-modal-footer">
            <button
              type="button"
              className="btn-secondary"
              onClick={onClose}
            >
              再想想
            </button>
            <button
              type="button"
              className="btn-gold starup-confirm-btn"
              disabled={preview.isMaxStar || !preview.canPromote}
              onClick={handleConfirmClick}
            >
              {preview.isMaxStar ? MAX_STAR_STATUS_TEXT : '确认排座次'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
