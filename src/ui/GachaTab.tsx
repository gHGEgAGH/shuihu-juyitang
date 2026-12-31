import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import type { GameConfig, HeroDef } from '../engine/types.ts';
import {
  DEFAULT_HEROES,
  MINION_COST_PICK,
  MINION_COST_RANDOM_SR,
  sanitizeWishlist,
  type EnrichedGachaItem,
  type ExchangeMinionsResult,
  type PlayerState,
  type PullGachaActionResult,
  type SetWishlistResult,
} from '../state/gameState.ts';
import { sfx } from './sfx.ts';
import {
  computePityTrail,
  loadRecentPulls,
  mergeRecentPulls,
  resolveFeaturedHero,
  saveRecentPulls,
  summarizePullItems,
  type RecentGachaHero,
} from './gachaMeta.ts';
import { heroArtUrl } from './heroArt.ts';
import { isHoloStar } from './heroAura.ts';
import { MinionCardSvg } from './MinionArt.tsx';
import {
  computeIdleFloatDelay,
  computeStaggerDelay,
  prefersReducedMotion,
} from './motion.ts';
import { stageBgUrl } from './stageBg.ts';

const OPENING_DURATION_MS = 720;
const SSR_FLASH_DURATION_MS = 460;

function PullArt({
  item,
  index,
  isHolo,
  isSingle,
}: {
  item: EnrichedGachaItem;
  index: number;
  isHolo: boolean;
  isSingle: boolean;
}) {
  const src = item.hero ? heroArtUrl(item.hero.name) : '';
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const showImg = Boolean(src) && failedSrc !== src;
  const sealChar = item.hero ? item.hero.name.slice(0, 1) : '义';
  const label = item.hero
    ? `${item.hero.nickname}·${item.hero.name}`
    : '梁山喽啰';
  const floatDelayMs = computeIdleFloatDelay(index, 3600);
  const sheenDelayMs = computeIdleFloatDelay(index, 5200);
  const hasSheen = item.rarity === 'SSR' || item.rarity === 'SR';
  const hasPityBadge = Boolean(item.isPity || item.isTenPullGuarantee);

  return (
    <div
      className={`gacha-cell-pic gacha-cell-pic-${item.rarity} ${
        item.hero ? 'card-art-float' : ''
      } ${hasSheen ? 'card-art-sheen' : ''} ${isHolo ? 'holo-frame' : ''}`}
      style={
        {
          '--float-delay': `${floatDelayMs}ms`,
          '--sheen-delay': `${sheenDelayMs}ms`,
        } as CSSProperties
      }
    >
      {item.hero === null ? (
        <MinionCardSvg className="gacha-cell-minion" ariaLabel={label} />
      ) : showImg ? (
        <img
          src={src}
          alt={label}
          className="gacha-cell-img"
          loading="lazy"
          onError={() => setFailedSrc(src)}
        />
      ) : (
        <div
          className={`gacha-cell-fallback gacha-cell-fallback-${item.rarity}`}
          aria-label={label}
        >
          <span className="gacha-cell-fallback-char">{sealChar}</span>
        </div>
      )}

      {isHolo && (
        <span
          className={`holo-seal holo-seal--corner ${
            hasPityBadge ? 'holo-seal--above-pity' : ''
          } ${isSingle ? '' : 'holo-seal--compact'}`}
        >
          炫彩金卡
        </span>
      )}

      {item.isPity && (
        <span className="gacha-cell-pity gacha-cell-pity-hard">大保底</span>
      )}
      {!item.isPity && item.isTenPullGuarantee && (
        <span className="gacha-cell-pity gacha-cell-pity-ten">十连保底</span>
      )}
    </div>
  );
}

function RecentMiniCard({ entry }: { entry: RecentGachaHero }) {
  const src = heroArtUrl(entry.name);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const showImg = Boolean(src) && failedSrc !== src;

  return (
    <div
      className={`gacha-recent-mini gacha-recent-mini-${entry.rarity}`}
      title={`${entry.name} (${entry.rarity})`}
    >
      {showImg ? (
        <img
          src={src}
          alt={entry.name}
          className="gacha-recent-img"
          loading="lazy"
          onError={() => setFailedSrc(src)}
        />
      ) : (
        <span className="gacha-recent-fallback" aria-label={entry.name}>
          {entry.name.slice(0, 1)}
        </span>
      )}
      {entry.rarity === 'SSR' && (
        <span className="gacha-recent-dot" aria-hidden="true" />
      )}
    </div>
  );
}

function PickHeroThumb({ hero }: { hero: HeroDef }) {
  const src = heroArtUrl(hero.name);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const showImg = Boolean(src) && failedSrc !== src;

  return showImg ? (
    <img
      src={src}
      alt={`${hero.nickname}·${hero.name}`}
      className="gacha-pick-img"
      loading="lazy"
      onError={() => setFailedSrc(src)}
    />
  ) : (
    <span className="gacha-pick-fallback" aria-label={hero.name}>
      {hero.name.slice(0, 1)}
    </span>
  );
}

function formatExchangeFeedback(res: ExchangeMinionsResult): {
  ok: boolean;
  text: string;
} {
  if (!res.ok || !res.hero) {
    return { ok: false, text: res.error ?? '兑换失败' };
  }
  const rankLabel = res.hero.rarity === 'SSR' ? '天罡' : '地煞';
  if (res.isNew) {
    return {
      ok: true,
      text: `${rankLabel} ${res.hero.name} 已招募加入名册！`,
    };
  }
  return {
    ok: true,
    text: `获得：${rankLabel} ${res.hero.name} · 同名碎片 ×1`,
  };
}

