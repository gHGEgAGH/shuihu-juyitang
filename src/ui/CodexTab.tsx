import { useMemo, useState, type CSSProperties } from 'react';
import codexRaw from '../data/codex.json';
import type { HeroDef } from '../engine/types.ts';
import type { PlayerState } from '../state/gameState.ts';
import CodexDetailModal, {
  type CodexEntry,
  type CodexStatus,
} from './CodexDetailModal.tsx';
import { assetUrl } from './heroArt.ts';
import { computeIdleFloatDelay } from './motion.ts';

type FilterMode = 'all' | 'tiangang' | 'disha' | 'owned';

const CODEX_ENTRIES = codexRaw as CodexEntry[];
/** 限制图鉴网格内同时运行微动动画的卡面数量，避免 108 卡全量重绘 */
const MAX_CODEX_AMBIENT_CARDS = 12;

interface CodexTabProps {
  roster: PlayerState['roster'];
  heroes: ReadonlyArray<HeroDef>;
  onResetSave: () => void;
}

function getCodexStatus(
  entry: CodexEntry,
  roster: PlayerState['roster'],
): CodexStatus {
  if (entry.heroId && roster[entry.heroId]) {
    return 'owned';
  }
  if (entry.playable) {
    return 'recruitable';
  }
  return 'locked';
}

function getStatusBadgeText(status: CodexStatus): string {
  switch (status) {
    case 'owned':
      return '已收录';
    case 'recruitable':
      return '可招募';
    case 'locked':
      return '未开放';
  }
}

