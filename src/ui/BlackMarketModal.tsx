import { useEffect, useMemo, useState } from 'react';
import {
  DEFAULT_ECONOMY_CONFIG,
  equipSlotLabel,
  getMarketNextRefreshTs,
  smeltEquipValue,
} from '../engine/economy.ts';
import type {
  BuyMarketOfferResult,
  PlayerState,
  RefreshMarketResult,
  SmeltEquipmentResult,
} from '../state/gameState.ts';
import { DEFAULT_EQUIPMENT } from '../state/gameState.ts';

interface BlackMarketModalProps {
  state: PlayerState;
  onBuyOffer: (offerId: string) => BuyMarketOfferResult;
  onRefreshMarket: () => RefreshMarketResult;
  onSmeltEquipment: (uids: number[]) => SmeltEquipmentResult;
  onClose: () => void;
}

function formatCountdown(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(h)}:${pad(m)}:${pad(s)}`;
}

export default function BlackMarketModal({
  state,
  onBuyOffer,
  onRefreshMarket,
  onSmeltEquipment,
  onClose,
}: BlackMarketModalProps) {
  const [subTab, setSubTab] = useState<'market' | 'smelt'>('market');
  const [now, setNow] = useState(() => Date.now());
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2600);
    return () => window.clearTimeout(t);
  }, [toast]);

  const econ = state.economy;
  const offers = econ?.marketOffers ?? [];
  const nextRefreshTs = getMarketNextRefreshTs(
    now,
    DEFAULT_ECONOMY_CONFIG.blackMarket.cycleHours,
  );
  const remainMs = Math.max(0, nextRefreshTs - now);
  const freeRef = econ?.marketFreeRefresh ?? 0;
  const usedRef = econ?.marketRefreshUsed ?? 0;
  const maxRef = DEFAULT_ECONOMY_CONFIG.blackMarket.dailyManualRefreshMax;
  const refCost = DEFAULT_ECONOMY_CONFIG.blackMarket.manualRefreshCost;

  const equippedUidSet = useMemo(() => {
    const s = new Set<number>();
    for (const entry of Object.values(state.roster)) {
      if (entry.equip?.weapon) s.add(entry.equip.weapon);
      if (entry.equip?.armor) s.add(entry.equip.armor);
      if (entry.equip?.mount) s.add(entry.equip.mount);
    }
    return s;
  }, [state.roster]);

  const defMap = useMemo(
    () => new Map(DEFAULT_EQUIPMENT.map((d) => [d.id, d])),
    [],
  );

  const idleEquips = useMemo(() => {
    return state.equipment
      .filter((item) => !equippedUidSet.has(item.uid))
      .map((item) => {
        const def = defMap.get(item.defId);
        if (!def) return null;
        return {
          item,
          def,
          value: smeltEquipValue(def.quality, item.level),
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)
      .sort((a, b) => a.def.quality - b.def.quality || a.item.level - b.item.level);
  }, [state.equipment, equippedUidSet, defMap]);

  const lowQualityIdleUids = useMemo(
    () => idleEquips.filter((x) => x.def.quality <= 2).map((x) => x.item.uid),
    [idleEquips],
  );

  const handleBuy = (offerId: string) => {
    const res = onBuyOffer(offerId);
    if (res.ok) {
      setToast(`成交！${res.gainText ?? '已入库'}`);
    } else if (res.error) {
      setToast(res.error);
    }
  };

  const handleRefresh = () => {
    const res = onRefreshMarket();
    if (res.ok) {
      setToast(
        res.usedFree
          ? '已使用免费刷新，鬼市货架焕然一新！'
          : `花费 ${res.cost} 两刷新鬼市货架！`,
      );
    } else if (res.error) {
      setToast(res.error);
    }
  };

  const handleSmelt = (uids: number[]) => {
    const res = onSmeltEquipment(uids);
    if (res.ok) {
      setToast(
        `熔炼 ${res.smeltedCount} 件闲置装备，回收 +${res.silverGained.toLocaleString()} 两银子！`,
      );
    } else if (res.error) {
      setToast(res.error);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="十字坡限时黑市"
      onClick={onClose}
    >
      <div
        className="modal-card econ-modal-card market-modal-card"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="econ-modal-head">
          <div className="econ-head-left">
            <span className="modal-seal">鬼市</span>
            <div>
              <h2>十字坡 · 限时黑市</h2>
              <div className="muted-small">
                下轮自动换货倒计时 <strong className="market-timer">{formatCountdown(remainMs)}</strong>
              </div>
            </div>
          </div>
          <button type="button" className="btn-icon" aria-label="关闭" onClick={onClose}>
            ×
          </button>
        </div>

        {/* 资产栏 + 子页切换 */}
        <div className="market-top-strip">
          <div className="market-subtabs">
            <button
              type="button"
              className={`formation-chip ${subTab === 'market' ? 'active' : ''}`}
              onClick={() => setSubTab('market')}
            >
              🕯️ 限时货架（6）
            </button>
            <button
              type="button"
              className={`formation-chip ${subTab === 'smelt' ? 'active' : ''}`}
              onClick={() => setSubTab('smelt')}
            >
              🔥 铁匠熔炉（{idleEquips.length}）
            </button>
          </div>
          <div className="market-wallet">
            <span>🪙 {state.silver.toLocaleString()}</span>
            <span>📜 {state.talismans ?? 0}</span>
            <span>🎖️ {state.tokens}</span>
            <span>⚔️ {state.minions}</span>
          </div>
        </div>

        {toast && <div className="formation-toast">{toast}</div>}

        {subTab === 'market' ? (
          <>
            <div className="market-offer-grid">
              {offers.map((offer) => {
                const canAfford =
                  offer.currency === 'silver'
                    ? state.silver >= offer.price
                    : state.minions >= offer.price;
                return (
                  <div
                    key={offer.id}
                    className={`market-offer-card ${offer.purchased ? 'sold' : ''}`}
                  >
                    <div className="market-offer-badges">
                      <span className="market-fold-badge">{offer.discountFold}折</span>
                      {offer.badge && (
                        <span className="market-kind-badge">{offer.badge}</span>
                      )}
                    </div>
                    <div className="market-offer-title">{offer.title}</div>
                    <div className="market-offer-sub">{offer.subtitle}</div>
                    <div className="market-price-row">
                      <span className="market-price-now">
                        {offer.currency === 'silver' ? '🪙' : '⚔️'} {offer.price}
                        {offer.currency === 'silver' ? '两' : '喽啰'}
                      </span>
                      <span className="market-price-orig">
                        原{offer.originalPrice}
                      </span>
                    </div>
                    <button
                      type="button"
                      className={
                        offer.purchased
                          ? 'btn-secondary market-buy-btn'
                          : 'btn-primary market-buy-btn'
                      }
                      disabled={offer.purchased || !canAfford}
                      onClick={() => handleBuy(offer.id)}
                    >
                      {offer.purchased
                        ? '本期已购'
                        : canAfford
                          ? '限购抢兑'
                          : offer.currency === 'silver'
                            ? '银两不足'
                            : '喽啰不足'}
                    </button>
                  </div>
                );
              })}
            </div>

            <div className="market-footer-bar">
              <span className="muted-small">
                {freeRef > 0
                  ? `拥有 ${freeRef} 次免费刷新（生辰纲赠送）`
                  : `今日手动刷新：${usedRef}/${maxRef} 次`}
              </span>
              <button
                type="button"
                className="btn-secondary market-refresh-btn"
                disabled={freeRef <= 0 && (usedRef >= maxRef || state.silver < refCost)}
                onClick={handleRefresh}
              >
                {freeRef > 0
                  ? `🔄 免费刷新（剩 ${freeRef}）`
                  : `🔄 换一批（${refCost} 两）`}
              </button>
            </div>
          </>
        ) : (
          <div className="smelt-panel">
            <div className="smelt-toolbar">
              <span className="muted-small">
                仅显示未穿戴的闲置装备，熔炼后直接返还银两。
              </span>
              <button
                type="button"
                className="btn-primary smelt-batch-btn"
                disabled={lowQualityIdleUids.length === 0}
                onClick={() => handleSmelt(lowQualityIdleUids)}
              >
                🔥 一键熔炼凡/良装（{lowQualityIdleUids.length}）
              </button>
            </div>

            <div className="smelt-list">
              {idleEquips.length === 0 ? (
                <div className="formation-bench-empty">
                  背包暂无闲置装备，打关卡或逛军械库获得多余装备后可在此熔炼换银两。
                </div>
              ) : (
                idleEquips.map(({ item, def, value }) => (
                  <div key={item.uid} className="smelt-row">
                    <div>
                      <div className="smelt-row-title">
                        <span className={`equip-q${def.quality}`}>
                          [{def.qualityName}] {def.name}
                        </span>
                        {item.level > 0 && (
                          <span className="muted-small"> +{item.level}</span>
                        )}
                      </div>
                      <div className="muted-small">
                        {equipSlotLabel(def.slot)} · 可回收 <strong>+{value} 两</strong>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn-secondary smelt-one-btn"
                      onClick={() => handleSmelt([item.uid])}
                    >
                      熔炼 +{value}
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
