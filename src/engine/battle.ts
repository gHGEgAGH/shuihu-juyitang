import {
  getFactionCounterBonus,
  getStarRealmCombatPerk,
  type StarRealmCombatPerk,
} from './progress.ts';
import type {
  BattleLogEntry,
  BattleResult,
  BattleSide,
  BattleUnitInput,
  BattleUnitSummary,
  Faction,
  GameConfig,
  Skill,
} from './types.ts';

interface RuntimeUnit {
  id: string;
  name: string;
  side: BattleSide;
  position: number;
  maxHp: number;
  hp: number;
  baseAtk: number;
  baseDef: number;
  baseSpd: number;
  skill: Skill;
  star: number;
  starPerk: StarRealmCombatPerk;
  ascend: number;
  role: string;
  faction?: Faction;
  roleCategory: 'tank' | 'dps' | 'support';
  rage: number;
  shield: number;
  stunnedTurns: number;
  atkBuffPct: number;
  atkBuffTurns: number;
  permAtkBonusPct: number;
  defModPct: number;
  defModTurns: number;
  spdModPct: number;
  spdModTurns: number;
  tauntTurns: number;
  counterTurns: number;
  reflectTurns: number;
  poisonDmg: number;
  poisonTurns: number;
  undyingUsed: boolean;
  alive: boolean;
}

const RAGE_ON_BASIC = 35;
const RAGE_ON_HIT = 15;

function classifyUnitRole(role?: string): 'tank' | 'dps' | 'support' {
  if (!role) return 'dps';
  if (role.includes('坦克')) return 'tank';
  if (role.includes('辅助') || role.includes('治疗') || role.includes('控制')) {
    return 'support';
  }
  return 'dps';
}

function createRuntimeUnit(
  input: BattleUnitInput,
  side: BattleSide,
  defaultPos: number,
  config: GameConfig,
): RuntimeUnit {
  const rageMax = config.rageMax;
  const maxHp = Math.max(1, Math.round(input.stats.hp));
  const star = Math.max(1, Math.floor(input.star ?? 1));
  const starPerk = getStarRealmCombatPerk(star, config.starMax);
  const ascend = Math.max(0, Math.floor(input.ascend ?? 0));
  const role = input.role ?? '';
  const roleCategory = classifyUnitRole(role);
  // 1阶先声夺人：开局自带 50 怒气（辅助/控制带 70 怒气）+ 13★起星境开局额外怒气
  const autoStartRage =
    (ascend >= 1 ? (roleCategory === 'support' ? 70 : 50) : 0) + starPerk.startRageBonus;
  const startRage = input.initialRage !== undefined ? input.initialRage : autoStartRage;
  return {
    id: input.id,
    name: input.name,
    side,
    position: input.position ?? defaultPos,
    maxHp,
    hp: maxHp,
    baseAtk: Math.max(1, Math.round(input.stats.atk)),
    baseDef: Math.max(0, Math.round(input.stats.def)),
    baseSpd: Math.max(1, Math.round(input.stats.spd)),
    skill: input.skill,
    star,
    starPerk,
    ascend,
    role,
    faction: input.faction,
    roleCategory,
    rage: Math.max(0, Math.min(rageMax, startRage)),
    shield: 0,
    stunnedTurns: 0,
    atkBuffPct: 0,
    atkBuffTurns: 0,
    permAtkBonusPct: 0,
    defModPct: 0,
    defModTurns: 0,
    spdModPct: 0,
    spdModTurns: 0,
    tauntTurns: 0,
    counterTurns: 0,
    reflectTurns: 0,
    poisonDmg: 0,
    poisonTurns: 0,
    undyingUsed: false,
    alive: true,
  };
}

function getEffectiveAtk(u: RuntimeUnit): number {
  const mult = Math.max(
    0.2,
    1 + u.permAtkBonusPct + (u.atkBuffTurns > 0 ? u.atkBuffPct : 0),
  );
  return u.baseAtk * mult;
}

function getEffectiveDef(u: RuntimeUnit): number {
  const mult = Math.max(0.2, 1 + (u.defModTurns > 0 ? u.defModPct : 0));
  return u.baseDef * mult;
}

function getEffectiveSpd(u: RuntimeUnit): number {
  const mult = Math.max(0.3, 1 + (u.spdModTurns > 0 ? u.spdModPct : 0));
  return u.baseSpd * mult;
}

