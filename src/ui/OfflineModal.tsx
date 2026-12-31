import { MAX_CONSECUTIVE_LOSSES } from '../engine/offline.ts';
import type { OfflineAutoPushReport, OfflineSettleResult } from '../engine/types.ts';

interface OfflineModalProps {
  settle: OfflineSettleResult;
  capHours: number;
  totalStages: number;
  /** 当前待领取总额（含本次离线收益） */
  pendingSilver: number;
  /** 收入囊中：领取全部待领银两 */
  onClaim: () => void;
  /** 稍后再领：关闭弹窗，待领银两保留 */
  onClose: () => void;
}

function stopReasonText(push: OfflineAutoPushReport, totalStages: number): string {
  switch (push.stoppedReason) {
    case 'stuck':
      return `第 ${push.endStage + 1} 关连续 ${MAX_CONSECUTIVE_LOSSES} 场未过，停止自动闯关，剩余时间转为挂机`;
    case 'all_cleared':
      return `已通关全部 ${totalStages} 关，剩余时间转为挂机`;
    case 'battle_cap':
      return '单次离线自动闯关已达场次上限，剩余时间转为挂机';
    case 'time':
    default:
      return '';
  }
}

export default function OfflineModal({
  settle,
  capHours,
  totalStages,
  pendingSilver,
  onClaim,
  onClose,
}: OfflineModalProps) {
  const totalMins = Math.floor(settle.effectiveMinutes);
  const hours = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  const push = settle.push;
  const stopNote = push ? stopReasonText(push, totalStages) : '';

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="离线挂机结算">
      <div className="modal-card offline-modal">
        <div className="modal-header">
          <span className="modal-seal">挂机</span>
          <h2>山寨收成</h2>
        </div>

        <p className="offline-headline">
          寨里又添了 <strong>{settle.silver.toLocaleString()}</strong> 两银子：
          离线 {hours} 小时 {mins} 分{capHours > 0 ? `（封顶 ${capHours} 小时）` : '（收益不封顶）'}
        </p>

        {capHours > 0 && settle.capped && (
          <p className="offline-cap-note">
            ⏳ 离线时长已达 {capHours} 小时封顶上限，记得常回聚义堂收菜点卯！
          </p>
        )}

        {push && (
          <div className="offline-report">
            <div className="offline-report-title">离线自动闯关</div>
            <div className="offline-report-row">
              <span>已克关卡</span>
              <strong>
                {push.startStage} → {push.endStage} 关
              </strong>
            </div>
            <div className="offline-report-row">
              <span>战绩</span>
              <strong>
                {push.battles} 场（胜 {push.wins} · 负 {push.losses}）
              </strong>
            </div>
            {push.clearedStages.length > 0 && (
              <div className="offline-report-row">
                <span>新通关</span>
                <strong>第 {push.clearedStages.join('、')} 关</strong>
              </div>
            )}
            <div className="offline-report-row">
              <span>战利品</span>
              <strong>
                +{push.battleSilver.toLocaleString()} 两
                {(settle.battleTokens ?? 0) > 0 ? ` · 🎖️+${settle.battleTokens}` : ''}
                {(settle.battleTalismans ?? 0) > 0 ? ` · 📜+${settle.battleTalismans}` : ''}
              </strong>
            </div>
            {stopNote && <div className="offline-report-note">{stopNote}</div>}
          </div>
        )}

        <div className="offline-report">
          <div className="offline-report-title">挂机收益</div>
          <div className="offline-report-row">
            <span>计息时长</span>
            <strong>{totalMins} 分</strong>
          </div>
          <div className="offline-report-row">
            <span>挂机所得</span>
            <strong>
              +{settle.idleSilver.toLocaleString()} 两
              {(settle.chestsCount ?? 0) > 0 ? ` · 🎁宝箱 +${settle.chestsCount}` : ''}
            </strong>
          </div>
        </div>

        <p className="offline-pending">
          待领取合计 <strong>{pendingSilver.toLocaleString()}</strong> 两
          <span className="offline-pending-hint">（点「收入囊中」才入账，也可稍后在聚义堂领取）</span>
        </p>

        <div className="offline-actions">
          <button type="button" className="btn-primary full-width" onClick={onClaim}>
            收入囊中 +{pendingSilver.toLocaleString()} 两
          </button>
          <button type="button" className="btn-secondary full-width" onClick={onClose}>
            稍后再领
          </button>
        </div>
      </div>
    </div>
  );
}
