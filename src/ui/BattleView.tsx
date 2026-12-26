import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import { BATTLE_LOG_STEP_MS } from '../engine/offline.ts';
import type {
  BattleLogEntry,
  BattleSide,
  BattleUnitSummary,
  GameConfig,
} from '../engine/types.ts';
import {
  DEFAULT_CONFIG,
  DEFAULT_EQUIPMENT,
  type ChallengeStageResult,
  type PlayerState,
} from '../state/gameState.ts';
import {
  ALLY_HP_BAR_WIDTH,
  ALLY_STANDEE_WIDTH,
  battleBands,
  BOT_BAND,
  ENEMY_HP_BAR_WIDTH,
  ENEMY_STANDEE_WIDTH,
  slotCenterX,
  slotDepthLayout,
  TOP_BAND,
  toViewportWidthPercent,
  type SlotDepthLayout,
} from './battleLayout.ts';
import { isUltLogEntry, ultDedupeKey } from './cutout.ts';
import { heroArtUrl } from './heroArt.ts';
import HeroAura from './HeroAura.tsx';
import { heroAuraProps, isHoloStar } from './heroAura.ts';
import { computeIdleFloatDelay, useAnimatedNumber } from './motion.ts';
import { resolveStageBg } from './stageBg.ts';
import UltCutin from './UltCutin.tsx';

interface BattleViewProps {
  session: ChallengeStageResult;
  totalStages: number;
  config?: Pick<GameConfig, 'starMax'>;
  onCommitResult: (nextState: PlayerState) => void;
  onClose: () => void;
  onRetry: (stageId: number) => void;
  onNextStage: (nextStageId: number) => void;
}

interface UnitPlaybackState {
  id: string;
  heroId: string | null;
  star: number;
  name: string;
  hp: number;
  maxHp: number;
  shield: number;
  alive: boolean;
  stunned: boolean;
}

function extractHeroId(unitId: string): string | null {
  const match = /(hero-\d+)$/.exec(unitId);
  return match ? match[1] : null;
}

interface FloatPopup {
  text: string;
  kind: 'dmg' | 'heal' | 'shield' | 'buff' | 'stun';
}

// 与离线自动闯关共用同一「正常速度」常量（engine/offline.ts）
const LOG_STEP_MS = BATTLE_LOG_STEP_MS;
const REWARD_ROLL_MS = 520;
const STANDEE_BREATHE_CYCLE_MS = 2100;