function calcDamage(
  attacker: RuntimeUnit,
  defender: RuntimeUnit,
  multiplier: number,
  rng: () => number,
  config: GameConfig,
  extraCritChance = 0,
  isUlt = false,
): { damage: number; isCrit: boolean; isCounter: boolean } {
  const atk = getEffectiveAtk(attacker);
  const def = getEffectiveDef(defender);
  const defCoeff = config.defMitigationCoeff ?? 0.65;
  const dmgScale = config.damageScale ?? 1.4;
  const mitigation = 100 / (100 + def * defCoeff);
  const variance = 0.95 + rng() * 0.1;
  // 5阶暴击+10%，大招最终增伤+15%（6~12阶每阶再+10%）+ 20★六境星魂词条
  const ascendCrit = attacker.ascend >= 5 ? 0.1 : 0;
  const critRate = Math.min(
    0.95,
    (config.baseCritRate ?? 0.1) + extraCritChance + ascendCrit + attacker.starPerk.critBonus,
  );
  const isCrit = rng() < critRate;
  const critMult = isCrit
    ? (config.baseCritMult ?? 1.5) + attacker.starPerk.critDmgBonus
    : 1;
  const ultAscendMult =
    isUlt && attacker.ascend >= 5 ? 1.15 + Math.max(0, attacker.ascend - 5) * 0.1 : 1;
  const starRealmDmgMult = 1 + attacker.starPerk.dmgBonus;
  // P2-2 阵营克制：马军→步战→智谋→水军→马军 +20% 最终伤害（聚义中立）
  const counterBonus = getFactionCounterBonus(attacker.faction, defender.faction, config);
  const isCounter = counterBonus > 0;
  const counterMult = 1 + counterBonus;
  // 2阶坦克获得 10% 减伤
  const tankDefMult = defender.ascend >= 2 && defender.roleCategory === 'tank' ? 0.9 : 1;
  const damage = Math.max(
    1,
    Math.round(
      atk *
        multiplier *
        dmgScale *
        mitigation *
        variance *
        critMult *
        ultAscendMult *
        starRealmDmgMult *
        counterMult *
        tankDefMult,
    ),
  );
  return { damage, isCrit, isCounter };
}

interface DamageOutcome {
  dealt: number;
  overkill: number;
  justDied: boolean;
  triggeredUndying: boolean;
}

function applyDamageDetailed(
  target: RuntimeUnit,
  rawDmg: number,
  rageMax: number,
): DamageOutcome {
  if (!target.alive) {
    return { dealt: 0, overkill: 0, justDied: false, triggeredUndying: false };
  }
  let remaining = Math.max(1, Math.round(rawDmg));
  if (target.shield > 0) {
    const absorbed = Math.min(target.shield, remaining);
    target.shield -= absorbed;
    remaining -= absorbed;
  }
  const hpBefore = target.hp;
  const overkill = Math.max(0, remaining - hpBefore);
  const actualHpLoss = Math.min(target.hp, remaining);
  target.hp -= actualHpLoss;

  if (target.hp <= 0) {
    // 4阶破釜沉舟：每场首次濒死锁 1 血 + 立刻回满 100 怒气
    if (target.ascend >= 4 && !target.undyingUsed) {
      target.hp = 1;
      target.alive = true;
      target.undyingUsed = true;
      target.rage = rageMax;
      return { dealt: rawDmg, overkill: 0, justDied: false, triggeredUndying: true };
    }
    target.hp = 0;
    target.alive = false;
    return { dealt: rawDmg, overkill, justDied: true, triggeredUndying: false };
  }
  target.rage = Math.min(rageMax, target.rage + RAGE_ON_HIT);
  return { dealt: rawDmg, overkill: 0, justDied: false, triggeredUndying: false };
}

function applyDamage(
  target: RuntimeUnit,
  rawDmg: number,
  rageMax: number,
): number {
  return applyDamageDetailed(target, rawDmg, rageMax).dealt;
}

function applyLifesteal(attacker: RuntimeUnit, totalDamageDealt: number): number {
  if (!attacker.alive || attacker.ascend < 2 || attacker.roleCategory !== 'dps' || totalDamageDealt <= 0) {
    return 0;
  }
  // 2阶嗜血 15%（6~10阶每阶额外 +2%）
  const ratio = 0.15 + Math.max(0, attacker.ascend - 5) * 0.02;
  return applyHeal(attacker, Math.max(1, Math.round(totalDamageDealt * ratio)));
}

