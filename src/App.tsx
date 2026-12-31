import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ChestTier } from './engine/chests.ts';
import type { DailyTaskId } from './engine/economy.ts';
import { TOWER_MAX_FLOOR } from './engine/tower.ts';
import type { AccountMode, EquipSlot, Faction, OfflineSettleResult } from './engine/types.ts';
import {
  accountGachaRecentKey,
  createAccount,
  deleteAccount,
  ensureAccountRegistry,
  importAccountCode,
  loadAccountState,
  renameAccount,
  resetAccountSave,
  saveAccountState,
  touchAccountActive,
  type AccountProfile,
  type AccountRegistry,
} from './state/accounts.ts';
import type { ChallengeStageResult, ConvoyChallengeResult, PlayerState } from './state/gameState.ts';
import {
  ascendHero,
  autoArrangeLineupState,
  autoClimbTower,
  autoEquipBestForHero,
  buildConvoyBattleSession,
  buyBlackMarketOffer,
  buyTokenExchangeOffer,
  challengeStage,
  challengeTowerFloor,
  checkEncounterTrigger,
  claimAllCodexRewards,
  claimCodexHeroReward,
  claimCodexMilestone,
  claimDailyMilestone,
  claimDailyTask,
  claimPendingIdle,
  claimQuickIdle,
  claimSevenDayTask,
  claimTowerDailySalary,
  claimWeeklyMilestone,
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
  getNavRedDots,
  getStage,
  levelUpHero,
  levelUpHeroBatch,
  openChestAction,
  pendingIdleAmount,
  pullGacha,
  refreshBlackMarket,
  replaceLineupHero,
  resetHeroProgress,
  resolveEncounterAction,
  runConvoyChallenge,
  setGachaWishlist,
  settleOffline,
  smeltEquipment,
  starUpHero,
  swapLineupSlots,
  syncStateEconomy,
  teamPower,
  toggleLineup,
  unequipItem,
} from './state/gameState.ts';
import BottomNav, { type TabId } from './ui/BottomNav.tsx';
import JuyitangTab from './ui/JuyitangTab.tsx';
import LoginScreen from './ui/LoginScreen.tsx';
import TopBar from './ui/TopBar.tsx';

const BattleView = lazy(() => import('./ui/BattleView.tsx'));
const BlackMarketModal = lazy(() => import('./ui/BlackMarketModal.tsx'));
const ChestModal = lazy(() => import('./ui/ChestModal.tsx'));
const CodexTab = lazy(() => import('./ui/CodexTab.tsx'));
const ConvoyModal = lazy(() => import('./ui/ConvoyModal.tsx'));
const DailyTasksModal = lazy(() => import('./ui/DailyTasksModal.tsx'));
const EncounterModal = lazy(() => import('./ui/EncounterModal.tsx'));
const FormationModal = lazy(() => import('./ui/FormationModal.tsx'));
const GachaTab = lazy(() => import('./ui/GachaTab.tsx'));
const HeroesTab = lazy(() => import('./ui/HeroesTab.tsx'));
const OfflineModal = lazy(() => import('./ui/OfflineModal.tsx'));
const SevenDayModal = lazy(() => import('./ui/SevenDayModal.tsx'));
const TowerModal = lazy(() => import('./ui/TowerModal.tsx'));
const WeeklyEventModal = lazy(() => import('./ui/WeeklyEventModal.tsx'));

