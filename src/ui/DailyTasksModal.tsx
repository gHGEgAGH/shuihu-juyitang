import { useEffect, useState } from 'react';
import {
  DEFAULT_ECONOMY_CONFIG,
  economyStageSilverScale,
  type DailyTaskId,
  type EconomyReward,
} from '../engine/economy.ts';
import { getModeModifiers, type PlayerState } from '../state/gameState.ts';

interface DailyTasksModalProps {
  state: PlayerState;
  onClaimTask: (taskId: DailyTaskId) => {
    ok: boolean;
    reward?: EconomyReward;
    error?: string;
  };
  onClaimMilestone: (milestoneId: string) => {
    ok: boolean;
    reward?: EconomyReward;
    error?: string;
  };
  onClose: () => void;
}

function formatReward(r: EconomyReward, silverScale = 1): string {
  const parts: string[] = [];
  const silver = Math.round(r.silver * silverScale);
  if (silver > 0) parts.push(`🪙${silver.toLocaleString()}`);
  if (r.tokens > 0) parts.push(`🎖️军令×${r.tokens}`);
  if (r.minions > 0) parts.push(`⚔️喽啰×${r.minions}`);
  if (r.talismans && r.talismans > 0) parts.push(`📜天书符×${r.talismans}`);
  return parts.join(' · ');
}

export default function DailyTasksModal({
  state,
  onClaimTask,
  onClaimMilestone,
  onClose,
}: DailyTasksModalProps) {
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
    const t = window.setTimeout(() => setToast(null), 2400);
    return () => window.clearTimeout(t);
  }, [toast]);

  const econ = state.economy;
  const claimedCount = econ?.dailyClaimed.length ?? 0;
  const silverScale =
    economyStageSilverScale(state.maxStage) * getModeModifiers(state.mode).rewardMult;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="梁山日课"
      onClick={onClose}
    >
      <div
        className="modal-card econ-modal-card"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="econ-modal-head">
          <div className="econ-head-left">
            <span className="modal-seal">日课</span>
            <div>
              <h2>梁山日课</h2>
              <div className="muted-small">
                已完成并领取 {claimedCount} / {DEFAULT_ECONOMY_CONFIG.dailyTasks.length} 项（每日零点重置）
              </div>
            </div>
          </div>
          <button type="button" className="btn-icon" aria-label="关闭" onClick={onClose}>
            ×
          </button>
        </div>

        {toast && <div className="formation-toast">{toast}</div>}

        {/* 里程碑宝箱 */}
        <div className="daily-milestone-row">
          {DEFAULT_ECONOMY_CONFIG.dailyMilestones.map((m) => {
            const isClaimed = Boolean(econ?.milestonesClaimed.includes(m.id));
            const canClaim = !isClaimed && claimedCount >= m.needClaimed;
            return (
              <div
                key={m.id}
                className={`daily-milestone-card ${canClaim ? 'ready' : ''} ${
                  isClaimed ? 'claimed' : ''
                }`}
              >
                <div className="daily-milestone-top">
                  <strong>🎁 {m.title}</strong>
                  <span className="muted-small">
                    {Math.min(claimedCount, m.needClaimed)}/{m.needClaimed}
                  </span>
                </div>
                <div className="daily-reward-line">{formatReward(m.reward, silverScale)}</div>
                <button
                  type="button"
                  className={canClaim ? 'btn-primary daily-btn' : 'btn-secondary daily-btn'}
                  disabled={!canClaim}
                  onClick={() => {
                    const res = onClaimMilestone(m.id);
                    if (res.ok && res.reward) {
                      setToast(`领取「${m.title}」：${formatReward(res.reward)}`);
                    } else if (res.error) {
                      setToast(res.error);
                    }
                  }}
                >
                  {isClaimed ? '已开启' : canClaim ? '开启宝箱' : '未达成'}
                </button>
              </div>
            );
          })}
        </div>

        {/* 5 项每日任务 */}
        <div className="daily-task-list">
          {DEFAULT_ECONOMY_CONFIG.dailyTasks.map((task) => {
            const prog = econ?.dailyProgress[task.id] ?? 0;
            const isClaimed = Boolean(econ?.dailyClaimed.includes(task.id));
            const canClaim = !isClaimed && prog >= task.target;
            const pct = Math.min(100, Math.round((prog / task.target) * 100));

            return (
              <div
                key={task.id}
                className={`daily-task-row ${canClaim ? 'ready' : ''} ${
                  isClaimed ? 'claimed' : ''
                }`}
              >
                <div className="daily-task-info">
                  <div className="daily-task-title-row">
                    <strong>{task.title}</strong>
                    <span className="muted-small">
                      {Math.min(prog, task.target)} / {task.target}
                    </span>
                  </div>
                  <div className="muted-small">{task.desc}</div>
                  <div className="daily-bar-track">
                    <div className="daily-bar-fill" style={{ width: `${pct}%` }} />
                  </div>
                  <div className="daily-reward-line">
                    奖励：{formatReward(task.reward, silverScale)}
                  </div>
                </div>
                <button
                  type="button"
                  className={canClaim ? 'btn-primary daily-claim-btn' : 'btn-secondary daily-claim-btn'}
                  disabled={!canClaim}
                  onClick={() => {
                    const res = onClaimTask(task.id);
                    if (res.ok && res.reward) {
                      setToast(`领取「${task.title}」：${formatReward(res.reward)}`);
                    } else if (res.error) {
                      setToast(res.error);
                    }
                  }}
                >
                  {isClaimed ? '已领' : canClaim ? '领取' : '进行中'}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
