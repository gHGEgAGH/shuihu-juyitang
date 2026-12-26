import { useEffect, type CSSProperties } from 'react';
import type { Faction, HeroDef, Skill } from '../engine/types.ts';
import type { PlayerState } from '../state/gameState.ts';
import { computeIdleFloatDelay } from './motion.ts';
import { assetUrl } from './heroArt.ts';

type RosterHeroState = PlayerState['roster'][string];

export interface CodexEntry {
  id: string;
  starName: string;
  name: string;
  nickname: string;
  rank: '天罡' | '地煞';
  rarity: 'SSR' | 'SR';
  faction: Faction | null;
  heroId: string | null;
  playable: boolean;
  art: string | null;
}

export type CodexStatus = 'owned' | 'recruitable' | 'locked';

interface CodexDetailModalProps {
  entry: CodexEntry;
  status: CodexStatus;
  heroDef: HeroDef | null;
  rosterEntry: RosterHeroState | null;
  onClose: () => void;
}

function describeSkill(skill: Skill): string {
  const pct = Math.round(skill.power * 100);
  switch (skill.type) {
    case '单体':
      return `对敌方前排造成 ${pct}% 攻击伤害${skill.effect === 'execute' ? '（目标低血量触发斩杀增伤）' : skill.effect === 'defDown' ? '并降低防御' : skill.effect === 'poison' ? '并附带中毒' : skill.effect === 'crit' ? '，高概率暴击' : ''}`;
    case '群攻':
      return `对敌方全体造成 ${pct}% 攻击伤害${skill.effect === 'healSelf' ? '并回复自身生命' : skill.effect === 'taunt' ? '并嘲讽敌人' : skill.effect === 'spdDown' ? '并降低敌方速度' : skill.effect === 'selfDamage' ? '（附带少量反噬）' : ''}`;
    case '眩晕':
      return `造成 ${pct}% 攻击伤害，有 ${Math.round((skill.effectChance ?? 1) * 100)}% 概率眩晕目标`;
    case '治疗':
      return `${skill.target === 'ally_all' ? '为己方全体' : '为血量最低队友'}回复 ${pct}% 攻击力生命`;
    case '加攻':
      return `提升${skill.target === 'self' ? '自身' : '己方全体'}攻击 ${pct}%${skill.effect === 'rageUp' ? '并回复怒气' : skill.effect === 'spdUp' ? '并提升速度' : ''}`;
    case '护盾':
      return `为${skill.target === 'ally_all' ? '己方全体' : '自身'}施加 ${pct}% 攻击力护盾${skill.effect === 'taunt' ? '并嘲讽' : skill.effect === 'counter' ? '并进入反击' : skill.effect === 'reflect' ? '并反弹伤害' : skill.effect === 'cleanseDefUp' ? '，驱散减益并加防' : ''}`;
    case '切后排':
      return `突袭敌方后排造成 ${pct}% 攻击伤害${skill.effect === 'poison' ? '并附带中毒' : skill.effect === 'rageSteal' ? '并偷取怒气' : skill.effect === 'counter' ? '并进入反击' : ''}`;
    case '连击':
      return `连续发动 2 次打击，合计造成 ${pct}% 攻击伤害${skill.effect === 'poison' ? '并附带中毒' : ''}`;
    default:
      return `${skill.type}技能（倍率 ${pct}%）`;
  }
}

function statusLabel(status: CodexStatus): string {
  switch (status) {
    case 'owned':
      return '已收录';
    case 'recruitable':
      return '可招募';
    case 'locked':
      return '未开放';
  }
}

