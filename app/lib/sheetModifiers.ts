import {
  CharacterAbility,
  CypherCharacter,
  DefenseKind,
  ProficiencyCategory,
  RecoveryDuration,
  RecoveryRollSlot,
  StatName,
  WeaponItem,
  WeaponTrait,
  WoundSeverity,
  WoundTrack,
} from '../types/cypher';
import type { CypherCatalogPack } from '../types/cypherCatalog';

// ============================================================================
// Source Attribution Types
// ============================================================================

export type ModifierSourceKind =
  | 'ability'
  | 'artifact'
  | 'species'
  | 'descriptor'
  | 'type';

export interface AttributedDelta {
  sourceKind: ModifierSourceKind;
  sourceId: string;
  sourceName: string;
  value: number;
  label: string;
  /** Optional condition or qualifier (e.g. "brewed potions", "subtle", "while wounded") */
  qualifier?: string;
}

export interface AttributedNote {
  sourceKind: ModifierSourceKind;
  sourceId: string;
  sourceName: string;
  label: string;
  detail?: string;
}

export interface EffectiveStatSummary {
  baseMaxPool: number;
  effectiveMaxPool: number;
  poolBonus: number;
  poolSources: AttributedDelta[];
  baseEdge: number;
  effectiveEdge: number;
  edgeBonus: number;
  edgeSources: AttributedDelta[];
}

export interface EffectiveWoundSlotSummary {
  baseMax: number;
  effectiveMax: number;
  bonusMax: number;
  /** Bonus slots added dynamically on top of character.wounds[sev].max */
  bonusSources: AttributedDelta[];
  /** Informational attribution for Type / Species bonuses already baked into baseMax */
  baseBreakdown: AttributedDelta[];
}

export interface EffectiveRecoverySlot extends RecoveryRollSlot {
  /** Present when an ability/descriptor/artifact added or modified this slot */
  sourceKind?: ModifierSourceKind;
  sourceName?: string;
  /** Human-readable note explaining the modification (e.g. "Replaces 10 Min") */
  sourceNote?: string;
  /** True when disabled/unavailable (e.g. Golem Healing disables 1 Action slot) */
  disabledBySource?: string;
  /** True when this slot is dynamically added (not part of the default 4 slots) */
  isExtraSlot?: boolean;
}

export interface DefenseBonusSummary {
  easeSteps: number;
  assetSteps: number;
  hinderSteps: number;
  sources: AttributedDelta[];
  /** Source IDs already folded into defense situationalSteps so DiceRoller won't double-count */
  appliedSourceIds: string[];
}

export interface WeaponDamageBonusEntry {
  sourceKind: ModifierSourceKind;
  sourceId: string;
  sourceName: string;
  value: number;
  /** Lowercase weapon traits or special markers: 'unarmed' | 'melee' | 'ranged' | 'firearm' | 'bladed' | 'bashing' | 'any' | custom weapon keyword */
  matchTraits: string[];
  /** Optional weight constraint (e.g. Gnome: 'light' melee, Orc: 'heavy' melee). */
  requiredWeight?: 'light' | 'medium' | 'heavy' | 'unarmed';
  /** Optional attack mode constraint (e.g. 'melee' or 'ranged'). */
  requiredMode?: 'melee' | 'ranged';
  label: string;
  /** True when the bonus came from ability.mechanics.weaponDamageBonus */
  fromMechanics?: boolean;
}

export interface CustomWeaponProficiency {
  sourceKind: ModifierSourceKind;
  sourceId: string;
  sourceName: string;
  label: string;
  keywords: string[];
}

export interface CypherCapacitySummary {
  baseLimit: number;
  /** Effective unconditional limit (base + unconditional adds, raised to any floor like Expert/Adroit/Master Cypher Use) */
  effectiveLimit: number;
  /** Extra capacity from conditional or container sources (potions, subtle, apps, Alchemist Bag, etc.) */
  conditionalExtra: number;
  /** Total capacity before warning "Over Limit!" (effectiveLimit + conditionalExtra) */
  totalWithConditional: number;
  unconditionalSources: AttributedDelta[];
  conditionalSources: AttributedDelta[];
}

export interface NoGmiRule {
  sourceKind: ModifierSourceKind;
  sourceId: string;
  sourceName: string;
  label: string;
  defenseKind?: DefenseKind;
  skillKeyword?: string;
  attacks?: boolean;
}

export interface ComputedSheetModifiers {
  stats: Record<StatName, EffectiveStatSummary>;
  wounds: {
    minor: EffectiveWoundSlotSummary;
    moderate: EffectiveWoundSlotSummary;
    major: EffectiveWoundSlotSummary;
    effectiveTrack: WoundTrack;
    ignoresMinorWounds: AttributedNote[];
    ignoredMajorWoundHindrance: number;
    ignoredHindranceSources: AttributedDelta[];
    effectiveMajorWoundPenalty: number;
    /** 1 when the last moderate wound slot is filled (OG-CRD: all actions hindered). */
    lastModerateWoundPenalty: number;
    /** Combined major + last-moderate wound hindrance after ignored-penalty reductions. */
    effectiveTotalWoundPenalty: number;
    rallyMightCostReduction: number;
    rallyReductionSources: AttributedDelta[];
    freeRallySources: AttributedNote[];
    treatmentNotes: AttributedNote[];
  };
  cypherLimit: CypherCapacitySummary;
  recoveries: {
    baseBonus: number;
    effectiveBonus: number;
    bonusSources: AttributedDelta[];
    /** Informational attribution for recovery bonuses already baked into baseBonus (e.g. Tough/Naive descriptor) */
    baseBreakdown: AttributedDelta[];
    perStatExtra: Record<StatName, { amount: number; sources: AttributedDelta[] }>;
    conditionalNotes: AttributedNote[];
    slots: EffectiveRecoverySlot[];
  };
  proficiencies: {
    effective: ProficiencyCategory[];
    addedBySource: Partial<Record<ProficiencyCategory, AttributedNote[]>>;
    customWeapons: CustomWeaponProficiency[];
    armorDodgePenaltyReduction: number;
    armorPenaltyReductionSources: AttributedDelta[];
  };
  defenses: Record<DefenseKind, DefenseBonusSummary>;
  weaponDamageBonuses: WeaponDamageBonusEntry[];
  resistances: AttributedNote[];
  effortBonuses: AttributedNote[];
  noGmiOnNaturalOne: NoGmiRule[];
  /** Compact sheet-effect badges keyed by ability.id */
  abilityBadges: Record<string, string[]>;
  /** Compact sheet-effect badges keyed by artifact.id */
  artifactBadges: Record<string, string[]>;
  /** Choice-based passive abilities that need a selectedChoice before their stat bonus applies */
  unconfiguredChoices: AttributedNote[];
}

// ============================================================================
// Helpers
// ============================================================================

const WORD_NUMBERS: Record<string, number> = {
  a: 1,
  an: 1,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
};

function parseCount(raw: string | undefined): number {
  if (!raw) return 0;
  const lower = raw.trim().toLowerCase();
  if (lower in WORD_NUMBERS) return WORD_NUMBERS[lower];
  const parsed = parseInt(lower, 10);
  return Number.isFinite(parsed) ? parsed : 0;
}

function normName(name: string | undefined): string {
  return (name ?? '').trim().replace(/^⚡\s*/, '').toLowerCase().replace(/-v\d+$/, '');
}

function pushBadge(map: Record<string, string[]>, id: string, badge: string) {
  if (!map[id]) map[id] = [];
  if (!map[id].includes(badge)) map[id].push(badge);
}

function parseStatChoice(choice: string | undefined): StatName | null {
  if (!choice) return null;
  const lower = choice.toLowerCase();
  if (/\bmight\b/.test(lower)) return 'might';
  if (/\bspeed\b/.test(lower)) return 'speed';
  if (/\bintellect\b/.test(lower)) return 'intellect';
  return null;
}

/**
 * True if a text describes a temporary transformation/activation rather than a permanent passive bonus
 * (e.g. "When you use Beast Form...", "When you use Enlarge...", "While huge...", "While driving...").
 */
function isTemporaryFormOrConditionalPoolSentence(sentence: string): boolean {
  return /\b(?:when\s+you\s+use\s+(?:beast\s+form|animal\s+shape|enlarge|wooden\s+body)|when\s+using\s+beast\s+form|your\s+(?:beast|animal)\s+form\s+gains|in\s+this\s+(?:new|larger)\s+form|while\s+(?:in\s+(?:beast\s+form|this\s+(?:state|form|larger\s+form))|bigger|huge|gargantuan|colossal|driving|on\s+a\s+starcraft|flying)|for\s+(?:one\s+hour|ten\s+minutes|one\s+minute)|temporary\s+points|until\s+you\s+(?:use|take)\s+a|when\s+you\s+succeed|when\s+you\s+awaken|immediately\s+recover|recover\s+\d*d\d+|regain\s+\d+\s+point|can't\s+use\s+this\s+ability\s+again\s+until)\b/i.test(
    sentence
  );
}

function isTemporaryFormOrSurgeAbility(text: string): boolean {
  return /\b(?:when\s+you\s+use\s+(?:beast\s+form|animal\s+shape|enlarge|wooden\s+body)|when\s+using\s+beast\s+form|change\s+into\s+a\s+monstrous\s+beast|in\s+this\s+(?:new|larger)\s+form|can't\s+use\s+this\s+ability\s+again\s+until|once\s+you\s+use\s+this\s+ability)\b/i.test(
    text
  );
}

function isWearingPhysicalArmor(character: CypherCharacter): boolean {
  return (character.inventory?.armor ?? []).some((a) => a.equipped && a.weight !== 'none');
}

function hasIntactEquippedShield(character: CypherCharacter): boolean {
  return (character.inventory?.shields ?? []).some((s) => s.equipped && s.status !== 'broken');
}

