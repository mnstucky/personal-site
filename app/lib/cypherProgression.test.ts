import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { buildCharacterFromWizard } from './cypherCatalog';
import { createDefaultCypherCharacter } from './cypherRules';
import {
  applyAdvancementChoice,
  applyTierUp,
  buildFocusTreeGraph,
  canAdvanceToNextTier,
  extractTierScalingNotes,
  getCharacterFocusOwnership,
  getLegacyTypeAbilityPool,
  resolveCatalogFocus,
  resolveCatalogType,
  undoAdvancementChoice,
} from './cypherProgression';
import type { CypherCatalogPack } from '../types/cypherCatalog';

const crdPack = JSON.parse(
  fs.readFileSync(path.resolve(process.cwd(), 'app/data/cypherCatalog/og-crd.json'), 'utf8')
) as CypherCatalogPack;

const csrdPack = JSON.parse(
  fs.readFileSync(path.resolve(process.cwd(), 'app/data/cypherCatalog/og-csrd.json'), 'utf8')
) as CypherCatalogPack;

function make2026Mage() {
  const mage = crdPack.types.find((t) => t.name === 'Mage')!;
  const mystical = crdPack.descriptors.find((d) => d.name === 'Mystical')!;
  const casts = crdPack.foci.find((f) => f.name === 'Casts Spells')!;
  return buildCharacterFromWizard({
    name: 'Elowen',
    genre: 'fantasy',
    selectedType: mage,
    selectedDescriptor: mystical,
    descriptorSkillChoice: 'Magic Lore',
    selectedFocus: casts,
    chosenFocusTier1Abilities: ['Hedge Magic', 'Sense Magic'],
    chosenTypeTier1Abilities: [],
    edgeChoiceStat: 'intellect',
    flexPoolAllocation: { might: 1, speed: 2, intellect: 3 },
    genreSkills: ['Perception', 'Stealth'],
    includeStartingGear: true,
    crdPack,
    csrdPack,
  });
}

function makeLegacyWarrior() {
  const warrior = csrdPack.types.find((t) => t.name === 'Warrior')!;
  const stealthFlavor = csrdPack.flavors.find((f) => f.name === 'Stealth Flavor')!;
  const tough = csrdPack.descriptors.find((d) => d.name === 'Tough')!;
  const stone = csrdPack.foci.find((f) => f.name === 'Abides in Stone')!;
  return buildCharacterFromWizard({
    name: 'Kael',
    genre: 'fantasy',
    selectedType: warrior,
    selectedFlavor: stealthFlavor,
    selectedDescriptor: tough,
    selectedFocus: stone,
    chosenFocusTier1Abilities: [],
    chosenTypeTier1Abilities: ['Bash', 'Combat Prowess', 'Danger Sense', 'No Need for Weapons'],
    edgeChoiceStat: 'might',
    flexPoolAllocation: { might: 4, speed: 2, intellect: 0 },
    genreSkills: ['Athletics', 'Stealth'],
    includeStartingGear: true,
    crdPack,
    csrdPack,
  });
}

