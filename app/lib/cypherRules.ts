import {
  ActiveEffect,
  ArmorItem,
  CharacterStats,
  CypherCharacter,
  DefenseKind,
  GenreId,
  GmModifier,
  GmTask,
  GmTaskType,
  NpcTarget,
  NpcTargetKind,
  ProficiencyCategory,
  RecoveryDuration,
  RecoveryLinkedDuration,
  RollKind,
  ShieldItem,
  ShieldWoundState,
  SkillEntry,
  SkillLevel,
  StatName,
  TaskRollResult,
  Tier,
  WeaponItem,
  WeaponTrait,
  WeaponWeight,
  WoundSeverity,
  WoundTrack,
} from '../types/cypher';
import {
  ComputedSheetModifiers,
  computeCharacterSheetModifiers,
  doesWeaponMatchCustomProficiency,
  getMatchingWeaponDamageBonuses,
} from './sheetModifiers';
import {
  getWeaponAttackMode,
  normalizeAbilityKey,
} from './cypherShared';
import {
  clampTier,
  createDefaultCypherCharacter,
  createDefaultRecoverySlots,
  getEquippedArmor,
  isCharacterDead,
  makeId,
} from './cypherDefaults';
import {
  ADVANCEMENT_LABELS,
  ATTACK_TARGET_LABELS,
  COMBAT_MAJOR_EFFECT_EXAMPLES,
  COMBAT_MINOR_EFFECT_EXAMPLES,
  COOP_ACTION_LABELS,
  DEFENSE_LABELS,
  DIFFICULTY_TABLE,
  easeStepsToGmModifierSteps,
  formatEaseStepDelta,
  GENRE_OPTIONS,
  GM_TASK_TYPE_META,
  gmModifierToEaseSteps,
  PRESET_EASE_MODIFIERS,
  PRESET_GM_MODIFIERS,
  PROFICIENCY_LABELS,
  RALLY_SPECS,
  RECOVERY_DURATION_LABELS,
  RECOVERY_LINKED_LABELS,
  RECOVERY_WOUND_NOTES,
  SKILL_LEVEL_LABELS,
  TREATMENT_SPECS,
} from './cypherLabels';
import { rollArtifactDepletion, type DepletionRollResult } from './artifactDepletion';
import { normalizeCharacterRecord, toLegacyDbPayload } from './cypherLegacyMigration';

export {
  getWeaponAttackMode,
  makeId,
  clampTier,
  createDefaultRecoverySlots,
  createDefaultCypherCharacter,
  isCharacterDead,
  getEquippedArmor,
  GENRE_OPTIONS,
  SKILL_LEVEL_LABELS,
  PROFICIENCY_LABELS,
  DEFENSE_LABELS,
  ATTACK_TARGET_LABELS,
  RECOVERY_DURATION_LABELS,
  RECOVERY_LINKED_LABELS,
  ADVANCEMENT_LABELS,
  RALLY_SPECS,
  TREATMENT_SPECS,
  RECOVERY_WOUND_NOTES,
  COMBAT_MINOR_EFFECT_EXAMPLES,
  COMBAT_MAJOR_EFFECT_EXAMPLES,
  DIFFICULTY_TABLE,
  GM_TASK_TYPE_META,
  gmModifierToEaseSteps,
  easeStepsToGmModifierSteps,
  formatEaseStepDelta,
  PRESET_GM_MODIFIERS,
  PRESET_EASE_MODIFIERS,
  COOP_ACTION_LABELS,
  rollArtifactDepletion,
  normalizeCharacterRecord,
  toLegacyDbPayload,
};
export type { DepletionRollResult };

// ============================================================================
// Labels & Formatting
// ============================================================================

export function formatCharacterSentence(char: CypherCharacter): string {
  if (char.sentence.customSentence?.trim()) {
    return char.sentence.customSentence.trim();
  }
  const primaryDesc = char.sentence.descriptor?.name?.trim() || '___';
  const secondaryDesc = char.sentence.secondaryDescriptor?.name?.trim();
  const desc = secondaryDesc ? `${primaryDesc}, ${secondaryDesc}` : primaryDesc;
  const species = char.sentence.species?.name?.trim();
  const type = char.sentence.type?.name?.trim() || '___';
  const focus = char.sentence.focus?.name?.trim() || '___';
  const middle = species ? `${species} ${type}` : type;
  return `A ${desc} ${middle} who ${focus}`;
}

export function getSkillSteps(level: SkillLevel): number {
  switch (level) {
    case 'inability':
      return -1;
    case 'trained':
      return 1;
    case 'specialized':
      return 2;
    case 'expert':
      return 3;
    default:
      return 0;
  }
}

export function getSkillTierWarning(skill: SkillEntry, tier: Tier): string | null {
  if (!skill.isTierRestricted || skill.tierRestrictionBypassed) return null;
  if (skill.level === 'trained' && tier < 2) {
    return 'Requires Tier 2 unless bypassed';
  }
  if ((skill.level === 'specialized' || skill.level === 'expert') && tier < 4) {
    return 'Requires Tier 4 unless bypassed';
  }
  return null;
}

// ============================================================================
// Effort, Edge & Cost Math
// ============================================================================

export function getEffortCost(levels: number): number {
  if (levels <= 0) return 0;
  return 3 + (levels - 1) * 2;
}

export function getEffectivePoolCost(abilityCost: number, effortLevels: number, statEdge: number): number {
  const totalBeforeEdge = Math.max(0, abilityCost) + getEffortCost(effortLevels);
  return Math.max(0, totalBeforeEdge - Math.max(0, statEdge));
}

export function getMaxAffordableEffort(
  char: CypherCharacter,
  stat: StatName,
  abilityCost = 0
): number {
  const block = char.stats[stat];
  let best = 0;
  for (let lvl = 1; lvl <= char.maxEffort; lvl++) {
    const cost = getEffectivePoolCost(abilityCost, lvl, block.edge);
    if (cost <= block.currentPool) {
      best = lvl;
    } else {
      break;
    }
  }
  return best;
}

// ============================================================================
// Wounds, Overflow & Treatment (2026 Rules)
// ============================================================================

export interface ApplyWoundResult {
  wounds: WoundTrack;
  appliedChain: WoundSeverity[];
  died: boolean;
}

