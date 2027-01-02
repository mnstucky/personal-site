import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import {
  applyDescriptorToCharacter,
  applySpeciesToCharacter,
  applyTypeToCharacter,
  buildCharacterFromWizard,
  catalogAbilityToCharacterAbility,
  catalogArtifactToArtifactItem,
  catalogCypherToCypherItem,
  collectCharacterConversionNotes,
  findAbilityByName,
  findSkillByName,
  formatCypherCategoryLabel,
  formatPoolBonusSummary,
  getDefaultArtifactLevel,
  getGenreAbilitySuggestions,
  getGenreTierRewardNote,
  matchesGenre,
  mergeCatalogEntries,
  parseStartingEquipmentToInventory,
  pickCypherFormForGenre,
  rollArtifactQuirk,
  rollCypherLevelFormula,
} from './cypherCatalog';
import {
  GENRE_OPTIONS,
  createDefaultCypherCharacter,
  formatCharacterSentence,
  rollArtifactDepletion,
} from './cypherRules';
import type {
  ArtifactCatalogPack,
  CypherCatalogPack,
  OgCrdReferencePack,
} from '../types/cypherCatalog';

const crdPack = JSON.parse(
  fs.readFileSync(path.resolve(process.cwd(), 'app/data/cypherCatalog/og-crd.json'), 'utf8')
) as CypherCatalogPack;

const crdRefPack = JSON.parse(
  fs.readFileSync(path.resolve(process.cwd(), 'app/data/cypherCatalog/og-crd-reference.json'), 'utf8')
) as OgCrdReferencePack;

const csrdPack = JSON.parse(
  fs.readFileSync(path.resolve(process.cwd(), 'app/data/cypherCatalog/og-csrd.json'), 'utf8')
) as CypherCatalogPack;

const artifactPack = JSON.parse(
  fs.readFileSync(path.resolve(process.cwd(), 'app/data/cypherCatalog/artifacts-og-csrd.json'), 'utf8')
) as ArtifactCatalogPack;

describe('cypherCatalog data integrity', () => {
  it('contains complete untruncated OG-CRD (2026) and OG-CSRD (2015–2025) packs', () => {
    assert.equal(crdPack.sourcePack, 'crd_2026');
    assert.equal(crdPack.skills.length, 58);
    assert.equal(crdPack.descriptors.length, 33);
    assert.equal(crdPack.species.length, 20);
    assert.equal(crdPack.types.length, 49);
    assert.equal(crdPack.foci.length, 42);
    assert.ok(crdPack.abilities.length >= 638);

    assert.equal(csrdPack.sourcePack, 'csrd_2015');
    assert.equal(csrdPack.types.length, 4);
    assert.equal(csrdPack.flavors.length, 10);
    assert.equal(csrdPack.descriptors.length, 50);
    assert.ok(csrdPack.foci.length >= 140);
    assert.ok(csrdPack.abilities.length >= 1500);

    // Every ability has a non-empty summary with no leftover HTML tags
    for (const pack of [crdPack, csrdPack]) {
      for (const ab of pack.abilities) {
        assert.ok(ab.name.length > 0);
        assert.ok(ab.summary.length > 0, `${ab.name} missing summary`);
        assert.ok(!/<\/?[a-z]+[^>]*>/i.test(ab.summary), `${ab.name} has leftover HTML`);
      }
    }

    // Verify known upstream typo fix for Ranger intellect bonus
    const ranger = crdPack.types.find((t) => t.name === 'Ranger');
    assert.ok(ranger);
    assert.deepEqual(ranger.basePools, { might: 1, speed: 2, intellect: 1 });
  });

  it('matches genres cleanly across subgenres', () => {
    assert.equal(matchesGenre(['Dungeon Fantasy'], 'fantasy'), true);
    assert.equal(matchesGenre(['Swords & Sorcery'], 'fantasy'), true);
    assert.equal(matchesGenre(['Space Opera'], 'space_opera'), true);
    assert.equal(matchesGenre(['Science Fiction'], 'hard_sci_fi'), true);
    assert.equal(matchesGenre(['Dungeon Fantasy'], 'space_opera'), false);
    assert.equal(matchesGenre([], 'real_world'), true); // Human
    assert.equal(matchesGenre(['All Genres (Legacy)'], 'fantasy', true), true);
  });

  it('orders 2026 entries ahead of legacy entries on name collision', () => {
    const merged = mergeCatalogEntries(crdPack.descriptors, csrdPack.descriptors, true);
    const clevers = merged.filter((m) => m.item.name === 'Clever');
    assert.equal(clevers.length, 2);
    assert.equal(clevers[0].item.sourcePack, 'crd_2026');
    assert.equal(clevers[0].hasNewer2026Version, false);
    assert.equal(clevers[1].item.sourcePack, 'csrd_2015');
    assert.equal(clevers[1].hasNewer2026Version, true);
  });

  it('finds abilities respecting preferred pack and version suffixes', () => {
    const crdBlast = findAbilityByName('Blast', 'crd_2026', crdPack, csrdPack);
    assert.equal(crdBlast?.sourcePack, 'crd_2026');

    const csrdGolem = findAbilityByName('Golem Body', 'csrd_2015', crdPack, csrdPack);
    assert.equal(csrdGolem?.sourcePack, 'csrd_2015');
    assert.ok(csrdGolem?.conversionNotes?.some((n) => n.includes('Dodge')));
    assert.ok(csrdGolem?.conversionNotes?.some((n) => n.includes('Block')));

    // Focus ability with -v1 suffix
    const fury = findAbilityByName('Wounded Fury-v1', 'crd_2026', crdPack, csrdPack);
    assert.ok(fury);
  });
});