describe('Focus skill tree graph builder', () => {
  it('resolves every prerequisite edge across all 42 OG-CRD foci including version suffixes and minor typos', () => {
    for (const focus of crdPack.foci) {
      const graph = buildFocusTreeGraph({
        focus,
        ownedFocusAbilityNames: [],
        maxSelectableTier: 6,
        crdPack,
        csrdPack,
      });

      assert.equal(graph.tiers.length, 6, `${focus.name} should have 6 tiers`);
      for (const tierRow of graph.tiers) {
        if (tierRow.tier >= 2) {
          for (const node of tierRow.nodes) {
            assert.ok(
              node.prerequisites.length > 0,
              `${focus.name} T${tierRow.tier} "${node.name}" should resolve at least one prerequisite`
            );
          }
        }
      }
    }

    // Explicitly verify known catalog normalization edge cases
    const mental = crdPack.foci.find((f) => f.name === 'Commands Mental Powers')!;
    const mentalGraph = buildFocusTreeGraph({
      focus: mental,
      ownedFocusAbilityNames: ['Mind Reading'],
      maxSelectableTier: 3,
      crdPack,
      csrdPack,
    });
    assert.deepEqual(mentalGraph.nodesByName['Identify Psionics'].prerequisites, ['Mind Reading']);
    assert.equal(mentalGraph.nodesByName['Identify Psionics'].status, 'eligible');

    const land = crdPack.foci.find((f) => f.name === 'Speaks for the Land')!;
    const landGraph = buildFocusTreeGraph({
      focus: land,
      ownedFocusAbilityNames: ['Seeds of Fury-v2'],
      maxSelectableTier: 2,
      crdPack,
      csrdPack,
    });
    assert.ok(
      landGraph.nodesByName['Communication'].prerequisites.includes('Seeds of Fury-v2')
    );
    assert.equal(landGraph.nodesByName['Communication'].status, 'eligible');
  });

  it('recognizes Type-granted abilities on the Focus tree and unlocks connected Tier 2 nodes', () => {
    const mage = make2026Mage();
    const casts = resolveCatalogFocus(mage.sentence.focus, crdPack, csrdPack)!;
    const { ownedFocusAbilityNames, typeGrantedAbilityNames } = getCharacterFocusOwnership(mage);

    // At Tier 1, Blast and Prepare Spell are granted by Mage Type, Hedge Magic & Sense Magic by Focus
    const graphT1 = buildFocusTreeGraph({
      focus: casts,
      ownedFocusAbilityNames,
      typeGrantedAbilityNames,
      maxSelectableTier: 1,
      crdPack,
      csrdPack,
    });

    assert.equal(graphT1.nodesByName['Blast'].status, 'granted_by_type');
    assert.equal(graphT1.nodesByName['Prepare Spell'].status, 'granted_by_type');
    assert.equal(graphT1.nodesByName['Hedge Magic'].status, 'owned_focus');
    assert.equal(graphT1.nodesByName['Sense Magic'].status, 'owned_focus');
    assert.equal(graphT1.nodesByName['Enchant Object'].status, 'future_tier');
    assert.equal(graphT1.nodesByName['Enchant Object'].prereqMet, true);

    // At Tier 2, Enchant Object is eligible via Blast/Hedge Magic/Prepare Spell
    const graphT2 = buildFocusTreeGraph({
      focus: casts,
      ownedFocusAbilityNames: [],
      typeGrantedAbilityNames: ['Blast'],
      maxSelectableTier: 2,
      crdPack,
      csrdPack,
    });
    assert.equal(graphT2.nodesByName['Enchant Object'].status, 'eligible');
    assert.equal(graphT2.nodesByName['Hover'].status, 'locked_prereq');
  });

  it('supports lateral same-tier connections on 2026 Focus trees', () => {
    const casts = crdPack.foci.find((f) => f.name === 'Casts Spells')!;
    const graph = buildFocusTreeGraph({
      focus: casts,
      ownedFocusAbilityNames: ['Divination'],
      maxSelectableTier: 5,
      crdPack,
      csrdPack,
    });

    // Divination and Granite Wall are lateral siblings at Tier 5
    const lateralEdge = graph.edges.find(
      (e) => e.kind === 'lateral' && e.from === 'Divination' && e.to === 'Granite Wall'
    );
    assert.ok(lateralEdge);
    assert.equal(lateralEdge.isActive, true);
    assert.equal(graph.nodesByName['Granite Wall'].status, 'eligible');
  });

  it('builds linear Tier 1–6 roadmap with A/B alternatives for Legacy CSRD foci', () => {
    const kael = makeLegacyWarrior();
    const stone = resolveCatalogFocus(kael.sentence.focus, crdPack, csrdPack)!;
    assert.equal(stone.progressionMode, 'linear_grant');

    const { ownedFocusAbilityNames, typeGrantedAbilityNames } = getCharacterFocusOwnership(kael);
    const graph = buildFocusTreeGraph({
      focus: stone,
      ownedFocusAbilityNames,
      typeGrantedAbilityNames,
      maxSelectableTier: 3,
      crdPack,
      csrdPack,
    });

    assert.equal(graph.nodesByName['Golem Body'].status, 'owned_focus');
    assert.equal(graph.nodesByName['Golem Grip'].status, 'eligible');
    assert.deepEqual(graph.nodesByName['Golem Stomp'].alternatives, ['Weaponization']);
    assert.equal(graph.nodesByName['Deep Reserves'].status, 'future_tier');
  });
});

