import test from 'node:test';
import assert from 'node:assert/strict';
import configRaw from '../src/data/config.json' with { type: 'json' };
import heroesRaw from '../src/data/heroes.json' with { type: 'json' };
import equipmentRaw from '../src/data/equipment.json' with { type: 'json' };
import type { EquipDef, GameConfig, HeroDef } from '../src/engine/types.ts';
import {
  EQUIP_ENHANCE_MAX,
  enhanceEquipCost,
  equipBonusOf,
  equipInstanceBonus,
  getStageChapterNumber,
} from '../src/engine/equipment.ts';
import { heroFinalStats, levelStats } from '../src/engine/progress.ts';
import {
  challengeStage,
  createNewGame,
  enhanceEquip,
  equipItem,
  gachaEquip,
  unequipItem,
} from '../src/state/gameState.ts';
import { load, SAVE_KEY, type StorageLike } from '../src/state/storage.ts';

const config = configRaw as GameConfig;
const heroes = heroesRaw as HeroDef[];
const equips = equipmentRaw as EquipDef[];
const A = 'hero-14';
const B = 'hero-40';

function lcg(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function memStorage(raw: string | null): StorageLike {
  let value = raw;
  return {
    getItem: () => value,
    setItem: (_k: string, v: string) => {
      value = v;
    },
    removeItem: () => {
      value = null;
    },
  };
}

test('gachaEquip deducts silver, rolls an item into inventory, and is reproducible', () => {
  const base = { ...createNewGame(1_700_000_000_000), silver: 5000 };
  const r1 = gachaEquip(base, lcg(123), config, equips);
  assert.equal(r1.ok, true);
  assert.equal(r1.nextState.silver, 5000 - 1200);
  assert.equal(r1.nextState.equipment.length, base.equipment.length + 1);
  assert.equal(r1.nextState.nextEquipUid, base.nextEquipUid + 1);
  assert.ok(r1.equip);
  assert.equal(r1.equip!.level, 0);
  // same seed → same item
  const r2 = gachaEquip(base, lcg(123), config, equips);
  assert.deepEqual(r2.equip, r1.equip);
  // not enough silver
  const broke = gachaEquip({ ...base, silver: 0 }, lcg(1), config, equips);
  assert.equal(broke.ok, false);
  assert.match(broke.error ?? '', /银两不足/);
});

test('equip / unequip / transfer between heroes', () => {
  const base = { ...createNewGame(1_700_000_000_000), silver: 5000 };
  const g = gachaEquip(base, lcg(7), config, equips);
  const uid = g.equip!.uid;
  const slot = g.equipDef!.slot;

  const e1 = equipItem(g.nextState, A, uid, equips);
  assert.equal(e1.ok, true);
  assert.equal(e1.nextState.roster[A].equip[slot], uid);
  // original state untouched
  assert.equal(g.nextState.roster[A].equip[slot], null);

  // transfer to B: auto-unequip from A
  const e2 = equipItem(e1.nextState, B, uid, equips);
  assert.equal(e2.ok, true);
  assert.equal(e2.nextState.roster[B].equip[slot], uid);
  assert.equal(e2.nextState.roster[A].equip[slot], null);
  assert.equal(e2.previousOwnerId, A);

  const u = unequipItem(e2.nextState, B, slot);
  assert.equal(u.ok, true);
  assert.equal(u.nextState.roster[B].equip[slot], null);

  // unknown uid / hero rejected without mutation
  const bad = equipItem(e1.nextState, A, 9999, equips);
  assert.equal(bad.ok, false);
  assert.equal(bad.nextState, e1.nextState);
});

test('enhanceEquip uses exponential cost 150×quality×1.18^level and caps at 30', () => {
  const base = { ...createNewGame(1_700_000_000_000), silver: 100_000 };
  const g = gachaEquip(base, lcg(7), config, equips);
  const uid = g.equip!.uid;
  const q = g.equipDef!.quality;
  const cost = enhanceEquipCost(q, 0, config);
  assert.equal(cost, 150 * q);
  assert.equal(enhanceEquipCost(q, 2, config), Math.round(150 * q * Math.pow(1.18, 2)));
  assert.equal(EQUIP_ENHANCE_MAX, 30);

  const r = enhanceEquip(g.nextState, uid, config, equips);
  assert.equal(r.ok, true);
  assert.equal(r.cost, cost);
  assert.equal(r.nextState.silver, g.nextState.silver - cost);
  assert.equal(r.nextState.equipment.find((e) => e.uid === uid)!.level, 1);

  // max level rejected
  const maxed = {
    ...g.nextState,
    equipment: g.nextState.equipment.map((e) =>
      e.uid === uid ? { ...e, level: EQUIP_ENHANCE_MAX } : e,
    ),
  };
  const over = enhanceEquip(maxed, uid, config, equips);
  assert.equal(over.ok, false);

  // not enough silver rejected
  const poor = enhanceEquip({ ...g.nextState, silver: 0 }, uid, config, equips);
  assert.equal(poor.ok, false);
  assert.match(poor.error ?? '', /银两不足/);
});

test('equipBonusOf / equipInstanceBonus apply +8% per enhance level', () => {
  const def = equips.find((d) => d.slot === 'weapon' && d.quality === 1)!;
  const inst = { uid: 1, defId: def.id, level: 3 };
  const single = equipInstanceBonus(inst, equips);
  const atk = (def.bonus.atk ?? 0) * (1 + 0.08 * 3);
  assert.ok(Math.abs(single.atk - atk) < 1e-6);

  const bonus = equipBonusOf(
    { weapon: 1, armor: null, mount: null },
    [inst],
    equips,
  );
  assert.ok(Math.abs(bonus.atk - atk) < 1e-6);
  assert.equal(bonus.hp, 0);
  assert.equal(bonus.spd, 0);
});

test('heroFinalStats stacks level/star, exponential ascend multiplier and equipment bonus', () => {
  const hero = heroes.find((h) => h.id === A)!;
  const base = levelStats(hero, 10, config, 2);
  const equipBonus = { atk: 0.05, hp: 0.05, def: 0, spd: 0.03 };
  const got = heroFinalStats(
    hero,
    { level: 10, star: 2, ascend: 2, equipBonus },
    config,
  );
  const ascMult = Math.pow(1 + config.ascendBonus, 2);
  assert.equal(got.atk, Math.round(base.atk * ascMult * 1.05));
  assert.equal(got.hp, Math.round(base.hp * ascMult * 1.05));
  assert.equal(got.def, Math.round(base.def * ascMult * 1));
  assert.equal(got.spd, Math.round(base.spd * ascMult * 1.03));
});

test('challengeStage drops tokens and (reproducibly) equipment on first clear', () => {
  const base = createNewGame(1_700_000_000_000);
  const roster: typeof base.roster = {};
  for (const [id, entry] of Object.entries(base.roster)) {
    roster[id] = { ...entry, level: 30, star: 3 };
  }
  const state = { ...base, roster };

  const runOnce = () =>
    challengeStage(state, 1, lcg(42), config, heroes, undefined as never, equips, lcg(99));
  const r1 = runOnce();
  const r2 = runOnce();
  assert.equal(r1.result.winner, 'ally');
  assert.equal(r1.isFirstClear, true);
  assert.equal(r1.drop.tokens, config.stageDrop.tokenFirstNormal);
  assert.equal(r1.nextState.tokens, state.tokens + r1.drop.tokens);
  assert.deepEqual(r1.drop, r2.drop);
  assert.equal(r1.nextState.equipment.length, state.equipment.length + (r1.drop.equip ? 1 : 0));
  assert.equal(getStageChapterNumber(1), 1);
  assert.equal(getStageChapterNumber(25), 3);
});

test('storage migrates legacy saves and rejects invalid ascend/equip fields', () => {
  const fresh = createNewGame(1_700_000_000_000);
  const legacyRoster: Record<string, unknown> = {};
  for (const [id, e] of Object.entries(fresh.roster)) {
    legacyRoster[id] = { level: e.level, star: e.star, duplicates: e.duplicates };
  }
  const legacy = {
    version: 1,
    silver: 500,
    maxStage: 0,
    lineup: fresh.lineup,
    roster: legacyRoster,
    gacha: fresh.gacha,
    lastTickTs: fresh.lastTickTs,
  };
  const loaded = load(memStorage(JSON.stringify(legacy)));
  assert.ok(loaded);
  assert.equal(loaded!.tokens, 0);
  assert.deepEqual(loaded!.equipment, []);
  assert.equal(loaded!.nextEquipUid, 1);
  assert.equal(loaded!.roster[A].ascend, 0);
  assert.deepEqual(loaded!.roster[A].equip, { weapon: null, armor: null, mount: null });

  // invalid ascend -> save rejected
  const badAscend = JSON.parse(JSON.stringify(legacy));
  badAscend.roster[A].ascend = -1;
  assert.equal(load(memStorage(JSON.stringify(badAscend))), null);

  const badAscend2 = JSON.parse(JSON.stringify(legacy));
  badAscend2.roster[A].ascend = 2.5;
  assert.equal(load(memStorage(JSON.stringify(badAscend2))), null);

  // invalid tokens -> rejected
  const badTokens = { ...legacy, tokens: -5 };
  assert.equal(load(memStorage(JSON.stringify(badTokens))), null);

  assert.equal(SAVE_KEY.length > 0, true);
});
