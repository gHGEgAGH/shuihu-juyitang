import { useEffect, useState } from 'react';
import {
  effectiveTokenExchangeCost,
  EVENTS_CONFIG,
  getWeeklyEventInfo,
  syncWeeklyEventState,
  type EventRewardBundle,
} from '../engine/events.ts';
import type { ClaimEventRewardResult, PlayerState } from '../state/gameState.ts';

interface WeeklyEventModalProps {
  state: PlayerState;
  onClaimMilestone: (milestoneId: string) => ClaimEventRewardResult;
  onBuyTokenOffer: (offerId: string) => ClaimEventRewardResult;
  onClose: () => void;
}

const CHEST_NAME: Readonly<Record<string, string>> = {
  wood: '木匣',
  iron: '铁箱',
  silver: '银箱',
  gold: '金箱',
  jade: '玉匣',
};

function formatBundle(r: EventRewardBundle): string {
  const parts: string[] = [];
  if (r.talismans) parts.push(`📜天书符×${r.talismans}`);
  if (r.wishlistShards) parts.push(`⭐主心愿碎×${r.wishlistShards}`);
  if (r.chestTier && r.chestCount) {
    parts.push(`🎁${CHEST_NAME[r.chestTier] ?? '箱'}×${r.chestCount}`);
  }
  if (r.tokens) parts.push(`🎖️军令×${r.tokens}`);
  if (r.silver) parts.push(`🪙${r.silver.toLocaleString()}`);
  return parts.join(' · ');
}

export default function WeeklyEventModal({
  state,
  onClaimMilestone,
  onBuyTokenOffer,
  onClose,
}: WeeklyEventModalProps) {
  const now = Date.now();
  const info = getWeeklyEventInfo(now);
  const weekly = syncWeeklyEventState(state.weeklyEvent, now);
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

  const maxTarget =
    info.theme.milestones[info.theme.milestones.length - 1]?.target ?? 1000;
  const pct = Math.min(100, Math.round((weekly.score / maxTarget) * 100));

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="周循环庆典"
      onClick={onClose}
    >
      <div
        className="modal-card econ-modal-card event-modal-card"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="econ-modal-head">
          <div className="econ-head-left">
            <span className="modal-seal">周庆典</span>
            <div>
              <h2>
                {info.theme.name}{' '}
                <span className="weekly-badge">{info.theme.badge}</span>
              </h2>
              <div className="muted-small">
                自然周 {info.weekKey}（开箱周 → 寻访周 → 鬼市周三周轮换）
              </div>
            </div>
          </div>
          <button type="button" className="btn-icon" aria-label="关闭" onClick={onClose}>
            ×
          </button>
        </div>

        {toast && <div className="formation-toast">{toast}</div>}

        <div className="weekly-hero-banner">
          <p className="muted-small">{info.theme.desc}</p>
          <div className="chest-points-head">
            <span>本周进度（{info.theme.scoreUnit}）</span>
            <strong>
              {weekly.score.toLocaleString()} / {maxTarget.toLocaleString()}
            </strong>
          </div>
          <div className="chest-points-track">
            <div className="chest-points-fill" style={{ width: `${pct}%` }} />
          </div>
        </div>

        {/* 5 档周庆典达标奖励 */}
        <div className="daily-task-list">
          {info.theme.milestones.map((ms) => {
            const isClaimed = weekly.claimed.includes(ms.id);
            const canClaim = !isClaimed && weekly.score >= ms.target;
            return (
              <div
                key={ms.id}
                className={`daily-task-row ${canClaim ? 'ready' : ''} ${
                  isClaimed ? 'claimed' : ''
                }`}
              >
                <div className="daily-task-info">
                  <div className="daily-task-title-row">
                    <strong>{ms.title}</strong>
                    <span className="muted-small">
                      需 {ms.target.toLocaleString()} {info.theme.scoreUnit}
                    </span>
                  </div>
                  <div className="daily-reward-line">奖励：{formatBundle(ms.reward)}</div>
                </div>
                <button
                  type="button"
                  className={
                    canClaim ? 'btn-gold daily-claim-btn' : 'btn-secondary daily-claim-btn'
                  }
                  disabled={!canClaim}
                  onClick={() => {
                    const res = onClaimMilestone(ms.id);
                    if (res.ok) {
                      setToast(`领取「${ms.title}」：${formatBundle(ms.reward)}`);
                    } else if (res.error) {
                      setToast(res.error);
                    }
                  }}
                >
                  {isClaimed ? '已领' : canClaim ? '领取' : '未达成'}
                </button>
              </div>
            );
          })}
        </div>

        {/* 常驻军令兑换坊（解决满阶后期军令结余出口，鬼市周全场 7 折！） */}
        <div className="token-shop-section">
          <div className="section-mini-label">
            🎖️ 军令兑换坊（现有军令：{state.tokens.toLocaleString()}
            {info.type === 'market_week' ? ' · 本周鬼市 7 折特惠！' : ''}）
          </div>
          <div className="token-shop-grid">
            {EVENTS_CONFIG.tokenExchangeShop.map((offer) => {
              const { cost, discounted } = effectiveTokenExchangeCost(offer, now);
              const bought = weekly.shopBought[offer.id] ?? 0;
              const left = Math.max(0, offer.weeklyLimit - bought);
              const canBuy = left > 0 && state.tokens >= cost;
              return (
                <div key={offer.id} className="token-shop-card">
                  <div className="token-shop-top">
                    <strong>{offer.title}</strong>
                    <span className="muted-small">
                      本周余 {left}/{offer.weeklyLimit}
                    </span>
                  </div>
                  <div className="muted-small">{offer.desc}</div>
                  <button
                    type="button"
                    className={canBuy ? 'btn-primary token-shop-btn' : 'btn-secondary token-shop-btn'}
                    disabled={!canBuy}
                    onClick={() => {
                      const res = onBuyTokenOffer(offer.id);
                      if (res.ok) {
                        setToast(`兑换成功：获得 ${offer.title}！`);
                      } else if (res.error) {
                        setToast(res.error);
                      }
                    }}
                  >
                    {left <= 0
                      ? '本周已兑完'
                      : `🎖️ ${cost} 军令兑换${discounted ? ' (7折)' : ''}`}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
