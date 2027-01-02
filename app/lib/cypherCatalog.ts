import {
  AbilityActionTiming,
  AbilityActionType,
  ArmorItem,
  ArtifactItem,
  CharacterAbility,
  CharacterOptionRef,
  CypherCharacter,
  CypherItem,
  CypherPowerTier,
  GearItem,
  GenreId,
  ProficiencyCategory,
  ShieldItem,
  SkillEntry,
  StatName,
  Tier,
  WeaponItem,
  WeaponTrait,
  WeaponWeight,
} from '../types/cypher';
import {
  ArtifactQuirkEntry,
  CatalogAbility,
  CatalogArtifact,
  CatalogCypher,
  CatalogCypherCategory,
  CatalogDescriptor,
  CatalogFlavor,
  CatalogFocus,
  CatalogSkill,
  CatalogSourcePack,
  CatalogSpecies,
  CatalogType,
  CypherCatalogPack,
  OgCrdGenreEntry,
  OgCrdReferencePack,
} from '../types/cypherCatalog';
import {
  createDefaultCypherCharacter,
  createDefaultRecoverySlots,
  makeId,
} from './cypherRules';
import { averageDiceFormula, rollDiceFormula } from './cypherShared';
import { extractAbilityMechanicsFromText } from './cypherMechanics';

// ============================================================================
// Genre Mapping Helpers
// ============================================================================

const GENRE_MATCH_KEYWORDS: Record<string, string[]> = {
  real_world: ['real world', 'historical', 'modern', 'crime', 'spy', 'any genre'],
  real_world_espionage: ['espionage', 'spy', 'real world', 'modern', 'crime', 'any genre'],
  real_world_crime_thriller: ['crime thriller', 'crime', 'real world', 'modern', 'any genre'],
  real_world_action_and_adventure: ['action and adventure', 'action', 'adventure', 'real world', 'modern', 'any genre'],
  real_world_rescue: ['rescue', 'real world', 'modern', 'any genre'],
  real_world_historical: ['historical', 'real world', 'any genre'],
  real_world_horror: ['horror', 'real world', 'modern', 'any genre'],
  real_world_magic: ['real world', 'modern', 'fantasy', 'magic', 'any genre'],
  fantasy: ['fantasy', 'dungeon fantasy', 'swords & sorcery', 'epic fantasy', 'any genre'],
  fantasy_dungeon: ['dungeon fantasy', 'fantasy', 'any genre'],
  fantasy_swords_sorcery: ['swords & sorcery', 'fantasy', 'any genre'],
  fantasy_epic: ['epic fantasy', 'fantasy', 'any genre'],
  science_fiction: ['science fiction', 'hard science fiction', 'space opera', 'sci-fi', 'any genre'],
  hard_sci_fi: ['hard science fiction', 'science fiction', 'sci-fi', 'any genre'],
  space_opera: ['space opera', 'science fiction', 'sci-fi', 'any genre'],
  postapocalypse: ['postapocalypse', 'survivor', 'any genre'],
  superheroes: ['superheroes', 'superhero', 'any genre'],
};

export function matchesGenre(
  itemGenres: string[],
  characterGenre: GenreId,
  includeLegacy = false
): boolean {
  if (itemGenres.length === 0) return true; // e.g. Human applies to all genres
  const normalized = itemGenres.map((g) => g.toLowerCase());
  if (includeLegacy && normalized.some((g) => g.includes('all genres'))) {
    return true;
  }
  const keywords = GENRE_MATCH_KEYWORDS[characterGenre] ?? [characterGenre.replace(/_/g, ' ')];
  return normalized.some((g) => keywords.some((kw) => g.includes(kw)));
}

export function formatPoolBonusSummary(desc: CatalogDescriptor): string {
  const pb = desc.poolBonus;
  if (pb.kind === 'single' && pb.stats?.[0]) {
    const label = pb.stats[0][0].toUpperCase() + pb.stats[0].slice(1);
    return `+${pb.amount ?? 2} ${label}`;
  }
  if (pb.kind === 'choice' && pb.stats && pb.stats.length > 0) {
    const labels = pb.stats.map((s) => s[0].toUpperCase() + s.slice(1));
    return `+${pb.amount ?? 2} ${labels.join(' or ')}`;
  }
  if (pb.kind === 'modifiers') {
    const parts: string[] = [];
    for (const stat of ['might', 'speed', 'intellect'] as StatName[]) {
      const val = pb.modifiers?.[stat];
      if (val) {
        const label = stat[0].toUpperCase() + stat.slice(1);
        parts.push(`${val > 0 ? '+' : ''}${val} ${label}`);
      }
    }
    if (pb.bonusChoicePoints) {
      parts.push(`+${pb.bonusChoicePoints} flex`);
    }
    return parts.length > 0 ? parts.join(', ') : 'No pool bonus';
  }
  return 'No pool bonus';
}

export function formatActionTimingLabel(timing?: AbilityActionTiming): string {
  switch (timing) {
    case 'first_action':
      return 'First Action';
    case 'action':
      return 'Action';
    case 'last_action':
      return 'Last Action';
    case 'enabler':
      return 'Enabler';
    case 'part_of_action':
      return 'Part of Action';
    case 'reaction':
      return 'Reaction';
    case 'extended':
      return 'Extended';
    case 'passive':
    default:
      return 'Passive';
  }
}

export function toLegacyActionType(timing: AbilityActionTiming): AbilityActionType {
  switch (timing) {
    case 'first_action':
    case 'action':
    case 'last_action':
      return 'action';
    case 'part_of_action':
      return 'part_of_action';
    case 'reaction':
      return 'reaction';
    case 'extended':
      return 'extended';
    case 'enabler':
    case 'passive':
    default:
      return 'enabler';
  }
}

export function formatAbilityCost(ability: CatalogAbility): string {
  const formatPool = (p: StatName) => `${p[0].toUpperCase()}${p.slice(1)}`;
  const poolLabel =
    ability.costPools && ability.costPools.length > 1
      ? ` ${ability.costPools.map(formatPool).join(' or ')}`
      : ability.costPool
        ? ` ${formatPool(ability.costPool)}`
        : '';

  if (ability.costLabel && (ability.cost === undefined || ability.cost === 0)) {
    return `${ability.costLabel}${poolLabel}`;
  }
  if (ability.cost === undefined || ability.cost === 0) {
    return 'Passive / 0';
  }
  return `${ability.cost}${ability.isVariableCost ? '+' : ''}${poolLabel}`;
}

export function getSourceBadgeLabel(sourcePack?: CatalogSourcePack): string {
  return sourcePack === 'csrd_2015' ? 'Legacy (2015–2025)' : '2026 Core';
}

// ============================================================================
// Merged Catalog Queries & Name-Collision Handling
// ============================================================================

export interface MergedEntry<T extends { name: string; sourcePack: CatalogSourcePack }> {
  item: T;
  /** True when another entry with the same name exists in the 2026 pack */
  hasNewer2026Version: boolean;
}

/**
 * Merges OG-CRD (2026) and optional OG-CSRD (2015–2025) entries.
 * Always orders 2026 entries before legacy entries when names collide,
 * and marks legacy duplicates with `hasNewer2026Version: true`.
 */
export function mergeCatalogEntries<T extends { name: string; sourcePack: CatalogSourcePack }>(
  crdItems: T[],
  csrdItems: T[],
  includeLegacy: boolean
): MergedEntry<T>[] {
  const crdNames = new Set(crdItems.map((i) => i.name.trim().toLowerCase()));
  const merged: MergedEntry<T>[] = crdItems.map((item) => ({
    item,
    hasNewer2026Version: false,
  }));

  if (includeLegacy) {
    for (const item of csrdItems) {
      merged.push({
        item,
        hasNewer2026Version: crdNames.has(item.name.trim().toLowerCase()),
      });
    }
  }

  return merged.sort((a, b) => {
    const nameCmp = a.item.name.localeCompare(b.item.name);
    if (nameCmp !== 0) return nameCmp;
    // 2026 always sorts ahead of legacy on name collision
    if (a.item.sourcePack === b.item.sourcePack) return 0;
    return a.item.sourcePack === 'crd_2026' ? -1 : 1;
  });
}

