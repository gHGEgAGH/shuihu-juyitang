import { useId } from 'react';

interface MinionCardSvgProps {
  className?: string;
  ariaLabel?: string;
}

export function MinionCardSvg({
  className,
  ariaLabel = '梁山喽啰',
}: MinionCardSvgProps) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const skyId = `m2-sky-${uid}`;
  const duskSunId = `m2-dusk-sun-${uid}`;
  const hillId = `m2-hill-${uid}`;
  const bottomShadeId = `m2-bottom-shade-${uid}`;

  return (
    <svg
      className={className ? `minion-card-svg ${className}` : 'minion-card-svg'}
      viewBox="0 0 120 180"
      preserveAspectRatio="xMidYMid slice"
      role="img"
      aria-label={ariaLabel}
    >
      <defs>
        <linearGradient id={skyId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#1e1528" />
          <stop offset="46%" stopColor="#3c1d24" />
          <stop offset="78%" stopColor="#24141d" />
          <stop offset="100%" stopColor="#130e19" />
        </linearGradient>
        <radialGradient id={duskSunId} cx="56%" cy="38%" r="36%">
          <stop offset="0%" stopColor="#f0a860" stopOpacity="0.72" />
          <stop offset="45%" stopColor="#b84836" stopOpacity="0.34" />
          <stop offset="100%" stopColor="#3c1d24" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={hillId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#1a1220" />
          <stop offset="100%" stopColor="#0f0b15" />
        </linearGradient>
        <linearGradient id={bottomShadeId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#0f0b18" stopOpacity="0" />
          <stop offset="100%" stopColor="#0f0b18" stopOpacity="0.72" />
        </linearGradient>
      </defs>

      {/* 夕阳暗红/墨色渐变底 */}
      <rect width={120} height={180} fill={`url(#${skyId})`} />
      {/* 残阳晕影 */}
      <circle cx={68} cy={64} r={38} fill={`url(#${duskSunId})`} />
      <circle cx={68} cy={64} r={20} fill="#e68a52" opacity={0.22} />
      {/* 远山与芦苇水泊剪影 */}
      <path
        d="M0 126 Q26 112 52 122 T120 116 V180 H0 Z"
        fill="#1d1322"
        opacity={0.82}
      />
      {/* 细金边角框 */}
      <path
        d="M8 20 V8 H20 M100 8 H112 V20 M8 160 V172 H20 M100 172 H112 V160"
        fill="none"
        stroke="#e3b247"
        strokeOpacity={0.45}
        strokeWidth={1.2}
      />

      {/* 持枪头巾小卒剪影 */}
      <path
        d="M44 58 C33 56 24 61 16 68 C25 65 34 64 43 64 Z"
        fill="#140f19"
      />
      <path
        d="M43 62 C34 66 27 72 23 79 C31 74 37 70 44 67 Z"
        fill="#140f19"
      />
      <circle cx={55} cy={65} r={13.5} fill="#130e18" />
      <path
        d="M41 61 Q55 55 68 62"
        stroke="#c84336"
        strokeWidth={2.6}
        fill="none"
        strokeLinecap="round"
      />
      <path
        d="M63 55 A13.5 13.5 0 0 1 67 72"
        fill="none"
        stroke="#f0a860"
        strokeOpacity={0.52}
        strokeWidth={1.3}
        strokeLinecap="round"
      />

      {/* 护肩与短打身躯 */}
      <path
        d="M23 154 L30 101 C34 88 43 82 55 82 C67 82 77 89 82 103 L90 154 Z"
        fill={`url(#${hillId})`}
      />
      <path
        d="M34 97 Q55 89 77 97"
        fill="none"
        stroke="#e3b247"
        strokeOpacity={0.34}
        strokeWidth={1.1}
      />
      <path
        d="M42 88 L74 146"
        fill="none"
        stroke="#a8342c"
        strokeOpacity={0.45}
        strokeWidth={3.2}
        strokeLinecap="round"
      />

      {/* 长枪杆与红缨枪尖 */}
      <line
        x1={18}
        y1={156}
        x2={96}
        y2={28}
        stroke="#100b14"
        strokeWidth={3.6}
        strokeLinecap="round"
      />
      <line
        x1={18}
        y1={156}
        x2={96}
        y2={28}
        stroke="#e0a95e"
        strokeOpacity={0.58}
        strokeWidth={1}
        strokeLinecap="round"
      />
      <path d="M96 28 L105 15 L99 31 L93 29 Z" fill="#f0d9ac" opacity={0.92} />
      <path d="M90 36 C82 37 77 44 75 51 C82 48 86 45 92 40 Z" fill="#b82f28" />
      <path
        d="M92 38 C87 43 86 49 87 54 C91 49 93 45 94 40 Z"
        fill="#d84f3e"
        opacity={0.88}
      />

      {/* 底部暗带与「喽啰」小字 */}
      <rect x={0} y={142} width={120} height={38} fill={`url(#${bottomShadeId})`} />
      <path
        d="M26 148 H94"
        stroke="#e3b247"
        strokeOpacity={0.3}
        strokeWidth={0.85}
      />
      <text
        x={60}
        y={166}
        textAnchor="middle"
        fontFamily="'STKaiti','KaiTi','Songti SC',serif"
        fontSize={13.5}
        letterSpacing={6}
        fill="#dec69a"
        opacity={0.92}
      >
        喽啰
      </text>
    </svg>
  );
}

export default MinionCardSvg;
