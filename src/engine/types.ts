export type Faction = '聚义' | '马军' | '水军' | '智谋' | '步战';

export type AccountMode = 'normal' | 'sandbox';

export type Rarity = 'SSR' | 'SR' | 'R';

export type HeroRarity = 'SSR' | 'SR';

export interface Stats {
  atk: number;
  hp: number;
  def: number;
  spd: number;
}

export type SkillType =
  | '单体'
  | '群攻'
  | '眩晕'
  | '治疗'
  | '加攻'
  | '护盾'
  | '切后排'
  | '连击';

export type SkillTarget =
  | 'enemy_single'
  | 'enemy_all'
  | 'enemy_back'
  | 'ally_single'
  | 'ally_all'
  | 'ally_lowest_hp'
  | 'self';

export interface Skill {
  name: string;
  type: SkillType;
  target: SkillTarget;
  power: number;
  effect?: string;
  effectChance?: number;
}

export interface HeroDef {
  id: string;
  starName: string;
  name: string;
  nickname: string;
  faction: Faction;
  rarity: HeroRarity;
  role: string;
  base: Stats;
  skill: Skill;
}

export interface BondConfig {
  count: number;
  bonus: number;
}

export interface HeroComboConfig {
  id: string;
  name: string;
  heroIds: string[];
  minCount: number;
  bonus: number;
  desc: string;
}

export interface GachaConfig {
  currency?: 'silver' | 'talismans';
  cost: number;
  rates: Record<Rarity, number>;
  tenPullGuaranteeSR: boolean;
  softPityStart?: number;
  softPityStep?: number;
  hardPity: number;
  wishlistSize?: number;
  wishlistMainWeight?: number;
  wishlistSubWeight?: number;
}

export interface StarUpCostEntry {
  dup: number;
  silver: number;
}

export type EquipSlot = 'weapon' | 'armor' | 'mount';
export type EquipQuality = 1 | 2 | 3 | 4 | 5;

export interface EquipBonus {
  atk?: number;
  hp?: number;
  def?: number;
  spd?: number;
}

export interface EquipDef {
  id: string;
  name: string;
  slot: EquipSlot;
  quality: EquipQuality;
  qualityName: string;
  bonus: EquipBonus;
}

export interface EquipInstance {
  uid: number;
  defId: string;
  level: number;
}

export interface HeroEquipRefs {
  weapon: number | null;
  armor: number | null;
  mount: number | null;
}

export interface AscendCostEntry {
  silver: number;
  tokens: number;
}

export interface EquipGachaConfig {
  cost: number;
  weights: Record<string, number>;
}

export interface StageDropConfig {
  tokenFirstNormal: number;
  tokenFirstBoss: number;
  tokenRepeatNormalChance: number;
  tokenRepeatBossChance: number;
  equipFirstChance: number;
  equipRepeatNormalChance: number;
  equipRepeatBossChance: number;
  chapterWeights: Record<string, Record<string, number>>;
}

export interface GameConfig {
  powerWeights: Stats;
  levelGrowthMode?: 'linear' | 'exp';
  levelGrowth: number;
  levelCap: number;
  ascendMax: number;
  ascendBonusMode?: 'linear' | 'exp';
  ascendBonus: number;
  ascendLevelStep: number;
  ascendThresholds?: number[];
  ascendCost: Record<string, AscendCostEntry>;
  equipEnhanceMax?: number;
  equipEnhanceStepBonus?: number;
  equipEnhanceBaseCost?: number;
  equipEnhanceExpBase?: number;
  equipGachaCost?: number;
  equipGacha: EquipGachaConfig;
  stageDrop?: StageDropConfig;
  starMult: number;
  starMax: number;
  rarityMult: Record<Rarity, number>;
  factions: Faction[];
  factionCounters?: Partial<Record<Faction, Faction>>;
  factionCounterBonus?: number;
  bonds: BondConfig[];
  heroCombos?: HeroComboConfig[];
  stageGrowth: number;
  bossMult: number;
  idlePerMinPerStage: number;
  idleFormulaMode?: 'linear' | 'exp';
  endlessStages?: boolean;
  offlineCapHours: number;
  gacha: GachaConfig;
  starUpCost: Record<string, StarUpCostEntry>;
  maxRounds: number;
  rageMax: number;
  defMitigationCoeff?: number;
  damageScale?: number;
  baseCritRate?: number;
  baseCritMult?: number;
}