export function findAbilityByName(
  name: string,
  preferredPack: CatalogSourcePack,
  crdPack: CypherCatalogPack,
  csrdPack?: CypherCatalogPack | null
): CatalogAbility | undefined {
  const cleanName = (s: string) => s.trim().replace(/^⚡\s*/, '').toLowerCase();
  const target = cleanName(name);
  const findIn = (pack?: CypherCatalogPack | null) =>
    pack?.abilities.find((a) => cleanName(a.name) === target);

  // Also tolerate OG-CRD focus suffixes like "Wounded Fury-v1" / "Basic Necromancy-v2"
  const baseTarget = target.replace(/-v\d+$/, '');
  const findFuzzyIn = (pack?: CypherCatalogPack | null) =>
    pack?.abilities.find((a) => cleanName(a.name).replace(/-v\d+$/, '') === baseTarget);

  if (preferredPack === 'csrd_2015') {
    return findIn(csrdPack) ?? findIn(crdPack) ?? findFuzzyIn(csrdPack) ?? findFuzzyIn(crdPack);
  }
  return findIn(crdPack) ?? findIn(csrdPack) ?? findFuzzyIn(crdPack) ?? findFuzzyIn(csrdPack);
}

export function findSkillByName(
  name: string,
  crdPack?: CypherCatalogPack | null
): CatalogSkill | undefined {
  if (!crdPack) return undefined;
  const target = name.trim().toLowerCase();
  if (!target) return undefined;

  const exact = crdPack.skills.find((s) => s.name.trim().toLowerCase() === target);
  if (exact) return exact;

  // Tolerate parenthetical/colon qualifiers like "Crafting (woodworking)" or "Attacking: Swords"
  const baseTarget = target
    .replace(/\s*\([^)]*\)\s*$/, '')
    .replace(/\s*:.*$/, '')
    .trim();
  if (baseTarget && baseTarget !== target) {
    return crdPack.skills.find((s) => s.name.trim().toLowerCase() === baseTarget);
  }
  return undefined;
}

// ============================================================================
// Convert Catalog Items -> Runtime 2026 Sheet Entries
// ============================================================================

export function catalogAbilityToCharacterAbility(
  ability: CatalogAbility,
  options?: {
    tier?: Tier;
    grantedBy?: CharacterAbility['grantedBy'];
  }
): CharacterAbility {
  const altStats =
    ability.costPools && ability.costPools.length > 1 && ability.costPool
      ? ability.costPools.filter((p) => p !== ability.costPool)
      : [];
  const hasNumericCost = ability.cost !== undefined && ability.cost > 0;
  const cost =
    (hasNumericCost || ability.costLabel) && ability.costPool
      ? {
          stat: ability.costPool,
          ...(altStats.length > 0 ? { altStats } : {}),
          amount: ability.cost ?? 0,
          ...(ability.isVariableCost ? { scalable: true } : {}),
          ...(ability.costLabel ? { costLabel: ability.costLabel } : {}),
          ...(ability.minorWoundCost ? { minorWoundCost: ability.minorWoundCost } : {}),
        }
      : undefined;

  const mechanics = extractAbilityMechanicsFromText(ability.name, ability.summary, {
    cost,
  });

  return {
    id: makeId('ab'),
    name: ability.name,
    ...(options?.tier ? { tier: options.tier } : {}),
    actionType: toLegacyActionType(ability.actionType),
    actionTiming: ability.actionType,
    ...(cost ? { cost } : {}),
    ...(ability.gmIntrusionMax && ability.gmIntrusionMax > 1
      ? { gmIntrusionMax: ability.gmIntrusionMax }
      : {}),
    description: ability.summary,
    sourcePack: ability.sourcePack,
    ...(ability.rawSourceText ? { rawSourceText: ability.rawSourceText } : {}),
    ...(ability.conversionNotes && ability.conversionNotes.length > 0
      ? { conversionNotes: [...ability.conversionNotes] }
      : {}),
    ...(options?.grantedBy ? { grantedBy: options.grantedBy } : {}),
    ...(mechanics ? { mechanics } : {}),
  };
}

export function catalogSkillToSkillEntry(
  skill: CatalogSkill,
  options?: {
    level?: SkillEntry['level'];
    customName?: string;
    tierRestrictionBypassed?: boolean;
  }
): SkillEntry {
  return {
    id: makeId('sk'),
    name: options?.customName?.trim() || skill.name,
    level: options?.level ?? 'trained',
    isTierRestricted: skill.tierRestricted,
    isCombatSkill: skill.combat,
    ...(options?.tierRestrictionBypassed ? { tierRestrictionBypassed: true } : {}),
  };
}

export function isSkillNameCombatOrRestricted(
  name: string,
  crdPack: CypherCatalogPack
): { isCombat: boolean; isTierRestricted: boolean } {
  const target = name.trim().toLowerCase();
  const found = crdPack.skills.find((s) => s.name.trim().toLowerCase() === target);
  if (found) {
    return { isCombat: found.combat, isTierRestricted: found.tierRestricted };
  }
  const combatHeuristic =
    /\b(attack|attacking|defend|defending|block|dodge|gunnery|speed defense|might defense|intellect defense)\b/i.test(
      target
    );
  return { isCombat: combatHeuristic, isTierRestricted: combatHeuristic };
}

function makeGearFromText(name: string): GearItem {
  return {
    id: makeId('gear'),
    name: name.trim(),
    quantity: 1,
  };
}

function mergeProficiencies(
  existing: ProficiencyCategory[],
  toAdd: ProficiencyCategory[]
): ProficiencyCategory[] {
  return [...new Set([...existing, ...toAdd])];
}

// ============================================================================
// Apply Individual Catalog Options onto an Existing Character (for Edit Mode)
// ============================================================================

function revertPoolStat(
  stats: CypherCharacter['stats'],
  stat: StatName,
  delta: number
) {
  if (delta === 0) return;
  stats[stat].maxPool = Math.max(1, stats[stat].maxPool - delta);
  stats[stat].currentPool = Math.max(
    0,
    Math.min(stats[stat].maxPool, stats[stat].currentPool - delta)
  );
}

/**
 * Classifies starting equipment text lines (from OG-CRD Types / Foci) into
 * structured Weapons, Armor, Shields, and remaining general Gear.
 */
export function parseStartingEquipmentToInventory(rawItems: string[]): {
  weapons: WeaponItem[];
  armor: ArmorItem[];
  shields: ShieldItem[];
  gear: GearItem[];
} {
  const weapons: WeaponItem[] = [];
  const armor: ArmorItem[] = [];
  const shields: ShieldItem[] = [];
  const gear: GearItem[] = [];

  for (const raw of rawItems) {
    const name = raw.trim();
    if (!name) continue;
    const lower = name.toLowerCase();

    // Skip bundle/currency/clothing prose items
    if (
      /\b(currency|appropriate clothing|backpack|bedroll|rope|torch|rations|waterskin|tinderbox|spellbook|matchsticks|pipe|pouch|spikes|disguise kit|healer'?s kit|tool\s*kit|medkit|communicator|flashlight|binoculars|smartphone|notebook|pen|ink|book|journal|amulet|charm|talisman|holy symbol|arrows|bolts|ammunition|bullets|ammo)\b/i.test(
        lower
      ) &&
      !/\b(bow|crossbow|pistol|rifle|shotgun|gun|sword|axe|dagger|knife|spear|staff|armor|chainmail|plate|leather|shield)\b/i.test(
        lower
      )
    ) {
      gear.push(makeGearFromText(name));
      continue;
    }

    // Shields
    if (/\bshields?\b/i.test(lower) && !/\b(energy|force)\s+shield\s+generator\b/i.test(lower)) {
      shields.push({
        id: makeId('shd'),
        name,
        status: 'intact',
        wounds: { minor: 0, moderate: 0, major: 0 },
        equipped: true,
      });
      continue;
    }

    // Armor
    if (
      /\b(full plate|plate armor|heavy armor|powered armor)\b/i.test(lower)
    ) {
      armor.push({
        id: makeId('arm'),
        name,
        weight: 'heavy',
        blockModifier: 3,
        dodgePenalty: 3,
        reducesWoundSeverity: false,
        equipped: true,
      });
      continue;
    }
    if (
      /\b(chainmail|chain mail|scale mail|breastplate|medium armor|brigandine|riot armor|tactical armor|kevlar vest)\b/i.test(
        lower
      )
    ) {
      armor.push({
        id: makeId('arm'),
        name,
        weight: 'medium',
        blockModifier: 2,
        dodgePenalty: 2,
        reducesWoundSeverity: false,
        equipped: true,
      });
      continue;
    }
    if (
      /\b(leather armor|padded armor|studded leather|light armor|hide armor|bulletproof vest|armored jacket|environmental suit|space suit|vacuum suit)\b/i.test(
        lower
      )
    ) {
      armor.push({
        id: makeId('arm'),
        name,
        weight: 'light',
        blockModifier: 1,
        dodgePenalty: 1,
        reducesWoundSeverity: false,
        equipped: true,
      });
      continue;
    }

    // Weapons (Heavy / Medium / Light)
    const heavyWeaponRe =
      /\b(greatsword|greataxe|greatclub|halberd|glaive|heavy crossbow|longbow|sniper rifle|assault rifle|battle rifle|laser rifle|plasma rifle|pulse rifle|rifle|shotgun|rocket launcher|heavy weapon|chainsaw|maul|warhammer|polearm|pike)\b/i;
    const mediumWeaponRe =
      /\b(broadsword|longsword|battleaxe|battle axe|war axe|morningstar|flail|mace|rapier|scimitar|katana|saber|sabre|quarterstaff|spear|trident|javelin|crossbow|shortbow|bow|handgun|pistol|revolver|sidearm|blaster|phaser|submachine gun|smg|sawed-off|sword|axe|club|hammer|baton|nightstick)\b/i;
    const lightWeaponRe =
      /\b(dagger|knife|handaxe|hatchet|dart|sling|brass knuckles|knuckles|small handgun|derringer|pocket pistol|shuriken|whip|shiv|scalpel|stiletto|dirk|kukri|crowbar)\b/i;

    // Exclude "sawed-off shotgun" from heavy by testing medium before heavy when sawed-off is present
    let weight: WeaponWeight | null = null;
    if (/\bsawed-off\b/i.test(lower)) {
      weight = 'medium';
    } else if (heavyWeaponRe.test(lower)) {
      weight = 'heavy';
    } else if (lightWeaponRe.test(lower)) {
      weight = 'light';
    } else if (mediumWeaponRe.test(lower)) {
      weight = 'medium';
    }

    if (weight && !/\b(box of|case of|pack of|sheath|holster|belt|quiver|case)\b/i.test(lower)) {
      const traits: WeaponTrait[] = [];
      const isGun = /\b(gun|pistol|revolver|rifle|shotgun|sidearm|smg|blaster|phaser|derringer|firearm)\b/i.test(
        lower
      );
      const isRanged =
        isGun ||
        /\b(bow|crossbow|dart|sling|shuriken|rocket|launcher|spear-gun)\b/i.test(lower);
      traits.push(isRanged ? 'ranged' : 'melee');
      if (isGun) traits.push('gun');
      if (/\b(sword|axe|dagger|knife|halberd|glaive|rapier|scimitar|katana|saber|sabre|hatchet|shiv|scalpel|stiletto|dirk|kukri)\b/i.test(lower)) {
        traits.push('bladed');
      } else if (/\b(club|hammer|mace|staff|quarterstaff|morningstar|flail|baton|nightstick|knuckles|maul|crowbar)\b/i.test(lower)) {
        traits.push('bashing');
      }
      if (/\b(javelin|dagger|knife|handaxe|hatchet|dart|shuriken)\b/i.test(lower)) {
        traits.push('thrown');
      }
      weapons.push({
        id: makeId('wpn'),
        name,
        weight,
        traits,
        baseDamage: weight === 'heavy' ? 6 : weight === 'medium' ? 4 : 2,
        range: isRanged ? (weight === 'heavy' ? 'Long' : 'Short') : 'Immediate',
        equipped: true,
        quantity: 1,
      });
      continue;
    }

    gear.push(makeGearFromText(name));
  }

  return { weapons, armor, shields, gear };
}

