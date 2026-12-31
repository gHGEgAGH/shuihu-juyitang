import { useEffect, useMemo, useState } from 'react';
import { equipBonusOf } from '../engine/equipment.ts';
import {
  classifyHeroRole,
  FORMATION_SLOTS,
  roleCategoryLabel,
  type HeroRoleCategory,
} from '../engine/formation.ts';
import {
  calcPower,
  factionCounteredBy,
  heroFinalStats,
  isFactionCounter,
} from '../engine/progress.ts';
import type { Faction, GameConfig, HeroDef, StageDef } from '../engine/types.ts';
import {
  DEFAULT_EQUIPMENT,
  getLineupBonds,
  teamPower,
  type PlayerState,
} from '../state/gameState.ts';
import { heroArtUrl } from './heroArt.ts';
import { heroAuraVars, isHoloStar } from './heroAura.ts';

interface FormationModalProps {
  state: PlayerState;
  config: GameConfig;
  heroes: ReadonlyArray<HeroDef>;
  frontierStage?: StageDef;
  initialSlotIndex?: number;
  onSwapSlots: (indexA: number, indexB: number) => { ok: boolean; error?: string };
  onReplaceHero: (
    inHeroId: string,
    outHeroId: string,
    swapEquip: boolean,
  ) => {
    ok: boolean;
    swappedLevels?: { inLevel: number; outLevel: number };
    swappedAscends?: { inAscend: number; outAscend: number };
    swappedEquip?: boolean;
    error?: string;
  };
  onToggleLineup: (heroId: string) => { ok: boolean; error?: string };
  onAutoArrange: () => { ok: boolean; changed: boolean; error?: string };
  onGoToGacha?: () => void;
  onClose: () => void;
}

const ROLE_FILTERS: ReadonlyArray<{ id: 'all' | HeroRoleCategory; label: string }> = [
  { id: 'all', label: '全部定位' },
  { id: 'tank', label: '🛡️ 坦克' },
  { id: 'dps', label: '⚔️ 输出' },
  { id: 'support', label: '💚 辅助' },
];

const FACTION_FILTERS: ReadonlyArray<'all' | Faction> = [
  'all',
  '聚义',
  '马军',
  '水军',
  '智谋',
  '步战',
];

function MiniHeroArt({ hero, size = 'slot' }: { hero: HeroDef; size?: 'slot' | 'bench' }) {
  const src = heroArtUrl(hero.name);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const showImg = Boolean(src) && failedSrc !== src;
  const sealChar = hero.name.slice(0, 1) || '将';

  return (
    <div
      className={`hero-art-frame formation-art-${size} hero-art-rarity-${hero.rarity}`}
    >
      {showImg ? (
        <img
          src={src}
          alt={hero.name}
          className="hero-art-img"
          onError={() => setFailedSrc(src)}
        />
      ) : (
        <div
          className={`hero-art-fallback hero-art-fallback-${hero.rarity}`}
          aria-label={hero.name}
        >
          <span className="hero-art-seal">{sealChar}</span>
        </div>
      )}
    </div>
  );
}