function handlePostHitPassives(
  attacker: RuntimeUnit,
  target: RuntimeUnit,
  outcome: DamageOutcome,
  targetOwnSide: RuntimeUnit[],
  targetEnemySide: RuntimeUnit[],
  round: number,
  config: GameConfig,
  rng: () => number,
  log: BattleLogEntry[],
  allowOverkillSpill: boolean,
): void {
  if (outcome.triggeredUndying) {
    log.push({
      round,
      actorId: target.id,
      actorName: target.name,
      actorSide: target.side,
      action: 'passive',
      targets: [target.id],
      buffed: 'undying',
      detail: `${target.name} 触发【破釜沉舟】，残血锁命并怒气全满！`,
    });
  }

  // 工具人阵亡「忠义遗志」献祭被动
  if (outcome.justDied && (target.roleCategory === 'tank' || target.roleCategory === 'support')) {
    const livingAllies = targetOwnSide
      .filter((u) => u.alive)
      .sort((a, b) => b.baseAtk - a.baseAtk);
    const core = livingAllies[0];
    if (target.roleCategory === 'tank' && core) {
      const shieldVal = Math.max(1, Math.round(core.maxHp * 0.2));
      core.shield += shieldVal;
      log.push({
        round,
        actorId: target.id,
        actorName: target.name,
        actorSide: target.side,
        action: 'passive',
        targets: [core.id],
        shielded: shieldVal,
        detail: `${target.name} 触发【忠义遗志·护主】，为 ${core.name} 施加 ${shieldVal} 点护盾！`,
      });
    } else if (target.role.includes('控制')) {
      const livingEnemies = targetEnemySide.filter((u) => u.alive);
      if (livingEnemies.length > 0) {
        const idx = Math.min(livingEnemies.length - 1, Math.floor(rng() * livingEnemies.length));
        const victim = livingEnemies[idx];
        const immuneCc = round === 1 && victim.starPerk.firstTurnCcImmune;
        const resist = immuneCc ? 0 : victim.ascend >= 4 ? 0.75 : 1;
        if (rng() < resist) {
          victim.stunnedTurns = Math.max(victim.stunnedTurns, 1);
          log.push({
            round,
            actorId: target.id,
            actorName: target.name,
            actorSide: target.side,
            action: 'passive',
            targets: [victim.id],
            stunnedTargets: [victim.id],
            detail: `${target.name} 触发【忠义遗志·舍身控敌】，眩晕 ${victim.name} 1 回合！`,
          });
        }
      }
    } else if (core) {
      core.permAtkBonusPct += 0.15;
      core.rage = Math.min(config.rageMax, core.rage + 35);
      log.push({
        round,
        actorId: target.id,
        actorName: target.name,
        actorSide: target.side,
        action: 'passive',
        targets: [core.id],
        buffed: 'legacyAtkRage',
        detail: `${target.name} 触发【忠义遗志·励军】，${core.name} 永久加攻 15% 并回怒 35！`,
      });
    }
  }

  // 3阶单体/连击/切后排「追斩破阵」：击杀溢出伤害 80% 溅射至下一名存活敌方
  if (allowOverkillSpill && outcome.justDied && outcome.overkill > 0 && attacker.ascend >= 3) {
    const nextTarget = pickFrontEnemy(targetOwnSide);
    if (nextTarget) {
      const spillDmg = Math.max(1, Math.round(outcome.overkill * 0.8));
      const spillOutcome = applyDamageDetailed(nextTarget, spillDmg, config.rageMax);
      log.push({
        round,
        actorId: attacker.id,
        actorName: attacker.name,
        actorSide: attacker.side,
        action: 'passive',
        targets: [nextTarget.id],
        damage: spillDmg,
        targetDamages: { [nextTarget.id]: spillDmg },
        detail: `${attacker.name} 触发【追斩破阵】，溢出伤害波及 ${nextTarget.name} 造成 ${spillDmg} 点伤害！`,
      });
      if (spillOutcome.triggeredUndying || spillOutcome.justDied) {
        handlePostHitPassives(
          attacker,
          nextTarget,
          spillOutcome,
          targetOwnSide,
          targetEnemySide,
          round,
          config,
          rng,
          log,
          false,
        );
      }
    }
  }
}

function applyHeal(target: RuntimeUnit, amount: number): number {
  if (!target.alive) return 0;
  const heal = Math.max(0, Math.round(amount));
  const before = target.hp;
  target.hp = Math.min(target.maxHp, target.hp + heal);
  return target.hp - before;
}

function pickFrontEnemy(enemies: RuntimeUnit[]): RuntimeUnit | null {
  const alive = enemies
    .filter((u) => u.alive)
    .sort((a, b) => a.position - b.position);
  if (alive.length === 0) return null;
  const taunter = alive.find((u) => u.tauntTurns > 0);
  return taunter ?? alive[0];
}

function pickBackEnemy(enemies: RuntimeUnit[]): RuntimeUnit | null {
  const alive = enemies
    .filter((u) => u.alive)
    .sort((a, b) => b.position - a.position);
  return alive[0] ?? null;
}

function pickLowestHpAlly(allies: RuntimeUnit[]): RuntimeUnit | null {
  const alive = allies
    .filter((u) => u.alive)
    .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp || a.position - b.position);
  return alive[0] ?? null;
}

function tickTurnBuffs(u: RuntimeUnit): void {
  if (u.atkBuffTurns > 0) {
    u.atkBuffTurns -= 1;
    if (u.atkBuffTurns === 0) u.atkBuffPct = 0;
  }
  if (u.defModTurns > 0) {
    u.defModTurns -= 1;
    if (u.defModTurns === 0) u.defModPct = 0;
  }
  if (u.spdModTurns > 0) {
    u.spdModTurns -= 1;
    if (u.spdModTurns === 0) u.spdModPct = 0;
  }
  if (u.tauntTurns > 0) u.tauntTurns -= 1;
  if (u.counterTurns > 0) u.counterTurns -= 1;
  if (u.reflectTurns > 0) u.reflectTurns -= 1;
}

