import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import artifactsJson from '../data/cypherCatalog/artifacts-og-csrd.json';
import crdPackJson from '../data/cypherCatalog/og-crd.json';
import csrdPackJson from '../data/cypherCatalog/og-csrd.json';
import type {
  ArtifactCatalogPack,
  CatalogAbility,
  CatalogArtifact,
  CypherCatalogPack,
} from '../types/cypherCatalog';
import type { ArtifactItem, CharacterAbility, WeaponItem } from '../types/cypher';
import {
  catalogAbilityToCharacterAbility,
  catalogArtifactToArtifactItem,
} from './cypherCatalog';
import {
  applyWound,
  createDefaultCypherCharacter,
  createUnarmedWeapon,
  getDefenseModifiers,
  getWeaponAttackModifiers,
} from './cypherRules';
import {
  extractArtifactRollModifier,
  getApplicableEnablerModifiers,
} from './enablerModifiers';
import { computeCharacterSheetModifiers } from './sheetModifiers';

const crdPack = crdPackJson as unknown as CypherCatalogPack;
const csrdPack = csrdPackJson as unknown as CypherCatalogPack;
const artifactPack = artifactsJson as unknown as ArtifactCatalogPack;

function getCrdAbility(name: string, overrides?: Partial<CharacterAbility>): CharacterAbility {
  const found = crdPack.abilities.find(
    (a) => a.name.toLowerCase() === name.toLowerCase()
  ) as CatalogAbility | undefined;
  assert.ok(found, `Expected OG-CRD ability "${name}" to exist`);
  return { ...catalogAbilityToCharacterAbility(found), ...overrides };
}

function getCsrdAbility(name: string, overrides?: Partial<CharacterAbility>): CharacterAbility {
  const found = csrdPack.abilities.find(
    (a) => a.name.toLowerCase() === name.toLowerCase()
  ) as CatalogAbility | undefined;
  assert.ok(found, `Expected OG-CSRD ability "${name}" to exist`);
  return { ...catalogAbilityToCharacterAbility(found), ...overrides };
}

function getArtifact(name: string, overrides?: Partial<ArtifactItem>): ArtifactItem {
  const found = artifactPack.artifacts.find(
    (a) => a.name.toLowerCase() === name.toLowerCase()
  ) as CatalogArtifact | undefined;
  assert.ok(found, `Expected artifact "${name}" to exist`);
  return { ...catalogArtifactToArtifactItem(found), ...overrides };
}