describe('2026 character builder & legacy conversion', () => {
  it('builds a strict 2026 OG-CRD character with 8/8/8 core base + Type + Descriptor + Species + flex', () => {
    const fighter = crdPack.types.find((t) => t.name === 'Fighter')!;
    const clever = crdPack.descriptors.find((d) => d.name === 'Clever')!;
    const human = crdPack.species.find((s) => s.name === 'Human')!;
    const brash = crdPack.descriptors.find((d) => d.name === 'Brash')!;
    const stone = crdPack.foci.find((f) => f.name === 'Abides in Stone')!;

    const pc = buildCharacterFromWizard({
      name: 'Bram',
      genre: 'fantasy',
      selectedType: fighter,
      selectedDescriptor: clever,
      descriptorSkillChoice: 'Deception',
      selectedSpecies: human,
      secondaryDescriptor: brash,
      secondaryDescriptorSkillChoice: 'Initiative',
      selectedFocus: stone,
      chosenFocusTier1Abilities: ['Stone Body', 'Stoneknowing'],
      chosenTypeTier1Abilities: [],
      edgeChoiceStat: 'might',
      flexPoolAllocation: { might: 3, speed: 2, intellect: 1 },
      genreSkills: ['Athletics', 'Perception'],
      includeStartingGear: true,
      crdPack,
      csrdPack,
    });

    // Core 8/8/8 + Fighter (3/1/0) + flex (3/2/1) + Clever (+2 Int) + Brash (+2 Spd)
    assert.equal(pc.stats.might.maxPool, 14);
    assert.equal(pc.stats.speed.maxPool, 13);
    assert.equal(pc.stats.intellect.maxPool, 11);
    assert.equal(pc.stats.might.edge, 1);

    // Wounds: 3/3/3 core + Fighter (3 minor, 1 mod)
    assert.equal(pc.wounds.minor.max, 6);
    assert.equal(pc.wounds.moderate.max, 4);
    assert.equal(pc.wounds.major.max, 3);

    // Proficiencies include Fighter's weapons/armor
    assert.ok(pc.proficiencies.includes('heavy_weapon'));
    assert.ok(pc.proficiencies.includes('heavy_armor'));

    // Sentence includes secondary descriptor from Human
    assert.equal(
      formatCharacterSentence(pc),
      'A Clever, Brash Human Fighter who Abides in Stone'
    );

    // Type (3) + Focus (2) starting abilities
    assert.equal(pc.abilities.length, 5);
    assert.equal(collectCharacterConversionNotes(pc).length, 0);
  });

  it('builds a legacy OG-CSRD Core Type + Flavor + Descriptor + Focus cleanly on the 2026 sheet', () => {
    const warrior = csrdPack.types.find((t) => t.name === 'Warrior')!;
    const stealthFlavor = csrdPack.flavors.find((f) => f.name === 'Stealth Flavor')!;
    const tough = csrdPack.descriptors.find((d) => d.name === 'Tough')!;
    const clumsy = csrdPack.descriptors.find((d) => d.name === 'Clumsy')!;
    const stone = csrdPack.foci.find((f) => f.name === 'Abides in Stone')!;

    assert.equal(formatPoolBonusSummary(clumsy), '+2 Might, -2 Speed');
    assert.equal(tough.armorBonus, 1);
    assert.equal(tough.recoveryBonus, 1);

    const pc = buildCharacterFromWizard({
      name: 'Kael',
      genre: 'fantasy',
      selectedType: warrior,
      selectedFlavor: stealthFlavor,
      selectedDescriptor: tough,
      selectedFocus: stone,
      chosenFocusTier1Abilities: [], // linear grant auto-grants Golem Body & Golem Healing
      chosenTypeTier1Abilities: ['Bash', 'Combat Prowess', 'Danger Sense', 'No Need for Weapons'],
      edgeChoiceStat: 'might',
      flexPoolAllocation: { might: 4, speed: 2, intellect: 0 },
      genreSkills: ['Athletics', 'Stealth'],
      includeStartingGear: true,
      crdPack,
      csrdPack,
    });

    // Legacy Warrior base 10/10/8 + flex 4/2/0
    assert.equal(pc.stats.might.maxPool, 14);
    assert.equal(pc.stats.speed.maxPool, 12);
    assert.equal(pc.stats.intellect.maxPool, 8);
    // 2026 Wounds track always applied
    assert.equal(pc.wounds.minor.max, 3);
    assert.equal(pc.wounds.moderate.max, 3);
    assert.equal(pc.wounds.major.max, 3);
    // Tough recovery bonus applied
    assert.equal(pc.recoveries.bonus, 1);
    // Flavor recorded & abilities granted (4 type/flavor + 2 legacy focus)
    assert.equal(pc.sentence.flavor?.name, 'Stealth Flavor');
    assert.equal(pc.abilities.length, 6);
    assert.ok(pc.abilities.some((a) => a.name === 'Golem Body' && a.sourcePack === 'csrd_2015'));
    assert.ok(pc.abilities.some((a) => a.name === 'Danger Sense' && a.grantedBy === 'flavor'));
    // Conversion notes collected for GM transparency
    const notes = collectCharacterConversionNotes(pc);
    assert.ok(notes.length > 0);
    assert.ok(pc.notes?.includes('Converted → 2026'));
  });

  it('applies a descriptor onto an existing character cleanly', () => {
    const base = createDefaultCypherCharacter({ name: 'Test' });
    const clumsy = csrdPack.descriptors.find((d) => d.name === 'Clumsy')!;
    const updated = applyDescriptorToCharacter(base, clumsy, { crdPack });
    assert.equal(updated.stats.might.maxPool, 12);
    assert.equal(updated.stats.speed.maxPool, 8);
    assert.equal(updated.sentence.descriptor.name, 'Clumsy');
    assert.equal(updated.sentence.descriptor.sourcePack, 'csrd_2015');
  });

  it('finds skills by exact name, case-insensitively, and with qualifiers', () => {
    const athletics = findSkillByName('  athletics ', crdPack);
    assert.ok(athletics);
    assert.equal(athletics.name, 'Athletics');
    assert.ok(athletics.description.length > 0);
    assert.ok(athletics.sidebar && athletics.sidebar.length > 0);

    const crafting = findSkillByName('Crafting (woodworking)', crdPack);
    assert.ok(crafting);
    assert.equal(crafting.name, 'Crafting');

    const attacking = findSkillByName('Attacking: Swords', crdPack);
    assert.ok(attacking);
    assert.equal(attacking.name, 'Attacking');

    assert.equal(findSkillByName('Nonexistent Custom Skill', crdPack), undefined);
    assert.equal(findSkillByName('Athletics', null), undefined);
  });
});