export function applyDescriptorToCharacter(
  character: CypherCharacter,
  descriptor: CatalogDescriptor,
  options?: {
    chosenPoolStat?: StatName;
    chosenSkill?: string;
    isSecondary?: boolean;
    crdPack?: CypherCatalogPack;
    previousDescriptor?: CatalogDescriptor;
    previousDescriptorRef?: CharacterOptionRef;
  }
): CypherCharacter {
  const nextStats = {
    might: { ...character.stats.might },
    speed: { ...character.stats.speed },
    intellect: { ...character.stats.intellect },
  };

  let nextSkills = [...character.skills];
  let nextGear = [...character.inventory.gear];
  let nextRecoveryBonus = character.recoveries.bonus;

  // Revert previous descriptor's deterministic bonuses when swapping in Edit Mode
  const prevDesc = options?.previousDescriptor;
  const prevRef =
    options?.previousDescriptorRef ??
    (options?.isSecondary ? character.sentence.secondaryDescriptor : character.sentence.descriptor);
  if (prevDesc) {
    if (prevDesc.poolBonus.kind === 'single' && prevDesc.poolBonus.stats?.[0]) {
      revertPoolStat(nextStats, prevDesc.poolBonus.stats[0], prevDesc.poolBonus.amount ?? 2);
    } else if (prevDesc.poolBonus.kind === 'choice' && prevDesc.poolBonus.stats?.length) {
      const prevStat =
        prevRef?.chosenPoolStat && prevDesc.poolBonus.stats.includes(prevRef.chosenPoolStat)
          ? prevRef.chosenPoolStat
          : prevDesc.poolBonus.stats[0];
      revertPoolStat(nextStats, prevStat, prevDesc.poolBonus.amount ?? 2);
    } else if (prevDesc.poolBonus.kind === 'modifiers' && prevDesc.poolBonus.modifiers) {
      for (const stat of ['might', 'speed', 'intellect'] as StatName[]) {
        revertPoolStat(nextStats, stat, prevDesc.poolBonus.modifiers[stat] ?? 0);
      }
    }
    if (prevDesc.recoveryBonus) {
      nextRecoveryBonus = Math.max(0, nextRecoveryBonus - prevDesc.recoveryBonus);
    }
    const prevSkillNames = new Set(
      [
        ...(prevDesc.skills ?? []),
        ...(prevDesc.inabilities ?? []),
        ...(prevRef?.chosenSkill ? [prevRef.chosenSkill] : []),
      ].map((s) => s.trim().toLowerCase())
    );
    if (prevSkillNames.size > 0) {
      nextSkills = nextSkills.filter((sk) => !prevSkillNames.has(sk.name.trim().toLowerCase()));
    }
    if (prevDesc.equipment?.length) {
      const prevGearNames = new Set(prevDesc.equipment.map((g) => g.trim().toLowerCase()));
      nextGear = nextGear.filter((g) => !prevGearNames.has(g.name.trim().toLowerCase()));
    }
  }

  let appliedPoolStat: StatName | undefined;
  if (descriptor.poolBonus.kind === 'single' && descriptor.poolBonus.stats?.[0]) {
    const stat = descriptor.poolBonus.stats[0];
    const amt = descriptor.poolBonus.amount ?? 2;
    appliedPoolStat = stat;
    nextStats[stat].maxPool += amt;
    nextStats[stat].currentPool += amt;
  } else if (descriptor.poolBonus.kind === 'choice' && descriptor.poolBonus.stats?.length) {
    const stat =
      options?.chosenPoolStat && descriptor.poolBonus.stats.includes(options.chosenPoolStat)
        ? options.chosenPoolStat
        : descriptor.poolBonus.stats[0];
    const amt = descriptor.poolBonus.amount ?? 2;
    appliedPoolStat = stat;
    nextStats[stat].maxPool += amt;
    nextStats[stat].currentPool += amt;
  } else if (descriptor.poolBonus.kind === 'modifiers' && descriptor.poolBonus.modifiers) {
    for (const stat of ['might', 'speed', 'intellect'] as StatName[]) {
      const delta = descriptor.poolBonus.modifiers[stat] ?? 0;
      if (delta !== 0) {
        nextStats[stat].maxPool = Math.max(1, nextStats[stat].maxPool + delta);
        nextStats[stat].currentPool = Math.max(0, nextStats[stat].currentPool + delta);
      }
    }
  }

  const pushUniqueDescSkill = (raw: string, level: SkillEntry['level']) => {
    const trimmed = raw.trim();
    if (!trimmed) return;
    if (
      nextSkills.some(
        (s) => s.name.trim().toLowerCase() === trimmed.toLowerCase() && s.level === level
      )
    ) {
      return;
    }
    const flags = options?.crdPack
      ? isSkillNameCombatOrRestricted(trimmed, options.crdPack)
      : { isCombat: false, isTierRestricted: false };
    nextSkills.push({
      id: makeId('sk'),
      name: trimmed,
      level,
      isCombatSkill: flags.isCombat,
      isTierRestricted: flags.isTierRestricted,
    });
  };

  const appliedSkill =
    options?.chosenSkill?.trim() ||
    (descriptor.skillChoices && descriptor.skillChoices.length > 0
      ? descriptor.skillChoices[0]
      : undefined);
  if (appliedSkill) {
    pushUniqueDescSkill(appliedSkill, 'trained');
  }
  if (descriptor.skills?.length) {
    for (const s of descriptor.skills) {
      pushUniqueDescSkill(s, 'trained');
    }
  }
  if (descriptor.inabilities?.length) {
    for (const s of descriptor.inabilities) {
      pushUniqueDescSkill(s, 'inability');
    }
  }

  if (descriptor.equipment?.length) {
    const existingGear = new Set(nextGear.map((g) => g.name.trim().toLowerCase()));
    for (const eq of descriptor.equipment) {
      if (!existingGear.has(eq.trim().toLowerCase())) {
        nextGear.push(makeGearFromText(eq));
        existingGear.add(eq.trim().toLowerCase());
      }
    }
  }

  const prevNoteLines = (character.notes ?? '')
    .split('\n')
    .filter((line) => {
      if (!prevDesc) return true;
      const trimmed = line.trim();
      if (!trimmed) return true;
      if (trimmed.startsWith(`${prevDesc.name} — `)) return false;
      if (trimmed.includes(`[Converted → 2026] ${prevDesc.name} `)) return false;
      return true;
    });
  const appendUniqueNote = (line: string) => {
    if (!prevNoteLines.some((l) => l.trim() === line.trim())) {
      prevNoteLines.push(line);
    }
  };
  if (descriptor.armorBonus) {
    appendUniqueNote(
      `[Converted → 2026] ${descriptor.name} legacy +${descriptor.armorBonus} Armor → apply as +${descriptor.armorBonus} Block (Might) ease (GM override available).`
    );
  }
  if (descriptor.specialPool) {
    appendUniqueNote(
      `${descriptor.name} — ${descriptor.specialPool.name} Pool: ${descriptor.specialPool.max} pts (spend before other Pools; refreshes on recovery).`
    );
  }
  for (const tr of descriptor.traits ?? []) {
    appendUniqueNote(`${descriptor.name} — ${tr.label}: ${tr.text}`);
  }

  const ref: CharacterOptionRef = {
    id: descriptor.id,
    name: descriptor.name,
    summary: descriptor.description,
    sourcePack: descriptor.sourcePack,
    ...(descriptor.conversionNotes ? { conversionNotes: descriptor.conversionNotes } : {}),
    ...(descriptor.rawSourceText ? { rawSourceText: descriptor.rawSourceText } : {}),
    ...(appliedPoolStat ? { chosenPoolStat: appliedPoolStat } : {}),
    ...(appliedSkill ? { chosenSkill: appliedSkill } : {}),
  };

  return {
    ...character,
    stats: nextStats,
    recoveries: {
      ...character.recoveries,
      bonus: nextRecoveryBonus + (descriptor.recoveryBonus ?? 0),
    },
    sentence: {
      ...character.sentence,
      ...(options?.isSecondary ? { secondaryDescriptor: ref } : { descriptor: ref }),
    },
    skills: nextSkills,
    inventory: {
      ...character.inventory,
      gear: nextGear,
    },
    notes: prevNoteLines.filter((l) => l.trim().length > 0).join('\n'),
  };
}

