import {
  AbilityActionTiming,
  AbilityActionType,
  ArtifactItem,
  CharacterAbility,
  CypherCharacter,
  CypherItem,
  CypherPowerTier,
  GearItem,
  GenreId,
  ProficiencyCategory,
  SkillEntry,
  StatName,
  Tier,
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
import { createDefaultCypherCharacter, makeId } from './cypherRules';
import { extractAbilityMechanicsFromText } from './sheetModifiers';

// ============================================================================
// Genre Mapping Helpers
// ============================================================================

const GENRE_MATCH_KEYWORDS: Record<string, string[]> = {
  real_world: ['real world', 'historical', 'modern', 'crime', 'spy', 'any genre'],
  real_world_magic: ['real world', 'modern', 'fantasy', 'magic', 'any genre'],
  fantasy: ['fantasy', 'dungeon fantasy', 'swords & sorcery', 'epic fantasy', 'any genre'],
  fantasy_dungeon: ['dungeon fantasy', 'fantasy', 'any genre'],
  fantasy_swords_sorcery: ['swords & sorcery', 'fantasy', 'any genre'],
  fantasy_epic: ['epic fantasy', 'fantasy', 'any genre'],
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

export function applyDescriptorToCharacter(
  character: CypherCharacter,
  descriptor: CatalogDescriptor,
  options?: {
    chosenPoolStat?: StatName;
    chosenSkill?: string;
    isSecondary?: boolean;
    crdPack?: CypherCatalogPack;
    previousDescriptor?: CatalogDescriptor;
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
  if (prevDesc) {
    if (prevDesc.poolBonus.kind === 'single' && prevDesc.poolBonus.stats?.[0]) {
      const stat = prevDesc.poolBonus.stats[0];
      const amt = prevDesc.poolBonus.amount ?? 2;
      nextStats[stat].maxPool = Math.max(1, nextStats[stat].maxPool - amt);
      nextStats[stat].currentPool = Math.max(
        0,
        Math.min(nextStats[stat].maxPool, nextStats[stat].currentPool - amt)
      );
    } else if (prevDesc.poolBonus.kind === 'modifiers' && prevDesc.poolBonus.modifiers) {
      for (const stat of ['might', 'speed', 'intellect'] as StatName[]) {
        const delta = prevDesc.poolBonus.modifiers[stat] ?? 0;
        if (delta !== 0) {
          nextStats[stat].maxPool = Math.max(1, nextStats[stat].maxPool - delta);
          nextStats[stat].currentPool = Math.max(
            0,
            Math.min(nextStats[stat].maxPool, nextStats[stat].currentPool - delta)
          );
        }
      }
    }
    if (prevDesc.recoveryBonus) {
      nextRecoveryBonus = Math.max(0, nextRecoveryBonus - prevDesc.recoveryBonus);
    }
    const prevSkillNames = new Set(
      [...(prevDesc.skills ?? []), ...(prevDesc.inabilities ?? [])].map((s) =>
        s.trim().toLowerCase()
      )
    );
    if (prevSkillNames.size > 0) {
      nextSkills = nextSkills.filter((sk) => !prevSkillNames.has(sk.name.trim().toLowerCase()));
    }
    if (prevDesc.equipment?.length) {
      const prevGearNames = new Set(prevDesc.equipment.map((g) => g.trim().toLowerCase()));
      nextGear = nextGear.filter((g) => !prevGearNames.has(g.name.trim().toLowerCase()));
    }
  }

  if (descriptor.poolBonus.kind === 'single' && descriptor.poolBonus.stats?.[0]) {
    const stat = descriptor.poolBonus.stats[0];
    const amt = descriptor.poolBonus.amount ?? 2;
    nextStats[stat].maxPool += amt;
    nextStats[stat].currentPool += amt;
  } else if (descriptor.poolBonus.kind === 'choice' && descriptor.poolBonus.stats?.length) {
    const stat = options?.chosenPoolStat ?? descriptor.poolBonus.stats[0];
    const amt = descriptor.poolBonus.amount ?? 2;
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
    if (nextSkills.some((s) => s.name.trim().toLowerCase() === trimmed.toLowerCase() && s.level === level)) {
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

  if (options?.chosenSkill?.trim()) {
    pushUniqueDescSkill(options.chosenSkill, 'trained');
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

  const ref = {
    id: descriptor.id,
    name: descriptor.name,
    summary: descriptor.description,
    sourcePack: descriptor.sourcePack,
    ...(descriptor.conversionNotes ? { conversionNotes: descriptor.conversionNotes } : {}),
    ...(descriptor.rawSourceText ? { rawSourceText: descriptor.rawSourceText } : {}),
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
  }
): CypherCharacter {
  const nextSkills = [...character.skills];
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
  if (species.damage) {
    // OG-CRD: species.damage is "+1 damage with X", NOT training in Attacking.
  }
  if (species.noGmiDefense) {
    // OG-CRD: species.noGmiDefense is "No GM intrusion on natural 1", NOT training in Defense.
  }

  const nextNotes = [character.notes?.trim() ?? ''];
  if (species.damage) {
    const line = `Species damage (${species.name}): +1 damage with ${species.damage}`;
    if (!nextNotes.some((n) => n.includes(line))) nextNotes.push(line);
  }
  if (species.noGmiDefense) {
    const line = `Species No-GMI on 1 (${species.name}): ${species.noGmiDefense}`;
    if (!nextNotes.some((n) => n.includes(line))) nextNotes.push(line);
  }
  if (species.resistance) {
    const line = `Species resistance: ${species.resistance}`;
    if (!nextNotes.some((n) => n.includes(line))) nextNotes.push(line);
  }
  for (const b of species.benefits ?? []) {
    const line = `Species benefit (${species.name}): ${b}`;
    if (!nextNotes.some((n) => n.includes(line))) nextNotes.push(line);
  }

  const nextWounds = species.extraMinorWounds
    ? {
        ...character.wounds,
        minor: {
          ...character.wounds.minor,
          max: Math.max(3 + species.extraMinorWounds, character.wounds.minor.max + species.extraMinorWounds),
        },
      }
    : character.wounds;

  return {
    ...character,
    wounds: nextWounds,
    sentence: {
      ...character.sentence,
      species: {
        id: species.id,
        name: species.name,
        summary: species.summary,
        sourcePack: species.sourcePack,
      },
    },
    skills: nextSkills,
    notes: nextNotes.filter(Boolean).join('\n'),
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
  background?: string;
  includeStartingGear: boolean;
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

  if (input.selectedType.edge.choiceAmount && input.selectedType.edge.choiceAmount > 0) {
    const allowed = input.selectedType.edge.choiceBetween ?? ['might', 'speed', 'intellect'];
    const target = allowed.includes(input.edgeChoiceStat) ? input.edgeChoiceStat : allowed[0];
    stats[target].edge += input.selectedType.edge.choiceAmount;
  }

  // Apply Descriptor pool bonuses (primary & optional secondary for Human)
  const applyDescPool = (desc: CatalogDescriptor, choiceStat?: StatName) => {
    if (desc.poolBonus.kind === 'single' && desc.poolBonus.stats?.[0]) {
      const s = desc.poolBonus.stats[0];
      const amt = desc.poolBonus.amount ?? 2;
      stats[s].maxPool += amt;
      stats[s].currentPool += amt;
    } else if (desc.poolBonus.kind === 'choice' && desc.poolBonus.stats?.length) {
      const s = choiceStat && desc.poolBonus.stats.includes(choiceStat)
        ? choiceStat
        : desc.poolBonus.stats[0];
      const amt = desc.poolBonus.amount ?? 2;
      stats[s].maxPool += amt;
      stats[s].currentPool += amt;
    } else if (desc.poolBonus.kind === 'modifiers' && desc.poolBonus.modifiers) {
      for (const s of ['might', 'speed', 'intellect'] as StatName[]) {
        const delta = desc.poolBonus.modifiers[s] ?? 0;
        if (delta !== 0) {
          stats[s].maxPool = Math.max(1, stats[s].maxPool + delta);
          stats[s].currentPool = Math.max(1, stats[s].currentPool + delta);
        }
      }
    }
  };

  applyDescPool(input.selectedDescriptor, input.descriptorPoolChoice);
  if (input.secondaryDescriptor) {
    applyDescPool(input.secondaryDescriptor, input.secondaryDescriptorPoolChoice);
  }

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
  const addSkill = (
    name: string,
    level: SkillEntry['level'] = 'trained',
    bypassed = false
  ) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    const flags = isSkillNameCombatOrRestricted(trimmed, input.crdPack);
    skills.push({
      id: makeId('sk'),
      name: trimmed,
      level,
      isCombatSkill: flags.isCombat,
      isTierRestricted: flags.isTierRestricted,
      ...(bypassed ? { tierRestrictionBypassed: true } : {}),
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

  // 6. Equipment
  const gear: GearItem[] = [];
  if (input.includeStartingGear) {
    for (const item of input.selectedType.equipment) gear.push(makeGearFromText(item));
    for (const item of input.selectedFocus.equipment) gear.push(makeGearFromText(item));
    if (input.selectedDescriptor.equipment) {
      for (const item of input.selectedDescriptor.equipment) gear.push(makeGearFromText(item));
    }
    if (input.secondaryDescriptor?.equipment) {
      for (const item of input.secondaryDescriptor.equipment) gear.push(makeGearFromText(item));
    }
  }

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
      slots: createDefaultCypherCharacter().recoveries.slots,
    },
    proficiencies,
    skills,
    abilities,
    cypherLimit: input.selectedType.cypherLimit || 2,
    inventory: {
      weapons: [],
      armor: [],
      shields: [],
      gear,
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
  if (!formula) return 1;
  const trimmed = formula.trim();
  const fixed = trimmed.match(/^(\d+)$/);
  if (fixed) return Math.max(1, Number(fixed[1]));

  const diceMatch = trimmed.match(/^(\d+)d(\d+)(?:\s*\+\s*(\d+))?$/i);
  if (diceMatch) {
    const count = Number(diceMatch[1]);
    const sides = Number(diceMatch[2]);
    const bonus = Number(diceMatch[3] ?? 0);
    let total = bonus;
    for (let i = 0; i < count; i++) {
      total += Math.floor(Math.random() * sides) + 1;
    }
    return Math.max(1, total);
  }
  return 1;
}

export function getDefaultCypherLevel(
  cypher: CatalogCypher,
  selectedTier?: CypherPowerTier
): number {
  const tier = selectedTier ?? cypher.powerTiers?.[0];
  if (tier) return POWER_TIER_DEFAULT_LEVEL[tier] ?? 1;
  if (cypher.levelFormula) {
    const fixed = cypher.levelFormula.trim().match(/^(\d+)$/);
    if (fixed) return Math.max(1, Number(fixed[1]));
    const dice = cypher.levelFormula.trim().match(/^(\d+)d(\d+)(?:\s*\+\s*(\d+))?$/i);
    if (dice) {
      const count = Number(dice[1]);
      const sides = Number(dice[2]);
      const bonus = Number(dice[3] ?? 0);
      return Math.max(1, Math.round((count * (sides + 1)) / 2) + bonus);
    }
  }
  return 1;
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
  const formula = artifact.levelFormula.trim();
  const fixed = formula.match(/^(\d+)$/);
  if (fixed) return Math.max(1, Number(fixed[1]));
  const dice = formula.match(/^(\d+)d(\d+)(?:\s*\+\s*(\d+))?$/i);
  if (dice) {
    const count = Number(dice[1]);
    const sides = Number(dice[2]);
    const bonus = Number(dice[3] ?? 0);
    return Math.max(1, Math.round((count * (sides + 1)) / 2) + bonus);
  }
  return 1;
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
  real_world_magic: 'real_world_and_there_s_magic',
  fantasy: 'fantasy',
  fantasy_dungeon: 'fantasy',
  fantasy_swords_sorcery: 'fantasy',
  fantasy_epic: 'fantasy',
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
  if (genre === 'real_world' && (targetTier === 3 || targetTier === 6)) {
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
  if (genre === 'hard_sci_fi' || genre === 'space_opera' || genre === 'postapocalypse') {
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
