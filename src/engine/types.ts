export type Faction = '聚义' | '马军' | '水军' | '智谋' | '步战';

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

export interface GachaConfig {
  cost: number;
  rates: Record<Rarity, number>;
  tenPullGuaranteeSR: boolean;
  hardPity: number;
}

export interface StarUpCostEntry {
  dup: number;
  silver: number;
}

export interface GameConfig {
  powerWeights: Stats;
  levelGrowth: number;
  levelCap: number;
  starMult: number;
  starMax: number;
  rarityMult: Record<Rarity, number>;
  factions: Faction[];
  bonds: BondConfig[];
  stageGrowth: number;
  bossMult: number;
  idlePerMinPerStage: number;
  offlineCapHours: number;
  gacha: GachaConfig;
  starUpCost: Record<string, StarUpCostEntry>;
  maxRounds: number;
  rageMax: number;
}

export interface StageEnemyDef {
  heroId: string;
  level: number;
}

export interface StageDef {
  id: number;
  chapter: string;
  name: string;
  enemies: StageEnemyDef[];
  isBoss: boolean;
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
}

export type BattleActionType =
  | 'basic'
  | 'skill'
  | 'stun_skip'
  | 'poison_tick'
  | 'counter';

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
}

export interface OfflineSettleResult {
  elapsedMinutes: number;
  effectiveMinutes: number;
  capped: boolean;
  silver: number;
}

export interface TeamMemberSpec {
  heroId: string;
  level: number;
  star?: number;
  position?: number;
}