export default function App() {
  const [registry, setRegistry] = useState<AccountRegistry>(() =>
    ensureAccountRegistry(Date.now()),
  );
  const [activeAccount, setActiveAccount] = useState<AccountProfile | null>(null);
  const [state, setState] = useState<PlayerState>(() => createNewGame(Date.now()));
  const [offlineSettle, setOfflineSettle] = useState<OfflineSettleResult | null>(null);
  const [activeTab, setActiveTab] = useState<TabId>('juyitang');
  const [selectedStageId, setSelectedStageId] = useState<number>(1);
  const [battleState, setBattleState] = useState<{
    id: number;
    mode: 'stage' | 'tower' | 'convoy';
    session: ChallengeStageResult;
  } | null>(null);
  const [formationModalSlot, setFormationModalSlot] = useState<number | null>(null);
  const [activeEconModal, setActiveEconModal] = useState<
    'tower' | 'chests' | 'sevenday' | 'weekly' | 'encounter' | 'daily' | 'convoy' | 'market' | null
  >(null);
  const battleSeqRef = useRef(0);

  const stateRef = useRef(state);
  stateRef.current = state;
  const activeAccountRef = useRef(activeAccount);
  activeAccountRef.current = activeAccount;

  // 进入指定寨主账号：读取该账号独立存档 + 立即结算离线上次至今的自动闯关与挂机收益
  const enterAccount = useCallback((account: AccountProfile) => {
    const now = Date.now();
    const loaded = loadAccountState(account, now);
    const { nextState, settle } = settleOffline(
      loaded,
      now,
      Math.random,
      DEFAULT_CONFIG,
      DEFAULT_HEROES,
      DEFAULT_STAGES,
    );
    const syncedState = syncStateEconomy(nextState, now, Math.random);
    const encChecked = checkEncounterTrigger(syncedState, now, Math.random).nextState;
    saveAccountState(account.id, encChecked);
    setRegistry((prev) => touchAccountActive(prev, account.id, now));
    setActiveAccount(account);
    setState(encChecked);
    setSelectedStageId(
      DEFAULT_CONFIG.endlessStages
        ? encChecked.maxStage + 1
        : Math.min(DEFAULT_STAGES.length, encChecked.maxStage + 1),
    );
    setActiveTab('juyitang');
    setBattleState(null);
    setFormationModalSlot(null);
    setActiveEconModal(null);
    setOfflineSettle(settle.silver > 0 || settle.push ? settle : null);
  }, []);

  // 切换账号：保存当前进度并退回登录门户（此后该账号自动开始累计离线时间）
  const handleSwitchAccount = useCallback(() => {
    const cur = activeAccountRef.current;
    if (cur) {
      saveAccountState(cur.id, stateRef.current);
      setRegistry((prev) => touchAccountActive(prev, cur.id, Date.now()));
    }
    setActiveAccount(null);
    setBattleState(null);
    setOfflineSettle(null);
    setFormationModalSlot(null);
  }, []);

  const handleCreateAccount = useCallback(
    (input: { name: string; faction: Faction; mode?: AccountMode; pin?: string }) => {
      const now = Date.now();
      const res = createAccount(registry, input, now);
      if (!res.ok || !res.account || !res.state) {
        return { ok: false, error: res.error };
      }
      setRegistry(res.registry);
      setActiveAccount(res.account);
      const synced = syncStateEconomy(res.state, now, Math.random);
      saveAccountState(res.account.id, synced);
      setState(synced);
      setSelectedStageId(1);
      setActiveTab('juyitang');
      setBattleState(null);
      setFormationModalSlot(null);
      setActiveEconModal(null);
      setOfflineSettle(null);
      return { ok: true };
    },
    [registry],
  );

  const handleRenameAccount = useCallback(
    (accountId: string, newName: string) => {
      const res = renameAccount(registry, accountId, newName);
      if (res.ok) setRegistry(res.registry);
      return { ok: res.ok, error: res.error };
    },
    [registry],
  );

  const handleDeleteAccount = useCallback(
    (accountId: string) => {
      const nextReg = deleteAccount(registry, accountId);
      setRegistry(nextReg);
    },
    [registry],
  );

  const handleImportCode = useCallback(
    (code: string) => {
      const res = importAccountCode(code, registry, Date.now());
      if (res.ok) setRegistry(res.registry);
      return { ok: res.ok, error: res.error };
    },
    [registry],
  );

  // 已登录时，任何状态变动自动写入当前账号独立存档
  useEffect(() => {
    if (!activeAccount) return;
    saveAccountState(activeAccount.id, state);
  }, [activeAccount, state]);

  // 回到前台时结算当前账号：离线自动闯关 + 挂机累积
  useEffect(() => {
    if (!activeAccount) return;
    const handleVisibility = () => {
      if (document.visibilityState !== 'visible') return;
      const curAcc = activeAccountRef.current;
      if (!curAcc) return;
      const now = Date.now();
      const { nextState, settle } = settleOffline(
        stateRef.current,
        now,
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
  }, [activeAccount]);

  const power = useMemo(
    () => teamPower(state, DEFAULT_CONFIG, DEFAULT_HEROES),
    [state],
  );
  const bondBonusPct = useMemo(
    () =>
      Math.round(
        getLineupBonds(state, DEFAULT_CONFIG, DEFAULT_HEROES).totalBonus * 100,
      ),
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
    setBattleState({ id: battleSeqRef.current, mode: 'stage', session });
  }, []);

  const handleStartTowerBattle = useCallback((floor: number) => {
    const current = stateRef.current;
    if (current.lineup.length === 0) return;
    const session = challengeTowerFloor(
      current,
      floor,
      Math.random,
      DEFAULT_CONFIG,
      DEFAULT_HEROES,
      DEFAULT_EQUIPMENT,
    );
    battleSeqRef.current += 1;
    setBattleState({ id: battleSeqRef.current, mode: 'tower', session });
  }, []);

  const handleAutoClimbTower = useCallback((maxSteps = 10) => {
    const res = autoClimbTower(
      stateRef.current,
      maxSteps,
      Math.random,
      DEFAULT_CONFIG,
      DEFAULT_HEROES,
      DEFAULT_EQUIPMENT,
    );
    setState(res.nextState);
    return res;
  }, []);

  const handleClaimTowerSalary = useCallback(() => {
    const res = claimTowerDailySalary(stateRef.current, Date.now());
    if (res.ok) setState(res.nextState);
    return res;
  }, []);

  const handleOpenChest = useCallback((tier: ChestTier, count: number | 'all') => {
    const res = openChestAction(
      stateRef.current,
      tier,
      count,
      Math.random,
      DEFAULT_CONFIG,
      DEFAULT_HEROES,
      DEFAULT_EQUIPMENT,
      Date.now(),
    );
    if (res.ok) setState(res.nextState);
    return res;
  }, []);

  const handleClaimSevenDay = useCallback((taskId: string) => {
    const res = claimSevenDayTask(
      stateRef.current,
      taskId,
      Date.now(),
      DEFAULT_HEROES,
      DEFAULT_EQUIPMENT,
    );
    if (res.ok) setState(res.nextState);
    return res;
  }, []);

  const handleClaimWeekly = useCallback((milestoneId: string) => {
    const res = claimWeeklyMilestone(
      stateRef.current,
      milestoneId,
      Date.now(),
      DEFAULT_HEROES,
      DEFAULT_EQUIPMENT,
    );
    if (res.ok) setState(res.nextState);
    return res;
  }, []);

  const handleBuyTokenExchange = useCallback((offerId: string) => {
    const res = buyTokenExchangeOffer(stateRef.current, offerId, Date.now());
    if (res.ok) setState(res.nextState);
    return res;
  }, []);

  const handleResolveEncounter = useCallback((choiceIndex: 0 | 1) => {
    const res = resolveEncounterAction(stateRef.current, choiceIndex, Date.now(), DEFAULT_CONFIG);
    if (res.ok) setState(res.nextState);
    return res;
  }, []);

  const handleCommitBattle = useCallback((nextState: PlayerState) => {
    // 被动检查江湖奇遇：绝不自动弹窗打断自动连推，仅在满足冷却时挂到角标气泡
    const withEncounter = checkEncounterTrigger(nextState, Date.now(), Math.random).nextState;
    setState(withEncounter);
    setSelectedStageId((prev) =>
      battleState?.mode === 'tower' || battleState?.mode === 'convoy'
        ? prev
        : DEFAULT_CONFIG.endlessStages
          ? withEncounter.maxStage + 1
          : Math.min(DEFAULT_STAGES.length, withEncounter.maxStage + 1),
    );
  }, [battleState?.mode]);

  const handleManualCollectIdle = useCallback(() => {
    const { nextState, claimed } = claimPendingIdle(
      stateRef.current,
      Date.now(),
      DEFAULT_CONFIG,
    );
    if (claimed > 0) setState(nextState);
  }, []);

  const handleClaimQuickIdle = useCallback(() => {
    const res = claimQuickIdle(stateRef.current, Date.now(), DEFAULT_CONFIG);
    if (res.ok) setState(res.nextState);
    return { ok: res.ok, silverGained: res.silverGained, error: res.error };
  }, []);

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

  const handleLevelUpBatch = useCallback((heroId: string, steps: number | 'max') => {
    const res = levelUpHeroBatch(stateRef.current, heroId, steps, DEFAULT_CONFIG);
    if (res.ok) setState(res.nextState);
    return {
      ok: res.ok,
      levelsGained: res.levelsGained,
      totalCost: res.totalCost,
      error: res.error,
    };
  }, []);

  const handleResetHero = useCallback((heroId: string) => {
    const res = resetHeroProgress(stateRef.current, heroId, DEFAULT_CONFIG);
    if (res.ok) setState(res.nextState);
    return {
      ok: res.ok,
      refundSilver: res.refundSilver,
      refundTokens: res.refundTokens,
      error: res.error,
    };
  }, []);

  const handleAutoEquipHero = useCallback((heroId: string) => {
    const res = autoEquipBestForHero(
      stateRef.current,
      heroId,
      DEFAULT_CONFIG,
      DEFAULT_EQUIPMENT,
    );
    if (res.ok) setState(res.nextState);
    return { ok: res.ok, equippedCount: res.equippedCount, error: res.error };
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

  const handleReplaceLineup = useCallback(
    (inHeroId: string, outHeroId: string, swapEquip = false) => {
      const res = replaceLineupHero(stateRef.current, inHeroId, outHeroId, {
        swapEquip,
      });
      if (res.ok) setState(res.nextState);
      return {
        ok: res.ok,
        swappedLevels: res.swappedLevels,
        swappedAscends: res.swappedAscends,
        swappedEquip: res.swappedEquip,
        error: res.error,
      };
    },
    [],
  );

  const handleSwapLineupSlots = useCallback((indexA: number, indexB: number) => {
    const res = swapLineupSlots(stateRef.current, indexA, indexB);
    if (res.ok) setState(res.nextState);
    return { ok: res.ok, error: res.error };
  }, []);

  const handleAutoArrangeLineup = useCallback(() => {
    const res = autoArrangeLineupState(stateRef.current, DEFAULT_HEROES);
    if (res.ok && res.changed) setState(res.nextState);
    return { ok: res.ok, changed: res.changed, error: res.error };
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

  const handleSetWishlist = useCallback((wishlist: string[]) => {
    const res = setGachaWishlist(
      stateRef.current,
      wishlist,
      DEFAULT_HEROES,
      DEFAULT_CONFIG,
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

  const handleClaimDailyTask = useCallback((taskId: DailyTaskId) => {
    const res = claimDailyTask(stateRef.current, taskId, Date.now());
    if (res.ok) setState(res.nextState);
    return { ok: res.ok, reward: res.reward, error: res.error };
  }, []);

  const handleClaimDailyMilestone = useCallback((milestoneId: string) => {
    const res = claimDailyMilestone(stateRef.current, milestoneId, Date.now());
    if (res.ok) setState(res.nextState);
    return { ok: res.ok, reward: res.reward, error: res.error };
  }, []);

  const handleRunConvoy = useCallback(() => {
    const res = runConvoyChallenge(
      stateRef.current,
      Date.now(),
      Math.random,
      DEFAULT_CONFIG,
      DEFAULT_HEROES,
      DEFAULT_EQUIPMENT,
    );
    if (res.ok) setState(res.nextState);
    return res;
  }, []);

  const handleStartConvoyBattle = useCallback(() => {
    const res = runConvoyChallenge(
      stateRef.current,
      Date.now(),
      Math.random,
      DEFAULT_CONFIG,
      DEFAULT_HEROES,
      DEFAULT_EQUIPMENT,
    );
    if (!res.ok) return { ok: false, error: res.error };
    const session = buildConvoyBattleSession(res);
    if (!session) return { ok: false, error: '无法构建生辰纲战报' };
    battleSeqRef.current += 1;
    setBattleState({ id: battleSeqRef.current, mode: 'convoy', session });
    return { ok: true };
  }, []);

  const handleReplayConvoyBattle = useCallback((res: ConvoyChallengeResult) => {
    const session = buildConvoyBattleSession(res, { isReplay: true });
    if (!session) return;
    battleSeqRef.current += 1;
    setBattleState({ id: battleSeqRef.current, mode: 'convoy', session });
  }, []);

  const handleBuyMarketOffer = useCallback((offerId: string) => {
    const res = buyBlackMarketOffer(
      stateRef.current,
      offerId,
      Date.now(),
      DEFAULT_CONFIG,
      DEFAULT_HEROES,
      DEFAULT_EQUIPMENT,
    );
    if (res.ok) setState(res.nextState);
    return res;
  }, []);

  const handleRefreshMarket = useCallback(() => {
    const res = refreshBlackMarket(
      stateRef.current,
      Date.now(),
      Math.random,
      DEFAULT_HEROES,
      DEFAULT_EQUIPMENT,
    );
    if (res.ok) setState(res.nextState);
    return res;
  }, []);

  const handleSmeltEquipment = useCallback((uids: number[]) => {
    const res = smeltEquipment(
      stateRef.current,
      uids,
      Date.now(),
      DEFAULT_EQUIPMENT,
    );
    if (res.ok) setState(res.nextState);
    return res;
  }, []);

  const handleClaimCodexHero = useCallback((heroId: string) => {
    const res = claimCodexHeroReward(stateRef.current, heroId, DEFAULT_HEROES);
    if (res.ok) setState(res.nextState);
    return res;
  }, []);

  const handleClaimCodexMilestone = useCallback((milestoneId: string) => {
    const res = claimCodexMilestone(stateRef.current, milestoneId, DEFAULT_HEROES);
    if (res.ok) setState(res.nextState);
    return res;
  }, []);

  const handleClaimAllCodex = useCallback(() => {
    const res = claimAllCodexRewards(stateRef.current, DEFAULT_HEROES);
    if (res.ok) setState(res.nextState);
    return res;
  }, []);

  // 只重置当前登录寨主的存档（保留所选开局流派），绝不影响其他账号
  const handleResetSave = useCallback(() => {
    const cur = activeAccountRef.current;
    if (!cur) return;
    const now = Date.now();
    const fresh = syncStateEconomy(resetAccountSave(cur, now), now, Math.random);
    saveAccountState(cur.id, fresh);
    setState(fresh);
    setSelectedStageId(1);
    setBattleState(null);
    setOfflineSettle(null);
    setActiveEconModal(null);
    setActiveTab('juyitang');
  }, []);

  const navRedDots = useMemo(
    () => getNavRedDots(state, Date.now(), DEFAULT_CONFIG, DEFAULT_HEROES),
    [state],
  );

  // 未登录时展示「百八星宿 · 分寨开荒」登录门户页
  if (!activeAccount) {
    return (
      <LoginScreen
        registry={registry}
        config={DEFAULT_CONFIG}
        heroes={DEFAULT_HEROES}
        totalStages={DEFAULT_STAGES.length}
        onEnterAccount={enterAccount}
        onCreateAccount={handleCreateAccount}
        onRenameAccount={handleRenameAccount}
        onDeleteAccount={handleDeleteAccount}
        onImportCode={handleImportCode}
      />
    );
  }

  return (
    <div className="viewport-bg">
      <div className="app-frame">
        <TopBar
          silver={state.silver}
          talismans={state.talismans ?? 0}
          power={power}
          bondBonusPct={bondBonusPct}
          maxStage={state.maxStage}
          totalStages={DEFAULT_STAGES.length}
          endlessStages={DEFAULT_CONFIG.endlessStages}
          accountName={activeAccount.name}
          accountFaction={activeAccount.faction}
          accountMode={activeAccount.mode ?? state.mode ?? 'normal'}
          onSwitchAccount={handleSwitchAccount}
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
              onClaimQuickIdle={handleClaimQuickIdle}
              onOpenFormation={(slotIdx = 0) => setFormationModalSlot(slotIdx)}
              onOpenTower={() => setActiveEconModal('tower')}
              onOpenChests={() => setActiveEconModal('chests')}
              onOpenSevenDay={() => setActiveEconModal('sevenday')}
              onOpenWeeklyEvent={() => setActiveEconModal('weekly')}
              onOpenEncounter={() => setActiveEconModal('encounter')}
              onOpenDailyTasks={() => {
                setState((prev) => syncStateEconomy(prev, Date.now(), Math.random));
                setActiveEconModal('daily');
              }}
              onOpenConvoy={() => {
                setState((prev) => syncStateEconomy(prev, Date.now(), Math.random));
                setActiveEconModal('convoy');
              }}
              onOpenBlackMarket={() => {
                setState((prev) => syncStateEconomy(prev, Date.now(), Math.random));
                setActiveEconModal('market');
              }}
            />
          )}

          <Suspense fallback={<div className="paper-card muted-small">正在开启卷宗…</div>}>
            {activeTab === 'heroes' && (
              <HeroesTab
                state={state}
                config={DEFAULT_CONFIG}
                heroes={DEFAULT_HEROES}
                onLevelUp={handleLevelUp}
                onLevelUpBatch={handleLevelUpBatch}
                onResetHero={handleResetHero}
                onAutoEquipHero={handleAutoEquipHero}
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
                recentStorageKey={accountGachaRecentKey(activeAccount.id)}
                onPull={handlePullGacha}
                onSetWishlist={handleSetWishlist}
                onExchangeRandomSr={handleExchangeMinionsRandomSr}
                onExchangePick={handleExchangeMinionsPick}
              />
            )}

            {activeTab === 'codex' && (
              <CodexTab
                roster={state.roster}
                codexClaimed={state.codexClaimed}
                heroes={DEFAULT_HEROES}
                onClaimHeroReward={handleClaimCodexHero}
                onClaimMilestone={handleClaimCodexMilestone}
                onClaimAllRewards={handleClaimAllCodex}
                onResetSave={handleResetSave}
              />
            )}
          </Suspense>
        </main>

        <BottomNav
          activeTab={activeTab}
          redDots={navRedDots}
          onSelect={setActiveTab}
        />

        <Suspense fallback={null}>
        {battleState && (
          <BattleView
            key={battleState.id}
            session={battleState.session}
            totalStages={
              battleState.mode === 'tower' ? TOWER_MAX_FLOOR : DEFAULT_STAGES.length
            }
            config={
              battleState.mode === 'tower' || battleState.mode === 'convoy'
                ? { ...DEFAULT_CONFIG, endlessStages: false }
                : DEFAULT_CONFIG
            }
            onCommitResult={handleCommitBattle}
            onClose={() => setBattleState(null)}
            onRetry={(id) => {
              if (battleState.mode === 'tower') {
                handleStartTowerBattle(id);
              } else if (battleState.mode === 'convoy') {
                handleStartConvoyBattle();
              } else {
                handleStartBattle(id);
              }
            }}
            onNextStage={(nextId) => {
              if (battleState.mode === 'tower') {
                handleStartTowerBattle(nextId);
              } else {
                setSelectedStageId(nextId);
                handleStartBattle(nextId);
              }
            }}
          />
        )}

        {offlineSettle && (
          <OfflineModal
            settle={offlineSettle}
            capHours={DEFAULT_CONFIG.offlineCapHours}
            totalStages={DEFAULT_STAGES.length}
            pendingSilver={Math.floor(
              pendingIdleAmount(state, Date.now(), DEFAULT_CONFIG),
            )}
            onClaim={handleClaimOffline}
            onClose={() => setOfflineSettle(null)}
          />
        )}

        {formationModalSlot !== null && (
          <FormationModal
            state={state}
            config={DEFAULT_CONFIG}
            heroes={DEFAULT_HEROES}
            frontierStage={getStage(state.maxStage + 1, DEFAULT_STAGES, DEFAULT_HEROES)}
            initialSlotIndex={formationModalSlot}
            onSwapSlots={handleSwapLineupSlots}
            onReplaceHero={handleReplaceLineup}
            onToggleLineup={handleToggleLineup}
            onAutoArrange={handleAutoArrangeLineup}
            onGoToGacha={() => setActiveTab('gacha')}
            onClose={() => setFormationModalSlot(null)}
          />
        )}

        {activeEconModal === 'tower' && (
          <TowerModal
            state={state}
            heroes={DEFAULT_HEROES}
            onChallengeFloor={handleStartTowerBattle}
            onAutoClimb={handleAutoClimbTower}
            onClaimSalary={handleClaimTowerSalary}
            onOpenFormation={() => setFormationModalSlot(0)}
            onClose={() => setActiveEconModal(null)}
          />
        )}

        {activeEconModal === 'chests' && (
          <ChestModal
            state={state}
            config={DEFAULT_CONFIG}
            heroes={DEFAULT_HEROES}
            equipmentDefs={DEFAULT_EQUIPMENT}
            onOpenChest={handleOpenChest}
            onClose={() => setActiveEconModal(null)}
          />
        )}

        {activeEconModal === 'sevenday' && (
          <SevenDayModal
            state={state}
            onClaimTask={handleClaimSevenDay}
            onClose={() => setActiveEconModal(null)}
          />
        )}

        {activeEconModal === 'weekly' && (
          <WeeklyEventModal
            state={state}
            onClaimMilestone={handleClaimWeekly}
            onBuyTokenOffer={handleBuyTokenExchange}
            onClose={() => setActiveEconModal(null)}
          />
        )}

        {activeEconModal === 'encounter' && state.activeEncounter && (
          <EncounterModal
            state={state}
            config={DEFAULT_CONFIG}
            activeEncounter={state.activeEncounter}
            onResolve={handleResolveEncounter}
            onClose={() => setActiveEconModal(null)}
          />
        )}

        {activeEconModal === 'daily' && (
          <DailyTasksModal
            state={state}
            onClaimTask={handleClaimDailyTask}
            onClaimMilestone={handleClaimDailyMilestone}
            onClose={() => setActiveEconModal(null)}
          />
        )}

        {activeEconModal === 'convoy' && (
          <ConvoyModal
            state={state}
            onRunConvoy={handleRunConvoy}
            onStartConvoyBattle={handleStartConvoyBattle}
            onReplayConvoyBattle={handleReplayConvoyBattle}
            onOpenFormation={() => setFormationModalSlot(0)}
            onClose={() => setActiveEconModal(null)}
          />
        )}

        {activeEconModal === 'market' && (
          <BlackMarketModal
            state={state}
            onBuyOffer={handleBuyMarketOffer}
            onRefreshMarket={handleRefreshMarket}
            onSmeltEquipment={handleSmeltEquipment}
            onClose={() => setActiveEconModal(null)}
          />
        )}
        </Suspense>
      </div>
    </div>
  );
}
