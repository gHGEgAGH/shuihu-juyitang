import NavSealIcon from './NavSealIcon.tsx';

export type TabId = 'juyitang' | 'heroes' | 'gacha' | 'codex';

interface BottomNavProps {
  activeTab: TabId;
  onSelect: (tab: TabId) => void;
}

const TABS: ReadonlyArray<{ id: TabId; label: string }> = [
  { id: 'juyitang', label: '聚义堂' },
  { id: 'heroes', label: '好汉' },
  { id: 'gacha', label: '石碣天书' },
  { id: 'codex', label: '图鉴' },
];

export default function BottomNav({ activeTab, onSelect }: BottomNavProps) {
  return (
    <nav className="bottom-nav" aria-label="主导航">
      {TABS.map((tab) => {
        const active = tab.id === activeTab;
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
            </span>
            <span className="nav-label">{tab.label}</span>
          </button>
        );
      })}
    </nav>
  );
}
