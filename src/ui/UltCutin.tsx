import { useCallback, useEffect, useRef, useState } from 'react';
import type { BattleSide, GameConfig } from '../engine/types.ts';
import {
  cutoutUrl,
  findHeroIdByName,
  hasHeroCutout,
  resolveUltCutinDuration,
  ultCaption,
} from './cutout.ts';
import HeroAura from './HeroAura.tsx';
import { heroAuraVars, isHoloStar } from './heroAura.ts';
import { prefersReducedMotion } from './motion.ts';

export interface UltCutinProps {
  actorName: string;
  heroId: string | null;
  actorSide: BattleSide;
  star: number;
  skillName: string;
  config: Pick<GameConfig, 'starMax'>;
  onDone: () => void;
}

export default function UltCutin({
  actorName,
  heroId,
  actorSide,
  star,
  skillName,
  config,
  onDone,
}: UltCutinProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const doneCalledRef = useRef(false);

  const finish = useCallback(() => {
    if (doneCalledRef.current) return;
    doneCalledRef.current = true;
    onDone();
  }, [onDone]);

  const reducedMotion = prefersReducedMotion();
  const durationMs = resolveUltCutinDuration(reducedMotion);

  useEffect(() => {
    const timer = window.setTimeout(finish, durationMs);
    return () => window.clearTimeout(timer);
  }, [durationMs, finish]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.code === 'Space' || event.key === ' ') {
        event.preventDefault();
        event.stopPropagation();
        finish();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [finish]);

  const resolvedHeroId = heroId ?? findHeroIdByName(actorName);
  const cutoutSrc = hasHeroCutout(actorName) ? cutoutUrl(actorName) : '';
  const showCutout = Boolean(cutoutSrc) && !imgFailed;
  const caption = ultCaption(star, skillName, config.starMax);
  const isHolo = isHoloStar(caption.star, config);
  const auraVarsStyle = resolvedHeroId ? heroAuraVars(resolvedHeroId) : undefined;

  return (
    <div
      className={`ult-cutin ult-cutin--${actorSide} ${
        isHolo ? 'ult-cutin--holo' : ''
      } ${showCutout ? 'ult-cutin--with-figure' : 'ult-cutin--text-only'}`}
      style={auraVarsStyle}
      role="presentation"
      aria-label={`${caption.starsText} ${caption.skillName}`}
      onClick={finish}
    >
      <div className="ult-cutin-stage">
        <div className="ult-cutin-stars-bg" aria-hidden="true" />
        <div className="ult-cutin-ripple" aria-hidden="true" />
        <div className="ult-cutin-ripple ult-cutin-ripple--2" aria-hidden="true" />

        <div className="ult-cutin-center">
          <div className="ult-cutin-aura-wrap" aria-hidden="true">
            {resolvedHeroId ? (
              <HeroAura
                heroId={resolvedHeroId}
                star={caption.star}
                config={config}
                size="ceremony"
                className="ult-cutin-hero-aura"
              />
            ) : (
              <div className="ult-cutin-fallback-glow" />
            )}
          </div>

          {showCutout && (
            <div className="ult-cutin-figure">
              <img
                src={cutoutSrc}
                alt={actorName}
                className="ult-cutin-figure-img"
                onError={() => setImgFailed(true)}
              />
            </div>
          )}
        </div>

        <div className="ult-cutin-caption">
          <div
            className={`ult-cutin-star-row ${
              isHolo ? 'ult-cutin-star-row--holo' : ''
            }`}
          >
            {caption.starsText}
          </div>
          <div
            className={`ult-cutin-skill-name ${
              isHolo ? 'ult-cutin-skill-name--holo' : ''
            }`}
          >
            {caption.skillName}
          </div>
        </div>
      </div>
    </div>
  );
}
