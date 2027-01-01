import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  calculateTaskRoll,
  type GmTask,
  type NpcTarget,
  type ShieldItem,
  type WeaponItem,
} from '../types/cypher';
import {
  COMBAT_MAJOR_EFFECT_EXAMPLES,
  COMBAT_MINOR_EFFECT_EXAMPLES,
  PRESET_GM_MODIFIERS,
  RALLY_SPECS,
  applyDamageToTarget,
  applyMinRollFloor,
  applyWoundToShield,
  buildGmTaskPreset,
  canRallyWoundInGenre,
  combineSkillSteps,
  computeInitiativeTotal,
  createDefaultCypherCharacter,
  evaluateD20Outcome,
  getAdvancementResourcePoints,
  getDefenseModifiers,
  getFollowerAssetGrant,
  getFollowerDefaultDamage,
  getFollowerDefaultHealth,
  getShieldMaxWounds,
  getShieldWounds,
  getWeaponAttackMode,
  getWeaponAttackModifiers,
  isBaseDifficultyLocked,
  isRollBetter,
  normalizeCharacterRecord,
  removeWoundFromShield,
  toLegacyDbPayload,
} from './cypherRules';

describe('isBaseDifficultyLocked', () => {
  it('allows editing target number for player-initiated task, skill, defense, attack (custom), and custom rolls', () => {
    for (const kind of ['task', 'attack', 'defense', 'rally', 'depletion', 'custom'] as const) {
      assert.equal(
        isBaseDifficultyLocked({
          kind,
          hasGmTask: false,
          hasSelectedTarget: false,
        }),
        false,
        `expected kind="${kind}" without GM task or target to be unlocked`
      );
    }
  });

  it('locks target number when fulfilling a GM task request', () => {
    for (const kind of ['task', 'attack', 'defense', 'custom'] as const) {
      assert.equal(
        isBaseDifficultyLocked({
          kind,
          hasGmTask: true,
          hasSelectedTarget: false,
        }),
        true,
        `expected kind="${kind}" with GM task to be locked`
      );
    }
  });

  it('locks target number when an NPC or object target is selected', () => {
    assert.equal(
      isBaseDifficultyLocked({
        kind: 'attack',
        hasGmTask: false,
        hasSelectedTarget: true,
      }),
      true
    );
    assert.equal(
      isBaseDifficultyLocked({
        kind: 'task',
        hasGmTask: false,
        hasSelectedTarget: true,
      }),
      true
    );
  });

  it('locks target number for rule-mandated fixed difficulties (treatment and recovery)', () => {
    assert.equal(
      isBaseDifficultyLocked({
        kind: 'treatment',
        hasGmTask: false,
        hasSelectedTarget: false,
      }),
      true
    );
    assert.equal(
      isBaseDifficultyLocked({
        kind: 'recovery',
        hasGmTask: false,
        hasSelectedTarget: false,
      }),
      true
    );
  });
});

describe('applyDamageToTarget (objects)', () => {
  it('reduces object level by effective damage (damage above Armor), not always 1', () => {
    const door: NpcTarget = {
      id: 'obj_door',
      name: 'Iron-bound Door',
      kind: 'object',
      level: 5,
      maxHealth: 0,
      currentHealth: 0,
      armor: 2,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    };

    // 5 raw damage - 2 armor = 3 effective damage -> level 5 -> 2
    const res1 = applyDamageToTarget(door, 5);
    assert.equal(res1.effectiveDamage, 3);
    assert.equal(res1.updated.level, 2);
    assert.equal(res1.defeated, false);

    // Damage absorbed by armor -> no change
    const resBlocked = applyDamageToTarget(door, 2);
    assert.equal(resBlocked.effectiveDamage, 0);
    assert.equal(resBlocked.updated.level, 5);

    // Effective damage >= remaining level -> destroyed (level 0)
    const resDestroy = applyDamageToTarget(res1.updated, 5);
    assert.equal(resDestroy.updated.level, 0);
    assert.equal(resDestroy.defeated, true);
  });
});

