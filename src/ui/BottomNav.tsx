import type { NavRedDots } from '../state/gameState.ts';
import NavSealIcon from './NavSealIcon.tsx';

export type TabId = 'juyitang' | 'heroes' | 'gacha' | 'codex';

interface BottomNavProps {
  activeTab: TabId;
  redDots?: Partial<NavRedDots>;
  onSelect: (tab: TabId) => void;
}

const TABS: ReadonlyArray<{ id: TabId; label: string }> = [
  { id: 'juyitang', label: '聚义堂' },
  { id: 'heroes', label: '好汉' },
  { id: 'gacha', label: '石碣天书' },
  { id: 'codex', label: '图鉴' },
];

export default function BottomNav({ activeTab, redDots, onSelect }: BottomNavProps) {
  return (
    <nav className="bottom-nav" aria-label="主导航">
      {TABS.map((tab) => {
        const active = tab.id === activeTab;
        const dotCount = redDots?.[tab.id] ?? 0;
        return (
          <button
            key={tab.id}
            type="button"
            className={`nav-btn ${active ? 'nav-btn-active' : ''}`}
            onClick={() => onSelect(tab.id)}
            aria-current={active ? 'page' : undefined}
          >
            <span className="nav-icon" aria-hidden="true">
              <NavSealIcon tabId={tab.id} />
              {dotCount > 0 && (
                <span className="nav-red-dot" aria-label={`${dotCount}项可操作`}>
                  {dotCount > 9 ? '9+' : dotCount}
                </span>
              )}
            </span>
            <span className="nav-label">{tab.label}</span>
          </button>
        );
      })}
    </nav>
  );
}
