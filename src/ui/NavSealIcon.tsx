import { useId } from 'react';
import type { TabId } from './BottomNav.tsx';

interface SealSpec {
  char: string;
  dashArray: string;
  notchPath: string;
  y: number;
  fontSize: number;
}

const SEAL_SPECS: Readonly<Record<TabId, SealSpec>> = {
  juyitang: {
    char: '聚',
    dashArray: '16 2 16 2',
    notchPath: 'M3 10.5 L4.2 11.2 L3 12 Z M29 19.5 L27.8 20.2 L29 21 Z',
    y: 21.4,
    fontSize: 16.5,
  },
  heroes: {
    char: '將',
    dashArray: '18 2 14 2',
    notchPath: 'M29 10 L27.8 10.8 L29 11.6 Z M3 20.5 L4.2 21.2 L3 22 Z',
    y: 21.5,
    fontSize: 16.2,
  },
  gacha: {
    char: '書',
    dashArray: '15 2 17 2',
    notchPath: 'M10.5 3 L11.2 4.2 L12 3 Z M20 29 L20.8 27.8 L21.6 29 Z',
    y: 21.4,
    fontSize: 16.2,
  },
  codex: {
    char: '鉴',
    dashArray: '17 2 15 2',
    notchPath: 'M20 3 L20.8 4.2 L21.6 3 Z M10 29 L10.8 27.8 L11.6 29 Z',
    y: 21.4,
    fontSize: 16.5,
  },
};

const SEAL_FONT_FAMILY = "'STKaiti','KaiTi','Songti SC','SimSun',serif";

interface NavSealIconProps {
  tabId: TabId;
}

export default function NavSealIcon({ tabId }: NavSealIconProps) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const bgGradId = `nav-seal-bg-${uid}`;
  const spec = SEAL_SPECS[tabId];

  return (
    <svg
      className="nav-seal-svg"
      viewBox="0 0 32 32"
      width={26}
      height={26}
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id={bgGradId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" className="nav-seal-stop-start" />
          <stop offset="100%" className="nav-seal-stop-end" />
        </linearGradient>
      </defs>
      <rect
        x={3}
        y={3}
        width={26}
        height={26}
        rx={5.5}
        fill={`url(#${bgGradId})`}
        stroke="var(--seal-outer)"
        strokeWidth={1.6}
      />
      <rect
        x={5.6}
        y={5.6}
        width={20.8}
        height={20.8}
        rx={3.2}
        fill="none"
        stroke="var(--seal-inner)"
        strokeWidth={0.9}
        strokeDasharray={spec.dashArray}
      />
      <path d={spec.notchPath} fill="var(--seal-outer)" opacity={0.65} />
      <text
        x={16}
        y={spec.y}
        textAnchor="middle"
        fontFamily={SEAL_FONT_FAMILY}
        fontSize={spec.fontSize}
        fontWeight={700}
        fill="var(--seal-char)"
      >
        {spec.char}
      </text>
    </svg>
  );
}
