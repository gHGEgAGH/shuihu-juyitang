import { useEffect, useState } from 'react';
import {
  DEFAULT_ECONOMY_CONFIG,
  type ConvoyBattleOutcome,
} from '../engine/economy.ts';
import type { ConvoyChallengeResult, PlayerState } from '../state/gameState.ts';

interface ConvoyModalProps {
  state: PlayerState;
  onRunConvoy: () => ConvoyChallengeResult;
  onOpenFormation: () => void;
  onClose: () => void;
}

export default function ConvoyModal({
  state,
  onRunConvoy,
  onOpenFormation,
  onClose,
}: ConvoyModalProps) {
  const [lastOutcome, setLastOutcome] = useState<{
    outcome: ConvoyBattleOutcome;
    grantedFreeRefresh: boolean;
    isNewRecord: boolean;
  } | null>(null);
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

  const econ = state.economy;
  const limit = DEFAULT_ECONOMY_CONFIG.convoy.dailyLimit;
  const used = econ?.convoyRunsUsed ?? 0;
  const left = Math.max(0, limit - used);
  const bestDmg = econ?.convoyBestDamage ?? 0;

  const handleChallenge = () => {
    const res = onRunConvoy();
    if (!res.ok || !res.outcome) {
      setToast(res.error ?? '挑战失败');
      return;
    }
    setLastOutcome({
      outcome: res.outcome,
      grantedFreeRefresh: Boolean(res.grantedFreeRefresh),
      isNewRecord: Boolean(res.isNewRecord),
    });
    setToast(
      `劫镖大捷！【${res.outcome.tier.name}】获得 +${res.outcome.rewardSilver.toLocaleString()} 两、军令 +${res.outcome.rewardTokens}${
        res.grantedFreeRefresh ? '，另赠黑市免费刷新 ×1！' : ''
      }`,
    );
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="智取生辰纲"
      onClick={onClose}
    >
      <div
        className="modal-card econ-modal-card"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="econ-modal-head">
          <div className="econ-head-left">
            <span className="modal-seal">生辰</span>
            <div>
              <h2>智取生辰纲</h2>
              <div className="muted-small">
                黄泥冈劫镖 · 10 回合总伤害定赏（今日剩余 <strong>{left}/{limit}</strong> 次）
              </div>
            </div>
          </div>
          <button type="button" className="btn-icon" aria-label="关闭" onClick={onClose}>
            ×
          </button>
        </div>

        {toast && <div className="formation-toast">{toast}</div>}

        <div className="convoy-hero-box">
          <div className="convoy-stat-row">
            <div>
              <span className="muted-small">历史最高伤害</span>
              <strong className="convoy-best-num">{bestDmg.toLocaleString()}</strong>
            </div>
            <button
              type="button"
              className="btn-secondary convoy-form-btn"
              onClick={() => {
                onClose();
                onOpenFormation();
              }}
            >
              🧭 换全输出阵
            </button>
          </div>
          <p className="muted-small convoy-tip">
            押镖官军血厚攻低，建议在「排兵布阵」换上高攻爆发与加攻辅助冲更高档位！每日首战额外赠送 <strong>1 次限时黑市免费刷新</strong>。
          </p>
        </div>

        {/* 5 档伤害奖励表 */}
        <div className="convoy-tier-list">
          {DEFAULT_ECONOMY_CONFIG.convoy.tiers.map((tier) => {
            const reached =
              lastOutcome
                ? lastOutcome.outcome.tier.id === tier.id
                : bestDmg >= tier.minDamage && tier.minDamage > 0;
            return (
              <div
                key={tier.id}
                className={`convoy-tier-row ${reached ? 'active' : ''}`}
              >
                <div className="convoy-tier-left">
                  <strong>{tier.name}</strong>
                  <span className="muted-small">
                    伤害 ≥ {tier.minDamage.toLocaleString()}
                  </span>
                </div>
                <div className="convoy-tier-reward">
                  <span>🪙 +{tier.silver.toLocaleString()}</span>
                  <span>🎖️ +{tier.tokens}</span>
                </div>
              </div>
            );
          })}
        </div>

        {/* 最近一次劫镖战报摘要 */}
        {lastOutcome && (
          <div className="convoy-result-card">
            <div className="convoy-result-head">
              <strong>
                本次总伤害：{lastOutcome.outcome.totalDamage.toLocaleString()}
              </strong>
              <span className="convoy-tier-badge">
                {lastOutcome.outcome.tier.name}
                {lastOutcome.isNewRecord ? ' · 新纪录' : ''}
              </span>
            </div>
            <div className="convoy-result-sub">
              战 {lastOutcome.outcome.rounds} 回合 · 入账{' '}
              <strong>+{lastOutcome.outcome.rewardSilver.toLocaleString()} 两</strong> ·{' '}
              <strong>军令 +{lastOutcome.outcome.rewardTokens}</strong>
              {lastOutcome.grantedFreeRefresh && (
                <span className="convoy-bonus-pill">赠黑市免费刷新×1</span>
              )}
            </div>
            <div className="convoy-log-preview">
              {lastOutcome.outcome.log
                .filter((l) => l.actorSide === 'ally' && l.damage && l.damage > 0)
                .slice(-4)
                .map((entry, idx) => (
                  <div key={idx} className="muted-small">
                    [R{entry.round}] {entry.detail}
                  </div>
                ))}
            </div>
          </div>
        )}

        <button
          type="button"
          className="btn-primary full-width convoy-go-btn"
          disabled={left <= 0 || state.lineup.length === 0}
          onClick={handleChallenge}
        >
          {left > 0
            ? `⚔️ 立即劫镖（剩余 ${left} 次）`
            : '今日生辰纲次数已用尽，明日再来'}
        </button>
      </div>
    </div>
  );
}