describe('Guided advancement, undo, and dual-ruleset tier-up', () => {
  it('applies all 5 advancement options, grants +1 RP, and cleanly reverses changes on undo', () => {
    let pc = make2026Mage();
    pc.advancement.xpCurrent = 16;
    const initialMight = pc.stats.might.maxPool;
    const initialIntEdge = pc.stats.intellect.edge;

    // 1. Increasing Capabilities (+4 Pools) via XP
    const r1 = applyAdvancementChoice(
      pc,
      { type: 'increase_capabilities', allocation: { might: 2, speed: 1, intellect: 1 } },
      { paymentMode: 'xp', grantResourcePoint: true, crdPack, csrdPack }
    );
    assert.equal(r1.error, undefined);
    pc = r1.character;
    assert.equal(pc.stats.might.maxPool, initialMight + 2);
    assert.equal(pc.advancement.xpCurrent, 12);
    assert.equal(pc.advancement.resourcePoints, 1);

    // 2. Moving Toward Perfection (+1 Edge) via GM Advance (0 XP)
    const r2 = applyAdvancementChoice(
      pc,
      { type: 'move_toward_perfection', stat: 'intellect' },
      { paymentMode: 'gm_advance', grantResourcePoint: true, crdPack, csrdPack }
    );
    assert.equal(r2.error, undefined);
    pc = r2.character;
    assert.equal(pc.stats.intellect.edge, initialIntEdge + 1);
    assert.equal(pc.advancement.xpCurrent, 12);
    assert.equal(pc.advancement.resourcePoints, 2);

    // 3. Skill Training (new skill)
    const r3 = applyAdvancementChoice(
      pc,
      { type: 'skill_training', mode: 'new_skill', newSkillName: 'History', newSkillStat: 'intellect' },
      { paymentMode: 'xp', grantResourcePoint: true, crdPack, csrdPack }
    );
    assert.equal(r3.error, undefined);
    pc = r3.character;
    assert.ok(pc.skills.some((s) => s.name === 'History' && s.level === 'trained'));

    // 4. Other -> +2 Recovery Rolls
    const r4 = applyAdvancementChoice(
      pc,
      { type: 'other', otherKind: 'recovery_bonus' },
      { paymentMode: 'xp', grantResourcePoint: false, crdPack, csrdPack }
    );
    assert.equal(r4.error, undefined);
    pc = r4.character;
    assert.equal(pc.recoveries.bonus, 2);
    assert.equal(canAdvanceToNextTier(pc), true);

    // Undo choice #0 (+4 Pools) -> restores pools, XP, and RP
    const undone = undoAdvancementChoice(pc, 0);
    assert.equal(undone.error, undefined);
    assert.equal(undone.character.stats.might.maxPool, initialMight);
    assert.equal(undone.character.advancement.xpCurrent, 8);
    assert.equal(undone.character.advancement.resourcePoints, 2);
    assert.equal(canAdvanceToNextTier(undone.character), false);
  });

  it('completes 2026 Tier-Up by adding a connected Focus Tree ability and updating chosenNodeIds', () => {
    const pc = make2026Mage();
    const res = applyTierUp(
      pc,
      { chosenFocusAbilityNames: ['Enchant Object'], focusSourcePack: 'crd_2026' },
      { crdPack, csrdPack }
    );
    assert.equal(res.error, undefined);
    assert.equal(res.character.tier, 2);
    assert.ok(res.character.abilities.some((a) => a.name === 'Enchant Object' && a.tier === 2));
    assert.ok(res.character.sentence.focus.chosenNodeIds?.includes('Enchant Object'));
  });

  it('completes Legacy CSRD Tier-Up with Focus alternatives and Type/Flavor ability picks', () => {
    let kael = makeLegacyWarrior();
    kael = { ...kael, tier: 2 };

    const catalogType = resolveCatalogType(kael.sentence.type, crdPack, csrdPack)!;
    const pool = getLegacyTypeAbilityPool(
      catalogType,
      csrdPack.flavors.find((f) => f.name === 'Stealth Flavor'),
      3,
      kael.abilities,
      crdPack,
      csrdPack
    );
    assert.ok(pool.some((p) => p.tier === 3 && p.source === 'type'));
    assert.ok(pool.some((p) => p.tier === 3 && p.source === 'flavor'));

    const res = applyTierUp(
      kael,
      {
        chosenFocusAbilityNames: ['Trained Basher', 'Weaponization'],
        focusSourcePack: 'csrd_2015',
        chosenTypeAbilities: [
          { name: 'Deadly Aim', source: 'type', sourcePack: 'csrd_2015' },
          { name: 'Gambler', source: 'flavor', sourcePack: 'csrd_2015' },
        ],
      },
      { crdPack, csrdPack }
    );

    assert.equal(res.error, undefined);
    assert.equal(res.character.tier, 3);
    assert.ok(res.character.abilities.some((a) => a.name === 'Weaponization' && a.grantedBy === 'focus'));
    assert.ok(res.character.abilities.some((a) => a.name === 'Deadly Aim' && a.grantedBy === 'type'));
    assert.ok(res.character.abilities.some((a) => a.name === 'Gambler' && a.grantedBy === 'flavor'));
  });

  it('extracts "At tier N:" auto-scaling notes from 2026 Type abilities', () => {
    const notes = extractTierScalingNotes(
      [
        {
          id: 'ab1',
          name: 'Wounded Fury',
          actionType: 'enabler',
          description:
            'Whenever you have a moderate wound, +1 damage. At tier 3: +2 damage instead. At tier 5: +3 damage.',
        },
      ],
      3
    );
    assert.equal(notes.length, 1);
    assert.equal(notes[0].abilityName, 'Wounded Fury');
    assert.ok(notes[0].text.includes('+2 damage'));
  });

  it('scales RP by tier on apply and refunds exact RP on undo (T3 = +2 RP, T5 = +3 RP)', () => {
    const t3 = { ...make2026Mage(), tier: 3 as const, advancement: { ...make2026Mage().advancement, xpCurrent: 12, resourcePoints: 0 } };
    const r3 = applyAdvancementChoice(
      t3,
      { type: 'move_toward_perfection', stat: 'might' },
      { paymentMode: 'xp', grantResourcePoint: true, crdPack, csrdPack }
    );
    assert.equal(r3.error, undefined);
    assert.equal(r3.character.advancement.resourcePoints, 2);
    const undone3 = undoAdvancementChoice(r3.character, 0);
    assert.equal(undone3.character.advancement.resourcePoints, 0);

    const t5 = { ...make2026Mage(), tier: 5 as const, advancement: { ...make2026Mage().advancement, xpCurrent: 12, resourcePoints: 1 } };
    const r5 = applyAdvancementChoice(
      t5,
      { type: 'move_toward_perfection', stat: 'speed' },
      { paymentMode: 'xp', grantResourcePoint: true, crdPack, csrdPack }
    );
    assert.equal(r5.error, undefined);
    assert.equal(r5.character.advancement.resourcePoints, 4);
    const undone5 = undoAdvancementChoice(r5.character, 0);
    assert.equal(undone5.character.advancement.resourcePoints, 1);
  });

  it('enforces once-per-tier other limit and Tier 3+ genre_ability requirement unless GM override is set', () => {
    let pc = make2026Mage();
    pc.advancement.xpCurrent = 20;

    // Genre ability blocked at Tier 1 without GM override
    const blockedGenre = applyAdvancementChoice(
      pc,
      { type: 'other', otherKind: 'genre_ability', genreAbilityName: 'Tough' },
      { paymentMode: 'xp', grantResourcePoint: true, crdPack, csrdPack }
    );
    assert.ok(blockedGenre.error);

    // Allowed with dedicated genre tier GM override at Tier 1
    const firstOther = applyAdvancementChoice(
      pc,
      { type: 'other', otherKind: 'genre_ability', genreAbilityName: 'Tough' },
      { paymentMode: 'xp', grantResourcePoint: true, gmOverrideGenreTier: true, crdPack, csrdPack }
    );
    assert.equal(firstOther.error, undefined);
    pc = firstOther.character;
    assert.ok(pc.abilities.some((a) => a.name === 'Tough'));

    // Second 'other' blocked in same tier without override
    const blockedSecond = applyAdvancementChoice(
      pc,
      { type: 'other', otherKind: 'recovery_bonus' },
      { paymentMode: 'xp', grantResourcePoint: false, crdPack, csrdPack }
    );
    assert.ok(blockedSecond.error);

    // Second 'other' allowed with GM override
    const secondOther = applyAdvancementChoice(
      pc,
      { type: 'other', otherKind: 'recovery_bonus' },
      { paymentMode: 'xp', grantResourcePoint: false, gmOverrideOtherLimit: true, crdPack, csrdPack }
    );
    assert.equal(secondOther.error, undefined);
    assert.equal(secondOther.character.recoveries.bonus, 2);
  });

  it('supports train_ability under skill_training and cleanly reverts isTrained on undo', () => {
    const pc = make2026Mage();
    pc.advancement.xpCurrent = 8;
    const targetAb = pc.abilities.find((a) => !a.isTrained);
    assert.ok(targetAb);

    const trained = applyAdvancementChoice(
      pc,
      { type: 'skill_training', mode: 'train_ability', targetAbilityId: targetAb.id },
      { paymentMode: 'xp', grantResourcePoint: true, crdPack, csrdPack }
    );
    assert.equal(trained.error, undefined);
    assert.equal(
      trained.character.abilities.find((a) => a.id === targetAb.id)?.isTrained,
      true
    );

    const undone = undoAdvancementChoice(trained.character, 0);
    assert.equal(undone.error, undefined);
    assert.equal(
      undone.character.abilities.find((a) => a.id === targetAb.id)?.isTrained,
      false
    );
  });

  it('cancels inabilities instead of jumping to trained and enforces skill tier restrictions', () => {
    const base = make2026Mage();
    base.advancement.xpCurrent = 20;
    base.skills.push({
      id: 'sk_inab_swim',
      name: 'Swimming',
      level: 'inability',
      isCombatSkill: false,
      isTierRestricted: false,
    });

    // Upgrading an inability cancels it cleanly (removes it) rather than jumping to trained
    const cancelRes = applyAdvancementChoice(
      base,
      { type: 'skill_training', mode: 'upgrade_skill', targetSkillId: 'sk_inab_swim' },
      { paymentMode: 'xp', grantResourcePoint: false, crdPack, csrdPack }
    );
    assert.equal(cancelRes.error, undefined);
    assert.equal(cancelRes.character.skills.some((s) => s.id === 'sk_inab_swim'), false);

    // Tier 1 cannot train a tier-restricted combat skill without bypass
    const blockedCombat = applyAdvancementChoice(
      base,
      { type: 'skill_training', mode: 'new_skill', newSkillName: 'Attacking' },
      { paymentMode: 'xp', grantResourcePoint: false, crdPack, csrdPack }
    );
    assert.ok(blockedCombat.error?.includes('Tier 2+'));

    // Tier 1 cannot specialize in a noncombat skill without bypass
    const historySkill = base.skills.find((s) => s.name === 'Perception')!;
    const blockedSpec = applyAdvancementChoice(
      base,
      { type: 'skill_training', mode: 'upgrade_skill', targetSkillId: historySkill.id },
      { paymentMode: 'xp', grantResourcePoint: false, crdPack, csrdPack }
    );
    assert.ok(blockedSpec.error?.includes('Tier 2+'));

    // Tier 3 cannot specialize in a combat skill without bypass
    const t3 = {
      ...base,
      tier: 3 as const,
      skills: [
        ...base.skills,
        {
          id: 'sk_def',
          name: 'Defending (Dodge)',
          level: 'trained' as const,
          isCombatSkill: true,
          isTierRestricted: true,
        },
      ],
    };
    const blockedCombatSpec = applyAdvancementChoice(
      t3,
      { type: 'skill_training', mode: 'upgrade_skill', targetSkillId: 'sk_def' },
      { paymentMode: 'xp', grantResourcePoint: false, crdPack, csrdPack }
    );
    assert.ok(blockedCombatSpec.error?.includes('Tier 4+'));
  });

  it('decouples genre_ability Tier 3+ override from gmOverrideOtherLimit', () => {
    const t1 = createDefaultCypherCharacter({
      tier: 1,
      advancement: { xpCurrent: 8, xpTotalEarned: 8, resourcePoints: 0, tierHistory: [{ tier: 1, completedChoices: [] }] },
    });

    const blockedWithOtherOverride = applyAdvancementChoice(
      t1,
      { type: 'other', otherKind: 'genre_ability', genreAbilityName: 'A Bit of Magic' },
      { paymentMode: 'xp', grantResourcePoint: false, gmOverrideOtherLimit: true, crdPack, csrdPack }
    );
    assert.ok(blockedWithOtherOverride.error?.includes('Tier 3+'));

    const allowedWithGenreOverride = applyAdvancementChoice(
      t1,
      { type: 'other', otherKind: 'genre_ability', genreAbilityName: 'A Bit of Magic' },
      { paymentMode: 'xp', grantResourcePoint: false, gmOverrideGenreTier: true, crdPack, csrdPack }
    );
    assert.equal(allowedWithGenreOverride.error, undefined);
    assert.ok(
      allowedWithGenreOverride.character.abilities.some(
        (a) => a.name === 'A Bit of Magic' && a.grantedBy === 'genre'
      )
    );
    const ownership = getCharacterFocusOwnership({
      ...allowedWithGenreOverride.character,
      abilities: [
        ...allowedWithGenreOverride.character.abilities,
        {
          id: 'ab_mut',
          name: 'Blast',
          actionType: 'action',
          description: 'Mutant blast',
          grantedBy: 'species',
        },
      ],
    });
    assert.ok(!ownership.ownedFocusAbilityNames.includes('A Bit of Magic'));
    assert.ok(!ownership.ownedFocusAbilityNames.includes('Blast'));
  });
});