export function applySpeciesToCharacter(
  character: CypherCharacter,
  species: CatalogSpecies,
  options?: {
    chosenSkill?: string;
    crdPack?: CypherCatalogPack | null;
    previousSpecies?: CatalogSpecies;
    previousSpeciesRef?: CharacterOptionRef;
  }
): CypherCharacter {
  let nextSkills = [...character.skills];
  let nextMinorMax = character.wounds.minor.max;
  const prevSp = options?.previousSpecies;
  const prevRef = options?.previousSpeciesRef ?? character.sentence.species;

  // Revert previous species' skills, extraMinorWounds, and notes cleanly
  if (prevSp) {
    const prevSkillNames = new Set<string>();
    if (prevSp.skill) {
      prevSkillNames.add(
        (prevSp.skillQualifier ? `${prevSp.skill} (${prevSp.skillQualifier})` : prevSp.skill)
          .trim()
          .toLowerCase()
      );
      prevSkillNames.add(prevSp.skill.trim().toLowerCase());
    }
    if (prevRef?.chosenSkill) {
      prevSkillNames.add(prevRef.chosenSkill.trim().toLowerCase());
    }
    for (const sc of prevSp.skillChoice ?? []) {
      prevSkillNames.add(sc.trim().toLowerCase());
    }
    if (prevSkillNames.size > 0) {
      nextSkills = nextSkills.filter(
        (sk) =>
          !(sk.tierRestrictionBypassed && prevSkillNames.has(sk.name.trim().toLowerCase())) &&
          !prevSkillNames.has(sk.name.trim().toLowerCase())
      );
    }
    if (prevSp.extraMinorWounds) {
      nextMinorMax = Math.max(3, nextMinorMax - prevSp.extraMinorWounds);
    }
  }

  const existingSkillNames = new Set(nextSkills.map((s) => s.name.trim().toLowerCase()));
  const pushUniqueSkill = (name: string) => {
    const trimmed = name.trim();
    if (!trimmed || existingSkillNames.has(trimmed.toLowerCase())) return;
    existingSkillNames.add(trimmed.toLowerCase());
    const flags = options?.crdPack
      ? isSkillNameCombatOrRestricted(trimmed, options.crdPack)
      : {
          isCombat: /\b(attack|attacking|defend|defense|block|dodge)\b/i.test(trimmed),
          isTierRestricted: /\b(attack|attacking|defend|defense|block|dodge)\b/i.test(trimmed),
        };
    nextSkills.push({
      id: makeId('sk'),
      name: trimmed,
      level: 'trained',
      isCombatSkill: flags.isCombat,
      isTierRestricted: flags.isTierRestricted,
      tierRestrictionBypassed: true,
    });
  };

  if (species.skill) {
    const label = species.skillQualifier
      ? `${species.skill} (${species.skillQualifier})`
      : species.skill;
    pushUniqueSkill(label);
  }
  const skillPick = options?.chosenSkill?.trim() || species.skillChoice?.[0];
  if (skillPick) {
    pushUniqueSkill(skillPick);
  }

  const prevNoteLines = (character.notes ?? '')
    .split('\n')
    .filter((line) => {
      if (!prevSp) return true;
      const trimmed = line.trim();
      if (!trimmed) return true;
      if (
        trimmed.startsWith(`Species damage (${prevSp.name}):`) ||
        trimmed.startsWith(`Species No-GMI on 1 (${prevSp.name}):`) ||
        trimmed.startsWith(`Species benefit (${prevSp.name}):`) ||
        (prevSp.resistance && trimmed === `Species resistance: ${prevSp.resistance}`)
      ) {
        return false;
      }
      return true;
    });
  const appendUniqueNote = (line: string) => {
    if (!prevNoteLines.some((l) => l.trim() === line.trim())) {
      prevNoteLines.push(line);
    }
  };
  if (species.damage) {
    appendUniqueNote(`Species damage (${species.name}): +1 damage with ${species.damage}`);
  }
  if (species.noGmiDefense) {
    appendUniqueNote(`Species No-GMI on 1 (${species.name}): ${species.noGmiDefense}`);
  }
  if (species.resistance) {
    appendUniqueNote(`Species resistance: ${species.resistance}`);
  }
  for (const b of species.benefits ?? []) {
    appendUniqueNote(`Species benefit (${species.name}): ${b}`);
  }

  if (species.extraMinorWounds) {
    nextMinorMax = Math.max(3 + species.extraMinorWounds, nextMinorMax + species.extraMinorWounds);
  }

  return {
    ...character,
    wounds: {
      ...character.wounds,
      minor: {
        ...character.wounds.minor,
        max: nextMinorMax,
        current: Math.min(character.wounds.minor.current, nextMinorMax),
      },
    },
    sentence: {
      ...character.sentence,
      species: {
        id: species.id,
        name: species.name,
        summary: species.summary,
        sourcePack: species.sourcePack,
        ...(skillPick ? { chosenSkill: skillPick } : {}),
      },
    },
    skills: nextSkills,
    notes: prevNoteLines.filter((l) => l.trim().length > 0).join('\n'),
  };
}

