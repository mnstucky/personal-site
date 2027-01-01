import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import crdPackJson from '../data/cypherCatalog/og-crd.json';
import csrdPackJson from '../data/cypherCatalog/og-csrd.json';
import type { CatalogAbility, CypherCatalogPack } from '../types/cypherCatalog';
import type { CharacterAbility, WeaponItem } from '../types/cypher';
import { catalogAbilityToCharacterAbility } from './cypherCatalog';
import { createDefaultCypherCharacter, createUnarmedWeapon } from './cypherRules';
import {
  canAbilityBeRolled,
  extractEnablerRollModifier,
  extractEnablerRollModifiers,
  extractMinRollSpec,
  getApplicableEnablerModifiers,
  getInitiativeSummary,
  isAbilityRelevantToInitiative,
  isEnablerOrPassiveAbility,
} from './enablerModifiers';

const crdPack = crdPackJson as unknown as CypherCatalogPack;
const csrdPack = csrdPackJson as unknown as CypherCatalogPack;

function getCrdAbility(name: string): CharacterAbility {
  const found = crdPack.abilities.find(
    (a) => a.name.toLowerCase() === name.toLowerCase()
  ) as CatalogAbility | undefined;
  assert.ok(found, `Expected OG-CRD ability "${name}" to exist`);
  return catalogAbilityToCharacterAbility(found);
}

function getCsrdAbility(name: string): CharacterAbility {
  const found = csrdPack.abilities.find(
    (a) => a.name.toLowerCase() === name.toLowerCase()
  ) as CatalogAbility | undefined;
  assert.ok(found, `Expected OG-CSRD ability "${name}" to exist`);
  return catalogAbilityToCharacterAbility(found);
}

describe('enablerModifiers: canAbilityBeRolled', () => {
  it('keeps Use/Roll on standard action abilities', () => {
    const actionAbility: CharacterAbility = {
      id: 'ab_action',
      name: 'Onslaught',
      actionType: 'action',
      actionTiming: 'action',
      cost: { stat: 'intellect', amount: 1 },
      description: 'Attack a foe using energies that assail either their physical form or their mind.',
    };
    assert.equal(canAbilityBeRolled(actionAbility), true);
  });

  it('hides Use/Roll on non-rollable enablers and passives', () => {
    for (const name of [
      'Heavy Hands',
      'Brute Strike',
      'Fast Kill',
      'From the Shadows',
      'Armored Body',
      'Mount',
      'Wounded Fury-v1',
      'Ice Armor',
      'Muscles of Iron',
      'Repel Metal',
      'Intimidating Presence',
    ]) {
      const ab = getCrdAbility(name);
      assert.equal(canAbilityBeRolled(ab), false, `Expected "${name}" to NOT be rollable`);
    }
  });

  it('keeps Use/Roll on enablers that explicitly require or grant a roll', () => {
    for (const name of [
      'Dirty Trick',
      'Rapid Attack',
      'Retaliatory Swipe',
      'Shot Collision',
      'Radiohead',
      'Wilderness Survival',
    ]) {
      const ab = getCrdAbility(name);
      assert.equal(canAbilityBeRolled(ab), true, `Expected OG-CRD "${name}" to be rollable`);
    }

    for (const name of ['Controlled Fall', 'Experienced Netrunner']) {
      const ab = getCsrdAbility(name);
      assert.equal(canAbilityBeRolled(ab), true, `Expected OG-CSRD "${name}" to be rollable`);
    }
  });
});