describe('shield wound track & legacy hydration', () => {
  it('hydrates legacy shield status into wound pips and tracks 3 minor / 2 moderate / 1 major -> broken', () => {
    const legacyIntact: ShieldItem = { id: 's1', name: 'Buckler', equipped: true, status: 'intact' };
    assert.deepEqual(getShieldWounds(legacyIntact), { minor: 0, moderate: 0, major: 0 });

    const legacyDamaged: ShieldItem = { id: 's2', name: 'Kite', equipped: true, status: 'damaged' };
    assert.deepEqual(getShieldWounds(legacyDamaged), { minor: 0, moderate: 1, major: 0 });

    const legacyBroken: ShieldItem = { id: 's3', name: 'Tower', equipped: true, status: 'broken' };
    assert.deepEqual(getShieldWounds(legacyBroken), { minor: 0, moderate: 0, major: 1 });

    // Fill minor x3 -> intact->damaged, 4th minor overflows to moderate
    let shd = legacyIntact;
    for (let i = 0; i < 3; i++) {
      shd = applyWoundToShield(shd, 'minor').shield;
    }
    assert.deepEqual(shd.wounds, { minor: 3, moderate: 0, major: 0 });
    assert.equal(shd.status, 'damaged');

    const overflow1 = applyWoundToShield(shd, 'minor');
    assert.deepEqual(overflow1.shield.wounds, { minor: 3, moderate: 1, major: 0 });
    assert.equal(overflow1.broken, false);

    // Overflow moderate -> major -> broken
    const shd2 = applyWoundToShield(overflow1.shield, 'moderate').shield;
    assert.deepEqual(shd2.wounds, { minor: 3, moderate: 2, major: 0 });
    const breakRes = applyWoundToShield(shd2, 'moderate');
    assert.equal(breakRes.broken, true);
    assert.equal(breakRes.shield.status, 'broken');

    // Removing the major wound restores status to damaged
    const repaired = removeWoundFromShield(breakRes.shield, 'major');
    assert.equal(repaired.status, 'damaged');
  });
});

describe('isRollBetter & getAdvancementResourcePoints', () => {
  it('prefers success over failure, Nat 20 over normal, and avoids Nat 1', () => {
    assert.equal(isRollBetter({ d20: 12, succeeded: true }, { d20: 11, succeeded: false }), true);
    assert.equal(isRollBetter({ d20: 8, succeeded: false }, { d20: 15, succeeded: true }), false);
    assert.equal(isRollBetter({ d20: 20, succeeded: true }, { d20: 19, succeeded: true }), true);
    assert.equal(isRollBetter({ d20: 2, succeeded: false }, { d20: 1, succeeded: false }), true);
    assert.equal(isRollBetter({ d20: 10, succeeded: true }, { d20: 10, succeeded: true }), false);
  });

  it('scales advancement Resource Points by tier (1 at T1-2, 2 at T3-4, 3 at T5-6)', () => {
    assert.equal(getAdvancementResourcePoints(1), 1);
    assert.equal(getAdvancementResourcePoints(2), 1);
    assert.equal(getAdvancementResourcePoints(3), 2);
    assert.equal(getAdvancementResourcePoints(4), 2);
    assert.equal(getAdvancementResourcePoints(5), 3);
    assert.equal(getAdvancementResourcePoints(6), 3);
  });
});

describe('calculateTaskRoll effort cap & moderate wound hindrance', () => {
  it('clamps effortForDamageOrOther within the combined 6-Effort cap', () => {
    const res = calculateTaskRoll({
      baseDifficulty: 6,
      skillSteps: 0,
      assetSteps: 0,
      effortLevels: 4,
      effortForDamageOrOther: 5,
      majorWounds: 0,
      statEdge: 0,
    });
    assert.equal(res.clampedOtherEffort, 2);
    assert.equal(res.totalEffortLevels, 6);
  });

  it('applies moderateWoundHindrance to netSteps and final difficulty', () => {
    const res = calculateTaskRoll({
      baseDifficulty: 3,
      skillSteps: 0,
      assetSteps: 0,
      effortLevels: 0,
      majorWounds: 0,
      moderateWoundHindrance: 1,
      statEdge: 0,
    });
    assert.equal(res.netSteps, -1);
    assert.equal(res.finalDifficulty, 4);
  });
});