export function applyTypeToCharacter(
  character: CypherCharacter,
  type: CatalogType,
  options?: {
    previousType?: CatalogType;
    previousSpecies?: CatalogSpecies;
    chosenEdgeStat?: StatName;
    applyStatsAndAbilities?: boolean;
    crdPack?: CypherCatalogPack | null;
    csrdPack?: CypherCatalogPack | null;
  }
): CypherCharacter {
  const prevType = options?.previousType;
  const applyFull = options?.applyStatsAndAbilities ?? false;

  // 1. Wounds: revert old type bonus while keeping base 3 + species extraMinorWounds + any custom delta
  const speciesExtraMinor = options?.previousSpecies?.extraMinorWounds ?? 0;
  const baseMinor = prevType
    ? Math.max(3 + speciesExtraMinor, character.wounds.minor.max - (prevType.woundsBonus.minor || 0))
    : Math.max(3 + speciesExtraMinor, character.wounds.minor.max);
  const baseModerate = prevType
    ? Math.max(3, character.wounds.moderate.max - (prevType.woundsBonus.moderate || 0))
    : Math.max(3, character.wounds.moderate.max);

  const nextMinorMax = baseMinor + (type.woundsBonus.minor || 0);
  const nextModerateMax = baseModerate + (type.woundsBonus.moderate || 0);

  // 2. Proficiencies: remove old type-only proficiencies (never remove light_weapon or ability-granted ones)
  const newTypeProfs = new Set(type.proficiencies);
  const prevTypeOnlyProfs = prevType
    ? new Set(prevType.proficiencies.filter((p) => p !== 'light_weapon' && !newTypeProfs.has(p)))
    : new Set<ProficiencyCategory>();
  const keptProfs = character.proficiencies.filter((p) => !prevTypeOnlyProfs.has(p));
  const nextProfs = mergeProficiencies(keptProfs, type.proficiencies);

  // 3. Stats & Edge (when previousType is known and full swap is requested)
  const nextStats = {
    might: { ...character.stats.might },
    speed: { ...character.stats.speed },
    intellect: { ...character.stats.intellect },
  };
  if (applyFull && prevType) {
    const prevIsLegacy = prevType.sourcePack === 'csrd_2015';
    const nextIsLegacy = type.sourcePack === 'csrd_2015';
    for (const stat of ['might', 'speed', 'intellect'] as StatName[]) {
      const prevBase = prevIsLegacy ? prevType.basePools[stat] : 8 + prevType.basePools[stat];
      const nextBase = nextIsLegacy ? type.basePools[stat] : 8 + type.basePools[stat];
      const delta = nextBase - prevBase;
      if (delta !== 0) {
        nextStats[stat].maxPool = Math.max(1, nextStats[stat].maxPool + delta);
        nextStats[stat].currentPool = Math.max(
          0,
          Math.min(nextStats[stat].maxPool, nextStats[stat].currentPool + delta)
        );
      }
      nextStats[stat].edge = Math.max(
        0,
        nextStats[stat].edge - prevType.edge[stat] + type.edge[stat]
      );
    }
    const prevChoiceAmt = prevType.edge.choiceAmount ?? 0;
    const prevChoiceStat = character.sentence.type.chosenPoolStat;
    if (prevChoiceAmt > 0 && prevChoiceStat) {
      nextStats[prevChoiceStat].edge = Math.max(0, nextStats[prevChoiceStat].edge - prevChoiceAmt);
    }
  }
  let appliedEdgeStat: StatName | undefined;
  if (applyFull && type.edge.choiceAmount && type.edge.choiceAmount > 0) {
    const allowed = type.edge.choiceBetween ?? ['might', 'speed', 'intellect'];
    appliedEdgeStat =
      options?.chosenEdgeStat && allowed.includes(options.chosenEdgeStat)
        ? options.chosenEdgeStat
        : allowed[0];
    nextStats[appliedEdgeStat].edge += type.edge.choiceAmount;
  }

  // 4. Starting abilities (swap grantedBy === 'type' entries cleanly if requested)
  let nextAbilities = [...character.abilities];
  if (applyFull && type.progressionMode === 'auto_scale') {
    nextAbilities = nextAbilities.filter((ab) => ab.grantedBy !== 'type');
    for (const abName of type.startingAbilities) {
      const found = options?.crdPack
        ? findAbilityByName(abName, type.sourcePack, options.crdPack, options.csrdPack)
        : undefined;
      if (found) {
        nextAbilities.push(catalogAbilityToCharacterAbility(found, { tier: 1, grantedBy: 'type' }));
      } else {
        nextAbilities.push({
          id: makeId('ab'),
          name: abName,
          tier: 1,
          actionType: 'enabler',
          actionTiming: 'enabler',
          description: 'Granted by type.',
          sourcePack: type.sourcePack,
          grantedBy: 'type',
        });
      }
    }
  }

  // 5. Cypher limit: adjust by type delta when previousType known, else default to new type's limit
  const nextCypherLimit = prevType
    ? Math.max(1, character.cypherLimit - (prevType.cypherLimit || 2) + (type.cypherLimit || 2))
    : Math.max(2, type.cypherLimit || 2);

  return {
    ...character,
    stats: nextStats,
    proficiencies: nextProfs,
    cypherLimit: nextCypherLimit,
    superheroRank: type.superheroRank,
    abilities: nextAbilities,
    wounds: {
      ...character.wounds,
      minor: {
        ...character.wounds.minor,
        max: nextMinorMax,
        current: Math.min(character.wounds.minor.current, nextMinorMax),
      },
      moderate: {
        ...character.wounds.moderate,
        max: nextModerateMax,
        current: Math.min(character.wounds.moderate.current, nextModerateMax),
      },
    },
    sentence: {
      ...character.sentence,
      type: {
        id: type.id,
        name: type.name,
        summary: type.summary,
        sourcePack: type.sourcePack,
        ...(type.conversionNotes ? { conversionNotes: type.conversionNotes } : {}),
        ...(appliedEdgeStat ? { chosenPoolStat: appliedEdgeStat } : {}),
      },
    },
  };
}

// ============================================================================
// Full 2026 Character Builder (for the Creation Wizard)
// ============================================================================

export interface WizardBuildInput {
  name: string;
  playerName?: string;
  genre: GenreId;
  selectedType: CatalogType;
  selectedFlavor?: CatalogFlavor;
  selectedDescriptor: CatalogDescriptor;
  descriptorPoolChoice?: StatName;
  descriptorSkillChoice?: string;
  selectedSpecies?: CatalogSpecies;
  speciesSkillChoice?: string;
  /** Mutant species lets you choose any Tier 1 ability from any focus as your mutation */
  mutantBonusAbility?: string;
  /** Human species lets you choose a second descriptor */
  secondaryDescriptor?: CatalogDescriptor;
  secondaryDescriptorPoolChoice?: StatName;
  secondaryDescriptorSkillChoice?: string;
  selectedFocus: CatalogFocus;
  /** For OG-CRD tree foci, player picks 2 Tier 1 abilities; for legacy, auto-granted */
  chosenFocusTier1Abilities: string[];
  /** For OG-CSRD core types, player picks 4 Tier 1 abilities (optionally including Flavor swaps) */
  chosenTypeTier1Abilities: string[];
  /** Edge stat choice (e.g. +1 Edge in chosen stat) */
  edgeChoiceStat: StatName;
  /** Allocation of the 6 flex pool points (+ descriptor bonusChoicePoints if any) */
  flexPoolAllocation: Record<StatName, number>;
  /** 2 genre skills chosen as part of 2026 Core Character */
  genreSkills: string[];
  /** Optional 3rd genre skill traded for an inability */
  bonusGenreSkill?: string;
  inabilitySkill?: string;
  /** Optional OG-CRD 2026 Core Character background skill name */
  backgroundSkillName?: string;
  /** Optional Superheroes Tier 1 Origin ability */
  superheroOriginAbility?: string;
  background?: string;
  includeStartingGear: boolean;
  /** When true (default), parses recognizable weapons/armor/shields into structured inventory slots. */
  parseStructuredEquipment?: boolean;
  crdPack: CypherCatalogPack;
  csrdPack?: CypherCatalogPack | null;
}

