import { useEffect, useMemo, useState } from 'react';
import {
  calcTowerDailySalary,
  getTowerFloor,
  TOWER_CONFIG,
  TOWER_MAX_FLOOR,
  TOWER_UNLOCK_STAGE,
} from '../engine/tower.ts';
import type { HeroDef } from '../engine/types.ts';
import type {
  PlayerState,
  TowerAutoClimbResult,
  TowerSalaryResult,
} from '../state/gameState.ts';
import { isTowerSalaryAvailable } from '../state/gameState.ts';

interface TowerModalProps {
  state: PlayerState;
  heroes: ReadonlyArray<HeroDef>;
  onChallengeFloor: (floor: number) => void;
  onAutoClimb: (maxSteps?: number) => TowerAutoClimbResult;
  onClaimSalary: () => TowerSalaryResult;
  onOpenFormation: () => void;
  onClose: () => void;
}

const CHEST_NAME_MAP: Readonly<Record<string, string>> = {
  wood: '木匣',
  iron: '铁箱',
  silver: '银箱',
  gold: '金箱',
  jade: '玉匣',
};

export default function TowerModal({
  state,
  heroes,
  onChallengeFloor,
  onAutoClimb,
  onClaimSalary,
  onOpenFormation,
  onClose,
}: TowerModalProps) {
  const [toast, setToast] = useState<string | null>(null);
  const now = Date.now();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(t);
  }, [toast]);

  const heroMap = useMemo(() => new Map(heroes.map((h) => [h.id, h])), [heroes]);
  const maxFloor = state.towerMaxFloor ?? 0;
  const unlocked = state.maxStage >= TOWER_UNLOCK_STAGE || maxFloor > 0;
  const allCleared = maxFloor >= TOWER_MAX_FLOOR;
  const nextFloorNum = Math.min(TOWER_MAX_FLOOR, maxFloor + 1);
  const floorDef = useMemo(
    () => getTowerFloor(nextFloorNum, heroes),
    [nextFloorNum, heroes],
  );
  const salary = useMemo(() => calcTowerDailySalary(maxFloor), [maxFloor]);
  const salaryReady = maxFloor > 0 && isTowerSalaryAvailable(state, now);

  // 当前所在 10 层阶梯（1~10, 11~20, ...）
  const bandStart = Math.floor((nextFloorNum - 1) / 10) * 10 + 1;
  const bandFloors = Array.from({ length: 10 }, (_, idx) => bandStart + idx).filter(
    (f) => f <= TOWER_MAX_FLOOR,
  );

  // 接下来 3 个十层 Boss 里程碑
  const upcomingBosses = TOWER_CONFIG.bossFloors
    .filter((b) => b.floor > maxFloor)
    .slice(0, 3);

  const handleAutoClimb = () => {
    const res = onAutoClimb(10);
    if (!res.ok) {
      setToast(res.error ?? '当前层战力不足，建议调整阵容或强化主C后再试');
      return;
    }
    setToast(
      `🏯 一键连爬突破 ${res.floorsCleared} 层（至第 ${res.endFloor} 层）！银两 +${res.totalSilver.toLocaleString()}、军令 +${res.totalTokens}${
        res.totalTalismans > 0 ? `、天书符 +${res.totalTalismans}` : ''
      }`,
    );
  };

  const handleSalary = () => {
    const res = onClaimSalary();
    if (!res.ok) {
      setToast(res.error ?? '今日俸禄不可领取');
      return;
    }
    setToast(
      `🎁 领取每日镇塔俸禄：🪙+${res.silver.toLocaleString()}、🎖️+${res.tokens}${
        res.talismans > 0 ? `、📜+${res.talismans}` : ''
      }`,
    );
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="聚义试炼塔"
      onClick={onClose}
    >
      <div
        className="modal-card econ-modal-card tower-modal-card"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="econ-modal-head">
          <div className="econ-head-left">
            <span className="modal-seal">试炼塔</span>
            <div>
              <h2>聚义试炼塔 · 300 层</h2>
              <div className="muted-small">
                无体力无限重试 · 仅首通领奖 · 当前最高 <strong>{maxFloor} / {TOWER_MAX_FLOOR}</strong> 层
              </div>
            </div>
          </div>
          <button type="button" className="btn-icon" aria-label="关闭" onClick={onClose}>
            ×
          </button>
        </div>

        {toast && <div className="formation-toast">{toast}</div>}

        {!unlocked ? (
          <div className="tower-locked-box">
            <strong>🔒 主线通关第 {TOWER_UNLOCK_STAGE} 关解锁聚义试炼塔</strong>
            <p className="muted-small">
              当前主线已通关第 {state.maxStage} 关。再推 {TOWER_UNLOCK_STAGE - state.maxStage}{' '}
              关即可开启 300 层爬塔，斩获海量天书符、军令、宝箱与心愿天罡碎片！
            </p>
          </div>
        ) : (
          <>
            {/* 顶部进度条 + 每日镇塔俸禄 */}
            <div className="tower-summary-strip">
              <div className="tower-progress-col">
                <div className="tower-progress-label">
                  <span>攀登进度</span>
                  <strong>{Math.round((maxFloor / TOWER_MAX_FLOOR) * 100)}%</strong>
                </div>
                <div className="tower-progress-track">
                  <div
                    className="tower-progress-fill"
                    style={{ width: `${Math.min(100, (maxFloor / TOWER_MAX_FLOOR) * 100)}%` }}
                  />
                </div>
              </div>
              <button
                type="button"
                className={salaryReady ? 'btn-gold tower-salary-btn' : 'btn-secondary tower-salary-btn'}
                disabled={!salaryReady}
                onClick={handleSalary}
                title={
                  maxFloor > 0
                    ? `镇塔俸禄：银两+${salary.silver.toLocaleString()} / 军令+${salary.tokens}${salary.talismans > 0 ? ` / 天书符+${salary.talismans}` : ''}`
                    : '通关第 1 层后每日可领'
                }
              >
                {maxFloor === 0
                  ? '通 1 层解锁俸禄'
                  : salaryReady
                    ? `🎁 领每日俸禄 (+${salary.tokens}令)`
                    : '今日俸禄已领'}
              </button>
            </div>

            {/* 当前十层阶梯 */}
            <div className="tower-band-strip" aria-label="本重十层进度">
              {bandFloors.map((f) => {
                const cleared = f <= maxFloor;
                const isCurrent = !allCleared && f === nextFloorNum;
                const isBoss = f % 10 === 0;
                return (
                  <span
                    key={f}
                    className={`tower-step-dot ${
                      cleared
                        ? 'tower-step-done'
                        : isCurrent
                          ? 'tower-step-cur'
                          : ''
                    } ${isBoss ? 'tower-step-boss' : ''}`}
                  >
                    {isBoss ? `👑${f}` : f}
                  </span>
                );
              })}
            </div>

            {allCleared ? (
              <div className="tower-cleared-banner">
                <strong>🏆 恭喜登顶 300 层！获封「梁山战神」！</strong>
                <span className="muted-small">
                  每日仍可一键领取最高档「镇塔俸禄」，也可挑战第 300 层演武复盘（0 额外收益）。
                </span>
              </div>
            ) : (
              /* 下一待挑战层卡片 */
              <div className={`tower-floor-card ${floorDef.isBoss ? 'tower-floor-boss' : ''}`}>
                <div className="tower-floor-head">
                  <div>
                    <span className="chapter-tag">{floorDef.tierName}</span>
                    {floorDef.isBoss && <span className="boss-badge">👑 镇塔首领</span>}
                    {floorDef.isElite && <span className="elite-badge">⚡ 精英层</span>}
                    {floorDef.affix && <span className="affix-badge">{floorDef.affix}</span>}
                  </div>
                  <span className="stage-power-hint">
                    战力约 {floorDef.targetPower.toLocaleString()}
                  </span>
                </div>
                <h3 className="tower-floor-title">{floorDef.name}</h3>
                <p className="tower-tip-line">💡 破阵锦囊：{floorDef.tip}</p>

                <div className="enemy-grid">
                  {floorDef.enemies.map((e, i) => {
                    const def = heroMap.get(e.heroId);
                    return (
                      <div key={`${e.heroId}-${i}`} className="enemy-chip">
                        <span className="enemy-name">{def?.name ?? e.heroId}</span>
                        <span className="enemy-meta">Lv.{e.level}</span>
                      </div>
                    );
                  })}
                </div>

                <div className="tower-reward-preview">
                  <span className="muted-small">首通奖励：</span>
                  <strong>🪙 +{floorDef.reward.silver.toLocaleString()}</strong>
                  <strong>🎖️ +{floorDef.reward.tokens}</strong>
                  {floorDef.reward.talismans > 0 && (
                    <strong className="stage-talisman-bonus">
                      📜 +{floorDef.reward.talismans}
                    </strong>
                  )}
                  <span>
                    🎁 {CHEST_NAME_MAP[floorDef.reward.chestTier] ?? '宝箱'}×
                    {floorDef.reward.chestCount}
                  </span>
                  {floorDef.reward.wishlistShards > 0 && (
                    <strong className="tower-shard-tag">
                      ⭐ 主心愿碎片×{floorDef.reward.wishlistShards}
                    </strong>
                  )}
                </div>

                <div className="tower-action-row">
                  <button
                    type="button"
                    className="btn-primary tower-fight-btn"
                    disabled={state.lineup.length === 0}
                    onClick={() => onChallengeFloor(nextFloorNum)}
                  >
                    ⚔️ 挑战第 {nextFloorNum} 层
                  </button>
                  <button
                    type="button"
                    className="btn-gold tower-auto-btn"
                    disabled={state.lineup.length === 0}
                    onClick={handleAutoClimb}
                  >
                    ⚡ 一键连爬 (最多10层)
                  </button>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => {
                      onClose();
                      onOpenFormation();
                    }}
                  >
                    🧭 换阵
                  </button>
                </div>
              </div>
            )}

            {/* 后续十层 Boss 预告 */}
            {upcomingBosses.length > 0 && (
              <div className="tower-upcoming-box">
                <div className="section-mini-label">前方镇塔首领预告</div>
                <div className="tower-upcoming-list">
                  {upcomingBosses.map((b) => {
                    const bossHero = heroMap.get(b.bossHeroId);
                    const rw = getTowerFloor(b.floor, heroes).reward;
                    return (
                      <div key={b.floor} className="tower-upcoming-row">
                        <span>
                          <strong>第 {b.floor} 层</strong> · {bossHero?.name ?? b.bossHeroId}【{b.affix}】
                        </span>
                        <span className="muted-small">
                          📜+{rw.talismans} · 🎖️+{rw.tokens}
                          {rw.wishlistShards > 0 ? ` · ⭐心愿碎×${rw.wishlistShards}` : ''}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