describe('cypher catalog integrity & helpers', () => {
  it('contains complete OG-CRD (2026) and OG-CSRD (2015–2025) cypher catalogs', () => {
    assert.equal(crdPack.cyphers.length, 198);
    assert.equal(crdPack.cyphers.filter((c) => c.category.includes('manifest')).length, 103);
    assert.equal(crdPack.cyphers.filter((c) => c.category.includes('subtle')).length, 86);
    assert.equal(crdPack.cyphers.filter((c) => c.category.includes('power-boost')).length, 9);
    assert.equal(crdPack.cyphers.filter((c) => c.nonstandard).length, 21);

    assert.ok(csrdPack.cyphers.length >= 429);
    assert.equal(csrdPack.cyphers.filter((c) => c.genrePack === 'Core').length, 155);
    assert.equal(csrdPack.cyphers.filter((c) => c.genrePack === 'Power Boost').length, 11);
    assert.equal(csrdPack.cyphers.filter((c) => c.genrePack === 'Modern Magic').length, 67);
    assert.equal(csrdPack.cyphers.filter((c) => c.genrePack === 'Horror').length, 25);
    assert.equal(csrdPack.cyphers.filter((c) => c.genrePack === 'Post-Apocalyptic').length, 23);
    assert.equal(csrdPack.cyphers.filter((c) => c.genrePack === 'Fairy Tale').length, 99);
    assert.equal(csrdPack.cyphers.filter((c) => c.genrePack === 'Weird West').length, 29);
    assert.equal(csrdPack.cyphers.filter((c) => c.crdEquivalentId).length, 47);

    // Every cypher has a non-empty effect with no leftover HTML tags
    for (const pack of [crdPack, csrdPack]) {
      const ids = new Set<string>();
      for (const c of pack.cyphers) {
        assert.ok(!ids.has(c.id), `Duplicate cypher id: ${c.id}`);
        ids.add(c.id);
        assert.ok(c.name.length > 0, `Cypher missing name: ${c.id}`);
        assert.ok(c.effect.length > 0, `Cypher missing effect: ${c.name}`);
        assert.ok(!/<\/?[a-z]+[^>]*>/i.test(c.effect), `${c.name} has leftover HTML`);
      }
    }
  });

  it('converts 2026 and legacy cyphers cleanly to CypherItem with genre forms', () => {
    const adhesion = crdPack.cyphers.find((c) => c.name === 'Adhesion Bomb')!;
    assert.ok(adhesion);
    assert.equal(pickCypherFormForGenre(adhesion, 'fantasy'), 'scroll of web');
    assert.equal(pickCypherFormForGenre(adhesion, 'space_opera'), 'restraint grenade');

    const item2026 = catalogCypherToCypherItem(adhesion, { genre: 'fantasy' });
    assert.equal(item2026.name, 'Adhesion Bomb');
    assert.equal(item2026.kind, 'manifest');
    assert.equal(item2026.powerTier, 'Med');
    assert.equal(item2026.form, 'scroll of web');
    assert.equal(item2026.sourcePack, 'crd_2026');

    const damageBoost = crdPack.cyphers.find((c) => c.name === 'Damage Boost')!;
    const boostItem = catalogCypherToCypherItem(damageBoost);
    assert.equal(boostItem.isPowerBoost, true);
    assert.equal(formatCypherCategoryLabel(damageBoost.category), 'Power Boost');

    const legacy = csrdPack.cyphers.find((c) => c.name === 'Age Taker')!;
    assert.ok(legacy);
    const legacyItem = catalogCypherToCypherItem(legacy, { rollLevel: true });
    assert.equal(legacyItem.sourcePack, 'csrd_2015');
    assert.equal(legacyItem.isFantastic, true);
    assert.ok(legacyItem.level >= 5 && legacyItem.level <= 10);

    assert.equal(rollCypherLevelFormula('10'), 10);
    const rolled = rollCypherLevelFormula('1d6 + 2');
    assert.ok(rolled >= 3 && rolled <= 8);
  });
});

