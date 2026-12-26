import { useId, type CSSProperties } from 'react';
import { heroAuraProps, type HeroAuraRayStyle } from './heroAura.ts';

export type HeroAuraSize = 'sm' | 'md' | 'lg' | 'ceremony';

export interface HeroAuraComponentProps {
  heroId: string;
  star: number;
  config: { starMax: number };
  size?: HeroAuraSize;
  className?: string;
}

interface RaySpec {
  angle: number;
  ratio: number;
  kind: 'short' | 'long';
}

const RAYS_BY_STYLE: Record<Exclude<HeroAuraRayStyle, 'none'>, readonly RaySpec[]> = {
  short: [
    { angle: 0, ratio: 1.12, kind: 'short' },
    { angle: 90, ratio: 1.12, kind: 'short' },
    { angle: 45, ratio: 0.8, kind: 'short' },
    { angle: 135, ratio: 0.8, kind: 'short' },
  ],
  long: [
    { angle: 0, ratio: 1.36, kind: 'long' },
    { angle: 90, ratio: 1.36, kind: 'long' },
    { angle: 45, ratio: 0.93, kind: 'long' },
    { angle: 135, ratio: 0.93, kind: 'long' },
  ],
  full: [
    { angle: 0, ratio: 1.75, kind: 'long' },
    { angle: 90, ratio: 1.75, kind: 'long' },
    { angle: 45, ratio: 1.34, kind: 'long' },
    { angle: 135, ratio: 1.34, kind: 'long' },
    { angle: 22.5, ratio: 0.89, kind: 'short' },
    { angle: 67.5, ratio: 0.89, kind: 'short' },
    { angle: 112.5, ratio: 0.89, kind: 'short' },
    { angle: 157.5, ratio: 0.89, kind: 'short' },
  ],
};

interface RibbonSpec {
  rx: number;
  ry: number;
  rotate: number;
  strokeWidth: number;
  dash: string;
  dur: string;
  op: number;
}

const RIBBONS_SINGLE: readonly RibbonSpec[] = [
  { rx: 132, ry: 48, rotate: 18, strokeWidth: 2.6, dash: '28 72', dur: '3.2s', op: 0.85 },
];

const RIBBONS_QUAD: readonly RibbonSpec[] = [
  { rx: 148, ry: 56, rotate: -24, strokeWidth: 3.4, dash: '30 70', dur: '2.6s', op: 0.98 },
  { rx: 156, ry: 60, rotate: 28, strokeWidth: 3.0, dash: '28 72', dur: '3.2s', op: 0.95 },
  { rx: 122, ry: 46, rotate: 82, strokeWidth: 2.6, dash: '26 74', dur: '3.8s', op: 0.9 },
  { rx: 96, ry: 38, rotate: -64, strokeWidth: 2.2, dash: '24 76', dur: '4.6s', op: 0.85 },
];