function applySecondaryEffect(
  actor: RuntimeUnit,
  target: RuntimeUnit,
  skill: Skill,
  rng: () => number,
  rageMax: number,
  stunnedOut: string[],
  round: number,
): void {
  if (!skill.effect) return;
  const chance = skill.effectChance ?? 1;
  switch (skill.effect) {
    case 'stun': {
      if (round === 1 && target.starPerk.firstTurnCcImmune) break;
      const effChance = target.ascend >= 4 ? chance * 0.75 : chance;
      if (target.alive && rng() < effChance) {
        target.stunnedTurns = Math.max(target.stunnedTurns, 1);
        stunnedOut.push(target.id);
      }
      break;
    }
    case 'defDown':
      if (target.alive && rng() < chance) {
        target.defModPct = -0.25;
        target.defModTurns = 2;
      }
      break;
    case 'spdDown':
      if (target.alive && rng() < chance) {
        target.spdModPct = -0.2;
        target.spdModTurns = 2;
      }
      break;
    case 'poison':
      if (target.alive && rng() < chance) {
        target.poisonDmg = Math.max(1, Math.round(getEffectiveAtk(actor) * 0.35));
        target.poisonTurns = 2;
      }
      break;
    case 'rageSteal':
      if (target.alive) {
        const stolen = Math.min(target.rage, 30);
        target.rage -= stolen;
        actor.rage = Math.min(rageMax, actor.rage + stolen);
      }
      break;
    default:
      break;
  }
}

function triggerReactiveHit(
  attacker: RuntimeUnit,
  defender: RuntimeUnit,
  damageDealt: number,
  round: number,
  config: GameConfig,
  rng: () => number,
  log: BattleLogEntry[],
): void {
  const rageMax = config.rageMax;
  if (!attacker.alive || !defender.alive) return;
  if (defender.reflectTurns > 0) {
    const reflectDmg = Math.max(1, Math.round(damageDealt * 0.25));
    applyDamage(attacker, reflectDmg, rageMax);
    log.push({
      round,
      actorId: defender.id,
      actorName: defender.name,
      actorSide: defender.side,
      action: 'counter',
      targets: [attacker.id],
      damage: reflectDmg,
      targetDamages: { [attacker.id]: reflectDmg },
      detail: `${defender.name} 反弹 ${reflectDmg} 点伤害给 ${attacker.name}`,
    });
  } else if (defender.counterTurns > 0) {
    const { damage: counterDmg, isCrit, isCounter } = calcDamage(
      defender,
      attacker,
      0.65,
      rng,
      config,
    );
    applyDamage(attacker, counterDmg, rageMax);
    log.push({
      round,
      actorId: defender.id,
      actorName: defender.name,
      actorSide: defender.side,
      action: 'counter',
      targets: [attacker.id],
      damage: counterDmg,
      targetDamages: { [attacker.id]: counterDmg },
      isCrit: isCrit || undefined,
      counterBonus: isCounter || undefined,
      detail: `${defender.name} 反击 ${attacker.name} 造成 ${counterDmg} 点伤害${isCounter ? '【克制+20%】' : ''}${isCrit ? '（暴击！）' : ''}`,
    });
  }
}