describe('sheetModifiers: wounds, overflow, rally, and hindrance', () => {
  it('adds minor, moderate, and major wound slots with source attribution from OG-CRD abilities', () => {
    const pc = createDefaultCypherCharacter({
      abilities: [
        getCrdAbility('Tough'),
        getCrdAbility('Stone Body'),
        getCrdAbility('Resilience'),
        getCrdAbility('Hard-Won Resilience'),
        getCrdAbility('Mineralization'),
        getCrdAbility('Armored Body'),
      ],
    });

    const mods = computeCharacterSheetModifiers(pc, { crdPack, csrdPack });
    // Minor: base 3 + Tough (1) + Stone Body (2) = 6
    assert.equal(mods.wounds.minor.effectiveMax, 6);
    assert.equal(mods.wounds.minor.bonusMax, 3);
    assert.deepEqual(
      mods.wounds.minor.bonusSources.map((s) => `${s.sourceName}:${s.value}`),
      ['Tough:1', 'Stone Body:2']
    );
    // Moderate: base 3 + Resilience (1) + Hard-Won Resilience (1) + Armored Body (1) = 6
    assert.equal(mods.wounds.moderate.effectiveMax, 6);
    // Major: base 3 + Mineralization (1) + Armored Body (1) = 5
    assert.equal(mods.wounds.major.effectiveMax, 5);
    // Armored Body ignores minor wounds
    assert.equal(mods.wounds.ignoresMinorWounds.length, 1);
    assert.equal(mods.wounds.ignoresMinorWounds[0].sourceName, 'Armored Body');

    // Overflow respects effectiveMax (4th minor wound stays minor instead of overflowing to moderate)
    const after3 = {
      ...mods.wounds.effectiveTrack,
      minor: { current: 3, max: mods.wounds.effectiveTrack.minor.max },
    };
    const res = applyWound(after3, 'minor');
    assert.equal(res.wounds.minor.current, 4);
    assert.equal(res.wounds.moderate.current, 0);
  });

  it('works even on pre-existing saved abilities that lack structured mechanics', () => {
    const legacySavedTough: CharacterAbility = {
      id: 'ab_saved_tough',
      name: 'Tough',
      actionType: 'enabler',
      actionTiming: 'passive',
      description: 'You can take an additional minor wound.',
    };
    const pc = createDefaultCypherCharacter({ abilities: [legacySavedTough] });
    const mods = computeCharacterSheetModifiers(pc);
    assert.equal(mods.wounds.minor.effectiveMax, 4);
    assert.equal(mods.wounds.minor.bonusSources[0].sourceName, 'Tough');
    assert.ok(mods.abilityBadges['ab_saved_tough'].includes('+1 Minor Wound'));
  });

  it('attributes Type and Species wound bonuses without double-counting them onto baseMax', () => {
    const pc = createDefaultCypherCharacter({
      wounds: {
        minor: { current: 0, max: 7 }, // 3 base + 3 Fighter + 1 Orc
        moderate: { current: 0, max: 4 }, // 3 base + 1 Fighter
        major: { current: 0, max: 3 },
      },
      sentence: {
        descriptor: { id: 'crd_desc_bold', name: 'Bold' },
        species: { id: 'crd_sp_orc', name: 'Orc' },
        type: { id: 'crd_type_fighter', name: 'Fighter' },
        focus: { id: 'crd_focus_test', name: 'Bears a Halo of Fire', chosenNodeIds: [] },
      },
      abilities: [getCrdAbility('Tough')],
    });
    const mods = computeCharacterSheetModifiers(pc, { crdPack, csrdPack });
    // Effective minor = 7 (already includes Fighter +3 and Orc +1) + 1 (Tough) = 8, NOT 12
    assert.equal(mods.wounds.minor.effectiveMax, 8);
    assert.ok(mods.wounds.minor.baseBreakdown.some((b) => b.sourceName === 'Fighter' && b.value === 3));
    assert.ok(mods.wounds.minor.baseBreakdown.some((b) => b.sourceName === 'Orc' && b.value === 1));
    assert.equal(mods.wounds.minor.bonusSources.length, 1);
  });

  it('reduces Major Wound hindrance with Ignore the Pain and rally cost with Enhanced Self-Repair', () => {
    const pc = createDefaultCypherCharacter({
      wounds: {
        minor: { current: 1, max: 3 },
        moderate: { current: 1, max: 3 },
        major: { current: 2, max: 3 },
      },
      abilities: [
        getCrdAbility('Ignore the Pain'),
        getCrdAbility('Enhanced Self-Repair'),
        getCrdAbility('Survivor'),
        getCrdAbility('Wasteland Healer'),
      ],
    });
    const mods = computeCharacterSheetModifiers(pc, { crdPack });
    assert.equal(mods.wounds.ignoredMajorWoundHindrance, 1);
    assert.equal(mods.wounds.effectiveMajorWoundPenalty, 1);
    assert.equal(mods.wounds.rallyMightCostReduction, 2);
    assert.equal(mods.wounds.freeRallySources.length, 1);
    assert.equal(mods.wounds.treatmentNotes.length, 1);
  });
});