export function applyWound(track: WoundTrack, severity: WoundSeverity): ApplyWoundResult {
  const next: WoundTrack = {
    minor: { ...track.minor },
    moderate: { ...track.moderate },
    major: { ...track.major },
    notes: track.notes ? { ...track.notes } : undefined,
  };

  const appliedChain: WoundSeverity[] = [];
  let target: WoundSeverity | null = severity;
  let died = false;

  while (target) {
    if (next[target].current < next[target].max) {
      next[target].current += 1;
      appliedChain.push(target);
      if (target === 'major' && next.major.current >= next.major.max) {
        died = true;
      }
      target = null;
    } else if (target === 'minor') {
      target = 'moderate';
    } else if (target === 'moderate') {
      target = 'major';
    } else {
      // Major already full -> character is dead
      died = true;
      target = null;
    }
  }

  return { wounds: next, appliedChain, died };
}

export function removeWound(
  track: WoundTrack,
  severity: WoundSeverity,
  tradeModerateForAllMinor = false
): WoundTrack {
  const next: WoundTrack = {
    minor: { ...track.minor },
    moderate: { ...track.moderate },
    major: { ...track.major },
    notes: track.notes ? { ...track.notes } : undefined,
  };

  if (severity === 'moderate' && tradeModerateForAllMinor) {
    next.minor.current = 0;
    return next;
  }

  next[severity].current = Math.max(0, next[severity].current - 1);
  return next;
}

export function applyPoolDamageOverflow(
  stats: CharacterStats,
  wounds: WoundTrack,
  stat: StatName,
  amount: number
): {
  stats: CharacterStats;
  wounds: WoundTrack;
  overflowDamage: number;
  woundSeverity: WoundSeverity | null;
  appliedChain: WoundSeverity[];
  died: boolean;
} {
  const dmg = Math.max(0, Math.floor(amount));
  const block = stats[stat];
  const newPool = Math.max(0, block.currentPool - dmg);
  const overflowDamage = Math.max(0, dmg - block.currentPool);

  const nextStats: CharacterStats = {
    ...stats,
    [stat]: { ...block, currentPool: newPool },
  };

  if (overflowDamage <= 0) {
    return {
      stats: nextStats,
      wounds,
      overflowDamage: 0,
      woundSeverity: null,
      appliedChain: [],
      died: isCharacterDead(wounds),
    };
  }

  let woundSeverity: WoundSeverity = 'minor';
  if (overflowDamage >= 9) woundSeverity = 'major';
  else if (overflowDamage >= 5) woundSeverity = 'moderate';

  const woundRes = applyWound(wounds, woundSeverity);
  return {
    stats: nextStats,
    wounds: woundRes.wounds,
    overflowDamage,
    woundSeverity,
    appliedChain: woundRes.appliedChain,
    died: woundRes.died,
  };
}

export function canRallyWoundInGenre(severity: WoundSeverity, genre: GenreId): boolean {
  if (!RALLY_SPECS[severity].genreRestricted) return true;
  return genre === 'superheroes';
}

// ============================================================================
// Armor, Shields & Weapon Proficiency Modifiers
// ============================================================================

export function isProficientWithArmor(
  char: CypherCharacter,
  armor: ArmorItem,
  sheetMods?: ComputedSheetModifiers
): boolean {
  if (armor.weight === 'none') return true;
  const key = `${armor.weight}_armor` as ProficiencyCategory;
  const profs = sheetMods?.proficiencies.effective ?? char.proficiencies;
  return profs.includes(key);
}

export function getArmorModifiers(
  char: CypherCharacter,
  sheetMods?: ComputedSheetModifiers
): {
  blockModifier: number;
  dodgePenalty: number;
  unproficientSpeedPenalty: number;
  unproficientArmorNames: string[];
} {
  const mods = sheetMods ?? computeCharacterSheetModifiers(char);
  const equipped = getEquippedArmor(char);
  let blockModifier = 0;
  let dodgePenalty = 0;
  let unproficientSpeedPenalty = 0;
  const unproficientArmorNames: string[] = [];

  for (const armor of equipped) {
    blockModifier += armor.blockModifier || 0;
    const dPen = Math.abs(armor.dodgePenalty || 0);
    dodgePenalty += dPen;
    if (!isProficientWithArmor(char, armor, mods)) {
      unproficientSpeedPenalty += dPen;
      unproficientArmorNames.push(armor.name);
    }
  }

  if (dodgePenalty > 0 && mods.proficiencies.armorDodgePenaltyReduction > 0) {
    dodgePenalty = Math.max(0, dodgePenalty - mods.proficiencies.armorDodgePenaltyReduction);
  }

  return {
    blockModifier,
    dodgePenalty,
    unproficientSpeedPenalty,
    unproficientArmorNames,
  };
}

export const WEAPON_BASE_DAMAGE: Record<WeaponWeight, number> = {
  light: 2,
  medium: 4,
  heavy: 6,
  unarmed: 2,
};

export function getWeaponBaseDamage(weight: WeaponWeight): number {
  return WEAPON_BASE_DAMAGE[weight] ?? 2;
}

export function getWeaponActionReminder(
  weight: WeaponWeight
): 'First Action' | 'Last Action' | null {
  if (weight === 'light' || weight === 'unarmed') return 'First Action';
  if (weight === 'heavy') return 'Last Action';
  return null;
}

// ============================================================================
// Shield Wound Track (OG-CRD: 3 minor / 2 moderate / 1 major -> broken)
// ============================================================================

export const SHIELD_MAX_WOUNDS: Readonly<ShieldWoundState> = {
  minor: 3,
  moderate: 2,
  major: 1,
};

export function hasShieldMaster(char: CypherCharacter): boolean {
  return char.abilities.some((ab) => normalizeAbilityKey(ab.name) === 'shield master');
}

export function getShieldMaxWounds(char?: CypherCharacter): ShieldWoundState {
  if (char && hasShieldMaster(char)) {
    return { minor: 3, moderate: 3, major: 1 };
  }
  return { ...SHIELD_MAX_WOUNDS };
}

export function getShieldWounds(
  shield: ShieldItem,
  maxWounds: ShieldWoundState = SHIELD_MAX_WOUNDS
): ShieldWoundState {
  if (shield.wounds) {
    return {
      minor: Math.max(0, Math.min(maxWounds.minor, shield.wounds.minor)),
      moderate: Math.max(0, Math.min(maxWounds.moderate, shield.wounds.moderate)),
      major: Math.max(0, Math.min(maxWounds.major, shield.wounds.major)),
    };
  }
  if (shield.status === 'broken') return { minor: 0, moderate: 0, major: 1 };
  if (shield.status === 'damaged') return { minor: 0, moderate: 1, major: 0 };
  return { minor: 0, moderate: 0, major: 0 };
}