describe('enablerModifiers: extractEnablerRollModifier', () => {
  it('extracts automatic and opt-in damage bonuses accurately', () => {
    const heavyHands = extractEnablerRollModifier(getCrdAbility('Heavy Hands'));
    assert.ok(heavyHands);
    assert.equal(heavyHands.effect.damageBonus, 2);
    assert.equal(heavyHands.isAutomatic, true);
    assert.ok(heavyHands.scopes.includes('unarmed_attack'));

    const bruteStrike = extractEnablerRollModifier(getCrdAbility('Brute Strike'));
    assert.ok(bruteStrike);
    assert.equal(bruteStrike.effect.damageBonus, 6);
    assert.equal(bruteStrike.effect.poolCost?.stat, 'might');
    assert.equal(bruteStrike.effect.poolCost?.amount, 4);
    assert.equal(bruteStrike.isAutomatic, false);

    const fastKill = extractEnablerRollModifier(getCrdAbility('Fast Kill'));
    assert.ok(fastKill);
    assert.equal(fastKill.effect.damageBonus, 4);
    assert.ok(fastKill.scopes.includes('melee_attack'));
    assert.ok(fastKill.scopes.includes('ranged_attack'));
    assert.equal(fastKill.isAutomatic, false);

    const fromTheShadows = extractEnablerRollModifier(getCrdAbility('From the Shadows'));
    assert.ok(fromTheShadows);
    assert.equal(fromTheShadows.effect.damageBonus, 3);
    assert.equal(fromTheShadows.isAutomatic, false);
    assert.equal(fromTheShadows.conditionLabel, 'vs. unaware foe');
  });

  it('respects selectedChoice on choice-based enablers like Combat Prowess', () => {
    const withoutChoice = getCrdAbility('Combat Prowess');
    const modUnchosen = extractEnablerRollModifier(withoutChoice);
    assert.ok(modUnchosen);
    assert.equal(modUnchosen.effect.damageBonus, 1);
    assert.equal(modUnchosen.isAutomatic, false);

    const withChoice: CharacterAbility = {
      ...withoutChoice,
      selectedChoice: 'Melee weapon attacks',
    };
    const modChosen = extractEnablerRollModifier(withChoice);
    assert.ok(modChosen);
    assert.equal(modChosen.effect.damageBonus, 1);
    assert.deepEqual(modChosen.scopes, ['melee_attack']);
    assert.equal(modChosen.isAutomatic, true);
  });

  it('extracts ease, asset, and free Effort without false positives', () => {
    const muscles = extractEnablerRollModifier(getCrdAbility('Muscles of Iron'));
    assert.ok(muscles);
    assert.equal(muscles.effect.easeSteps, 1);
    assert.ok(muscles.scopes.includes('non_attack_might'));
    assert.equal(muscles.isAutomatic, false);

    const repelMetal = extractEnablerRollModifier(getCrdAbility('Repel Metal'));
    assert.ok(repelMetal);
    assert.equal(repelMetal.effect.assetSteps, 1);
    assert.ok(repelMetal.scopes.includes('defense_block'));
    assert.ok(repelMetal.scopes.includes('defense_dodge'));
    assert.ok(!repelMetal.scopes.includes('ranged_attack'));
    assert.equal(repelMetal.isAutomatic, false);

    const woundedV2 = extractEnablerRollModifier(getCrdAbility('Wounded Fury-v2'));
    assert.ok(woundedV2);
    assert.equal(woundedV2.effect.freeEffortLevels, 1);
    assert.equal(woundedV2.effect.easeSteps, 0);
    assert.equal(woundedV2.effect.damageBonus, 0);
    assert.equal(woundedV2.tierScaling?.minTier, 3);
    assert.equal(woundedV2.tierScaling?.freeEffortLevels, 2);

    const awareness = extractEnablerRollModifier(getCrdAbility("Explorer's Awareness"));
    assert.ok(awareness);
    assert.equal(awareness.effect.freeEffortLevels, 2);
    assert.equal(awareness.effect.requiresEffort, true);
    assert.ok(awareness.scopes.includes('initiative'));
    assert.ok(awareness.scopes.includes('perception'));
  });

  it('ignores ally-only enablers so they do not apply to self rolls', () => {
    assert.equal(extractEnablerRollModifier(getCrdAbility('Healing Shield')), null);
    assert.equal(extractEnablerRollModifier(getCrdAbility('Inspiring Ease')), null);
    assert.equal(extractEnablerRollModifier(getCrdAbility('Lead by Inquiry')), null);
  });
});