function computePlaybackSnapshot(
  session: ChallengeStageResult,
  stepsPlayed: number,
  finished: boolean,
): {
  allies: UnitPlaybackState[];
  enemies: UnitPlaybackState[];
  activeActorId: string | null;
  actingActorId: string | null;
  popups: Record<string, FloatPopup>;
  hitTargetIds: Set<string>;
  healedTargetIds: Set<string>;
  shockwaveSide: BattleSide | null;
} {
  const { result, allyUnits, enemyUnits } = session;

  const map = new Map<string, UnitPlaybackState>();
  const allyIds: string[] = [];
  const enemyIds: string[] = [];

  for (const u of allyUnits) {
    const maxHp = Math.max(1, Math.round(u.stats.hp));
    const heroId = extractHeroId(u.id);
    const star = heroId ? (session.nextState.roster[heroId]?.star ?? 1) : 1;
    allyIds.push(u.id);
    map.set(u.id, {
      id: u.id,
      heroId,
      star,
      name: u.name,
      hp: maxHp,
      maxHp,
      shield: 0,
      alive: true,
      stunned: false,
    });
  }
  for (let idx = 0; idx < enemyUnits.length; idx++) {
    const u = enemyUnits[idx];
    const maxHp = Math.max(1, Math.round(u.stats.hp));
    const enemySpec = session.stage.enemies[idx] as
      | { heroId?: string; star?: number }
      | undefined;
    const heroId = enemySpec?.heroId ?? extractHeroId(u.id);
    const star =
      typeof enemySpec?.star === 'number' &&
      Number.isFinite(enemySpec.star) &&
      enemySpec.star >= 1
        ? enemySpec.star
        : 1;
    enemyIds.push(u.id);
    map.set(u.id, {
      id: u.id,
      heroId,
      star,
      name: u.name,
      hp: maxHp,
      maxHp,
      shield: 0,
      alive: true,
      stunned: false,
    });
  }

  let activeActorId: string | null = null;
  let actingActorId: string | null = null;
  let popups: Record<string, FloatPopup> = {};
  let shockwaveSide: BattleSide | null = null;
  const hitTargetIds = new Set<string>();
  const healedTargetIds = new Set<string>();

  if (finished) {
    const applyAuthoritative = (list: BattleUnitSummary[]) => {
      for (const s of list) {
        const cur = map.get(s.id);
        if (cur) {
          cur.hp = s.hp;
          cur.maxHp = s.maxHp;
          cur.alive = s.alive;
          cur.stunned = false;
          cur.shield = 0;
        }
      }
    };
    applyAuthoritative(result.allies);
    applyAuthoritative(result.enemies);
  } else {
    const count = Math.min(stepsPlayed, result.log.length);
    for (let i = 0; i < count; i++) {
      const entry = result.log[i];
      const isLast = i === count - 1;
      if (isLast) {
        activeActorId = entry.actorId;
        actingActorId =
          entry.action === 'basic' ||
          entry.action === 'skill' ||
          entry.action === 'counter'
            ? entry.actorId
            : null;
        popups = {};
        if (
          entry.action === 'skill' &&
          (entry.skillType === '群攻' || entry.targets.length > 1) &&
          entry.damage &&
          entry.damage > 0
        ) {
          shockwaveSide = entry.actorSide === 'ally' ? 'enemy' : 'ally';
        }
      }

      if (entry.action === 'stun_skip') {
        const actor = map.get(entry.actorId);
        if (actor) actor.stunned = false;
        if (isLast) {
          popups[entry.actorId] = { text: '💫 眩晕跳过', kind: 'stun' };
        }
        continue;
      }

      if (entry.damage && entry.targets.length > 0) {
        const perTarget = Math.max(1, Math.round(entry.damage / entry.targets.length));
        const acc = new Map<string, number>();
        for (const tid of entry.targets) {
          const t = map.get(tid);
          if (!t || !t.alive) continue;
          let rem = perTarget;
          if (t.shield > 0) {
            const abs = Math.min(t.shield, rem);
            t.shield -= abs;
            rem -= abs;
          }
          t.hp = Math.max(0, t.hp - rem);
          if (t.hp === 0) t.alive = false;
          acc.set(tid, (acc.get(tid) ?? 0) + perTarget);
        }
        if (isLast) {
          for (const [tid, total] of acc.entries()) {
            popups[tid] = { text: `-${total}`, kind: 'dmg' };
            hitTargetIds.add(tid);
          }
        }
      }

      if (entry.healed && entry.healed > 0) {
        if (entry.skillType === '治疗' && entry.targets.length > 0) {
          const perTarget = Math.max(1, Math.round(entry.healed / entry.targets.length));
          for (const tid of entry.targets) {
            const t = map.get(tid);
            if (!t || !t.alive) continue;
            t.hp = Math.min(t.maxHp, t.hp + perTarget);
            if (isLast) {
              popups[tid] = { text: `+${perTarget}`, kind: 'heal' };
              healedTargetIds.add(tid);
            }
          }
        } else {
          const actor = map.get(entry.actorId);
          if (actor && actor.alive) {
            actor.hp = Math.min(actor.maxHp, actor.hp + entry.healed);
            if (isLast) {
              popups[actor.id] = { text: `+${entry.healed}`, kind: 'heal' };
              healedTargetIds.add(actor.id);
            }
          }
        }
      }

      if (entry.shielded && entry.shielded > 0 && entry.targets.length > 0) {
        const perTarget = Math.max(1, Math.round(entry.shielded / entry.targets.length));
        for (const tid of entry.targets) {
          const t = map.get(tid);
          if (!t || !t.alive) continue;
          t.shield += perTarget;
          if (isLast) {
            popups[tid] = { text: `🛡️+${perTarget}`, kind: 'shield' };
          }
        }
      }

      if (entry.buffed && entry.targets.length > 0 && isLast) {
        for (const tid of entry.targets) {
          popups[tid] = { text: '⬆️ 增益', kind: 'buff' };
        }
      }

      if (entry.stunnedTargets && entry.stunnedTargets.length > 0) {
        for (const tid of entry.stunnedTargets) {
          const t = map.get(tid);
          if (t && t.alive) t.stunned = true;
          if (isLast) {
            const prev = popups[tid];
            popups[tid] = {
              text: prev ? `${prev.text} 💫晕` : '💫 眩晕',
              kind: 'stun',
            };
          }
        }
      }
    }
  }

  return {
    allies: allyIds.map((id) => map.get(id)!),
    enemies: enemyIds.map((id) => map.get(id)!),
    activeActorId,
    actingActorId,
    popups,
    hitTargetIds,
    healedTargetIds,
    shockwaveSide,
  };
}

