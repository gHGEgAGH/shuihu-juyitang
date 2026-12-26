import { useEffect, useState } from 'react';
import { equipBonusOf } from '../engine/equipment.ts';
import { calcPower, heroFinalStats } from '../engine/progress.ts';
import type { EquipInstance, GameConfig, HeroDef } from '../engine/types.ts';
import { DEFAULT_EQUIPMENT, type RosterHero } from '../state/gameState.ts';
import { heroArtUrl } from './heroArt.ts';

interface ReplaceLineupModalProps {
  inHero: HeroDef;
  lineup: ReadonlyArray<string>;
  roster: Readonly<Record<string, RosterHero>>;
  equipment?: ReadonlyArray<EquipInstance>;
  heroMap: ReadonlyMap<string, HeroDef>;
  config: GameConfig;
  onSelectReplace: (outHero: HeroDef) => void;
  onClose: () => void;
}

function ReplaceHeroThumb({ hero }: { hero: HeroDef }) {
  const src = heroArtUrl(hero.name);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const showImg = Boolean(src) && failedSrc !== src;
  const sealChar = hero.name.slice(0, 1) || '将';

  return (
    <div className={`hero-art-frame replace-hero-thumb hero-art-rarity-${hero.rarity}`}>
      {showImg ? (
        <img
          src={src}
          alt={`${hero.nickname}·${hero.name}`}
          className="hero-art-img"
          onError={() => setFailedSrc(src)}
        />
      ) : (
        <div
          className={`hero-art-fallback hero-art-fallback-${hero.rarity}`}
          aria-label={`${hero.nickname}·${hero.name}`}
        >
          <span className="hero-art-seal">{sealChar}</span>
        </div>
      )}
    </div>
  );
}

export default function ReplaceLineupModal({
  inHero,
  lineup,
  roster,
  equipment,
  heroMap,
  config,
  onSelectReplace,
  onClose,
}: ReplaceLineupModalProps) {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const stepBonus = config.equipEnhanceStepBonus ?? 0.1;
  const candidates = lineup
    .map((heroId) => {
      const hero = heroMap.get(heroId);
      const entry = roster[heroId];
      if (!hero || !entry) return null;
      const equipBonus = equipBonusOf(
        entry.equip,
        equipment,
        DEFAULT_EQUIPMENT,
        stepBonus,
      );
      const stats = heroFinalStats(
        hero,
        {
          level: entry.level,
          star: entry.star,
          ascend: entry.ascend ?? 0,
          equipBonus,
        },
        config,
      );
      const power = calcPower(stats, config);
      return { hero, entry, power };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null);

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="选择要换下的好汉"
      onClick={onClose}
    >
      <div
        className="modal-card replace-modal-card"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="replace-modal-head">
          <div className="replace-modal-head-left">
            <span className="modal-seal">换阵</span>
            <h2>选择要换下的好汉</h2>
          </div>
          <button
            type="button"
            className="btn-icon"
            aria-label="关闭弹窗"
            onClick={onClose}
          >
            ×
          </button>
        </div>

        <p className="replace-modal-subtitle">
          新上阵的 <strong>{inHero.name}</strong> 将无损继承被换下好汉的等级与阶数，被换下的回到自己原等级与阶数
        </p>

        <div className="replace-hero-list">
          {candidates.map(({ hero, entry, power }) => (
            <button
              key={hero.id}
              type="button"
              className={`replace-hero-row rarity-border-${hero.rarity}`}
              onClick={() => onSelectReplace(hero)}
            >
              <div className="replace-hero-left">
                <ReplaceHeroThumb hero={hero} />
                <div className="replace-hero-info">
                  <div className="replace-hero-top">
                    <span className={`rarity-tag rarity-${hero.rarity}`}>
                      {hero.rarity}
                    </span>
                    <strong className="replace-hero-name">{hero.name}</strong>
                    <span className="replace-hero-lv">Lv.{entry.level}</span>
                  </div>
                  <div className="replace-hero-meta">
                    <span className="star-text">{entry.star}★</span>
                    <span className="replace-hero-power">
                      战力 {power.toLocaleString()}
                    </span>
                    <span className="faction-mini">{hero.faction}</span>
                  </div>
                </div>
              </div>
              <span className="replace-row-btn">替换</span>
            </button>
          ))}
        </div>

        <div className="replace-modal-footer">
          <button
            type="button"
            className="btn-secondary full-width"
            onClick={onClose}
          >
            取消
          </button>
        </div>
      </div>
    </div>
  );
}
