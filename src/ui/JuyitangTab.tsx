import { useEffect, useState } from 'react';
import { totalChestCount } from '../engine/chests.ts';
import {
  DEFAULT_ECONOMY_CONFIG,
  getMarketNextRefreshTs,
} from '../engine/economy.ts';
import { getEncounterById } from '../engine/encounters.ts';
import { getWeeklyEventInfo } from '../engine/events.ts';
import { FORMATION_SLOTS } from '../engine/formation.ts';
import { idleIncome, offlineSettle } from '../engine/progress.ts';
import { TOWER_MAX_FLOOR, TOWER_UNLOCK_STAGE } from '../engine/tower.ts';
import type { GameConfig, HeroDef, StageDef } from '../engine/types.ts';
import type { PlayerState } from '../state/gameState.ts';
import {
  firstClearSilverReward,
  firstClearTalismanDrop,
  getDailyRedDotCount,
  getEventsRedDotCount,
  getLineupBonds,
  getModeModifiers,
  getStage,
  isQuickIdleAvailable,
  isTowerSalaryAvailable,
  pendingIdleAmount,
  QUICK_IDLE_MINUTES,
  targetStageEnemyPower,
} from '../state/gameState.ts';
import { heroAuraVars, isHoloStar } from './heroAura.ts';
import { DEFAULT_STAGE_BG, resolveStageBg, stageBgUrl } from './stageBg.ts';

interface JuyitangTabProps {
  state: PlayerState;
  config: GameConfig;
  heroes: ReadonlyArray<HeroDef>;
  stages: ReadonlyArray<StageDef>;
  selectedStageId: number;
  onSelectStage: (stageId: number) => void;
  onChallenge: (stageId: number) => void;
  onManualCollectIdle: () => void;
  onClaimQuickIdle?: () => { ok: boolean; silverGained: number; error?: string };
  onOpenFormation: (slotIdx?: number) => void;
  onOpenTower?: () => void;
  onOpenChests?: () => void;
  onOpenSevenDay?: () => void;
  onOpenWeeklyEvent?: () => void;
  onOpenEncounter?: () => void;
  onOpenDailyTasks: () => void;
  onOpenConvoy: () => void;
  onOpenBlackMarket: () => void;
}

const SAMPLE_FORMATIONS: ReadonlyArray<{
  name: string;
  faction: string;
  members: string;
  desc: string;
}> = [
  {
    name: '步战肉搏（初始阵容）',
    faction: '步战×5 +20%',
    members: '鲁智深 · 武松 · 李逵 · 石秀 · 燕青',
    desc: '坦度、群伤、爆发与切后排俱全',
  },
  {
    name: '五虎速攻',
    faction: '马军×5 +20%',
    members: '关胜 · 林冲 · 秦明 · 呼延灼 · 董平',
    desc: '双坦前排配高爆发连击与群攻',
  },
  {
    name: '水军控场',
    faction: '水军×5 +20%',
    members: '李俊 · 张顺 · 阮小七 · 张横 · 阮小五',
    desc: '减速群伤配全体治疗与回怒续航',
  },
  {
    name: '智谋法伤',
    faction: '智谋×5 +20%',
    members: '公孙胜 · 吴用 · 戴宗 · 朱武 · 安道全',
    desc: '群体眩晕控场配法术轰炸与强奶',
  },
  {
    name: '混搭中军',
    faction: '聚义×5 +20%',
    members: '宋江 · 卢俊义 · 柴进 · 李应 · 朱仝',
    desc: '全队加攻回怒护盾，铁桶推进',
  },
];