describe('enablerModifiers: getApplicableEnablerModifiers', () => {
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

  it('auto-applies matching weapon enablers and filters unrelated ones', () => {
    const pc = createDefaultCypherCharacter({
      abilities: [
        getCrdAbility('Heavy Hands'),
        getCrdAbility('Damage Dealer-v1'),
        getCrdAbility('Brute Strike'),
        getCrdAbility('Muscles of Iron'),
      ],
    });

    const unarmedMods = getApplicableEnablerModifiers(pc, {
      kind: 'attack',
      stat: 'might',
      label: 'Attack: Unarmed',
      isAttack: true,
      weapon: createUnarmedWeapon(),
    });
    assert.ok(unarmedMods.some((m) => m.abilityName === 'Heavy Hands' && m.defaultEnabled));
    assert.ok(unarmedMods.some((m) => m.abilityName === 'Brute Strike' && !m.defaultEnabled));
    assert.ok(!unarmedMods.some((m) => m.abilityName === 'Damage Dealer-v1'));
    assert.ok(!unarmedMods.some((m) => m.abilityName === 'Muscles of Iron'));

    const swordMods = getApplicableEnablerModifiers(pc, {
      kind: 'attack',
      stat: 'might',
      label: 'Attack: Longsword',
      isAttack: true,
      weapon: sword,
    });
    assert.ok(!swordMods.some((m) => m.abilityName === 'Heavy Hands'));
    assert.ok(swordMods.some((m) => m.abilityName === 'Brute Strike' && !m.defaultEnabled));
  });

  it('evaluates sheet-state conditions like Wounded Fury and tier scaling', () => {
    const healthyPc = createDefaultCypherCharacter({
      tier: 1,
      abilities: [getCrdAbility('Wounded Fury-v1')],
    });
    const healthyMods = getApplicableEnablerModifiers(healthyPc, {
      kind: 'attack',
      stat: 'might',
      label: 'Attack: Longsword',
      isAttack: true,
      weapon: sword,
    });
    assert.equal(healthyMods.length, 0);

    const woundedTier3Pc = createDefaultCypherCharacter({
      tier: 3,
      wounds: {
        minor: { current: 0, max: 3 },
        moderate: { current: 0, max: 3 },
        major: { current: 1, max: 3 },
      },
      abilities: [getCrdAbility('Wounded Fury-v1')],
    });
    const woundedMods = getApplicableEnablerModifiers(woundedTier3Pc, {
      kind: 'attack',
      stat: 'might',
      label: 'Attack: Longsword',
      isAttack: true,
      weapon: sword,
    });
    assert.equal(woundedMods.length, 1);
    assert.equal(woundedMods[0].defaultEnabled, true);
    assert.equal(woundedMods[0].resolvedFreeEffortLevels, 2);
  });

  it('marks mechanics.weaponDamageBonus as already included in weapon base damage to avoid double-counting', () => {
    const customEnabler: CharacterAbility = {
      id: 'ab_custom_dmg',
      name: 'Sharp Edge',
      actionType: 'enabler',
      actionTiming: 'passive',
      description: 'Your melee attacks deal an additional 2 damage.',
      mechanics: {
        weaponDamageBonus: { value: 2, filterTraits: ['melee'] },
      },
    };
    const pc = createDefaultCypherCharacter({ abilities: [customEnabler] });
    const mods = getApplicableEnablerModifiers(pc, {
      kind: 'attack',
      stat: 'might',
      label: 'Attack: Longsword',
      isAttack: true,
      weapon: sword,
    });
    assert.equal(mods.length, 1);
    assert.equal(mods[0].damageAlreadyInWeaponBase, true);
  });
});

