import type { AccountMode, Faction, GameConfig, HeroDef } from '../engine/types.ts';
import {
  createNewGame,
  DEFAULT_CONFIG,
  DEFAULT_HEROES,
  pendingIdleAmount,
  teamPower,
  type PlayerState,
} from './gameState.ts';
import {
  load,
  loadByKey,
  parsePlayerStateJson,
  resetByKey,
  saveByKey,
  type StorageLike,
} from './storage.ts';

export const ACCOUNTS_INDEX_KEY = 'shuihu-accounts-v1';
export const SAVE_CODE_PREFIX = 'SHJY1:';

export interface StarterFactionPreset {
  readonly faction: Faction;
  readonly title: string;
  readonly tagline: string;
  readonly heroIds: readonly [string, string, string];
  readonly heroNames: readonly [string, string, string];
  readonly coreHeroId: string;
  /** 初始等级（3B 定稿统一为 Lv.1） */
  readonly starterLevel: number;
  readonly accent: string;
}

/**
 * 五大分寨开局流派（P0-1 3B 定稿：1 位本阵营核心天罡 SSR + 2 位地煞 SR 挂件，留 2 空位供前 5 分钟抽卡补满凑羁绊）
 */
export const STARTER_FACTION_PRESETS: readonly StarterFactionPreset[] = [
  {
    faction: '步战',
    title: '步战单核',
    tagline: '武松核心斩杀，宣赞嘲讽护盾 + 扈三娘控场眩晕',
    heroIds: ['hero-14', 'hero-40', 'hero-44'],
    heroNames: ['武松(SSR)', '宣赞(SR)', '扈三娘(SR)'],
    coreHeroId: 'hero-14',
    starterLevel: 1,
    accent: '#c64a39',
  },
  {
    faction: '马军',
    title: '马军突袭',
    tagline: '林冲高攻单核，配同阵营宣赞+黄信起步即享羁绊',
    heroIds: ['hero-06', 'hero-40', 'hero-38'],
    heroNames: ['林冲(SSR)', '宣赞(SR)', '黄信(SR)'],
    coreHeroId: 'hero-06',
    starterLevel: 1,
    accent: '#d4a24c',
  },
  {
    faction: '水军',
    title: '水军控场',
    tagline: '李俊群体减速核心，配宣赞抗伤与神医安道全保驾',
    heroIds: ['hero-26', 'hero-40', 'hero-47'],
    heroNames: ['李俊(SSR)', '宣赞(SR)', '安道全(SR)'],
    coreHeroId: 'hero-26',
    starterLevel: 1,
    accent: '#4aa3b8',
  },
  {
    faction: '智谋',
    title: '智谋雷法',
    tagline: '公孙胜雷法群攻单核，同阵营朱武加攻+安道全强奶',
    heroIds: ['hero-04', 'hero-37', 'hero-47'],
    heroNames: ['公孙胜(SSR)', '朱武(SR)', '安道全(SR)'],
    coreHeroId: 'hero-04',
    starterLevel: 1,
    accent: '#9b7ed8',
  },
  {
    faction: '聚义',
    title: '聚义中军',
    tagline: '卢俊义最高攻破防主 C，配宣赞前排 + 朱武全队增伤',
    heroIds: ['hero-02', 'hero-40', 'hero-37'],
    heroNames: ['卢俊义(SSR)', '宣赞(SR)', '朱武(SR)'],
    coreHeroId: 'hero-02',
    starterLevel: 1,
    accent: '#59b583',
  },
] as const;

export const RANDOM_LORD_NAMES: readonly string[] = [
  '景阳打虎客',
  '沧州豹子头',
  '浔阳醉侠',
  '水泊大当家',
  '忠义铁面郎',
  '梁山青衫客',
  '八百里泊主',
  '替天行道使',
  '野猪林剑客',
  '聚义听风人',
];

const VALID_FACTIONS: ReadonlySet<string> = new Set([
  '聚义',
  '马军',
  '水军',
  '智谋',
  '步战',
]);

export interface AccountProfile {
  id: string;
  name: string;
  faction: Faction;
  mode?: AccountMode;
  createdAt: number;
  lastActiveAt: number;
  pinHash?: string;
}

export interface AccountRegistry {
  version: 1;
  lastAccountId: string | null;
  accounts: AccountProfile[];
}

export interface AccountSummary {
  account: AccountProfile;
  mode: AccountMode;
  power: number;
  maxStage: number;
  heroCount: number;
  silver: number;
  talismans: number;
  offlineMinutes: number;
  estimatedPendingIdle: number;
}