export function buildCharacterFromWizard(input: WizardBuildInput): CypherCharacter {
  const isLegacyType = input.selectedType.sourcePack === 'csrd_2015';

  // 1. Base Pools:
  //    - OG-CRD (2026): 8/8/8 core character + Type bonus + flex points (6)
  //    - OG-CSRD (2015–2025): Core Type starting pools (e.g. Warrior 10/10/8) + flex points (6)
  const mightBase = isLegacyType
    ? input.selectedType.basePools.might
    : 8 + input.selectedType.basePools.might;
  const speedBase = isLegacyType
    ? input.selectedType.basePools.speed
    : 8 + input.selectedType.basePools.speed;
  const intellectBase = isLegacyType
    ? input.selectedType.basePools.intellect
    : 8 + input.selectedType.basePools.intellect;

  const stats = {
    might: {
      maxPool: mightBase + (input.flexPoolAllocation.might || 0),
      currentPool: mightBase + (input.flexPoolAllocation.might || 0),
      edge: input.selectedType.edge.might,
    },
    speed: {
      maxPool: speedBase + (input.flexPoolAllocation.speed || 0),
      currentPool: speedBase + (input.flexPoolAllocation.speed || 0),
      edge: input.selectedType.edge.speed,
    },
    intellect: {
      maxPool: intellectBase + (input.flexPoolAllocation.intellect || 0),
      currentPool: intellectBase + (input.flexPoolAllocation.intellect || 0),
      edge: input.selectedType.edge.intellect,
    },
  };

  const edgeChoiceApplied =
    input.selectedType.edge.choiceAmount && input.selectedType.edge.choiceAmount > 0
      ? (input.selectedType.edge.choiceBetween ?? ['might', 'speed', 'intellect']).includes(
          input.edgeChoiceStat
        )
        ? input.edgeChoiceStat
        : (input.selectedType.edge.choiceBetween ?? ['might', 'speed', 'intellect'])[0]
      : undefined;
  if (edgeChoiceApplied && input.selectedType.edge.choiceAmount) {
    stats[edgeChoiceApplied].edge += input.selectedType.edge.choiceAmount;
  }

  // Apply Descriptor pool bonuses (primary & optional secondary for Human)
  const applyDescPool = (
    desc: CatalogDescriptor,
    choiceStat?: StatName
  ): StatName | undefined => {
    if (desc.poolBonus.kind === 'single' && desc.poolBonus.stats?.[0]) {
      const s = desc.poolBonus.stats[0];
      const amt = desc.poolBonus.amount ?? 2;
      stats[s].maxPool += amt;
      stats[s].currentPool += amt;
      return s;
    } else if (desc.poolBonus.kind === 'choice' && desc.poolBonus.stats?.length) {
      const s =
        choiceStat && desc.poolBonus.stats.includes(choiceStat)
          ? choiceStat
          : desc.poolBonus.stats[0];
      const amt = desc.poolBonus.amount ?? 2;
      stats[s].maxPool += amt;
      stats[s].currentPool += amt;
      return s;
    } else if (desc.poolBonus.kind === 'modifiers' && desc.poolBonus.modifiers) {
      for (const s of ['might', 'speed', 'intellect'] as StatName[]) {
        const delta = desc.poolBonus.modifiers[s] ?? 0;
        if (delta !== 0) {
          stats[s].maxPool = Math.max(1, stats[s].maxPool + delta);
          stats[s].currentPool = Math.max(0, stats[s].currentPool + delta);
        }
      }
    }
    return undefined;
  };

  const primaryDescPoolStat = applyDescPool(input.selectedDescriptor, input.descriptorPoolChoice);
  const secondaryDescPoolStat = input.secondaryDescriptor
    ? applyDescPool(input.secondaryDescriptor, input.secondaryDescriptorPoolChoice)
    : undefined;

  // 2. Wounds (always 2026 rules: base 3/3/3 + Type bonus + Species extra minor)
  const minorMax =
    3 +
    (input.selectedType.woundsBonus.minor || 0) +
    (input.selectedSpecies?.extraMinorWounds || 0);
  const moderateMax = 3 + (input.selectedType.woundsBonus.moderate || 0);
  const majorMax = 3;

  // 3. Proficiencies
  const proficiencies = mergeProficiencies(['light_weapon'], input.selectedType.proficiencies);

  // 4. Skills
  const skills: SkillEntry[] = [];
  const bgSkillTarget = input.backgroundSkillName?.trim().toLowerCase() ?? '';
  let bgSkillMarked = false;
  const addSkill = (
    name: string,
    level: SkillEntry['level'] = 'trained',
    bypassed = false
  ) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    const flags = isSkillNameCombatOrRestricted(trimmed, input.crdPack);
    const isBg =
      !bgSkillMarked &&
      level !== 'inability' &&
      bgSkillTarget.length > 0 &&
      trimmed.toLowerCase() === bgSkillTarget;
    if (isBg) bgSkillMarked = true;
    skills.push({
      id: makeId('sk'),
      name: trimmed,
      level,
      isCombatSkill: flags.isCombat,
      isTierRestricted: flags.isTierRestricted,
      ...(bypassed ? { tierRestrictionBypassed: true } : {}),
      ...(isBg ? { isBackgroundSkill: true } : {}),
    });
  };

  for (const gs of input.genreSkills) {
    if (gs.trim()) addSkill(gs, 'trained');
  }
  if (input.bonusGenreSkill?.trim() && input.inabilitySkill?.trim()) {
    addSkill(input.bonusGenreSkill, 'trained');
    addSkill(input.inabilitySkill, 'inability');
  }
  if (input.descriptorSkillChoice?.trim()) {
    addSkill(input.descriptorSkillChoice, 'trained');
  }
  if (input.secondaryDescriptorSkillChoice?.trim()) {
    addSkill(input.secondaryDescriptorSkillChoice, 'trained');
  }
  if (input.selectedSpecies?.skill) {
    const label = input.selectedSpecies.skillQualifier
      ? `${input.selectedSpecies.skill} (${input.selectedSpecies.skillQualifier})`
      : input.selectedSpecies.skill;
    addSkill(label, 'trained', true);
  }
  if (input.speciesSkillChoice?.trim()) {
    addSkill(input.speciesSkillChoice, 'trained', true);
  }
  if (input.selectedDescriptor.skills?.length) {
    for (const s of input.selectedDescriptor.skills) {
      addSkill(s, 'trained');
    }
  }
  if (input.selectedDescriptor.inabilities?.length) {
    for (const s of input.selectedDescriptor.inabilities) {
      addSkill(s, 'inability');
    }
  }
  if (input.secondaryDescriptor?.skills?.length) {
    for (const s of input.secondaryDescriptor.skills) {
      addSkill(s, 'trained');
    }
  }
  if (input.secondaryDescriptor?.inabilities?.length) {
    for (const s of input.secondaryDescriptor.inabilities) {
      addSkill(s, 'inability');
    }
  }

  // 5. Abilities
  const abilities: CharacterAbility[] = [];
  const addAbilityByName = (
    abName: string,
    preferredPack: CatalogSourcePack,
    grantedBy: CharacterAbility['grantedBy']
  ) => {
    const found = findAbilityByName(abName, preferredPack, input.crdPack, input.csrdPack);
    if (found) {
      abilities.push(catalogAbilityToCharacterAbility(found, { tier: 1, grantedBy }));
    } else {
      abilities.push({
        id: makeId('ab'),
        name: abName,
        tier: 1,
        actionType: 'enabler',
        actionTiming: 'enabler',
        description: `Granted by ${grantedBy}.`,
        sourcePack: preferredPack,
        grantedBy,
      });
    }
  };

  if (input.selectedType.progressionMode === 'auto_scale') {
    for (const abName of input.selectedType.startingAbilities) {
      addAbilityByName(abName, input.selectedType.sourcePack, 'type');
    }
  } else {
    for (const abName of input.chosenTypeTier1Abilities) {
      const fromFlavor =
        input.selectedFlavor?.tiers[1]?.some(
          (f) => f.trim().toLowerCase() === abName.trim().toLowerCase()
        ) ?? false;
      addAbilityByName(
        abName,
        fromFlavor ? 'csrd_2015' : input.selectedType.sourcePack,
        fromFlavor ? 'flavor' : 'type'
      );
    }
  }

  const focusTier1Names =
    input.selectedFocus.progressionMode === 'linear_grant'
      ? (input.selectedFocus.tiers.find((t) => t.tier === 1)?.abilities.map((a) => a.name) ?? [])
      : input.chosenFocusTier1Abilities;

  for (const abName of focusTier1Names) {
    addAbilityByName(abName, input.selectedFocus.sourcePack, 'focus');
  }
  if (
    input.selectedSpecies?.name.toLowerCase() === 'mutant' &&
    input.mutantBonusAbility?.trim()
  ) {
    addAbilityByName(input.mutantBonusAbility.trim(), 'crd_2026', 'species');
  }
  if (input.genre === 'superheroes' && input.superheroOriginAbility?.trim()) {
    addAbilityByName(input.superheroOriginAbility.trim(), 'crd_2026', 'genre');
  }

  // 6. Equipment (optionally parse weapons/armor/shields into structured inventory slots)
  const rawEquipment: string[] = [];
  if (input.includeStartingGear) {
    rawEquipment.push(...input.selectedType.equipment);
    rawEquipment.push(...input.selectedFocus.equipment);
    if (input.selectedDescriptor.equipment) {
      rawEquipment.push(...input.selectedDescriptor.equipment);
    }
    if (input.secondaryDescriptor?.equipment) {
      rawEquipment.push(...input.secondaryDescriptor.equipment);
    }
  }
  const parsedInv =
    input.parseStructuredEquipment !== false
      ? parseStartingEquipmentToInventory(rawEquipment)
      : { weapons: [], armor: [], shields: [], gear: rawEquipment.map(makeGearFromText) };

  // 7. Recovery bonus (e.g. legacy Tough / Naive)
  const recoveryBonus =
    (input.selectedDescriptor.recoveryBonus ?? 0) +
    (input.secondaryDescriptor?.recoveryBonus ?? 0);

  // 8. Notes capturing species damage/no-GMI/resistance / legacy traits / armor bonus conversion
  const noteParts: string[] = [];
  if (input.selectedSpecies?.damage) {
    noteParts.push(
      `Species damage (${input.selectedSpecies.name}): +1 damage with ${input.selectedSpecies.damage}`
    );
  }
  if (input.selectedSpecies?.noGmiDefense) {
    noteParts.push(
      `Species No-GMI on 1 (${input.selectedSpecies.name}): ${input.selectedSpecies.noGmiDefense}`
    );
  }
  if (input.selectedSpecies?.resistance) {
    noteParts.push(`Species resistance: ${input.selectedSpecies.resistance}`);
  }
  for (const b of input.selectedSpecies?.benefits ?? []) {
    noteParts.push(`Species benefit (${input.selectedSpecies?.name}): ${b}`);
  }
  if (input.selectedDescriptor.armorBonus) {
    noteParts.push(
      `[Converted → 2026] ${input.selectedDescriptor.name} legacy +${input.selectedDescriptor.armorBonus} Armor → apply as +${input.selectedDescriptor.armorBonus} Block (Might) ease (GM override available).`
    );
  }
  if (input.secondaryDescriptor?.armorBonus) {
    noteParts.push(
      `[Converted → 2026] ${input.secondaryDescriptor.name} legacy +${input.secondaryDescriptor.armorBonus} Armor → apply as +${input.secondaryDescriptor.armorBonus} Block (Might) ease (GM override available).`
    );
  }
  if (input.selectedDescriptor.specialPool) {
    noteParts.push(
      `${input.selectedDescriptor.name} — ${input.selectedDescriptor.specialPool.name} Pool: ${input.selectedDescriptor.specialPool.max} pts (spend before other Pools; refreshes on recovery).`
    );
  }
  if (input.secondaryDescriptor?.specialPool) {
    noteParts.push(
      `${input.secondaryDescriptor.name} — ${input.secondaryDescriptor.specialPool.name} Pool: ${input.secondaryDescriptor.specialPool.max} pts (spend before other Pools; refreshes on recovery).`
    );
  }
  for (const tr of input.selectedDescriptor.traits ?? []) {
    noteParts.push(`${input.selectedDescriptor.name} — ${tr.label}: ${tr.text}`);
  }
  if (input.secondaryDescriptor?.traits?.length) {
    for (const tr of input.secondaryDescriptor.traits) {
      noteParts.push(`${input.secondaryDescriptor.name} — ${tr.label}: ${tr.text}`);
    }
  }
  if (input.selectedType.customWeapons?.length) {
    noteParts.push(`Freely use weapon group: ${input.selectedType.customWeapons.join(', ')}`);
  }

  const char = createDefaultCypherCharacter({
    name: input.name.trim() || 'Unnamed Hero',
    playerName: input.playerName?.trim() ?? '',
    genre: input.genre,
    ...(input.selectedType.superheroRank
      ? { superheroRank: input.selectedType.superheroRank }
      : {}),
    tier: 1,
    stats,
    maxEffort: 1,
    wounds: {
      minor: { current: 0, max: minorMax },
      moderate: { current: 0, max: moderateMax },
      major: { current: 0, max: majorMax },
    },
    recoveries: {
      bonus: recoveryBonus,
      slots: createDefaultRecoverySlots(),
    },
    proficiencies,
    skills,
    abilities,
    cypherLimit: input.selectedType.cypherLimit || 2,
    inventory: {
      weapons: parsedInv.weapons,
      armor: parsedInv.armor,
      shields: parsedInv.shields,
      gear: parsedInv.gear,
      currency: { unitName: 'Currency', amount: 0 },
    },
    background: input.background?.trim() ?? '',
    notes: noteParts.join('\n'),
    sentence: {
      descriptor: {
        id: input.selectedDescriptor.id,
        name: input.selectedDescriptor.name,
        summary: input.selectedDescriptor.description,
        sourcePack: input.selectedDescriptor.sourcePack,
        ...(input.selectedDescriptor.conversionNotes
          ? { conversionNotes: input.selectedDescriptor.conversionNotes }
          : {}),
        ...(input.selectedDescriptor.rawSourceText
          ? { rawSourceText: input.selectedDescriptor.rawSourceText }
          : {}),
        ...(primaryDescPoolStat ? { chosenPoolStat: primaryDescPoolStat } : {}),
        ...(input.descriptorSkillChoice?.trim()
          ? { chosenSkill: input.descriptorSkillChoice.trim() }
          : {}),
      },
      ...(input.secondaryDescriptor
        ? {
            secondaryDescriptor: {
              id: input.secondaryDescriptor.id,
              name: input.secondaryDescriptor.name,
              summary: input.secondaryDescriptor.description,
              sourcePack: input.secondaryDescriptor.sourcePack,
              ...(input.secondaryDescriptor.conversionNotes
                ? { conversionNotes: input.secondaryDescriptor.conversionNotes }
                : {}),
              ...(secondaryDescPoolStat ? { chosenPoolStat: secondaryDescPoolStat } : {}),
              ...(input.secondaryDescriptorSkillChoice?.trim()
                ? { chosenSkill: input.secondaryDescriptorSkillChoice.trim() }
                : {}),
            },
          }
        : {}),
      ...(input.selectedSpecies
        ? {
            species: {
              id: input.selectedSpecies.id,
              name: input.selectedSpecies.name,
              summary: input.selectedSpecies.summary,
              sourcePack: input.selectedSpecies.sourcePack,
              ...(input.speciesSkillChoice?.trim()
                ? { chosenSkill: input.speciesSkillChoice.trim() }
                : {}),
            },
          }
        : {}),
      type: {
        id: input.selectedType.id,
        name: input.selectedType.name,
        summary: input.selectedType.summary,
        sourcePack: input.selectedType.sourcePack,
        ...(input.selectedType.conversionNotes
          ? { conversionNotes: input.selectedType.conversionNotes }
          : {}),
        ...(edgeChoiceApplied ? { chosenPoolStat: edgeChoiceApplied } : {}),
      },
      ...(input.selectedFlavor
        ? {
            flavor: {
              id: input.selectedFlavor.id,
              name: input.selectedFlavor.name,
              summary: input.selectedFlavor.summary,
              sourcePack: input.selectedFlavor.sourcePack,
            },
          }
        : {}),
      focus: {
        id: input.selectedFocus.id,
        name: input.selectedFocus.name,
        summary: input.selectedFocus.summary,
        sourcePack: input.selectedFocus.sourcePack,
        chosenNodeIds: focusTier1Names,
        ...(input.selectedFocus.conversionNotes
          ? { conversionNotes: input.selectedFocus.conversionNotes }
          : {}),
      },
    },
  });

  return char;
}