function castSkill(
  actor: RuntimeUnit,
  ownSide: RuntimeUnit[],
  enemySide: RuntimeUnit[],
  round: number,
  config: GameConfig,
  rng: () => number,
  log: BattleLogEntry[],
): void {
  const skill = actor.skill;
  const rageMax = config.rageMax;
  actor.rage = 0;

  if (skill.type === '治疗') {
    const targets =
      skill.target === 'ally_all'
        ? ownSide.filter((u) => u.alive)
        : [pickLowestHpAlly(ownSide)].filter((u): u is RuntimeUnit => u !== null);
    let totalHealed = 0;
    const healBase = getEffectiveAtk(actor) * skill.power;
    for (const t of targets) {
      totalHealed += applyHeal(t, healBase);
    }
    log.push({
      round,
      actorId: actor.id,
      actorName: actor.name,
      actorSide: actor.side,
      action: 'skill',
      skillName: skill.name,
      skillType: skill.type,
      targets: targets.map((t) => t.id),
      healed: totalHealed,
      detail: `${actor.name} 施放【${skill.name}】，治疗共 ${totalHealed} 点生命`,
    });
    return;
  }

  if (skill.type === '加攻') {
    const targets =
      skill.target === 'self' ? [actor] : ownSide.filter((u) => u.alive);
    for (const t of targets) {
      t.atkBuffPct = Math.max(t.atkBuffPct, skill.power);
      t.atkBuffTurns = 2;
      if (skill.effect === 'rageUp') {
        t.rage = Math.min(rageMax, t.rage + 30);
      }
      if (skill.effect === 'spdUp') {
        t.spdModPct = Math.max(t.spdModPct, 0.2);
        t.spdModTurns = 2;
      }
    }
    log.push({
      round,
      actorId: actor.id,
      actorName: actor.name,
      actorSide: actor.side,
      action: 'skill',
      skillName: skill.name,
      skillType: skill.type,
      targets: targets.map((t) => t.id),
      buffed: skill.effect ?? 'atkUp',
      detail: `${actor.name} 施放【${skill.name}】，提升己方攻击 ${Math.round(skill.power * 100)}%`,
    });
    return;
  }

  if (skill.type === '护盾') {
    const targets =
      skill.target === 'ally_all' ? ownSide.filter((u) => u.alive) : [actor];
    const shieldAmount = Math.max(1, Math.round(getEffectiveAtk(actor) * skill.power));
    let totalShield = 0;
    for (const t of targets) {
      t.shield += shieldAmount;
      totalShield += shieldAmount;
      if (skill.effect === 'cleanseDefUp') {
        t.poisonTurns = 0;
        t.poisonDmg = 0;
        if (t.defModPct < 0) {
          t.defModPct = 0;
          t.defModTurns = 0;
        }
        t.defModPct = Math.max(t.defModPct, 0.2);
        t.defModTurns = 2;
      }
    }
    if (skill.effect === 'taunt') actor.tauntTurns = 2;
    if (skill.effect === 'counter') actor.counterTurns = 2;
    if (skill.effect === 'reflect') actor.reflectTurns = 2;
    log.push({
      round,
      actorId: actor.id,
      actorName: actor.name,
      actorSide: actor.side,
      action: 'skill',
      skillName: skill.name,
      skillType: skill.type,
      targets: targets.map((t) => t.id),
      shielded: totalShield,
      detail: `${actor.name} 施放【${skill.name}】，获得总计 ${totalShield} 点护盾`,
    });
    return;
  }

  if (skill.type === '群攻') {
    const targets = enemySide.filter((u) => u.alive);
    let totalDmg = 0;
    let anyCrit = false;
    let anyCounter = false;
    const targetDamages: Record<string, number> = {};
    const stunnedTargets: string[] = [];
    const postHits: Array<{ target: RuntimeUnit; outcome: DamageOutcome }> = [];
    const aoePower = actor.ascend >= 3 ? skill.power * 1.15 : skill.power;
    for (const t of targets) {
      const { damage: dmg, isCrit, isCounter } = calcDamage(actor, t, aoePower, rng, config, 0, true);
      if (isCrit) anyCrit = true;
      if (isCounter) anyCounter = true;
      const out = applyDamageDetailed(t, dmg, rageMax);
      totalDmg += out.dealt;
      targetDamages[t.id] = (targetDamages[t.id] ?? 0) + dmg;
      postHits.push({ target: t, outcome: out });
      applySecondaryEffect(actor, t, skill, rng, rageMax, stunnedTargets, round);
    }
    if (skill.effect === 'taunt') actor.tauntTurns = 2;
    let selfHeal = applyLifesteal(actor, totalDmg);
    if (skill.effect === 'healSelf') {
      selfHeal += applyHeal(actor, Math.round(actor.maxHp * 0.15));
    }
    if (skill.effect === 'selfDamage' && actor.alive) {
      const recoil = Math.min(actor.hp - 1, Math.round(actor.maxHp * 0.08));
      if (recoil > 0) actor.hp -= recoil;
    }
    log.push({
      round,
      actorId: actor.id,
      actorName: actor.name,
      actorSide: actor.side,
      action: 'skill',
      skillName: skill.name,
      skillType: skill.type,
      targets: targets.map((t) => t.id),
      damage: totalDmg,
      targetDamages,
      isCrit: anyCrit || undefined,
      counterBonus: anyCounter || undefined,
      healed: selfHeal > 0 ? selfHeal : undefined,
      stunnedTargets: stunnedTargets.length > 0 ? stunnedTargets : undefined,
      detail: `${actor.name} 施放【${skill.name}】群攻，共造成 ${totalDmg} 点伤害${anyCounter ? '【克制+20%】' : ''}${anyCrit ? '（暴击！）' : ''}`,
    });
    for (const ph of postHits) {
      if (ph.outcome.justDied || ph.outcome.triggeredUndying) {
        handlePostHitPassives(actor, ph.target, ph.outcome, enemySide, ownSide, round, config, rng, log, false);
      }
    }
    return;
  }

  if (skill.type === '眩晕') {
    const targets =
      skill.target === 'enemy_all'
        ? enemySide.filter((u) => u.alive)
        : [pickFrontEnemy(enemySide)].filter(
            (u): u is RuntimeUnit => u !== null,
          );
    let totalDmg = 0;
    let anyCrit = false;
    let anyCounter = false;
    const targetDamages: Record<string, number> = {};
    const stunnedTargets: string[] = [];
    const postHits: Array<{ target: RuntimeUnit; outcome: DamageOutcome }> = [];
    const chance = skill.effectChance ?? 1;
    for (const t of targets) {
      const { damage: dmg, isCrit, isCounter } = calcDamage(actor, t, skill.power, rng, config, 0, true);
      if (isCrit) anyCrit = true;
      if (isCounter) anyCounter = true;
      const out = applyDamageDetailed(t, dmg, rageMax);
      totalDmg += out.dealt;
      targetDamages[t.id] = (targetDamages[t.id] ?? 0) + dmg;
      postHits.push({ target: t, outcome: out });
      const effChance = t.ascend >= 4 ? chance * 0.75 : chance;
      if (t.alive && rng() < effChance) {
        t.stunnedTurns = Math.max(t.stunnedTurns, 1);
        stunnedTargets.push(t.id);
      }
    }
    const leech = applyLifesteal(actor, totalDmg);
    log.push({
      round,
      actorId: actor.id,
      actorName: actor.name,
      actorSide: actor.side,
      action: 'skill',
      skillName: skill.name,
      skillType: skill.type,
      targets: targets.map((t) => t.id),
      damage: totalDmg,
      targetDamages,
      isCrit: anyCrit || undefined,
      counterBonus: anyCounter || undefined,
      healed: leech > 0 ? leech : undefined,
      stunnedTargets,
      detail: `${actor.name} 施放【${skill.name}】，造成 ${totalDmg} 点伤害${anyCounter ? '【克制+20%】' : ''}，眩晕 ${stunnedTargets.length} 人`,
    });
    for (const ph of postHits) {
      if (ph.outcome.justDied || ph.outcome.triggeredUndying) {
        handlePostHitPassives(actor, ph.target, ph.outcome, enemySide, ownSide, round, config, rng, log, false);
      }
    }
    return;
  }

  if (skill.type === '切后排') {
    const target = pickBackEnemy(enemySide);
    if (!target) return;
    const { damage: dmg, isCrit, isCounter } = calcDamage(actor, target, skill.power, rng, config, 0, true);
    const out = applyDamageDetailed(target, dmg, rageMax);
    const leech = applyLifesteal(actor, out.dealt);
    const stunnedTargets: string[] = [];
    applySecondaryEffect(actor, target, skill, rng, rageMax, stunnedTargets, round);
    if (skill.effect === 'counter') actor.counterTurns = 2;
    log.push({
      round,
      actorId: actor.id,
      actorName: actor.name,
      actorSide: actor.side,
      action: 'skill',
      skillName: skill.name,
      skillType: skill.type,
      targets: [target.id],
      damage: dmg,
      targetDamages: { [target.id]: dmg },
      isCrit: isCrit || undefined,
      counterBonus: isCounter || undefined,
      healed: leech > 0 ? leech : undefined,
      detail: `${actor.name} 施放【${skill.name}】切入后排攻击 ${target.name}，造成 ${dmg} 点伤害${isCounter ? '【克制+20%】' : ''}${isCrit ? '（暴击！）' : ''}`,
    });
    if (out.justDied || out.triggeredUndying) {
      handlePostHitPassives(actor, target, out, enemySide, ownSide, round, config, rng, log, true);
    }
    triggerReactiveHit(actor, target, dmg, round, config, rng, log);
    return;
  }

  if (skill.type === '连击') {
    const hitTargets: string[] = [];
    let totalDmg = 0;
    let anyCrit = false;
    let anyCounter = false;
    const targetDamages: Record<string, number> = {};
    const stunnedTargets: string[] = [];
    const postHits: Array<{ target: RuntimeUnit; outcome: DamageOutcome }> = [];
    for (let hit = 0; hit < 2; hit++) {
      const target = pickFrontEnemy(enemySide);
      if (!target) break;
      const { damage: dmg, isCrit, isCounter } = calcDamage(actor, target, skill.power * 0.5, rng, config, 0, true);
      if (isCrit) anyCrit = true;
      if (isCounter) anyCounter = true;
      const out = applyDamageDetailed(target, dmg, rageMax);
      totalDmg += out.dealt;
      targetDamages[target.id] = (targetDamages[target.id] ?? 0) + dmg;
      hitTargets.push(target.id);
      postHits.push({ target, outcome: out });
      applySecondaryEffect(actor, target, skill, rng, rageMax, stunnedTargets, round);
    }
    const leech = applyLifesteal(actor, totalDmg);
    log.push({
      round,
      actorId: actor.id,
      actorName: actor.name,
      actorSide: actor.side,
      action: 'skill',
      skillName: skill.name,
      skillType: skill.type,
      targets: hitTargets,
      damage: totalDmg,
      targetDamages,
      isCrit: anyCrit || undefined,
      counterBonus: anyCounter || undefined,
      healed: leech > 0 ? leech : undefined,
      detail: `${actor.name} 施放【${skill.name}】二连击，共造成 ${totalDmg} 点伤害${anyCounter ? '【克制+20%】' : ''}${anyCrit ? '（暴击！）' : ''}`,
    });
    for (const ph of postHits) {
      if (ph.outcome.justDied || ph.outcome.triggeredUndying) {
        handlePostHitPassives(actor, ph.target, ph.outcome, enemySide, ownSide, round, config, rng, log, true);
      }
    }
    return;
  }

  // Default: '单体'
  const target = pickFrontEnemy(enemySide);
  if (!target) return;
  let power = skill.power;
  if (skill.effect === 'execute' && target.hp / target.maxHp <= 0.35) {
    power *= 1.35;
  }
  const extraCrit = skill.effect === 'crit' ? (skill.effectChance ?? 0.5) : 0;
  const { damage: dmg, isCrit, isCounter } = calcDamage(actor, target, power, rng, config, extraCrit, true);
  const out = applyDamageDetailed(target, dmg, rageMax);
  const leech = applyLifesteal(actor, out.dealt);
  const stunnedTargets: string[] = [];
  applySecondaryEffect(actor, target, skill, rng, rageMax, stunnedTargets, round);
  log.push({
    round,
    actorId: actor.id,
    actorName: actor.name,
    actorSide: actor.side,
    action: 'skill',
    skillName: skill.name,
    skillType: skill.type,
    targets: [target.id],
    damage: dmg,
    targetDamages: { [target.id]: dmg },
    isCrit: isCrit || undefined,
    counterBonus: isCounter || undefined,
    healed: leech > 0 ? leech : undefined,
    detail: `${actor.name} 施放【${skill.name}】攻击 ${target.name}，造成 ${dmg} 点伤害${isCounter ? '【克制+20%】' : ''}${isCrit ? '（暴击！）' : ''}`,
  });
  if (out.justDied || out.triggeredUndying) {
    handlePostHitPassives(actor, target, out, enemySide, ownSide, round, config, rng, log, true);
  }
  triggerReactiveHit(actor, target, dmg, round, config, rng, log);
}