interface GachaTabProps {
  state: PlayerState;
  config: GameConfig;
  recentStorageKey?: string;
  onPull: (count: 1 | 10) => PullGachaActionResult;
  onSetWishlist: (wishlist: string[]) => SetWishlistResult;
  onExchangeRandomSr: () => ExchangeMinionsResult;
  onExchangePick: (heroId: string) => ExchangeMinionsResult;
}

export default function GachaTab({
  state,
  config,
  recentStorageKey,
  onPull,
  onSetWishlist,
  onExchangeRandomSr,
  onExchangePick,
}: GachaTabProps) {
  const [modalItems, setModalItems] = useState<EnrichedGachaItem[] | null>(null);
  const [lastCount, setLastCount] = useState<1 | 10>(1);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [pullSeq, setPullSeq] = useState(0);
  const [revealPhase, setRevealPhase] = useState<'opening' | 'revealed'>('revealed');
  const [showSsrFlash, setShowSsrFlash] = useState(false);
  const [ratesExpanded, setRatesExpanded] = useState(false);
  const [recentPulls, setRecentPulls] = useState<RecentGachaHero[]>(() =>
    loadRecentPulls(undefined, undefined, recentStorageKey),
  );

  useEffect(() => {
    setRecentPulls(loadRecentPulls(undefined, undefined, recentStorageKey));
  }, [recentStorageKey]);
  const [featuredImgFailed, setFeaturedImgFailed] = useState(false);
  const [exchangeFeedback, setExchangeFeedback] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);
  const [pickModalOpen, setPickModalOpen] = useState(false);
  const [selectedPickHeroId, setSelectedPickHeroId] = useState<string | null>(null);
  const [pickRarityFilter, setPickRarityFilter] = useState<'ALL' | 'SSR' | 'SR'>(
    'ALL',
  );
  const [wishlistEditSlot, setWishlistEditSlot] = useState<number | null>(null);

  const ssrHeroes = useMemo(
    () => DEFAULT_HEROES.filter((h) => h.rarity === 'SSR'),
    [],
  );
  const heroById = useMemo(
    () => new Map(DEFAULT_HEROES.map((h) => [h.id, h])),
    [],
  );
  const activeWishlist = useMemo(
    () =>
      sanitizeWishlist(
        state.gacha.wishlist,
        DEFAULT_HEROES,
        state.starterFaction,
        config.gacha.wishlistSize ?? 5,
      ),
    [state.gacha.wishlist, state.starterFaction, config.gacha.wishlistSize],
  );
  const usesTalismans = config.gacha.currency === 'talismans';
  const availableCurrency = usesTalismans ? (state.talismans ?? 0) : state.silver;
  const currencyUnit = usesTalismans ? '天书符' : '银两';

  const featured = useMemo(() => resolveFeaturedHero(DEFAULT_HEROES), []);
  const featuredArtSrc = heroArtUrl(featured.name);
  const stageBgSrc = stageBgUrl('月夜石台');

  const singleCost = config.gacha.cost;
  const tenCost = config.gacha.cost * 10;
  const hardPity = config.gacha.hardPity;
  const softPityStart = config.gacha.softPityStart ?? 21;
  const pityTrail = useMemo(
    () => computePityTrail(state.gacha.pityCount, hardPity),
    [state.gacha.pityCount, hardPity],
  );

  const ssrPct = Number((config.gacha.rates.SSR * 100).toFixed(1));
  const srPct = Number((config.gacha.rates.SR * 100).toFixed(1));
  const rPct = Number((config.gacha.rates.R * 100).toFixed(1));

  const hasSSR = Boolean(modalItems?.some((item) => item.rarity === 'SSR'));
  const hasSR = Boolean(modalItems?.some((item) => item.rarity === 'SR'));
  const pullSummary = useMemo(
    () => (modalItems ? summarizePullItems(modalItems) : null),
    [modalItems],
  );

  useEffect(() => {
    if (!modalItems || revealPhase !== 'opening') return;
    const timer = window.setTimeout(() => {
      setRevealPhase('revealed');
    }, OPENING_DURATION_MS);
    return () => window.clearTimeout(timer);
  }, [modalItems, pullSeq, revealPhase]);

  useEffect(() => {
    if (!modalItems || revealPhase !== 'revealed' || !hasSSR || prefersReducedMotion()) {
      setShowSsrFlash(false);
      return;
    }
    setShowSsrFlash(true);
    const timer = window.setTimeout(() => {
      setShowSsrFlash(false);
    }, SSR_FLASH_DURATION_MS);
    return () => window.clearTimeout(timer);
  }, [modalItems, pullSeq, revealPhase, hasSSR]);

  const triggerPull = (count: 1 | 10) => {
    const res = onPull(count);
    if (!res.ok) {
      setErrorMsg(res.error ?? `${currencyUnit}不足`);
      return;
    }
    setErrorMsg(null);
    setLastCount(count);
    setModalItems(res.items);
    setPullSeq((prev) => prev + 1);
    setShowSsrFlash(false);
    setRevealPhase(prefersReducedMotion() ? 'revealed' : 'opening');
    const bestRarity = res.items.some((i) => i.rarity === 'SSR')
      ? 'SSR'
      : res.items.some((i) => i.rarity === 'SR')
        ? 'SR'
        : 'R';
    sfx.gacha(bestRarity);

    if (res.items.some((item) => item.hero !== null)) {
      setRecentPulls((prev) => {
        const next = mergeRecentPulls(prev, res.items);
        saveRecentPulls(next, undefined, undefined, recentStorageKey);
        return next;
      });
    }
  };

  const closeModal = () => {
    setModalItems(null);
    setShowSsrFlash(false);
    setRevealPhase('revealed');
  };

  useEffect(() => {
    if (!pickModalOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPickModalOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [pickModalOpen]);

  const canRandomSr = state.minions >= MINION_COST_RANDOM_SR;
  const canPick = state.minions >= MINION_COST_PICK;
  const randomSrMissing = Math.max(0, MINION_COST_RANDOM_SR - state.minions);
  const pickMissing = Math.max(0, MINION_COST_PICK - state.minions);

  const pickHeroes = useMemo(() => {
    if (pickRarityFilter === 'ALL') return DEFAULT_HEROES;
    return DEFAULT_HEROES.filter((h) => h.rarity === pickRarityFilter);
  }, [pickRarityFilter]);

  const selectedPickHero = useMemo(
    () =>
      selectedPickHeroId
        ? DEFAULT_HEROES.find((h) => h.id === selectedPickHeroId) ?? null
        : null,
    [selectedPickHeroId],
  );
  const selectedPickRoster = selectedPickHero
    ? state.roster[selectedPickHero.id]
    : undefined;

  const handleRandomSrExchange = () => {
    const res = onExchangeRandomSr();
    setExchangeFeedback(formatExchangeFeedback(res));
  };

  const openPickModal = () => {
    if (!canPick) return;
    setPickRarityFilter('ALL');
    setSelectedPickHeroId(null);
    setPickModalOpen(true);
  };

  const closePickModal = () => {
    setPickModalOpen(false);
  };

  const handleConfirmPickExchange = () => {
    if (!selectedPickHeroId) return;
    const res = onExchangePick(selectedPickHeroId);
    setExchangeFeedback(formatExchangeFeedback(res));
    if (res.ok) {
      setPickModalOpen(false);
      setSelectedPickHeroId(null);
    }
  };

  const openingTierClass = hasSSR
    ? 'gacha-opening-ssr'
    : hasSR
      ? 'gacha-opening-sr'
      : 'gacha-opening-r';

  const openingTitle = hasSSR
    ? '天罡星降，金光破晓！'
    : hasSR
      ? '星辉映卷，地煞应召…'
      : '石碣天书启封…';

  const handlePickWishlistHero = (heroId: string) => {
    if (wishlistEditSlot === null) return;
    const next = [...activeWishlist];
    const existingIdx = next.indexOf(heroId);
    if (existingIdx !== -1 && existingIdx !== wishlistEditSlot) {
      const tmp = next[wishlistEditSlot];
      next[wishlistEditSlot] = heroId;
      next[existingIdx] = tmp;
    } else {
      next[wishlistEditSlot] = heroId;
    }
    onSetWishlist(next);
    setWishlistEditSlot(null);
  };

  const retryCost = config.gacha.cost * lastCount;

  return (
    <section className="tab-panel gacha-panel">
      {/* 1. 天书夜色主舞台 */}
      <div className="gacha-stage">
        <div
          className="gacha-stage-sky"
          style={{ backgroundImage: `url(${stageBgSrc})` }}
          aria-hidden="true"
        />
        <div className="gacha-stage-veil" aria-hidden="true" />
        <div className="gacha-stage-glow" aria-hidden="true" />
        <div className="gacha-stage-corners" aria-hidden="true">
          <span className="gacha-corner gacha-corner-tl" />
          <span className="gacha-corner gacha-corner-tr" />
          <span className="gacha-corner gacha-corner-bl" />
          <span className="gacha-corner gacha-corner-br" />
        </div>

        {/* 金线星盘 */}
        <svg
          className="gacha-starmap"
          viewBox="0 0 358 340"
          fill="none"
          aria-hidden="true"
        >
          <defs>
            <radialGradient id="gachaStarAura" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#fff4cf" stopOpacity="0.95" />
              <stop offset="55%" stopColor="#f0c660" stopOpacity="0.45" />
              <stop offset="100%" stopColor="#f0c660" stopOpacity="0" />
            </radialGradient>
            <linearGradient id="gachaArcFlow" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#ffd77a" stopOpacity="0" />
              <stop offset="50%" stopColor="#fff1c4" stopOpacity="0.72" />
              <stop offset="100%" stopColor="#ffd77a" stopOpacity="0" />
            </linearGradient>
          </defs>

          {/* 虚线内轨 r=96 */}
          <circle
            cx="196"
            cy="120"
            r="96"
            className="gacha-orbit-inner"
            stroke="#e3b247"
            strokeOpacity="0.38"
            strokeWidth="1"
            strokeDasharray="2 5"
          />

          {/* 缓慢旋转的外星盘 r=138 + 方位细刻 */}
          <g className="gacha-orbit-outer">
            <circle
              cx="196"
              cy="120"
              r="138"
              stroke="#e3b247"
              strokeOpacity="0.24"
              strokeWidth="1"
            />
            <circle
              cx="196"
              cy="120"
              r="132"
              stroke="#e3b247"
              strokeOpacity="0.14"
              strokeWidth="0.75"
              strokeDasharray="1 10"
            />
            <line x1="196" y1="-22" x2="196" y2="-13" stroke="#f0c660" strokeOpacity="0.42" strokeWidth="1" />
            <line x1="196" y1="253" x2="196" y2="262" stroke="#f0c660" strokeOpacity="0.42" strokeWidth="1" />
            <line x1="54" y1="120" x2="63" y2="120" stroke="#f0c660" strokeOpacity="0.42" strokeWidth="1" />
            <line x1="329" y1="120" x2="338" y2="120" stroke="#f0c660" strokeOpacity="0.42" strokeWidth="1" />
          </g>

          {/* 两条贝塞尔星弧 + 流动光 */}
          <path
            d="M20 150 C 80 60, 250 40, 344 120"
            stroke="#e3b247"
            strokeOpacity="0.52"
            strokeWidth="1.15"
          />
          <path
            d="M20 150 C 80 60, 250 40, 344 120"
            className="gacha-arc-flow"
            stroke="url(#gachaArcFlow)"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeDasharray="56 320"
          />
          <path
            d="M14 200 C 110 120, 250 150, 348 190"
            stroke="#e3b247"
            strokeOpacity="0.3"
            strokeWidth="1"
          />
          <path
            d="M14 200 C 110 120, 250 150, 348 190"
            className="gacha-arc-flow gacha-arc-flow-slow"
            stroke="url(#gachaArcFlow)"
            strokeWidth="1.35"
            strokeLinecap="round"
            strokeDasharray="44 340"
          />

          {/* 5 颗分级星点（含微光晕与星芒） */}
          <g className="gacha-star gacha-star-1">
            <circle cx="62" cy="112" r="9" fill="url(#gachaStarAura)" />
            <path d="M62 105 L63.2 110.8 L69 112 L63.2 113.2 L62 119 L60.8 113.2 L55 112 L60.8 110.8 Z" fill="#fff3ce" />
            <circle cx="62" cy="112" r="2.6" fill="#ffe6a8" />
          </g>
          <g className="gacha-star gacha-star-2">
            <circle cx="288" cy="64" r="7.5" fill="url(#gachaStarAura)" />
            <circle cx="288" cy="64" r="2.4" fill="#ffe6a8" />
          </g>
          <g className="gacha-star gacha-star-3">
            <circle cx="330" cy="150" r="8.5" fill="url(#gachaStarAura)" />
            <path d="M330 144 L331 149 L336 150 L331 151 L330 156 L329 151 L324 150 L329 149 Z" fill="#fff1c4" />
            <circle cx="330" cy="150" r="2.6" fill="#ffe6a8" />
          </g>
          <g className="gacha-star gacha-star-4">
            <circle cx="36" cy="176" r="6.5" fill="url(#gachaStarAura)" />
            <circle cx="36" cy="176" r="2.2" fill="#f7dca0" />
          </g>
          <g className="gacha-star gacha-star-5">
            <circle cx="150" cy="40" r="5.5" fill="url(#gachaStarAura)" />
            <circle cx="150" cy="40" r="1.8" fill="#ffe6a8" />
          </g>
        </svg>

        {/* 左侧竖排小字 */}
        <div className="gacha-vcap" aria-hidden="true">
          三十六天罡 · 七十二地煞
        </div>

        {/* 石碑「替天行道」 */}
        <div className="gacha-stele" aria-label="替天行道石碑">
          <span className="gacha-stele-text">替天行道</span>
        </div>

        {/* 右上封面天罡卡 */}
        <div className="gacha-featured">
          <div className="gacha-featured-card">
            {!featuredImgFailed && featuredArtSrc ? (
              <img
                src={featuredArtSrc}
                alt={featured.tagLabel}
                className="gacha-featured-img"
                onError={() => setFeaturedImgFailed(true)}
              />
            ) : (
              <div className="gacha-featured-fallback" aria-label={featured.tagLabel}>
                <span className="gacha-featured-fallback-seal">
                  {featured.name.slice(0, 1)}
                </span>
                <span className="gacha-featured-fallback-star">
                  {featured.starName}
                </span>
              </div>
            )}
          </div>
          <div className="gacha-featured-tag">{featured.tagLabel}</div>
        </div>

        {/* 底部主标题文案 */}
        <div className="gacha-stage-copy">
          <div className="gacha-kicker">
            <span className="gacha-kicker-rule" aria-hidden="true" />
            <span>忠 义 堂 · 天 罡 星 宿</span>
            <span className="gacha-kicker-rule" aria-hidden="true" />
          </div>
          <h2 className="gacha-title">石碣天书</h2>
          <p className="gacha-sub">启天书，召三十六天罡、七十二地煞</p>
        </div>
      </div>

      {/* 2. 保底星轨卡 */}
      <div className="gacha-pity">
        <div className="gacha-pity-head">
          <span>
            距 <span className="gacha-num">{hardPity}</span> 抽大保底{' '}
            <strong>SSR</strong> 还差{' '}
            <strong className="gacha-pity-accent gacha-num">
              {pityTrail.remaining}
            </strong>{' '}
            抽
          </span>
          <span className="gacha-pity-ratio gacha-num">
            {pityTrail.pityCount} / {pityTrail.hardPity}
          </span>
        </div>

        <div
          className="gacha-trail"
          role="progressbar"
          aria-label="SSR 大保底进度"
          aria-valuemin={0}
          aria-valuemax={pityTrail.hardPity}
          aria-valuenow={pityTrail.pityCount}
        >
          <div className="gacha-trail-track">
            <div
              className="gacha-trail-fill"
              style={{ width: `${pityTrail.percent}%` }}
            />
          </div>
          <div className="gacha-trail-dots" aria-hidden="true">
            {pityTrail.nodeStates.map((lit, idx) => (
              <span
                key={idx}
                className={`gacha-trail-dot ${lit ? 'is-lit' : ''}`}
              />
            ))}
          </div>
          <span
            className={`gacha-trail-cursor ${
              pityTrail.pityCount > 0 ? 'is-active' : ''
            }`}
            style={{ left: `${pityTrail.percent}%` }}
            aria-hidden="true"
          />
        </div>

        <div className="gacha-pity-foot">
          <span>
            {config.gacha.tenPullGuaranteeSR
              ? `第 ${softPityStart} 抽起 SSR 概率递增 · 100% 心愿不歪`
              : ''}
          </span>
          <span className="gacha-num">
            📜 天书符 {state.talismans ?? 0} ｜ 累计 {state.gacha.totalPulls} 抽
          </span>
        </div>
      </div>

      {/* 2.5 天罡点将台：5 格 100% 不歪心愿单（主心愿 40% + 4 副心愿各 15%） */}
      <div className="gacha-wishlist" aria-label="天罡点将台心愿单">
        <div className="gacha-wishlist-head">
          <div>
            <span className="gacha-exchange-seal">心愿</span>
            <strong className="gacha-wishlist-title">天罡点将台（100% 不歪）</strong>
          </div>
          <span className="gacha-wishlist-sub">主位 40% · 副位各 15%</span>
        </div>
        <div className="gacha-wishlist-slots">
          {activeWishlist.map((heroId, idx) => {
            const hero = heroById.get(heroId);
            const isMain = idx === 0;
            return (
              <button
                key={`${heroId}-${idx}`}
                type="button"
                className={`gacha-wl-slot ${isMain ? 'gacha-wl-main' : ''}`}
                onClick={() => setWishlistEditSlot(idx)}
                title="点击更换该槽位心愿天罡"
              >
                <span className="gacha-wl-badge">
                  {isMain ? '主40%' : '副15%'}
                </span>
                {hero ? <PickHeroThumb hero={hero} /> : <span>?</span>}
                <span className="gacha-wl-name">{hero?.name ?? heroId}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 错误提示（夜色警示条） */}
      {errorMsg && (
        <div className="gacha-error" role="alert">
          {errorMsg}
        </div>
      )}

      {/* 3. 双抽卡按钮 */}
      <div className="gacha-actions">
        <button
          type="button"
          className="gacha-act-btn gacha-act-single"
          disabled={availableCurrency < singleCost}
          onClick={() => triggerPull(1)}
        >
          <span className="gacha-act-title">单抽</span>
          <span className="gacha-act-cost gacha-num">
            {usesTalismans ? `📜 ${singleCost} 天书符` : `${singleCost} 银两`}
          </span>
        </button>

        <button
          type="button"
          className="gacha-act-btn gacha-act-ten"
          disabled={availableCurrency < tenCost}
          onClick={() => triggerPull(10)}
        >
          <span className="gacha-act-ribbon">
            {!state.firstTenDone ? '首十连必SSR' : '必出 SR+'}
          </span>
          <span className="gacha-act-sheen-wrap" aria-hidden="true">
            <span className="gacha-act-sheen" />
          </span>
          <span className="gacha-act-title">十连抽</span>
          <span className="gacha-act-cost gacha-num">
            {usesTalismans ? `📜 ${tenCost} 天书符` : `${tenCost} 银两`}
          </span>
        </button>
      </div>

      {/* 3.5 聚义换将（喽啰兑换好汉碎片） */}
      <div className="gacha-exchange" aria-label="聚义换将">
        <div className="gacha-exchange-head">
          <div className="gacha-exchange-title-row">
            <span className="gacha-exchange-seal">换将</span>
            <h3 className="gacha-exchange-title">聚义换将</h3>
          </div>
          <span
            className={`gacha-exchange-count gacha-num ${
              canRandomSr ? 'is-ready' : ''
            }`}
          >
            喽啰 {state.minions} 张
          </span>
        </div>

        <p className="gacha-exchange-desc">
          抽到 R 喽啰自动累计，可兑换好汉同名碎片
        </p>

        {exchangeFeedback && (
          <div
            className={`gacha-exchange-feedback ${
              exchangeFeedback.ok ? 'is-ok' : 'is-err'
            }`}
            role={exchangeFeedback.ok ? 'status' : 'alert'}
          >
            <span>{exchangeFeedback.text}</span>
            <button
              type="button"
              className="gacha-exchange-feedback-close"
              aria-label="关闭提示"
              onClick={() => setExchangeFeedback(null)}
            >
              ×
            </button>
          </div>
        )}

        <div className="gacha-exchange-actions">
          <button
            type="button"
            className="gacha-exchange-btn gacha-exchange-btn-sr"
            disabled={!canRandomSr}
            onClick={handleRandomSrExchange}
          >
            <span className="gacha-exchange-btn-title gacha-num">
              {MINION_COST_RANDOM_SR} 喽啰 · 随机地煞碎片
            </span>
            <span className="gacha-exchange-btn-sub gacha-num">
              {canRandomSr ? '随机 72 位地煞 SR' : `还差 ${randomSrMissing} 张`}
            </span>
          </button>

          <button
            type="button"
            className="gacha-exchange-btn gacha-exchange-btn-pick"
            disabled={!canPick}
            onClick={openPickModal}
          >
            <span className="gacha-exchange-btn-title gacha-num">
              {MINION_COST_PICK} 喽啰 · 自选好汉碎片
            </span>
            <span className="gacha-exchange-btn-sub gacha-num">
              {canPick ? '108 位好汉任选' : `还差 ${pickMissing} 张`}
            </span>
          </button>
        </div>
      </div>

      {/* 4. 概率公示折叠 */}
      <div className={`gacha-rates ${ratesExpanded ? 'is-open' : ''}`}>
        <button
          type="button"
          className="gacha-rates-trigger"
          aria-expanded={ratesExpanded}
          aria-controls="gacha-rates-drawer"
          onClick={() => setRatesExpanded((prev) => !prev)}
        >
          <span className="gacha-rates-summary gacha-num">
            概率公示：SSR {ssrPct}% · SR {srPct}% · R {rPct}%
          </span>
          <span className="gacha-rates-toggle">
            <span>{ratesExpanded ? '收起' : '展开'}</span>
            <span className="gacha-rates-chev" aria-hidden="true">
              ▾
            </span>
          </span>
        </button>

        <div
          id="gacha-rates-drawer"
          className="gacha-rates-drawer"
          aria-hidden={!ratesExpanded}
        >
          <div className="gacha-rates-inner">
            <div className="gacha-rates-grid">
              <div className="gacha-rate-tile gacha-rate-tile-ssr">
                <span className="gacha-rate-badge gacha-rate-badge-ssr">
                  天罡 SSR
                </span>
                <strong className="gacha-rate-pct gacha-num">{ssrPct}%</strong>
                <span className="gacha-rate-desc">36 天罡星</span>
              </div>
              <div className="gacha-rate-tile gacha-rate-tile-sr">
                <span className="gacha-rate-badge gacha-rate-badge-sr">
                  地煞 SR
                </span>
                <strong className="gacha-rate-pct gacha-num">{srPct}%</strong>
                <span className="gacha-rate-desc">72 地煞星</span>
              </div>
              <div className="gacha-rate-tile gacha-rate-tile-r">
                <span className="gacha-rate-badge gacha-rate-badge-r">
                  喽啰 R
                </span>
                <strong className="gacha-rate-pct gacha-num">{rPct}%</strong>
                <span className="gacha-rate-desc">梁山义士</span>
              </div>
            </div>
            <p className="gacha-rates-note">
              重复抽到已拥有的好汉会自动转化为同名卡 ×1，用于「排座次」升星。
            </p>
          </div>
        </div>
      </div>

      {/* 5. 最近获得 */}
      {recentPulls.length > 0 && (
        <div className="gacha-recent">
          <div className="gacha-recent-head">
            <h3>最近获得</h3>
            <span className="gacha-recent-count gacha-num">
              近 {recentPulls.length} 位好汉
            </span>
          </div>
          <div className="gacha-recent-row">
            {recentPulls.map((entry) => (
              <RecentMiniCard key={entry.name} entry={entry} />
            ))}
          </div>
        </div>
      )}

      {/* 6. 抽卡结果弹窗（夜色版） */}
      {modalItems && (
        <div
          className="modal-backdrop gacha-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="石碣天书抽卡结果"
        >
          {showSsrFlash && (
            <div
              key={`flash-${pullSeq}`}
              className="gacha-ssr-flash"
              aria-hidden="true"
            />
          )}

          {revealPhase === 'opening' ? (
            <button
              type="button"
              key={`opening-${pullSeq}`}
              className={`gacha-opening-stage ${openingTierClass}`}
              onClick={() => setRevealPhase('revealed')}
            >
              <span className="gacha-opening-ring" aria-hidden="true" />
              <span className="gacha-opening-ring gacha-opening-ring-2" aria-hidden="true" />
              <span className="gacha-opening-rays" aria-hidden="true" />
              <span className="gacha-opening-emblem" aria-hidden="true">
                <svg
                  className="gacha-opening-astrolabe"
                  viewBox="0 0 120 120"
                  fill="none"
                >
                  <circle
                    cx="60"
                    cy="60"
                    r="52"
                    stroke="currentColor"
                    strokeOpacity="0.45"
                    strokeWidth="1"
                    strokeDasharray="3 5"
                  />
                  <circle
                    cx="60"
                    cy="60"
                    r="42"
                    stroke="currentColor"
                    strokeOpacity="0.65"
                    strokeWidth="1.2"
                  />
                  <path
                    d="M60 4 L63 18 L60 14 L57 18 Z M60 116 L63 102 L60 106 L57 102 Z M4 60 L18 57 L14 60 L18 63 Z M116 60 L102 57 L106 60 L102 63 Z"
                    fill="currentColor"
                    fillOpacity="0.82"
                  />
                </svg>
                <span className="gacha-opening-seal">天书</span>
              </span>
              <span className="gacha-opening-title">{openingTitle}</span>
              <span className="gacha-opening-hint">点击可立即揭晓</span>
            </button>
          ) : (
            <div
              key={`modal-${pullSeq}`}
              className={`gacha-modal gacha-modal-enter ${
                hasSSR ? 'gacha-modal-ssr' : ''
              }`}
            >
              <div className="gacha-modal-head">
                <span className="gacha-modal-seal">天书</span>
                <h2 className="gacha-modal-title">
                  {lastCount === 10 ? '十连寻访结果' : '单抽寻访结果'}
                </h2>
                <button
                  type="button"
                  className="gacha-modal-close"
                  aria-label="关闭抽卡结果"
                  onClick={closeModal}
                >
                  ✕
                </button>
              </div>

              {modalItems.length > 1 && pullSummary && (
                <div className="gacha-modal-chips">
                  <span
                    className={`gacha-chip gacha-num ${
                      pullSummary.ssrCount > 0 ? 'gacha-chip-gold' : ''
                    }`}
                  >
                    SSR {pullSummary.ssrCount}
                  </span>
                  <span
                    className={`gacha-chip gacha-num ${
                      pullSummary.srCount > 0 ? 'gacha-chip-sr' : ''
                    }`}
                  >
                    SR {pullSummary.srCount}
                  </span>
                  <span className="gacha-chip gacha-num">
                    R {pullSummary.rCount}
                  </span>
                  <span
                    className={`gacha-chip gacha-num ${
                      pullSummary.newCount > 0 ? 'gacha-chip-new' : ''
                    }`}
                  >
                    新获得 {pullSummary.newCount}
                  </span>
                  <span className="gacha-chip gacha-num">
                    同名卡 +{pullSummary.dupCount}
                  </span>
                </div>
              )}

              <div
                className={`gacha-results-grid ${
                  modalItems.length === 1 ? 'gacha-results-single' : ''
                }`}
              >
                {modalItems.map((item, idx) => {
                  const delayMs = computeStaggerDelay(
                    idx,
                    modalItems.length,
                    55,
                    500,
                  );
                  const isSingle = modalItems.length === 1;
                  const ownedEntry = item.hero
                    ? state.roster[item.hero.id]
                    : undefined;
                  const heroStar = ownedEntry?.star ?? 1;
                  const isHolo =
                    Boolean(ownedEntry) && isHoloStar(heroStar, config);
                  return (
                    <div
                      key={`${pullSeq}-${idx}`}
                      className={`gacha-cell gacha-cell-${item.rarity} gacha-cell-reveal ${
                        isHolo ? 'gacha-cell--holo' : ''
                      }`}
                      style={{ '--reveal-delay': `${delayMs}ms` } as CSSProperties}
                    >
                      <div className="gacha-cell-media">
                        <PullArt
                          item={item}
                          index={idx}
                          isHolo={isHolo}
                          isSingle={isSingle}
                        />
                        {item.rarity === 'SSR' && (
                          <span className="gacha-cell-seal" aria-label="天罡">
                            罡
                          </span>
                        )}
                        {item.hero && (
                          <span
                            className={`gacha-cell-mark ${
                              item.isDuplicate
                                ? 'gacha-cell-mark-dup'
                                : 'gacha-cell-mark-new'
                            }`}
                          >
                            {item.isDuplicate ? '+1' : 'NEW'}
                          </span>
                        )}
                      </div>

                      <div className="gacha-cell-name">
                        {item.hero ? item.hero.name : '喽啰'}
                      </div>

                      {isSingle && (
                        <div className="gacha-single-meta">
                          <div className="gacha-single-sub">
                            {item.hero
                              ? `${item.hero.starName} · ${item.hero.nickname} · ${item.hero.faction}`
                              : '江湖义士助阵'}
                          </div>
                          <div
                            className={`gacha-single-tag ${
                              item.hero
                                ? item.isDuplicate
                                  ? 'is-dup'
                                  : 'is-new'
                                : 'is-r'
                            }`}
                          >
                            {item.hero
                              ? item.isDuplicate
                                ? '化为同名卡 ×1'
                                : '新招揽好汉'
                              : '山寨人丁'}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="gacha-modal-pity gacha-num">
                距 {hardPity} 抽大保底 SSR 还差 {pityTrail.remaining} 抽 · 已抽{' '}
                {pityTrail.pityCount} / {pityTrail.hardPity}
              </div>

              <div className="gacha-modal-footer">
                <button
                  type="button"
                  className="gacha-modal-btn gacha-modal-btn-ghost"
                  onClick={closeModal}
                >
                  收下
                </button>
                <button
                  type="button"
                  className="gacha-modal-btn gacha-modal-btn-main"
                  disabled={availableCurrency < retryCost}
                  onClick={() => triggerPull(lastCount)}
                >
                  <span className="gacha-modal-btn-label">
                    {lastCount === 10 ? '再来十连' : '再来一次'}
                  </span>
                  <span className="gacha-modal-btn-cost gacha-num">
                    {usesTalismans ? `📜 ${retryCost} 天书符` : `${retryCost} 银两`}
                  </span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 7. 聚义换将 · 自选好汉弹窗 */}
      {pickModalOpen && (
        <div
          className="modal-backdrop gacha-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="自选好汉碎片"
          onClick={closePickModal}
        >
          <div
            className="modal-card gacha-pick-modal"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="gacha-pick-head">
              <div className="gacha-pick-head-left">
                <span className="gacha-exchange-seal">换将</span>
                <h2 className="gacha-pick-title">自选好汉碎片</h2>
              </div>
              <div className="gacha-pick-head-right">
                <span className="gacha-exchange-count is-ready gacha-num">
                  喽啰 {state.minions} 张
                </span>
                <button
                  type="button"
                  className="gacha-modal-close"
                  aria-label="关闭自选弹窗"
                  onClick={closePickModal}
                >
                  ✕
                </button>
              </div>
            </div>

            <div className="gacha-pick-filters" role="tablist" aria-label="按稀有度筛选">
              {(['ALL', 'SSR', 'SR'] as const).map((tier) => {
                const count =
                  tier === 'ALL'
                    ? DEFAULT_HEROES.length
                    : DEFAULT_HEROES.filter((h) => h.rarity === tier).length;
                const label =
                  tier === 'ALL'
                    ? `全部 (${count})`
                    : tier === 'SSR'
                      ? `天罡 SSR (${count})`
                      : `地煞 SR (${count})`;
                return (
                  <button
                    key={tier}
                    type="button"
                    role="tab"
                    aria-selected={pickRarityFilter === tier}
                    className={`gacha-pick-filter-btn gacha-num ${
                      pickRarityFilter === tier ? 'is-active' : ''
                    }`}
                    onClick={() => setPickRarityFilter(tier)}
                  >
                    {label}
                  </button>
                );
              })}
            </div>

            <div className="gacha-pick-grid">
              {pickHeroes.map((hero) => {
                const owned = state.roster[hero.id];
                const isSelected = selectedPickHeroId === hero.id;
                const dupCount = owned ? owned.duplicates : 0;
                return (
                  <button
                    key={hero.id}
                    type="button"
                    aria-pressed={isSelected}
                    className={`gacha-pick-item gacha-pick-item-${hero.rarity} ${
                      isSelected ? 'is-selected' : ''
                    } ${owned ? 'is-owned' : 'is-unowned'}`}
                    onClick={() => setSelectedPickHeroId(hero.id)}
                  >
                    <div className="gacha-pick-media">
                      <PickHeroThumb hero={hero} />
                      <span
                        className={`gacha-pick-rarity gacha-pick-rarity-${hero.rarity}`}
                      >
                        {hero.rarity}
                      </span>
                      <span
                        className={`gacha-pick-own ${
                          owned ? 'is-owned' : 'is-new'
                        }`}
                      >
                        {owned ? '已有' : '未拥'}
                      </span>
                    </div>
                    <div className="gacha-pick-info">
                      <span className="gacha-pick-name">{hero.name}</span>
                      <span className="gacha-pick-frag gacha-num">
                        碎片 ×{dupCount}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="gacha-pick-footer">
              <div className="gacha-pick-selection gacha-num">
                {selectedPickHero ? (
                  <>
                    已选：
                    <strong>
                      {selectedPickHero.rarity === 'SSR' ? '天罡' : '地煞'} ·{' '}
                      {selectedPickHero.name}
                    </strong>
                    （
                    {selectedPickRoster
                      ? `已有碎片 ${selectedPickRoster.duplicates}`
                      : '未拥有，兑换后加入名册'}
                    ）
                  </>
                ) : (
                  `请点选一位好汉（消耗 ${MINION_COST_PICK} 喽啰）`
                )}
              </div>
              <div className="gacha-pick-footer-btns">
                <button
                  type="button"
                  className="gacha-modal-btn gacha-modal-btn-ghost"
                  onClick={closePickModal}
                >
                  取消
                </button>
                <button
                  type="button"
                  className="gacha-modal-btn gacha-modal-btn-main"
                  disabled={!selectedPickHero || !canPick}
                  onClick={handleConfirmPickExchange}
                >
                  <span className="gacha-modal-btn-label">确认兑换</span>
                  <span className="gacha-modal-btn-cost gacha-num">
                    消耗 {MINION_COST_PICK} 喽啰
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* 8. 天罡点将台 · 心愿单选将弹窗 */}
      {wishlistEditSlot !== null && (
        <div
          className="modal-backdrop gacha-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="选择心愿天罡"
          onClick={() => setWishlistEditSlot(null)}
        >
          <div
            className="modal-card gacha-pick-modal"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="gacha-pick-head">
              <div className="gacha-pick-head-left">
                <span className="gacha-exchange-seal">心愿</span>
                <h2 className="gacha-pick-title">
                  {wishlistEditSlot === 0
                    ? '设置 1 号主心愿（SSR 命中 40%）'
                    : `设置 ${wishlistEditSlot + 1} 号副心愿（SSR 命中 15%）`}
                </h2>
              </div>
              <button
                type="button"
                className="gacha-modal-close"
                aria-label="关闭心愿选将"
                onClick={() => setWishlistEditSlot(null)}
              >
                ✕
              </button>
            </div>
            <div className="gacha-pick-grid">
              {ssrHeroes.map((hero) => {
                const slotIdx = activeWishlist.indexOf(hero.id);
                const isCurrent = slotIdx === wishlistEditSlot;
                return (
                  <button
                    key={hero.id}
                    type="button"
                    className={`gacha-pick-item gacha-pick-item-SSR ${
                      isCurrent ? 'is-selected' : ''
                    }`}
                    onClick={() => handlePickWishlistHero(hero.id)}
                  >
                    <div className="gacha-pick-media">
                      <PickHeroThumb hero={hero} />
                      <span className="gacha-pick-rarity gacha-pick-rarity-SSR">
                        {hero.faction}
                      </span>
                      {slotIdx !== -1 && (
                        <span className="gacha-pick-own is-owned">
                          {slotIdx === 0 ? '主位' : `副${slotIdx}`}
                        </span>
                      )}
                    </div>
                    <div className="gacha-pick-info">
                      <span className="gacha-pick-name">{hero.name}</span>
                      <span className="gacha-pick-frag">{hero.role}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