function extractSentences(text: string | undefined): string[] {
  return (text ?? '')
    .trim()
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

// ============================================================================
// Mechanics Extraction Helper (for populating CharacterAbility.mechanics too)
// ============================================================================

export function extractAbilityMechanicsFromText(
  name: string,
  description: string,
  options?: { cost?: { amount: number }; selectedChoice?: string }
): NonNullable<CharacterAbility['mechanics']> | undefined {
  const text = (description ?? '').trim();
  if (!text) return undefined;

  const hasCost = (options?.cost?.amount ?? 0) > 0;
  const mechanics: NonNullable<CharacterAbility['mechanics']> = {};
  let hasAny = false;

  // 1. Wound slot additions (e.g. Tough, Stone Body, Resilience, Hard-Won Resilience,
  //    Improved Stone Body, Mineralization, Push on Through, Armored Body)
  const addsWoundSlots: Partial<Record<WoundSeverity, number>> = {};
  for (const sentence of extractSentences(text)) {
    // Exclude shield-only ("it can take one more moderate wound") or enemy-inflicted wound clauses
    if (
      /\b(?:shield|it\s+can\s+take|take\s+the\s+hit|if\s+they\s+hit)\b/i.test(sentence) ||
      /\b(?:deal|inflict)s?\s+(?:an?\s+)?(?:additional|extra|\d+)\s+(?:minor|moderate|major)\s+wounds?\b/i.test(
        sentence
      )
    ) {
      continue;
    }

    // "You can take an additional moderate wound and major wound." (Armored Body)
    const comboMatch = sentence.match(
      /\byou\s+can\s+take\s+(?:an?\s+additional|(one|two|three|\d+)\s+more)\s+(minor|moderate|major)\s+wounds?\s+and\s+(?:(?:an?\s+additional|(one|two|three|\d+)\s+more)\s+)?(minor|moderate|major)\s+wounds?\b/i
    );
    if (comboMatch) {
      const c1 = comboMatch[1] ? parseCount(comboMatch[1]) : 1;
      const s1 = comboMatch[2].toLowerCase() as WoundSeverity;
      const c2 = comboMatch[3] ? parseCount(comboMatch[3]) : 1;
      const s2 = comboMatch[4].toLowerCase() as WoundSeverity;
      addsWoundSlots[s1] = (addsWoundSlots[s1] ?? 0) + c1;
      addsWoundSlots[s2] = (addsWoundSlots[s2] ?? 0) + c2;
      continue;
    }

    // Standard single-severity wound slot phrasing:
    // "You can take an additional minor wound."
    // "You can take an extra moderate wound." (Stretchy)
    // "You can take one more moderate wound than normal."
    // "you can take two more minor wounds than normal"
    const singleMatch = sentence.match(
      /\byou\s+can\s+take\s+(?:an?\s+(?:additional|extra)|(one|two|three|\d+)\s+(?:additional|more|extra))\s+(minor|moderate|major)\s+wounds?\b/i
    );
    if (singleMatch) {
      const count = singleMatch[1] ? parseCount(singleMatch[1]) : 1;
      const sev = singleMatch[2].toLowerCase() as WoundSeverity;
      if (count > 0) {
        addsWoundSlots[sev] = (addsWoundSlots[sev] ?? 0) + count;
      }
    }
  }
  if (Object.keys(addsWoundSlots).length > 0) {
    mechanics.addsWoundSlots = addsWoundSlots;
    hasAny = true;
  }

  // 2. Unconditional Cypher limit additions
  if (!hasCost) {
    const addCypherMatch = text.match(
      /\byou\s+can\s+bear\s+(one|two|three|\d+)\s+additional\s+cyphers?(?:\s+or\s+power\s+boost\s+cyphers?)?\s+at\s+a\s+time\b(?!\s+as\s+long\s+as)/i
    );
    if (addCypherMatch) {
      const n = parseCount(addCypherMatch[1]);
      if (n > 0) {
        mechanics.addsCypherLimit = n;
        hasAny = true;
      }
    }
  }

  // 3. Recovery slot replacement (e.g. Push on Through, Totally Chill, Rapid Recovery)
  if (
    /\binstead\s+of\s+a\s+ten-minute\s+recovery,\s+you\s+have\s+a\s+second\s+one-action\s+recovery\b/i.test(
      text
    )
  ) {
    mechanics.replacesRecovery = {
      replaces: 'ten_minute',
      with: 'one_action',
      label: '1 Action',
    };
    hasAny = true;
  } else if (
    /\byour\s+ten-minute\s+recovery(?:\s+roll)?\s+takes\s+(?:you\s+)?only\s+one\s+(?:action|round)\b/i.test(
      text
    )
  ) {
    mechanics.replacesRecovery = {
      replaces: 'ten_minute',
      with: 'one_action',
      label: '1 Action',
    };
    hasAny = true;
  }

  // 4. Proficiencies granted
  if (!hasCost) {
    const profs = new Set<ProficiencyCategory>();
    if (
      /\bpracticed\s+with\s+(?:all\s+weapons|light,\s+medium,\s+and\s+heavy\s+weapons)\b/i.test(text) ||
      /\bfreely\s+use\s+all\s+weapons\b/i.test(text)
    ) {
      profs.add('light_weapon');
      profs.add('medium_weapon');
      profs.add('heavy_weapon');
    } else {
      if (/\b(?:practiced\s+with|freely\s+use)\s+light\s+weapons?\b/i.test(text)) {
        profs.add('light_weapon');
      }
      if (/\b(?:practiced\s+with|freely\s+use)\s+medium\s+weapons?\b/i.test(text)) {
        profs.add('medium_weapon');
      }
      if (/\b(?:practiced\s+with|freely\s+use)\s+heavy\s+weapons?\b/i.test(text)) {
        profs.add('heavy_weapon');
      }
    }
    if (/\bpracticed\s+in\s+light\s+armor\b/i.test(text)) {
      profs.add('light_armor');
    } else if (/\b(?:practiced\s+in\s+armor|freely\s+use\s+(?:all\s+)?armor)\b/i.test(text)) {
      profs.add('light_armor');
      profs.add('medium_armor');
      profs.add('heavy_armor');
    }
    if (/\bfreely\s+use\s+(?:the\s+|a\s+)?shields?\b/i.test(text)) {
      profs.add('shield');
    }
    if (profs.size > 0) {
      mechanics.grantsProficiency = [...profs];
      hasAny = true;
    }
  }

  // 5. Passive unconditional weapon/unarmed damage bonuses (0 cost, no conditional trigger)
  if (!hasCost) {
    const unarmedDmg = extractPassiveUnarmedDamageBonus(text);
    if (unarmedDmg > 0) {
      mechanics.weaponDamageBonus = { value: unarmedDmg, filterTraits: ['unarmed'] };
      hasAny = true;
    } else {
      const firearmDmg = text.match(
        /\byou\s+(?:inflict|deal)\s+(?:an\s+)?(?:additional|extra)\s+(\d+)\s+(?:points?\s+of\s+)?damage\s+with\s+(?:firearms?|guns?)\b/i
      );
      if (firearmDmg) {
        const val = parseInt(firearmDmg[1], 10);
        if (val > 0 && val <= 10) {
          mechanics.weaponDamageBonus = { value: val, filterTraits: ['gun'] };
          hasAny = true;
        }
      } else if (
        normName(name) === 'combat prowess' &&
        options?.selectedChoice?.trim()
      ) {
        const choice = options.selectedChoice.toLowerCase();
        const dmgMatch = text.match(/\b(?:additional|extra)\s+(\d+)\s+(?:points?\s+of\s+)?damage\b/i);
        const val = dmgMatch ? parseInt(dmgMatch[1], 10) : 1;
        if (choice.includes('melee') && !choice.includes('ranged')) {
          mechanics.weaponDamageBonus = { value: val, filterTraits: ['melee'] };
          hasAny = true;
        } else if (choice.includes('ranged') && !choice.includes('melee')) {
          mechanics.weaponDamageBonus = { value: val, filterTraits: ['ranged', 'thrown', 'gun'] };
          hasAny = true;
        }
      }
    }
  }

  return hasAny ? mechanics : undefined;
}

function extractPassiveUnarmedDamageBonus(text: string): number {
  const sentences = extractSentences(text).filter(
    (s) =>
      !isTemporaryFormOrConditionalPoolSentence(s) &&
      !/\b(?:while\s+shrouded|while\s+huge|if\s+you\s+are|when\s+you\s+use)\b/i.test(s)
  );
  const joined = sentences.join(' ');
  const m1 = joined.match(
    /\bunarmed\s+attacks?(?:\s*\([^)]*\))?\s+(?:deal|inflict)\s+(?:an\s+)?(?:additional|extra)\s+(\d+)\s+(?:points?\s+of\s+)?damage\b/i
  );
  if (m1) return parseInt(m1[1], 10);

  const m2 = joined.match(
    /\byou\s+(?:deal|inflict)\s+(?:an\s+)?(?:additional|extra)\s+(\d+)\s+(?:points?\s+of\s+)?damage\s+with\s+unarmed\s+attacks?\b/i
  );
  if (m2) return parseInt(m2[1], 10);

  return 0;
}

// ============================================================================
// Main Computation: computeCharacterSheetModifiers
// ============================================================================