export interface StageEnemyDef {
  heroId: string;
  level: number;
}

export interface StageDef {
  id: number;
  chapter: string;
  name: string;
  bg?: string;
  enemies: StageEnemyDef[];
  isBoss: boolean;
  isElite?: boolean;
  cycle?: number;
  affix?: string;
  targetPower?: number;
  stageScale?: number;
}

export type BattleSide = 'ally' | 'enemy';

export interface BattleUnitInput {
  id: string;
  name: string;
  stats: Stats;
  skill: Skill;
  position?: number;
  initialRage?: number;
  star?: number;
  ascend?: number;
  role?: string;
  faction?: Faction;
  isBoss?: boolean;
}

export type BattleActionType =
  | 'basic'
  | 'skill'
  | 'stun_skip'
  | 'poison_tick'
  | 'counter'
  | 'passive';

export interface BattleLogEntry {
  round: number;
  actorId: string;
  actorName: string;
  actorSide: BattleSide;
  action: BattleActionType;
  skillName?: string;
  skillType?: SkillType;
  targets: string[];
  damage?: number;
  targetDamages?: Record<string, number>;
  isCrit?: boolean;
  counterBonus?: boolean;
  healed?: number;
  shielded?: number;
  stunnedTargets?: string[];
  buffed?: string;
  detail: string;
}

export interface BattleUnitSummary {
  id: string;
  name: string;
  side: BattleSide;
  hp: number;
  maxHp: number;
  alive: boolean;
}

export interface BattleResult {
  winner: BattleSide;
  rounds: number;
  timedOut: boolean;
  allyHpRatio: number;
  enemyHpRatio: number;
  allies: BattleUnitSummary[];
  enemies: BattleUnitSummary[];
  log: BattleLogEntry[];
}

export interface StarUpState {
  star: number;
  duplicates: number;
  silver: number;
}

export interface StarUpResult {
  ok: boolean;
  star: number;
  duplicates: number;
  silver: number;
  cost: StarUpCostEntry | null;
}

export interface GachaState {
  pityCount: number;
  totalPulls: number;
  wishlist?: string[];
}

export interface GachaPullItem {
  rarity: Rarity;
  heroId: string | null;
  isPity: boolean;
  isTenPullGuarantee: boolean;
}

export interface GachaPullResult {
  results: GachaPullItem[];
  nextState: GachaState;
  silverCost: number;
  talismanCost: number;
}

/** 离线自动闯关战报 */
export interface OfflineAutoPushReport {
  /** 离线开始时的已通关数 */
  startStage: number;
  /** 离线结束时的已通关数 */
  endStage: number;
  /** 模拟战斗总场次 */
  battles: number;
  wins: number;
  losses: number;
  /** 本次新通关的关卡序号（升序） */
  clearedStages: number[];
  /** 战斗首通战利品（银两） */
  battleSilver: number;
  /** 离线首通获得军令 */
  battleTokens?: number;
  /** 离线首通获得天书符 */
  battleTalismans?: number;
  /** 停止自动闯关的原因 */
  stoppedReason: 'time' | 'stuck' | 'all_cleared' | 'battle_cap';
}

export interface OfflineSettleResult {
  elapsedMinutes: number;
  effectiveMinutes: number;
  capped: boolean;
  /** 总收益（挂机 + 战斗）= idleSilver + battleSilver */
  silver: number;
  /** 挂机收益（银两） */
  idleSilver: number;
  /** 自动闯关战利品（银两） */
  battleSilver: number;
  /** 离线首通获得军令 */
  battleTokens?: number;
  /** 离线首通获得天书符 */
  battleTalismans?: number;
  /** 离线结算获得的待领宝箱数量 */
  chestsCount?: number;
  /** 离线自动闯关战报；离线时长不足以打完一场或未上阵时为 null */
  push: OfflineAutoPushReport | null;
}

export interface TeamMemberSpec {
  heroId: string;
  level: number;
  star?: number;
  ascend?: number;
  equipBonus?: Partial<Stats>;
  position?: number;
}