describe('enablerModifiers: Initiative linking (abilities, traits, artifacts, gear, cyphers)', () => {
  const initCtx = {
    kind: 'task' as const,
    stat: 'speed' as const,
    label: 'Ambush in the Ruins',
    isAttack: false,
    isInitiative: true,
    taskType: 'initiative' as const,
  };

  it('extracts multi-modifier OG-CRD Initiative abilities (Beast Senses, Combat Enhancement, Incredible Instinct, Awareness)', () => {
    const beastMods = extractEnablerRollModifiers(getCrdAbility('Beast Senses'));
    assert.equal(beastMods.length, 2);
    assert.equal(beastMods[0].effect.assetSteps, 1);
    assert.equal(beastMods[0].isAutomatic, true);
    assert.ok(beastMods[0].scopes.includes('initiative'));
    assert.equal(beastMods[1].effect.assetSteps, 1);
    assert.equal(beastMods[1].isAutomatic, false);

    const combatEnh = extractEnablerRollModifier(getCrdAbility('Combat Enhancement'));
    assert.ok(combatEnh);
    assert.equal(combatEnh.effect.minRoll, 15);
    assert.equal(combatEnh.effect.minRollTierScaling?.minTier, 3);
    assert.equal(combatEnh.effect.minRollTierScaling?.minRoll, 18);
    assert.equal(combatEnh.effect.preventsNat1Gmi, true);
    assert.equal(combatEnh.effect.poolCost?.stat, 'speed');
    assert.equal(combatEnh.effect.poolCost?.amount, 2);
    assert.equal(combatEnh.isAutomatic, false);

    const instinctMods = extractEnablerRollModifiers(getCrdAbility('Incredible Instinct'));
    assert.equal(instinctMods.length, 2);
    assert.equal(instinctMods[0].effect.minRoll, 9);
    assert.equal(instinctMods[0].effect.minRollTierScaling?.minTier, 3);
    assert.equal(instinctMods[0].effect.minRollTierScaling?.minRoll, 12);
    assert.equal(instinctMods[0].isAutomatic, true);
    assert.ok(instinctMods[0].scopes.includes('initiative'));
    assert.equal(instinctMods[1].effect.easeSteps, 1);
    assert.equal(instinctMods[1].isAutomatic, false);

    const expAwareness = extractEnablerRollModifier(getCrdAbility("Explorer's Awareness"));
    assert.ok(expAwareness);
    assert.equal(expAwareness.effect.freeEffortLevels, 2);
    assert.equal(expAwareness.effect.requiresEffort, true);
    assert.equal(expAwareness.isAutomatic, true);

    const totalAwarenessCrd = extractEnablerRollModifier(getCrdAbility('Total Awareness'));
    assert.ok(totalAwarenessCrd);
    assert.equal(totalAwarenessCrd.effect.freeEffortLevels, 2);
    assert.equal(totalAwarenessCrd.effect.requiresEffort, true);
    assert.equal(totalAwarenessCrd.isAutomatic, true);

    const risingCourage = extractEnablerRollModifier(getCrdAbility('Rising Courage'));
    assert.ok(risingCourage);
    assert.equal(risingCourage.effect.assetSteps, 1);
    assert.ok(risingCourage.scopes.includes('initiative'));
    assert.equal(risingCourage.isAutomatic, false);
  });

  it('extracts OG-CSRD Initiative abilities including mutations, free Effort, and choice-based skills', () => {
    const hairTrigger = extractEnablerRollModifier(getCsrdAbility('Hair-Trigger Reflexes'));
    assert.ok(hairTrigger);
    assert.equal(hairTrigger.effect.freeEffortLevels, 1);
    assert.ok(!hairTrigger.effect.requiresEffort);
    assert.equal(hairTrigger.isAutomatic, true);

    const dangerSense = extractEnablerRollModifier(getCsrdAbility('Danger Sense'));
    assert.ok(dangerSense);
    assert.equal(dangerSense.effect.easeSteps, 1);
    assert.equal(dangerSense.effect.poolCost?.stat, 'speed');
    assert.equal(dangerSense.effect.poolCost?.amount, 1);
    assert.equal(dangerSense.isAutomatic, false);

    const curious = extractEnablerRollModifier(getCsrdAbility('Curious'));
    assert.ok(curious);
    assert.equal(curious.effect.freeEffortLevels, 1);
    assert.equal(curious.effect.requiresEffort, true);
    assert.equal(curious.isAutomatic, false);

    const silentSpace = extractEnablerRollModifier(getCsrdAbility('Silent As Space'));
    assert.ok(silentSpace);
    assert.equal(silentSpace.effect.assetSteps, 1);
    assert.equal(silentSpace.isAutomatic, false);
    assert.equal(silentSpace.conditionLabel, 'In zero/low gravity');

    for (const mutName of ['Extra Eyes on Hands/Fingers', 'Eyes on Stalks', 'Spider Eyes']) {
      const mut = extractEnablerRollModifier(getCsrdAbility(mutName));
      assert.ok(mut, `Expected ${mutName} to extract`);
      assert.equal(mut.effect.assetSteps, 1);
      assert.equal(mut.isAutomatic, true);
      assert.ok(mut.scopes.includes('initiative'));
    }

    const pathfinderUnchosen = extractEnablerRollModifier(getCsrdAbility('Pathfinder Skills'));
    assert.ok(pathfinderUnchosen);
    assert.equal(pathfinderUnchosen.isAutomatic, false);
    assert.equal(pathfinderUnchosen.conditionLabel, 'Chosen skill/option');

    const pathfinderChosenAb: CharacterAbility = {
      ...getCsrdAbility('Pathfinder Skills'),
      selectedChoice: 'Initiative',
    };
    const pathfinderChosen = extractEnablerRollModifier(pathfinderChosenAb);
    assert.ok(pathfinderChosen);
    assert.equal(pathfinderChosen.conditionLabel, 'Initiative');
    assert.ok(pathfinderChosen.scopes.includes('initiative'));
    const pathfinderPc = createDefaultCypherCharacter({ abilities: [pathfinderChosenAb] });
    const pathfinderMods = getApplicableEnablerModifiers(pathfinderPc, initCtx);
    assert.equal(pathfinderMods.length, 1);
    assert.equal(pathfinderMods[0].defaultEnabled, true);
  });

  it('auto-enables training-granting Initiative abilities only when PC lacks an Initiative skill, otherwise offers opt-in stacking', () => {
    for (const name of ['Sneak', 'Courageous', 'Preternatural Senses', 'Quicker Than Most']) {
      const ab = getCsrdAbility(name);
      assert.equal(isAbilityRelevantToInitiative(ab), true);

      const pcWithoutSkill = createDefaultCypherCharacter({ abilities: [ab] });
      const modsNoSkill = getApplicableEnablerModifiers(pcWithoutSkill, initCtx);
      const matchNoSkill = modsNoSkill.find((m) => m.abilityName === name);
      assert.ok(matchNoSkill, `Expected ${name} to apply on Initiative`);
      assert.equal(matchNoSkill.defaultEnabled, true, `Expected ${name} to auto-enable without Initiative skill`);
      assert.equal(matchNoSkill.effect.easeSteps, 1);

      const pcWithSkill = createDefaultCypherCharacter({
        abilities: [ab],
        skills: [
          {
            id: 'sk_init',
            name: 'Initiative',
            level: 'trained',
            isTierRestricted: false,
            isCombatSkill: false,
          },
        ],
      });
      const modsWithSkill = getApplicableEnablerModifiers(pcWithSkill, initCtx);
      const matchWithSkill = modsWithSkill.find((m) => m.abilityName === name);
      assert.ok(matchWithSkill, `Expected ${name} to remain available for stacking`);
      assert.equal(matchWithSkill.defaultEnabled, false, `Expected ${name} to be opt-in when PC already has Initiative skill`);
    }
  });

  it('links custom species traits and descriptor traits to Initiative without double-counting character.skills', () => {
    const pcWithSpeciesAndDescriptor = createDefaultCypherCharacter({
      sentence: {
        descriptor: { id: 'desc_swift', name: 'Swift', sourcePack: 'csrd_2015' },
        type: { id: 'type_warrior', name: 'Warrior' },
        focus: { id: 'focus_test', name: 'Tests Things' },
        species: {
          id: 'sp_feline',
          name: 'Feline',
          summary: 'Keen reflexes give you an asset to initiative tasks.',
        },
      },
      notes: 'Species benefit: You have an asset to initiative rolls.',
    });

    const mods = getApplicableEnablerModifiers(pcWithSpeciesAndDescriptor, initCtx);
    const speciesMod = mods.find((m) => m.sourceKind === 'species');
    assert.ok(speciesMod, 'Expected custom species initiative asset to be linked');
    assert.equal(speciesMod.effect.assetSteps, 1);
    assert.equal(speciesMod.defaultEnabled, true);

    const descMod = mods.find((m) => m.sourceKind === 'descriptor');
    assert.ok(descMod, 'Expected Swift descriptor initiative training to be linked when missing from skills');
    assert.equal(descMod.effect.easeSteps, 1);
    assert.equal(descMod.defaultEnabled, true);

    // If Initiative skill is already present on character.skills, Swift descriptor does NOT double-count
    const pcWithSkill = {
      ...pcWithSpeciesAndDescriptor,
      skills: [
        {
          id: 'sk_init',
          name: 'Initiative',
          level: 'trained' as const,
          isTierRestricted: false,
          isCombatSkill: false,
        },
      ],
    };
    const modsWithSkill = getApplicableEnablerModifiers(pcWithSkill, initCtx);
    assert.ok(
      !modsWithSkill.some((m) => m.sourceKind === 'descriptor'),
      'Expected Swift descriptor NOT to double-count when Initiative skill is already on character.skills'
    );
  });

  it('links artifacts (Crown of Eyes), gear (isAssetFor), and cyphers (Improved Initiative 3-asset cap)', () => {
    const pc = createDefaultCypherCharacter({
      artifacts: [
        {
          id: 'art_crown',
          name: 'Crown of Eyes',
          level: 5,
          depletion: '1 in 1d20',
          form: 'Circlet',
          effect: 'While worn and activated, grants an asset to perception and initiative tasks.',
        },
      ],
      cyphers: [
        {
          id: 'cyp_init',
          name: 'Improved Initiative',
          kind: 'subtle',
          level: 4,
          form: 'Injector',
          effect: 'Grants three assets to your next initiative task.',
        },
      ],
      inventory: {
        weapons: [],
        armor: [],
        shields: [],
        currency: { unitName: 'Shins', amount: 0 },
        gear: [
          {
            id: 'gear_sensor',
            name: 'Tactical Motion Sensor',
            quantity: 1,
            isAssetFor: ['initiative', 'perception'],
          },
        ],
      },
    });

    const mods = getApplicableEnablerModifiers(pc, initCtx);

    const crown = mods.find((m) => m.sourceKind === 'artifact' && m.abilityName === 'Crown of Eyes');
    assert.ok(crown, 'Expected Crown of Eyes artifact to link');
    assert.equal(crown.effect.assetSteps, 1);
    assert.equal(crown.defaultEnabled, false);

    const sensor = mods.find((m) => m.sourceKind === 'gear' && m.abilityName === 'Tactical Motion Sensor');
    assert.ok(sensor, 'Expected Tactical Motion Sensor gear to link');
    assert.equal(sensor.effect.assetSteps, 1);
    assert.equal(sensor.defaultEnabled, true);

    const cypher = mods.find((m) => m.sourceKind === 'cypher' && m.abilityName === 'Improved Initiative');
    assert.ok(cypher, 'Expected Improved Initiative cypher to link');
    assert.equal(cypher.effect.assetSteps, 3);
    assert.equal(cypher.effect.assetCapOverride, 3);
    assert.equal(cypher.defaultEnabled, false);
  });

  it('computes getInitiativeSummary combining skills, abilities, wounds, armor, and tier-scaled min-roll floor', () => {
    const pc = createDefaultCypherCharacter({
      tier: 3,
      skills: [
        {
          id: 'sk_init',
          name: 'Initiative',
          level: 'trained',
          isTierRestricted: false,
          isCombatSkill: false,
        },
      ],
      abilities: [
        getCrdAbility('Beast Senses'),
        getCrdAbility('Incredible Instinct'),
        getCrdAbility('Combat Enhancement'),
      ],
      wounds: {
        minor: { current: 0, max: 3 },
        moderate: { current: 0, max: 3 },
        major: { current: 1, max: 3 },
      },
    });

    const summary = getInitiativeSummary(pc);
    assert.equal(summary.skillSteps, 1);
    assert.equal(summary.autoAssetSteps, 1);
    assert.equal(summary.majorWoundsPenalty, 1);
    // +1 skill + 1 asset - 1 major wound = +1 net step -> +3 convenience bonus
    assert.equal(summary.netAutoSteps, 1);
    assert.equal(summary.convenienceBonus, 3);
    // Tier 3 Incredible Instinct scales minRoll from 9 to 12
    assert.equal(summary.minRoll, 12);
    assert.equal(summary.minRollSource, 'Incredible Instinct');
    // Optional modifiers should include Beast Senses (beast form) and Combat Enhancement
    assert.ok(summary.optionalSources.some((s) => s.sourceName === 'Combat Enhancement'));
    assert.ok(summary.optionalSources.some((s) => s.sourceName.includes('Beast Senses')));
  });

  it('extracts Taunting Defense and Using the Environment enablers', () => {
    const td = getCrdAbility('Taunting Defense');
    const pcTd = createDefaultCypherCharacter({ abilities: [td] });
    const tdMods = getApplicableEnablerModifiers(pcTd, {
      kind: 'defense',
      stat: 'speed',
      label: 'Dodge',
      isAttack: false,
      defenseKind: 'dodge',
    });
    assert.ok(tdMods.some((m) => m.abilityName === 'Taunting Defense' && m.effect.easeSteps === 1 && !m.defaultEnabled));

    const ute = getCrdAbility('Using the Environment');
    const pcUte = createDefaultCypherCharacter({ abilities: [ute] });
    const uteAtk = getApplicableEnablerModifiers(pcUte, {
      kind: 'attack',
      stat: 'might',
      label: 'Attack: Sword',
      isAttack: true,
      weapon: {
        id: 'w1',
        name: 'Sword',
        weight: 'medium',
        traits: ['melee', 'bladed'],
        baseDamage: 4,
        range: 'Immediate',
        equipped: true,
        quantity: 1,
      },
    });
    assert.ok(uteAtk.some((m) => m.abilityName === 'Using the Environment' && m.effect.assetSteps === 1));
    const uteDef = getApplicableEnablerModifiers(pcUte, {
      kind: 'defense',
      stat: 'might',
      label: 'Block',
      isAttack: false,
      defenseKind: 'block',
    });
    assert.ok(uteDef.some((m) => m.abilityName.includes('Using the Environment') && m.effect.easeSteps === 1));
  });

  it('extracts non-initiative minimum-roll floors and effort step scaling', () => {
    const tech = getCrdAbility('Technology Expert');
    const techMods = extractEnablerRollModifiers(tech);
    assert.equal(techMods.length, 1);
    assert.equal(techMods[0].effect.minRoll, 9);
    assert.equal(techMods[0].effect.minRollEffortStep, 3);
    assert.equal(techMods[0].effect.preventsNat1Gmi, true);

    const stones = getCrdAbility('Field of Stones');
    const stoneMods = extractEnablerRollModifiers(stones);
    assert.equal(stoneMods.length, 1);
    assert.equal(stoneMods[0].effect.minRoll, 15);
    assert.equal(stoneMods[0].isAutomatic, false);

    const perfectAttack = getCrdAbility('Perfect Attack');
    const paSpec = extractMinRollSpec(perfectAttack.description);
    assert.equal(paSpec.minRoll, 9);
    assert.equal(paSpec.preventsNat1Gmi, true);
  });

  it('includes last-moderate wound hindrance in getInitiativeSummary and recognizes Enabler with tier scaling', () => {
    const pc = createDefaultCypherCharacter({
      wounds: {
        minor: { current: 0, max: 3 },
        moderate: { current: 3, max: 3 },
        major: { current: 0, max: 3 },
      },
    });
    const summary = getInitiativeSummary(pc);
    assert.equal(summary.majorWoundsPenalty, 1);
    assert.equal(summary.netAutoSteps, -1);
    assert.equal(summary.convenienceBonus, -3);

    const dualWield = getCrdAbility('Dual Wield');
    assert.equal(dualWield.actionTiming, 'enabler');
    assert.equal(isEnablerOrPassiveAbility(dualWield), true);
  });
});