describe('artifact catalog integrity & helpers', () => {
  it('contains all 213 OG-CSRD artifacts (including Well of Potential) and Fairy Tale quirk tables with clean fields', () => {
    assert.equal(artifactPack.sourcePack, 'csrd_2015');
    assert.equal(artifactPack.edition, 'og-csrd-legacy');
    assert.equal(artifactPack.artifacts.length, 213);
    assert.ok(artifactPack.artifacts.some((a) => a.name === 'Well of Potential'));

    const byGenre = new Map<string, number>();
    const ids = new Set<string>();
    for (const art of artifactPack.artifacts) {
      assert.ok(!ids.has(art.id), `Duplicate artifact id: ${art.id}`);
      ids.add(art.id);
      assert.ok(art.name.length > 0, `Artifact missing name: ${art.id}`);
      assert.ok(art.form.length > 0, `Artifact missing form: ${art.name}`);
      assert.ok(art.effect.length > 0, `Artifact missing effect: ${art.name}`);
      assert.ok(art.depletion.length > 0, `Artifact missing depletion: ${art.name}`);
      assert.ok(art.sourceRef.length > 0, `Artifact missing sourceRef: ${art.name}`);
      assert.ok(!/<\/?[a-z]+[^>]*>/i.test(art.effect), `${art.name} has leftover HTML`);
      byGenre.set(art.genrePack, (byGenre.get(art.genrePack) ?? 0) + 1);
    }

    assert.equal(byGenre.get('Fantasy'), 66);
    assert.equal(byGenre.get('Modern Fantasy'), 47);
    assert.equal(byGenre.get('Fairy Tale'), 35);
    assert.equal(byGenre.get('Weird West'), 22);
    assert.equal(byGenre.get('Post- & Pre-Apocalyptic'), 17);
    assert.equal(byGenre.get('Science Fiction'), 16);
    assert.equal(byGenre.get('Superhero'), 6);
    assert.equal(byGenre.get('Horror'), 3);

    assert.equal(artifactPack.quirks.d10.length, 10);
    assert.equal(artifactPack.quirks.d20.length, 20);

    // Cleaned source quirks
    const helm = artifactPack.artifacts.find((a) => a.name === 'Helm of Water Breathing')!;
    assert.ok(helm.depletion.includes('1–2 in 1d100'));

    const pixie = artifactPack.artifacts.find((a) => a.name === 'Pixie Dust')!;
    assert.ok(!pixie.effect.startsWith('Effect:'));

    const illuck = artifactPack.artifacts.find((a) => a.name === 'Illuck Stone')!;
    assert.equal(illuck.subcategory, 'Alien');
    assert.ok(illuck.effect.includes('Bearer rerolls 1s'));

    const steorraform = artifactPack.artifacts.find((a) => a.name === 'Steorraform')!;
    assert.equal(steorraform.notes, undefined);
  });

  it('converts catalog artifacts cleanly to ArtifactItem with rolled or default levels and quirks', () => {
    const darkestBook = artifactPack.artifacts.find((a) => a.name === 'Darkest Book')!;
    assert.equal(getDefaultArtifactLevel(darkestBook), 10);
    const fixedItem = catalogArtifactToArtifactItem(darkestBook, { rollLevel: true });
    assert.equal(fixedItem.level, 10);
    assert.equal(fixedItem.sourcePack, 'csrd_2015');
    assert.equal(fixedItem.genrePack, 'Superhero');
    assert.equal(fixedItem.depleted, false);

    const adamantine = artifactPack.artifacts.find((a) => a.name === 'Adamantine Rope')!;
    const quirk = rollArtifactQuirk(artifactPack.quirks.d10, 'd10');
    assert.ok(quirk?.startsWith('(d10 #'));
    const rolledItem = catalogArtifactToArtifactItem(adamantine, { rollLevel: true, quirk });
    assert.ok(rolledItem.level >= 5 && rolledItem.level <= 10);
    assert.equal(rolledItem.quirk, quirk);
    assert.equal(rolledItem.levelFormula, '1d6 + 4');
    assert.equal(rolledItem.genrePack, 'Fantasy');
  });

  it('handles none, automatic, and dice-based depletion strings', () => {
    const noneRes = rollArtifactDepletion('—');
    assert.equal(noneRes.parseable, false);
    assert.equal(noneRes.depleted, false);

    const autoRes = rollArtifactDepletion('Automatic');
    assert.equal(autoRes.parseable, true);
    assert.equal(autoRes.depleted, true);

    const diceRes = rollArtifactDepletion('1–2 in 1d100 (check each day)');
    assert.equal(diceRes.parseable, true);
    assert.equal(diceRes.dieLabel, 'd100');
    assert.ok(diceRes.roll >= 1 && diceRes.roll <= 100);
  });
});

