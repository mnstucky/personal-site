import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import crdPackJson from '../data/cypherCatalog/og-crd.json';
import type { CatalogAbility, CypherCatalogPack } from '../types/cypherCatalog';
import type { CharacterAbility, SkillEntry, WeaponItem } from '../types/cypher';
import { catalogAbilityToCharacterAbility } from './cypherCatalog';
import { createDefaultCypherCharacter, createUnarmedWeapon } from './cypherRules';
import {
  classifyAbilityInteraction,
  getDefenseKindFromSkill,
  getMatchingSkillsForRoll,
  getSkillRollRole,
  inferSkillStat,
} from './skillAndAbilityRules';

const crdPack = crdPackJson as unknown as CypherCatalogPack;

function getCrdAbility(name: string): CharacterAbility {
  const found = crdPack.abilities.find(
    (a) => a.name.toLowerCase() === name.toLowerCase()
  ) as CatalogAbility | undefined;
  assert.ok(found, `Expected OG-CRD ability "${name}" to exist`);
  return catalogAbilityToCharacterAbility(found);
}

describe('skillAndAbilityRules: classifyAbilityInteraction', () => {
  it('classifies attack actions with base damage', () => {
    const blast = classifyAbilityInteraction(getCrdAbility('Blast'));
    assert.equal(blast.mode, 'roll_attack');
    assert.equal(blast.stat, 'intellect');
    assert.equal(blast.baseDamage, 4);

    const blastEvil = classifyAbilityInteraction(getCrdAbility('Blast Evil'));
    assert.equal(blastEvil.mode, 'roll_attack');
    assert.equal(blastEvil.baseDamage, 3);
    assert.equal(blastEvil.isAreaAttack, true);
  });

  it('classifies Intellect attack actions as roll_attack and non-attack task actions as roll_task', () => {
    const cmd = classifyAbilityInteraction(getCrdAbility('Advanced Command'));
    assert.equal(cmd.mode, 'roll_attack');
    assert.equal(cmd.stat, 'intellect');
    assert.equal(cmd.baseDamage, undefined);

    const taskAction: CharacterAbility = {
      id: 'ab_hack',
      name: 'Quick Hack',
      actionType: 'action',
      actionTiming: 'action',
      cost: { stat: 'intellect', amount: 1 },
      description: 'Attempt an Intellect task to hack into a nearby terminal.',
    };
    const res = classifyAbilityInteraction(taskAction);
    assert.equal(res.mode, 'roll_task');
    assert.equal(res.stat, 'intellect');
  });

  it('classifies non-roll utility/movement actions as use_only', () => {
    for (const name of ['Bone Lore', 'Blink of an Eye', 'Cool Water', 'Bolt Rider']) {
      const res = classifyAbilityInteraction(getCrdAbility(name));
      assert.equal(res.mode, 'use_only', `Expected "${name}" to be use_only`);
    }
  });

  it('treats trailing "Enabler." abilities as enabler_passive even if tagged action', () => {
    const again = classifyAbilityInteraction(getCrdAbility('Again and Again'));
    assert.equal(again.mode, 'enabler_passive');
  });
});