export default function FormationModal({
  state,
  config,
  heroes,
  frontierStage,
  initialSlotIndex = 0,
  onSwapSlots,
  onReplaceHero,
  onToggleLineup,
  onAutoArrange,
  onGoToGacha,
  onClose,
}: FormationModalProps) {
  const [selectedSlot, setSelectedSlot] = useState<number>(() =>
    Math.max(0, Math.min(4, initialSlotIndex)),
  );
  const [swapMode, setSwapMode] = useState<boolean>(false);
  const [swapEquip, setSwapEquip] = useState<boolean>(true);
  const [roleFilter, setRoleFilter] = useState<'all' | HeroRoleCategory>('all');
  const [factionFilter, setFactionFilter] = useState<'all' | Faction>('all');
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (swapMode) {
          setSwapMode(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose, swapMode]);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2600);
    return () => window.clearTimeout(t);
  }, [toast]);

  const heroMap = useMemo(() => new Map(heroes.map((h) => [h.id, h])), [heroes]);
  const power = useMemo(() => teamPower(state, config, heroes), [state, config, heroes]);
  const bondInfo = useMemo(
    () => getLineupBonds(state, config, heroes),
    [state, config, heroes],
  );
  const counterHint = useMemo(() => {
    if (!frontierStage) return null;
    const enemyFactionCounts = new Map<Faction, number>();
    for (const e of frontierStage.enemies) {
      const def = heroMap.get(e.heroId);
      if (!def) continue;
      enemyFactionCounts.set(def.faction, (enemyFactionCounts.get(def.faction) ?? 0) + 1);
    }
    const sorted = [...enemyFactionCounts.entries()].sort((a, b) => b[1] - a[1]);
    const top = sorted[0];
    if (!top) return null;
    const [topFaction, topCount] = top;
    const recommended = factionCounteredBy(topFaction, config);
    const allyCounterCount = state.lineup.filter((id) => {
      const h = heroMap.get(id);
      return h ? isFactionCounter(h.faction, topFaction, config) : false;
    }).length;
    return {
      stageId: frontierStage.id,
      topFaction,
      topCount,
      recommended,
      allyCounterCount,
    };
  }, [frontierStage, heroMap, config, state.lineup]);
  const stepBonus = config.equipEnhanceStepBonus ?? 0.1;

  const lineupSet = useMemo(() => new Set(state.lineup), [state.lineup]);

  const allBenchHeroes = useMemo(() => {
    return Object.entries(state.roster)
      .filter(([id]) => !lineupSet.has(id))
      .map(([id, entry]) => {
        const hero = heroMap.get(id);
        if (!hero) return null;
        const roleCat = classifyHeroRole(hero);
        const equipBonus = equipBonusOf(
          entry.equip,
          state.equipment,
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
        return {
          id,
          hero,
          entry,
          roleCat,
          power: calcPower(stats, config),
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)
      .sort(
        (a, b) =>
          b.power - a.power ||
          b.entry.star - a.entry.star ||
          b.entry.level - a.entry.level ||
          a.id.localeCompare(b.id),
      );
  }, [state.roster, state.equipment, lineupSet, heroMap, stepBonus, config]);

  const benchList = useMemo(() => {
    return allBenchHeroes
      .filter((x) => roleFilter === 'all' || x.roleCat === roleFilter)
      .filter((x) => factionFilter === 'all' || x.hero.faction === factionFilter);
  }, [allBenchHeroes, roleFilter, factionFilter]);

  const selectedHeroId = state.lineup[selectedSlot] ?? null;
  const selectedHero = selectedHeroId ? heroMap.get(selectedHeroId) ?? null : null;
  const selectedMeta = FORMATION_SLOTS[selectedSlot] ?? FORMATION_SLOTS[0];
  const ownedTotal = Object.keys(state.roster).length;

  const handleSlotClick = (slotIdx: number) => {
    // 换位模式下：点击另一名已上阵好汉 → 执行互换并退出换位模式
    if (swapMode) {
      if (slotIdx === selectedSlot) {
        setSwapMode(false);
        return;
      }
      const hasCur = Boolean(state.lineup[selectedSlot]);
      const hasTarget = Boolean(state.lineup[slotIdx]);
      if (hasCur && hasTarget) {
        const heroA = heroMap.get(state.lineup[selectedSlot]);
        const heroB = heroMap.get(state.lineup[slotIdx]);
        const res = onSwapSlots(selectedSlot, slotIdx);
        if (res.ok) {
          setSelectedSlot(slotIdx);
          setSwapMode(false);
          setToast(
            `${heroA?.name ?? '好汉'} ↔ ${heroB?.name ?? '好汉'} 已互换至 ${
              FORMATION_SLOTS[slotIdx].label
            }/${FORMATION_SLOTS[selectedSlot].label}`,
          );
        } else if (res.error) {
          setToast(res.error);
        }
        return;
      }
      setSwapMode(false);
      setSelectedSlot(slotIdx);
      return;
    }

    // 普通模式：点击任何阵位只做选中，不意外换位
    setSelectedSlot(slotIdx);
  };

  const handleBenchPick = (inHero: HeroDef) => {
    setSwapMode(false);
    if (selectedHeroId && selectedHero) {
      const res = onReplaceHero(inHero.id, selectedHeroId, swapEquip);
      if (res.ok) {
        const lv = res.swappedLevels?.inLevel ?? 1;
        const asc = res.swappedAscends?.inAscend ?? 0;
        const eqText = res.swappedEquip ? '与装备' : '';
        setToast(
          `${inHero.name} 替换 ${selectedHero.name} 镇守${selectedMeta.label}（继承 Lv.${lv} · ${asc}阶${eqText}）`,
        );
      } else if (res.error) {
        setToast(res.error);
      }
    } else {
      const res = onToggleLineup(inHero.id);
      if (res.ok) {
        const newIdx = Math.min(4, state.lineup.length);
        setSelectedSlot(newIdx);
        setToast(`${inHero.name} 已补位上阵至 ${FORMATION_SLOTS[newIdx].label}`);
      } else if (res.error) {
        setToast(res.error);
      }
    }
  };

  const handleRemoveSelected = () => {
    if (!selectedHeroId || !selectedHero) return;
    setSwapMode(false);
    const nextEmptyIdx = Math.max(0, state.lineup.length - 1);
    const res = onToggleLineup(selectedHeroId);
    if (res.ok) {
      // 自动切到空出来的阵位，方便直接点下方备战好汉补位上阵
      setSelectedSlot(nextEmptyIdx);
      setToast(`${selectedHero.name} 已撤下，点击下方任意备战好汉可补位上阵`);
    } else if (res.error) {
      setToast(res.error);
    }
  };

  const handleAutoArrange = () => {
    setSwapMode(false);
    const res = onAutoArrange();
    if (res.ok) {
      setToast(
        res.changed
          ? '已按定位自动布阵：坦克前排抗伤，核心与辅助后排站位'
          : '当前站位已符合推荐定位，无需调整',
      );
    } else if (res.error) {
      setToast(res.error);
    }
  };

  const renderSlotCard = (slotIdx: number) => {
    const meta = FORMATION_SLOTS[slotIdx];
    const heroId = state.lineup[slotIdx];
    const hero = heroId ? heroMap.get(heroId) ?? null : null;
    const entry = heroId ? state.roster[heroId] ?? null : null;
    const isSelected = selectedSlot === slotIdx;
    const isSwapTarget = swapMode && !isSelected && Boolean(hero);
    const isHolo = Boolean(hero && entry && isHoloStar(entry.star, config));
    const roleCat = hero ? classifyHeroRole(hero) : null;

    return (
      <button
        key={meta.index}
        type="button"
        className={`formation-slot-card formation-slot-${meta.row} ${
          isSelected ? 'formation-slot-selected' : ''
        } ${isSwapTarget ? 'formation-slot-swap-target' : ''} ${
          hero ? 'formation-slot-filled' : 'formation-slot-empty'
        } ${isHolo ? 'holo-card' : ''}`}
        style={isHolo && hero ? heroAuraVars(hero.id) : undefined}
        onClick={() => handleSlotClick(slotIdx)}
      >
        <div className="formation-slot-head">
          <span className={`formation-pos-badge formation-pos-${meta.row}`}>
            {meta.shortLabel}
          </span>
          <span className="formation-role-hint">
            {isSwapTarget ? '点此互换' : meta.roleHint}
          </span>
        </div>

        {hero && entry ? (
          <div className="formation-slot-body">
            <MiniHeroArt hero={hero} size="slot" />
            <div className="formation-slot-info">
              <div className="formation-slot-name">{hero.name}</div>
              <div className="formation-slot-stats">
                Lv.{entry.level} · {entry.star}★
                {(entry.ascend ?? 0) > 0 ? ` · ${entry.ascend}阶` : ''}
              </div>
              <div className="formation-slot-tags">
                {roleCat && (
                  <span className={`formation-cat-tag cat-${roleCat}`}>
                    {roleCategoryLabel(roleCat)}
                  </span>
                )}
                <span className="formation-faction-mini">{hero.faction}</span>
              </div>
            </div>
          </div>
        ) : (
          <div className="formation-slot-empty-body">
            <span className="formation-empty-plus">＋</span>
            <span className="formation-empty-text">空位 · 点下方上阵</span>
          </div>
        )}
      </button>
    );
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="排兵布阵"
      onClick={onClose}
    >
      <div
        className="modal-card formation-modal-card"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="formation-modal-head">
          <div className="formation-head-left">
            <span className="modal-seal">布阵</span>
            <div>
              <h2>排兵布阵</h2>
              <div className="formation-head-sub">
                总战力 <strong>{power.toLocaleString()}</strong>
                {(bondInfo.details.length > 0 || bondInfo.combos.length > 0) && (
                  <span className="formation-head-bonds">
                    {' · '}
                    {bondInfo.details
                      .map((b) => `${b.faction}×${b.count} +${Math.round(b.bonus * 100)}%`)
                      .join(' ')}
                    {bondInfo.combos.length > 0
                      ? ` ${bondInfo.combos
                          .map((c) => `✨${c.name}+${Math.round(c.bonus * 100)}%`)
                          .join(' ')}`
                      : ''}
                  </span>
                )}
              </div>
            </div>
          </div>
          <button
            type="button"
            className="btn-icon"
            aria-label="关闭布阵"
            onClick={onClose}
          >
            ×
          </button>
        </div>

        {toast && <div className="formation-toast">{toast}</div>}

        {/* P2-2 阵营克制与小羁绊策略提示条 */}
        <div className="formation-tactics-bar" aria-label="阵营克制与水浒小羁绊">
          <div className="formation-counter-wheel">
            <strong>⚡ 阵营克制（+20%伤害）：</strong>
            <span>马军 ▸ 步战 ▸ 智谋 ▸ 水军 ▸ 马军 · 聚义中立</span>
          </div>
          {counterHint && (
            <div className="formation-counter-advice">
              第 {counterHint.stageId} 关敌阵以「{counterHint.topFaction}×{counterHint.topCount}」为主
              {counterHint.recommended ? (
                <>
                  ，推荐上阵 <strong>{counterHint.recommended}</strong> 克制
                  {counterHint.allyCounterCount > 0
                    ? `（已上阵 ${counterHint.allyCounterCount} 位）`
                    : '（当前 0 位）'}
                </>
              ) : (
                '（聚义阵营无克制关系）'
              )}
            </div>
          )}
          {bondInfo.combos.length > 0 && (
            <div className="formation-combos-active">
              {bondInfo.combos.map((c) => (
                <span key={c.id} className="combo-tag" title={c.desc}>
                  ✨ {c.name} +{Math.round(c.bonus * 100)}%
                </span>
              ))}
            </div>
          )}
        </div>

        {/* 上半区：前排 2 + 后排 3 */}
        <div className="formation-board">
          <div className="formation-board-toolbar">
            <span className="formation-guide-text">
              {swapMode && selectedHero
                ? `换位中：请点击另一个阵位与「${selectedHero.name}」互换位置`
                : selectedHero
                  ? `已选 ${selectedMeta.label}（${selectedHero.name}）：点其他阵位切换选中，点下方替换`
                  : `已选 ${selectedMeta.label}（空位）：点击下方备战好汉即可补位上阵`}
            </span>
            <button
              type="button"
              className="btn-secondary formation-auto-btn"
              disabled={state.lineup.length < 2}
              onClick={handleAutoArrange}
            >
              ✨ 自动布阵
            </button>
          </div>

          <div className="formation-row-block">
            <div className="formation-row-label-bar">
              <span className="formation-row-pill pill-front">前排 · 先锋抗伤（1–2号位）</span>
              <span className="formation-row-tip">优先承伤、受击回怒快</span>
            </div>
            <div className="formation-row-grid formation-row-front">
              {renderSlotCard(0)}
              {renderSlotCard(1)}
            </div>
          </div>

          <div className="formation-row-block">
            <div className="formation-row-label-bar">
              <span className="formation-row-pill pill-back">后排 · 输出与辅助（3–5号位）</span>
              <span className="formation-row-tip">3/4安全 · 5号位防切后排</span>
            </div>
            <div className="formation-row-grid formation-row-back">
              {renderSlotCard(2)}
              {renderSlotCard(3)}
              {renderSlotCard(4)}
            </div>
          </div>

          <div className="formation-slot-foot">
            <span className="formation-slot-desc">
              {selectedMeta.label}·{selectedMeta.roleHint}：{selectedMeta.desc}
            </span>
            {selectedHero && (
              <div className="formation-slot-actions">
                <button
                  type="button"
                  className={`formation-action-btn ${swapMode ? 'active' : ''}`}
                  disabled={state.lineup.length < 2}
                  onClick={() => setSwapMode((prev) => !prev)}
                >
                  {swapMode ? '取消换位' : '⇄ 换位'}
                </button>
                <button
                  type="button"
                  className="formation-action-btn formation-action-danger"
                  onClick={handleRemoveSelected}
                >
                  撤下
                </button>
              </div>
            )}
          </div>
        </div>

        {/* 下半区：备战名册 */}
        <div className="formation-bench">
          <div className="formation-bench-head">
            <h3>
              备战名册（{benchList.length}
              {allBenchHeroes.length !== benchList.length
                ? ` / ${allBenchHeroes.length}`
                : ''}
              ）
            </h3>
            <label className="formation-equip-toggle">
              <input
                type="checkbox"
                checked={swapEquip}
                onChange={(e) => setSwapEquip(e.target.checked)}
              />
              <span>替换时连带互换装备</span>
            </label>
          </div>

          <div className="formation-filter-row">
            {ROLE_FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                className={`formation-chip ${roleFilter === f.id ? 'active' : ''}`}
                onClick={() => setRoleFilter(f.id)}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="formation-filter-row formation-faction-row">
            {FACTION_FILTERS.map((fac) => (
              <button
                key={fac}
                type="button"
                className={`formation-chip formation-chip-sm ${
                  factionFilter === fac ? 'active' : ''
                }`}
                onClick={() => setFactionFilter(fac)}
              >
                {fac === 'all' ? '全阵营' : fac}
              </button>
            ))}
          </div>

          <div className="formation-bench-list">
            {benchList.length === 0 ? (
              <div className="formation-bench-empty">
                {allBenchHeroes.length === 0 ? (
                  <>
                    <div>
                      当前已拥有的 {ownedTotal} 位好汉已全部在阵中，暂无其他备战好汉可替换。
                    </div>
                    {onGoToGacha && (
                      <button
                        type="button"
                        className="btn-secondary formation-gacha-jump-btn"
                        onClick={() => {
                          onClose();
                          onGoToGacha();
                        }}
                      >
                        📜 前往石碣天书招募更多好汉
                      </button>
                    )}
                  </>
                ) : (
                  <>
                    <div>当前筛选条件下暂无备战好汉</div>
                    <button
                      type="button"
                      className="btn-secondary formation-gacha-jump-btn"
                      onClick={() => {
                        setRoleFilter('all');
                        setFactionFilter('all');
                      }}
                    >
                      重置筛选
                    </button>
                  </>
                )}
              </div>
            ) : (
              benchList.map(({ id, hero, entry, roleCat, power: hPower }) => (
                <button
                  key={id}
                  type="button"
                  className={`formation-bench-row rarity-border-${hero.rarity}`}
                  onClick={() => handleBenchPick(hero)}
                >
                  <div className="formation-bench-left">
                    <MiniHeroArt hero={hero} size="bench" />
                    <div className="formation-bench-info">
                      <div className="formation-bench-top">
                        <span className={`rarity-tag rarity-${hero.rarity}`}>
                          {hero.rarity}
                        </span>
                        <strong>{hero.name}</strong>
                        <span className={`formation-cat-tag cat-${roleCat}`}>
                          {roleCategoryLabel(roleCat)}
                        </span>
                        <span className="formation-faction-mini">{hero.faction}</span>
                      </div>
                      <div className="formation-bench-meta">
                        <span>
                          Lv.{entry.level} · {entry.star}★
                          {(entry.ascend ?? 0) > 0 ? ` · ${entry.ascend}阶` : ''}
                        </span>
                        <span>战力 {hPower.toLocaleString()}</span>
                        <span className="formation-bench-skill">
                          【{hero.skill.name}】{hero.skill.type}
                        </span>
                      </div>
                    </div>
                  </div>
                  <span className="formation-pick-cta">
                    {selectedHero ? `替换 ${selectedHero.name}` : '补位上阵'}
                  </span>
                </button>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