export default function CodexDetailModal({
  entry,
  status,
  heroDef,
  rosterEntry,
  onClose,
}: CodexDetailModalProps) {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const sealChar = entry.playable ? entry.name.slice(0, 1) : '？';

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`${entry.name}图鉴详情`}
      onClick={onClose}
    >
      <div
        className={`modal-card codex-modal-card codex-modal-${status}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="codex-modal-head">
          <div className="codex-modal-head-left">
            <span className="modal-seal">{entry.rank}</span>
            <span className={`rarity-tag rarity-${entry.rarity}`}>
              {entry.rarity}
            </span>
            <span className={`codex-status-pill codex-status-pill-${status}`}>
              {statusLabel(status)}
            </span>
          </div>
          <button
            type="button"
            className="btn-icon codex-modal-close-x"
            aria-label="关闭详情"
            onClick={onClose}
          >
            ×
          </button>
        </div>

        <div className="codex-modal-portrait-wrap">
          <div
            className={`codex-modal-art ${
              entry.art ? 'codex-art-has-img' : `codex-seal-bg-${entry.rarity}`
            } codex-modal-art-${status} ${
              status !== 'locked' ? 'card-art-float card-art-sheen' : ''
            } ${
              status !== 'locked' && entry.rarity === 'SSR'
                ? 'card-art-ssr-glow'
                : ''
            }`}
            style={
              status !== 'locked'
                ? ({
                    '--float-delay': `${computeIdleFloatDelay(entry.id, 3600)}ms`,
                    '--sheen-delay': `${computeIdleFloatDelay(entry.id, 5200)}ms`,
                  } as CSSProperties)
                : undefined
            }
          >
            {entry.art ? (
              <img
                src={assetUrl(entry.art)}
                alt={`${entry.nickname}·${entry.name}`}
                className="codex-art-img"
              />
            ) : (
              <div className="codex-seal-placeholder codex-seal-placeholder-lg">
                <span className="codex-seal-glyph codex-seal-glyph-lg">
                  {sealChar}
                </span>
                <span className="codex-seal-star codex-seal-star-lg">
                  {entry.starName}
                </span>
              </div>
            )}
          </div>
        </div>

        <div className="codex-modal-title-block">
          <h2 className="codex-modal-name">
            <span className="hero-nickname">{entry.nickname}</span> · {entry.name}
          </h2>
          <p className="codex-modal-star">
            {entry.starName} ｜ {entry.rank}（{entry.rarity}）
          </p>
        </div>

        <div className="codex-modal-meta-grid">
          <div className="codex-meta-cell">
            <span className="codex-meta-label">星宿排位</span>
            <strong>{entry.starName}</strong>
          </div>
          <div className="codex-meta-cell">
            <span className="codex-meta-label">收录状态</span>
            <strong>
              {statusLabel(status)}
              {rosterEntry ? ` · Lv.${rosterEntry.level} ${rosterEntry.star}★` : ''}
            </strong>
          </div>
          {entry.playable && entry.faction && (
            <div className="codex-meta-cell">
              <span className="codex-meta-label">所属阵营</span>
              <strong>{entry.faction}</strong>
            </div>
          )}
          {entry.playable && heroDef && (
            <div className="codex-meta-cell">
              <span className="codex-meta-label">战斗定位</span>
              <strong>{heroDef.role}</strong>
            </div>
          )}
        </div>

        {entry.playable && heroDef ? (
          <div className="skill-box codex-modal-skill">
            <div className="skill-head">
              <strong>大招：【{heroDef.skill.name}】</strong>
              <span className="skill-type-pill">{heroDef.skill.type}</span>
            </div>
            <p className="skill-desc">{describeSkill(heroDef.skill)}</p>
          </div>
        ) : (
          <div className="codex-locked-note">
            此位地煞星暂未开放招募，收录于石碣一百零八将名录以待后缘。
          </div>
        )}

        {entry.art && (
          <p className="codex-art-credit">
            卡面：统一小浣熊干脆面《水浒英雄传》108 将卡（童年情怀，版权归原权利人，非商业展示）
          </p>
        )}

        <button
          type="button"
          className="btn-primary full-width"
          onClick={onClose}
        >
          关闭
        </button>
      </div>
    </div>
  );
}