describe('weapon attackStat & explosive trait', () => {
  it('honors melee weapon attackStat="speed" and detects explosive ranged weapons', () => {
    const pc = createDefaultCypherCharacter();
    const rapier: WeaponItem = {
      id: 'w_rapier',
      name: 'Rapier',
      weight: 'medium',
      traits: ['melee', 'bladed'],
      attackStat: 'speed',
      baseDamage: 4,
      range: 'Immediate',
      equipped: true,
      quantity: 1,
    };
    const grenade: WeaponItem = {
      id: 'w_gren',
      name: 'Frag Grenade',
      weight: 'light',
      traits: ['explosive'],
      baseDamage: 4,
      range: 'Short',
      equipped: true,
      quantity: 1,
    };

    assert.equal(getWeaponAttackModifiers(pc, rapier).stat, 'speed');
    assert.equal(getWeaponAttackMode(grenade), 'ranged');
    assert.equal(getWeaponAttackModifiers(pc, grenade).isExplosive, true);
  });
});

describe('Initiative roll rules & helpers', () => {
  it('computes signed Initiative convenience totals for eases, neutral, and hindrances', () => {
    assert.equal(computeInitiativeTotal(12, 2), 18);
    assert.equal(computeInitiativeTotal(12, 0), 12);
    assert.equal(computeInitiativeTotal(12, -1), 9);
    assert.equal(computeInitiativeTotal(4, -2), -2);
  });

  it('applies minimum roll floors and suppresses Natural 1 when floored', () => {
    const flooredNat1 = applyMinRollFloor(1, 9);
    assert.equal(flooredNat1.effectiveD20, 9);
    assert.equal(flooredNat1.floorApplied, true);

    const flooredLow = applyMinRollFloor(4, 15);
    assert.equal(flooredLow.effectiveD20, 15);
    assert.equal(flooredLow.floorApplied, true);

    const unfloored = applyMinRollFloor(17, 15);
    assert.equal(unfloored.effectiveD20, 17);
    assert.equal(unfloored.floorApplied, false);

    const noFloor = applyMinRollFloor(1, undefined);
    assert.equal(noFloor.effectiveD20, 1);
    assert.equal(noFloor.floorApplied, false);
  });

  it('honors assetCapOverride (e.g. Improved Initiative cypher 3-asset cap)', () => {
    const defaultCap = calculateTaskRoll({
      baseDifficulty: 5,
      skillSteps: 0,
      assetSteps: 3,
      effortLevels: 0,
      situationalSteps: 0,
      majorWounds: 0,
      abilityCost: 0,
      statEdge: 0,
    });
    assert.equal(defaultCap.netSteps, 2);
    assert.equal(defaultCap.finalDifficulty, 3);

    const cypherCap = calculateTaskRoll({
      baseDifficulty: 5,
      skillSteps: 0,
      assetSteps: 3,
      assetCapOverride: 3,
      effortLevels: 0,
      situationalSteps: 0,
      majorWounds: 0,
      abilityCost: 0,
      statEdge: 0,
    });
    assert.equal(cypherCap.netSteps, 3);
    assert.equal(cypherCap.finalDifficulty, 2);
  });

  it('marks buildGmTaskPreset with isInitiative: true and avoids duplicate Initiative prefix', () => {
    const pc = createDefaultCypherCharacter();
    const task: GmTask = {
      id: 'task_init_1',
      createdAt: new Date().toISOString(),
      status: 'pending',
      assignedPcId: pc.id,
      assignedPcName: pc.name,
      taskType: 'initiative',
      stat: 'speed',
      title: 'Ambush in the Alley',
      description: 'Roll to see who acts before the raiders.',
      baseDifficulty: 4,
      revealTarget: true,
      isAreaAttack: false,
      isRetry: false,
      isLuckyShot: false,
      gmModifiers: [],
      coopActions: [],
    };
    const preset = buildGmTaskPreset(task, pc);
    assert.equal(preset.isInitiative, true);
    assert.equal(preset.stat, 'speed');
    assert.equal(preset.label, 'Ambush in the Alley');

    const defaultTitleTask: GmTask = {
      ...task,
      title: undefined,
      description: 'Initiative',
    };
    const presetDefault = buildGmTaskPreset(defaultTitleTask, pc);
    assert.equal(presetDefault.isInitiative, true);
    assert.equal(presetDefault.label, 'Initiative');
  });
});

