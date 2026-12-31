import { useEffect, useState } from 'react';
import { CHEST_CONFIG, type ChestTier } from '../engine/chests.ts';
import {
  getEncounterById,
  resolveEncounterReward,
  type ActiveEncounterState,
} from '../engine/encounters.ts';
import type { GameConfig } from '../engine/types.ts';
import {
  getModeModifiers,
  type PlayerState,
  type ResolveEncounterResult,
} from '../state/gameState.ts';

interface EncounterModalProps {
  state: PlayerState;
  config: GameConfig;
  activeEncounter: ActiveEncounterState;
  onResolve: (choiceIndex: 0 | 1) => ResolveEncounterResult;
  onClose: () => void;
}

function formatRewardPreview(
  rw: ReturnType<typeof resolveEncounterReward>,
): string {
  const parts: string[] = [];
  if (rw.silver > 0) parts.push(`💰 ${rw.silver.toLocaleString()}两`);
  if (rw.talismans > 0) parts.push(`📜 天书符×${rw.talismans}`);
  if (rw.tokens > 0) parts.push(`🎖️ 军令×${rw.tokens}`);
  if (rw.minions > 0) parts.push(`🚩 喽啰×${rw.minions}`);
  for (const [tier, count] of Object.entries(rw.chests)) {
    if (count && count > 0) {
      const def = CHEST_CONFIG.tiers.find((t) => t.id === (tier as ChestTier));
      parts.push(`${def?.icon ?? '🎁'} ${def?.name ?? tier}×${count}`);
    }
  }
  return parts.join(' · ');
}

export default function EncounterModal({
  state,
  config,
  activeEncounter,
  onResolve,
  onClose,
}: EncounterModalProps) {
  const [settledMsg, setSettledMsg] = useState<string | null>(null);
  const encounter = getEncounterById(activeEncounter.id);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  if (!encounter) {
    return null;
  }

  const mods = getModeModifiers(state.mode);
  const preview0 = resolveEncounterReward(
    encounter,
    0,
    state.maxStage,
    config,
    mods.rewardMult,
  );
  const preview1 = resolveEncounterReward(
    encounter,
    1,
    state.maxStage,
    config,
    mods.rewardMult,
  );

  const handleChoose = (idx: 0 | 1) => {
    const res = onResolve(idx);
    if (res.ok && res.reward) {
      setSettledMsg(`已择「${res.reward.choiceLabel}」：获得 ${formatRewardPreview(res.reward)}`);
    } else if (res.error) {
      setSettledMsg(res.error);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="江湖奇遇"
      onClick={onClose}
    >
      <div
        className="modal-card encounter-modal-card"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div className="modal-title-group">
            <span className="modal-seal">奇遇</span>
            <div>
              <h2>🎐 {encounter.title}</h2>
              <p className="muted-small">地点：{encounter.scene} · 江湖二选一（随时可处理，不打断推图）</p>
            </div>
          </div>
          <button
            type="button"
            className="btn-icon"
            aria-label="关闭奇遇"
            onClick={onClose}
          >
            ×
          </button>
        </div>

        <div className="encounter-story-box">
          <p>{encounter.desc}</p>
        </div>

        {settledMsg ? (
          <div className="encounter-settled-box">
            <div className="encounter-settled-msg">✨ {settledMsg}</div>
            <button type="button" className="btn-primary" onClick={onClose}>
              收下离去
            </button>
          </div>
        ) : (
          <div className="encounter-choices">
            {([0, 1] as const).map((idx) => {
              const choice = encounter.choices[idx];
              const preview = idx === 0 ? preview0 : preview1;
              return (
                <button
                  key={idx}
                  type="button"
                  className={`encounter-choice-btn encounter-choice-${idx}`}
                  onClick={() => handleChoose(idx)}
                >
                  <div className="encounter-choice-head">
                    <strong>{idx === 0 ? '甲 · ' : '乙 · '}{choice.label}</strong>
                    <span className="encounter-choice-flavor">{choice.flavor}</span>
                  </div>
                  <div className="encounter-choice-reward">
                    {formatRewardPreview(preview)}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