export function deriveShieldStatus(
  wounds: ShieldWoundState,
  maxWounds: ShieldWoundState = SHIELD_MAX_WOUNDS
): ShieldItem['status'] {
  if (wounds.major >= maxWounds.major) return 'broken';
  if (wounds.moderate > 0 || wounds.minor > 0) return 'damaged';
  return 'intact';
}

export function applyWoundToShield(
  shield: ShieldItem,
  severity: WoundSeverity,
  maxWounds: ShieldWoundState = SHIELD_MAX_WOUNDS
): { shield: ShieldItem; appliedChain: WoundSeverity[]; broken: boolean } {
  const next = getShieldWounds(shield, maxWounds);
  const appliedChain: WoundSeverity[] = [];
  let target: WoundSeverity | null = severity;
  let broken = next.major >= maxWounds.major;

  while (target) {
    if (next[target] < maxWounds[target]) {
      next[target] += 1;
      appliedChain.push(target);
      if (target === 'major' && next.major >= maxWounds.major) {
        broken = true;
      }
      target = null;
    } else if (target === 'minor') {
      target = 'moderate';
    } else if (target === 'moderate') {
      target = 'major';
    } else {
      broken = true;
      target = null;
    }
  }

  return {
    shield: {
      ...shield,
      wounds: next,
      status: deriveShieldStatus(next, maxWounds),
    },
    appliedChain,
    broken,
  };
}

export function removeWoundFromShield(
  shield: ShieldItem,
  severity: WoundSeverity,
  maxWounds: ShieldWoundState = SHIELD_MAX_WOUNDS
): ShieldItem {
  const next = getShieldWounds(shield, maxWounds);
  next[severity] = Math.max(0, next[severity] - 1);
  return {
    ...shield,
    wounds: next,
    status: deriveShieldStatus(next, maxWounds),
  };
}

/**
 * Combines multiple matching skills (including Inabilities cancelling Trained skills)
 * and clamps the net skill step to [-1, 3] per Cypher System rules.
 */
export function combineSkillSteps(skills: SkillEntry[]): number {
  if (skills.length === 0) return 0;
  const total = skills.reduce((sum, s) => sum + getSkillSteps(s.level), 0);
  return Math.max(-1, Math.min(3, total));
}

export function parseFollowerMaxModLevel(modifications: string[] | undefined): number {
  if (!modifications || modifications.length === 0) return 0;
  let max = 0;
  for (const m of modifications) {
    const numMatch = m.match(/\b(?:lvl|level)\s*(\d+)\b/i);
    if (numMatch) {
      max = Math.max(max, parseInt(numMatch[1], 10));
    }
  }
  return max;
}

export function getFollowerDefaultHealth(level: number): number {
  return Math.max(1, Math.round(level)) * 3;
}

export function getFollowerDefaultDamage(level: number): number {
  return Math.max(1, Math.round(level));
}

export function getFollowerAssetGrant(follower: {
  level: number;
  modifications?: string[];
}): 1 | 2 {
  const maxMod = parseFollowerMaxModLevel(follower.modifications);
  return follower.level >= 5 || maxMod >= 5 ? 2 : 1;
}

export function isWeaponExplosive(weapon: WeaponItem): boolean {
  return weapon.traits.some((t) => t.toLowerCase() === 'explosive');
}

export function setWeaponAttackMode(
  traits: WeaponTrait[],
  mode: 'melee' | 'ranged'
): WeaponTrait[] {
  const filtered = traits.filter((t) => {
    const lower = t.toLowerCase();
    return lower !== 'melee' && lower !== 'ranged';
  });
  return [mode, ...filtered];
}

export function createUnarmedWeapon(): WeaponItem {
  return {
    id: 'wpn_unarmed',
    name: 'Unarmed',
    weight: 'unarmed',
    traits: ['melee', 'bashing'],
    baseDamage: WEAPON_BASE_DAMAGE.unarmed,
    range: 'Immediate',
    notes: 'Always available',
    equipped: true,
    quantity: 1,
  };
}

export function ensureUnarmedWeapon(weapons: WeaponItem[]): WeaponItem[] {
  const hasUnarmed = weapons.some(
    (w) => w.id === 'wpn_unarmed' || w.weight === 'unarmed'
  );
  return hasUnarmed ? weapons : [createUnarmedWeapon(), ...weapons];
}

export function isProficientWithWeapon(
  char: CypherCharacter,
  weight: WeaponWeight,
  sheetMods?: ComputedSheetModifiers,
  weapon?: WeaponItem
): boolean {
  if (weight === 'unarmed') {
    return true;
  }
  const key = `${weight}_weapon` as ProficiencyCategory;
  const profs = sheetMods?.proficiencies.effective ?? char.proficiencies;
  if (profs.includes(key)) return true;
  if (weapon && sheetMods?.proficiencies.customWeapons.length) {
    return sheetMods.proficiencies.customWeapons.some((cw) =>
      doesWeaponMatchCustomProficiency(weapon, cw)
    );
  }
  return false;
}

const WEAPON_GROUP_KEYWORDS: Record<string, string[]> = {
  axes: ['axe', 'axes', 'hatchet', 'greataxe', 'battleaxe', 'handaxe', 'tomahawk'],
  bows: ['bow', 'bows', 'longbow', 'shortbow', 'crossbow', 'recurve'],
  spears: ['spear', 'spears', 'javelin', 'pike', 'halberd', 'lance', 'trident', 'glaive'],
  knives: ['knife', 'knives', 'dagger', 'dirk', 'stiletto', 'kukri', 'shiv'],
  swords: [
    'sword',
    'swords',
    'rapier',
    'katana',
    'saber',
    'sabre',
    'scimitar',
    'claymore',
    'longsword',
    'shortsword',
    'greatsword',
  ],
  energy: ['energy', 'laser', 'plasma', 'blaster', 'phaser', 'beam', 'ray', 'ion', 'pulse'],
  projectile: [
    'bow',
    'crossbow',
    'sling',
    'gun',
    'pistol',
    'rifle',
    'shotgun',
    'revolver',
    'carbine',
    'smg',
    'sniper',
    'firearm',
    'dart',
    'blowgun',
  ],
};

/**
 * Matches a character's attack skill (structured specialization OR species/freeform
 * name like "Attacking (axes)", "Attacking (bows)", "Attacking (heavy melee weapons)")
 * against a specific weapon.
 */