describe('sheetModifiers: stats, pools, edge, and level-scaled artifacts', () => {
  it('applies permanent ability and non-depleted artifact pool & edge bonuses with level scaling', () => {
    const pc = createDefaultCypherCharacter({
      abilities: [
        getCrdAbility('Tower of Will'),
        getCsrdAbility('Enhanced Might Edge'),
        getCsrdAbility('Golem Body'),
        getCrdAbility('Enhanced Stat', { selectedChoice: 'Speed' }),
      ],
      artifacts: [
        getArtifact('Belt of Strength', { level: 6 }), // +7 Might at level >= 6
        getArtifact('Crown of the Mind', { level: 4 }), // +5 Intellect at level < 6
        getArtifact('Gloves of Agility', { level: 7, depleted: true }), // depleted -> 0
        getArtifact('Metabolism Bud', { level: 3 }), // +5 Speed
      ],
    });

    const mods = computeCharacterSheetModifiers(pc, { crdPack, csrdPack });
    // Might: base 10 + Golem Body (5) + Belt of Strength lvl 6 (7) = 22
    assert.equal(mods.stats.might.effectiveMaxPool, 22);
    // Might Edge: base 0 + Enhanced Might Edge (1) + Golem Body (1) = 2
    assert.equal(mods.stats.might.effectiveEdge, 2);
    // Speed: base 10 + Enhanced Stat Speed (4) + Metabolism Bud (5) = 19 (Gloves depleted -> ignored)
    assert.equal(mods.stats.speed.effectiveMaxPool, 19);
    // Intellect: base 10 + Tower of Will (3) + Crown of the Mind lvl 4 (5) = 18
    assert.equal(mods.stats.intellect.effectiveMaxPool, 18);
  });

  it('does not treat temporary transformations (Beast Form, Bigger) as permanent Pool/Edge bonuses', () => {
    const pc = createDefaultCypherCharacter({
      abilities: [getCrdAbility('Beast Form'), getCrdAbility('Bigger'), getCrdAbility('Colossal')],
    });
    const mods = computeCharacterSheetModifiers(pc, { crdPack });
    assert.equal(mods.stats.might.poolBonus, 0);
    assert.equal(mods.stats.might.edgeBonus, 0);
    assert.equal(mods.stats.speed.poolBonus, 0);
    assert.equal(mods.stats.speed.edgeBonus, 0);
  });

  it('activates Desperate Feat Edge bonus only when character has moderate or major wounds', () => {
    const healthy = createDefaultCypherCharacter({
      abilities: [getCrdAbility('Desperate Feat', { selectedChoice: 'Might' })],
    });
    assert.equal(computeCharacterSheetModifiers(healthy).stats.might.edgeBonus, 0);

    const wounded = createDefaultCypherCharacter({
      wounds: {
        minor: { current: 0, max: 3 },
        moderate: { current: 1, max: 3 },
        major: { current: 0, max: 3 },
      },
      abilities: [getCrdAbility('Desperate Feat', { selectedChoice: 'Might' })],
    });
    assert.equal(computeCharacterSheetModifiers(wounded).stats.might.edgeBonus, 1);
  });
});