describe('skillAndAbilityRules: skills roll role, stat inference & matching', () => {
  const stealth: SkillEntry = {
    id: 'sk_stealth',
    name: 'Stealth',
    level: 'trained',
    isTierRestricted: false,
    isCombatSkill: false,
  };
  const athletics: SkillEntry = {
    id: 'sk_ath',
    name: 'Athletics',
    level: 'trained',
    isTierRestricted: false,
    isCombatSkill: false,
  };
  const intimidationInability: SkillEntry = {
    id: 'sk_intim',
    name: 'Intimidation',
    level: 'inability',
    isTierRestricted: false,
    isCombatSkill: false,
  };
  const dodgeSkill: SkillEntry = {
    id: 'sk_dodge',
    name: 'Speed Defense',
    level: 'trained',
    isTierRestricted: true,
    isCombatSkill: true,
  };
  const unarmedSkill: SkillEntry = {
    id: 'sk_unarmed',
    name: 'Attacking (Unarmed)',
    level: 'specialized',
    isTierRestricted: true,
    isCombatSkill: true,
  };

  it('infers appropriate default stats for standard Cypher skills', () => {
    assert.equal(inferSkillStat(stealth), 'speed');
    assert.equal(inferSkillStat(athletics), 'might');
    assert.equal(inferSkillStat(intimidationInability), 'intellect');
    assert.equal(inferSkillStat(dodgeSkill), 'speed');
  });

  it('marks defense and attack skills as modifier-only while keeping general skills rollable', () => {
    assert.equal(getSkillRollRole(dodgeSkill), 'defense_modifier');
    assert.equal(getDefenseKindFromSkill(dodgeSkill), 'dodge');
    assert.equal(getSkillRollRole(unarmedSkill), 'attack_modifier');
    assert.equal(getSkillRollRole(stealth), 'rollable');
    assert.equal(getSkillRollRole(intimidationInability), 'rollable');
  });

  it('auto-matches skills and inabilities to roll contexts', () => {
    const pc = createDefaultCypherCharacter({
      skills: [stealth, athletics, intimidationInability, dodgeSkill, unarmedSkill],
    });

    // Defense roll auto-matches name-based Speed Defense skill
    const dodgeMatch = getMatchingSkillsForRoll(pc, {
      kind: 'defense',
      stat: 'speed',
      label: 'Defend: Dodge (Speed)',
      isAttack: false,
      defenseKind: 'dodge',
    });
    assert.equal(dodgeMatch.autoSkill?.id, 'sk_dodge');

    // Unarmed attack auto-matches name-based Attacking (Unarmed) skill
    const unarmedMatch = getMatchingSkillsForRoll(pc, {
      kind: 'attack',
      stat: 'might',
      label: 'Attack: Unarmed',
      isAttack: true,
      weapon: createUnarmedWeapon(),
    });
    assert.equal(unarmedMatch.autoSkill?.id, 'sk_unarmed');

    // Sword attack does NOT match unarmed skill
    const sword: WeaponItem = {
      id: 'wpn_sword',
      name: 'Longsword',
      weight: 'medium',
      traits: ['melee', 'bladed'],
      baseDamage: 4,
      range: 'Immediate',
      equipped: true,
      quantity: 1,
    };
    const swordMatch = getMatchingSkillsForRoll(pc, {
      kind: 'attack',
      stat: 'might',
      label: 'Attack: Longsword',
      isAttack: true,
      weapon: sword,
    });
    assert.equal(swordMatch.autoSkill, null);

    // Social GM task explicitly mentioning intimidate auto-applies Intimidation inability (-1)
    const intimMatch = getMatchingSkillsForRoll(pc, {
      kind: 'task',
      stat: 'intellect',
      label: 'Intimidate the guard',
      isAttack: false,
      taskType: 'social',
    });
    assert.equal(intimMatch.autoSkill?.id, 'sk_intim');

    // Generic Speed task suggests Stealth without auto-selecting it
    const speedTaskMatch = getMatchingSkillsForRoll(pc, {
      kind: 'task',
      stat: 'speed',
      label: 'Speed Task',
      isAttack: false,
    });
    assert.equal(speedTaskMatch.autoSkill, null);
    assert.ok(speedTaskMatch.suggestedSkills.some((s) => s.id === 'sk_stealth'));
    assert.ok(!speedTaskMatch.suggestedSkills.some((s) => s.id === 'sk_dodge'));
  });

  it('stacks multiple Initiative skills and cancels Trained + Inability when isInitiative is true', () => {
    const initTrained1: SkillEntry = {
      id: 'sk_init_1',
      name: 'Initiative',
      level: 'trained',
      isTierRestricted: false,
      isCombatSkill: false,
    };
    const initTrained2: SkillEntry = {
      id: 'sk_init_2',
      name: 'Initiative (from Descriptor)',
      level: 'trained',
      isTierRestricted: false,
      isCombatSkill: false,
    };
    const initInability: SkillEntry = {
      id: 'sk_init_inab',
      name: 'Initiative',
      level: 'inability',
      isTierRestricted: false,
      isCombatSkill: false,
    };

    const stackedPc = createDefaultCypherCharacter({
      skills: [stealth, initTrained1, initTrained2],
    });
    const stackedMatch = getMatchingSkillsForRoll(stackedPc, {
      kind: 'task',
      stat: 'speed',
      label: 'Ambush at the Bridge',
      isAttack: false,
      isInitiative: true,
    });
    assert.equal(stackedMatch.autoMatchedSkills.length, 2);
    assert.equal(stackedMatch.autoSkillSteps, 2);

    const cancelledPc = createDefaultCypherCharacter({
      skills: [initTrained1, initInability],
    });
    const cancelledMatch = getMatchingSkillsForRoll(cancelledPc, {
      kind: 'task',
      stat: 'speed',
      label: 'Initiative',
      isAttack: false,
      taskType: 'initiative',
    });
    assert.equal(cancelledMatch.autoMatchedSkills.length, 2);
    assert.equal(cancelledMatch.autoSkillSteps, 0);
  });

  it('ignores legacy CSRD prose sentence skills and No-GMI pseudo-skills, and cancels Trained + Inability across roll types', () => {
    const charmingInability: SkillEntry = {
      id: 'sk_prose',
      name: 'You were never good at studying or retaining facts. Any task involving lore, knowledge, or understanding is hindered.',
      level: 'inability',
      isTierRestricted: false,
      isCombatSkill: false,
    };
    const noGmiDodge: SkillEntry = {
      id: 'sk_nogmi',
      name: 'Defense / No-GMI (dodge)',
      level: 'trained',
      isTierRestricted: true,
      isCombatSkill: true,
      tierRestrictionBypassed: true,
    };
    const pc = createDefaultCypherCharacter({ skills: [charmingInability, noGmiDodge] });

    const randomMatch = getMatchingSkillsForRoll(pc, {
      kind: 'task',
      stat: 'intellect',
      label: 'Good luck task',
      isAttack: false,
    });
    assert.equal(randomMatch.autoSkill, null);
    assert.equal(randomMatch.autoSkillSteps, 0);

    const dodgeMatch = getMatchingSkillsForRoll(pc, {
      kind: 'defense',
      stat: 'speed',
      label: 'Defend: Dodge',
      isAttack: false,
      defenseKind: 'dodge',
    });
    assert.equal(dodgeMatch.autoSkillSteps, 0);

    const stealthTrained: SkillEntry = {
      id: 'sk_st_t',
      name: 'Stealth',
      level: 'trained',
      isTierRestricted: false,
      isCombatSkill: false,
    };
    const stealthInab: SkillEntry = {
      id: 'sk_st_i',
      name: 'Stealth',
      level: 'inability',
      isTierRestricted: false,
      isCombatSkill: false,
    };
    const cancelPc = createDefaultCypherCharacter({ skills: [stealthTrained, stealthInab] });
    const cancelMatch = getMatchingSkillsForRoll(cancelPc, {
      kind: 'task',
      stat: 'speed',
      label: 'Stealth past the guard',
      isAttack: false,
    });
    assert.equal(cancelMatch.autoMatchedSkills.length, 2);
    assert.equal(cancelMatch.autoSkillSteps, 0);
    assert.equal(cancelMatch.autoSkill, null);
  });
});