export function collectCharacterConversionNotes(char: CypherCharacter): string[] {
  const notes = new Set<string>();
  const refs = [
    char.sentence.descriptor,
    char.sentence.secondaryDescriptor,
    char.sentence.species,
    char.sentence.type,
    char.sentence.flavor,
    char.sentence.focus,
  ];
  for (const r of refs) {
    for (const n of r?.conversionNotes ?? []) {
      notes.add(`${r?.name}: ${n}`);
    }
  }
  for (const ab of char.abilities) {
    for (const n of ab.conversionNotes ?? []) {
      notes.add(`${ab.name}: ${n}`);
    }
  }
  return [...notes];
}

// ============================================================================
// Cypher Catalog Helpers (OG-CRD 2026 + OG-CSRD Legacy)
// ============================================================================

const POWER_TIER_DEFAULT_LEVEL: Record<CypherPowerTier, number> = {
  Low: 2,
  Med: 4,
  Adv: 5,
  High: 7,
  Ultra: 9,
};

export function rollCypherLevelFormula(formula?: string): number {
  return rollDiceFormula(formula);
}

export function getDefaultCypherLevel(
  cypher: CatalogCypher,
  selectedTier?: CypherPowerTier
): number {
  const tier = selectedTier ?? cypher.powerTiers?.[0];
  if (tier) return POWER_TIER_DEFAULT_LEVEL[tier] ?? 1;
  return cypher.levelFormula ? averageDiceFormula(cypher.levelFormula) : 1;
}

export function pickCypherFormForGenre(
  cypher: CatalogCypher,
  genre?: GenreId
): string | undefined {
  if (cypher.genreForms && Object.keys(cypher.genreForms).length > 0) {
    if (genre === 'fantasy' && cypher.genreForms['Fantasy']) {
      return cypher.genreForms['Fantasy'];
    }
    if (
      (genre === 'hard_sci_fi' || genre === 'space_opera' || genre === 'postapocalypse') &&
      cypher.genreForms['Science Fiction']
    ) {
      return cypher.genreForms['Science Fiction'];
    }
    const firstKey = Object.keys(cypher.genreForms)[0];
    if (firstKey) return cypher.genreForms[firstKey];
  }
  return cypher.defaultForm;
}