describe('sheetModifiers: cypher limit and recoveries', () => {
  it('calculates unconditional cypher limits, CSRD floors, conditional slots, and artifact bags', () => {
    const pc = createDefaultCypherCharacter({
      cypherLimit: 2,
      abilities: [
        getCrdAbility('Cypher Use'),
        getCrdAbility('Cypher Use'),
        getCrdAbility('Potion Cyphers'),
        getCsrdAbility('Magical Repertoire'),
      ],
      artifacts: [
        getArtifact('Alchemist Bag', { level: 4 }),
        getArtifact('Cloud Storage', { level: 3, depleted: true }),
      ],
    });
    const mods = computeCharacterSheetModifiers(pc, { crdPack, csrdPack });
    // Base 2 + Cypher Use (1) + Cypher Use (1) = 4 unconditional
    assert.equal(mods.cypherLimit.effectiveLimit, 4);
    // Conditional: Potion Cyphers (2) + Magical Repertoire (2) + Alchemist Bag lvl 4 (4) = 8 (Cloud Storage depleted)
    assert.equal(mods.cypherLimit.conditionalExtra, 8);
    assert.equal(mods.cypherLimit.totalWithConditional, 12);

    const csrdFloorPc = createDefaultCypherCharacter({
      cypherLimit: 2,
      abilities: [getCsrdAbility('Master Cypher Use')],
    });
    const floorMods = computeCharacterSheetModifiers(csrdFloorPc, { csrdPack });
    assert.equal(floorMods.cypherLimit.effectiveLimit, 5);
  });

  it('transforms and adds recovery slots and bonuses from abilities, species, descriptors, and artifacts', () => {
    const pc = createDefaultCypherCharacter({
      sentence: {
        descriptor: { id: 'csrd_desc_resilient', name: 'Resilient', sourcePack: 'csrd_2015' },
        species: { id: 'crd_sp_dwarf', name: 'Dwarf' },
        type: { id: 'crd_type_fighter', name: 'Fighter' },
        focus: { id: 'crd_focus_test', name: 'Test', chosenNodeIds: [] },
      },
      abilities: [
        getCrdAbility('Push on Through'),
        getCrdAbility('Easing the Pain'),
        getCrdAbility('Always Mighty'),
        getCrdAbility('Always Mighty'),
      ],
      artifacts: [getArtifact('Red Cap', { level: 4 })],
    });

    const mods = computeCharacterSheetModifiers(pc, { crdPack, csrdPack });
    // Bonus: Dwarf (+1) + Easing the Pain (+1) = +2
    assert.equal(mods.recoveries.effectiveBonus, 2);
    // Per-stat extra: Always Mighty x2 = +2 Might
    assert.equal(mods.recoveries.perStatExtra.might.amount, 2);
    // Push on Through replaces ten_minute with one_action AND adds +1 moderate wound
    assert.equal(mods.wounds.moderate.effectiveMax, 4);
    const replacedTenMin = mods.recoveries.slots.find((s) => s.id === 'rec_ten_minute');
    assert.equal(replacedTenMin?.duration, 'one_action');
    assert.equal(replacedTenMin?.sourceName, 'Push on Through');
    // Extra slots: Resilient descriptor + Red Cap artifact = 2 extra slots (total 6 slots)
    assert.equal(mods.recoveries.slots.length, 6);
  });

  it('disables one-action recovery slot for Golem Healing', () => {
    const pc = createDefaultCypherCharacter({
      abilities: [getCsrdAbility('Golem Healing')],
    });
    const mods = computeCharacterSheetModifiers(pc, { csrdPack });
    const first = mods.recoveries.slots.find((s) => s.id === 'rec_one_action');
    assert.equal(first?.disabledBySource, 'Golem Healing');
  });
});

