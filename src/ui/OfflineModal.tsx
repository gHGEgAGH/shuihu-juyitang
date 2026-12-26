import type { OfflineSettleResult } from '../engine/types.ts';

interface OfflineModalProps {
  settle: OfflineSettleResult;
  capHours: number;
  onClose: () => void;
}

export default function OfflineModal({
  settle,
  capHours,
  onClose,
}: OfflineModalProps) {
  const totalMins = Math.floor(settle.effectiveMinutes);
  const hours = Math.floor(totalMins / 60);
  const mins = totalMins % 60;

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
            ⏰ 离线时长已达 {capHours} 小时上限，记得常回聚义堂点卯！
          </p>
        )}

        <button type="button" className="btn-primary full-width" onClick={onClose}>
          收入囊中
        </button>
      </div>
    </div>
  );
}
