import test from 'node:test';
import assert from 'node:assert/strict';
import codexRaw from '../src/data/codex.json' with { type: 'json' };
import configRaw from '../src/data/config.json' with { type: 'json' };
import heroesRaw from '../src/data/heroes.json' with { type: 'json' };
import { simulateBattle } from '../src/engine/battle.ts';
import { classifyHeroRole } from '../src/engine/formation.ts';
import { buildAllyTeam } from '../src/engine/progress.ts';
import type { GameConfig, HeroDef } from '../src/engine/types.ts';
import {
  claimCodexHeroReward,
  claimCodexMilestone,
  codexStatBonus,
  createEmptyEquipRefs,
  createNewGame,
  pullGacha,
} from '../src/state/gameState.ts';
import type { CodexEntry } from '../src/ui/CodexDetailModal.tsx';
import { getHeroAura } from '../src/ui/heroAura.ts';

const config = configRaw as GameConfig;
const heroes = heroesRaw as HeroDef[];
const codex = codexRaw as CodexEntry[];

test('P2-补完1 all 108 Water Margin heroes (36 天罡 SSR + 72 地煞 SR) are playable with full codex, aura, role, gacha, and battle support', () => {
  assert.equal(heroes.length, 108);
  assert.equal(codex.length, 108);
  assert.equal(codex.filter((c) => c.playable).length, 108);

  const newlyPromoted = heroes.filter((h) => {
    const n = Number(h.id.replace('hero-', ''));
    return n >= 61 && n <= 108;
  });
  assert.equal(newlyPromoted.length, 48);
  assert.ok(newlyPromoted.every((h) => h.rarity === 'SR'));

  const codexByHeroId = new Map(codex.map((c) => [c.heroId!, c]));
  for (const h of newlyPromoted) {
    const c = codexByHeroId.get(h.id);
    assert.ok(c, `codex missing ${h.id} (${h.name})`);
    assert.equal(c.playable, true);
    assert.equal(c.name, h.name);
    assert.equal(c.starName, h.starName);
    assert.equal(c.nickname, h.nickname);
    assert.equal(c.faction, h.faction);
    assert.ok(getHeroAura(h.id), `missing aura for ${h.id}`);
    assert.ok(['tank', 'dps', 'support'].includes(classifyHeroRole(h)));
  }

  // SR gacha pool reaches hero-61..hero-108 (roll 0.1 -> SR, index 0.99 -> hero-108 段景住)
  const s0 = { ...createNewGame(1_700_000_000_000), talismans: 10, firstTenDone: true };
  let step = 0;
  const seq = [0.1, 0.995];
  const pullRes = pullGacha(s0, 1, () => seq[step++] ?? 0.5, config, heroes);
  assert.equal(pullRes.ok, true);
  assert.equal(pullRes.items[0].rarity, 'SR');
  assert.equal(pullRes.items[0].hero?.id, 'hero-108');
  assert.equal(pullRes.items[0].hero?.name, '段景住');

  // Full 108 codex unlocks ms-80 & ms-108 (+28% global stat bonus) and grants hero rewards
  const fullRoster: Record<string, ReturnType<typeof createNewGame>['roster'][string]> = {};
  for (const h of heroes) {
    fullRoster[h.id] = {
      level: 10,
      star: 2,
      duplicates: 0,
      ascend: 1,
      equip: createEmptyEquipRefs(),
    };
  }
  const s108 = { ...s0, roster: fullRoster };
  assert.equal(codexStatBonus(s108, heroes), 0.28);

  const heroRw = claimCodexHeroReward(s108, 'hero-108', heroes);
  assert.equal(heroRw.ok, true);
  assert.equal(heroRw.silverGained, 300);
  assert.equal(heroRw.talismansGained, 1);

  const ms108 = claimCodexMilestone(heroRw.nextState, 'ms-108', heroes);
  assert.equal(ms108.ok, true);
  assert.equal(ms108.silverGained, 80000);
  assert.equal(ms108.talismansGained, 40);

  // Pure new-地煞 5v5 combat (water/juyi/zhimou team vs horse/foot team) works cleanly
  const allyTeam = buildAllyTeam(
    [
      { heroId: 'hero-80', level: 20, star: 3, ascend: 2 }, // 陶宗旺 水军坦
      { heroId: 'hero-86', level: 20, star: 3, ascend: 2 }, // 宋万 水军坦
      { heroId: 'hero-87', level: 20, star: 3, ascend: 2 }, // 杜迁 水军群攻
      { heroId: 'hero-76', level: 20, star: 3, ascend: 2 }, // 侯健 水军提速
      { heroId: 'hero-105', level: 20, star: 3, ascend: 2 }, // 王定六 水军刺客
    ],
    heroes,
    config,
  );
  const enemyTeam = buildAllyTeam(
    [
      { heroId: 'hero-61', level: 15, star: 2, ascend: 1 }, // 欧鹏 马军
      { heroId: 'hero-62', level: 15, star: 2, ascend: 1 }, // 邓飞 马军
      { heroId: 'hero-65', level: 15, star: 2, ascend: 1 }, // 吕方 马军
      { heroId: 'hero-66', level: 15, star: 2, ascend: 1 }, // 郭盛 马军
      { heroId: 'hero-108', level: 15, star: 2, ascend: 1 }, // 段景住 马军
    ],
    heroes,
    config,
  );
  const battle = simulateBattle(allyTeam, enemyTeam, config, () => 0.45);
  assert.equal(battle.winner, 'ally');
  // 水军 counters 马军 -> battle log should record 【克制+20%】!
  assert.ok(battle.log.some((e) => e.counterBonus === true && e.detail.includes('【克制+20%】')));
});