describe('sheetModifiers: defenses, weapons, proficiencies, and zero double-counting', () => {
  it('applies passive defense bonuses without double-counting in DiceRoller enablers', () => {
    const pc = createDefaultCypherCharacter({
      sentence: {
        descriptor: { id: 'csrd_desc_tough', name: 'Tough', sourcePack: 'csrd_2015' },
        type: { id: 'crd_type_fighter', name: 'Fighter' },
        focus: { id: 'crd_focus_test', name: 'Test', chosenNodeIds: [] },
      },
      abilities: [
        getCrdAbility('Stone Body'),
        getCrdAbility('Tower of Will'),
        getCrdAbility('Think Fast'),
      ],
      artifacts: [
        getArtifact('Mastercraft Armor', { level: 4 }),
        getArtifact('Mindshield Helmet', { level: 7 }), // lvl 7 -> +2 Resist
      ],
    });

    const mods = computeCharacterSheetModifiers(pc, { crdPack, csrdPack });
    const blockDef = getDefenseModifiers(pc, 'block', mods);
    // Tough descriptor (+1) + Stone Body (+1) = +2 Block
    assert.equal(blockDef.situationalSteps, 2);

    const dodgeDef = getDefenseModifiers(pc, 'dodge', mods);
    // Stone Body (-1 Dodge inability), Mastercraft Armor (+1 asset)
    assert.equal(dodgeDef.situationalSteps, -1);
    assert.equal(dodgeDef.assetSteps, 1);

    const resistDef = getDefenseModifiers(pc, 'intellect_resist', mods);
    // Think Fast (+1) + Mindshield Helmet lvl 7 (+2) = +3 ease; Tower of Will = +1 asset
    assert.equal(resistDef.situationalSteps, 3);
    assert.equal(resistDef.assetSteps, 1);

    // Ensure Stone Body / Tower of Will / Think Fast are NOT double-counted in getApplicableEnablerModifiers
    const blockEnablers = getApplicableEnablerModifiers(
      pc,
      {
        kind: 'defense',
        stat: 'might',
        label: 'Defend: Block (Might)',
        isAttack: false,
        defenseKind: 'block',
      },
      mods
    );
    assert.ok(!blockEnablers.some((m) => m.abilityName === 'Stone Body'));

    const resistEnablers = getApplicableEnablerModifiers(
      pc,
      {
        kind: 'defense',
        stat: 'intellect',
        label: 'Defend: Intellect Resistance',
        isAttack: false,
        defenseKind: 'intellect_resist',
      },
      mods
    );
    assert.ok(!resistEnablers.some((m) => m.abilityName === 'Tower of Will'));
    assert.ok(!resistEnablers.some((m) => m.abilityName === 'Think Fast'));
  });

  it('folds unarmed and firearm damage bonuses into weapon base damage and marks them as included in roller', () => {
    const pistol: WeaponItem = {
      id: 'wpn_pistol',
      name: 'Heavy Pistol',
      weight: 'heavy',
      traits: ['ranged', 'gun'],
      baseDamage: 6,
      range: 'Long',
      equipped: true,
      quantity: 1,
    };

    const pc = createDefaultCypherCharacter({
      proficiencies: ['light_weapon'],
      abilities: [getCrdAbility('Heavy Hands'), getCrdAbility('Excellent Gunner')],
    });
    const mods = computeCharacterSheetModifiers(pc, { crdPack });

    const unarmed = createUnarmedWeapon();
    const unarmedMod = getWeaponAttackModifiers(pc, unarmed, mods);
    assert.equal(unarmedMod.totalBaseDamage, 4); // 2 base + 2 Heavy Hands
    assert.equal(unarmedMod.damageBonusSources[0].sourceName, 'Heavy Hands');

    const pistolMod = getWeaponAttackModifiers(pc, pistol, mods);
    assert.equal(pistolMod.proficient, true); // Excellent Gunner grants firearm proficiency!
    assert.equal(pistolMod.totalBaseDamage, 7); // 6 base + 1 Excellent Gunner

    // In DiceRoller, Heavy Hands is marked damageAlreadyInWeaponBase so it is not added twice
    const unarmedEnablers = getApplicableEnablerModifiers(
      pc,
      {
        kind: 'attack',
        stat: 'might',
        label: 'Attack: Unarmed',
        isAttack: true,
        weapon: unarmed,
      },
      mods
    );
    const hh = unarmedEnablers.find((m) => m.abilityName === 'Heavy Hands');
    assert.ok(hh);
    assert.equal(hh.damageAlreadyInWeaponBase, true);
  });

  it('extracts passive artifact and species roll modifiers and excludes depleted artifacts', () => {
    const pc = createDefaultCypherCharacter({
      sentence: {
        descriptor: { id: 'crd_desc_bold', name: 'Bold' },
        species: { id: 'crd_sp_delph', name: 'Delph' },
        type: { id: 'crd_type_rogue', name: 'Rogue' },
        focus: { id: 'crd_focus_test', name: 'Test', chosenNodeIds: [] },
      },
      artifacts: [
        getArtifact('Pearls of Your Grandmother, the Witch', { level: 5 }),
        getArtifact('Red Riding Hood', { level: 5 }),
        getArtifact('Witch Wand', { level: 4, depleted: true }),
      ],
    });

    assert.equal(extractArtifactRollModifier(pc.artifacts[2]), null);

    const craftingMods = getApplicableEnablerModifiers(pc, {
      kind: 'task',
      stat: 'intellect',
      label: 'Crafting a sword',
      isAttack: false,
    });
    assert.ok(
      craftingMods.some(
        (m) =>
          m.abilityName === 'Pearls of Your Grandmother, the Witch' &&
          m.sourceKind === 'artifact' &&
          m.effect.easeSteps === 1
      )
    );

    const stealthMods = getApplicableEnablerModifiers(pc, {
      kind: 'task',
      stat: 'speed',
      label: 'Stealth past guards',
      isAttack: false,
    });
    assert.ok(stealthMods.some((m) => m.abilityName.includes('Red Riding Hood') && m.effect.easeSteps === -1));
    assert.ok(stealthMods.some((m) => m.abilityName === 'Delph Camouflage' && m.sourceKind === 'species'));
  });
});
