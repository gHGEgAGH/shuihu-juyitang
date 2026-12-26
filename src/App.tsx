import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { EquipSlot, OfflineSettleResult } from './engine/types.ts';
import type { ChallengeStageResult, PlayerState } from './state/gameState.ts';
import {
  ascendHero,
  challengeStage,
  claimPendingIdle,
  createNewGame,
  DEFAULT_CONFIG,
  DEFAULT_EQUIPMENT,
  DEFAULT_HEROES,
  DEFAULT_STAGES,
  enhanceEquip,
  equipItem,
  exchangeMinionsPick,
  exchangeMinionsRandomSr,
  gachaEquip,
  getLineupBonds,
  levelUpHero,
  pendingIdleAmount,
  pullGacha,
  replaceLineupHero,
  settleOffline,
  starUpHero,
  teamPower,
  toggleLineup,
  unequipItem,
} from './state/gameState.ts';
import { load, reset, save } from './state/storage.ts';
import BattleView from './ui/BattleView.tsx';
import BottomNav, { type TabId } from './ui/BottomNav.tsx';
import CodexTab from './ui/CodexTab.tsx';
import GachaTab from './ui/GachaTab.tsx';
import HeroesTab from './ui/HeroesTab.tsx';
import JuyitangTab from './ui/JuyitangTab.tsx';
import OfflineModal from './ui/OfflineModal.tsx';
import TopBar from './ui/TopBar.tsx';

function initGame(): {
  initialState: PlayerState;
  initialOffline: OfflineSettleResult | null;
} {
  const now = Date.now();
  const loaded = load();
  if (!loaded) {
    return {
      initialState: createNewGame(now),
      initialOffline: null,
    };
  }
  const { nextState, settle } = settleOffline(
    loaded,
    now,
    Math.random,
    DEFAULT_CONFIG,
    DEFAULT_HEROES,
    DEFAULT_STAGES,
  );
  return {
    initialState: nextState,
    initialOffline: settle.silver > 0 || settle.push ? settle : null,
  };
}