function getDefaultStorage(): StorageLike | null {
  try {
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis) {
      return globalThis.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

export function accountSaveKey(accountId: string): string {
  return `shuihu-save-v2:${accountId}`;
}

export function accountGachaRecentKey(accountId: string): string {
  return `shuihu-gacha-recent-v2:${accountId}`;
}

export function getStarterPreset(faction: Faction): StarterFactionPreset {
  return (
    STARTER_FACTION_PRESETS.find((p) => p.faction === faction) ??
    STARTER_FACTION_PRESETS[0]
  );
}

/**
 * 轻量确定性口令哈希（FNV-1a 32-bit 加盐），避免在 localStorage 存明文口令。
 */
export function hashPin(pin: string): string {
  const clean = pin.trim();
  let h = 2166136261;
  const salted = `shuihu-pin::${clean}::108`;
  for (let i = 0; i < salted.length; i++) {
    h ^= salted.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

export function verifyPin(pin: string, pinHash?: string): boolean {
  if (!pinHash) return true;
  return hashPin(pin) === pinHash;
}

function isValidAccountProfile(val: unknown): val is AccountProfile {
  if (!val || typeof val !== 'object' || Array.isArray(val)) return false;
  const v = val as Record<string, unknown>;
  if (typeof v.id !== 'string' || v.id.trim().length === 0) return false;
  if (typeof v.name !== 'string' || v.name.trim().length === 0) return false;
  if (typeof v.faction !== 'string' || !VALID_FACTIONS.has(v.faction)) return false;
  if (typeof v.createdAt !== 'number' || !Number.isFinite(v.createdAt)) return false;
  if (typeof v.lastActiveAt !== 'number' || !Number.isFinite(v.lastActiveAt)) {
    return false;
  }
  if (v.pinHash !== undefined && typeof v.pinHash !== 'string') return false;
  if (v.mode !== undefined && v.mode !== 'normal' && v.mode !== 'sandbox') return false;
  return true;
}

export function loadAccountRegistry(storage?: StorageLike): AccountRegistry | null {
  const store = storage ?? getDefaultStorage();
  if (!store) return null;
  try {
    const raw = store.getItem(ACCOUNTS_INDEX_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    const v = parsed as Record<string, unknown>;
    if (v.version !== 1 || !Array.isArray(v.accounts)) return null;
    const accounts = v.accounts
      .filter(isValidAccountProfile)
      .map((a) => ({ ...a, mode: (a.mode === 'sandbox' ? 'sandbox' : 'normal') as AccountMode }));
    const lastAccountId =
      typeof v.lastAccountId === 'string' &&
      accounts.some((a) => a.id === v.lastAccountId)
        ? v.lastAccountId
        : accounts[0]?.id ?? null;
    return {
      version: 1,
      lastAccountId,
      accounts,
    };
  } catch {
    return null;
  }
}

export function saveAccountRegistry(
  registry: AccountRegistry,
  storage?: StorageLike,
): boolean {
  const store = storage ?? getDefaultStorage();
  if (!store) return false;
  try {
    store.setItem(ACCOUNTS_INDEX_KEY, JSON.stringify(registry));
    return true;
  } catch {
    return false;
  }
}

/**
 * 读取或初始化账号注册表：
 * 若首次进入多账号系统且检测到旧版单存档（shuihu-save-v1），自动无损迁入默认寨主账号。
 */
export function ensureAccountRegistry(
  now: number = Date.now(),
  storage?: StorageLike,
): AccountRegistry {
  const existing = loadAccountRegistry(storage);
  if (existing) return existing;

  const legacy = load(storage);
  if (legacy) {
    const legacyAccount: AccountProfile = {
      id: 'acc-legacy',
      name: '梁山大寨主',
      faction: '步战',
      mode: legacy.mode === 'sandbox' ? 'sandbox' : 'normal',
      createdAt: legacy.lastTickTs || now,
      lastActiveAt: legacy.lastTickTs || now,
    };
    saveByKey(accountSaveKey(legacyAccount.id), legacy, storage);
    const migrated: AccountRegistry = {
      version: 1,
      lastAccountId: legacyAccount.id,
      accounts: [legacyAccount],
    };
    saveAccountRegistry(migrated, storage);
    return migrated;
  }

  const empty: AccountRegistry = {
    version: 1,
    lastAccountId: null,
    accounts: [],
  };
  saveAccountRegistry(empty, storage);
  return empty;
}

export function createAccount(
  registry: AccountRegistry,
  input: { name: string; faction: Faction; mode?: AccountMode; pin?: string },
  now: number = Date.now(),
  storage?: StorageLike,
): {
  ok: boolean;
  registry: AccountRegistry;
  account?: AccountProfile;
  state?: PlayerState;
  error?: string;
} {
  const trimmedName = input.name.trim();
  if (trimmedName.length === 0) {
    return { ok: false, registry, error: '请输入寨主名号' };
  }
  if (trimmedName.length > 14) {
    return { ok: false, registry, error: '寨主名号最多 14 个字' };
  }
  const pinTrimmed = input.pin?.trim() ?? '';
  if (pinTrimmed.length > 0 && !/^\d{4}$/.test(pinTrimmed)) {
    return { ok: false, registry, error: '口令锁需为 4 位数字（可留空）' };
  }

  const mode: AccountMode = input.mode === 'sandbox' ? 'sandbox' : 'normal';
  const id = `acc-${now.toString(36)}-${Math.floor(Math.random() * 1e6)
    .toString(36)
    .padStart(4, '0')}`;
  const preset = getStarterPreset(input.faction);
  const initialState = createNewGame(now, preset.heroIds, preset.starterLevel, {
    mode,
    faction: preset.faction,
  });
  const account: AccountProfile = {
    id,
    name: trimmedName,
    faction: preset.faction,
    mode,
    createdAt: now,
    lastActiveAt: now,
    ...(pinTrimmed ? { pinHash: hashPin(pinTrimmed) } : {}),
  };

  saveByKey(accountSaveKey(id), initialState, storage);
  const nextRegistry: AccountRegistry = {
    version: 1,
    lastAccountId: id,
    accounts: [account, ...registry.accounts],
  };
  saveAccountRegistry(nextRegistry, storage);

  return {
    ok: true,
    registry: nextRegistry,
    account,
    state: initialState,
  };
}

export function loadAccountState(
  account: AccountProfile,
  now: number = Date.now(),
  storage?: StorageLike,
): PlayerState {
  const loaded = loadByKey(accountSaveKey(account.id), storage);
  if (loaded) {
    const mode: AccountMode = account.mode === 'sandbox' || loaded.mode === 'sandbox' ? 'sandbox' : 'normal';
    return loaded.mode === mode ? loaded : { ...loaded, mode };
  }
  const preset = getStarterPreset(account.faction);
  const fresh = createNewGame(now, preset.heroIds, preset.starterLevel, {
    mode: account.mode ?? 'normal',
    faction: preset.faction,
  });
  saveByKey(accountSaveKey(account.id), fresh, storage);
  return fresh;
}

export function saveAccountState(
  accountId: string,
  state: PlayerState,
  storage?: StorageLike,
): boolean {
  return saveByKey(accountSaveKey(accountId), state, storage);
}

export function touchAccountActive(
  registry: AccountRegistry,
  accountId: string,
  now: number = Date.now(),
  storage?: StorageLike,
): AccountRegistry {
  const nextRegistry: AccountRegistry = {
    version: 1,
    lastAccountId: accountId,
    accounts: registry.accounts.map((a) =>
      a.id === accountId ? { ...a, lastActiveAt: now } : a,
    ),
  };
  saveAccountRegistry(nextRegistry, storage);
  return nextRegistry;
}

export function renameAccount(
  registry: AccountRegistry,
  accountId: string,
  newName: string,
  storage?: StorageLike,
): { ok: boolean; registry: AccountRegistry; error?: string } {
  const trimmed = newName.trim();
  if (!trimmed) return { ok: false, registry, error: '名号不能为空' };
  if (trimmed.length > 14) return { ok: false, registry, error: '名号最多 14 个字' };
  if (!registry.accounts.some((a) => a.id === accountId)) {
    return { ok: false, registry, error: '账号不存在' };
  }
  const nextRegistry: AccountRegistry = {
    ...registry,
    accounts: registry.accounts.map((a) =>
      a.id === accountId ? { ...a, name: trimmed } : a,
    ),
  };
  saveAccountRegistry(nextRegistry, storage);
  return { ok: true, registry: nextRegistry };
}

export function deleteAccount(
  registry: AccountRegistry,
  accountId: string,
  storage?: StorageLike,
): AccountRegistry {
  resetByKey(accountSaveKey(accountId), storage);
  resetByKey(accountGachaRecentKey(accountId), storage);
  const remaining = registry.accounts.filter((a) => a.id !== accountId);
  const nextRegistry: AccountRegistry = {
    version: 1,
    lastAccountId:
      registry.lastAccountId === accountId
        ? remaining[0]?.id ?? null
        : registry.lastAccountId,
    accounts: remaining,
  };
  saveAccountRegistry(nextRegistry, storage);
  return nextRegistry;
}

export function resetAccountSave(
  account: AccountProfile,
  now: number = Date.now(),
  storage?: StorageLike,
): PlayerState {
  const preset = getStarterPreset(account.faction);
  const fresh = createNewGame(now, preset.heroIds, preset.starterLevel, {
    mode: account.mode ?? 'normal',
    faction: preset.faction,
  });
  saveByKey(accountSaveKey(account.id), fresh, storage);
  resetByKey(accountGachaRecentKey(account.id), storage);
  return fresh;
}

/**
 * 汇总某账号的离线实况与战力，用于在登录门户卡片展示。
 */
export function getAccountSummary(
  account: AccountProfile,
  now: number = Date.now(),
  config: GameConfig = DEFAULT_CONFIG,
  heroes: ReadonlyArray<HeroDef> = DEFAULT_HEROES,
  storage?: StorageLike,
): AccountSummary {
  const state = loadAccountState(account, now, storage);
  const power = teamPower(state, config, heroes);
  const offlineMinutes = Math.max(0, Math.floor((now - state.lastTickTs) / 60_000));
  const estimatedPendingIdle = Math.floor(pendingIdleAmount(state, now, config));
  const mode: AccountMode = account.mode === 'sandbox' || state.mode === 'sandbox' ? 'sandbox' : 'normal';
  return {
    account,
    mode,
    power,
    maxStage: state.maxStage,
    heroCount: Object.keys(state.roster).length,
    silver: state.silver,
    talismans: state.talismans ?? 0,
    offlineMinutes,
    estimatedPendingIdle,
  };
}

function encodeBase64Utf8(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

function decodeBase64Utf8(b64: string): string {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

/**
 * 导出单个账号的完整存档码（含名号、阵营流派与完整 PlayerState），便于跨设备迁移或防清缓存备份。
 */
export function exportAccountCode(account: AccountProfile, state: PlayerState): string {
  const payload = {
    v: 1,
    name: account.name,
    faction: account.faction,
    mode: account.mode ?? state.mode ?? 'normal',
    state,
  };
  return `${SAVE_CODE_PREFIX}${encodeBase64Utf8(JSON.stringify(payload))}`;
}

export function importAccountCode(
  code: string,
  registry: AccountRegistry,
  now: number = Date.now(),
  storage?: StorageLike,
): {
  ok: boolean;
  registry: AccountRegistry;
  account?: AccountProfile;
  state?: PlayerState;
  error?: string;
} {
  const trimmed = code.trim();
  if (!trimmed.startsWith(SAVE_CODE_PREFIX)) {
    return { ok: false, registry, error: '存档码格式无效（需以 SHJY1: 开头）' };
  }
  try {
    const jsonStr = decodeBase64Utf8(trimmed.slice(SAVE_CODE_PREFIX.length));
    const parsed = JSON.parse(jsonStr) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') {
      return { ok: false, registry, error: '存档码内容损坏' };
    }
    const state = parsePlayerStateJson(JSON.stringify(parsed.state));
    if (!state) {
      return { ok: false, registry, error: '存档数据校验未通过' };
    }
    const rawName = typeof parsed.name === 'string' && parsed.name.trim() ? parsed.name.trim().slice(0, 14) : '归来寨主';
    const faction: Faction =
      typeof parsed.faction === 'string' && VALID_FACTIONS.has(parsed.faction)
        ? (parsed.faction as Faction)
        : '步战';
    const mode: AccountMode =
      parsed.mode === 'sandbox' || state.mode === 'sandbox' ? 'sandbox' : 'normal';
    const normalizedState: PlayerState = { ...state, mode };
    const id = `acc-imp-${now.toString(36)}-${Math.floor(Math.random() * 1e6)
      .toString(36)
      .padStart(4, '0')}`;
    const account: AccountProfile = {
      id,
      name: rawName,
      faction,
      mode,
      createdAt: now,
      lastActiveAt: now,
    };
    saveByKey(accountSaveKey(id), normalizedState, storage);
    const nextRegistry: AccountRegistry = {
      version: 1,
      lastAccountId: id,
      accounts: [account, ...registry.accounts],
    };
    saveAccountRegistry(nextRegistry, storage);
    return {
      ok: true,
      registry: nextRegistry,
      account,
      state: normalizedState,
    };
  } catch {
    return { ok: false, registry, error: '存档码解析失败，请确认是否复制完整' };
  }
}