export function computeCharacterSheetModifiers(
  character: CypherCharacter,
  options?: {
    crdPack?: CypherCatalogPack | null;
    csrdPack?: CypherCatalogPack | null;
  }
): ComputedSheetModifiers {
  const abilityBadges: Record<string, string[]> = {};
  const artifactBadges: Record<string, string[]> = {};
  const unconfiguredChoices: AttributedNote[] = [];

  // --- Stats accumulators ---
  const poolSources: Record<StatName, AttributedDelta[]> = {
    might: [],
    speed: [],
    intellect: [],
  };
  const edgeSources: Record<StatName, AttributedDelta[]> = {
    might: [],
    speed: [],
    intellect: [],
  };

  // --- Wounds accumulators ---
  const woundBonusSources: Record<WoundSeverity, AttributedDelta[]> = {
    minor: [],
    moderate: [],
    major: [],
  };
  const woundBaseBreakdown: Record<WoundSeverity, AttributedDelta[]> = {
    minor: [],
    moderate: [],
    major: [],
  };
  const ignoresMinorWounds: AttributedNote[] = [];
  const ignoredHindranceSources: AttributedDelta[] = [];
  const rallyReductionSources: AttributedDelta[] = [];
  const freeRallySources: AttributedNote[] = [];
  const treatmentNotes: AttributedNote[] = [];

  // --- Cypher limit accumulators ---
  const cypherUnconditionalSources: AttributedDelta[] = [];
  const cypherConditionalSources: AttributedDelta[] = [];
  let cypherFloorMin = 0;
  let cypherFloorSource: AttributedDelta | null = null;

  // --- Recovery accumulators ---
  const recoveryBonusSources: AttributedDelta[] = [];
  const recoveryBaseBreakdown: AttributedDelta[] = [];
  const perStatRecovery: Record<StatName, AttributedDelta[]> = {
    might: [],
    speed: [],
    intellect: [],
  };
  const recoveryConditionalNotes: AttributedNote[] = [];
  const slotReplacements: Array<{
    replaces: RecoveryDuration;
    with: RecoveryDuration;
    label: string;
    sourceKind: ModifierSourceKind;
    sourceName: string;
    sourceNote: string;
  }> = [];
  const disabledSlotDurations: Array<{
    duration: RecoveryDuration;
    sourceName: string;
  }> = [];
  const extraRecoverySlots: Array<{
    id: string;
    duration: RecoveryDuration;
    label: string;
    sourceKind: ModifierSourceKind;
    sourceName: string;
    sourceNote: string;
  }> = [];

  // --- Proficiency accumulators ---
  const addedProfsBySource: Partial<Record<ProficiencyCategory, AttributedNote[]>> = {};
  const customWeapons: CustomWeaponProficiency[] = [];
  const armorPenaltyReductionSources: AttributedDelta[] = [];

  const addProficiency = (
    cat: ProficiencyCategory,
    sourceKind: ModifierSourceKind,
    sourceId: string,
    sourceName: string,
    label?: string
  ) => {
    if (!addedProfsBySource[cat]) addedProfsBySource[cat] = [];
    if (!addedProfsBySource[cat]!.some((n) => n.sourceId === sourceId)) {
      addedProfsBySource[cat]!.push({
        sourceKind,
        sourceId,
        sourceName,
        label: label ?? sourceName,
      });
    }
  };

  // --- Defense accumulators ---
  const defenses: Record<DefenseKind, DefenseBonusSummary> = {
    block: { easeSteps: 0, assetSteps: 0, hinderSteps: 0, sources: [], appliedSourceIds: [] },
    dodge: { easeSteps: 0, assetSteps: 0, hinderSteps: 0, sources: [], appliedSourceIds: [] },
    might_endure: { easeSteps: 0, assetSteps: 0, hinderSteps: 0, sources: [], appliedSourceIds: [] },
    intellect_resist: { easeSteps: 0, assetSteps: 0, hinderSteps: 0, sources: [], appliedSourceIds: [] },
  };

  const addDefenseMod = (
    kind: DefenseKind,
    mod: {
      easeSteps?: number;
      assetSteps?: number;
      hinderSteps?: number;
      sourceKind: ModifierSourceKind;
      sourceId: string;
      sourceName: string;
      label: string;
      qualifier?: string;
    }
  ) => {
    const bucket = defenses[kind];
    const ease = mod.easeSteps ?? 0;
    const asset = mod.assetSteps ?? 0;
    const hinder = mod.hinderSteps ?? 0;
    bucket.easeSteps += ease;
    bucket.assetSteps += asset;
    bucket.hinderSteps += hinder;
    const netValue = ease + asset - hinder;
    bucket.sources.push({
      sourceKind: mod.sourceKind,
      sourceId: mod.sourceId,
      sourceName: mod.sourceName,
      value: netValue,
      label: mod.label,
      qualifier: mod.qualifier,
    });
    if (!bucket.appliedSourceIds.includes(mod.sourceId)) {
      bucket.appliedSourceIds.push(mod.sourceId);
    }
  };

  // --- Weapon damage bonuses, resistances, effort, no-GMI ---
  const weaponDamageBonuses: WeaponDamageBonusEntry[] = [];
  const resistances: AttributedNote[] = [];
  const effortBonuses: AttributedNote[] = [];
  const noGmiOnNaturalOne: NoGmiRule[] = [];

  const wearingArmor = isWearingPhysicalArmor(character);
  const usingShield = hasIntactEquippedShield(character);
  const hasModerateOrMajorWound =
    character.wounds.moderate.current >= 1 || character.wounds.major.current >= 1;

  // ==========================================================================
  // 1. Abilities
  // ==========================================================================
  for (const ab of character.abilities) {
    const text = (ab.description ?? '').trim();
    const key = normName(ab.name);
    const hasCost = (ab.cost?.amount ?? 0) > 0;
    const extractedMech = extractAbilityMechanicsFromText(ab.name, text, {
      cost: ab.cost,
      selectedChoice: ab.selectedChoice,
    });

    // --- 1a. Wound Slots (explicit mechanics OR text extraction) ---
    const woundSlots = ab.mechanics?.addsWoundSlots ?? extractedMech?.addsWoundSlots;
    if (woundSlots) {
      for (const sev of ['minor', 'moderate', 'major'] as WoundSeverity[]) {
        const delta = woundSlots[sev] ?? 0;
        if (delta > 0) {
          woundBonusSources[sev].push({
            sourceKind: 'ability',
            sourceId: ab.id,
            sourceName: ab.name,
            value: delta,
            label: `+${delta} ${ab.name}`,
          });
          const cap = sev.charAt(0).toUpperCase() + sev.slice(1);
          pushBadge(abilityBadges, ab.id, `+${delta} ${cap} Wound${delta > 1 ? 's' : ''}`);
        }
      }
    }

    // --- 1a-ii. Shield Master (+1 moderate wound slot for shields) ---
    if (key === 'shield master') {
      pushBadge(abilityBadges, ab.id, 'Shield +1 Mod Wound');
    }

    // --- 1b. Ignores Minor Wounds (Armored Body) ---
    if (
      !hasCost &&
      /\byou\s+ignore\s+(?:all\s+)?minor\s+wounds\b/i.test(text) &&
      !/\bwhen\s+you\s+use\s+(?:animal\s+shape|beast\s+form)\b/i.test(text)
    ) {
      ignoresMinorWounds.push({
        sourceKind: 'ability',
        sourceId: ab.id,
        sourceName: ab.name,
        label: `Ignores minor wounds (${ab.name})`,
      });
      pushBadge(abilityBadges, ab.id, 'Ignores Minor Wounds');
    }

    // --- 1c. Ignore Wound Hindrance (Ignore the Pain, Fight On) ---
    if (
      !hasCost &&
      (/\byou\s+ignore\s+one\s+step\s+of\s+hindrance\s+from\s+one\s+major\s+wound\b/i.test(text) ||
        /\byou\s+ignore\s+the\s+impaired\s+condition\b/i.test(text) ||
        /\byou\s+do\s+not\s+suffer\s+the\s+normal\s+penalties\s+for\s+being\s+impaired\b/i.test(text))
    ) {
      ignoredHindranceSources.push({
        sourceKind: 'ability',
        sourceId: ab.id,
        sourceName: ab.name,
        value: 1,
        label: `−1 wound hindrance (${ab.name})`,
      });
      pushBadge(abilityBadges, ab.id, 'Ignores 1 Wound Penalty');
    }

    // --- 1d. Rally Cost Reduction, Free Rally & Regeneration ---
    if (!hasCost) {
      const rallyReduce = text.match(
        /\breduce\s+the\s+might\s+cost\s+of\s+rallying(?:\s+to\s+remove\s+wounds)?\s+by\s+(\d+)\b/i
      );
      if (rallyReduce) {
        const amt = parseInt(rallyReduce[1], 10);
        if (amt > 0) {
          rallyReductionSources.push({
            sourceKind: 'ability',
            sourceId: ab.id,
            sourceName: ab.name,
            value: amt,
            label: `−${amt} Might rally (${ab.name})`,
          });
          pushBadge(abilityBadges, ab.id, `−${amt} Rally Might Cost`);
        }
      }
      if (
        /\byou\s+can\s+rally(?:\s+to\s+remove\s+it(?:\s+as\s+an\s+action)?)?\s+without\s+using\s+any\s+might\s+points\b/i.test(
          text
        )
      ) {
        freeRallySources.push({
          sourceKind: 'ability',
          sourceId: ab.id,
          sourceName: ab.name,
          label: `Free Rally 1/recovery (${ab.name})`,
        });
        pushBadge(abilityBadges, ab.id, 'Free Rally 1/Recovery');
      }
      if (/\bautomatically\s+heal\s+one\s+minor\s+wound\s+each\s+round\b/i.test(text)) {
        treatmentNotes.push({
          sourceKind: 'ability',
          sourceId: ab.id,
          sourceName: ab.name,
          label: `Auto-heals 1 minor wound/round (${ab.name})`,
        });
        pushBadge(abilityBadges, ab.id, 'Auto-Heal 1 Minor/Round');
      }
    }

    if (/\buse\s+treatment\s+in\s+half\s+the\s+normal\s+amount\s+of\s+time\b/i.test(text)) {
      const costPrefix =
        ab.cost && ab.cost.amount > 0
          ? `${ab.cost.amount} ${ab.cost.stat.slice(0, 3).toUpperCase()} · `
          : '';
      treatmentNotes.push({
        sourceKind: 'ability',
        sourceId: ab.id,
        sourceName: ab.name,
        label: `½ treatment time or 2× wounds (${costPrefix}${ab.name})`,
      });
      pushBadge(abilityBadges, ab.id, '½ Treatment Time / 2× Wounds');
    }

    // --- 1e. Permanent Pool & Edge Bonuses ---
    if (!hasCost) {
      // Check choice-based pool/edge abilities first
      if (key === 'enhanced stat' || /\byou\s+gain\s+(\d+)\s+points?\s+to\s+one\s+pool\s+of\s+your\s+choice\b/i.test(text)) {
        const m = text.match(/\b(\d+)\s+points?\s+to\s+one\s+pool\s+of\s+your\s+choice\b/i);
        const amt = m ? parseInt(m[1], 10) : 4;
        const chosenStat = parseStatChoice(ab.selectedChoice);
        if (chosenStat) {
          poolSources[chosenStat].push({
            sourceKind: 'ability',
            sourceId: ab.id,
            sourceName: ab.name,
            value: amt,
            label: `+${amt} ${ab.name}`,
          });
          pushBadge(
            abilityBadges,
            ab.id,
            `+${amt} ${chosenStat[0].toUpperCase() + chosenStat.slice(1)} Pool`
          );
        } else {
          unconfiguredChoices.push({
            sourceKind: 'ability',
            sourceId: ab.id,
            sourceName: ab.name,
            label: `${ab.name}: choose Pool (+${amt}) in Edit mode`,
          });
          pushBadge(abilityBadges, ab.id, `+${amt} Pool (Pick Stat)`);
        }
      } else if (key === 'machine not flesh') {
        const chosenStat = parseStatChoice(ab.selectedChoice);
        if (chosenStat) {
          edgeSources[chosenStat].push({
            sourceKind: 'ability',
            sourceId: ab.id,
            sourceName: ab.name,
            value: 1,
            label: `+1 ${ab.name}`,
          });
          pushBadge(
            abilityBadges,
            ab.id,
            `+1 ${chosenStat[0].toUpperCase() + chosenStat.slice(1)} Edge`
          );
        } else {
          unconfiguredChoices.push({
            sourceKind: 'ability',
            sourceId: ab.id,
            sourceName: ab.name,
            label: `${ab.name}: choose Pool for +1 Edge (and distribute +4 Pool pts) in Edit mode`,
          });
          pushBadge(abilityBadges, ab.id, '+4 Pool · +1 Edge (Pick Stat)');
        }
        resistances.push({
          sourceKind: 'ability',
          sourceId: ab.id,
          sourceName: ab.name,
          label: 'Immune: poisons, diseases & vacuum',
          detail: ab.name,
        });
        recoveryConditionalNotes.push({
          sourceKind: 'ability',
          sourceId: ab.id,
          sourceName: ab.name,
          label: `+1 1-Action recovery when powered (${ab.name})`,
        });
        treatmentNotes.push({
          sourceKind: 'ability',
          sourceId: ab.id,
          sourceName: ab.name,
          label: `Engineering repair: Diff 1/3/5 (${ab.name})`,
        });
        pushBadge(abilityBadges, ab.id, 'Poison/Disease/Vacuum Immune');
      } else if (/\bgain\s+(\d+)\s+pool\s+points,\s+dividing\s+them\s+among\s+your\s+pools\b/i.test(text)) {
        const m = text.match(/\bgain\s+(\d+)\s+pool\s+points\b/i);
        const amt = m ? parseInt(m[1], 10) : 12;
        unconfiguredChoices.push({
          sourceKind: 'ability',
          sourceId: ab.id,
          sourceName: ab.name,
          label: `${ab.name}: distribute +${amt} Pool points in Edit mode`,
        });
        pushBadge(abilityBadges, ab.id, `+${amt} Pool Pts (Distribute)`);
      } else if (key === 'desperate feat' || /\bwhile\s+you\s+have\s+at\s+least\s+one\s+moderate\s+or\s+major\s+wound,\s+you\s+add\s+\+1\s+edge\b/i.test(text)) {
        const chosenStat = parseStatChoice(ab.selectedChoice);
        if (hasModerateOrMajorWound && chosenStat) {
          edgeSources[chosenStat].push({
            sourceKind: 'ability',
            sourceId: ab.id,
            sourceName: ab.name,
            value: 1,
            label: `+1 ${ab.name}`,
            qualifier: 'while wounded',
          });
          pushBadge(
            abilityBadges,
            ab.id,
            `Active · +1 ${chosenStat[0].toUpperCase() + chosenStat.slice(1)} Edge`
          );
        } else if (!chosenStat) {
          unconfiguredChoices.push({
            sourceKind: 'ability',
            sourceId: ab.id,
            sourceName: ab.name,
            label: `${ab.name}: choose Edge stat (+1 while wounded)`,
          });
          pushBadge(abilityBadges, ab.id, '+1 Edge While Wounded');
        } else {
          pushBadge(abilityBadges, ab.id, '+1 Edge While Wounded');
        }
      } else if (!isTemporaryFormOrSurgeAbility(text)) {
        for (const sentence of extractSentences(text)) {
          if (isTemporaryFormOrConditionalPoolSentence(sentence)) continue;
          if (/\ballies\s+within\b/i.test(sentence)) continue;

          // "+5 to each of your three stat Pools" (Ultra Enhancement)
          const allPoolsMatch = sentence.match(
            /\b(?:gain|add|grant(?:s)?\s+you)\s+\+?(\d+)\s+(?:points?\s+)?to\s+each\s+of\s+your\s+three\s+stat\s+pools?\b/i
          );
          if (allPoolsMatch) {
            const val = parseInt(allPoolsMatch[1], 10);
            if (val > 0 && val <= 15) {
              for (const s of ['might', 'speed', 'intellect'] as StatName[]) {
                poolSources[s].push({
                  sourceKind: 'ability',
                  sourceId: ab.id,
                  sourceName: ab.name,
                  value: val,
                  label: `+${val} ${ab.name}`,
                });
              }
              pushBadge(abilityBadges, ab.id, `+${val} All Pools`);
            }
          }

          // Specific stat pool bonuses: "+3 to your Might Pool", "gain 6 points to your Speed Pool",
          // "5 additional points to your Might Pool", "add +3 points to your Intellect Pool"
          const poolRegex =
            /(?:\+(\d+)|\b(\d+)(?:\s+additional)?\s+points?)\s+to\s+your\s+(might|speed|intellect)\s+pool\b/gi;
          let pm: RegExpExecArray | null;
          while ((pm = poolRegex.exec(sentence)) !== null) {
            const val = parseInt(pm[1] ?? pm[2], 10);
            const stat = pm[3].toLowerCase() as StatName;
            if (val > 0 && val <= 15) {
              poolSources[stat].push({
                sourceKind: 'ability',
                sourceId: ab.id,
                sourceName: ab.name,
                value: val,
                label: `+${val} ${ab.name}`,
              });
              pushBadge(
                abilityBadges,
                ab.id,
                `+${val} ${stat[0].toUpperCase() + stat.slice(1)} Pool`
              );
            }
          }

          // Specific stat Edge bonuses: "+1 to your Might Edge", "add +1 to your Speed Edge"
          const edgeRegex =
            /\+(\d+)\s+to\s+your\s+(might|speed|intellect)\s+edge\b/gi;
          let em: RegExpExecArray | null;
          while ((em = edgeRegex.exec(sentence)) !== null) {
            const val = parseInt(em[1], 10);
            const stat = em[2].toLowerCase() as StatName;
            if (val > 0 && val <= 5) {
              edgeSources[stat].push({
                sourceKind: 'ability',
                sourceId: ab.id,
                sourceName: ab.name,
                value: val,
                label: `+${val} ${ab.name}`,
              });
              pushBadge(
                abilityBadges,
                ab.id,
                `+${val} ${stat[0].toUpperCase() + stat.slice(1)} Edge`
              );
            }
          }
        }
      }
    }

    // --- 1f. Cypher Limit ---
    const mechCypherAdd = ab.mechanics?.addsCypherLimit ?? extractedMech?.addsCypherLimit;
    if (mechCypherAdd && mechCypherAdd > 0) {
      cypherUnconditionalSources.push({
        sourceKind: 'ability',
        sourceId: ab.id,
        sourceName: ab.name,
        value: mechCypherAdd,
        label: `+${mechCypherAdd} ${ab.name}`,
      });
      pushBadge(abilityBadges, ab.id, `+${mechCypherAdd} Cypher Limit`);
    } else if (!hasCost) {
      // CSRD floor abilities: Expert Cypher Use (3), Adroit Cypher Use (4), Master Cypher Use (5)
      const floorMatch = text.match(
        /\byou\s+can\s+bear\s+(three|four|five|\d+)\s+cyphers\s+at\s+a\s+time\b/i
      );
      if (floorMatch) {
        const floorVal = parseCount(floorMatch[1]);
        if (floorVal > cypherFloorMin) {
          cypherFloorMin = floorVal;
          cypherFloorSource = {
            sourceKind: 'ability',
            sourceId: ab.id,
            sourceName: ab.name,
            value: floorVal,
            label: `Min ${floorVal} (${ab.name})`,
          };
        }
        pushBadge(abilityBadges, ab.id, `Cypher Limit ${floorVal}`);
      }

      // Conditional cypher limit bonuses (Potion Cyphers, Expanded/Magical Repertoire, Bonus Cypher App)
      const potionMatch = text.match(
        /\byou\s+can\s+bear\s+(one|two|three|\d+)\s+additional\s+cyphers?\s+at\s+a\s+time\s+as\s+long\s+as\s+they\s+are\s+cyphers\s+you\s+created\s+with\s+brew\s+potion\b/i
      );
      if (potionMatch) {
        const n = parseCount(potionMatch[1]);
        cypherConditionalSources.push({
          sourceKind: 'ability',
          sourceId: ab.id,
          sourceName: ab.name,
          value: n,
          label: `+${n} brewed (${ab.name})`,
          qualifier: 'brewed potions',
        });
        pushBadge(abilityBadges, ab.id, `+${n} Brewed Potions`);
      }

      const subtleMatch = text.match(
        /\bnumber\s+of\s+subtle\s+cyphers\s+you\s+can\s+bear\s+at\s+the\s+same\s+time\s+increases\s+by\s+(one|two|three|\d+)\b/i
      );
      if (subtleMatch) {
        const n = parseCount(subtleMatch[1]);
        cypherConditionalSources.push({
          sourceKind: 'ability',
          sourceId: ab.id,
          sourceName: ab.name,
          value: n,
          label: `+${n} subtle (${ab.name})`,
          qualifier: 'subtle cyphers',
        });
        pushBadge(abilityBadges, ab.id, `+${n} Subtle Cypher${n > 1 ? 's' : ''}`);
      }

      const appMatch = text.match(
        /\byou\s+can\s+bear\s+(one|two|\d+)\s+additional\s+app\s+cypher\b/i
      );
      if (appMatch) {
        const n = parseCount(appMatch[1]);
        cypherConditionalSources.push({
          sourceKind: 'ability',
          sourceId: ab.id,
          sourceName: ab.name,
          value: n,
          label: `+${n} app (${ab.name})`,
          qualifier: 'app cyphers',
        });
        pushBadge(abilityBadges, ab.id, `+${n} App Cypher`);
      }
    }

    // --- 1g. Recoveries (bonus, per-stat extras, slot transforms, extra/disabled slots) ---
    if (!hasCost) {
      // General recovery roll bonus: Easing the Pain ("Allies within immediate range (including you) that take a recovery add +1 to their roll"), Restful Presence
      if (
        /\b(?:including\s+you\)\s+that\s+take\s+a\s+recovery\s+add\s+\+(\d+)|creatures\s+who\s+make\s+a\s+recovery\s+roll\s+within\s+short\s+range\s+of\s+you\s+add\s+\+(\d+))\b/i.test(
          text
        )
      ) {
        const m = text.match(/\badd\s+\+(\d+)\s+to\s+their\s+roll\b/i);
        const amt = m ? parseInt(m[1], 10) : 1;
        recoveryBonusSources.push({
          sourceKind: 'ability',
          sourceId: ab.id,
          sourceName: ab.name,
          value: amt,
          label: `+${amt} ${ab.name}`,
        });
        pushBadge(abilityBadges, ab.id, `+${amt} Recovery`);
      }

      // Always Mighty / Always Speedy / Always Witty
      const alwaysStatMatch = text.match(
        /\bevery\s+time\s+you\s+use\s+a\s+recovery,\s+if\s+your\s+(might|speed|intellect)\s+pool\s+isn't\s+already\s+full,\s+you\s+get\s+(\d+)\s+extra\s+points?\b/i
      );
      if (alwaysStatMatch) {
        const stat = alwaysStatMatch[1].toLowerCase() as StatName;
        const amt = parseInt(alwaysStatMatch[2], 10);
        perStatRecovery[stat].push({
          sourceKind: 'ability',
          sourceId: ab.id,
          sourceName: ab.name,
          value: amt,
          label: `+${amt} ${stat[0].toUpperCase() + stat.slice(1)} (${ab.name})`,
        });
        pushBadge(
          abilityBadges,
          ab.id,
          `+${amt} ${stat[0].toUpperCase() + stat.slice(1)} on Recovery`
        );
      }

      // Superheroics: +rank Effort & +rank Recovery into chosen Pool
      if (key === 'superheroics') {
        const rank = character.superheroRank ?? 1;
        const chosenStat = parseStatChoice(ab.selectedChoice);
        if (chosenStat) {
          const cap = chosenStat[0].toUpperCase() + chosenStat.slice(1);
          perStatRecovery[chosenStat].push({
            sourceKind: 'ability',
            sourceId: ab.id,
            sourceName: ab.name,
            value: rank,
            label: `+${rank} ${cap} (${ab.name})`,
          });
          effortBonuses.push({
            sourceKind: 'ability',
            sourceId: ab.id,
            sourceName: ab.name,
            label: `+${rank} ${cap} Effort (${ab.name})`,
          });
          pushBadge(abilityBadges, ab.id, `+${rank} ${cap} Effort & Recovery`);
        } else {
          effortBonuses.push({
            sourceKind: 'ability',
            sourceId: ab.id,
            sourceName: ab.name,
            label: `+${rank} Chosen Pool Effort (${ab.name})`,
          });
          unconfiguredChoices.push({
            sourceKind: 'ability',
            sourceId: ab.id,
            sourceName: ab.name,
            label: `${ab.name}: choose Pool (+${rank} Effort & Recovery)`,
          });
          pushBadge(abilityBadges, ab.id, `+${rank} Effort & Recovery (Pick Stat)`);
        }
      }

      // Conditional recovery bonuses (Beast Betterment, Incomparable Pilot, Trick Driver, Warmed by the Sun, Roots Instead of Feet)
      if (/\bwhen\s+you\s+take\s+a\s+recovery\s+within\s+immediate\s+range\s+of\s+your\s+beast\s+companion,\s+you\s+gain\s+an\s+additional\s+(\d+)\b/i.test(text)) {
        const m = text.match(/\badditional\s+(\d+)\b/i);
        const amt = m ? parseInt(m[1], 10) : 3;
        recoveryConditionalNotes.push({
          sourceKind: 'ability',
          sourceId: ab.id,
          sourceName: ab.name,
          label: `+${amt} near beast companion (${ab.name})`,
        });
        pushBadge(abilityBadges, ab.id, `+${amt} Recovery (Near Beast)`);
      } else if (/\bwhen\s+you\s+make\s+a\s+recovery\s+roll\s+(?:on\s+a\s+starcraft|while\s+driving)[^.]*recover\s+(\d+)\s+additional\b/i.test(text)) {
        const m = text.match(/\brecover\s+(\d+)\s+additional\b/i);
        const amt = m ? parseInt(m[1], 10) : 5;
        const cond = /starcraft/i.test(text) ? 'on starcraft' : 'while driving';
        recoveryConditionalNotes.push({
          sourceKind: 'ability',
          sourceId: ab.id,
          sourceName: ab.name,
          label: `+${amt} ${cond} (${ab.name})`,
        });
        pushBadge(abilityBadges, ab.id, `+${amt} Recovery (${cond})`);
      } else if (/\bgain\s+a\s+free\s+ten-minute\s+recovery\s+roll\b/i.test(text)) {
        recoveryConditionalNotes.push({
          sourceKind: 'ability',
          sourceId: ab.id,
          sourceName: ab.name,
          label: `Free 10-Min recovery in sun/warmth (${ab.name})`,
        });
        pushBadge(abilityBadges, ab.id, 'Free 10m Recovery (Sun/Warmth)');
      } else if (/\bburrow\s+your\s+roots[^.]*\badd\s+\+(\d+)\s+to\s+the\s+points\s+regained\b/i.test(text)) {
        const m = text.match(/\badd\s+\+(\d+)\s+to\s+the\s+points\s+regained\b/i);
        const amt = m ? parseInt(m[1], 10) : 2;
        recoveryConditionalNotes.push({
          sourceKind: 'ability',
          sourceId: ab.id,
          sourceName: ab.name,
          label: `+${amt} recovery when rooted 1 min (${ab.name})`,
        });
        pushBadge(abilityBadges, ab.id, `+${amt} Recovery (Rooted)`);
      }

      // Recovery slot replacements (Push on Through, Totally Chill, Rapid Recovery)
      const rep = ab.mechanics?.replacesRecovery ?? extractedMech?.replacesRecovery;
      if (rep) {
        slotReplacements.push({
          replaces: rep.replaces,
          with: rep.with,
          label: rep.label ?? '1 Action',
          sourceKind: 'ability',
          sourceName: ab.name,
          sourceNote: `Upgraded by ${ab.name}`,
        });
        pushBadge(abilityBadges, ab.id, '10m → 1 Action Recovery');
      }
      if (
        /\byour\s+(?:one-hour|hour-long)\s+recovery(?:\s+roll)?\s+takes\s+(?:you\s+)?(?:only\s+)?ten\s+minutes\b/i.test(
          text
        )
      ) {
        slotReplacements.push({
          replaces: 'one_hour',
          with: 'ten_minute',
          label: '10 Min',
          sourceKind: 'ability',
          sourceName: ab.name,
          sourceNote: `Upgraded by ${ab.name} (was 1 Hour)`,
        });
        pushBadge(abilityBadges, ab.id, '1h → 10m Recovery');
      }

      // Disabled recovery slot (Golem Healing)
      if (/\bunable\s+to\s+use\s+the\s+first,\s+single-action\s+recovery\s+roll\b/i.test(text)) {
        disabledSlotDurations.push({
          duration: 'one_action',
          sourceName: ab.name,
        });
        pushBadge(abilityBadges, ab.id, 'No 1-Action Recovery');
      }

      // Extra recovery slots (Patient Recovery, Blaze Recovery, Untamed Recovery, Mind Surge 2026)
      if (/\byou\s+gain\s+an\s+extra\s+ten-minute\s+recovery(?:\s+roll)?\s+each\s+day\b/i.test(text)) {
        extraRecoverySlots.push({
          id: `rec_extra_${ab.id}`,
          duration: 'ten_minute',
          label: '10 Min (Extra)',
          sourceKind: 'ability',
          sourceName: ab.name,
          sourceNote: `Extra recovery from ${ab.name}`,
        });
        pushBadge(abilityBadges, ab.id, '+1 Extra 10m Recovery');
      } else if (
        /\bextra\s+one-action\s+recovery(?:\s+roll)?\s+each\s+day\s+that\s+can\s+only\s+be\s+used\s+to\s+replenish\s+your\s+intellect\s+pool\b/i.test(
          text
        )
      ) {
        extraRecoverySlots.push({
          id: `rec_extra_${ab.id}`,
          duration: 'one_action',
          label: '1 Action (Int)',
          sourceKind: 'ability',
          sourceName: ab.name,
          sourceNote: `Intellect-only extra recovery from ${ab.name}`,
        });
        pushBadge(abilityBadges, ab.id, '+1 Extra 1-Action (Intellect)');
      } else if (
        /\byou\s+(?:gain|have)\s+an\s+(?:additional|extra)\s+one-action\s+recovery(?:\s+roll)?\b/i.test(
          text
        )
      ) {
        extraRecoverySlots.push({
          id: `rec_extra_${ab.id}`,
          duration: 'one_action',
          label: '1 Action (Extra)',
          sourceKind: 'ability',
          sourceName: ab.name,
          sourceNote: `Extra recovery from ${ab.name}`,
        });
        pushBadge(abilityBadges, ab.id, '+1 Extra 1-Action Recovery');
      }
    }

    // --- 1h. Proficiencies & Armor Training ---
    const grantedProfs = ab.mechanics?.grantsProficiency ?? extractedMech?.grantsProficiency;
    if (grantedProfs?.length) {
      for (const p of grantedProfs) {
        addProficiency(p, 'ability', ab.id, ab.name);
      }
      pushBadge(abilityBadges, ab.id, 'Grants Proficiency');
    }

    if (!hasCost) {
      if (/\b(?:freely\s+use\s+firearms|practiced\s+with\s+guns)\b/i.test(text)) {
        customWeapons.push({
          sourceKind: 'ability',
          sourceId: ab.id,
          sourceName: ab.name,
          label: 'Firearms',
          keywords: ['gun', 'firearm', 'pistol', 'rifle', 'shotgun', 'revolver', 'blaster', 'smg', 'carbine'],
        });
        pushBadge(abilityBadges, ab.id, 'Freely Use Firearms');
      }
      if (/\bpracticed\s+with\s+swords\b/i.test(text)) {
        customWeapons.push({
          sourceKind: 'ability',
          sourceId: ab.id,
          sourceName: ab.name,
          label: 'Swords',
          keywords: ['sword', 'blade', 'rapier', 'katana', 'saber', 'sabre', 'scimitar', 'claymore', 'greatsword', 'longsword', 'shortsword'],
        });
        pushBadge(abilityBadges, ab.id, 'Freely Use Swords');
      }
      if (key === 'weapon master') {
        if (ab.selectedChoice?.trim()) {
          const ch = ab.selectedChoice.trim();
          const chLower = ch.toLowerCase();
          customWeapons.push({
            sourceKind: 'ability',
            sourceId: ab.id,
            sourceName: ab.name,
            label: ch,
            keywords: chLower.split(/[^a-z0-9]+/).filter((w) => w.length >= 3),
          });
          weaponDamageBonuses.push({
            sourceKind: 'ability',
            sourceId: ab.id,
            sourceName: ab.name,
            value: 1,
            matchTraits: chLower.split(/[^a-z0-9]+/).filter((w) => w.length >= 3),
            label: `+1 ${ab.name} (${ch})`,
          });
          pushBadge(abilityBadges, ab.id, `Freely Use & +1 dmg (${ch})`);
        } else {
          unconfiguredChoices.push({
            sourceKind: 'ability',
            sourceId: ab.id,
            sourceName: ab.name,
            label: `${ab.name}: choose weapon kind in Edit mode`,
          });
          pushBadge(abilityBadges, ab.id, 'Weapon Proficiency +1 dmg (Pick)');
        }
      }

      // CSRD Armor training -> reduces armor Dodge penalty in 2026 conversion
      if (/\breduce\s+the\s+speed\s+effort\s+cost\s+for\s+wearing\s+armor\s+to\s+0\b/i.test(text) || key === 'mastery in armor') {
        armorPenaltyReductionSources.push({
          sourceKind: 'ability',
          sourceId: ab.id,
          sourceName: ab.name,
          value: 2,
          label: `−2 Armor Dodge pen (${ab.name})`,
        });
        pushBadge(abilityBadges, ab.id, 'Reduces Armor Penalty');
      } else if (/\breduce\s+the\s+speed\s+cost\s+by\s+2\b/i.test(text) || key === 'experienced in armor') {
        armorPenaltyReductionSources.push({
          sourceKind: 'ability',
          sourceId: ab.id,
          sourceName: ab.name,
          value: 1,
          label: `−1 Armor Dodge pen (${ab.name})`,
        });
        pushBadge(abilityBadges, ab.id, 'Reduces Armor Penalty');
      }
    }

    // --- 1i. Passive Defense / Armor / Block / Dodge / Resist Modifiers ---
    if (!hasCost) {
      // Stone Body: +1 Block ease, inability in Dodge (-1)
      if (key === 'stone body') {
        addDefenseMod('block', {
          easeSteps: 1,
          sourceKind: 'ability',
          sourceId: ab.id,
          sourceName: ab.name,
          label: `+1 Block (${ab.name})`,
        });
        addDefenseMod('dodge', {
          hinderSteps: 1,
          sourceKind: 'ability',
          sourceId: ab.id,
          sourceName: ab.name,
          label: `−1 Dodge inability (${ab.name})`,
        });
        pushBadge(abilityBadges, ab.id, '+1 Block · −1 Dodge');
      }

      // Think Fast: Trained in Intellect defense (+1)
      if (key === 'think fast') {
        addDefenseMod('intellect_resist', {
          easeSteps: 1,
          sourceKind: 'ability',
          sourceId: ab.id,
          sourceName: ab.name,
          label: `+1 Resist (${ab.name})`,
        });
        pushBadge(abilityBadges, ab.id, 'Trained Intellect Defense');
      }

      // Tower of Will: CRD grants +1 asset to Intellect defense; CSRD grants trained (+1)
      if (key === 'tower of will') {
        if (/\basset\s+to\s+intellect\s+defense\b/i.test(text)) {
          addDefenseMod('intellect_resist', {
            assetSteps: 1,
            sourceKind: 'ability',
            sourceId: ab.id,
            sourceName: ab.name,
            label: `+1 asset Resist (${ab.name})`,
          });
        } else if (/\btrained\s+in\s+intellect\s+defense\b/i.test(text)) {
          addDefenseMod('intellect_resist', {
            easeSteps: 1,
            sourceKind: 'ability',
            sourceId: ab.id,
            sourceName: ab.name,
            label: `+1 Resist (${ab.name})`,
          });
        }
      }

      // Trained Without Armor (CSRD): +1 Speed defense (Dodge) when not wearing armor
      if (/\btrained\s+in\s+speed\s+defense\s+tasks\s+when\s+not\s+wearing\s+armor\b/i.test(text)) {
        if (!wearingArmor) {
          addDefenseMod('dodge', {
            easeSteps: 1,
            sourceKind: 'ability',
            sourceId: ab.id,
            sourceName: ab.name,
            label: `+1 Dodge (${ab.name})`,
            qualifier: 'unarmored',
          });
          pushBadge(abilityBadges, ab.id, 'Active · +1 Dodge (Unarmored)');
        } else {
          pushBadge(abilityBadges, ab.id, '+1 Dodge When Unarmored');
        }
      }

      // CSRD passive "+X to Armor" -> converted to +X Block (Might) ease in 2026 rules!
      for (const sentence of extractSentences(text)) {
        if (isTemporaryFormOrConditionalPoolSentence(sentence)) continue;
        if (/\b(?:drone|beast|ally|allies|power\s+armor|ice\s+armor|force\s+field\s+shield)\b/i.test(sentence)) {
          continue;
        }
        // Damage-type-specific armor (e.g. "+5 Armor against acid/cold/fire/poison/Intellect damage") -> Resistance badge, NOT general Block!
        const specificArmorMatch = sentence.match(
          /\b(?:gain|have|grant(?:s)?\s+you|provides?\s+you\s+with)\s+(?:a\s+special\s+)?\+?(\d+)\s+(?:to\s+)?armor\s+against\s+([^.;]+)/i
        );
        if (specificArmorMatch) {
          const amt = parseInt(specificArmorMatch[1], 10);
          const against = specificArmorMatch[2].trim().replace(/\.$/, '');
          if (/\bany\s+kind\s+of\s+physical\s+damage\b/i.test(against)) {
            // Tough It Out: general physical armor -> +1 Block
            addDefenseMod('block', {
              easeSteps: amt,
              sourceKind: 'ability',
              sourceId: ab.id,
              sourceName: ab.name,
              label: `+${amt} Block (${ab.name})`,
            });
            pushBadge(abilityBadges, ab.id, `+${amt} Block (Legacy Armor)`);
          } else {
            resistances.push({
              sourceKind: 'ability',
              sourceId: ab.id,
              sourceName: ab.name,
              label: `+${amt} Armor vs ${against}`,
              detail: ab.name,
            });
            pushBadge(abilityBadges, ab.id, `+${amt} Armor vs ${against.slice(0, 24)}`);
          }
          continue;
        }

        // General passive "+X to Armor" (conditional on unarmored / armored / shield, or unconditional)
        const genArmorMatch = sentence.match(
          /\b(?:gain|have|grant(?:s)?\s+you|gives?\s+you|provides?\s+you\s+with)\s+(?:an\s+additional\s+)?\+(\d+)\s+(?:to\s+)?armor\b/i
        );
        if (genArmorMatch) {
          const amt = parseInt(genArmorMatch[1], 10);
          if (amt > 0 && amt <= 4) {
            const requiresUnarmored = /\bif\s+you\s+do\s+not\s+wear\s+physical\s+armor\b/i.test(sentence);
            const requiresArmored = /\bwhen\s+(?:you\s+)?wear(?:ing)?\s+armor\b/i.test(sentence);
            const requiresShield = /\bwhile\s+you\s+are\s+using\s+a\s+shield\b/i.test(sentence);

            const met =
              (!requiresUnarmored || !wearingArmor) &&
              (!requiresArmored || wearingArmor) &&
              (!requiresShield || usingShield);

            const qualifier = requiresUnarmored
              ? 'unarmored'
              : requiresArmored
                ? 'wearing armor'
                : requiresShield
                  ? 'with shield'
                  : undefined;

            if (met) {
              addDefenseMod('block', {
                easeSteps: amt,
                sourceKind: 'ability',
                sourceId: ab.id,
                sourceName: ab.name,
                label: `+${amt} Block (${ab.name})`,
                qualifier,
              });
              pushBadge(
                abilityBadges,
                ab.id,
                `+${amt} Block${qualifier ? ` (${qualifier})` : ''}`
              );
            } else {
              pushBadge(
                abilityBadges,
                ab.id,
                `+${amt} Block (${qualifier ?? 'conditional'})`
              );
            }
          }
        }
      }
    }

    // --- 1j. Passive Weapon / Unarmed Damage Bonuses ---
    const mechWpn = ab.mechanics?.weaponDamageBonus ?? extractedMech?.weaponDamageBonus;
    if (mechWpn && mechWpn.value > 0) {
      const traits =
        mechWpn.filterTraits && mechWpn.filterTraits.length > 0
          ? mechWpn.filterTraits.map((t) => t.toLowerCase())
          : ['any'];
      weaponDamageBonuses.push({
        sourceKind: 'ability',
        sourceId: ab.id,
        sourceName: ab.name,
        value: mechWpn.value,
        matchTraits: traits,
        label: `+${mechWpn.value} ${ab.name}`,
        fromMechanics: !!ab.mechanics?.weaponDamageBonus,
      });
    }

    // --- 1k. Passive Wound Resistances & Immunities ---
    if (!hasCost) {
      if (/\breduce\s+the\s+severity\s+of\s+wounds?\s+(?:you\s+take\s+)?from\s+([^.]+?)\s+by\s+(one|two|three|\d+)\s+steps?\b/i.test(text)) {
        const m = text.match(
          /\breduce\s+the\s+severity\s+of\s+wounds?\s+(?:you\s+take\s+)?from\s+([^.]+?)\s+by\s+(one|two|three|\d+)\s+steps?\b/i
        );
        if (m && !/\bwhile\s+(?:you\s+are\s+shrouded|active)\b/i.test(text)) {
          const src = ab.selectedChoice?.trim() || m[1].trim();
          const steps = parseCount(m[2]);
          resistances.push({
            sourceKind: 'ability',
            sourceId: ab.id,
            sourceName: ab.name,
            label: `−${steps} wound step vs ${src}`,
            detail: ab.name,
          });
          pushBadge(abilityBadges, ab.id, `Resist: ${src.slice(0, 22)}`);
        }
      } else if (
        /\bwhen\s+you\s+take\s+a\s+wound\s+from\s+a\s+fall,\s+reduce\s+its\s+severity\s+by\s+one\s+step\b/i.test(
          text
        ) ||
        /\breduce\s+your\s+falling\s+damage\s+by\s+one\s+wound\s+severity\b/i.test(text)
      ) {
        resistances.push({
          sourceKind: 'ability',
          sourceId: ab.id,
          sourceName: ab.name,
          label: '−1 wound step vs falling',
          detail: ab.name,
        });
        pushBadge(abilityBadges, ab.id, 'Resist: Falling');
      } else if (
        /\bchoose\s+either\s+electricity\s+or\s+sonic\s+energy\b/i.test(text)
      ) {
        const src = ab.selectedChoice?.trim() || 'electricity/sonic';
        resistances.push({
          sourceKind: 'ability',
          sourceId: ab.id,
          sourceName: ab.name,
          label: `−1 wound step vs ${src}`,
          detail: ab.name,
        });
        pushBadge(abilityBadges, ab.id, `Resist: ${src}`);
      }

      if (/\bimmune\s+to\s+mental\s+influence,\s+fear,\s+and\s+possession\b/i.test(text)) {
        resistances.push({
          sourceKind: 'ability',
          sourceId: ab.id,
          sourceName: ab.name,
          label: 'Immune: fear, mental control, possession',
          detail: ab.name,
        });
        pushBadge(abilityBadges, ab.id, 'Mental/Fear Immunity');
      } else if (/\bimmunity\s+from\s+the\s+effects\s+of\s+fear,\s+mental\s+control,\s+disease,\s+and\s+poison\b/i.test(text)) {
        resistances.push({
          sourceKind: 'ability',
          sourceId: ab.id,
          sourceName: ab.name,
          label: 'Immune: fear, mental control, disease, poison',
          detail: ab.name,
        });
        pushBadge(abilityBadges, ab.id, 'Fear/Poison/Disease Immunity');
      } else if (/\bimmune\s+to\s+diseases\s*\([^)]*mutations/i.test(text)) {
        resistances.push({
          sourceKind: 'ability',
          sourceId: ab.id,
          sourceName: ab.name,
          label: 'Immune: diseases & mutations',
          detail: ab.name,
        });
        pushBadge(abilityBadges, ab.id, 'Disease/Mutation Immunity');
      } else if (/\bimmune\s+to\s+natural\s+diseases\b/i.test(text)) {
        resistances.push({
          sourceKind: 'ability',
          sourceId: ab.id,
          sourceName: ab.name,
          label: 'Immune: natural diseases',
          detail: ab.name,
        });
        pushBadge(abilityBadges, ab.id, 'Disease Immunity');
      }
      if (/\bcannot\s+be\s+forced\s+to\s+flee\s+against\s+your\s+will\b/i.test(text)) {
        resistances.push({
          sourceKind: 'ability',
          sourceId: ab.id,
          sourceName: ab.name,
          label: 'Immune: forced fleeing / fear',
          detail: ab.name,
        });
        pushBadge(abilityBadges, ab.id, 'Fear/Flee Immunity');
      }
      if (/\bsuffer\s+no\s+ill\s+effects\s+from\s+vacuum\s+or\s+extreme\s+temperatures\b/i.test(text)) {
        resistances.push({
          sourceKind: 'ability',
          sourceId: ab.id,
          sourceName: ab.name,
          label: 'Immune: vacuum & extreme temps',
          detail: ab.name,
        });
        pushBadge(abilityBadges, ab.id, 'Vacuum/Temp Immunity');
      }
      if (/\byour\s+attacks\s+ignore\s+(\d+)\s+points?\s+of\s+your\s+opponent'?s\s+armor\b/i.test(text)) {
        const m = text.match(/\bignore\s+(\d+)\s+points?\s+of\s+your\s+opponent'?s\s+armor\b/i);
        if (m) {
          pushBadge(abilityBadges, ab.id, `Ignores ${m[1]} Armor`);
        }
      }
      if (/\bshield,\s+it\s+can\s+take\s+one\s+more\s+moderate\s+wound\b/i.test(text)) {
        pushBadge(abilityBadges, ab.id, '+1 Shield Moderate Wound');
      }
      if (/\bignore\s+or\s+countermand\s+the\s+gm\s+intrusion\s+for\s+that\s+roll\b/i.test(text)) {
        noGmiOnNaturalOne.push({
          sourceKind: 'ability',
          sourceId: ab.id,
          sourceName: ab.name,
          label: `No GMI on 1 (${ab.name}: ${ab.selectedChoice?.trim() || 'chosen weapon'})`,
          attacks: true,
        });
        pushBadge(abilityBadges, ab.id, 'No GMI on 1 (Weapon)');
      }
      if (
        /\bwhen\s+you\s+are\s+impaired\s+or\s+debilitated\s+on\s+the\s+damage\s+track,\s+might-based\s+tasks\s+and\s+defense\s+rolls\s+you\s+attempt\s+are\s+eased\b/i.test(
          text
        )
      ) {
        if (character.wounds.major.current >= 1) {
          addDefenseMod('block', {
            easeSteps: 1,
            sourceKind: 'ability',
            sourceId: ab.id,
            sourceName: ab.name,
            label: `+1 Block (${ab.name}, wounded)`,
            qualifier: 'while impaired',
          });
          addDefenseMod('might_endure', {
            easeSteps: 1,
            sourceKind: 'ability',
            sourceId: ab.id,
            sourceName: ab.name,
            label: `+1 Endure (${ab.name}, wounded)`,
            qualifier: 'while impaired',
          });
          pushBadge(abilityBadges, ab.id, 'Active · +1 Might/Defense');
        } else {
          pushBadge(abilityBadges, ab.id, '+1 Might/Defense When Wounded');
        }
      }
    }
  }

  // ==========================================================================
  // 2. Non-Depleted Artifacts
  // ==========================================================================
  for (const art of character.artifacts) {
    if (art.depleted) continue;
    const text = (art.effect ?? '').trim();
    const level = Math.max(1, art.level || 1);

    // --- 2a. Permanent/Worn Max Pool Bonuses ---
    // Belt of Strength, Crown of the Mind, Gloves of Agility:
    // "increases the wearer's maximum Might/Intellect/Speed Pool by 5 (or by 7 if the artifact is level 6 or higher)"
    const scaledPoolMatch = text.match(
      /\bincreases?\s+(?:the\s+wearer'?s|the\s+user'?s|your)\s+maximum\s+(might|speed|intellect)\s+pool\s+by\s+(\d+)(?:\s*\(\s*or\s+(?:by\s+)?(\d+)\s+if\s+the\s+artifact\s+is\s+level\s+(\d+)\s+or\s+higher\s*\))?/i
    );
    if (scaledPoolMatch) {
      const stat = scaledPoolMatch[1].toLowerCase() as StatName;
      const baseAmt = parseInt(scaledPoolMatch[2], 10);
      const highAmt = scaledPoolMatch[3] ? parseInt(scaledPoolMatch[3], 10) : baseAmt;
      const threshold = scaledPoolMatch[4] ? parseInt(scaledPoolMatch[4], 10) : 99;
      const amt = level >= threshold ? highAmt : baseAmt;
      poolSources[stat].push({
        sourceKind: 'artifact',
        sourceId: art.id,
        sourceName: art.name,
        value: amt,
        label: `+${amt} ${art.name}`,
      });
      pushBadge(
        artifactBadges,
        art.id,
        `+${amt} ${stat[0].toUpperCase() + stat.slice(1)} Pool`
      );
    }

    // Metabolism Bud: "permanently raises the host's Speed Pool maximum by 5 points"
    const hostPoolMatch = text.match(
      /\bpermanently\s+raises?\s+the\s+host'?s\s+(might|speed|intellect)\s+pool\s+maximum\s+by\s+(\d+)\b/i
    );
    if (hostPoolMatch) {
      const stat = hostPoolMatch[1].toLowerCase() as StatName;
      const amt = parseInt(hostPoolMatch[2], 10);
      poolSources[stat].push({
        sourceKind: 'artifact',
        sourceId: art.id,
        sourceName: art.name,
        value: amt,
        label: `+${amt} ${art.name}`,
      });
      pushBadge(
        artifactBadges,
        art.id,
        `+${amt} ${stat[0].toUpperCase() + stat.slice(1)} Pool`
      );
    }

    // Steadfast Tin Soldier: "permanently increases the user's maximum Speed Pool or Might Pool (user's choice) by 5 points (or 7 points if the artifact is level 6 or higher)"
    const choicePoolMatch = text.match(
      /\bincreases?\s+the\s+user'?s\s+maximum\s+(might|speed|intellect)\s+pool\s+or\s+(might|speed|intellect)\s+pool[^.]*?\bby\s+(\d+)\s+points?(?:\s*\(\s*or\s+(\d+)\s+points?\s+if\s+the\s+artifact\s+is\s+level\s+(\d+)\s+or\s+higher\s*\))?/i
    );
    if (choicePoolMatch) {
      const s1 = choicePoolMatch[1].toLowerCase() as StatName;
      const s2 = choicePoolMatch[2].toLowerCase() as StatName;
      const baseAmt = parseInt(choicePoolMatch[3], 10);
      const highAmt = choicePoolMatch[4] ? parseInt(choicePoolMatch[4], 10) : baseAmt;
      const threshold = choicePoolMatch[5] ? parseInt(choicePoolMatch[5], 10) : 99;
      const amt = level >= threshold ? highAmt : baseAmt;
      const noteChoice = parseStatChoice(art.notes);
      if (noteChoice && (noteChoice === s1 || noteChoice === s2)) {
        poolSources[noteChoice].push({
          sourceKind: 'artifact',
          sourceId: art.id,
          sourceName: art.name,
          value: amt,
          label: `+${amt} ${art.name}`,
        });
        pushBadge(
          artifactBadges,
          art.id,
          `+${amt} ${noteChoice[0].toUpperCase() + noteChoice.slice(1)} Pool`
        );
      } else {
        pushBadge(artifactBadges, art.id, `+${amt} ${s1}/${s2} Pool (Note Stat)`);
      }
    }

    // --- 2b. Cypher Storage Artifacts (do not count against cypher limit) ---
    if (/\bdo\s+not\s+count\s+against\s+(?:a\s+character'?s|the\s+user'?s|the)\s+(?:cypher\s+)?limit\b/i.test(text)) {
      let capacity = 0;
      let qualifier = 'in artifact';
      if (/\bup\s+to\s+one\s+cypher\s+per\s+artifact\s+level\b/i.test(text) || /\bequal\s+to\s+the\s+artifact\s+level\b/i.test(text)) {
        capacity = level;
        qualifier = `stored in ${art.name}`;
      } else if (/\bstores?\s+up\s+to\s+(one|two|three|four|five|six|\d+)\s+cypher\s+apps?\b/i.test(text)) {
        const m = text.match(/\bstores?\s+up\s+to\s+(one|two|three|four|five|six|\d+)\s+cypher\s+apps?\b/i);
        capacity = parseCount(m?.[1]);
        qualifier = 'app cyphers';
      } else if (/\bhold\s+a\s+single\s+item\b/i.test(text)) {
        capacity = 1;
        qualifier = `stored in ${art.name}`;
      }
      if (capacity > 0) {
        cypherConditionalSources.push({
          sourceKind: 'artifact',
          sourceId: art.id,
          sourceName: art.name,
          value: capacity,
          label: `+${capacity} (${art.name})`,
          qualifier,
        });
        pushBadge(artifactBadges, art.id, `+${capacity} Cypher Storage`);
      }
    }

    // --- 2c. Extra Recovery Roll Artifact (Red Cap) ---
    if (/\bgains?\s+an\s+extra\s+recovery\s+roll\s+each\s+day\b/i.test(text)) {
      extraRecoverySlots.push({
        id: `rec_extra_${art.id}`,
        duration: 'one_action',
        label: 'Free (Red Cap)',
        sourceKind: 'artifact',
        sourceName: art.name,
        sourceNote: `Extra recovery from ${art.name}`,
      });
      pushBadge(artifactBadges, art.id, '+1 Extra Recovery');
    }

    // --- 2d. Passive Defense / Armor / Resistance Artifacts ---
    // Wonder Onesie & Shirt of Nettles: light armor (1) + additional +1/+2 (or +2/+3 at lvl 9+)
    const lightPlusArmorMatch = text.match(
      /\bacts?\s+as\s+light\s+armor,\s+but\s+grants?\s+an\s+additional\s+\+(\d+)\s+armor\s*\(\s*\+(\d+)\s+if\s+the\s+artifact\s+is\s+level\s+(\d+)\s+or\s+higher\s*\)/i
    );
    if (lightPlusArmorMatch) {
      const baseExtra = parseInt(lightPlusArmorMatch[1], 10);
      const highExtra = parseInt(lightPlusArmorMatch[2], 10);
      const threshold = parseInt(lightPlusArmorMatch[3], 10);
      const totalArmor = 1 + (level >= threshold ? highExtra : baseExtra);
      addDefenseMod('block', {
        easeSteps: totalArmor,
        sourceKind: 'artifact',
        sourceId: art.id,
        sourceName: art.name,
        label: `+${totalArmor} Block (${art.name})`,
      });
      pushBadge(artifactBadges, art.id, `+${totalArmor} Block (Armor)`);
    } else if (/\bfunctions?\s+normally\s+as\s+light\s+armor\b/i.test(text)) {
      addDefenseMod('block', {
        easeSteps: 1,
        sourceKind: 'artifact',
        sourceId: art.id,
        sourceName: art.name,
        label: `+1 Block (${art.name})`,
      });
      pushBadge(artifactBadges, art.id, '+1 Block (Light Armor)');
    } else if (
      /\bgrants?\s+an\s+additional\s+\+(\d+)\s+armor(?:\s*\(\s*or\s+\+(\d+)\s+if\s+the\s+artifact\s+is\s+level\s+(\d+)\s+or\s+higher\s*\))?\s+beyond\s+what\s+it\s+would\s+normally\s+provide\b/i.test(
        text
      )
    ) {
      const m = text.match(
        /\bgrants?\s+an\s+additional\s+\+(\d+)\s+armor(?:\s*\(\s*or\s+\+(\d+)\s+if\s+the\s+artifact\s+is\s+level\s+(\d+)\s+or\s+higher\s*\))?/i
      );
      if (m) {
        const baseExtra = parseInt(m[1], 10);
        const highExtra = m[2] ? parseInt(m[2], 10) : baseExtra;
        const threshold = m[3] ? parseInt(m[3], 10) : 99;
        const amt = level >= threshold ? highExtra : baseExtra;
        addDefenseMod('block', {
          easeSteps: amt,
          sourceKind: 'artifact',
          sourceId: art.id,
          sourceName: art.name,
          label: `+${amt} Block (${art.name})`,
        });
        pushBadge(artifactBadges, art.id, `+${amt} Extra Block`);
      }
    } else if (/\bthe\s+cloak\s+provides\s+\+(\d+)\s+armor\b/i.test(text)) {
      const m = text.match(/\bthe\s+cloak\s+provides\s+\+(\d+)\s+armor\b/i);
      if (m) {
        const amt = parseInt(m[1], 10);
        addDefenseMod('block', {
          easeSteps: amt,
          sourceKind: 'artifact',
          sourceId: art.id,
          sourceName: art.name,
          label: `+${amt} Block (${art.name})`,
        });
        pushBadge(artifactBadges, art.id, `+${amt} Block`);
      }
    }

    // Mastercraft Armor: asset for Speed defense (Dodge)
    if (/\bgrants?\s+its\s+wearer\s+an\s+asset\s+for\s+speed\s+defense\s+rolls?\b/i.test(text)) {
      addDefenseMod('dodge', {
        assetSteps: 1,
        sourceKind: 'artifact',
        sourceId: art.id,
        sourceName: art.name,
        label: `+1 asset Dodge (${art.name})`,
      });
      pushBadge(artifactBadges, art.id, '+1 Asset Dodge');
    }

    // Wonder Onesie: asset on all Intellect defense rolls
    if (/\basset\s+on\s+all\s+intellect\s+defense\s+rolls?\b/i.test(text)) {
      addDefenseMod('intellect_resist', {
        assetSteps: 1,
        sourceKind: 'artifact',
        sourceId: art.id,
        sourceName: art.name,
        label: `+1 asset Resist (${art.name})`,
      });
      pushBadge(artifactBadges, art.id, '+1 Asset Intellect Def');
    }

    // Mindshield Helmet: 3 Armor vs Intellect damage + attempts to affect mind hindered (1, or 2 at lvl 7+)
    if (/\bgains?\s+(\d+)\s+armor\s+that\s+protects\s+against\s+intellect\s+damage\s+only\b/i.test(text)) {
      const m = text.match(/\bgains?\s+(\d+)\s+armor\s+that\s+protects\s+against\s+intellect\s+damage\s+only\b/i);
      const armorAmt = m ? parseInt(m[1], 10) : 3;
      const resistSteps = level >= 7 ? 2 : 1;
      addDefenseMod('intellect_resist', {
        easeSteps: resistSteps,
        sourceKind: 'artifact',
        sourceId: art.id,
        sourceName: art.name,
        label: `+${resistSteps} Resist (${art.name})`,
      });
      resistances.push({
        sourceKind: 'artifact',
        sourceId: art.id,
        sourceName: art.name,
        label: `+${armorAmt} Armor vs Intellect damage`,
        detail: art.name,
      });
      pushBadge(artifactBadges, art.id, `+${resistSteps} Intellect Def · +${armorAmt} Int Armor`);
    }

    // Rainbow Suspenders: +1 Armor against Intellect damage
    if (/\bprovide\s+\+(\d+)\s+armor\s+against\s+intellect\s+damage\b/i.test(text)) {
      const m = text.match(/\bprovide\s+\+(\d+)\s+armor\s+against\s+intellect\s+damage\b/i);
      const amt = m ? parseInt(m[1], 10) : 1;
      resistances.push({
        sourceKind: 'artifact',
        sourceId: art.id,
        sourceName: art.name,
        label: `+${amt} Armor vs Intellect damage`,
        detail: art.name,
      });
      pushBadge(artifactBadges, art.id, `+${amt} Int Armor`);
    }

    // Shirt of Nettles: cannot be shapeshifted
    if (/\bcan't\s+be\s+shapeshifted\s+against\s+their\s+will\b/i.test(text)) {
      resistances.push({
        sourceKind: 'artifact',
        sourceId: art.id,
        sourceName: art.name,
        label: 'Immune: unwilling shapeshift',
        detail: art.name,
      });
    }

    // Military Exoskeleton: powered 1 hr -> +1 Might Edge & +1 Speed Edge
    if (/\bwearer\s+has\s+\+1\s+to\s+their\s+speed\s+edge\s+and\s+\+1\s+to\s+their\s+might\s+edge\b/i.test(text)) {
      pushBadge(artifactBadges, art.id, 'Powered (1h): +1 Might & Speed Edge');
    }
  }

  // ==========================================================================
  // 3. Species, Type & Descriptors (from sentence + optional catalog packs)
  // ==========================================================================
  const crdPack = options?.crdPack;
  const csrdPack = options?.csrdPack;

  // --- 3a. Species ---
  const speciesRef = character.sentence.species;
  const speciesName = normName(speciesRef?.name);
  const catalogSpecies =
    speciesRef && crdPack
      ? crdPack.species.find(
          (s) => s.id === speciesRef.id || normName(s.name) === speciesName
        )
      : undefined;

  if (speciesRef?.name) {
    const spId = speciesRef.id || `sp_${speciesName}`;
    // Dwarf: +1 to recovery rolls
    const hasDwarfRec =
      speciesName === 'dwarf' ||
      /\bdwarf\b/i.test(speciesRef.name) ||
      (catalogSpecies?.benefits ?? []).some((b) => /\+1\s+to\s+recovery\s+rolls?/i.test(b));
    if (hasDwarfRec) {
      recoveryBonusSources.push({
        sourceKind: 'species',
        sourceId: spId,
        sourceName: speciesRef.name,
        value: 1,
        label: `+1 ${speciesRef.name} (Species)`,
      });
    }

    // D'nec: +1 additional Intellect point on recovery
    const hasDnecRec =
      speciesName === "d'nec" ||
      (catalogSpecies?.benefits ?? []).some((b) =>
        /\brecover\s+1\s+additional\s+point\s+to\s+your\s+intellect\s+pool\b/i.test(b)
      );
    if (hasDnecRec) {
      perStatRecovery.intellect.push({
        sourceKind: 'species',
        sourceId: spId,
        sourceName: speciesRef.name,
        value: 1,
        label: `+1 Intellect (${speciesRef.name})`,
      });
    }

    // Species extraMinorWounds (Drakain, Orc, Prota):
    // - If already baked into baseMax (wizard-built: max > 3), show informational baseBreakdown (no double-count).
    // - If NOT baked into baseMax (blank editor / species edited directly: max <= 3), dynamically add to woundBonusSources!
    const spExtraMinor =
      catalogSpecies?.extraMinorWounds ??
      (['drakain', 'orc', 'prota'].includes(speciesName) ? 1 : 0);
    if (spExtraMinor > 0) {
      if (character.wounds.minor.max > 3) {
        woundBaseBreakdown.minor.push({
          sourceKind: 'species',
          sourceId: spId,
          sourceName: speciesRef.name,
          value: spExtraMinor,
          label: `+${spExtraMinor} ${speciesRef.name} (Species)`,
        });
      } else {
        woundBonusSources.minor.push({
          sourceKind: 'species',
          sourceId: spId,
          sourceName: speciesRef.name,
          value: spExtraMinor,
          label: `+${spExtraMinor} ${speciesRef.name} (Species)`,
        });
      }
    }

    // Species wound resistance (Aarak: falling, Hellborn: fire & heat, Zantari: ice & cold)
    const spRes =
      catalogSpecies?.resistance ??
      (speciesName === 'aarak'
        ? 'falling'
        : speciesName === 'hellborn'
          ? 'fire and heat'
          : speciesName === 'zantari'
            ? 'ice and cold'
            : undefined);
    if (spRes) {
      resistances.push({
        sourceKind: 'species',
        sourceId: spId,
        sourceName: speciesRef.name,
        label: `−1 wound step vs ${spRes}`,
        detail: `${speciesRef.name} (Species)`,
      });
    }

    // Species No-GMI on natural 1 (Aarak, Cyborg, Dragonfolk, Elf, Gnome, Halfling, Mutant, Rigellian, Stelan, Vendeer)
    const SPECIES_NO_GMI_FALLBACK: Record<string, string> = {
      aarak: 'dodge',
      cyborg: 'Might defense',
      dragonfolk: 'block',
      elf: 'Intellect defense',
      gnome: 'dodge',
      halfling: 'Stealth',
      mutant: 'Might defense',
      rigellian: 'Athletics',
      stelan: 'Intellect defense',
      vendeer: 'Recognizing motive',
    };
    const noGmiRaw = catalogSpecies?.noGmiDefense ?? SPECIES_NO_GMI_FALLBACK[speciesName];
    if (noGmiRaw) {
      const lowerNoGmi = noGmiRaw.toLowerCase();
      let defenseKind: DefenseKind | undefined;
      if (lowerNoGmi === 'dodge') defenseKind = 'dodge';
      else if (lowerNoGmi === 'block') defenseKind = 'block';
      else if (lowerNoGmi.includes('might')) defenseKind = 'might_endure';
      else if (lowerNoGmi.includes('intellect')) defenseKind = 'intellect_resist';
      noGmiOnNaturalOne.push({
        sourceKind: 'species',
        sourceId: spId,
        sourceName: speciesRef.name,
        label: `No GMI on 1: ${noGmiRaw} (${speciesRef.name})`,
        ...(defenseKind ? { defenseKind } : { skillKeyword: lowerNoGmi }),
      });
    }

    // Species +1 weapon/attack damage (OG-CRD speciesList.damage is +1 damage, NOT trained Attacking!)
    const SPECIES_DAMAGE_FALLBACK: Record<string, string> = {
      cyborg: 'melee attacks via conducted electricity',
      "d'nec": 'light ranged energy weapons',
      dragonfolk: 'your chosen energy—for example, acid, cold, or fire',
      drakain: 'bladed weapons (or high-tech versions of the same)',
      dwarf: 'axes',
      elf: 'bows',
      gnome: 'light melee weapons',
      halfling: 'light thrown weapons',
      hellborn: 'unarmed attacks',
      orc: 'heavy melee weapons',
      rigellian: 'ranged projectile weapons',
      vendeer: 'spears (or high-tech versions of the same)',
      zantari: 'ranged energy weapons',
    };
    const spDmgRaw = catalogSpecies?.damage ?? SPECIES_DAMAGE_FALLBACK[speciesName];
    if (spDmgRaw) {
      const lowerDmg = spDmgRaw.toLowerCase();
      let entry: Omit<WeaponDamageBonusEntry, 'sourceKind' | 'sourceId' | 'sourceName' | 'value' | 'label'> | null = null;
      if (/\baxes?\b/.test(lowerDmg)) {
        entry = { matchTraits: ['axe', 'axes', 'hatchet', 'greataxe', 'battleaxe', 'handaxe', 'tomahawk'] };
      } else if (/\bbows?\b/.test(lowerDmg)) {
        entry = { matchTraits: ['bow', 'bows', 'longbow', 'shortbow', 'crossbow', 'recurve'] };
      } else if (/\bspears?\b/.test(lowerDmg)) {
        entry = { matchTraits: ['spear', 'spears', 'javelin', 'pike', 'halberd', 'lance', 'trident', 'glaive'] };
      } else if (/\bbladed\b/.test(lowerDmg)) {
        entry = { matchTraits: ['bladed'] };
      } else if (/\bunarmed\b/.test(lowerDmg)) {
        entry = { matchTraits: ['unarmed'] };
      } else if (/\bthrown\b/.test(lowerDmg)) {
        entry = {
          matchTraits: ['thrown'],
          ...(lowerDmg.includes('light') ? { requiredWeight: 'light' as const } : {}),
        };
      } else if (/\benergy\b/.test(lowerDmg) && !lowerDmg.includes('chosen energy')) {
        entry = {
          matchTraits: ['energy', 'laser', 'plasma', 'blaster', 'phaser', 'beam', 'ray', 'ion', 'pulse'],
          ...(lowerDmg.includes('light') ? { requiredWeight: 'light' as const } : {}),
          ...(lowerDmg.includes('ranged') ? { requiredMode: 'ranged' as const } : {}),
        };
      } else if (/\bprojectile\b/.test(lowerDmg)) {
        entry = {
          matchTraits: ['gun', 'bow', 'crossbow', 'sling', 'pistol', 'rifle', 'shotgun', 'revolver', 'carbine', 'smg', 'sniper', 'firearm', 'dart', 'blowgun'],
          requiredMode: 'ranged',
        };
      } else if (/\bmelee\b/.test(lowerDmg)) {
        entry = {
          matchTraits: ['melee'],
          requiredMode: 'melee',
          ...(lowerDmg.includes('light')
            ? { requiredWeight: 'light' as const }
            : lowerDmg.includes('heavy')
              ? { requiredWeight: 'heavy' as const }
              : {}),
        };
      } else if (lowerDmg.includes('chosen energy')) {
        const energyChoiceMatch = (character.notes ?? '').match(
          /species\s+damage\s*\([^)]*\)\s*:\s*\+1\s+damage\s+with\s+(acid|cold|fire|flame|heat|ice|frost|lightning|electricity|electric|sonic|thunder|radiant|necrotic|poison|plasma|laser)\b/i
        );
        if (energyChoiceMatch) {
          const chosen = energyChoiceMatch[1].toLowerCase();
          weaponDamageBonuses.push({
            sourceKind: 'species',
            sourceId: spId,
            sourceName: speciesRef.name,
            value: 1,
            matchTraits: [chosen, 'energy'],
            label: `+1 dmg (${speciesRef.name}: ${chosen})`,
          });
        } else {
          unconfiguredChoices.push({
            sourceKind: 'species',
            sourceId: spId,
            sourceName: speciesRef.name,
            label: `${speciesRef.name}: +1 damage with chosen energy (e.g. acid, cold, or fire) — set "Species damage (${speciesRef.name}): +1 damage with <energy>" in Notes`,
          });
        }
      }
      if (entry) {
        weaponDamageBonuses.push({
          sourceKind: 'species',
          sourceId: spId,
          sourceName: speciesRef.name,
          value: 1,
          label: `+1 dmg (${speciesRef.name}: ${spDmgRaw})`,
          ...entry,
        });
      }
    }
  }

  // --- 3b. Type ---
  const typeRef = character.sentence.type;
  const typeName = normName(typeRef?.name);
  const catalogType =
    typeRef && crdPack
      ? crdPack.types.find(
          (t) => t.id === typeRef.id || normName(t.name) === typeName
        )
      : undefined;

  if (typeRef?.name && catalogType) {
    // Informational base wound breakdown (already baked into character.wounds.*.max by wizard)
    if (catalogType.woundsBonus.minor > 0 && character.wounds.minor.max > 3) {
      woundBaseBreakdown.minor.push({
        sourceKind: 'type',
        sourceId: typeRef.id || catalogType.id,
        sourceName: typeRef.name,
        value: catalogType.woundsBonus.minor,
        label: `+${catalogType.woundsBonus.minor} ${typeRef.name} (Type)`,
      });
    }
    if (catalogType.woundsBonus.moderate > 0 && character.wounds.moderate.max > 3) {
      woundBaseBreakdown.moderate.push({
        sourceKind: 'type',
        sourceId: typeRef.id || catalogType.id,
        sourceName: typeRef.name,
        value: catalogType.woundsBonus.moderate,
        label: `+${catalogType.woundsBonus.moderate} ${typeRef.name} (Type)`,
      });
    }

    // Type customWeapons (Axe Fighter -> axes, Knife Fighter -> knives, Sword Fighter -> swords)
    for (const cw of catalogType.customWeapons ?? []) {
      const lower = cw.toLowerCase();
      const kw =
        lower === 'axes'
          ? ['axe', 'axes', 'hatchet', 'greataxe', 'battleaxe', 'tomahawk']
          : lower === 'knives'
            ? ['knife', 'knives', 'dagger', 'dirk', 'stiletto', 'kukri']
            : lower === 'swords'
              ? ['sword', 'swords', 'rapier', 'katana', 'saber', 'sabre', 'scimitar', 'longsword', 'shortsword', 'greatsword']
              : [lower];
      customWeapons.push({
        sourceKind: 'type',
        sourceId: typeRef.id || catalogType.id,
        sourceName: typeRef.name,
        label: cw.charAt(0).toUpperCase() + cw.slice(1),
        keywords: kw,
      });
    }
  }

  // --- 3c. Descriptors (Primary & Secondary) ---
  const descriptorRefs = [
    character.sentence.descriptor,
    character.sentence.secondaryDescriptor,
  ].filter((d): d is NonNullable<typeof d> => !!d?.name);

  for (const descRef of descriptorRefs) {
    const dName = normName(descRef.name);
    const dId = descRef.id || `desc_${dName}`;
    const isLegacyDesc =
      descRef.sourcePack === 'csrd_2015' ||
      (descRef.id ?? '').startsWith('csrd_');

    const catalogDesc =
      (isLegacyDesc ? csrdPack : crdPack)?.descriptors.find(
        (d) => d.id === descRef.id || normName(d.name) === dName
      ) ??
      csrdPack?.descriptors.find((d) => normName(d.name) === dName);

    // Legacy Tough descriptor: armorBonus (+1) -> +1 Block (Might) ease
    const armorBonus =
      catalogDesc?.armorBonus ?? (isLegacyDesc && dName === 'tough' ? 1 : 0);
    if (armorBonus > 0) {
      addDefenseMod('block', {
        easeSteps: armorBonus,
        sourceKind: 'descriptor',
        sourceId: dId,
        sourceName: descRef.name,
        label: `+${armorBonus} Block (${descRef.name} Descriptor)`,
      });
    }

    // Legacy Tough / Naive descriptor: recoveryBonus (+1)
    // If already baked into character.recoveries.bonus (> 0), show in baseBreakdown; otherwise derive dynamically.
    const descRecBonus =
      catalogDesc?.recoveryBonus ??
      (isLegacyDesc && (dName === 'tough' || dName === 'naive') ? 1 : 0);
    if (descRecBonus > 0) {
      if ((character.recoveries.bonus || 0) > 0) {
        recoveryBaseBreakdown.push({
          sourceKind: 'descriptor',
          sourceId: dId,
          sourceName: descRef.name,
          value: descRecBonus,
          label: `+${descRecBonus} ${descRef.name} (Descriptor)`,
        });
      } else {
        recoveryBonusSources.push({
          sourceKind: 'descriptor',
          sourceId: dId,
          sourceName: descRef.name,
          value: descRecBonus,
          label: `+${descRecBonus} ${descRef.name} (Descriptor)`,
        });
      }
    }

    // Legacy Resilient descriptor: extra one-action recovery roll each day
    if (
      isLegacyDesc &&
      (dName === 'resilient' ||
        (catalogDesc?.traits ?? []).some((t) =>
          /\bmake\s+an\s+extra\s+recovery\s+roll\s+each\s+day\b/i.test(t.text)
        ))
    ) {
      extraRecoverySlots.push({
        id: `rec_extra_${dId}`,
        duration: 'one_action',
        label: '1 Action (Extra)',
        sourceKind: 'descriptor',
        sourceName: descRef.name,
        sourceNote: `Extra recovery from ${descRef.name} descriptor`,
      });
    }

    // Legacy Hardy descriptor: Almost Unstoppable (ignore 1 step wound hindrance), Fast Healer (½ recovery time), Ponderous
    if (
      isLegacyDesc &&
      (dName === 'hardy' ||
        (catalogDesc?.traits ?? []).some((t) =>
          /\bfunction\s+as\s+if\s+you\s+were\s+hale\b/i.test(t.text)
        ))
    ) {
      ignoredHindranceSources.push({
        sourceKind: 'descriptor',
        sourceId: dId,
        sourceName: descRef.name,
        value: 1,
        label: `−1 wound hindrance (${descRef.name})`,
      });
      recoveryConditionalNotes.push({
        sourceKind: 'descriptor',
        sourceId: dId,
        sourceName: descRef.name,
        label: `Fast Healer: ½ recovery time (${descRef.name})`,
      });
      effortBonuses.push({
        sourceKind: 'descriptor',
        sourceId: `${dId}_ponderous`,
        sourceName: descRef.name,
        label: `Ponderous: +1 Speed cost on Speed Effort (${descRef.name})`,
      });
    }

    // Legacy Foolish descriptor: Carefree (roll twice, take higher) & Intellect Weakness (+1 Intellect cost)
    if (isLegacyDesc && dName === 'foolish') {
      effortBonuses.push({
        sourceKind: 'descriptor',
        sourceId: `${dId}_foolish`,
        sourceName: descRef.name,
        label: `Carefree (roll twice) · +1 Int spend (${descRef.name})`,
      });
    }

    // Legacy Vicious descriptor: Bloodthirsty (+2 damage with any attack)
    if (
      isLegacyDesc &&
      (dName === 'vicious' ||
        (catalogDesc?.traits ?? []).some((t) =>
          /\binflict\s+2\s+additional\s+points?\s+of\s+damage\s+with\s+(?:any\s+attack|melee)\b/i.test(
            t.text
          )
        ))
    ) {
      weaponDamageBonuses.push({
        sourceKind: 'descriptor',
        sourceId: dId,
        sourceName: descRef.name,
        value: 2,
        matchTraits: ['any'],
        label: `+2 ${descRef.name} (Bloodthirsty)`,
      });
    }
  }

  // ==========================================================================
  // 4. Assemble Final Effective Summaries
  // ==========================================================================

  // --- 4a. Stats ---
  const stats = {} as Record<StatName, EffectiveStatSummary>;
  for (const s of ['might', 'speed', 'intellect'] as StatName[]) {
    const poolBonus = poolSources[s].reduce((sum, x) => sum + x.value, 0);
    const edgeBonus = edgeSources[s].reduce((sum, x) => sum + x.value, 0);
    stats[s] = {
      baseMaxPool: character.stats[s].maxPool,
      effectiveMaxPool: character.stats[s].maxPool + poolBonus,
      poolBonus,
      poolSources: poolSources[s],
      baseEdge: character.stats[s].edge,
      effectiveEdge: character.stats[s].edge + edgeBonus,
      edgeBonus,
      edgeSources: edgeSources[s],
    };
  }

  // --- 4b. Wounds ---
  const buildWoundSlot = (sev: WoundSeverity): EffectiveWoundSlotSummary => {
    const baseMax = character.wounds[sev].max;
    const bonusMax = woundBonusSources[sev].reduce((sum, x) => sum + x.value, 0);
    return {
      baseMax,
      effectiveMax: baseMax + bonusMax,
      bonusMax,
      bonusSources: woundBonusSources[sev],
      baseBreakdown: woundBaseBreakdown[sev],
    };
  };
  const minorSummary = buildWoundSlot('minor');
  const moderateSummary = buildWoundSlot('moderate');
  const majorSummary = buildWoundSlot('major');

  const effectiveTrack: WoundTrack = {
    minor: { current: character.wounds.minor.current, max: minorSummary.effectiveMax },
    moderate: { current: character.wounds.moderate.current, max: moderateSummary.effectiveMax },
    major: { current: character.wounds.major.current, max: majorSummary.effectiveMax },
    notes: character.wounds.notes,
  };

  const ignoredMajorWoundHindrance = ignoredHindranceSources.reduce((sum, x) => sum + x.value, 0);
  const lastModerateWoundPenalty =
    moderateSummary.effectiveMax > 0 &&
    character.wounds.moderate.current >= moderateSummary.effectiveMax
      ? 1
      : 0;
  const effectiveMajorWoundPenalty = Math.max(
    0,
    character.wounds.major.current - ignoredMajorWoundHindrance
  );
  const effectiveTotalWoundPenalty = Math.max(
    0,
    character.wounds.major.current + lastModerateWoundPenalty - ignoredMajorWoundHindrance
  );
  const rallyMightCostReduction = rallyReductionSources.reduce((sum, x) => sum + x.value, 0);

  // --- 4c. Cypher Limit ---
  const baseCypherLimit = character.cypherLimit;
  const unconditionalAdd = cypherUnconditionalSources.reduce((sum, x) => sum + x.value, 0);
  let effectiveCypherLimit = baseCypherLimit + unconditionalAdd;
  if (cypherFloorSource && cypherFloorMin > effectiveCypherLimit) {
    const floorGain = cypherFloorMin - effectiveCypherLimit;
    effectiveCypherLimit = cypherFloorMin;
    cypherUnconditionalSources.push({
      ...cypherFloorSource,
      value: floorGain,
    });
  }
  const conditionalExtra = cypherConditionalSources.reduce((sum, x) => sum + x.value, 0);

  // --- 4d. Recoveries ---
  const derivedRecBonus = recoveryBonusSources.reduce((sum, x) => sum + x.value, 0);
  const effectiveRecBonus = (character.recoveries.bonus || 0) + derivedRecBonus;

  const perStatExtra = {
    might: {
      amount: perStatRecovery.might.reduce((sum, x) => sum + x.value, 0),
      sources: perStatRecovery.might,
    },
    speed: {
      amount: perStatRecovery.speed.reduce((sum, x) => sum + x.value, 0),
      sources: perStatRecovery.speed,
    },
    intellect: {
      amount: perStatRecovery.intellect.reduce((sum, x) => sum + x.value, 0),
      sources: perStatRecovery.intellect,
    },
  };

  // Build effective recovery slots (base slots with replacements/disables + extra derived slots)
  const storedSlotById = new Map(character.recoveries.slots.map((s) => [s.id, s]));
  const baseSlotIds = new Set(['rec_one_action', 'rec_ten_minute', 'rec_one_hour', 'rec_ten_hour']);
  const extraIds = new Set(extraRecoverySlots.map((e) => e.id));

  // Keep original non-extra slots (usually the 4 standard slots, plus any custom slots user added)
  const effectiveSlots: EffectiveRecoverySlot[] = character.recoveries.slots
    .filter((s) => !s.id.startsWith('rec_extra_') || !extraIds.has(s.id))
    .map((slot) => {
      const effective: EffectiveRecoverySlot = { ...slot };
      // Check if disabled (e.g. Golem Healing disables 1-action slot)
      const disabled = disabledSlotDurations.find((d) => d.duration === slot.duration);
      if (disabled) {
        effective.disabledBySource = disabled.sourceName;
        effective.sourceName = disabled.sourceName;
        effective.sourceNote = `Disabled by ${disabled.sourceName}`;
      }
      // Check if replaced (e.g. Push on Through replaces ten_minute with one_action)
      const rep = slotReplacements.find((r) => r.replaces === slot.duration);
      if (rep) {
        effective.duration = rep.with;
        effective.label = rep.label;
        effective.sourceKind = rep.sourceKind;
        effective.sourceName = rep.sourceName;
        effective.sourceNote = rep.sourceNote;
      }
      return effective;
    });

  // Append extra derived slots (preserving `used` state if stored in character.recoveries.slots)
  for (const extra of extraRecoverySlots) {
    if (baseSlotIds.has(extra.id)) continue;
    const stored = storedSlotById.get(extra.id);
    effectiveSlots.push({
      id: extra.id,
      duration: extra.duration,
      used: stored?.used ?? false,
      label: extra.label,
      sourceKind: extra.sourceKind,
      sourceName: extra.sourceName,
      sourceNote: extra.sourceNote,
      isExtraSlot: true,
    });
  }

  // --- 4e. Proficiencies ---
  const effectiveProfs = new Set<ProficiencyCategory>(character.proficiencies);
  for (const cat of Object.keys(addedProfsBySource) as ProficiencyCategory[]) {
    effectiveProfs.add(cat);
  }
  const armorDodgePenaltyReduction = armorPenaltyReductionSources.reduce(
    (sum, x) => sum + x.value,
    0
  );

  return {
    stats,
    wounds: {
      minor: minorSummary,
      moderate: moderateSummary,
      major: majorSummary,
      effectiveTrack,
      ignoresMinorWounds,
      ignoredMajorWoundHindrance,
      ignoredHindranceSources,
      effectiveMajorWoundPenalty,
      lastModerateWoundPenalty,
      effectiveTotalWoundPenalty,
      rallyMightCostReduction,
      rallyReductionSources,
      freeRallySources,
      treatmentNotes,
    },
    cypherLimit: {
      baseLimit: baseCypherLimit,
      effectiveLimit: effectiveCypherLimit,
      conditionalExtra,
      totalWithConditional: effectiveCypherLimit + conditionalExtra,
      unconditionalSources: cypherUnconditionalSources,
      conditionalSources: cypherConditionalSources,
    },
    recoveries: {
      baseBonus: character.recoveries.bonus || 0,
      effectiveBonus: effectiveRecBonus,
      bonusSources: recoveryBonusSources,
      baseBreakdown: recoveryBaseBreakdown,
      perStatExtra,
      conditionalNotes: recoveryConditionalNotes,
      slots: effectiveSlots,
    },
    proficiencies: {
      effective: [...effectiveProfs],
      addedBySource: addedProfsBySource,
      customWeapons,
      armorDodgePenaltyReduction,
      armorPenaltyReductionSources,
    },
    defenses,
    weaponDamageBonuses,
    resistances,
    effortBonuses,
    noGmiOnNaturalOne,
    abilityBadges,
    artifactBadges,
    unconfiguredChoices,
  };
}