describe('OG-CRD & OG-CSRD catalog sync and species audit fixes', () => {
  it('preserves string costs, variable costs, dual-pool costs, extended timings, sidebars, focus GM intrusions, and Lucky specialPool', () => {
    const divine = crdPack.abilities.find((a) => a.name === 'Divine Radiance')!;
    assert.equal(divine.cost, 1);
    assert.equal(divine.costPool, 'intellect');

    const convenient = crdPack.abilities.find((a) => a.name === 'Convenient Device')!;
    assert.equal(convenient.costLabel, 'variable');
    assert.equal(convenient.isVariableCost, true);

    const defendResp = crdPack.abilities.find((a) => a.name === 'Defend and Respond')!;
    assert.deepEqual(defendResp.costPools, ['might', 'speed']);

    const totallyChill = crdPack.abilities.find((a) => a.name === 'Totally Chill')!;
    assert.equal(totallyChill.actionType, 'passive');

    const ditch = crdPack.abilities.find((a) => a.name === 'Ditch Assumption')!;
    assert.equal(ditch.actionType, 'extended');

    assert.equal(crdPack.foci.filter((f) => (f.gmIntrusions?.length ?? 0) > 0).length, 42);
    assert.ok(crdPack.types.find((t) => t.name === 'Two-Weapon Fighter')?.startingWeaponCount === 2);

    const thinkingAhead = csrdPack.abilities.find((a) => a.name === 'Thinking Ahead')!;
    assert.equal(thinkingAhead.costLabel, 'variable');
    assert.equal(thinkingAhead.costPool, 'intellect');

    const devoted = csrdPack.abilities.find((a) => a.name === 'Devoted Defender')!;
    assert.deepEqual(devoted.costPools, ['might', 'intellect']);

    const lucky = csrdPack.descriptors.find((d) => d.name === 'Lucky')!;
    assert.deepEqual(lucky.specialPool, { name: 'Luck', max: 3 });

    // Lightning bolt prefix lookup resolves CSRD cybernetic focus abilities
    const fastChrome = findAbilityByName('⚡Fast Chrome', 'csrd_2015', crdPack, csrdPack);
    assert.ok(fastChrome);
    assert.equal(fastChrome.name, 'Fast Chrome');
  });

  it('does not insert bogus trained Attacking/Defense skills for species damage or noGmiDefense', () => {
    const fighter = crdPack.types.find((t) => t.name === 'Fighter')!;
    const strong = crdPack.descriptors.find((d) => d.name === 'Strong')!;
    const dwarf = crdPack.species.find((s) => s.name === 'Dwarf')!;
    const aarak = crdPack.species.find((s) => s.name === 'Aarak')!;
    const focus = crdPack.foci[0];

    const dwarfPc = buildCharacterFromWizard({
      name: 'Gimli',
      genre: 'fantasy',
      selectedType: fighter,
      selectedDescriptor: strong,
      selectedSpecies: dwarf,
      selectedFocus: focus,
      chosenFocusTier1Abilities: focus.tiers[0].abilities.slice(0, 2).map((a) => a.name),
      chosenTypeTier1Abilities: [],
      edgeChoiceStat: 'might',
      flexPoolAllocation: { might: 2, speed: 2, intellect: 2 },
      genreSkills: ['Athletics', 'History'],
      includeStartingGear: false,
      crdPack,
    });
    assert.ok(!dwarfPc.skills.some((s) => /attacking \(axes\)/i.test(s.name)));
    assert.ok(dwarfPc.notes?.includes('+1 damage with axes'));

    const aarakPc = buildCharacterFromWizard({
      name: 'Bird',
      genre: 'fantasy',
      selectedType: fighter,
      selectedDescriptor: strong,
      selectedSpecies: aarak,
      selectedFocus: focus,
      chosenFocusTier1Abilities: focus.tiers[0].abilities.slice(0, 2).map((a) => a.name),
      chosenTypeTier1Abilities: [],
      edgeChoiceStat: 'speed',
      flexPoolAllocation: { might: 2, speed: 2, intellect: 2 },
      genreSkills: ['Athletics', 'History'],
      includeStartingGear: false,
      crdPack,
    });
    assert.ok(!aarakPc.skills.some((s) => /no-gmi/i.test(s.name)));
    assert.ok(aarakPc.notes?.includes('Species No-GMI on 1'));
  });

  it('recovers all 1,507 CSRD abilities, fixes Gut Ripper/Open Inner Eye, cleans refs, and syncs OG-CRD reference pack', () => {
    assert.equal(csrdPack.abilities.length, 1507);
    for (const recovered of ['Expert Crafter', 'Microgravity Avoidance', 'Mind Control']) {
      assert.ok(
        csrdPack.abilities.some((a) => a.name === recovered),
        `Expected recovered CSRD ability: ${recovered}`
      );
    }

    const gutRipper = crdPack.abilities.find((a) => a.name === 'Gut Ripper')!;
    assert.equal(gutRipper.cost, 1);
    assert.equal(gutRipper.costPool, 'speed');
    assert.equal(gutRipper.gmIntrusionMax, 3);
    assert.deepEqual(gutRipper.ref, ['CCR 66']);
    const gutCharAb = catalogAbilityToCharacterAbility(gutRipper);
    assert.equal(gutCharAb.gmIntrusionMax, 3);

    const innerEye = crdPack.abilities.find((a) => a.name === 'Open Inner Eye')!;
    assert.equal(innerEye.cost, 2);
    assert.equal(innerEye.costPool, 'intellect');
    assert.equal(innerEye.minorWoundCost, 1);
    const innerCharAb = catalogAbilityToCharacterAbility(innerEye);
    assert.equal(innerCharAb.cost?.minorWoundCost, 1);

    // No trailing commas in OG-CRD ability refs
    assert.equal(
      crdPack.abilities.filter((a) => a.ref.some((r) => /,$/.test(r))).length,
      0
    );

    // OG-CRD reference pack completeness
    assert.equal(crdRefPack.genres.length, 17);
    assert.equal(crdRefPack.powerShifts.length, 12);
    assert.equal(crdRefPack.playerIntrusions.length, 12);
    assert.equal(crdRefPack.gmIntrusions.length, 7);
    assert.equal(crdRefPack.tables.length, 56);
    assert.equal(crdRefPack.glossary.length, 129);
    assert.equal(crdRefPack.differences.length, 18);
    assert.equal(crdRefPack.arcIdeas.length, 35);

    // Subgenre matching & official ability list lookup
    assert.equal(matchesGenre(['Dungeon Fantasy'], 'fantasy_dungeon'), true);
    assert.equal(matchesGenre(['Swords & Sorcery'], 'fantasy_swords_sorcery'), true);
    assert.equal(matchesGenre(['Epic Fantasy'], 'fantasy_epic'), true);

    const fantasyMid = getGenreAbilitySuggestions('fantasy_dungeon', 3, crdRefPack);
    assert.equal(fantasyMid.mid.length, 16);
    assert.equal(fantasyMid.recommendedForTier.length, 16);
    assert.ok(getGenreTierRewardNote('fantasy_epic', 3)?.includes('Mid-Tier Fantasy'));
    assert.ok(getGenreTierRewardNote('real_world', 6)?.includes('additional skill'));
    assert.ok(getGenreTierRewardNote('space_opera', 6)?.includes('High-Tier Sci-Fi'));
    assert.ok(getGenreTierRewardNote('superheroes', 1)?.includes('Origin Superhero'));
  });

  it('handles all 7 special OG-CSRD artifact depletion formats cleanly', () => {
    const gmRuled = rollArtifactDepletion(
      '— (At any time, the GM can rule that the onesie has resisted enough Intellect attacks to deplete that ability, after which it still functions as armor.)'
    );
    assert.equal(gmRuled.dieLabel, 'none');
    assert.equal(gmRuled.depleted, false);
    assert.ok(gmRuled.summary.includes('GM-ruled'));

    const condAuto = rollArtifactDepletion('Automatic (if gate is formed)');
    assert.equal(condAuto.dieLabel, 'auto');
    assert.equal(condAuto.depleted, false);
    assert.ok(condAuto.summary.includes('Conditional automatic'));

    const formula = rollArtifactDepletion('1 × task difficulty in 1d20');
    assert.equal(formula.dieLabel, 'd20');
    assert.equal(formula.depleted, false);
    assert.equal(formula.parseable, false);
    assert.ok(formula.summary.includes('1 × task difficulty'));

    const omni = rollArtifactDepletion(
      '1 in 1d6 (instead of depleting, a roll of 1 means the user experiences a GM intrusion related to the effect they created)'
    );
    assert.equal(omni.dieLabel, 'd6');
    assert.equal(omni.depleted, false);
    assert.equal(omni.parseable, true);
    assert.equal(typeof omni.gmIntrusion, 'boolean');

    const partial = rollArtifactDepletion(
      '— for the main effect, 1 in 1d10 for the secondary ability (check each use)'
    );
    assert.equal(partial.dieLabel, 'd10');
    assert.equal(partial.parseable, true);
    assert.ok(partial.summary.includes('main effect never depletes'));
  });
});