export function formatCypherCategoryLabel(category: CatalogCypherCategory[]): string {
  return category
    .map((c) => {
      if (c === 'power-boost') return 'Power Boost';
      return c[0].toUpperCase() + c.slice(1);
    })
    .join(', ');
}

export function catalogCypherToCypherItem(
  cypher: CatalogCypher,
  options?: {
    level?: number;
    powerTier?: CypherPowerTier;
    genre?: GenreId;
    form?: string;
    rollLevel?: boolean;
  }
): CypherItem {
  const isManifest = cypher.category.includes('manifest');
  const isPowerBoost = cypher.category.includes('power-boost');
  const isFantastic = cypher.category.includes('fantastic');
  const powerTier = options?.powerTier ?? cypher.powerTiers?.[0];
  const level =
    options?.level ??
    (options?.rollLevel && cypher.levelFormula
      ? rollCypherLevelFormula(cypher.levelFormula)
      : getDefaultCypherLevel(cypher, powerTier));
  const form = options?.form ?? pickCypherFormForGenre(cypher, options?.genre);

  return {
    id: makeId('cyp'),
    name: cypher.name,
    kind: isManifest ? 'manifest' : 'subtle',
    level,
    ...(isFantastic ? { isFantastic: true } : {}),
    ...(isPowerBoost ? { isPowerBoost: true } : {}),
    ...(powerTier ? { powerTier } : {}),
    ...(cypher.levelFormula ? { levelFormula: cypher.levelFormula } : {}),
    ...(cypher.genrePack ? { genrePack: cypher.genrePack } : {}),
    sourcePack: cypher.sourcePack,
    ...(cypher.nonstandard ? { nonstandard: true } : {}),
    ...(form ? { form } : {}),
    effect: cypher.effect,
    ...(cypher.explanation ? { explanation: cypher.explanation } : {}),
    ...(cypher.notes ? { notes: cypher.notes } : {}),
    ...(cypher.sourceRef ? { sourceRef: cypher.sourceRef } : {}),
  };
}

// ============================================================================
// Artifact Catalog Helpers (OG-CSRD 2015–2025 Legacy)
// ============================================================================

export function getDefaultArtifactLevel(artifact: CatalogArtifact): number {
  return averageDiceFormula(artifact.levelFormula);
}

export function rollArtifactQuirk(
  entries: ArtifactQuirkEntry[],
  dieLabel: 'd10' | 'd20'
): string | undefined {
  if (entries.length === 0) return undefined;
  const idx = Math.floor(Math.random() * entries.length);
  const picked = entries[idx];
  return `(${dieLabel} #${picked.roll}) ${picked.text}`;
}

export function catalogArtifactToArtifactItem(
  artifact: CatalogArtifact,
  options?: {
    level?: number;
    rollLevel?: boolean;
    quirk?: string;
  }
): ArtifactItem {
  const level =
    options?.level ??
    (options?.rollLevel
      ? rollCypherLevelFormula(artifact.levelFormula)
      : getDefaultArtifactLevel(artifact));

  return {
    id: makeId('art'),
    name: artifact.name,
    level,
    depletion: artifact.depletion,
    form: artifact.form,
    effect: artifact.effect,
    depleted: false,
    ...(artifact.levelFormula ? { levelFormula: artifact.levelFormula } : {}),
    ...(artifact.genrePack ? { genrePack: artifact.genrePack } : {}),
    ...(artifact.subcategory ? { subcategory: artifact.subcategory } : {}),
    sourcePack: artifact.sourcePack,
    ...(artifact.notes ? { notes: artifact.notes } : {}),
    ...(artifact.sourceRef ? { sourceRef: artifact.sourceRef } : {}),
    ...(options?.quirk ? { quirk: options.quirk } : {}),
  };
}

// ============================================================================
// OG-CRD (2026) Genre Reference & Tier 1/3/6 Reward Helpers
// ============================================================================

const GENRE_ID_TO_CRD_REF_KEY: Record<string, string> = {
  real_world: 'real_world',
  real_world_espionage: 'real_world_espionage',
  real_world_crime_thriller: 'real_world_crime_thriller',
  real_world_action_and_adventure: 'real_world_action_and_adventure',
  real_world_rescue: 'real_world_rescue',
  real_world_historical: 'real_world_historical',
  real_world_horror: 'real_world_horror',
  real_world_magic: 'real_world_and_there_s_magic',
  fantasy: 'fantasy',
  fantasy_dungeon: 'fantasy',
  fantasy_swords_sorcery: 'fantasy',
  fantasy_epic: 'fantasy',
  science_fiction: 'science_fiction',
  hard_sci_fi: 'science_fiction',
  space_opera: 'science_fiction',
  postapocalypse: 'science_fiction',
  superheroes: 'superheroes',
};

export function getGenreReferenceEntry(
  genre: GenreId,
  refPack?: OgCrdReferencePack | null
): OgCrdGenreEntry | undefined {
  if (!refPack) return undefined;
  const exact = refPack.genres.find((g) => g.id === genre);
  if (exact) return exact;
  const mappedId = GENRE_ID_TO_CRD_REF_KEY[genre];
  if (mappedId) {
    return refPack.genres.find((g) => g.id === mappedId);
  }
  return undefined;
}

export interface GenreAbilitySuggestions {
  origin: string[];
  mid: string[];
  high: string[];
  /** Recommended official list for the character's current tier. */
  recommendedForTier: string[];
  recommendedLabel: string;
}

export function getGenreAbilitySuggestions(
  genre: GenreId,
  tier: Tier,
  refPack?: OgCrdReferencePack | null
): GenreAbilitySuggestions {
  const entry = getGenreReferenceEntry(genre, refPack);
  const origin = entry?.abilitiesOrigin ?? [];
  const mid = entry?.abilitiesMid ?? [];
  const high = entry?.abilitiesHigh ?? [];

  if (tier >= 6 && high.length > 0) {
    return {
      origin,
      mid,
      high,
      recommendedForTier: high,
      recommendedLabel: `High-Tier ${entry?.subgenre ?? entry?.genre ?? ''} Abilities`,
    };
  }
  if (tier >= 3 && mid.length > 0) {
    return {
      origin,
      mid,
      high,
      recommendedForTier: mid,
      recommendedLabel: `Mid-Tier ${entry?.subgenre ?? entry?.genre ?? ''} Abilities`,
    };
  }
  if (origin.length > 0) {
    return {
      origin,
      mid,
      high,
      recommendedForTier: origin,
      recommendedLabel: `Origin ${entry?.genre ?? ''} Abilities`,
    };
  }
  return {
    origin,
    mid,
    high,
    recommendedForTier: [...mid, ...high],
    recommendedLabel: 'Genre Abilities',
  };
}

export function getGenreTierRewardNote(genre: GenreId, targetTier: Tier): string | null {
  if (
    (genre === 'real_world' ||
      genre === 'real_world_espionage' ||
      genre === 'real_world_crime_thriller' ||
      genre === 'real_world_action_and_adventure' ||
      genre === 'real_world_rescue' ||
      genre === 'real_world_historical' ||
      genre === 'real_world_horror') &&
    (targetTier === 3 || targetTier === 6)
  ) {
    return `Real World (Tier ${targetTier}): OG-CRD grants training in an additional skill.`;
  }
  if (genre === 'real_world_magic') {
    if (targetTier === 3) {
      return "Real World …and there's Magic (Tier 3): GM may grant a Mid-Tier magic ability.";
    }
    if (targetTier === 6) {
      return "Real World …and there's Magic (Tier 6): GM may grant a High-Tier magic ability.";
    }
  }
  if (genre.startsWith('fantasy')) {
    if (targetTier === 3) {
      return 'Fantasy (Tier 3): OG-CRD grants 1 Mid-Tier Fantasy ability.';
    }
    if (targetTier === 6) {
      return 'Fantasy (Tier 6): OG-CRD grants 1 High-Tier Fantasy ability (and you may swap your Tier 3 Mid-Tier pick).';
    }
  }
  if (
    genre === 'science_fiction' ||
    genre === 'hard_sci_fi' ||
    genre === 'space_opera' ||
    genre === 'postapocalypse'
  ) {
    if (targetTier === 3) {
      return 'Science Fiction (Tier 3): OG-CRD grants 1 Mid-Tier Sci-Fi ability.';
    }
    if (targetTier === 6) {
      return 'Science Fiction (Tier 6): OG-CRD grants 1 High-Tier Sci-Fi ability (and you may swap your Tier 3 Mid-Tier pick).';
    }
  }
  if (genre === 'superheroes' && targetTier === 1) {
    return 'Superheroes (Tier 1): OG-CRD grants 1 Origin Superhero ability plus Power Shifts for your Rank.';
  }
  return null;
}