export default function HeroAura({
  heroId,
  star,
  config,
  size = 'md',
  className,
}: HeroAuraComponentProps) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const aura = heroAuraProps(heroId, star, config);
  if (!aura) {
    return null;
  }

  const { motif, tier, tierConfig } = aura;
  const fullClassName = [
    aura.className,
    `hero-aura--${size}`,
    className ?? '',
  ]
    .filter(Boolean)
    .join(' ');

  const rays =
    tierConfig.rayStyle === 'none' ? null : RAYS_BY_STYLE[tierConfig.rayStyle];
  const ribbons =
    tierConfig.ribbonCount === 4
      ? RIBBONS_QUAD
      : tierConfig.ribbonCount === 1
        ? RIBBONS_SINGLE
        : null;

  return (
    <div
      className={fullClassName}
      style={aura.style}
      data-tier={tier}
      aria-hidden="true"
    >
      <span className="hero-aura-core" />
      {tierConfig.hasHalo ? <i className="hero-aura-halo" /> : null}
      {tierConfig.hasSubLayers ? (
        motif === 'wave' ? (
          <>
            <b className="hero-aura-sub hero-aura-sub--wave" />
            <b className="hero-aura-sub hero-aura-sub--wave" />
          </>
        ) : (
          <b className={`hero-aura-sub hero-aura-sub--${motif}`} />
        )
      ) : null}
      {tierConfig.hasRing ? <s className="hero-aura-ring" /> : null}
      {tierConfig.hasBloom ? <span className="hero-aura-bloom" /> : null}
      {tierConfig.hasPrismaticFrame ? (
        <>
          <span className="hero-aura-prism-conic" />
          <span className="hero-aura-prism-ring" />
          <span className="hero-aura-gold-sparks" />
        </>
      ) : null}
      {tierConfig.hasWheel ? (
        <>
          <span className="hero-aura-wheel" />
          <span className="hero-aura-wheel2" />
          <span className="hero-aura-wheel3" />
        </>
      ) : null}
      {tierConfig.hasRing2 ? (
        <s className="hero-aura-ring hero-aura-ring2" />
      ) : null}
      {rays ? (
        <div className="hero-aura-rays">
          {rays.map((ray, idx) => (
            <i
              key={idx}
              className={`hero-aura-ray hero-aura-ray--${ray.kind}`}
              style={
                {
                  '--ray-ratio': String(ray.ratio),
                  transform: `rotate(${ray.angle}deg)`,
                } as CSSProperties
              }
            />
          ))}
        </div>
      ) : null}
      {ribbons ? (
        <svg
          className="hero-aura-ribbons"
          viewBox="0 0 340 360"
          aria-hidden="true"
        >
          <defs>
            {ribbons.map((_, idx) =>
              tierConfig.hasPrismaticFrame && idx >= 2 ? (
                <linearGradient
                  key={idx}
                  id={`aura-rg-${uid}-${idx}`}
                  x1="0"
                  y1="0"
                  x2="1"
                  y2="1"
                >
                  <stop offset="0%" style={{ stopColor: '#ffe07d', stopOpacity: 0 }} />
                  <stop offset="22%" style={{ stopColor: '#ff7eb6', stopOpacity: 0.96 }} />
                  <stop offset="48%" style={{ stopColor: '#ffe48a', stopOpacity: 1 }} />
                  <stop offset="72%" style={{ stopColor: '#69f0ff', stopOpacity: 0.96 }} />
                  <stop offset="88%" style={{ stopColor: '#b992ff', stopOpacity: 0.85 }} />
                  <stop offset="100%" style={{ stopColor: '#ffe07d', stopOpacity: 0 }} />
                </linearGradient>
              ) : (
                <linearGradient
                  key={idx}
                  id={`aura-rg-${uid}-${idx}`}
                  x1="0"
                  y1="0"
                  x2="1"
                  y2="1"
                >
                  <stop
                    offset="0%"
                    style={{ stopColor: 'var(--aura-1)', stopOpacity: 0 }}
                  />
                  <stop
                    offset="28%"
                    style={{ stopColor: 'var(--aura-1)', stopOpacity: 1 }}
                  />
                  <stop
                    offset="58%"
                    style={{ stopColor: 'var(--aura-3)', stopOpacity: 1 }}
                  />
                  <stop
                    offset="86%"
                    style={{ stopColor: 'var(--aura-2)', stopOpacity: 0.85 }}
                  />
                  <stop
                    offset="100%"
                    style={{ stopColor: 'var(--aura-2)', stopOpacity: 0 }}
                  />
                </linearGradient>
              ),
            )}
          </defs>
          {ribbons.map((rb, idx) => {
            const rot = `rotate(${rb.rotate} 170 180)`;
            return (
              <g key={idx}>
                <ellipse
                  className="hero-aura-ribbon-track"
                  cx={170}
                  cy={180}
                  rx={rb.rx}
                  ry={rb.ry}
                  transform={rot}
                />
                <ellipse
                  className="hero-aura-ribbon-flow"
                  cx={170}
                  cy={180}
                  rx={rb.rx}
                  ry={rb.ry}
                  transform={rot}
                  stroke={`url(#aura-rg-${uid}-${idx})`}
                  strokeWidth={rb.strokeWidth}
                  pathLength={100}
                  style={
                    {
                      '--ribbon-dash': rb.dash,
                      '--ribbon-dur': rb.dur,
                      '--ribbon-op': String(rb.op),
                    } as CSSProperties
                  }
                />
              </g>
            );
          })}
        </svg>
      ) : null}
    </div>
  );
}