describe('2026 audit regression checks', () => {
  it('classifies trailing action timing sentences accurately across OG-CRD and OG-CSRD', () => {
    const dualWield = crdPack.abilities.find((a) => a.name === 'Dual Wield');
    assert.equal(dualWield?.actionType, 'enabler');
    const lighting = crdPack.abilities.find((a) => a.name === 'Lighting a Fire Under Them');
    assert.equal(lighting?.actionType, 'last_action');
    const compile = crdPack.abilities.find((a) => a.name === 'Compile Robotic Offense');
    assert.equal(compile?.actionType, 'enabler');
    const gather = crdPack.abilities.find((a) => a.name === 'Gather Your Strength');
    assert.equal(gather?.actionType, 'enabler');
    const colossal = crdPack.abilities.find((a) => a.name === 'Colossal');
    assert.equal(colossal?.actionType, 'enabler');

    const crdAbNames = new Set(crdPack.abilities.map((a) => a.name.toLowerCase()));
    for (const f of crdPack.foci) {
      for (const t of f.tiers) {
        for (const ab of t.abilities) {
          assert.ok(crdAbNames.has(ab.name.toLowerCase()), `Missing CRD focus ability: ${ab.name}`);
          for (const r of ab.req ?? []) {
            assert.ok(crdAbNames.has(r.toLowerCase()), `Missing CRD focus req: ${f.name} -> ${r}`);
          }
        }
      }
    }

    const csrdAbNames = new Set(csrdPack.abilities.map((a) => a.name.toLowerCase()));
    for (const f of csrdPack.foci) {
      for (const t of f.tiers) {
        for (const ab of t.abilities) {
          assert.ok(
            csrdAbNames.has(ab.name.toLowerCase()),
            `Missing CSRD focus ability: ${f.name} -> ${ab.name}`
          );
        }
      }
    }
  });

  it('tags Mutant bonus Tier 1 ability as grantedBy species (not focus)', () => {
    const mutant = crdPack.species.find((s) => s.name === 'Mutant')!;
    const pc = buildCharacterFromWizard({
      name: 'Nova',
      genre: 'superheroes',
      selectedType: crdPack.types[0],
      selectedDescriptor: crdPack.descriptors[0],
      selectedSpecies: mutant,
      mutantBonusAbility: 'Blast',
      selectedFocus: crdPack.foci[0],
      chosenFocusTier1Abilities: [],
      chosenTypeTier1Abilities: [],
      edgeChoiceStat: 'speed',
      flexPoolAllocation: { might: 2, speed: 2, intellect: 2 },
      genreSkills: ['Perception', 'Stealth'],
      includeStartingGear: false,
      crdPack,
      csrdPack,
    });
    assert.ok(pc.abilities.some((a) => a.name === 'Blast' && a.grantedBy === 'species'));
  });

  it('applies legacy CSRD descriptor skills/inabilities/notes and cleanly replaces previousDescriptor', () => {
    const clumsy = csrdPack.descriptors.find((d) => d.name === 'Clumsy')!;
    const fast = crdPack.descriptors.find((d) => d.name === 'Fast')!;
    const base = createDefaultCypherCharacter({ name: 'Swapper' });

    const withClumsy = applyDescriptorToCharacter(base, clumsy, { crdPack });
    assert.ok(withClumsy.skills.some((s) => s.level === 'inability'));
    assert.equal(withClumsy.stats.might.maxPool, 12);
    assert.equal(withClumsy.stats.speed.maxPool, 8);

    const swapped = applyDescriptorToCharacter(withClumsy, fast, {
      crdPack,
      previousDescriptor: clumsy,
    });
    assert.equal(swapped.sentence.descriptor.name, 'Fast');
    assert.equal(swapped.stats.might.maxPool, 10);
    assert.equal(swapped.stats.speed.maxPool, 12);
    assert.ok(!swapped.skills.some((s) => s.level === 'inability'));
  });

  it('reverts choice descriptor pools, 2026 skillChoices, species extraMinorWounds, and type wound bonuses cleanly (1.3)', () => {
    const gloomy = crdPack.descriptors.find((d) => d.name === 'Gloomy')!;
    const appealing = crdPack.descriptors.find((d) => d.name === 'Appealing')!;
    const base = createDefaultCypherCharacter({ name: 'CleanSwap' });

    const withGloomy = applyDescriptorToCharacter(base, gloomy, {
      chosenPoolStat: 'speed',
      chosenSkill: 'History',
      crdPack,
    });
    assert.equal(withGloomy.stats.speed.maxPool, 12);
    assert.ok(withGloomy.skills.some((s) => s.name === 'History'));
    assert.equal(withGloomy.sentence.descriptor.chosenPoolStat, 'speed');
    assert.equal(withGloomy.sentence.descriptor.chosenSkill, 'History');

    const withAppealing = applyDescriptorToCharacter(withGloomy, appealing, {
      chosenSkill: 'Charm',
      crdPack,
      previousDescriptor: gloomy,
      previousDescriptorRef: withGloomy.sentence.descriptor,
    });
    assert.equal(withAppealing.stats.speed.maxPool, 10);
    assert.equal(withAppealing.stats.intellect.maxPool, 12);
    assert.ok(!withAppealing.skills.some((s) => s.name === 'History'));
    assert.ok(withAppealing.skills.some((s) => s.name === 'Charm'));

    const orc = crdPack.species.find((s) => s.name === 'Orc')!;
    const elf = crdPack.species.find((s) => s.name === 'Elf')!;
    const asOrc = applySpeciesToCharacter(base, orc, { crdPack });
    assert.equal(asOrc.wounds.minor.max, 4);
    const reappliedOrc = applySpeciesToCharacter(asOrc, orc, {
      crdPack,
      previousSpecies: orc,
      previousSpeciesRef: asOrc.sentence.species,
    });
    assert.equal(reappliedOrc.wounds.minor.max, 4);
    const asElf = applySpeciesToCharacter(reappliedOrc, elf, {
      crdPack,
      previousSpecies: orc,
      previousSpeciesRef: reappliedOrc.sentence.species,
    });
    assert.equal(asElf.wounds.minor.max, 3);
    assert.ok(!asElf.skills.some((s) => s.name.toLowerCase().includes('intimidation')));
    assert.ok(asElf.skills.some((s) => s.name.toLowerCase().includes('stealth')));

    const warrior = crdPack.types.find((t) => t.name === 'Warrior')!;
    const wizard = crdPack.types.find((t) => t.name === 'Wizard')!;
    const withWarrior = applyTypeToCharacter(base, warrior, { crdPack, csrdPack });
    assert.equal(withWarrior.wounds.minor.max, 3 + warrior.woundsBonus.minor);
    const withWizard = applyTypeToCharacter(withWarrior, wizard, {
      previousType: warrior,
      applyStatsAndAbilities: true,
      crdPack,
      csrdPack,
    });
    assert.equal(withWizard.wounds.minor.max, 3 + wizard.woundsBonus.minor);
    assert.ok(withWizard.abilities.some((a) => a.grantedBy === 'type'));
  });

  it('fixes OG-CRD/CSRD ability timings, CSRD casing, and syncs dropped reference data (3.1–3.5)', () => {
    const expectedExtended = [
      'Always Tinkering',
      'Brew Potion',
      'Craft Device',
      'Eye for Detail',
      'Inspiring Ease',
    ];
    for (const name of expectedExtended) {
      assert.equal(crdPack.abilities.find((a) => a.name === name)?.actionType, 'extended', name);
    }
    assert.equal(
      crdPack.abilities.find((a) => a.name === 'Vindictive Performance')?.actionType,
      'action'
    );
    assert.equal(
      crdPack.abilities.find((a) => a.name === 'Grandiose Illusion')?.actionType,
      'last_action'
    );
    assert.equal(crdPack.abilities.find((a) => a.name === 'Shrink')?.actionType, 'first_action');
    assert.equal(
      csrdPack.abilities.find((a) => a.name === 'Gun Jammer')?.actionText,
      'Action or enabler'
    );

    // Zero CSRD exact-name casing misses
    const csrdNames = new Set(csrdPack.abilities.map((a) => a.name));
    for (const t of csrdPack.types) {
      for (const abs of Object.values(t.tierAbilities ?? {})) {
        for (const n of abs) assert.ok(csrdNames.has(n), `CSRD type casing miss: ${t.name} -> ${n}`);
      }
    }
    for (const fl of csrdPack.flavors) {
      for (const abs of Object.values(fl.tiers ?? {})) {
        for (const n of abs) assert.ok(csrdNames.has(n), `CSRD flavor casing miss: ${fl.name} -> ${n}`);
      }
    }
    for (const f of csrdPack.foci) {
      for (const tr of f.tiers) {
        for (const a of tr.abilities) {
          assert.ok(csrdNames.has(a.name), `CSRD focus casing miss: ${f.name} -> ${a.name}`);
          for (const alt of a.alternatives ?? []) {
            assert.ok(csrdNames.has(alt), `CSRD focus alt casing miss: ${f.name} -> ${alt}`);
          }
        }
      }
    }

    assert.equal(crdRefPack.minorEffects?.length, 5);
    assert.equal(crdRefPack.majorEffects?.length, 4);
    assert.equal(crdRefPack.specialDamage?.length, 7);
    assert.equal(crdRefPack.modifications?.length, 11);
    assert.equal(crdRefPack.resourceActivities?.length, 12);
    assert.equal(crdRefPack.characteristics?.length, 21);
    assert.equal(crdRefPack.genres.filter((g) => g.equipment?.length).length, 6);
    assert.equal(crdRefPack.genres.filter((g) => g.typeOptions?.length).length, 9);
    assert.equal(crdRefPack.genres.filter((g) => g.speciesOptions?.length).length, 3);
  });

  it('includes all 17 OG-CRD genres and parses wizard starting gear / background skill / origin ability (4.1, 4.4)', () => {
    assert.equal(GENRE_OPTIONS.length, 17);
    assert.ok(GENRE_OPTIONS.some((g) => g.id === 'real_world_espionage'));
    assert.ok(GENRE_OPTIONS.some((g) => g.id === 'science_fiction'));

    const parsed = parseStartingEquipmentToInventory([
      'broadsword',
      'chainmail',
      'shield',
      'backpack',
    ]);
    assert.equal(parsed.weapons.length, 1);
    assert.equal(parsed.weapons[0].weight, 'medium');
    assert.equal(parsed.armor.length, 1);
    assert.equal(parsed.armor[0].weight, 'medium');
    assert.equal(parsed.shields.length, 1);
    assert.equal(parsed.gear.length, 1);

    const warrior = crdPack.types.find((t) => t.name === 'Warrior')!;
    const heroOrigin =
      crdRefPack.genres.find((g) => g.id === 'superheroes')?.abilitiesOrigin[0] ?? 'Super Strength';
    const pc = buildCharacterFromWizard({
      name: 'Origin Hero',
      genre: 'superheroes',
      selectedType: warrior,
      selectedDescriptor: crdPack.descriptors[0],
      selectedFocus: crdPack.foci[0],
      chosenFocusTier1Abilities: [],
      chosenTypeTier1Abilities: [],
      edgeChoiceStat: 'might',
      flexPoolAllocation: { might: 2, speed: 2, intellect: 2 },
      genreSkills: ['Perception', 'Stealth'],
      backgroundSkillName: 'Perception',
      superheroOriginAbility: heroOrigin,
      includeStartingGear: true,
      crdPack,
      csrdPack,
    });
    assert.ok(pc.skills.some((s) => s.name === 'Perception' && s.isBackgroundSkill));
    assert.ok(pc.abilities.some((a) => a.name === heroOrigin && a.grantedBy === 'genre'));
    assert.ok(pc.inventory.weapons.length >= 1);
    assert.ok(pc.inventory.armor.length >= 1);
    assert.ok(pc.inventory.shields.length >= 1);
  });
});