export default function App() {
  const initRef = useRef<ReturnType<typeof initGame> | null>(null);
  if (initRef.current === null) {
    initRef.current = initGame();
  }

  const [state, setState] = useState<PlayerState>(initRef.current.initialState);
  const [offlineSettle, setOfflineSettle] = useState<OfflineSettleResult | null>(
    initRef.current.initialOffline,
  );
  const [activeTab, setActiveTab] = useState<TabId>('juyitang');
  const [selectedStageId, setSelectedStageId] = useState<number>(() =>
    Math.min(DEFAULT_STAGES.length, initRef.current!.initialState.maxStage + 1),
  );
  const [battleState, setBattleState] = useState<{
    id: number;
    session: ChallengeStageResult;
  } | null>(null);
  const battleSeqRef = useRef(0);

  const stateRef = useRef(state);
  stateRef.current = state;

  // Auto-save on every state change
  useEffect(() => {
    save(state);
  }, [state]);

  // 回到前台时结算：离线自动闯关 + 挂机累积（收益进待领取池，不自动入账）
  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState !== 'visible') return;
      const { nextState, settle } = settleOffline(
        stateRef.current,
        Date.now(),
        Math.random,
        DEFAULT_CONFIG,
        DEFAULT_HEROES,
        DEFAULT_STAGES,
      );
      setState(nextState);
      if (settle.silver > 0 || settle.push) {
        setOfflineSettle(settle);
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, []);

  const power = useMemo(
    () => teamPower(state, DEFAULT_CONFIG, DEFAULT_HEROES),
    [state],
  );
  const bondBonusPct = useMemo(
    () => Math.round(getLineupBonds(state, DEFAULT_CONFIG, DEFAULT_HEROES).totalBonus * 100),
    [state],
  );

  const handleStartBattle = useCallback((stageId: number) => {
    const current = stateRef.current;
    if (current.lineup.length === 0) return;
    const session = challengeStage(
      current,
      stageId,
      Math.random,
      DEFAULT_CONFIG,
      DEFAULT_HEROES,
      DEFAULT_STAGES,
    );
    battleSeqRef.current += 1;
    setBattleState({ id: battleSeqRef.current, session });
  }, []);

  const handleCommitBattle = useCallback((nextState: PlayerState) => {
    setState(nextState);
    setSelectedStageId(Math.min(DEFAULT_STAGES.length, nextState.maxStage + 1));
  }, []);

  // 点「领取」才把待领挂机银两入账
  const handleManualCollectIdle = useCallback(() => {
    const { nextState, claimed } = claimPendingIdle(
      stateRef.current,
      Date.now(),
      DEFAULT_CONFIG,
    );
    if (claimed > 0) setState(nextState);
  }, []);

  // 离线弹窗「收入囊中」：领取全部待领银两并关闭弹窗
  const handleClaimOffline = useCallback(() => {
    const { nextState, claimed } = claimPendingIdle(
      stateRef.current,
      Date.now(),
      DEFAULT_CONFIG,
    );
    if (claimed > 0) setState(nextState);
    setOfflineSettle(null);
  }, []);

  const handleLevelUp = useCallback((heroId: string) => {
    const res = levelUpHero(stateRef.current, heroId, DEFAULT_CONFIG);
    if (res.ok) setState(res.nextState);
    return { ok: res.ok, error: res.error };
  }, []);

  const handleStarUp = useCallback((heroId: string) => {
    const res = starUpHero(stateRef.current, heroId, DEFAULT_CONFIG);
    if (res.ok) setState(res.nextState);
    return { ok: res.ok, error: res.error };
  }, []);

  const handleAscendHero = useCallback((heroId: string) => {
    const res = ascendHero(stateRef.current, heroId, DEFAULT_CONFIG);
    if (res.ok) setState(res.nextState);
    return { ok: res.ok, cost: res.cost, error: res.error };
  }, []);

  const handleEquipItem = useCallback((heroId: string, uid: number) => {
    const res = equipItem(stateRef.current, heroId, uid, DEFAULT_EQUIPMENT);
    if (res.ok) setState(res.nextState);
    return {
      ok: res.ok,
      previousOwnerId: res.previousOwnerId,
      error: res.error,
    };
  }, []);

  const handleUnequipItem = useCallback((heroId: string, slot: EquipSlot) => {
    const res = unequipItem(stateRef.current, heroId, slot);
    if (res.ok) setState(res.nextState);
    return { ok: res.ok, error: res.error };
  }, []);

  const handleEnhanceEquip = useCallback((uid: number) => {
    const res = enhanceEquip(
      stateRef.current,
      uid,
      DEFAULT_CONFIG,
      DEFAULT_EQUIPMENT,
    );
    if (res.ok) setState(res.nextState);
    return { ok: res.ok, cost: res.cost, error: res.error };
  }, []);

  const handleGachaEquip = useCallback(() => {
    const res = gachaEquip(
      stateRef.current,
      Math.random,
      DEFAULT_CONFIG,
      DEFAULT_EQUIPMENT,
    );
    if (res.ok) setState(res.nextState);
    return res;
  }, []);

  const handleToggleLineup = useCallback((heroId: string) => {
    const res = toggleLineup(stateRef.current, heroId);
    if (res.ok) setState(res.nextState);
    return { ok: res.ok, error: res.error };
  }, []);

  const handleReplaceLineup = useCallback((inHeroId: string, outHeroId: string) => {
    const res = replaceLineupHero(stateRef.current, inHeroId, outHeroId);
    if (res.ok) setState(res.nextState);
    return {
      ok: res.ok,
      swappedLevels: res.swappedLevels,
      error: res.error,
    };
  }, []);

  const handlePullGacha = useCallback((count: 1 | 10) => {
    const res = pullGacha(
      stateRef.current,
      count,
      Math.random,
      DEFAULT_CONFIG,
      DEFAULT_HEROES,
    );
    if (res.ok) setState(res.nextState);
    return res;
  }, []);

  const handleExchangeMinionsRandomSr = useCallback(() => {
    const res = exchangeMinionsRandomSr(
      stateRef.current,
      Math.random,
      DEFAULT_CONFIG,
      DEFAULT_HEROES,
    );
    if (res.ok) setState(res.nextState);
    return res;
  }, []);

  const handleExchangeMinionsPick = useCallback((heroId: string) => {
    const res = exchangeMinionsPick(
      stateRef.current,
      heroId,
      DEFAULT_CONFIG,
      DEFAULT_HEROES,
    );
    if (res.ok) setState(res.nextState);
    return res;
  }, []);

  const handleResetSave = useCallback(() => {
    reset();
    const fresh = createNewGame(Date.now());
    setState(fresh);
    setSelectedStageId(1);
    setBattleState(null);
    setOfflineSettle(null);
    setActiveTab('juyitang');
  }, []);

  return (
    <div className="viewport-bg">
      <div className="app-frame">
        <TopBar
          silver={state.silver}
          power={power}
          bondBonusPct={bondBonusPct}
          maxStage={state.maxStage}
          totalStages={DEFAULT_STAGES.length}
        />

        <main className="app-main">
          {activeTab === 'juyitang' && (
            <JuyitangTab
              state={state}
              config={DEFAULT_CONFIG}
              heroes={DEFAULT_HEROES}
              stages={DEFAULT_STAGES}
              selectedStageId={selectedStageId}
              onSelectStage={setSelectedStageId}
              onChallenge={handleStartBattle}
              onManualCollectIdle={handleManualCollectIdle}
            />
          )}

          {activeTab === 'heroes' && (
            <HeroesTab
              state={state}
              config={DEFAULT_CONFIG}
              heroes={DEFAULT_HEROES}
              onLevelUp={handleLevelUp}
              onStarUp={handleStarUp}
              onAscendHero={handleAscendHero}
              onEquipItem={handleEquipItem}
              onUnequipItem={handleUnequipItem}
              onEnhanceEquip={handleEnhanceEquip}
              onGachaEquip={handleGachaEquip}
              onToggleLineup={handleToggleLineup}
              onReplaceLineup={handleReplaceLineup}
            />
          )}

          {activeTab === 'gacha' && (
            <GachaTab
              state={state}
              config={DEFAULT_CONFIG}
              onPull={handlePullGacha}
              onExchangeRandomSr={handleExchangeMinionsRandomSr}
              onExchangePick={handleExchangeMinionsPick}
            />
          )}

          {activeTab === 'codex' && (
            <CodexTab
              roster={state.roster}
              heroes={DEFAULT_HEROES}
              onResetSave={handleResetSave}
            />
          )}
        </main>

        <BottomNav activeTab={activeTab} onSelect={setActiveTab} />

        {battleState && (
          <BattleView
            key={battleState.id}
            session={battleState.session}
            totalStages={DEFAULT_STAGES.length}
            config={DEFAULT_CONFIG}
            onCommitResult={handleCommitBattle}
            onClose={() => setBattleState(null)}
            onRetry={(stageId) => handleStartBattle(stageId)}
            onNextStage={(nextStageId) => {
              setSelectedStageId(nextStageId);
              handleStartBattle(nextStageId);
            }}
          />
        )}

        {offlineSettle && (
          <OfflineModal
            settle={offlineSettle}
            capHours={DEFAULT_CONFIG.offlineCapHours}
            totalStages={DEFAULT_STAGES.length}
            pendingSilver={Math.floor(pendingIdleAmount(state, Date.now(), DEFAULT_CONFIG))}
            onClaim={handleClaimOffline}
            onClose={() => setOfflineSettle(null)}
          />
        )}
      </div>
    </div>
  );
}