export default function CodexTab({
  roster,
  heroes,
  onResetSave,
}: CodexTabProps) {
  const [filter, setFilter] = useState<FilterMode>('all');
  const [selectedEntry, setSelectedEntry] = useState<CodexEntry | null>(null);
  const [confirmingReset, setConfirmingReset] = useState(false);

  const heroMap = useMemo(
    () => new Map(heroes.map((h) => [h.id, h])),
    [heroes],
  );

  const counts = useMemo(() => {
    let tiangang = 0;
    let disha = 0;
    let playable = 0;
    let owned = 0;
    for (const entry of CODEX_ENTRIES) {
      if (entry.rank === '天罡') tiangang += 1;
      else disha += 1;
      if (entry.playable) playable += 1;
      if (entry.heroId && roster[entry.heroId]) owned += 1;
    }
    return {
      total: CODEX_ENTRIES.length,
      tiangang,
      disha,
      playable,
      owned,
    };
  }, [roster]);

  const filteredEntries = useMemo(() => {
    return CODEX_ENTRIES.filter((entry) => {
      if (filter === 'tiangang') return entry.rank === '天罡';
      if (filter === 'disha') return entry.rank === '地煞';
      if (filter === 'owned') {
        return entry.heroId !== null && Boolean(roster[entry.heroId]);
      }
      return true;
    });
  }, [filter, roster]);

  const ambientCardIds = useMemo(() => {
    const ids = new Set<string>();
    for (const entry of filteredEntries) {
      if (ids.size >= MAX_CODEX_AMBIENT_CARDS) break;
      if (getCodexStatus(entry, roster) === 'owned') {
        ids.add(entry.id);
      }
    }
    return ids;
  }, [filteredEntries, roster]);

  const selectedHeroDef =
    selectedEntry?.heroId ? heroMap.get(selectedEntry.heroId) ?? null : null;
  const selectedRosterEntry =
    selectedEntry?.heroId ? roster[selectedEntry.heroId] ?? null : null;

  const progressPct =
    counts.total > 0
      ? Math.min(100, Math.round((counts.owned / counts.total) * 100))
      : 0;

  return (
    <section className="tab-panel codex-panel">
      <div className="paper-card codex-summary">
        <div className="card-title-row">
          <div className="codex-title-wrap">
            <span className="codex-seal-mini">石碣</span>
            <h2>一百零八将图鉴</h2>
          </div>
          <span className="codex-count-badge">
            已收录 <strong>{counts.owned}</strong> / {counts.total}
          </span>
        </div>

        <div className="codex-progress-track codex-progress-full">
          <div
            className="codex-progress-fill"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        <p className="codex-playable-note">
          当前可玩招募 <strong>{counts.playable}</strong> 位好汉（36 天罡 + 12 地煞），其余{' '}
          {counts.total - counts.playable} 位地煞星先录石碣名册待后续开放。
        </p>

        <div className="codex-filter-bar" role="tablist" aria-label="图鉴筛选">
          <button
            type="button"
            role="tab"
            aria-selected={filter === 'all'}
            className={`codex-filter-btn ${filter === 'all' ? 'codex-filter-active' : ''}`}
            onClick={() => setFilter('all')}
          >
            全部({counts.total})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={filter === 'tiangang'}
            className={`codex-filter-btn ${filter === 'tiangang' ? 'codex-filter-active' : ''}`}
            onClick={() => setFilter('tiangang')}
          >
            天罡({counts.tiangang})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={filter === 'disha'}
            className={`codex-filter-btn ${filter === 'disha' ? 'codex-filter-active' : ''}`}
            onClick={() => setFilter('disha')}
          >
            地煞({counts.disha})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={filter === 'owned'}
            className={`codex-filter-btn ${filter === 'owned' ? 'codex-filter-active' : ''}`}
            onClick={() => setFilter('owned')}
          >
            已收录({counts.owned})
          </button>
        </div>
      </div>

      {filteredEntries.length === 0 ? (
        <div className="paper-card codex-empty">
          <p className="muted-text">当前筛选条件下暂无好汉。</p>
        </div>
      ) : (
        <div className="codex-grid">
          {filteredEntries.map((entry) => {
            const status = getCodexStatus(entry, roster);
            const sealChar = entry.playable ? entry.name.slice(0, 1) : '？';
            const isAmbient = ambientCardIds.has(entry.id);
            const floatDelayMs = isAmbient ? computeIdleFloatDelay(entry.id, 3600) : 0;
            const sheenDelayMs = isAmbient ? computeIdleFloatDelay(entry.id, 5400) : 0;

            return (
              <button
                key={entry.id}
                type="button"
                className={`codex-card codex-card-${status} ${
                  isAmbient && entry.rarity === 'SSR' ? 'card-art-ssr-glow' : ''
                }`}
                onClick={() => setSelectedEntry(entry)}
              >
                <div
                  className={`codex-card-art ${
                    entry.art ? 'codex-art-has-img' : `codex-seal-bg-${entry.rarity}`
                  } ${isAmbient ? 'codex-art-live card-art-sheen' : ''}`}
                  style={
                    isAmbient
                      ? ({
                          '--float-delay': `${floatDelayMs}ms`,
                          '--sheen-delay': `${sheenDelayMs}ms`,
                        } as CSSProperties)
                      : undefined
                  }
                >
                  {entry.art ? (
                    <img
                      src={assetUrl(entry.art)}
                      alt={`${entry.nickname}·${entry.name}`}
                      className="codex-art-img"
                      loading="lazy"
                    />
                  ) : (
                    <div className="codex-seal-placeholder">
                      <span className="codex-seal-glyph">{sealChar}</span>
                      <span className="codex-seal-star">{entry.starName}</span>
                    </div>
                  )}

                  <span
                    className={`codex-card-rarity codex-card-rarity-${entry.rarity}`}
                  >
                    {entry.rarity}
                  </span>
                  <span
                    className={`codex-card-badge codex-card-badge-${status}`}
                  >
                    {getStatusBadgeText(status)}
                  </span>
                </div>

                <div className="codex-card-info">
                  <div className="codex-card-name">{entry.name}</div>
                  <div className="codex-card-nick">{entry.nickname}</div>
                </div>
              </button>
            );
          })}
        </div>
      )}

      <div className="paper-card settings-card">
        <h3>存档管理</h3>
        <p className="muted-text">
          当前进度自动保存至本地浏览器（localStorage）。如需重新开局可清空存档。
        </p>
        {!confirmingReset ? (
          <button
            type="button"
            className="btn-outline-danger"
            onClick={() => setConfirmingReset(true)}
          >
            重置存档
          </button>
        ) : (
          <div className="confirm-row">
            <span className="danger-text">确定清空全部进度并重新开局？</span>
            <div className="confirm-actions">
              <button
                type="button"
                className="btn-danger"
                onClick={() => {
                  setConfirmingReset(false);
                  onResetSave();
                }}
              >
                确认重置
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setConfirmingReset(false)}
              >
                取消
              </button>
            </div>
          </div>
        )}
      </div>

      {selectedEntry && (
        <CodexDetailModal
          entry={selectedEntry}
          status={getCodexStatus(selectedEntry, roster)}
          heroDef={selectedHeroDef}
          rosterEntry={selectedRosterEntry}
          onClose={() => setSelectedEntry(null)}
        />
      )}
    </section>
  );
}
