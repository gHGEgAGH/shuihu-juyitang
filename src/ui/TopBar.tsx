import { useEffect, useRef, useState } from 'react';
import type { AccountMode } from '../engine/types.ts';
import { heroArtUrl } from './heroArt.ts';
import { prefersReducedMotion, useAnimatedNumber } from './motion.ts';

interface TopBarProps {
  silver: number;
  talismans: number;
  power: number;
  bondBonusPct: number;
  maxStage: number;
  totalStages: number;
  endlessStages?: boolean;
  accountName?: string;
  accountFaction?: string;
  accountMode?: AccountMode;
  onSwitchAccount?: () => void;
}

interface MetricTrend {
  dir: 'up' | 'down';
  seq: number;
}

interface MetricDelta {
  amount: number;
  seq: number;
}

const POWER_TWEEN_MS = 500;
const SILVER_TWEEN_MS = 420;
const POWER_DELTA_MS = 980;
const SILVER_DELTA_MS = 860;

export default function TopBar({
  silver,
  talismans,
  power,
  bondBonusPct,
  maxStage,
  totalStages,
  endlessStages = true,
  accountName,
  accountFaction,
  accountMode = 'normal',
  onSwitchAccount,
}: TopBarProps) {
  const currentStage = endlessStages ? maxStage + 1 : Math.min(totalStages, maxStage + 1);
  const allCleared = !endlessStages && maxStage >= totalStages;

  const displayPower = useAnimatedNumber(power, POWER_TWEEN_MS);
  const displaySilver = useAnimatedNumber(silver, SILVER_TWEEN_MS);

  const prevPowerRef = useRef(power);
  const prevSilverRef = useRef(silver);
  const seqRef = useRef(0);

  const [powerTrend, setPowerTrend] = useState<MetricTrend | null>(null);
  const [powerDelta, setPowerDelta] = useState<MetricDelta | null>(null);
  const [silverTrend, setSilverTrend] = useState<MetricTrend | null>(null);
  const [silverDelta, setSilverDelta] = useState<MetricDelta | null>(null);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const avatarSrc = heroArtUrl('卢俊义');

  useEffect(() => {
    const prev = prevPowerRef.current;
    prevPowerRef.current = power;
    const diff = power - prev;
    if (diff === 0 || prefersReducedMotion()) return;

    seqRef.current += 1;
    const seq = seqRef.current;
    const dir: 'up' | 'down' = diff > 0 ? 'up' : 'down';
    setPowerTrend({ dir, seq });

    const trendTimer = window.setTimeout(() => {
      setPowerTrend((cur) => (cur?.seq === seq ? null : cur));
    }, 580);

    let deltaTimer: number | undefined;
    if (diff > 0) {
      setPowerDelta({ amount: diff, seq });
      deltaTimer = window.setTimeout(() => {
        setPowerDelta((cur) => (cur?.seq === seq ? null : cur));
      }, POWER_DELTA_MS);
    }

    return () => {
      window.clearTimeout(trendTimer);
      if (deltaTimer !== undefined) window.clearTimeout(deltaTimer);
    };
  }, [power]);

  useEffect(() => {
    const prev = prevSilverRef.current;
    prevSilverRef.current = silver;
    const diff = silver - prev;
    if (diff === 0 || prefersReducedMotion()) return;

    seqRef.current += 1;
    const seq = seqRef.current;
    const dir: 'up' | 'down' = diff > 0 ? 'up' : 'down';
    setSilverTrend({ dir, seq });
    setSilverDelta({ amount: diff, seq });

    const trendTimer = window.setTimeout(() => {
      setSilverTrend((cur) => (cur?.seq === seq ? null : cur));
    }, 460);

    const deltaTimer = window.setTimeout(() => {
      setSilverDelta((cur) => (cur?.seq === seq ? null : cur));
    }, SILVER_DELTA_MS);

    return () => {
      window.clearTimeout(trendTimer);
      window.clearTimeout(deltaTimer);
    };
  }, [silver]);

  const powerTrendClass = powerTrend
    ? `power-number-${powerTrend.dir}-${powerTrend.seq % 2 === 0 ? 'a' : 'b'}`
    : '';

  const silverTrendClass = silverTrend
    ? `silver-number-${silverTrend.dir}-${silverTrend.seq % 2 === 0 ? 'a' : 'b'}`
    : '';

  return (
    <header className="top-bar">
      <div className="top-bar-brand">
        {!avatarFailed && avatarSrc ? (
          <div className="topbar-avatar-frame" aria-label="水浒·聚义堂">
            <img
              src={avatarSrc}
              alt="卢俊义"
              className="topbar-avatar-img"
              onError={() => setAvatarFailed(true)}
            />
          </div>
        ) : (
          <span className="seal-badge">梁山</span>
        )}
        <div className="top-bar-title-col">
          <div className="top-bar-title-row">
            <h1 className="app-title">水浒·聚义堂</h1>
            {accountName && onSwitchAccount && (
              <button
                type="button"
                className="account-switch-pill"
                onClick={onSwitchAccount}
                title="返回寨主名录切换账号"
              >
                {accountMode === 'sandbox' && (
                  <span className="topbar-sandbox-badge">体验服</span>
                )}
                <span className="account-switch-name">
                  {accountFaction ? `${accountFaction}·` : ''}
                  {accountName}
                </span>
                <span className="account-switch-tag">切号</span>
              </button>
            )}
          </div>
          <div className="stage-pill">
            {endlessStages
              ? `当前征途：第 ${currentStage} 关（已克 ${maxStage} 关）`
              : allCleared
                ? `已全通 ${totalStages}/${totalStages} 关`
                : `当前进度：第 ${currentStage} 关 / ${totalStages}`}
          </div>
        </div>
      </div>

      <div className="top-bar-metrics">
        <div className="metric-box metric-power">
          <span className="metric-label">
            总战力
            {bondBonusPct > 0 && (
              <em className="bond-chip">羁绊 +{bondBonusPct}%</em>
            )}
          </span>
          <strong className={`power-number ${powerTrendClass}`}>
            {displayPower.toLocaleString()}
          </strong>
          {powerDelta && (
            <span
              key={powerDelta.seq}
              className="metric-delta metric-delta-power"
              aria-hidden="true"
            >
              +{powerDelta.amount.toLocaleString()}
            </span>
          )}
        </div>

        <div className="metric-box metric-silver">
          <span className="metric-label">
            🪙 银两 <em className="talisman-chip">📜{talismans}</em>
          </span>
          <strong className={`silver-number ${silverTrendClass}`}>
            {displaySilver.toLocaleString()}
          </strong>
          {silverDelta && (
            <span
              key={silverDelta.seq}
              className={`metric-delta ${
                silverDelta.amount > 0
                  ? 'metric-delta-silver-up'
                  : 'metric-delta-silver-down'
              }`}
              aria-hidden="true"
            >
              {silverDelta.amount > 0
                ? `+${silverDelta.amount.toLocaleString()}`
                : silverDelta.amount.toLocaleString()}
            </span>
          )}
        </div>
      </div>
    </header>
  );
}