export function doesAttackSkillMatchWeapon(skill: SkillEntry, weapon: WeaponItem): boolean {
  const weaponTraits = weapon.traits.map((t) => t.toLowerCase());
  const weaponNameLower = weapon.name.toLowerCase();
  const weaponHaystack = `${weaponNameLower} ${weaponTraits.join(' ')}`;
  const mode = getWeaponAttackMode(weapon);

  if (skill.specialization?.kind === 'attack') {
    const target = skill.specialization.target;
    if (target === 'unarmed') return weapon.weight === 'unarmed';
    if (target === 'weapon_name') {
      return (
        !!skill.specialization.label &&
        weaponNameLower.includes(skill.specialization.label.toLowerCase())
      );
    }
    if (target === 'ability') return false;
    const [w, trait] = target.split('_');
    return w === weapon.weight && weaponTraits.includes(trait);
  }

  // Name-based fallback for skills like "Attacking (axes)", "Attacking (bows)",
  // "Attacking (Unarmed)", "Attacking (heavy melee weapons)", "Attacking (bladed weapons)"
  const lower = skill.name.toLowerCase();
  if (
    !/\b(attack|attacking|weapon|weapons|unarmed|gunnery|bashing|bladed|ranged|melee|axes?|bows?|spears?|knives|swords?)\b/.test(
      lower
    )
  ) {
    return false;
  }

  if (/\bunarmed\b/.test(lower)) return weapon.weight === 'unarmed';

  // Weapon-family keyword matches (Dwarf: axes, Elf: bows, Vendeer: spears, etc.)
  if (/\baxes?\b/.test(lower)) {
    return WEAPON_GROUP_KEYWORDS.axes.some((kw) => weaponHaystack.includes(kw));
  }
  if (/\bbows?\b/.test(lower)) {
    return WEAPON_GROUP_KEYWORDS.bows.some((kw) => weaponHaystack.includes(kw));
  }
  if (/\bspears?\b/.test(lower)) {
    return WEAPON_GROUP_KEYWORDS.spears.some((kw) => weaponHaystack.includes(kw));
  }
  if (/\bknives\b|\bknife\b|\bdaggers?\b/.test(lower)) {
    return WEAPON_GROUP_KEYWORDS.knives.some((kw) => weaponHaystack.includes(kw));
  }
  if (/\bswords?\b/.test(lower)) {
    return WEAPON_GROUP_KEYWORDS.swords.some((kw) => weaponHaystack.includes(kw));
  }

  // Direct substring match against weapon name (e.g. "Attacking (Battleaxe)")
  if (weaponNameLower.length >= 3 && lower.includes(weaponNameLower)) return true;

  // Weight + category / trait matches (Gnome: light melee, Orc: heavy melee, Halfling: light thrown,
  // D'nec: light ranged energy, Zantari: ranged energy, Rigellian: ranged projectile, Drakain: bladed, Cyborg: melee)
  const specifiesLight = /\blight\b/.test(lower);
  const specifiesMedium = /\bmedium\b/.test(lower);
  const specifiesHeavy = /\bheavy\b/.test(lower);
  const specifiesWeight = specifiesLight || specifiesMedium || specifiesHeavy;
  const weightOk =
    !specifiesWeight ||
    (specifiesLight && weapon.weight === 'light') ||
    (specifiesMedium && weapon.weight === 'medium') ||
    (specifiesHeavy && weapon.weight === 'heavy');

  if (!weightOk) return false;

  if (/\bthrown\b/.test(lower)) {
    return weaponTraits.includes('thrown');
  }
  if (/\benergy\b/.test(lower)) {
    const isEnergy = WEAPON_GROUP_KEYWORDS.energy.some((kw) => weaponHaystack.includes(kw));
    return /\branged\b/.test(lower) ? mode === 'ranged' && isEnergy : isEnergy;
  }
  if (/\bprojectile\b/.test(lower)) {
    const isProj =
      weaponTraits.includes('gun') ||
      WEAPON_GROUP_KEYWORDS.projectile.some((kw) => weaponHaystack.includes(kw));
    return mode === 'ranged' && isProj;
  }
  if (/\bbashing\b/.test(lower)) return weaponTraits.includes('bashing');
  if (/\bbladed\b/.test(lower)) return weaponTraits.includes('bladed');
  if (/\branged\b/.test(lower)) return mode === 'ranged';
  if (/\bmelee\b/.test(lower)) return mode === 'melee';
  if (specifiesWeight && /\bweapons?\b/.test(lower)) return true;

  return false;
}

export function getWeaponAttackModifiers(
  char: CypherCharacter,
  weapon: WeaponItem,
  sheetMods?: ComputedSheetModifiers
): {
  steps: number;
  notes: string[];
  skillSteps: number;
  stat: StatName;
  proficient: boolean;
  totalBaseDamage: number;
  damageBonusSources: Array<{ sourceId: string; sourceName: string; value: number }>;
  isExplosive: boolean;
} {
  const mods = sheetMods ?? computeCharacterSheetModifiers(char);
  const notes: string[] = [];
  let steps = 0;

  if (weapon.weight === 'light' || weapon.weight === 'unarmed') {
    steps += 1;
    notes.push('Light weapon (+1 eased)');
  }

  const proficient = isProficientWithWeapon(char, weapon.weight, mods, weapon);
  if (!proficient) {
    steps -= 1;
    notes.push(`Unproficient with ${weapon.weight} weapon (-1 hindered)`);
  }

  // Find all matching attack skills and combine (e.g. Trained + Inability cancels to 0)
  const matchingSkills = char.skills.filter((s) => doesAttackSkillMatchWeapon(s, weapon));

  const skillSteps = combineSkillSteps(matchingSkills);
  if (matchingSkills.length > 0 && skillSteps !== 0) {
    notes.push(
      `${matchingSkills.map((s) => s.name).join(' + ')} (${skillSteps > 0 ? `+${skillSteps}` : skillSteps})`
    );
  } else if (matchingSkills.length > 1 && skillSteps === 0) {
    notes.push(`${matchingSkills.map((s) => s.name).join(' + ')} (cancelled to 0)`);
  }

  // Passive weapon/unarmed damage bonuses from abilities & descriptors (deduplicated via sheetMods)
  const matchingDmgBonuses = getMatchingWeaponDamageBonuses(weapon, mods.weaponDamageBonuses);
  const bonusDmg = matchingDmgBonuses.reduce((sum, b) => sum + b.value, 0);
  const damageBonusSources = matchingDmgBonuses.map((b) => ({
    sourceId: b.sourceId,
    sourceName: b.sourceName,
    value: b.value,
  }));

  const isRanged = getWeaponAttackMode(weapon) === 'ranged';
  const stat: StatName = isRanged
    ? 'speed'
    : weapon.attackStat === 'speed'
      ? 'speed'
      : 'might';

  return {
    steps,
    notes,
    skillSteps,
    stat,
    proficient,
    totalBaseDamage: getWeaponBaseDamage(weapon.weight) + bonusDmg,
    damageBonusSources,
    isExplosive: isWeaponExplosive(weapon),
  };
}

