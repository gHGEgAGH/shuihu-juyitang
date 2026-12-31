import { useEffect, useMemo, useState } from 'react';
import {
  CHEST_CONFIG,
  CHEST_CYCLE_POINTS,
  normalizeChestBag,
  totalChestCount,
  type ChestOpenOutcome,
  type ChestTier,
} from '../engine/chests.ts';
import { idleRatePerMin } from '../engine/progress.ts';
import type { EquipDef, GameConfig, HeroDef } from '../engine/types.ts';
import type { OpenChestActionResult, PlayerState } from '../state/gameState.ts';
import { getModeModifiers } from '../state/gameState.ts';
import { sfx } from './sfx.ts';

interface ChestModalProps {
  state: PlayerState;
  config: GameConfig;
  heroes: ReadonlyArray<HeroDef>;
  equipmentDefs: ReadonlyArray<EquipDef>;
  onOpenChest: (tier: ChestTier, count: number | 'all') => OpenChestActionResult;
  onClose: () => void;
}

export default function ChestModal({
  state,
  config,
  heroes,
  equipmentDefs,
  onOpenChest,
  onClose,
}: ChestModalProps) {
  const [lastOutcome, setLastOutcome] = useState<ChestOpenOutcome | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2600);
    return () => window.clearTimeout(t);
  }, [toast]);

  const heroMap = useMemo(() => new Map(heroes.map((h) => [h.id, h])), [heroes]);
  const equipMap = useMemo(
    () => new Map(equipmentDefs.map((e) => [e.id, e])),
    [equipmentDefs],
  );
  const bag = normalizeChestBag(state.chests);
  const totalCount = totalChestCount(bag);
  const points = state.chestPoints ?? 0;
  const round = state.chestRound ?? 1;
  const pct = Math.min(100, (points / CHEST_CYCLE_POINTS) * 100);
  const mods = getModeModifiers(state.mode);
  const idleRate = idleRatePerMin(Math.max(1, state.maxStage), config);

  const handleOpen = (tier: ChestTier, count: number | 'all') => {
    const res = onOpenChest(tier, count);
    if (!res.ok || !res.outcome) {
      setToast(res.error ?? '开启失败');
      return;
    }
    setLastOutcome(res.outcome);
    if (res.outcome.milestonesTriggered.length > 0 || tier === 'gold' || tier === 'jade') {
      sfx.victory();
    } else {
      sfx.gacha(res.outcome.heroShardIds.length > 0 ? 'SSR' : 'SR');
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="梁山战利品宝箱"
      onClick={onClose}
    >
      <div
        className="modal-card econ-modal-card chest-modal-card"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="econ-modal-head">
          <div className="econ-head-left">
            <span className="modal-seal">宝箱</span>
            <div>
              <h2>梁山战利品宝箱</h2>
              <div className="muted-small">
                现有 <strong>{totalCount}</strong> 个宝箱 · 银两随第 {Math.max(1, state.maxStage)} 关挂机速率动态折算
              </div>
            </div>
          </div>
          <button type="button" className="btn-icon" aria-label="关闭" onClick={onClose}>
            ×
          </button>
        </div>

        {toast && <div className="formation-toast">{toast}</div>}

        {/* 积分循环保底条 */}
        <div className="chest-points-box">
          <div className="chest-points-head">
            <strong>
              🏆 开箱积分循环（第 {round} 轮）
            </strong>
            <span>
              <strong>{points}</strong> / {CHEST_CYCLE_POINTS} 分
            </span>
          </div>
          <div className="chest-points-track">
            <div className="chest-points-fill" style={{ width: `${pct}%` }} />
          </div>
          <div className="chest-milestones-row">
            {CHEST_CONFIG.milestones.map((ms) => {
              const reached = points >= ms.points;
              return (
                <div
                  key={ms.points}
                  className={`chest-ms-chip ${reached ? 'chest-ms-reached' : ''}`}
                  title={`${ms.title}：天书符+${ms.talismans}、军令+${ms.tokens}、返还宝箱×${ms.bonusChestCount}${ms.wishlistShards > 0 ? `、主心愿碎片×${ms.wishlistShards}` : ''}`}
                >
                  <strong>{ms.points}分</strong>
                  <span>
                    📜+{ms.talismans}
                    {ms.wishlistShards > 0 ? ' · 💎玉匣+心愿碎' : ''}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* 最近一次开箱爆发战果 */}
        {lastOutcome && (
          <div className="chest-result-panel" aria-live="polite">
            <div className="chest-result-head">
              <strong>
                ✨ 开启 {lastOutcome.openedCount} 个宝箱（+{lastOutcome.pointsGained} 积分）
              </strong>
            </div>
            <div className="chest-result-chips">
              <span className="chest-gain-chip">
                🪙 银两 +{lastOutcome.silver.toLocaleString()}
              </span>
              {lastOutcome.talismans > 0 && (
                <span className="chest-gain-chip chest-gain-gold">
                  📜 天书符 +{lastOutcome.talismans}
                </span>
              )}
              {lastOutcome.tokens > 0 && (
                <span className="chest-gain-chip">🎖️ 军令 +{lastOutcome.tokens}</span>
              )}
              {lastOutcome.equipDefIds.length > 0 && (
                <span className="chest-gain-chip chest-gain-purple">
                  🗡️ 装备 ×{lastOutcome.equipDefIds.length}（
                  {equipMap.get(lastOutcome.equipDefIds[0])?.name ?? '神兵'}
                  {lastOutcome.equipDefIds.length > 1 ? ' 等' : ''}）
                </span>
              )}
              {lastOutcome.heroShardIds.length > 0 && (
                <span className="chest-gain-chip chest-gain-gold">
                  ⭐ 好汉碎片 ×{lastOutcome.heroShardIds.length}（
                  {heroMap.get(lastOutcome.heroShardIds[0])?.name ?? '天罡'}
                  {lastOutcome.heroShardIds.length > 1 ? ' 等' : ''}）
                </span>
              )}
            </div>
            {lastOutcome.milestonesTriggered.length > 0 && (
              <div className="chest-ms-triggered">
                🎉 触发积分保底：
                {lastOutcome.milestonesTriggered.map((m) => `【${m.title}】`).join(' ')}
                ，额外返还宝箱已自动入袋！
              </div>
            )}
          </div>
        )}

        {/* 5 级宝箱列表 */}
        <div className="chest-tier-list">
          {CHEST_CONFIG.tiers.map((def) => {
            const owned = bag[def.id];
            const estSilver = Math.max(1, Math.round(idleRate * def.idleMinutes * mods.rewardMult));
            return (
              <div key={def.id} className={`chest-tier-row chest-tier-${def.id}`}>
                <div className="chest-tier-info">
                  <div className="chest-tier-title">
                    <span className="chest-tier-icon">{def.icon}</span>
                    <strong>{def.name}</strong>
                    <span className="chest-pts-tag">+{def.points}分</span>
                    <span className="chest-owned-badge">持有 {owned}</span>
                  </div>
                  <div className="muted-small chest-tier-desc">
                    🪙约{estSilver.toLocaleString()}两 · 📜
                    {def.talismanChance >= 1
                      ? `必出${def.talismanMin}~${def.talismanMax}符`
                      : `${Math.round(def.talismanChance * 100)}%出符`}
                    {def.shardPool === 'wishlist' ? ' · ⭐高概率心愿天罡碎' : ''}
                  </div>
                </div>
                <div className="chest-tier-actions">
                  <button
                    type="button"
                    className="btn-secondary chest-btn"
                    disabled={owned < 1}
                    onClick={() => handleOpen(def.id, 1)}
                  >
                    开1个
                  </button>
                  <button
                    type="button"
                    className="btn-primary chest-btn"
                    disabled={owned < 1}
                    onClick={() => handleOpen(def.id, Math.min(10, owned))}
                  >
                    {owned >= 10 ? '连开10个' : `全开(${owned})`}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
