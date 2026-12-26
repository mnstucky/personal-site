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
  getApplicableEnablerModifiers,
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
