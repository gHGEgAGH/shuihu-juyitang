import { useEffect, useState } from 'react';
import {
  DEFAULT_ECONOMY_CONFIG,
  type ConvoyBattleOutcome,
} from '../engine/economy.ts';
import type { ConvoyChallengeResult, PlayerState } from '../state/gameState.ts';

interface ConvoyModalProps {
  state: PlayerState;
  onRunConvoy: () => ConvoyChallengeResult;
  onStartConvoyBattle?: () => { ok: boolean; error?: string };
  onReplayConvoyBattle?: (res: ConvoyChallengeResult) => void;
  onOpenFormation: () => void;
  onClose: () => void;
}

const CHEST_LABELS: Readonly<Record<string, string>> = {
  wood: '木匣',
  iron: '铁箱',
  silver: '银箱',
  gold: '金箱',
  jade: '玉匣',
};

export default function ConvoyModal({
  state,
  onRunConvoy,
  onStartConvoyBattle,
  onReplayConvoyBattle,
  onOpenFormation,
  onClose,
}: ConvoyModalProps) {
  const [lastOutcome, setLastOutcome] = useState<{
    result: ConvoyChallengeResult;
    outcome: ConvoyBattleOutcome;
    grantedFreeRefresh: boolean;
    isNewRecord: boolean;
  } | null>(null);
  const [showFullLog, setShowFullLog] = useState(false);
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
      result: res,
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

        {/* 10 档伤害奖励表（上限破亿伤害） */}
        <div className="convoy-tier-list convoy-tier-list-10">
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
                  {(tier.talismans ?? 0) > 0 && <span>📜 +{tier.talismans}</span>}
                  {tier.chestTier && (
                    <span>
                      🎁 {CHEST_LABELS[tier.chestTier] ?? '箱'}×{tier.chestCount ?? 1}
                    </span>
                  )}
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
              {lastOutcome.outcome.rewardTalismans > 0 && (
                <strong> · 📜天书符 +{lastOutcome.outcome.rewardTalismans}</strong>
              )}
              {' · '}
              <strong>
                🎁 {CHEST_LABELS[lastOutcome.outcome.chestTier] ?? '宝箱'}×
                {lastOutcome.outcome.chestCount}
              </strong>
              {lastOutcome.grantedFreeRefresh && (
                <span className="convoy-bonus-pill">赠黑市免费刷新×1</span>
              )}
            </div>
            <div className="convoy-log-preview">
              <div className="convoy-log-toolbar">
                <button
                  type="button"
                  className="link-btn"
                  onClick={() => setShowFullLog((v) => !v)}
                >
                  {showFullLog ? '收起战报明细 ▲' : '展开 10 回合快放明细 ▼'}
                </button>
                {onReplayConvoyBattle && (
                  <button
                    type="button"
                    className="link-btn convoy-replay-link"
                    onClick={() => onReplayConvoyBattle(lastOutcome.result)}
                  >
                    🎬 全屏回放本次战报
                  </button>
                )}
              </div>
              {lastOutcome.outcome.log
                .filter((l) => l.actorSide === 'ally' && l.damage && l.damage > 0)
                .slice(showFullLog ? 0 : -4)
                .map((entry, idx) => (
                  <div key={idx} className="muted-small">
                    [R{entry.round}] {entry.detail}
                  </div>
                ))}
            </div>
          </div>
        )}

        <div className="convoy-action-row">
          <button
            type="button"
            className="btn-primary convoy-go-btn"
            disabled={left <= 0 || state.lineup.length === 0}
            onClick={handleChallenge}
          >
            {left > 0
              ? `⚡ 极速劫镖（剩 ${left} 次）`
              : '今日次数已用尽'}
          </button>
          {onStartConvoyBattle && (
            <button
              type="button"
              className="btn-secondary convoy-stage-btn"
              disabled={left <= 0 || state.lineup.length === 0}
              onClick={() => {
                const res = onStartConvoyBattle();
                if (!res.ok && res.error) setToast(res.error);
              }}
            >
              🎬 全屏舞台播报
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