function StandeeUnit({
  unit,
  side,
  config,
  centerX,
  standeeWidth,
  feetBottomPx,
  depth,
  isActive,
  isActing,
  isHit,
  isHealed,
  stepKey,
  floatDelayMs,
  popup,
}: {
  unit: UnitPlaybackState;
  side: BattleSide;
  config: Pick<GameConfig, 'starMax'>;
  centerX: number;
  standeeWidth: number;
  feetBottomPx: number;
  depth: SlotDepthLayout;
  isActive: boolean;
  isActing: boolean;
  isHit: boolean;
  isHealed: boolean;
  stepKey: number;
  floatDelayMs: number;
  popup?: FloatPopup;
}) {
  const src = heroArtUrl(unit.name);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const hasArt = Boolean(src) && failedSrc !== src;
  const aura = unit.heroId ? heroAuraProps(unit.heroId, unit.star, config) : null;
  const isHolo = Boolean(unit.heroId) && isHoloStar(unit.star, config);

  const parity = stepKey % 2 === 0 ? 'a' : 'b';
  const actorAnimClass = isHit
    ? `standee-hit-${parity}`
    : isHealed
      ? `standee-heal-${parity}`
      : isActing
        ? `standee-lunge-${side}-${parity}`
        : '';

  const slotStyle = {
    left: `${toViewportWidthPercent(centerX)}%`,
    width: `${toViewportWidthPercent(standeeWidth)}%`,
    bottom: `${feetBottomPx + depth.feetOffsetY}px`,
    zIndex: isActing ? 20 : isActive ? 15 : depth.zIndex,
    '--depth-scale': depth.scale,
    ...(aura ? aura.style : {}),
  } as CSSProperties;

  const breatheStyle = {
    '--float-delay': `${floatDelayMs}ms`,
  } as CSSProperties;

  const standeeCard = (
    <div
      className={`standee-card standee-card-${side} ${
        aura ? `standee-card-aura hero-art-aura-s${aura.tier}` : ''
      } ${isHolo ? 'holo-frame standee-card--holo' : ''} ${
        isActive && unit.alive ? 'standee-card-active' : ''
      } ${!unit.alive ? 'standee-card-dead' : ''}`}
      style={aura?.style}
    >
      {hasArt ? (
        <img
          src={src}
          alt={unit.name}
          className={`standee-art ${side === 'enemy' ? 'standee-art-mirror' : ''}`}
          onError={() => setFailedSrc(src)}
        />
      ) : (
        <div className="standee-fallback">
          <span className="standee-fallback-name">{unit.name}</span>
        </div>
      )}
      {isHolo && unit.alive && (
        <span className="holo-seal holo-seal--standee" aria-hidden="true">
          炫彩金卡
        </span>
      )}
      {isHit && (
        <div
          key={`flash-${stepKey}`}
          className="standee-hit-flash"
          aria-hidden="true"
        />
      )}
    </div>
  );

  return (
    <div
      className={`standee-slot standee-slot-${side} standee-row-${depth.row} ${
        aura ? 'standee-slot-aura' : ''
      } ${isHolo ? 'standee-slot--holo' : ''} ${
        isActing ? 'standee-slot-acting' : ''
      } ${isActive && unit.alive ? 'standee-slot-active' : ''} ${
        !unit.alive ? 'standee-slot-dead' : ''
      }`}
      style={slotStyle}
    >
      {popup && (
        <span
          key={`${stepKey}-${popup.kind}-${popup.text}`}
          className={`float-popup float-${popup.kind}`}
        >
          {popup.text}
        </span>
      )}

      <div className="standee-shadow" aria-hidden="true" />
      {isActive && unit.alive && <div className="standee-active-ring" aria-hidden="true" />}

      <div className={`standee-actor ${actorAnimClass}`}>
        <div
          className={unit.alive ? 'standee-breathe' : 'standee-still'}
          style={breatheStyle}
        >
          {aura && unit.heroId ? (
            <div className="standee-card-wrap">
              <HeroAura
                heroId={unit.heroId}
                star={unit.star}
                config={config}
                size="md"
              />
              {standeeCard}
            </div>
          ) : (
            standeeCard
          )}
        </div>
      </div>
    </div>
  );
}