export function getMatchingNoGmiRules(
  rules: NoGmiRule[],
  context: {
    defenseKind?: DefenseKind;
    isAttack?: boolean;
    label?: string;
    taskDescription?: string;
  }
): NoGmiRule[] {
  const haystack = `${context.label ?? ''} ${context.taskDescription ?? ''}`.toLowerCase();
  return rules.filter((r) => {
    if (r.defenseKind && context.defenseKind && r.defenseKind === context.defenseKind) {
      return true;
    }
    if (r.attacks && context.isAttack) {
      return true;
    }
    if (r.skillKeyword && haystack.includes(r.skillKeyword.toLowerCase())) {
      return true;
    }
    return false;
  });
}

// ============================================================================
// Weapon Matching Helpers for Sheet Modifiers
// ============================================================================

export function doesWeaponMatchCustomProficiency(
  weapon: WeaponItem,
  custom: CustomWeaponProficiency
): boolean {
  const haystack = `${weapon.name} ${weapon.traits.join(' ')}`.toLowerCase();
  return custom.keywords.some((kw) => haystack.includes(kw));
}

export function getMatchingWeaponDamageBonuses(
  weapon: WeaponItem,
  bonuses: WeaponDamageBonusEntry[]
): WeaponDamageBonusEntry[] {
  const traits = weapon.traits.map((t) => t.toLowerCase());
  const nameLower = weapon.name.toLowerCase();
  const isUnarmed = weapon.weight === 'unarmed';
  const isRanged = traits.includes('ranged') || traits.includes('thrown') || traits.includes('gun');
  const isMelee = !isRanged;
  const isFirearm =
    traits.includes('gun') ||
    traits.includes('firearm') ||
    /\b(gun|pistol|rifle|shotgun|revolver|firearm|smg|carbine|blaster|sniper)\b/i.test(nameLower);

  return bonuses.filter((b) => {
    if (b.requiredWeight && b.requiredWeight !== weapon.weight) return false;
    if (b.requiredMode === 'melee' && !isMelee) return false;
    if (b.requiredMode === 'ranged' && !isRanged) return false;
    if (b.matchTraits.includes('any')) return true;
    for (const mt of b.matchTraits) {
      if (mt === 'unarmed' && isUnarmed) return true;
      if (mt === 'melee' && isMelee) return true;
      if ((mt === 'ranged' || mt === 'thrown') && isRanged) return true;
      if ((mt === 'gun' || mt === 'firearm') && isFirearm) return true;
      if (traits.includes(mt)) return true;
      if (mt.length >= 3 && nameLower.includes(mt)) return true;
      if (mt === weapon.weight) return true;
    }
    return false;
  });
}

export function formatWeaponTraitList(traits: WeaponTrait[]): string {
  return traits.join(', ');
}