function formatTime(ts: number): string {
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

export default function JuyitangTab({
  state,
  config,
  heroes,
  stages,
  selectedStageId,
  onSelectStage,
  onChallenge,
  onManualCollectIdle,
  onClaimQuickIdle,
  onOpenFormation,
  onOpenTower,
  onOpenChests,
  onOpenSevenDay,
  onOpenWeeklyEvent,
  onOpenEncounter,
  onOpenDailyTasks,
  onOpenConvoy,
  onOpenBlackMarket,
}: JuyitangTabProps) {
  const [now, setNow] = useState(() => Date.now());
  const [showFormations, setShowFormations] = useState(false);
  const [bannerBgFailed, setBannerBgFailed] = useState(false);
  const [quickToast, setQuickToast] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!quickToast) return;
    const t = window.setTimeout(() => setQuickToast(null), 2400);
    return () => window.clearTimeout(t);
  }, [quickToast]);

  const heroMap = new Map(heroes.map((h) => [h.id, h]));
  const isEndless = config.endlessStages === true;
  const maxUnlockedStage = isEndless
    ? state.maxStage + 1
    : Math.min(stages.length, state.maxStage + 1);
  const clampedStageId = Math.max(1, Math.min(maxUnlockedStage, selectedStageId));
  const stage = isEndless
    ? getStage(clampedStageId, stages, heroes)
    : (stages.find((s) => s.id === clampedStageId) ?? stages[0]);
  const stageBgName = resolveStageBg(stage as { bg?: string });
  const hallBannerBgSrc = stageBgUrl(DEFAULT_STAGE_BG);

  const isFirstClear = stage.id === state.maxStage + 1;
  const isCleared = stage.id <= state.maxStage;
  const mods = getModeModifiers(state.mode);
  const previewReward = isFirstClear
    ? Math.round(firstClearSilverReward(stage.id, stage.isBoss, config) * mods.rewardMult)
    : 0;
  const previewTalismans = isFirstClear
    ? firstClearTalismanDrop(stage.id, stage.isBoss)
    : 0;
  const stagePower = stage.targetPower ?? targetStageEnemyPower(stage.id);

  const effectiveIdleStage = Math.max(1, state.maxStage);
  const ratePerMin = idleIncome(effectiveIdleStage, 1, config) * mods.idleMult;
  const pendingIdle = offlineSettle(state.lastTickTs, now, effectiveIdleStage, config);
  const pendingSilver = Math.floor(pendingIdleAmount(state, now, config));
  const quickIdleReady = isQuickIdleAvailable(state, now);
  const quickIdlePreview = Math.floor(
    idleIncome(effectiveIdleStage, QUICK_IDLE_MINUTES, config) * mods.idleMult,
  );
  const bondInfo = getLineupBonds(state, config, heroes);
  const autoPushStage = isEndless
    ? state.maxStage + 1
    : Math.min(stages.length, state.maxStage + 1);
  const allCleared = !isEndless && state.maxStage >= stages.length;

  const dailyRedDots = getDailyRedDotCount(state, now);
  const towerMaxFloor = state.towerMaxFloor ?? 0;
  const towerUnlocked = state.maxStage >= TOWER_UNLOCK_STAGE || towerMaxFloor > 0;
  const towerSalaryDot = isTowerSalaryAvailable(state, now);
  const chestCount = totalChestCount(state.chests);
  const pendingChestCount = totalChestCount(state.pendingChests);
  const eventDots = getEventsRedDotCount(state, now);
  const weeklyInfo = getWeeklyEventInfo(now);
  const convoyLeft = Math.max(
    0,
    DEFAULT_ECONOMY_CONFIG.convoy.dailyLimit - (state.economy?.convoyRunsUsed ?? 0),
  );
  const marketRemainMin = Math.max(
    1,
    Math.ceil(
      (getMarketNextRefreshTs(now, DEFAULT_ECONOMY_CONFIG.blackMarket.cycleHours) - now) /
        60_000,
    ),
  );
  const marketRemainLabel =
    marketRemainMin >= 60
      ? `${Math.floor(marketRemainMin / 60)}时${marketRemainMin % 60}分`
      : `${marketRemainMin}分`;
  const patrolLeadHero = state.lineup[0] ? heroMap.get(state.lineup[0]) ?? null : null;
  const patrolEnemyHero = stage.enemies[0] ? heroMap.get(stage.enemies[0].heroId) ?? null : null;
  const chestCycleMin = Math.floor(pendingIdle.effectiveMinutes) % 30;
  const chestCyclePct = Math.min(100, Math.round((chestCycleMin / 30) * 100));
  const activeEncounterDef = state.activeEncounter
    ? getEncounterById(state.activeEncounter.id)
    : null;

  return (
    <section className="tab-panel juyitang-panel">
      {/* 聚义堂山寨氛围 Banner */}
      <div className="juyitang-banner" aria-label="水泊梁山聚义堂">
        {!bannerBgFailed && hallBannerBgSrc && (
          <img
            src={hallBannerBgSrc}
            alt=""
            aria-hidden="true"
            className="juyitang-banner-bg"
            onError={() => setBannerBgFailed(true)}
          />
        )}
        <div className="juyitang-banner-scrim" aria-hidden="true" />
        <div className="juyitang-banner-content">
          <div className="juyitang-banner-left">
            <span className="juyitang-banner-seal">忠义堂</span>
            <div>
              <div className="juyitang-banner-title">水泊梁山 · 聚义厅</div>
              <div className="juyitang-banner-sub">
                征战 {stage.chapter} · 战场「{stageBgName}」
              </div>
            </div>
          </div>
          <span className="juyitang-progress-pill">
            {isEndless ? `已克 ${state.maxStage} 关 · 无尽` : `已克 ${state.maxStage} / ${stages.length}`}
          </span>
        </div>
      </div>

      {/* P2-1 庆典活动双入口：7日聚义大礼 + 本地3周循环庆典（含军令兑换坊） */}
      {(onOpenSevenDay || onOpenWeeklyEvent) && (
        <div className="event-banner-strip" aria-label="限时庆典活动">
          {onOpenSevenDay && (
            <button
              type="button"
              className="event-pill-btn event-pill-7d"
              onClick={onOpenSevenDay}
            >
              {eventDots.sevenDay > 0 && (
                <span className="econ-red-dot">{eventDots.sevenDay}</span>
              )}
              <span>🎉 七日聚义大礼</span>
              <small>D1送心愿 · D7送玉匣</small>
            </button>
          )}
          {onOpenWeeklyEvent && (
            <button
              type="button"
              className="event-pill-btn event-pill-weekly"
              onClick={onOpenWeeklyEvent}
            >
              {eventDots.weekly > 0 && (
                <span className="econ-red-dot">{eventDots.weekly}</span>
              )}
              <span>🏮 {weeklyInfo.theme.name}</span>
              <small>{weeklyInfo.theme.badge}</small>
            </button>
          )}
        </div>
      )}

      {/* P2-3 水浒奇遇非打断角标气泡（有奇遇时浮现，点开二选一，绝不打断推图） */}
      {activeEncounterDef && onOpenEncounter && (
        <button
          type="button"
          className="encounter-bubble-banner"
          onClick={onOpenEncounter}
          aria-label={`江湖奇遇：${activeEncounterDef.title}`}
        >
          <span className="encounter-bubble-icon">🎐</span>
          <span className="encounter-bubble-body">
            <strong>江湖奇遇 · {activeEncounterDef.title}</strong>
            <small>{activeEncounterDef.scene} · 点击择一领赏（不打断推图）</small>
          </span>
          <span className="encounter-bubble-cta">前往 ›</span>
        </button>
      )}

      {/* P2-2 主屏轻量自动巡战条（reduced-motion 优雅降级） */}
      <div className="patrol-bar" aria-label="山寨自动巡战实况">
        <div className="patrol-arena">
          <div className="patrol-unit patrol-ally">
            <span className="patrol-dot patrol-dot-ally">⚔️</span>
            <span className="patrol-name">{patrolLeadHero?.name ?? '义军先锋'}</span>
          </div>
          <div className="patrol-clash" aria-hidden="true">
            <span className="patrol-spark">💥</span>
            <span className="patrol-coins">+{Math.max(1, Math.round(ratePerMin))}两/分</span>
          </div>
          <div className="patrol-unit patrol-enemy">
            <span className="patrol-name">{patrolEnemyHero?.name ?? '官军哨探'}</span>
            <span className="patrol-dot patrol-dot-enemy">🛡️</span>
          </div>
        </div>
        <div className="patrol-meta">
          <span>巡战第 {effectiveIdleStage} 关 · 下一木匣 {chestCycleMin}/30分</span>
          <div className="patrol-progress-track" aria-hidden="true">
            <div className="patrol-progress-fill" style={{ width: `${chestCyclePct}%` }} />
          </div>
        </div>
      </div>

      {/* 关卡卡片 */}
      <div className={`paper-card stage-card ${stage.isBoss ? 'stage-card-boss' : ''}`}>
        <div className="stage-header">
          <div className="stage-badges-row">
            <span className="chapter-tag">{stage.chapter}</span>
            <span className="stage-scene-tag">{stageBgName}</span>
            {stage.isBoss && <span className="boss-badge">🔥 首领关</span>}
            {!stage.isBoss && stage.isElite && <span className="elite-badge">⚡ 精英关</span>}
            {stage.affix && <span className="affix-badge">词缀·{stage.affix}</span>}
            {isCleared && <span className="cleared-badge">已通关</span>}
          </div>
          <div className="stage-nav">
            {maxUnlockedStage > 15 && (
              <button
                type="button"
                className="btn-icon"
                disabled={clampedStageId <= 1}
                onClick={() => onSelectStage(Math.max(1, clampedStageId - 10))}
                aria-label="后退10关"
                title="后退 10 关"
              >
                «
              </button>
            )}
            <button
              type="button"
              className="btn-icon"
              disabled={clampedStageId <= 1}
              onClick={() => onSelectStage(clampedStageId - 1)}
              aria-label="上一关"
            >
              ‹
            </button>
            <span className="stage-index">第 {stage.id} 关</span>
            <button
              type="button"
              className="btn-icon"
              disabled={clampedStageId >= maxUnlockedStage}
              onClick={() => onSelectStage(clampedStageId + 1)}
              aria-label="下一关"
            >
              ›
            </button>
          </div>
        </div>

        <h2 className="stage-title">
          {stage.name}{' '}
          <span className="stage-power-hint">敌阵战力约 {stagePower.toLocaleString()}</span>
        </h2>

        <div className="stage-reward-line">
          {isFirstClear ? (
            <span>
              🏆 首通奖励：<strong>+{previewReward.toLocaleString()} 两银子</strong>
              {previewTalismans > 0 && (
                <strong className="stage-talisman-bonus">
                  {' '}
                  · 📜 天书符 +{previewTalismans}
                </strong>
              )}
            </span>
          ) : (
            <span className="muted-small">
              ⚔️ 演武复盘：<strong>0 额外收益</strong>（仅作阵容与 DPS 测试）
            </span>
          )}
          {clampedStageId < maxUnlockedStage && (
            <button
              type="button"
              className="link-btn"
              onClick={() => onSelectStage(maxUnlockedStage)}
            >
              前往最新关（第 {maxUnlockedStage} 关）
            </button>
          )}
        </div>

        <div className="enemy-section">
          <div className="section-mini-label">敌阵五将</div>
          <div className="enemy-grid">
            {stage.enemies.map((enemy, idx) => {
              const def = heroMap.get(enemy.heroId);
              return (
                <div key={`${enemy.heroId}-${idx}`} className="enemy-chip">
                  <span className="enemy-name">{def?.name ?? enemy.heroId}</span>
                  <span className="enemy-meta">Lv.{enemy.level}</span>
                </div>
              );
            })}
          </div>
        </div>

        {state.lineup.length === 0 ? (
          <div className="inline-warning">
            当前未上阵任何好汉，请先前往「好汉」页派遣出战人马。
          </div>
        ) : null}

        <button
          type="button"
          className="btn-primary challenge-btn"
          disabled={state.lineup.length === 0}
          onClick={() => onChallenge(stage.id)}
        >
          ⚔️ {isCleared ? '演武复盘（无额外收益）' : '出兵挑战'}
        </button>
      </div>

      {/* 江湖营生快捷入口：试炼塔 / 日课 / 生辰纲 / 限时黑市 */}
      <div className="econ-activity-strip econ-activity-strip-4" aria-label="江湖营生活动">
        {onOpenTower && (
          <button
            type="button"
            className="econ-tile econ-tile-tower"
            onClick={onOpenTower}
          >
            {towerSalaryDot && (
              <span className="econ-red-dot" aria-label="镇塔俸禄可领取">
                俸
              </span>
            )}
            <span className="econ-tile-icon">🏯</span>
            <strong className="econ-tile-title">聚义试炼塔</strong>
            <span className="econ-tile-sub">
              {towerUnlocked
                ? `${towerMaxFloor}/${TOWER_MAX_FLOOR} 层`
                : `第${TOWER_UNLOCK_STAGE}关解锁`}
            </span>
          </button>
        )}

        {onOpenChests && (
          <button
            type="button"
            className="econ-tile econ-tile-chest"
            onClick={onOpenChests}
          >
            {chestCount > 0 && (
              <span className="econ-red-dot" aria-label={`${chestCount}个宝箱可开启`}>
                {chestCount > 99 ? '99+' : chestCount}
              </span>
            )}
            <span className="econ-tile-icon">🎁</span>
            <strong className="econ-tile-title">梁山宝箱</strong>
            <span className="econ-tile-sub">
              {chestCount > 0 ? `可开 ${chestCount} 个` : `积分 ${state.chestPoints ?? 0}/1000`}
            </span>
          </button>
        )}

        <button
          type="button"
          className="econ-tile"
          onClick={onOpenDailyTasks}
        >
          {dailyRedDots > 0 && (
            <span className="econ-red-dot" aria-label={`${dailyRedDots}项可领取`}>
              {dailyRedDots}
            </span>
          )}
          <span className="econ-tile-icon">📋</span>
          <strong className="econ-tile-title">梁山日课</strong>
          <span className="econ-tile-sub">
            {dailyRedDots > 0 ? `${dailyRedDots}项可领` : '领银两军令'}
          </span>
        </button>

        <button
          type="button"
          className="econ-tile"
          onClick={onOpenConvoy}
        >
          <span className="econ-tile-icon">💰</span>
          <strong className="econ-tile-title">智取生辰纲</strong>
          <span className="econ-tile-sub">
            {convoyLeft > 0 ? `今日剩 ${convoyLeft} 次` : '今日已完成'}
          </span>
        </button>

        <button
          type="button"
          className="econ-tile econ-tile-market"
          onClick={onOpenBlackMarket}
        >
          <span className="econ-tile-icon">🕯️</span>
          <strong className="econ-tile-title">限时黑市</strong>
          <span className="econ-tile-sub">⏳ {marketRemainLabel}换货</span>
        </button>
      </div>

      {/* 出战阵容速览 */}
      <div className="paper-card lineup-summary-card">
        <div className="card-title-row">
          <h3>出战阵容（{state.lineup.length} / 5）</h3>
          <button
            type="button"
            className="btn-secondary formation-entry-btn"
            onClick={() => onOpenFormation(0)}
          >
            🧭 排兵布阵
          </button>
        </div>
        <div className="lineup-bond-subrow">
          {bondInfo.details.length > 0 || bondInfo.combos.length > 0 ? (
            <div className="bond-list">
              {bondInfo.details.map((b) => (
                <span key={b.faction} className="bond-tag">
                  {b.faction}×{b.count} +{Math.round(b.bonus * 100)}%
                </span>
              ))}
              {bondInfo.combos.map((c) => (
                <span key={c.id} className="combo-tag" title={c.desc}>
                  ✨{c.name} +{Math.round(c.bonus * 100)}%
                </span>
              ))}
            </div>
          ) : (
            <span className="muted-small">同阵营 2/3/5 人或经典水浒组合激活羁绊</span>
          )}
          <span className="muted-small">1–2前排抗伤 · 3–5后排输出辅助</span>
        </div>
        <div className="lineup-strip">
          {Array.from({ length: 5 }).map((_, idx) => {
            const heroId = state.lineup[idx];
            const hero = heroId ? heroMap.get(heroId) : null;
            const entry = heroId ? state.roster[heroId] : null;
            const slotMeta = FORMATION_SLOTS[idx];
            const isHolo = Boolean(hero && entry && isHoloStar(entry.star, config));
            return (
              <button
                key={idx}
                type="button"
                className={`lineup-slot lineup-slot-clickable ${
                  hero ? 'lineup-slot-filled' : ''
                } ${slotMeta.row === 'front' ? 'lineup-slot-front' : 'lineup-slot-back'} ${
                  isHolo ? 'holo-card lineup-slot--holo' : ''
                }`}
                style={isHolo && hero ? heroAuraVars(hero.id) : undefined}
                onClick={() => onOpenFormation(idx)}
                title={`点击调整 ${slotMeta.label}（${slotMeta.rowLabel}）`}
              >
                <span className={`slot-row-pill slot-row-${slotMeta.row}`}>
                  {slotMeta.shortLabel}
                </span>
                {hero && entry ? (
                  <>
                    <span className="slot-name">{hero.name}</span>
                    <span className="slot-sub">
                      Lv.{entry.level} · {entry.star}★
                    </span>
                    {isHolo && (
                      <span className="holo-seal holo-seal--mini">炫彩金卡</span>
                    )}
                  </>
                ) : (
                  <span className="slot-empty">空位</span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* 挂机收益卡片 */}
      <div className="paper-card idle-card">
        <div className="card-title-row">
          <h3>⏳ 山寨挂机</h3>
          <span className="idle-rate-badge">{ratePerMin.toFixed(1)} 银两/分</span>
        </div>
        <div className="idle-info-row">
          <div>
            <div className="muted-small">
              按第 {effectiveIdleStage} 关计息（{config.offlineCapHours > 0 ? `离线封顶 ${config.offlineCapHours} 小时` : '离线收益不封顶'}）
            </div>
            <div className="muted-small">
              上次结算：{formatTime(state.lastTickTs)} · 已累积约{' '}
              {Math.floor(pendingIdle.effectiveMinutes)} 分
            </div>
            <div className="muted-small">
              离线自动闯关：
              {allCleared
                ? '已通关全部关卡，离线只挂机'
                : `离线时自动挑战第 ${autoPushStage} 关，失败自动重试`}
            </div>
            <div className="idle-pending-line">
              待领取：<strong>{pendingSilver.toLocaleString()}</strong> 两
              {pendingChestCount > 0 && (
                <strong> · 🎁宝箱 +{pendingChestCount}</strong>
              )}
              <span className="muted-small">（点领取才入账，离线也照常累积）</span>
            </div>
            {quickToast && <div className="quick-idle-toast">{quickToast}</div>}
          </div>
          <div className="idle-btn-stack">
            <button
              type="button"
              className="btn-secondary"
              disabled={pendingSilver <= 0}
              onClick={onManualCollectIdle}
            >
              {pendingSilver > 0
                ? `领取 +${pendingSilver.toLocaleString()} 两`
                : '积攒中...'}
            </button>
            {onClaimQuickIdle && (
              <button
                type="button"
                className={quickIdleReady ? 'btn-gold quick-idle-btn' : 'btn-secondary quick-idle-btn'}
                disabled={!quickIdleReady}
                onClick={() => {
                  const res = onClaimQuickIdle();
                  if (res.ok) {
                    setQuickToast(`⚡ 急行军大捷！立领 +${res.silverGained.toLocaleString()} 两银子`);
                  } else if (res.error) {
                    setQuickToast(res.error);
                  }
                }}
              >
                {quickIdleReady
                  ? `⚡ 免费急行军 (+${quickIdlePreview.toLocaleString()} 两)`
                  : '⚡ 今日急行军已用'}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* 推荐阵容参考 */}
      <div className="paper-card formations-card">
        <button
          type="button"
          className="collapse-toggle"
          onClick={() => setShowFormations((prev) => !prev)}
          aria-expanded={showFormations}
        >
          <span>📋 梁山五套示例阵容参考</span>
          <span>{showFormations ? '收起 ▲' : '展开 ▼'}</span>
        </button>

        {showFormations && (
          <div className="formations-list">
            {SAMPLE_FORMATIONS.map((f) => (
              <div key={f.name} className="formation-item">
                <div className="formation-head">
                  <strong>{f.name}</strong>
                  <span className="bond-tag">{f.faction}</span>
                </div>
                <div className="formation-members">{f.members}</div>
                <div className="muted-small">{f.desc}</div>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