function StandeeHpPlate({
  unit,
  side,
  centerX,
  hpBarWidth,
  depth,
}: {
  unit: UnitPlaybackState;
  side: BattleSide;
  centerX: number;
  hpBarWidth: number;
  depth: SlotDepthLayout;
}) {
  const hpPct = unit.maxHp > 0 ? Math.max(0, Math.min(100, (unit.hp / unit.maxHp) * 100)) : 0;

  return (
    <div
      className={`standee-hp-plate standee-hp-plate-${side} ${
        !unit.alive ? 'standee-hp-plate-dead' : ''
      }`}
      style={{ left: `${toViewportWidthPercent(centerX)}%` }}
    >
      <div className="hp-track" style={{ width: `${hpBarWidth}px` }}>
        <div
          className={`hp-fill hp-fill-${side}`}
          style={{ width: `${hpPct}%` }}
        />
      </div>
      <div className="unit-name-row">
        <span className={`unit-row-tag unit-row-tag-${depth.row}`}>
          {depth.rowLabel}
        </span>
        <span className="unit-name">{unit.name}</span>
        {unit.stunned && <span title="眩晕">💫</span>}
      </div>
      <div className="hp-text">
        {unit.alive ? `${unit.hp}/${unit.maxHp}` : '阵亡'}
        {unit.shield > 0 && unit.alive ? ` 🛡${unit.shield}` : ''}
      </div>
    </div>
  );
}

function BattleSceneBand({
  side,
  config,
  sceneSrc,
  bgFailed,
  onBgError,
  units,
  activeActorId,
  actingActorId,
  hitTargetIds,
  healedTargetIds,
  popups,
  stepKey,
  showShockwave,
}: {
  side: BattleSide;
  config: Pick<GameConfig, 'starMax'>;
  sceneSrc: string;
  bgFailed: boolean;
  onBgError: () => void;
  units: UnitPlaybackState[];
  activeActorId: string | null;
  actingActorId: string | null;
  hitTargetIds: Set<string>;
  healedTargetIds: Set<string>;
  popups: Record<string, FloatPopup>;
  stepKey: number;
  showShockwave: boolean;
}) {
  const isEnemy = side === 'enemy';
  const band = isEnemy ? TOP_BAND : BOT_BAND;
  const standeeWidth = isEnemy ? ENEMY_STANDEE_WIDTH : ALLY_STANDEE_WIDTH;
  const hpBarWidth = isEnemy ? ENEMY_HP_BAR_WIDTH : ALLY_HP_BAR_WIDTH;
  const feetBottomPx = Math.round(band.bottom - band.feetY);
  const floatOffset = isEnemy ? 5 : 0;

  return (
    <section
      className={`battle-band battle-band-${side}`}
      aria-label={isEnemy ? '敌方阵营' : '梁山义军'}
    >
      <div className={`battle-band-scene battle-band-scene-${side}`} aria-hidden="true">
        {!bgFailed && sceneSrc && (
          <img
            src={sceneSrc}
            alt=""
            className="battle-band-img"
            onError={onBgError}
          />
        )}
      </div>

      {showShockwave && (
        <div
          key={`wave-${side}-${stepKey}`}
          className="battle-shockwave"
          aria-hidden="true"
        />
      )}

      <div className="battle-standee-stage">
        {units.map((u, idx) => (
          <StandeeUnit
            key={u.id}
            unit={u}
            side={side}
            config={config}
            centerX={slotCenterX(side, idx, units.length)}
            standeeWidth={standeeWidth}
            feetBottomPx={feetBottomPx}
            depth={slotDepthLayout(side, idx)}
            isActive={activeActorId === u.id}
            isActing={actingActorId === u.id}
            isHit={hitTargetIds.has(u.id)}
            isHealed={healedTargetIds.has(u.id)}
            stepKey={stepKey}
            floatDelayMs={computeIdleFloatDelay(idx + floatOffset, STANDEE_BREATHE_CYCLE_MS)}
            popup={popups[u.id]}
          />
        ))}
      </div>

      <div className={`battle-hp-row battle-hp-row-${side}`}>
        {units.map((u, idx) => (
          <StandeeHpPlate
            key={u.id}
            unit={u}
            side={side}
            centerX={slotCenterX(side, idx, units.length)}
            hpBarWidth={hpBarWidth}
            depth={slotDepthLayout(side, idx)}
          />
        ))}
      </div>
    </section>
  );
}