describe('OG-CRD audit fixes (shields, armor, skills, effects, presets, followers)', () => {
  it('supports Shield Master (+1 moderate shield wound slot)', () => {
    const pc = createDefaultCypherCharacter({
      abilities: [{ id: 'ab_sm', name: 'Shield Master', actionType: 'enabler', description: 'When you use a shield, it can take one more moderate wound.' }],
    });
    const maxWounds = getShieldMaxWounds(pc);
    assert.deepEqual(maxWounds, { minor: 3, moderate: 3, major: 1 });
    let shd: ShieldItem = { id: 's1', name: 'Heater', equipped: true, status: 'intact' };
    for (let i = 0; i < 3; i++) {
      const r = applyWoundToShield(shd, 'moderate', maxWounds);
      assert.equal(r.broken, false);
      shd = r.shield;
    }
    assert.equal(shd.wounds?.moderate, 3);
    const r4 = applyWoundToShield(shd, 'moderate', maxWounds);
    assert.equal(r4.broken, true);
  });

  it('hydrates legacy armor block/dodge to 1/1, 2/2, 3/3', () => {
    const makeRow = (armor: number) =>
      normalizeCharacterRecord({
        id: `a_${armor}`,
        createdAt: '',
        updatedAt: '',
        name: 'Test',
        descriptor: 'Strong',
        type: 'Warrior',
        focus: 'Wanders',
        tier: 1,
        effort: 1,
        xp: 0,
        mightPool: 10,
        mightEdge: 0,
        mightMax: 10,
        speedPool: 10,
        speedEdge: 0,
        speedMax: 10,
        intellectPool: 10,
        intellectEdge: 0,
        intellectMax: 10,
        recoveryRollsUsed: 0,
        damageTrack: 'HALE',
        armor,
      });
    assert.equal(makeRow(1).inventory.armor[0].blockModifier, 1);
    assert.equal(makeRow(1).inventory.armor[0].dodgePenalty, 1);
    assert.equal(makeRow(2).inventory.armor[0].blockModifier, 2);
    assert.equal(makeRow(2).inventory.armor[0].dodgePenalty, 2);
    assert.equal(makeRow(3).inventory.armor[0].blockModifier, 3);
    assert.equal(makeRow(3).inventory.armor[0].dodgePenalty, 3);
  });

  it('cancels Trained + Inability on attacks and defenses', () => {
    const pc = createDefaultCypherCharacter({
      skills: [
        { id: 's1', name: 'Defending (Dodge)', level: 'trained', isCombatSkill: true, isTierRestricted: true },
        { id: 's2', name: 'Defending (Dodge)', level: 'inability', isCombatSkill: true, isTierRestricted: true },
        { id: 's3', name: 'Attacking (axes)', level: 'trained', isCombatSkill: true, isTierRestricted: true },
        { id: 's4', name: 'Attacking (axes)', level: 'inability', isCombatSkill: true, isTierRestricted: true },
      ],
    });
    assert.equal(combineSkillSteps(pc.skills.slice(0, 2)), 0);
    assert.equal(getDefenseModifiers(pc, 'dodge').skillSteps, 0);
    const axe: WeaponItem = {
      id: 'w1',
      name: 'Battleaxe',
      weight: 'medium',
      traits: ['melee', 'bladed'],
      baseDamage: 4,
      range: 'Immediate',
      equipped: true,
      quantity: 1,
    };
    assert.equal(getWeaponAttackModifiers(pc, axe).skillSteps, 0);
  });

  it('aligns combat minor/major effect lists and expands GM preset modifiers', () => {
    assert.ok(COMBAT_MINOR_EFFECT_EXAMPLES.some((e) => e.includes('Damage object')));
    assert.ok(COMBAT_MINOR_EFFECT_EXAMPLES.some((e) => e.includes('Move past')));
    assert.ok(!COMBAT_MINOR_EFFECT_EXAMPLES.some((e) => /disarm/i.test(e)));
    assert.ok(COMBAT_MAJOR_EFFECT_EXAMPLES.some((e) => /disarm/i.test(e)));
    assert.ok(COMBAT_MAJOR_EFFECT_EXAMPLES.some((e) => /impair/i.test(e)));
    assert.ok(PRESET_GM_MODIFIERS.some((m) => /disarm/i.test(m.label) && m.steps === 2));
    assert.ok(PRESET_GM_MODIFIERS.some((m) => /blind/i.test(m.label) && m.steps === 3));
    assert.ok(PRESET_GM_MODIFIERS.some((m) => /underwater.*bashing/i.test(m.label) && m.steps === 2));
  });

  it('computes OG-CRD follower defaults and asset grants', () => {
    assert.equal(getFollowerDefaultHealth(3), 9);
    assert.equal(getFollowerDefaultDamage(3), 3);
    assert.equal(getFollowerAssetGrant({ level: 2 }), 1);
    assert.equal(getFollowerAssetGrant({ level: 5 }), 2);
    assert.equal(getFollowerAssetGrant({ level: 2, modifications: ['Perception Lvl 5'] }), 2);
  });

  it('supports expanded GM intrusion ranges (e.g. Gut Ripper 1–3) without auto-failing 2–3', () => {
    const taskRes = calculateTaskRoll({
      baseDifficulty: 1,
      skillSteps: 0,
      assetSteps: 0,
      effortLevels: 0,
      majorWounds: 0,
      statEdge: 0,
    });
    const roll1 = evaluateD20Outcome(1, taskRes, true, 3);
    assert.equal(roll1.succeeded, false);
    assert.equal(roll1.gmIntrusion, true);

    const roll3 = evaluateD20Outcome(3, taskRes, true, 3);
    assert.equal(roll3.succeeded, true);
    assert.equal(roll3.gmIntrusion, true);
    assert.ok(roll3.specialLabel?.includes('1–3'));

    const roll4 = evaluateD20Outcome(4, taskRes, true, 3);
    assert.equal(roll4.gmIntrusion, false);
  });

  it('does not double-hinder Dodge when area attack is both flagged and added as a GM modifier', () => {
    const task: GmTask = {
      id: 't_area',
      assignedPcId: 'pc1',
      assignedPcName: 'Hero',
      description: 'Explosion',
      taskType: 'defense_dodge',
      stat: 'speed',
      baseDifficulty: 3,
      gmModifiers: [{ id: 'm1', label: 'Area attack (dodge hindered)', steps: 1 }],
      revealTarget: true,
      isAreaAttack: true,
      isRetry: false,
      isLuckyShot: false,
      status: 'pending',
      coopActions: [],
      createdAt: '',
    };
    const preset = buildGmTaskPreset(task);
    assert.equal(preset.situationalSteps, -1);
  });

  it('supports genre-restricted Major Wound rallying (10 Might, Superheroes) and omits inabilities from legacy payload', () => {
    assert.equal(RALLY_SPECS.major.mightCost, 10);
    assert.equal(RALLY_SPECS.major.genreRestricted, true);
    assert.equal(canRallyWoundInGenre('minor', 'fantasy'), true);
    assert.equal(canRallyWoundInGenre('moderate', 'fantasy'), true);
    assert.equal(canRallyWoundInGenre('major', 'fantasy'), false);
    assert.equal(canRallyWoundInGenre('major', 'superheroes'), true);

    const pc = createDefaultCypherCharacter({
      skills: [
        {
          id: 'sk_1',
          name: 'Stealth',
          level: 'trained',
          isTierRestricted: false,
          isCombatSkill: false,
        },
        {
          id: 'sk_2',
          name: 'Charm',
          level: 'inability',
          isTierRestricted: false,
          isCombatSkill: false,
        },
      ],
    });
    const legacy = toLegacyDbPayload(pc);
    assert.equal(legacy.skills.length, 1);
    assert.equal(legacy.skills[0].name, 'Stealth');
    assert.equal(legacy.skills[0].level, 'TRAINED');
  });
});