function summarize(units: RuntimeUnit[]): BattleUnitSummary[] {
  return units.map((u) => ({
    id: u.id,
    name: u.name,
    side: u.side,
    hp: u.hp,
    maxHp: u.maxHp,
    alive: u.alive,
  }));
}

function calcHpRatio(units: RuntimeUnit[]): number {
  const totalMax = units.reduce((acc, u) => acc + u.maxHp, 0);
  if (totalMax <= 0) return 0;
  const totalCur = units.reduce((acc, u) => acc + u.hp, 0);
  return totalCur / totalMax;
}

export function simulateBattle(
  alliesInput: ReadonlyArray<BattleUnitInput>,
  enemiesInput: ReadonlyArray<BattleUnitInput>,
  config: GameConfig,
  rng: () => number,
): BattleResult {
  const allies = alliesInput.map((u, i) =>
    createRuntimeUnit(u, 'ally', i, config),
  );
  const enemies = enemiesInput.map((u, i) =>
    createRuntimeUnit(u, 'enemy', i, config),
  );
  const log: BattleLogEntry[] = [];

  let roundsPlayed = 0;
  let winner: BattleSide | null = null;

  const checkWinner = (): BattleSide | null => {
    const alliesAlive = allies.some((u) => u.alive);
    const enemiesAlive = enemies.some((u) => u.alive);
    if (!enemiesAlive && alliesAlive) return 'ally';
    if (!alliesAlive && enemiesAlive) return 'enemy';
    if (!alliesAlive && !enemiesAlive) return 'enemy';
    return null;
  };

  winner = checkWinner();

  for (let round = 1; round <= config.maxRounds && winner === null; round++) {
    roundsPlayed = round;
    const turnOrder = [...allies, ...enemies]
      .filter((u) => u.alive)
      .sort((a, b) => {
        const spdDiff = getEffectiveSpd(b) - getEffectiveSpd(a);
        if (spdDiff !== 0) return spdDiff;
        if (a.position !== b.position) return a.position - b.position;
        return a.side === 'ally' ? -1 : 1;
      });

    for (const actor of turnOrder) {
      if (!actor.alive) continue;

      // Poison DoT at start of actor's turn
      if (actor.poisonTurns > 0 && actor.poisonDmg > 0) {
        const dot = actor.poisonDmg;
        actor.poisonTurns -= 1;
        applyDamage(actor, dot, config.rageMax);
        log.push({
          round,
          actorId: actor.id,
          actorName: actor.name,
          actorSide: actor.side,
          action: 'poison_tick',
          targets: [actor.id],
          damage: dot,
          targetDamages: { [actor.id]: dot },
          detail: `${actor.name} 受到毒伤 ${dot} 点`,
        });
        if (!actor.alive) {
          winner = checkWinner();
          if (winner !== null) break;
          continue;
        }
      }

      // Stunned units skip their action
      if (actor.stunnedTurns > 0) {
        actor.stunnedTurns -= 1;
        log.push({
          round,
          actorId: actor.id,
          actorName: actor.name,
          actorSide: actor.side,
          action: 'stun_skip',
          targets: [],
          detail: `${actor.name} 处于眩晕状态，跳过本回合`,
        });
        tickTurnBuffs(actor);
        continue;
      }

      const ownSide = actor.side === 'ally' ? allies : enemies;
      const enemySide = actor.side === 'ally' ? enemies : allies;

      if (actor.rage >= config.rageMax) {
        castSkill(actor, ownSide, enemySide, round, config, rng, log);
      } else {
        const target = pickFrontEnemy(enemySide);
        if (target) {
          const { damage: dmg, isCrit, isCounter } = calcDamage(actor, target, 1.0, rng, config);
          const out = applyDamageDetailed(target, dmg, config.rageMax);
          const leech = applyLifesteal(actor, out.dealt);
          actor.rage = Math.min(config.rageMax, actor.rage + RAGE_ON_BASIC);
          log.push({
            round,
            actorId: actor.id,
            actorName: actor.name,
            actorSide: actor.side,
            action: 'basic',
            targets: [target.id],
            damage: dmg,
            targetDamages: { [target.id]: dmg },
            isCrit: isCrit || undefined,
            counterBonus: isCounter || undefined,
            healed: leech > 0 ? leech : undefined,
            detail: `${actor.name} 普攻 ${target.name}，造成 ${dmg} 点伤害${isCounter ? '【克制+20%】' : ''}${isCrit ? '（暴击！）' : ''}`,
          });
          if (out.justDied || out.triggeredUndying) {
            handlePostHitPassives(actor, target, out, enemySide, ownSide, round, config, rng, log, true);
          }
          triggerReactiveHit(actor, target, dmg, round, config, rng, log);
        }
      }

      tickTurnBuffs(actor);
      winner = checkWinner();
      if (winner !== null) break;
    }
  }

  const allyHpRatio = calcHpRatio(allies);
  const enemyHpRatio = calcHpRatio(enemies);
  const timedOut = winner === null;
  if (winner === null) {
    winner = allyHpRatio >= enemyHpRatio ? 'ally' : 'enemy';
  }

  return {
    winner,
    rounds: roundsPlayed,
    timedOut,
    allyHpRatio,
    enemyHpRatio,
    allies: summarize(allies),
    enemies: summarize(enemies),
    log,
  };
}