function SettlementPanel({
  session,
  won,
  hasNextStage,
  onNextStage,
  onRetry,
  onClose,
}: {
  session: ChallengeStageResult;
  won: boolean;
  hasNextStage: boolean;
  onNextStage: (nextStageId: number) => void;
  onRetry: (stageId: number) => void;
  onClose: () => void;
}) {
  const displayReward = useAnimatedNumber(
    won ? session.rewardSilver : 0,
    REWARD_ROLL_MS,
    { startFrom: 0 },
  );

  const dropEquipDef = session.drop?.equip
    ? DEFAULT_EQUIPMENT.find((d) => d.id === session.drop.equip!.defId) ?? null
    : null;
  const dropTokens = session.drop?.tokens ?? 0;

  return (
    <div
      className={`settlement-card settlement-enter ${
        won ? 'settlement-win' : 'settlement-lose'
      }`}
    >
      <div className="settlement-header">
        <span
          className={`settlement-icon ${
            won ? 'settlement-icon-win' : 'settlement-icon-lose'
          }`}
        >
          {won ? '🎉' : '💀'}
        </span>
        <div>
          <h3 className="settlement-title">{won ? '大获全胜！' : '惜败撤军'}</h3>
          <p className="muted-small">
            共战 {session.result.rounds} 回合
            {session.result.timedOut ? '（回合耗尽，按剩余血量比判定）' : ''}
          </p>
        </div>
      </div>

      <div className="settlement-rewards">
        {won ? (
          <>
            {session.isFirstClear && (
              <span className="first-clear-badge">🏆 首通奖励</span>
            )}
            <span className="reward-silver">
              获得银两：<strong>+{displayReward.toLocaleString()} 两</strong>
            </span>
            {(dropTokens > 0 || dropEquipDef) && (
              <div className="settlement-drops">
                {dropTokens > 0 && (
                  <span className="settlement-drop-token">
                    🎖️ 军令 +{dropTokens}
                  </span>
                )}
                {dropEquipDef && (
                  <span
                    className={`settlement-drop-equip equip-q${dropEquipDef.quality}`}
                  >
                    获得 {dropEquipDef.qualityName}·{dropEquipDef.name}
                  </span>
                )}
              </div>
            )}
          </>
        ) : (
          <span className="muted-small">
            未获银两，快去升级好汉、升阶、穿戴装备或抽卡补强阵容吧！
          </span>
        )}
      </div>

      <div className="settlement-actions">
        {hasNextStage ? (
          <button
            type="button"
            className="btn-primary"
            onClick={() => onNextStage(session.stage.id + 1)}
          >
            ⚔️ 继续第 {session.stage.id + 1} 关
          </button>
        ) : (
          <button
            type="button"
            className="btn-primary"
            onClick={() => onRetry(session.stage.id)}
          >
            🔄 再次挑战
          </button>
        )}
        <button type="button" className="btn-secondary" onClick={onClose}>
          返回聚义堂
        </button>
      </div>
    </div>
  );
}

interface ActiveUltCutin {
  stepIndex: number;
  actorId: string;
  actorName: string;
  actorSide: BattleSide;
  heroId: string | null;
  star: number;
  skillName: string;
}

