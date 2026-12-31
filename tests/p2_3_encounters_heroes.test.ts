import test from 'node:test';
import assert from 'node:assert/strict';
import codexRaw from '../src/data/codex.json' with { type: 'json' };
import configRaw from '../src/data/config.json' with { type: 'json' };
import heroesRaw from '../src/data/heroes.json' with { type: 'json' };
import { simulateBattle } from '../src/engine/battle.ts';
import {
  computeEncounterTriggerChance,
  ENCOUNTER_MAX_COOLDOWN_MS,
  ENCOUNTER_MIN_COOLDOWN_MS,
  ENCOUNTERS,
  getEncounterById,
} from '../src/engine/encounters.ts';
import { buildAllyTeam } from '../src/engine/progress.ts';
import type { GameConfig, HeroDef } from '../src/engine/types.ts';
import {
  checkEncounterTrigger,
  claimCodexHeroReward,
  createEmptyEquipRefs,
  createNewGame,
  pullGacha,
  resolveEncounterAction,
} from '../src/state/gameState.ts';
import { parsePlayerStateJson } from '../src/state/storage.ts';
import type { CodexEntry } from '../src/ui/CodexDetailModal.tsx';

const config = configRaw as GameConfig;
const heroes = heroesRaw as HeroDef[];
const codex = codexRaw as CodexEntry[];

test('P2-3 encounters enforce 2h-4h cooldown, have zero side effects when not triggered, never block auto-push, and resolve both choices', () => {
  assert.ok(ENCOUNTERS.length >= 10, 'should provide rich Water Margin encounters');
  const t0 = 1_700_000_000_000;
  const s0 = { ...createNewGame(t0), maxStage: 30, lastEncounterTs: t0 };

  // Within 2h cooldown -> chance is 0, zero side effects (exact same state reference)
  assert.equal(computeEncounterTriggerChance(ENCOUNTER_MIN_COOLDOWN_MS - 1), 0);
  const missCooldown = checkEncounterTrigger(s0, t0 + 60 * 60 * 1000, () => 0);
  assert.equal(missCooldown.triggered, false);
  assert.strictEqual(missCooldown.nextState, s0);

  // Between 2h and 4h -> RNG miss yields exact zero side effects
  const t2h30 = t0 + Math.round(2.5 * 3600 * 1000);
  assert.ok(computeEncounterTriggerChance(2.5 * 3600 * 1000) > 0.25);
  const missRng = checkEncounterTrigger(s0, t2h30, () => 0.99);
  assert.equal(missRng.triggered, false);
  assert.strictEqual(missRng.nextState, s0);

  // At 4h -> guaranteed trigger (chance === 1); sets activeEncounter badge only, leaves resources & maxStage untouched
  const t4h = t0 + ENCOUNTER_MAX_COOLDOWN_MS;
  assert.equal(computeEncounterTriggerChance(ENCOUNTER_MAX_COOLDOWN_MS), 1);
  const hit = checkEncounterTrigger(s0, t4h, () => 0.0);
  assert.equal(hit.triggered, true);
  assert.ok(hit.nextState.activeEncounter);
  assert.equal(hit.nextState.activeEncounter!.id, 'enc-01');
  assert.equal(hit.nextState.silver, s0.silver);
  assert.equal(hit.nextState.maxStage, s0.maxStage);

  // While activeEncounter is pending, repeated checks do nothing (never interrupts or overwrites)
  const repeatCheck = checkEncounterTrigger(hit.nextState, t4h + 3600 * 1000, () => 0.5);
  assert.equal(repeatCheck.triggered, false);
  assert.strictEqual(repeatCheck.nextState, hit.nextState);

  // Choice 0 on enc-01 (景阳冈): tokens +4 & silver chest +1
  const res0 = resolveEncounterAction(hit.nextState, 0, t4h + 1000, config);
  assert.equal(res0.ok, true);
  assert.equal(res0.nextState.activeEncounter, null);
  assert.equal(res0.nextState.lastEncounterTs, t4h + 1000);
  assert.equal(res0.nextState.tokens, s0.tokens + 4);
  assert.equal(res0.nextState.chests?.silver, (s0.chests?.silver ?? 0) + 1);

  // Choice 1 on enc-01: 60min scaled silver + 3 wood chests
  const res1 = resolveEncounterAction(hit.nextState, 1, t4h + 2000, config);
  assert.equal(res1.ok, true);
  assert.equal(res1.nextState.activeEncounter, null);
  assert.ok((res1.reward?.silver ?? 0) > 0);
  assert.equal(res1.nextState.silver, s0.silver + (res1.reward?.silver ?? 0));
  assert.equal(res1.nextState.chests?.wood, (s0.chests?.wood ?? 0) + 3);

  // Storage round-trip preserves activeEncounter and lastEncounterTs
  const parsed = parsePlayerStateJson(JSON.stringify(hit.nextState));
  assert.ok(parsed);
  assert.deepEqual(parsed!.activeEncounter, hit.nextState.activeEncounter);
  assert.equal(parsed!.lastEncounterTs, s0.lastEncounterTs);
  assert.ok(getEncounterById(parsed!.activeEncounter!.id));
});