export interface BattleUnitCombatStat {
  id: string;
  name: string;
  side: BattleSide;
  damageDealt: number;
  damageTaken: number;
  healingDone: number;
  alive: boolean;
}

export interface BattleCombatStatsReport {
  allies: BattleUnitCombatStat[];
  enemies: BattleUnitCombatStat[];
  mvpAllyId: string | null;
}

/** 从 BattleResult.log 聚合每位好汉的本场输出 / 承伤 / 治疗统计，用于结算 DPS 面板 */
export function computeBattleCombatStats(result: BattleResult): BattleCombatStatsReport {
  const map = new Map<string, BattleUnitCombatStat>();
  for (const u of [...result.allies, ...result.enemies]) {
    map.set(u.id, {
      id: u.id,
      name: u.name,
      side: u.side,
      damageDealt: 0,
      damageTaken: 0,
      healingDone: 0,
      alive: u.alive,
    });
  }

  for (const entry of result.log) {
    const actor = map.get(entry.actorId);
    if (entry.damage && entry.damage > 0) {
      if (actor && entry.action !== 'poison_tick') {
        actor.damageDealt += entry.damage;
      }
      if (entry.targetDamages) {
        for (const [tid, dmg] of Object.entries(entry.targetDamages)) {
          const target = map.get(tid);
          if (target) target.damageTaken += dmg;
        }
      } else if (entry.targets.length > 0) {
        const per = Math.round(entry.damage / entry.targets.length);
        for (const tid of entry.targets) {
          const target = map.get(tid);
          if (target) target.damageTaken += per;
        }
      }
    }
    if (entry.healed && entry.healed > 0 && actor) {
      actor.healingDone += entry.healed;
    }
  }

  const allies = result.allies.map((u) => map.get(u.id)!);
  const enemies = result.enemies.map((u) => map.get(u.id)!);

  let mvpAllyId: string | null = null;
  let bestScore = -1;
  for (const a of allies) {
    const score = a.damageDealt + a.healingDone * 0.8 + a.damageTaken * 0.25;
    if (score > bestScore) {
      bestScore = score;
      mvpAllyId = a.id;
    }
  }

  return { allies, enemies, mvpAllyId };
}

export function isNearMissDefeat(result: Pick<BattleResult, 'winner' | 'enemyHpRatio'>): boolean {
  return result.winner === 'enemy' && result.enemyHpRatio > 0 && result.enemyHpRatio <= 0.25;
}