export default function BattleView({
  session,
  totalStages,
  config = DEFAULT_CONFIG,
  onCommitResult,
  onClose,
  onRetry,
  onNextStage,
}: BattleViewProps) {
  const [stepsPlayed, setStepsPlayed] = useState(0);
  const [skipped, setSkipped] = useState(false);
  const [bgFailed, setBgFailed] = useState(false);
  const [activeUlt, setActiveUlt] = useState<ActiveUltCutin | null>(null);
  const activeUltRef = useRef<ActiveUltCutin | null>(null);
  const playedUltStepsRef = useRef<Set<number>>(new Set());
  const lastUltKeyRef = useRef<string | null>(null);
  const committedRef = useRef(false);
  const logBoxRef = useRef<HTMLDivElement | null>(null);

  activeUltRef.current = activeUlt;

  const stageBgName = resolveStageBg(session.stage as { bg?: string });
  const bands = battleBands(stageBgName);

  const totalLogs = session.result.log.length;
  const finished = skipped || stepsPlayed >= totalLogs;

  const unitMetaById = useMemo(() => {
    const map = new Map<string, { heroId: string | null; star: number }>();
    for (const u of session.allyUnits) {
      const heroId = extractHeroId(u.id);
      const star = heroId ? (session.nextState.roster[heroId]?.star ?? 1) : 1;
      map.set(u.id, { heroId, star });
    }
    for (let idx = 0; idx < session.enemyUnits.length; idx++) {
      const u = session.enemyUnits[idx];
      const enemySpec = session.stage.enemies[idx] as
        | { heroId?: string; star?: number }
        | undefined;
      const heroId = enemySpec?.heroId ?? extractHeroId(u.id);
      const star =
        typeof enemySpec?.star === 'number' &&
        Number.isFinite(enemySpec.star) &&
        enemySpec.star >= 1
          ? enemySpec.star
          : 1;
      map.set(u.id, { heroId, star });
    }
    return map;
  }, [session]);

  const handleDismissUlt = useCallback(() => {
    const current = activeUltRef.current;
    if (!current) return;
    activeUltRef.current = null;
    setActiveUlt(null);
    setStepsPlayed((prev) =>
      prev <= current.stepIndex ? Math.min(totalLogs, current.stepIndex + 1) : prev,
    );
  }, [totalLogs]);

  // Step through battle log every 380ms; pause while full-screen ult cutin plays
  useEffect(() => {
    if (finished || activeUlt !== null) return;
    const timer = window.setTimeout(() => {
      const nextIndex = stepsPlayed;
      const nextEntry = session.result.log[nextIndex];
      if (
        isUltLogEntry(nextEntry) &&
        !playedUltStepsRef.current.has(nextIndex)
      ) {
        const key = ultDedupeKey(nextEntry);
        if (lastUltKeyRef.current !== key) {
          playedUltStepsRef.current.add(nextIndex);
          lastUltKeyRef.current = key;
          const meta = unitMetaById.get(nextEntry.actorId);
          const nextUlt: ActiveUltCutin = {
            stepIndex: nextIndex,
            actorId: nextEntry.actorId,
            actorName: nextEntry.actorName,
            actorSide: nextEntry.actorSide,
            heroId: meta?.heroId ?? null,
            star: meta?.star ?? 1,
            skillName: nextEntry.skillName,
          };
          activeUltRef.current = nextUlt;
          setActiveUlt(nextUlt);
          return;
        }
      }
      setStepsPlayed((prev) => Math.min(totalLogs, prev + 1));
    }, LOG_STEP_MS);
    return () => window.clearTimeout(timer);
  }, [stepsPlayed, finished, activeUlt, session, totalLogs, unitMetaById]);

  // Commit battle outcome once playback completes
  useEffect(() => {
    if (finished && !committedRef.current) {
      committedRef.current = true;
      onCommitResult(session.nextState);
    }
  }, [finished, onCommitResult, session]);

  // Auto-scroll combat log
  useEffect(() => {
    if (logBoxRef.current) {
      logBoxRef.current.scrollTop = logBoxRef.current.scrollHeight;
    }
  }, [stepsPlayed, skipped]);

  const snapshot = useMemo(
    () => computePlaybackSnapshot(session, stepsPlayed, finished),
    [session, stepsPlayed, finished],
  );

  const visibleLogs: BattleLogEntry[] = finished
    ? session.result.log
    : session.result.log.slice(0, stepsPlayed);

  const latestLog = visibleLogs[visibleLogs.length - 1] ?? null;
  const currentRound = latestLog?.round ?? 1;
  const won = session.result.winner === 'ally';
  const hasNextStage = won && session.stage.id < totalStages;

  return (
    <>
      <div className="battle-overlay" role="dialog" aria-modal="true" aria-label="战斗播报">
        <div className="battle-shell">
          <div className="battle-bg-layer" aria-hidden="true">
            {!bgFailed && bands.top && (
              <div
                className="battle-bg-blur"
                style={{ backgroundImage: `url("${bands.top}")` }}
              />
            )}
            <div className="battle-bg-scrim" />
          </div>

          <div className="battle-shell-content">
            {/* 顶栏 HUD */}
            <header className="battle-top">
              <div className="battle-top-row">
                <div className="battle-top-tags">
                  <span className="chapter-tag">{session.stage.chapter}</span>
                  <span className="battle-scene-pill">{stageBgName}</span>
                </div>
                <div className="battle-top-right">
                  {!finished && (
                    <button
                      type="button"
                      className="btn-secondary skip-btn"
                      onClick={() => {
                        activeUltRef.current = null;
                        setActiveUlt(null);
                        setSkipped(true);
                      }}
                    >
                      跳过 ⏩
                    </button>
                  )}
                <span className="round-pill">
                  第 {currentRound} / {session.result.rounds} 回合
                </span>
              </div>
            </div>
            <h2 className="battle-stage-name">
              第 {session.stage.id} 关 · {session.stage.name}
            </h2>
          </header>

          {/* 上方场景带（敌方） */}
          <BattleSceneBand
            side="enemy"
            config={config}
            sceneSrc={bands.top}
            bgFailed={bgFailed}
            onBgError={() => setBgFailed(true)}
            units={snapshot.enemies}
            activeActorId={snapshot.activeActorId}
            actingActorId={snapshot.actingActorId}
            hitTargetIds={snapshot.hitTargetIds}
            healedTargetIds={snapshot.healedTargetIds}
            popups={snapshot.popups}
            stepKey={stepsPlayed}
            showShockwave={snapshot.shockwaveSide === 'enemy'}
          />

          {/* 中间：播报条 + 战报滚动区 */}
          <div className="battle-mid-panel">
            <div className="battle-spotlight">
              {latestLog ? (
                <div className={`spotlight-text spotlight-${latestLog.actorSide}`}>
                  <span className="spotlight-round">R{latestLog.round}</span>
                  <span className="spotlight-detail">{latestLog.detail}</span>
                </div>
              ) : (
                <div className="spotlight-text spotlight-idle">
                  战鼓擂响，双方好汉列阵交锋！
                </div>
              )}
            </div>

            <div className="battle-log-scroll" ref={logBoxRef}>
              {visibleLogs.map((entry, idx) => (
                <div
                  key={idx}
                  className={`log-line log-line-${entry.actorSide} ${
                    entry.action === 'skill' ? 'log-line-skill' : ''
                  }`}
                >
                  <span className="log-round">[R{entry.round}]</span>
                  <span>{entry.detail}</span>
                </div>
              ))}
            </div>
          </div>

          {/* 下方场景带（我方，同一场景） */}
          <BattleSceneBand
            side="ally"
            config={config}
            sceneSrc={bands.bottom}
            bgFailed={bgFailed}
            onBgError={() => setBgFailed(true)}
            units={snapshot.allies}
            activeActorId={snapshot.activeActorId}
            actingActorId={snapshot.actingActorId}
            hitTargetIds={snapshot.hitTargetIds}
            healedTargetIds={snapshot.healedTargetIds}
            popups={snapshot.popups}
            stepKey={stepsPlayed}
            showShockwave={snapshot.shockwaveSide === 'ally'}
          />
        </div>

        {/* 战斗结算面板 */}
        {finished && (
          <div className="battle-settlement-backdrop">
            <SettlementPanel
              session={session}
              won={won}
              hasNextStage={hasNextStage}
              onNextStage={onNextStage}
              onRetry={onRetry}
              onClose={onClose}
            />
          </div>
        )}
      </div>
    </div>

      {!finished && activeUlt && (
        <UltCutin
          key={activeUlt.stepIndex}
          actorName={activeUlt.actorName}
          heroId={activeUlt.heroId}
          actorSide={activeUlt.actorSide}
          star={activeUlt.star}
          skillName={activeUlt.skillName}
          config={config}
          onDone={handleDismissUlt}
        />
      )}
    </>
  );
}