function matchDefenseKindBySkillName(skill: SkillEntry): DefenseKind | undefined {
  if (skill.specialization?.kind === 'defense') {
    return skill.specialization.target;
  }
  const lower = skill.name.toLowerCase();
  if (/no-?gmi/.test(lower)) return undefined;
  if (lower.length > 48 || /\byou(?:'re|\s+are)\b/.test(lower)) return undefined;
  if (/\bblock(?:ing)?\b/.test(lower)) return 'block';
  if (/\bdodg(?:e|ing)\b|\bspeed\s+defense\b/.test(lower)) return 'dodge';
  if (/\bmight\s+defense\b|\bmight\s+endur/.test(lower)) return 'might_endure';
  if (/\bintellect\s+defense\b|\bintellect\s+resist/.test(lower)) return 'intellect_resist';
  return undefined;
}

export function getDefenseModifiers(
  char: CypherCharacter,
  kind: DefenseKind,
  sheetMods?: ComputedSheetModifiers
): {
  stat: StatName;
  skillSteps: number;
  situationalSteps: number;
  assetSteps: number;
  notes: string[];
  sources: Array<{ sourceId: string; sourceName: string; label: string; value: number }>;
  appliedSourceIds: string[];
} {
  const mods = sheetMods ?? computeCharacterSheetModifiers(char);
  const armorMods = getArmorModifiers(char, mods);
  const notes: string[] = [];
  const sources: Array<{ sourceId: string; sourceName: string; label: string; value: number }> = [];
  let situationalSteps = 0;
  let stat: StatName = 'speed';

  if (kind === 'block') {
    stat = 'might';
    if (armorMods.blockModifier !== 0) {
      situationalSteps += armorMods.blockModifier;
      notes.push(
        `Armor Block ${armorMods.blockModifier > 0 ? '+' : ''}${armorMods.blockModifier}`
      );
      sources.push({
        sourceId: 'equipped_armor',
        sourceName: 'Armor',
        label: `Armor ${armorMods.blockModifier > 0 ? '+' : ''}${armorMods.blockModifier}`,
        value: armorMods.blockModifier,
      });
    }
    const intactShield = char.inventory.shields.find(
      (s) => s.equipped && s.status !== 'broken'
    );
    if (intactShield) {
      notes.push(`Shield equipped (${intactShield.name}: ${intactShield.status})`);
    }
  } else if (kind === 'dodge') {
    stat = 'speed';
    if (armorMods.dodgePenalty > 0) {
      situationalSteps -= armorMods.dodgePenalty;
      notes.push(`Armor Dodge penalty (-${armorMods.dodgePenalty})`);
      sources.push({
        sourceId: 'equipped_armor',
        sourceName: 'Armor',
        label: `Armor −${armorMods.dodgePenalty}`,
        value: -armorMods.dodgePenalty,
      });
    }
  } else if (kind === 'might_endure') {
    stat = 'might';
  } else if (kind === 'intellect_resist') {
    stat = 'intellect';
  }

  // Passive defense modifiers from abilities, descriptors, and non-depleted artifacts
  const sheetDef = mods.defenses[kind];
  const netSheetEase = sheetDef.easeSteps - sheetDef.hinderSteps;
  if (netSheetEase !== 0) {
    situationalSteps += netSheetEase;
  }
  const assetSteps = Math.min(2, sheetDef.assetSteps);
  for (const s of sheetDef.sources) {
    notes.push(s.label);
    sources.push({
      sourceId: s.sourceId,
      sourceName: s.sourceName,
      label: s.label,
      value: s.value,
    });
  }

  const matchingSkills = char.skills.filter(
    (s) => matchDefenseKindBySkillName(s) === kind
  );
  const skillSteps = combineSkillSteps(matchingSkills);

  return {
    stat,
    skillSteps,
    situationalSteps,
    assetSteps,
    notes,
    sources,
    appliedSourceIds: [...sheetDef.appliedSourceIds],
  };
}

// ============================================================================
// Recovery Expiry Helpers
// ============================================================================

const DURATION_RANK: Record<RecoveryDuration, number> = {
  one_action: 0,
  ten_minute: 1,
  one_hour: 2,
  ten_hour: 3,
};

export function doesDurationExpireOnRecovery(
  effectDuration: RecoveryLinkedDuration | undefined,
  recoveryDuration: RecoveryDuration
): boolean {
  if (!effectDuration) return false;
  const rank = DURATION_RANK[recoveryDuration];
  if (effectDuration === 'until_ten_minute_recovery') return rank >= 1;
  if (effectDuration === 'until_one_hour_recovery') return rank >= 2;
  if (effectDuration === 'until_ten_hour_recovery') return rank >= 3;
  return false;
}

export function expireActiveEffectsForRecovery(
  effects: ActiveEffect[] | undefined,
  recoveryDuration: RecoveryDuration
): { remaining: ActiveEffect[]; expired: ActiveEffect[] } {
  const list = effects ?? [];
  const remaining: ActiveEffect[] = [];
  const expired: ActiveEffect[] = [];
  for (const eff of list) {
    if (doesDurationExpireOnRecovery(eff.duration, recoveryDuration)) {
      expired.push(eff);
    } else {
      remaining.push(eff);
    }
  }
  return { remaining, expired };
}

// ============================================================================
// Dice Rolling & Outcome Evaluation
// ============================================================================

export function rollDie(sides: number): number {
  return Math.floor(Math.random() * sides) + 1;
}

export function rollD20(): number {
  return rollDie(20);
}

export function rollD6(): number {
  return rollDie(6);
}

/**
 * Computes the Cypher System initiative convenience total: d20 + 3 * netSteps.
 * Positive netSteps ease initiative (+3 each); negative netSteps hinder it (-3 each).
 */
export function computeInitiativeTotal(effectiveD20: number, netSteps: number): number {
  return effectiveD20 + 3 * netSteps;
}

/**
 * Applies an initiative minimum-roll floor (e.g. Combat Enhancement: 15/18,
 * Incredible Instinct: 9/12) to a raw d20 roll.
 */
export function applyMinRollFloor(
  rawD20: number,
  minRollFloor?: number
): { effectiveD20: number; floorApplied: boolean } {
  if (!minRollFloor || minRollFloor <= 1 || rawD20 >= minRollFloor) {
    return { effectiveD20: rawD20, floorApplied: false };
  }
  return { effectiveD20: minRollFloor, floorApplied: true };
}

export interface EvaluatedD20Outcome {
  succeeded: boolean;
  specialLabel?: string;
  bonusDamage: number;
  gmIntrusion: boolean;
  refundPool: boolean;
  minorEffect: boolean;
  majorEffect: boolean;
}

export function evaluateD20Outcome(
  roll: number,
  result: TaskRollResult,
  isAttack: boolean,
  gmIntrusionMax = 1
): EvaluatedD20Outcome {
  if (roll === 1) {
    return {
      succeeded: false,
      specialLabel: 'Natural 1 — Auto-Fail & Free GM Intrusion (no XP)',
      bonusDamage: 0,
      gmIntrusion: true,
      refundPool: false,
      minorEffect: false,
      majorEffect: false,
    };
  }

  const expandedGmi = gmIntrusionMax > 1 && roll <= gmIntrusionMax;
  const gmiSuffix = expandedGmi
    ? ` — Free GM Intrusion (range 1–${gmIntrusionMax})`
    : '';

  const succeeded = result.autoSuccess || (!result.impossible && roll >= result.targetNumber);

  if (roll === 20) {
    if (result.impossible) {
      return {
        succeeded: false,
        specialLabel: 'Natural 20 — Target Impossible (Pool Refunded)',
        bonusDamage: 0,
        gmIntrusion: false,
        refundPool: true,
        minorEffect: false,
        majorEffect: false,
      };
    }
    return {
      succeeded: true,
      specialLabel: isAttack
        ? 'Natural 20 — Choose +4 Damage or Major Effect & Pool Refund'
        : 'Natural 20 — Major Effect & Pool Refund',
      bonusDamage: isAttack ? 4 : 0,
      gmIntrusion: false,
      refundPool: true,
      minorEffect: false,
      majorEffect: true,
    };
  }

  if (roll === 19) {
    if (!succeeded) {
      return {
        succeeded: false,
        bonusDamage: 0,
        gmIntrusion: false,
        refundPool: false,
        minorEffect: false,
        majorEffect: false,
      };
    }
    return {
      succeeded: true,
      specialLabel: isAttack
        ? 'Natural 19 — Choose +3 Damage or Minor Effect'
        : 'Natural 19 — Minor Effect',
      bonusDamage: isAttack ? 3 : 0,
      gmIntrusion: false,
      refundPool: false,
      minorEffect: true,
      majorEffect: false,
    };
  }

  if (roll === 18) {
    return {
      succeeded,
      specialLabel: isAttack && succeeded ? 'Natural 18 — +2 Extra Damage' : undefined,
      bonusDamage: isAttack && succeeded ? 2 : 0,
      gmIntrusion: false,
      refundPool: false,
      minorEffect: false,
      majorEffect: false,
    };
  }

  if (roll === 17) {
    return {
      succeeded,
      specialLabel: isAttack && succeeded ? 'Natural 17 — +1 Extra Damage' : undefined,
      bonusDamage: isAttack && succeeded ? 1 : 0,
      gmIntrusion: false,
      refundPool: false,
      minorEffect: false,
      majorEffect: false,
    };
  }

  return {
    succeeded,
    ...(expandedGmi ? { specialLabel: `Roll ${roll}${gmiSuffix}` } : {}),
    bonusDamage: 0,
    gmIntrusion: expandedGmi,
    refundPool: false,
    minorEffect: false,
    majorEffect: false,
  };
}

/**
 * OG-CRD: "Spend 1 XP to reroll any dice roll and use the better result."
 * Prefers success over failure, Nat 20 over non-20, avoiding Nat 1, then higher d20.
 */
export function isRollBetter(
  candidate: { d20: number; succeeded: boolean },
  current: { d20: number; succeeded: boolean }
): boolean {
  if (candidate.succeeded !== current.succeeded) return candidate.succeeded;
  if (candidate.d20 === 20 && current.d20 !== 20) return true;
  if (current.d20 === 20 && candidate.d20 !== 20) return false;
  if (current.d20 === 1 && candidate.d20 !== 1) return true;
  if (candidate.d20 === 1 && current.d20 !== 1) return false;
  return candidate.d20 > current.d20;
}

/**
 * OG-CRD Character Advancement:
 * Each advancement grants 1 RP at Tiers 1–2, 2 RP at Tiers 3–4, 3 RP at Tiers 5–6.
 */
export function getAdvancementResourcePoints(tier: Tier): number {
  if (tier >= 5) return 3;
  if (tier >= 3) return 2;
  return 1;
}

// ============================================================================
// GM Task & Roll Resolution Helpers (OG-CRD v1.01r)
// ============================================================================

export function getDifficultyMeta(level: number) {
  const clamped = Math.max(0, Math.min(10, Math.round(level)));
  return DIFFICULTY_TABLE[clamped];
}

export function taskTypeToDefenseKind(taskType: GmTaskType): DefenseKind | undefined {
  switch (taskType) {
    case 'defense_block':
      return 'block';
    case 'defense_dodge':
      return 'dodge';
    case 'defense_might':
      return 'might_endure';
    case 'defense_intellect':
      return 'intellect_resist';
    default:
      return undefined;
  }
}

export function defenseKindToTaskType(kind: DefenseKind): GmTaskType {
  switch (kind) {
    case 'block':
      return 'defense_block';
    case 'dodge':
      return 'defense_dodge';
    case 'might_endure':
      return 'defense_might';
    case 'intellect_resist':
      return 'defense_intellect';
  }
}

export function getNpcWoundSeverity(level: number): WoundSeverity {
  if (level >= 8) return 'major';
  if (level >= 4) return 'moderate';
  return 'minor';
}

export function reduceWoundSeverity(severity: WoundSeverity): WoundSeverity | null {
  if (severity === 'major') return 'moderate';
  if (severity === 'moderate') return 'minor';
  return null;
}

export function formatDefenseConsequence(task: GmTask): string | null {
  if (task.defenseDamageKind === 'wound' && task.defenseWoundSeverity) {
    const cap =
      task.defenseWoundSeverity.charAt(0).toUpperCase() + task.defenseWoundSeverity.slice(1);
    return `${cap} Wound`;
  }
  if (task.defenseDamageKind === 'pool' && task.defensePoolStat && task.defensePoolAmount) {
    const statCap =
      task.defensePoolStat.charAt(0).toUpperCase() + task.defensePoolStat.slice(1);
    return `${task.defensePoolAmount} ${statCap} dmg`;
  }
  if (task.defenseDamageKind === 'special' && task.defenseSpecialEffect?.trim()) {
    return task.defenseSpecialEffect.trim();
  }
  return null;
}

export function taskTypeToRollKind(taskType: GmTaskType): RollKind {
  if (taskType === 'attack' || taskType === 'object_damage') return 'attack';
  if (taskType.startsWith('defense_')) return 'defense';
  return 'task';
}

/**
 * Returns the net situational step contribution from GM modifiers + lucky shot + draw/distraction.
 * Note: In Cypher TaskRollInput, positive `situationalSteps` EASES the roll (reduces difficulty),
 * while GM modifiers store positive `steps` for HINDERING (raises difficulty) per the spec.
 * So this returns the negated sum converted to TaskRollInput convention.
 */
export function getGmTaskEaseSteps(task: GmTask): {
  situationalSteps: number;
  notes: string[];
  coopAssetBonus: number;
} {
  const notes: string[] = [];
  let hinderSum = 0;

  for (const mod of task.gmModifiers) {
    if (mod.steps !== 0) {
      hinderSum += mod.steps;
      notes.push(
        `${mod.label} (${formatEaseStepDelta(gmModifierToEaseSteps(mod.steps))})`
      );
    }
  }

  if (task.isLuckyShot) {
    hinderSum += 4;
    notes.push('Lucky Shot (+4 hinder, 1 XP)');
  }

  let coopAssetBonus = 0;
  let hasDistraction = false;
  const drawActors = task.coopActions.filter((a) => a.kind === 'draw_attack');
  const drawCancelled = drawActors.length >= 2;

  for (const action of task.coopActions) {
    if (action.kind === 'help') {
      const grant = action.helperTrained ? 2 : action.assetGrant ?? 1;
      coopAssetBonus += grant;
      notes.push(
        `Help by ${action.actorName} (+${grant} asset${action.helperTrained ? ', trained' : ''})`
      );
    } else if (action.kind === 'distraction' && !hasDistraction) {
      hasDistraction = true;
      hinderSum -= 1; // Eases PC's defense/task by 1 relative to distracted foe
      notes.push(`Distraction by ${action.actorName} (-1 ease vs distracted foe)`);
    } else if (action.kind === 'draw_attack') {
      if (drawCancelled) {
        notes.push(`Draw the Attack by ${action.actorName} (cancelled — multiple PCs drawing)`);
      } else {
        hinderSum += 2;
        notes.push(`Draw the Attack by ${action.actorName} (+2 hinder on self defense)`);
      }
    } else if (action.kind === 'take_attack') {
      notes.push(`Take the Attack by ${action.actorName} (+1 minor wound if hit)`);
    }
  }

  return {
    situationalSteps: -hinderSum,
    notes,
    coopAssetBonus: Math.min(2, coopAssetBonus),
  };
}

/**
 * Checks whether a character skill is a likely helpful selection for a given GM task.
 */
export function isSkillRelevantToTask(skill: SkillEntry, task: GmTask): boolean {
  const defKind = taskTypeToDefenseKind(task.taskType);
  if (defKind) {
    if (task.isConventionalAttack) {
      return (
        skill.specialization?.kind === 'defense' &&
        (skill.specialization.target === 'block' || skill.specialization.target === 'dodge')
      );
    }
    return skill.specialization?.kind === 'defense' && skill.specialization.target === defKind;
  }
  if (task.taskType === 'attack' || task.taskType === 'object_damage') {
    if (skill.specialization?.kind === 'attack') return true;
  }
  if (task.taskType === 'initiative' && /initiat|reflex|speed|aware|percept/i.test(skill.name)) {
    return true;
  }
  if (
    task.taskType === 'social' &&
    /charm|decept|intimidat|persuad|social|diplom|bluff|negotiat|lie|insight/i.test(skill.name)
  ) {
    return true;
  }
  if (skill.defaultStat === task.stat) {
    return true;
  }
  // Keyword match between skill name and task description/title
  const haystack = `${task.title ?? ''} ${task.description}`.toLowerCase();
  const skillTokens = skill.name
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 4);
  return skillTokens.some((tok) => haystack.includes(tok));
}

export function buildGmTaskPreset(
  task: GmTask,
  character?: CypherCharacter,
  overrides?: Partial<{
    label: string;
    stat: StatName;
    defenseKind: DefenseKind;
    skillSteps: number;
    situationalSteps: number;
    situationalNotes: string[];
    weaponId: string;
    weaponBaseDamage: number;
    weaponTraits: string[];
    isAreaAttack: boolean;
    isLuckyShot: boolean;
    abilityId: string;
    abilityCost: number;
    abilityTrained: boolean;
    isInitiative: boolean;
  }>
): {
  label: string;
  kind: RollKind;
  stat: StatName;
  baseDifficulty: number;
  skillSteps: number;
  assetSteps: number;
  situationalSteps: number;
  situationalNotes: string[];
  abilityCost: number;
  abilityId?: string;
  abilityTrained?: boolean;
  weaponId?: string;
  weaponBaseDamage?: number;
  weaponTraits?: string[];
  isAreaAttack?: boolean;
  isLuckyShot?: boolean;
  defenseKind?: DefenseKind;
  isAttack: boolean;
  isInitiative: boolean;
  gmTask: GmTask;
} {
  const defKind = overrides?.defenseKind ?? taskTypeToDefenseKind(task.taskType);
  const effectiveTaskType = defKind ? defenseKindToTaskType(defKind) : task.taskType;
  const isInitiative = overrides?.isInitiative ?? effectiveTaskType === 'initiative';
  const { situationalSteps: gmEaseSteps, notes: gmNotes, coopAssetBonus } =
    getGmTaskEaseSteps(task);

  let defSkillSteps = 0;
  let defSitSteps = 0;
  let defAssetSteps = 0;
  let defStat: StatName | undefined;
  const defNotes: string[] = [];

  if (defKind && character) {
    const defMod = getDefenseModifiers(character, defKind);
    defStat = defMod.stat;
    defSkillSteps = defMod.skillSteps;
    defSitSteps = defMod.situationalSteps;
    defAssetSteps = defMod.assetSteps;
    defNotes.push(...defMod.notes);
  } else if (defKind) {
    defStat =
      defKind === 'dodge' ? 'speed' : defKind === 'intellect_resist' ? 'intellect' : 'might';
  }

  // Area attacks hinder Dodge rolls by 1 step (Block is not hindered by area attack).
  // Skip if gmModifiers already contains an explicit positive "area attack" hindrance to prevent double-counting.
  const hasExplicitAreaHinder = task.gmModifiers.some(
    (m) => m.steps > 0 && /\barea\s+attack\b/i.test(m.label)
  );
  if (task.isAreaAttack && defKind === 'dodge' && !hasExplicitAreaHinder) {
    defSitSteps -= 1;
    defNotes.push('Area attack (Dodge -1 hindered)');
  }

  if (task.defenseUnawareNoEase) {
    defNotes.push('Unaware target (GM may disallow easing)');
  }

  const typeLabel = GM_TASK_TYPE_META[effectiveTaskType].label;
  const defaultLabel =
    task.title?.trim() ||
    (task.description && task.description.trim() !== typeLabel
      ? `${typeLabel}: ${task.description.slice(0, 48)}`
      : typeLabel);

  return {
    label: overrides?.label ?? defaultLabel,
    kind: taskTypeToRollKind(effectiveTaskType),
    stat: overrides?.stat ?? defStat ?? task.stat,
    baseDifficulty: task.baseDifficulty,
    skillSteps: overrides?.skillSteps ?? defSkillSteps,
    assetSteps: Math.min(2, coopAssetBonus + defAssetSteps),
    situationalSteps: gmEaseSteps + defSitSteps + (overrides?.situationalSteps ?? 0),
    situationalNotes: [...gmNotes, ...defNotes, ...(overrides?.situationalNotes ?? [])],
    abilityCost: overrides?.abilityCost ?? task.abilityCost ?? 0,
    abilityId: overrides?.abilityId,
    abilityTrained: overrides?.abilityTrained,
    weaponId: overrides?.weaponId,
    weaponBaseDamage: overrides?.weaponBaseDamage,
    weaponTraits: overrides?.weaponTraits,
    isAreaAttack: overrides?.isAreaAttack ?? task.isAreaAttack,
    isLuckyShot: overrides?.isLuckyShot ?? task.isLuckyShot,
    defenseKind: defKind,
    isAttack: effectiveTaskType === 'attack' || effectiveTaskType === 'object_damage',
    isInitiative,
    gmTask: task,
  };
}

export function buildDiegeticDifficultyCue(level: number): string {
  const meta = getDifficultyMeta(level);
  return `${meta.label} — ${meta.description}`;
}

export function ensureGmModifier(label: string, steps: number): GmModifier {
  return { id: makeId('mod'), label, steps };
}

// ============================================================================
// Basic NPC / Creature & Object Target Helpers (OG-CRD)
// ============================================================================

export function createNpcTarget(params: {
  name: string;
  level: number;
  kind?: NpcTargetKind;
  revealTarget?: boolean;
}): NpcTarget {
  const kind: NpcTargetKind = params.kind ?? 'npc';
  const level = Math.max(0, Math.min(10, Math.round(params.level)));
  const maxHealth = kind === 'npc' ? level * 3 : 0;
  const armor = kind === 'object' ? level : 0;
  const now = new Date().toISOString();
  return {
    id: makeId(kind === 'object' ? 'obj' : 'npc'),
    name: params.name.trim() || (kind === 'object' ? 'Unnamed Object' : 'Unnamed NPC'),
    kind,
    level,
    maxHealth,
    currentHealth: maxHealth,
    armor,
    revealTarget: !!params.revealTarget,
    guarding: false,
    notes: '',
    createdAt: now,
    updatedAt: now,
  };
}

export function isNpcDefeated(target: NpcTarget): boolean {
  if (target.kind === 'object') {
    return target.level <= 0;
  }
  return target.maxHealth > 0 && target.currentHealth <= 0;
}

export function getNpcWoundConversionLabel(level: number): 'Minor' | 'Moderate' | 'Major' {
  if (level >= 8) return 'Major';
  if (level >= 4) return 'Moderate';
  return 'Minor';
}

export function applyDamageToTarget(
  target: NpcTarget,
  rawDamage: number,
  ignoreArmor = false
): {
  updated: NpcTarget;
  effectiveDamage: number;
  defeated: boolean;
} {
  const dmg = Math.max(0, Math.floor(rawDamage));
  const armorApplied = ignoreArmor ? 0 : Math.max(0, target.armor);
  const effectiveDamage = Math.max(0, dmg - armorApplied);
  const now = new Date().toISOString();

  if (target.kind === 'object') {
    if (effectiveDamage <= 0) {
      return { updated: target, effectiveDamage: 0, defeated: target.level <= 0 };
    }
    const nextLevel = Math.max(0, target.level - effectiveDamage);
    const nextArmor = target.armor === target.level ? nextLevel : Math.min(target.armor, nextLevel);
    const updated: NpcTarget = {
      ...target,
      level: nextLevel,
      armor: nextArmor,
      updatedAt: now,
    };
    return { updated, effectiveDamage, defeated: nextLevel <= 0 };
  }

  const nextHealth = Math.max(0, target.currentHealth - effectiveDamage);
  const updated: NpcTarget = {
    ...target,
    currentHealth: nextHealth,
    updatedAt: now,
  };
  return { updated, effectiveDamage, defeated: nextHealth <= 0 };
}

/**
 * Target number / base difficulty is only locked when a GM task sets it,
 * an NPC/object target is selected, or a rule mandates a specific difficulty
 * (e.g. wound treatment or the ten-hour recovery task to remove a major wound).
 */
export function isBaseDifficultyLocked(context: {
  kind: RollKind;
  hasGmTask: boolean;
  hasSelectedTarget: boolean;
}): boolean {
  if (context.hasGmTask || context.hasSelectedTarget) {
    return true;
  }
  return context.kind === 'treatment' || context.kind === 'recovery';
}
