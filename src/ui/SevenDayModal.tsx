import { useEffect, useState } from 'react';
import {
  EVENTS_CONFIG,
  getSevenDayMetricValue,
  type EventRewardBundle,
} from '../engine/events.ts';
import type { ClaimEventRewardResult, PlayerState } from '../state/gameState.ts';
import { getSevenDaySnapshot } from '../state/gameState.ts';

interface SevenDayModalProps {
  state: PlayerState;
  onClaimTask: (taskId: string) => ClaimEventRewardResult;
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
  if (r.equipQuality) parts.push(`🗡️宝品神兵×1`);
  if (r.tokens) parts.push(`🎖️军令×${r.tokens}`);
  if (r.silver) parts.push(`🪙${r.silver.toLocaleString()}`);
  return parts.join(' · ');
}

export default function SevenDayModal({
  state,
  onClaimTask,
  onClose,
}: SevenDayModalProps) {
  const now = Date.now();
  const snap = getSevenDaySnapshot(state, now);
  const unlockedDay = Math.min(7, snap.loginDay);
  const [activeDay, setActiveDay] = useState<number>(unlockedDay);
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

  const claimedSet = new Set(state.sevenDayClaimed ?? []);
  const dayTasks = EVENTS_CONFIG.sevenDayTasks.filter((t) => t.day === activeDay);
  const totalClaimed = claimedSet.size;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="七日聚义大礼"
      onClick={onClose}
    >
      <div
        className="modal-card econ-modal-card event-modal-card"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="econ-modal-head">
          <div className="econ-head-left">
            <span className="modal-seal">七日礼</span>
            <div>
              <h2>七日聚义大礼</h2>
              <div className="muted-small">
                建号第 <strong>{snap.loginDay}</strong> 天 · 已领 {totalClaimed} /{' '}
                {EVENTS_CONFIG.sevenDayTasks.length} 项（D1 送心愿碎 / D3 送宝品神兵 / D7 送玉匣）
              </div>
            </div>
          </div>
          <button type="button" className="btn-icon" aria-label="关闭" onClick={onClose}>
            ×
          </button>
        </div>

        {toast && <div className="formation-toast">{toast}</div>}

        {/* D1 ~ D7 日期标签栏 */}
        <div className="seven-day-tabs" role="tablist" aria-label="七日进度">
          {[1, 2, 3, 4, 5, 6, 7].map((day) => {
            const isUnlocked = day <= snap.loginDay;
            const tasks = EVENTS_CONFIG.sevenDayTasks.filter((t) => t.day === day);
            const hasReady =
              isUnlocked &&
              tasks.some(
                (t) =>
                  !claimedSet.has(t.id) &&
                  getSevenDayMetricValue(t.metric, snap) >= t.target,
              );
            return (
              <button
                key={day}
                type="button"
                role="tab"
                aria-selected={activeDay === day}
                className={`seven-day-tab ${activeDay === day ? 'active' : ''} ${
                  !isUnlocked ? 'locked' : ''
                }`}
                onClick={() => setActiveDay(day)}
              >
                <span>第{day}天</span>
                {hasReady && <i className="seven-day-dot" aria-label="可领" />}
              </button>
            );
          })}
        </div>

        <div className="daily-task-list">
          {dayTasks.map((task) => {
            const isUnlocked = task.day <= snap.loginDay;
            const val = getSevenDayMetricValue(task.metric, snap);
            const isClaimed = claimedSet.has(task.id);
            const canClaim = isUnlocked && !isClaimed && val >= task.target;
            const pct = Math.min(100, Math.round((val / task.target) * 100));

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
                      {Math.min(val, task.target).toLocaleString()} /{' '}
                      {task.target.toLocaleString()}
                    </span>
                  </div>
                  <div className="muted-small">{task.desc}</div>
                  <div className="daily-bar-track">
                    <div className="daily-bar-fill" style={{ width: `${pct}%` }} />
                  </div>
                  <div className="daily-reward-line">奖励：{formatBundle(task.reward)}</div>
                </div>
                <button
                  type="button"
                  className={
                    canClaim ? 'btn-gold daily-claim-btn' : 'btn-secondary daily-claim-btn'
                  }
                  disabled={!canClaim}
                  onClick={() => {
                    const res = onClaimTask(task.id);
                    if (res.ok) {
                      setToast(`领取「${task.title}」：${formatBundle(task.reward)}`);
                    } else if (res.error) {
                      setToast(res.error);
                    }
                  }}
                >
                  {isClaimed ? '已领' : !isUnlocked ? `第${task.day}天解锁` : canClaim ? '领取' : '未达成'}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