test('P2-3 Batch 1 地煞 expansion (hero-49..hero-60) links with codex rewards, enters SR gacha pool, and fights in battle', () => {
  const batch1Heroes = heroes.filter((h) => {
    const n = Number(h.id.replace('hero-', ''));
    return n >= 49 && n <= 60;
  });
  assert.equal(batch1Heroes.length, 12);

  // Verify 水军/聚义 priority (4 水军 + 4 聚义 + 4 utility SR)
  assert.equal(batch1Heroes.filter((h) => h.faction === '水军').length, 4);
  assert.equal(batch1Heroes.filter((h) => h.faction === '聚义').length, 4);
  assert.ok(batch1Heroes.every((h) => h.rarity === 'SR'));

  // Codex linkage + codex first-unlock reward works for new 地煞
  const codexByHeroId = new Map(codex.filter((c) => c.heroId).map((c) => [c.heroId!, c]));
  for (const h of batch1Heroes) {
    const entry = codexByHeroId.get(h.id);
    assert.ok(entry, `codex missing linkage for ${h.id} (${h.name})`);
    assert.equal(entry.playable, true);
    assert.equal(entry.name, h.name);
    assert.equal(entry.faction, h.faction);
  }

  // Test claiming codex hero reward for a new 地煞 (单廷珪 hero-49)
  const s0 = createNewGame(1_700_000_000_000);
  const withNew = {
    ...s0,
    roster: {
      ...s0.roster,
      'hero-49': { level: 10, star: 2, duplicates: 0, ascend: 1, equip: createEmptyEquipRefs() },
      'hero-50': { level: 10, star: 2, duplicates: 0, ascend: 1, equip: createEmptyEquipRefs() },
      'hero-52': { level: 10, star: 2, duplicates: 0, ascend: 1, equip: createEmptyEquipRefs() },
      'hero-54': { level: 10, star: 2, duplicates: 0, ascend: 1, equip: createEmptyEquipRefs() },
      'hero-57': { level: 10, star: 2, duplicates: 0, ascend: 1, equip: createEmptyEquipRefs() },
    },
  };
  const codexClaim = claimCodexHeroReward(withNew, 'hero-49', heroes);
  assert.equal(codexClaim.ok, true);
  assert.equal(codexClaim.silverGained, 300);
  assert.equal(codexClaim.talismansGained, 1);

  // Full 5-hero team made purely of newly promoted 地煞 can battle cleanly
  const allies = buildAllyTeam(
    [
      { heroId: 'hero-49', level: 15, star: 2, ascend: 1 },
      { heroId: 'hero-50', level: 15, star: 2, ascend: 1 },
      { heroId: 'hero-52', level: 15, star: 2, ascend: 1 },
      { heroId: 'hero-54', level: 15, star: 2, ascend: 1 },
      { heroId: 'hero-57', level: 15, star: 2, ascend: 1 },
    ],
    heroes,
    config,
  );
  const enemies = buildAllyTeam(
    [
      { heroId: 'hero-55', level: 10, star: 1, ascend: 0 },
      { heroId: 'hero-56', level: 10, star: 1, ascend: 0 },
      { heroId: 'hero-59', level: 10, star: 1, ascend: 0 },
    ],
    heroes,
    config,
  );
  const battleRes = simulateBattle(allies, enemies, config, () => 0.45);
  assert.equal(battleRes.winner, 'ally');
  assert.ok(battleRes.log.length > 0);

  // Gacha SR pool includes hero-49..hero-60 (roll 0.1 -> SR, index 0.9 -> late SR id >= 49)
  const gachaState = { ...s0, talismans: 10, firstTenDone: true };
  let step = 0;
  const seq = [0.1, 0.95];
  const pullRes = pullGacha(gachaState, 1, () => seq[step++] ?? 0.5, config, heroes);
  assert.equal(pullRes.ok, true);
  assert.equal(pullRes.items[0].rarity, 'SR');
  assert.ok(
    pullRes.items[0].hero && Number(pullRes.items[0].hero.id.replace('hero-', '')) >= 49,
    `expected late SR hero from new 地煞 batch, got ${pullRes.items[0].hero?.id}`,
  );
});
