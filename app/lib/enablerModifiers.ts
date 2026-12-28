import {
  ArtifactItem,
  CharacterAbility,
  CypherCharacter,
  DefenseKind,
  GmTaskType,
  RollKind,
  StatName,
  WeaponItem,
} from '../types/cypher';
import { getWeaponAttackMode } from './cypherRules';
import {
  ComputedSheetModifiers,
  computeCharacterSheetModifiers,
  getMatchingWeaponDamageBonuses,
} from './sheetModifiers';

// ============================================================================
// Types
// ============================================================================

export type RollModifierScope =
  | 'any'
  | 'attack'
  | 'melee_attack'
  | 'ranged_attack'
  | 'unarmed_attack'
  | 'firearm_attack'
  | 'ability_attack'
  | 'defense'
  | 'defense_block'
  | 'defense_dodge'
  | 'defense_might'
  | 'defense_intellect'
  | 'initiative'
  | 'social'
  | 'stealth'
  | 'perception'
  | 'stat_might'
  | 'stat_speed'
  | 'stat_intellect'
  | 'non_attack_might'
  | 'non_attack_speed'
  | 'non_attack_intellect'
  | 'skill_specific';

export type SheetConditionKind =
  | 'wounded_fury'
  | 'ferocious_when_cornered'
  | 'blood_fever'
  | 'retry'
  | 'untrained';

export interface EnablerModifierEffect {
  /** Easing/hindering steps applied to situationalSteps (positive = ease, negative = hinder). */
  easeSteps: number;
  /** Asset steps (subject to the 2-asset cap). */
  assetSteps: number;
  /** Extra damage added to attack rolls. */
  damageBonus: number;
  /** Free levels of Effort (costs 0 Pool, counts toward 6 cap). */
  freeEffortLevels: number;
  /** Optional Pool cost required to apply this enabler modifier. */
  poolCost?: {
    stat: StatName;
    amount: number;
    scalable?: boolean;
  };
  /** True if free Effort only kicks in when the PC is already using Effort. */
  requiresEffort?: boolean;
  /** True if the easing comes from a "trained/specialized in X" passive. */
  grantsTraining?: boolean;
}

export interface ExtractedEnablerModifier {
  abilityId: string;
  abilityName: string;
  sourceKind?: 'ability' | 'artifact' | 'species' | 'descriptor';
  effect: EnablerModifierEffect;
  scopes: RollModifierScope[];
  keywords: string[];
  bonusLabel: string;
  conditionLabel?: string;
  /**
   * True when the modifier is 0-cost and unconditionally (or via sheet state)
   * applies to matching rolls, so it is pre-selected automatically in the roller.
   */
  isAutomatic: boolean;
  sheetCondition?: SheetConditionKind;
  tierScaling?: {
    minTier: number;
    freeEffortLevels: number;
  };
  /** True when ability.mechanics.weaponDamageBonus already added this damage in getWeaponAttackModifiers. */
  usesMechanicsWeaponDamage?: boolean;
  description: string;
}

export interface RollContext {
  kind: RollKind;
  stat: StatName;
  label: string;
  isAttack: boolean;
  defenseKind?: DefenseKind;
  weapon?: WeaponItem;
  taskType?: GmTaskType;
  taskDescription?: string;
  isRetry?: boolean;
  skillSteps?: number;
  hasGmTask?: boolean;
}

export interface ApplicableEnablerModifier extends ExtractedEnablerModifier {
  /** Resolved effective free effort levels taking character tier into account. */
  resolvedFreeEffortLevels: number;
  /** Whether this modifier should be checked by default for this roll. */
  defaultEnabled: boolean;
  /** True if the damage bonus was already folded into weaponBaseDamage via getWeaponAttackModifiers. */
  damageAlreadyInWeaponBase: boolean;
}

// ============================================================================
// Enabler Classification & Rollability
// ============================================================================

export function isEnablerOrPassiveAbility(ability: CharacterAbility): boolean {
  if (ability.actionTiming === 'enabler' || ability.actionTiming === 'passive') {
    return true;
  }
  if (!ability.actionTiming && ability.actionType === 'enabler') {
    return true;
  }
  if (/\benabler\.?\s*$/i.test((ability.description ?? '').trim())) {
    return true;
  }
  return false;
}

/**
 * Returns true if the ability should display a standalone "Use / Roll" button
 * on the character sheet.
 *
 * Non-enabler abilities (actions, first/last actions, reactions, etc.) always
 * keep their roll button. Enablers and passives only keep a roll button if
 * their description explicitly requires or grants a standalone roll/attack to
 * activate (e.g. Dirty Trick, Controlled Fall, Rapid Attack, Retaliatory Swipe).
 */
export function canAbilityBeRolled(ability: CharacterAbility): boolean {
  if (!isEnablerOrPassiveAbility(ability)) {
    return true;
  }

  const text = (ability.description ?? '').trim();
  if (!text) return false;

  // Explicit dice roll instruction (e.g. "roll a d6", "roll a d20")
  if (/\broll\s+a\s+d(?:4|6|8|10|12|20|100)\b/i.test(text)) {
    return true;
  }

  // "Instead of attempting a defense task, you can attempt..." (e.g. Shot Collision)
  if (/\binstead\s+of\s+attempting\s+a\s+defense\s+task,\s+you\s+can\s+attempt\b/i.test(text)) {
    return true;
  }

  // Split into sentences/clauses to avoid false positives on trigger clauses like
  // "When you make an attack..." or "When you make a recovery roll..."
  const sentences = text.split(/(?<=[.!?;])\s+/);
  for (const sentence of sentences) {
    // Strip leading conditional trigger clause up to the first comma if it starts
    // with When / Whenever / If / After / While / Once
    const trimmed = sentence.trim();
    const withoutTrigger = /^(?:when|whenever|if|after|while|before)\b/i.test(trimmed)
      ? trimmed.replace(/^[^,]+,\s*/, '')
      : trimmed;

    // Skip if stripping left nothing or if it's about a recovery roll
    if (!withoutTrigger) continue;

    // Direct imperative or permission to make an attack/roll/task:
    // e.g. "Make an Intellect attack to deceive your foe"
    // e.g. "Make a Speed roll with a difficulty of 1..."
    // e.g. "you can immediately make a melee attack against your attacker"
    // e.g. "You make an additional attack on your turn"
    // e.g. "you can attempt a Might task to resist"
    // e.g. "you can attempt a stealth task to immediately hide"
    if (
      /\b(?:you\s+(?:can\s+|may\s+)?(?:immediately\s+)?)?make\s+an?\s+(?:additional\s+|immediate\s+|unmodified\s+|extra\s+|free\s+|melee\s+|ranged\s+|might\s+|speed\s+|intellect\s+)?(?:attack|roll|task)\b/i.test(
        withoutTrigger
      ) &&
      !/\brecovery\s+roll\b/i.test(withoutTrigger) &&
      !/\b(?:when|whenever|if)\s+you\s+make\s+an?\s+(?:attack|roll|task)\b/i.test(withoutTrigger) &&
      !/\bthey\s+can\s+move\s+and\s+you\s+can\s+make\s+an\s+attack\b/i.test(withoutTrigger)
    ) {
      return true;
    }

    if (
      /\byou\s+(?:can|may|must)\s+(?:immediately\s+)?attempt\s+an?\s+(?:difficulty\s+\d+\s+)?(?:might|speed|intellect|stealth|attack|defense)\s+(?:roll|task|attack)\b/i.test(
        withoutTrigger
      )
    ) {
      return true;
    }

    // Explicit difficulty task required to activate (e.g. "if you succeed on a difficulty 2 Speed task",
    // "succeeding on a difficulty 2 outdoor survival task", "each time you succeed on a difficulty 5 Might task")
    if (
      /\bsucceed(?:ing)?\s+on\s+an?\s+(?:difficulty\s+\d+\s+)?(?:might|speed|intellect|outdoor\s+survival|survival|crafting|stealth)\s+(?:roll|task)\b/i.test(
        trimmed
      )
    ) {
      return true;
    }

    // "you can attack up to five different foes as a single action"
    if (/\byou\s+can\s+attack\s+up\s+to\b/i.test(withoutTrigger)) {
      return true;
    }
  }

  return false;
}

// ============================================================================
// Roll Modifier Extraction
// ============================================================================

const WORD_TO_NUM: Record<string, number> = {
  a: 1,
  an: 1,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
};

function parseSmallNumber(raw: string | undefined): number {
  if (!raw) return 0;
  const lower = raw.trim().toLowerCase();
  if (lower in WORD_TO_NUM) return WORD_TO_NUM[lower];
  const n = parseInt(lower, 10);
  return Number.isFinite(n) ? n : 0;
}

/**
 * Returns true if a sentence appears to grant a bonus ONLY to allies, followers,
 * beasts, or other creatures rather than to the character themselves.
 */
function isAllyOrFollowerOnlySentence(sentence: string): boolean {
  const lower = sentence.toLowerCase();
  const mentionsOther =
    /\b(allies|ally|another character|other characters|creatures?\s+who|your\s+beast|your\s+automaton|your\s+follower|one\s+creature\s+you\s+choose)\b/.test(
      lower
    );
  if (!mentionsOther) return false;

  // If the sentence says "the allies are ...", "they gain ...", "defense rolls of allies ...",
  // "their roll", "your beast's" without also granting the bonus to "you"/"your"
  const grantsToOther =
    /\b(?:they|the\s+allies|allies|ally|other\s+characters|another\s+character)\s+(?:gain|have|are|can\s+ease|add|get)\b/.test(
      lower
    ) ||
    /\b(?:of\s+allies|to\s+(?:an\s+)?ally|your\s+allies|your\s+beast'?s|your\s+automaton'?s|your\s+follower'?s)\b/.test(
      lower
    ) ||
    /\bcreatures?\s+who\s+make\b/.test(lower);

  const alsoGrantsToSelf =
    /\byou\s+(?:also\s+)?(?:gain|have|deal|inflict|ease|add|get)\b/.test(lower) ||
    /\byour\s+(?:own\s+)?(?:attacks?|defense|dodge|block|tasks?|rolls?)\b/.test(lower);

  return grantsToOther && !alsoGrantsToSelf;
}

const SKILL_KEYWORDS: Array<{ keyword: string; pattern: RegExp }> = [
  { keyword: 'climbing', pattern: /\bclimb(?:ing)?\b/i },
  { keyword: 'jumping', pattern: /\bjump(?:ing)?\b/i },
  { keyword: 'running', pattern: /\brun(?:ning)?\b/i },
  { keyword: 'swimming', pattern: /\bswim(?:ming)?\b/i },
  { keyword: 'balancing', pattern: /\bbalanc(?:e|ing)\b/i },
  { keyword: 'athletics', pattern: /\bathletics\b/i },
  { keyword: 'gymnastics', pattern: /\bgymnastics\b/i },
  { keyword: 'crafting', pattern: /\bcraft(?:ing)?\b/i },
  { keyword: 'repairing', pattern: /\brepair(?:ing)?\b/i },
  { keyword: 'hacking', pattern: /\bhack(?:ing)?\b/i },
  { keyword: 'machines', pattern: /\b(?:machines?|devices?|computers?|robots?)\b/i },
  { keyword: 'poison', pattern: /\bpoison(?:s|ous)?\b/i },
  { keyword: 'disease', pattern: /\bdisease\b/i },
  { keyword: 'tracking', pattern: /\btrack(?:ing)?\b/i },
  { keyword: 'survival', pattern: /\bsurvival\b/i },
  { keyword: 'piloting', pattern: /\bpilot(?:ing)?\b/i },
  { keyword: 'healing', pattern: /\bheal(?:ing)?\b/i },
  { keyword: 'identifying', pattern: /\bidentify(?:ing)?\b/i },
  { keyword: 'operating', pattern: /\boperat(?:e|ing)\b/i },
  { keyword: 'stealth', pattern: /\b(?:stealth|sneak(?:ing)?|hid(?:e|ing))\b/i },
  { keyword: 'perception', pattern: /\b(?:perception|spotting|noticing|searching)\b/i },
  { keyword: 'intimidation', pattern: /\bintimidat(?:e|ing|ion)\b/i },
  { keyword: 'persuasion', pattern: /\b(?:persuad(?:e|ing)|persuasion|charm(?:ing)?)\b/i },
  { keyword: 'deception', pattern: /\b(?:deceiv(?:e|ing)|deception|bluff(?:ing)?|lying)\b/i },
  { keyword: 'lockpicking', pattern: /\block(?:s|picking)?\b/i },
  { keyword: 'knowledge', pattern: /\b(?:knowledge|science|lore|history)\b/i },
  { keyword: 'fire', pattern: /\b(?:fire|flame|heat)\b/i },
  { keyword: 'cold', pattern: /\b(?:cold|ice|frost)\b/i },
];

function extractKeywords(text: string): string[] {
  const found: string[] = [];
  for (const { keyword, pattern } of SKILL_KEYWORDS) {
    if (pattern.test(text)) {
      found.push(keyword);
    }
  }
  return found;
}

function detectScopes(text: string, ability: CharacterAbility): RollModifierScope[] {
  const scopes = new Set<RollModifierScope>();
  const lower = text.toLowerCase();

  // Check explicit mechanics.weaponDamageBonus first
  if (ability.mechanics?.weaponDamageBonus) {
    const traits = ability.mechanics.weaponDamageBonus.filterTraits?.map((t) => t.toLowerCase()) ?? [];
    if (traits.length === 0) {
      scopes.add('attack');
    } else {
      if (traits.includes('melee')) scopes.add('melee_attack');
      if (traits.includes('ranged') || traits.includes('thrown')) scopes.add('ranged_attack');
      if (traits.includes('gun')) scopes.add('firearm_attack');
      if (traits.includes('unarmed')) scopes.add('unarmed_attack');
    }
  }

  // Defense scopes
  const mentionsBlock =
    /\b(?:block(?:ing)?\s+(?:rolls?|tasks?|attacks?)|block\s+and\s+dodge|might\s+defense\s+rolls?\s+to\s+block|to\s+block\s+attacks?|ease\s+block\s+rolls?)\b/i.test(
      text
    );
  const mentionsDodge =
    /\b(?:dodge\s+(?:rolls?|tasks?)|dodge\s+and\b|block\s+and\s+dodge|speed\s+defense)\b/i.test(text);
  const mentionsMightDef =
    /\bmight\s+defense\b/i.test(text) && !/\bmight\s+defense\s+rolls?\s+to\s+block\b/i.test(text);
  const mentionsIntDef = /\bintellect\s+defense\b/i.test(text);
  const mentionsGeneralDef =
    /\b(?:defense\s+(?:rolls?|tasks?)|defenses?\b|defending)\b/i.test(text) &&
    !mentionsBlock &&
    !mentionsDodge &&
    !mentionsMightDef &&
    !mentionsIntDef;

  if (mentionsBlock) scopes.add('defense_block');
  if (mentionsDodge) scopes.add('defense_dodge');
  if (mentionsMightDef) scopes.add('defense_might');
  if (mentionsIntDef) scopes.add('defense_intellect');
  if (mentionsGeneralDef) scopes.add('defense');

  // Strip "against attacks that include ..." defensive example clauses so they don't
  // falsely trigger offensive ranged/melee attack scopes (e.g. Repel Metal)
  const offensiveText = text.replace(
    /\b(?:block|dodge|defense)[^.]{0,60}?\bagainst\s+attacks?\b[^.]*/gi,
    ''
  );

  // Attack scopes
  if (/\bunarmed\s+(?:attacks?|strikes?|combat)\b/i.test(offensiveText)) {
    scopes.add('unarmed_attack');
  }
  if (/\b(?:firearms?|guns?\s+attacks?|with\s+guns?)\b/i.test(offensiveText)) {
    scopes.add('firearm_attack');
  }
  const hasMeleeOrRanged = /\bmelee\s+or\s+ranged\s+(?:weapon\s+)?attacks?\b/i.test(offensiveText);
  const hasMelee = /\bmelee\s+(?:weapon\s+)?attacks?\b/i.test(offensiveText);
  const hasRanged =
    /\b(?:ranged\s+(?:weapon\s+)?attacks?|metallic\s+ammunition|thrown\s+(?:weapons?|knives)|arrows?|bolts?)\b/i.test(
      offensiveText
    );

  // If the ability has a selectedChoice (e.g. Combat Prowess: "melee" vs "ranged"), honor it!
  if (ability.selectedChoice?.trim()) {
    const choiceLower = ability.selectedChoice.toLowerCase();
    if (choiceLower.includes('melee') && !choiceLower.includes('ranged')) {
      scopes.add('melee_attack');
    } else if (choiceLower.includes('ranged') && !choiceLower.includes('melee')) {
      scopes.add('ranged_attack');
    } else if (choiceLower.includes('unarmed')) {
      scopes.add('unarmed_attack');
    } else if (choiceLower.includes('firearm') || choiceLower.includes('gun')) {
      scopes.add('firearm_attack');
    }
  } else if (hasMeleeOrRanged) {
    scopes.add('melee_attack');
    scopes.add('ranged_attack');
  } else {
    if (hasMelee) scopes.add('melee_attack');
    if (hasRanged) scopes.add('ranged_attack');
  }

  if (/\b(?:using\s+special\s+abilities|with\s+esoteries)\b/i.test(offensiveText)) {
    scopes.add('ability_attack');
  }

  const hasSpecificAttackScope =
    scopes.has('unarmed_attack') ||
    scopes.has('firearm_attack') ||
    scopes.has('melee_attack') ||
    scopes.has('ranged_attack') ||
    scopes.has('ability_attack');

  if (
    !hasSpecificAttackScope &&
    /\b(?:attack\s+rolls?|attacks?\b|weapon\s+attacks?|hit\s+with\s+a\s+(?:might|speed|intellect)?\s*attack|per\s+attack|one\s+of\s+your\s+attacks|your\s+next\s+attack)\b/i.test(
      offensiveText
    ) &&
    !/\bother\s+than\s+attack/i.test(offensiveText)
  ) {
    scopes.add('attack');
  }

  // Initiative, Stealth, Perception, Social
  if (/\binitiative\b/i.test(text)) scopes.add('initiative');
  if (/\b(?:stealth|sneak(?:ing)?)\b/i.test(text)) scopes.add('stealth');
  if (/\bperception\b/i.test(text)) scopes.add('perception');
  if (
    /\b(?:intimidat(?:e|ing|ion)|persuad(?:e|ing)|persuasion|charm(?:ing)?|decept(?:ion|ive)|social\s+interaction|pleasant\s+social)\b/i.test(
      text
    )
  ) {
    scopes.add('social');
  }

  // Stat-based non-attack / general scopes
  if (/\bmight\s+(?:actions?|tasks?|rolls?)\s+other\s+than\s+attack/i.test(text)) {
    scopes.add('non_attack_might');
  } else if (/\bmight\s+(?:tasks?|rolls?|actions?|attack)\b/i.test(text) && !mentionsBlock && !mentionsMightDef) {
    scopes.add('stat_might');
  }

  if (/\bspeed\s+(?:actions?|tasks?|rolls?)\s+other\s+than\s+attack/i.test(text)) {
    scopes.add('non_attack_speed');
  } else if (/\bspeed\s+(?:tasks?|rolls?|actions?|attack)\b/i.test(text) && !mentionsDodge) {
    scopes.add('stat_speed');
  }

  if (/\bintellect\s+(?:actions?|tasks?|rolls?)\s+other\s+than\s+attack/i.test(text)) {
    scopes.add('non_attack_intellect');
  } else if (/\bintellect\s+(?:tasks?|rolls?|actions?|attack)\b/i.test(text) && !mentionsIntDef) {
    scopes.add('stat_intellect');
  }

  // Broad / any task
  if (
    /\b(?:all\s+tasks|one\s+task\s+you\s+attempt|on\s+that\s+task|the\s+task\s+is\s+eased|noncombat\s+physical\s+task|all\s+tasks\s+\()\b/i.test(
      lower
    )
  ) {
    if (/\bnoncombat\s+physical\s+task\b/i.test(lower)) {
      scopes.add('non_attack_might');
      scopes.add('non_attack_speed');
    } else {
      scopes.add('any');
    }
  }

  // Fallback: if we have skill keywords and no other scope, mark skill_specific
  if (scopes.size === 0) {
    const kws = extractKeywords(text);
    if (kws.length > 0) {
      scopes.add('skill_specific');
    }
  }

  return [...scopes];
}

function detectSheetCondition(text: string): {
  condition?: SheetConditionKind;
  label?: string;
} {
  if (/\bat\s+least\s+three\s+moderate\s+wounds\s+or\s+at\s+least\s+one\s+major\s+wound\b/i.test(text)) {
    return { condition: 'wounded_fury', label: '3+ mod or 1+ major wound' };
  }
  if (
    /\bat\s+least\s+three\s+minor\s+wounds,\s+at\s+least\s+two\s+moderate\s+wounds,\s+or\s+at\s+least\s+one\s+major\s+wound\b/i.test(
      text
    )
  ) {
    return { condition: 'ferocious_when_cornered', label: '3+ minor, 2+ mod, or 1+ major wound' };
  }
  if (
    /\bat\s+least\s+one\s+of\s+your\s+pools\s+has\s+no\s+points,\s+or\s+while\s+you\s+have\s+at\s+least\s+two\s+moderate\s+wounds\s+or\s+one\s+major\s+wound\b/i.test(
      text
    )
  ) {
    return { condition: 'blood_fever', label: 'Empty pool or 2+ mod / 1+ major wound' };
  }
  if (/\bretry\s+the\s+task\b/i.test(text)) {
    return { condition: 'retry', label: 'When retrying a failed task' };
  }
  if (/\bif\s+you\s+aren't\s+trained\s+in\s+a\s+task\b/i.test(text)) {
    return { condition: 'untrained', label: 'When untrained in task' };
  }
  return {};
}

function detectNarrativeCondition(text: string, ability: CharacterAbility): string | undefined {
  if (/\bunaware\s+of\s+your\s+presence\b/i.test(text)) return 'vs. unaware foe';
  if (/\btwo\s+or\s+more\s+foes\b/i.test(text)) return 'vs. 2+ melee foes';
  if (/\bfive\s+full\s+rounds\b/i.test(text)) return 'After 5 rounds of combat';
  if (/\battack\s+a\s+foe\s+and\s+miss\b/i.test(text)) return 'After missing this foe';
  if (/\bdo\s+nothing\s+but\s+move\b/i.test(text)) return 'If only moving this turn';
  if (/\bmove\s+at\s+least\s+an\s+immediate\s+distance\b/i.test(text)) return 'After moving away/to safety';
  if (/\bsame\s+kind\s+of\s+weapon\b/i.test(text)) return 'vs. foe with same weapon';
  if (/\bagainst\s+poison\b/i.test(text)) return 'vs. poison';
  if (/\bagainst\s+attacks\s+that\s+include\s+metal\b/i.test(text)) return 'vs. metal attacks';
  if (/\bwhile\s+riding\s+your\s+mount\b/i.test(text)) return 'While mounted';
  if (/\bwithin\s+immediate\s+distance\s+of\s+each\s+other\b/i.test(text)) return 'Near beast companion';
  if (/\busing\s+phased\s+attack\b/i.test(text)) return 'Using Phased Attack';
  if (/\byour\s+next\s+attack\s+is\s+eased\b/i.test(text)) return 'After switching weapons';
  if (/\bin\s+the\s+wilderness\b/i.test(text)) return 'In the wilderness';
  if (/\bintelligent\s+machines?\b/i.test(text)) return 'vs. intelligent machines';
  if (/\bplugging\s+into\s+a\s+machine\b/i.test(text)) return 'Plugged into device';
  if (/\bhit\s+a\s+foe\s+that\s+they'?ve\s+hit\b/i.test(text)) return 'Foe hit by ally this turn';
  if (/\bquarry\b/i.test(text)) return 'vs. your quarry';
  if (/\bin\s+beast\s+form\b/i.test(text)) return 'While in beast form';
  if (/\bmetallic\s+ammunition\b/i.test(text)) return 'With metallic ammo (short range)';
  if (/\bcrafting\s+metal\b/i.test(text)) return 'Crafting metal';
  if (/\bwall\s+or\s+other\s+fortification\b/i.test(text)) return 'Building fortifications';
  if (/\bcan't\s+use\s+this\s+ability\s+in\s+two\s+consecutive\s+rounds\b/i.test(text)) {
    return 'Not usable 2 rounds in a row';
  }
  if (/\bonce\s+you\s+use\s+this\s+ability,\s+you\s+can't\s+use\s+it\s+again\b/i.test(text)) {
    return 'Limited use';
  }
  if (
    !ability.selectedChoice?.trim() &&
    /\b(?:of\s+your\s+choice|choose\s+one|one\s+specific\s+type|your\s+chosen\s+weapon)\b/i.test(text)
  ) {
    return 'Chosen weapon/type';
  }
  if (
    /\b(?:if\s+you|when\s+you\s+use|while\s+in|once\s+per\s+day|once\s+per\s+round|against\s+a\s+creature\s+that|when\s+repairing|when\s+attacking\s+from|in\s+darkness|underwater|your\s+next\s+block|your\s+next\s+attack)\b/i.test(
      text
    )
  ) {
    return 'Situational';
  }
  return undefined;
}

function buildBonusLabel(effect: EnablerModifierEffect, freeEffortOverride?: number): string {
  const parts: string[] = [];
  const freeEff = freeEffortOverride ?? effect.freeEffortLevels;
  if (effect.easeSteps > 0) {
    parts.push(`+${effect.easeSteps} ease`);
  } else if (effect.easeSteps < 0) {
    parts.push(`−${Math.abs(effect.easeSteps)} hinder`);
  }
  if (effect.assetSteps > 0) {
    parts.push(`+${effect.assetSteps} asset${effect.assetSteps > 1 ? 's' : ''}`);
  }
  if (effect.damageBonus > 0) {
    parts.push(`+${effect.damageBonus} dmg`);
  }
  if (freeEff > 0) {
    parts.push(`+${freeEff} free Effort`);
  }
  if (effect.poolCost && effect.poolCost.amount > 0) {
    parts.push(
      `${effect.poolCost.amount}${effect.poolCost.scalable ? '+' : ''} ${effect.poolCost.stat.slice(0, 3).toUpperCase()}`
    );
  }
  return parts.join(' · ');
}

/**
 * Extracts structured roll-modifier metadata from an enabler or passive ability.
 * Returns null if the ability is not an enabler/passive or does not provide a
 * recognizable roll modifier (ease, asset, damage bonus, or free Effort).
 */
export function extractEnablerRollModifier(
  ability: CharacterAbility
): ExtractedEnablerModifier | null {
  const rawDesc = (ability.description ?? '').trim();
  const abKey = (ability.name ?? '').trim().toLowerCase().replace(/-v\d+$/, '');

  // Explicit passive/enabler abilities whose catalog actionType may be marked 'action'
  if (abKey === 'machine not flesh' && /\bease\s+any\s+hacking\s+tasks\b/i.test(rawDesc)) {
    return {
      abilityId: ability.id,
      abilityName: ability.name,
      effect: { easeSteps: 1, assetSteps: 0, damageBonus: 0, freeEffortLevels: 0 },
      scopes: ['skill_specific'],
      keywords: ['hacking'],
      bonusLabel: '+1 ease',
      conditionLabel: 'Hacking tasks',
      isAutomatic: true,
      description: rawDesc,
    };
  }
  if (
    /\bany\s+time\s+you\s+use\s+effort\s+on\s+an\s+intellect\s+action,\s+add\s+one\s+of\s+the\s+following\s+enhancements\b/i.test(
      rawDesc
    ) &&
    /\bfree\s+level\s+of\s+effort\b/i.test(rawDesc)
  ) {
    return {
      abilityId: ability.id,
      abilityName: ability.name,
      effect: {
        easeSteps: 0,
        assetSteps: 0,
        damageBonus: 0,
        freeEffortLevels: 1,
        requiresEffort: true,
      },
      scopes: ['stat_intellect'],
      keywords: [],
      bonusLabel: '+1 free Effort',
      conditionLabel: 'When using Effort on Intellect action',
      isAutomatic: true,
      description: rawDesc,
    };
  }

  if (!isEnablerOrPassiveAbility(ability)) {
    return null;
  }

  // Speedy Threat: melee attack gains an asset if you move at least an immediate distance
  if (
    /\bif\s+you\s+move\s+at\s+least\s+an\s+immediate\s+distance\s+on\s+your\s+turn,\s+your\s+melee\s+attack\s+that\s+turn\s+gains\s+an\s+asset\b/i.test(
      rawDesc
    )
  ) {
    return {
      abilityId: ability.id,
      abilityName: ability.name,
      effect: { easeSteps: 0, assetSteps: 1, damageBonus: 0, freeEffortLevels: 0 },
      scopes: ['melee_attack'],
      keywords: [],
      bonusLabel: '+1 asset',
      conditionLabel: 'After moving immediate distance',
      isAutomatic: false,
      description: rawDesc,
    };
  }

  // Tough As Nails: while impaired/debilitated (major wound), Might tasks & defenses eased
  if (
    /\bwhen\s+you\s+are\s+impaired\s+or\s+debilitated\s+on\s+the\s+damage\s+track,\s+might-based\s+tasks\s+and\s+defense\s+rolls\s+you\s+attempt\s+are\s+eased\b/i.test(
      rawDesc
    )
  ) {
    return {
      abilityId: ability.id,
      abilityName: ability.name,
      effect: { easeSteps: 1, assetSteps: 0, damageBonus: 0, freeEffortLevels: 0 },
      scopes: ['stat_might', 'defense_block', 'defense_might'],
      keywords: [],
      bonusLabel: '+1 ease',
      conditionLabel: 'While impaired (major wound)',
      isAutomatic: true,
      sheetCondition: 'wounded_fury',
      description: rawDesc,
    };
  }

  // Strip parenthetical Effort explanations like "(easing your chance to hit or dealing 3 extra damage)"
  const cleanedDesc = rawDesc.replace(
    /\([^)]*(?:easing\s+your\s+chance|dealing\s+\d+\s+extra\s+damage)[^)]*\)/gi,
    ''
  );
  const sentences = cleanedDesc
    .split(/(?<=[.!?])\s+/)
    .filter((s) => s.trim().length > 0 && !isAllyOrFollowerOnlySentence(s));
  const selfText = sentences.join(' ');

  let easeSteps = 0;
  let assetSteps = 0;
  let damageBonus = 0;
  let freeEffortLevels = 0;
  let grantsTraining = false;
  let requiresEffort = false;
  let tierScaling: ExtractedEnablerModifier['tierScaling'];
  let usesMechanicsWeaponDamage = false;
  const bonusSentences: string[] = [];

  // 1. Explicit mechanics.weaponDamageBonus
  if (ability.mechanics?.weaponDamageBonus && ability.mechanics.weaponDamageBonus.value > 0) {
    damageBonus = ability.mechanics.weaponDamageBonus.value;
    usesMechanicsWeaponDamage = true;
  }

  // 2. Free Effort extraction
  const freeEffortMatch = selfText.match(
    /\b(a|an|one|two|three|\d+)\s+free\s+levels?\s+of\s+effort\b/i
  );
  if (freeEffortMatch) {
    freeEffortLevels = Math.max(freeEffortLevels, parseSmallNumber(freeEffortMatch[1]));
    for (const s of sentences) {
      if (/\bfree\s+levels?\s+of\s+effort\b/i.test(s)) bonusSentences.push(s);
    }
    if (/\b(?:when|if)\s+you\s+(?:use|apply)\s+effort\b/i.test(selfText)) {
      requiresEffort = true;
    }
    const tierScaleMatch = selfText.match(
      /at\s+tier\s+(\d+):\s+[^.]*?\b(two|three|\d+)\s+free\s+levels?\s+of\s+effort\b/i
    );
    if (tierScaleMatch) {
      tierScaling = {
        minTier: parseInt(tierScaleMatch[1], 10),
        freeEffortLevels: parseSmallNumber(tierScaleMatch[2]),
      };
    }
  }

  // 3. Ease extraction
  const easeByStepsMatch = selfText.match(
    /\b(?:eased|ease(?:s|d)?(?:\s+the\s+\w+\s+difficulty)?)\s+by\s+(?:an\s+additional\s+)?(one|two|three|1|2|3)\s+steps?\b/i
  );
  if (easeByStepsMatch) {
    easeSteps = Math.max(easeSteps, parseSmallNumber(easeByStepsMatch[1]));
  } else if (
    /\b(?:is|are)\s+eased\b/i.test(selfText) ||
    /\byou\s+ease\s+(?:all|your|tasks?|attacks?|defenses?|the)\b/i.test(selfText) ||
    /\beasing\s+(?:your|all|the)\b/i.test(selfText) ||
    /\bease\s+block\s+rolls?\b/i.test(selfText) ||
    /\bdifficulty\s+of\s+[^.]{0,50}?\s+is\s+reduced\s+by\s+one\s+step\b/i.test(selfText)
  ) {
    easeSteps = Math.max(easeSteps, 1);
  }
  if (easeSteps > 0) {
    for (const s of sentences) {
      if (/\b(eased|ease|easing|reduced\s+by\s+one\s+step)\b/i.test(s)) bonusSentences.push(s);
    }
  }

  // 4. Trained / Specialized passive extraction (only if no explicit ease was already found)
  if (easeSteps === 0) {
    if (/\b(?:you\s+are|you're|become|treated\s+as)\s+specialized\s+in\b/i.test(selfText)) {
      easeSteps = 2;
      grantsTraining = true;
    } else if (
      /\b(?:you\s+are|you're|become|treated\s+as)\s+trained\s+in\b/i.test(selfText) &&
      !/\bfor\s+the\s+rest\s+of\s+the\s+day\b/i.test(selfText)
    ) {
      easeSteps = 1;
      grantsTraining = true;
    }
    if (grantsTraining) {
      for (const s of sentences) {
        if (/\b(trained|specialized)\s+in\b/i.test(s)) bonusSentences.push(s);
      }
    }
  }

  // 5. Asset extraction
  if (
    /\b(?:gain|have|gives?\s+you|grant(?:s|ing)?(?:\s+you)?)\s+(?:an\s+(?:additional\s+)?|one\s+)asset\b/i.test(
      selfText
    ) ||
    /\basset\s+(?:to|on)\s+(?:all\s+)?(?:tasks?|attacks?|defenses?|rolls?|attempts?|perception|initiative|athletics|block|dodge|stealth)\b/i.test(
      selfText
    )
  ) {
    assetSteps = Math.max(assetSteps, 1);
    for (const s of sentences) {
      if (/\basset\b/i.test(s)) bonusSentences.push(s);
    }
  }

  // 6. Damage bonus extraction (if not already populated via mechanics)
  if (damageBonus === 0) {
    const dmgSentences = sentences.filter(
      (s) =>
        !/\bautomatically\s+inflicts?\b/i.test(s) &&
        !/\breduce\s+(?:the\s+)?damage\b/i.test(s) &&
        !/\bno\s+roll\s+required\b/i.test(s) &&
        !/\bfor\s+a\s+damage\s+bonus\b/i.test(s)
    );
    const dmgText = dmgSentences.join(' ');

    const dmgPatterns = [
      /\b(?:deal|inflict|add)(?:s|ing)?\s+\+(\d+)\s+damage\b/i,
      /\b(?:deal|inflict|add)(?:s|ing)?\s+(?:an\s+)?(?:additional|extra)\s+(\d+)\s+(?:points?\s+of\s+)?damage\b/i,
      /\b(\d+)\s+(?:additional|extra)\s+(?:points?\s+of\s+)?damage\b/i,
      /\bdamage\b[^.]{0,50}?\bincreases?\s+by\s+(\d+)\b/i,
      /\+(\d+)\s+(?:additional\s+|extra\s+)?(?:points?\s+of\s+)?damage\b/i,
    ];
    for (const re of dmgPatterns) {
      const m = dmgText.match(re);
      if (m) {
        const val = parseInt(m[1], 10);
        if (val > 0 && val <= 20) {
          damageBonus = Math.max(damageBonus, val);
          for (const s of dmgSentences) {
            if (re.test(s)) bonusSentences.push(s);
          }
          break;
        }
      }
    }
  }

  if (easeSteps === 0 && assetSteps === 0 && damageBonus === 0 && freeEffortLevels === 0) {
    return null;
  }

  const scopeSourceText = bonusSentences.length > 0 ? bonusSentences.join(' ') : selfText;
  const scopes = detectScopes(scopeSourceText, ability);
  if (scopes.length === 0) {
    // If we found a clear bonus but couldn't narrow the scope, default to 'any' (optional)
    scopes.push('any');
  }

  const keywords = extractKeywords(selfText);
  const sheetCond = detectSheetCondition(selfText);
  const narrativeCond = sheetCond.condition ? undefined : detectNarrativeCondition(selfText, ability);

  const poolCost =
    ability.cost && ability.cost.amount > 0
      ? {
          stat: ability.cost.stat,
          amount: ability.cost.amount,
          ...(ability.cost.scalable ? { scalable: true } : {}),
        }
      : undefined;

  const effect: EnablerModifierEffect = {
    easeSteps,
    assetSteps,
    damageBonus,
    freeEffortLevels,
    ...(poolCost ? { poolCost } : {}),
    ...(requiresEffort ? { requiresEffort } : {}),
    ...(grantsTraining ? { grantsTraining } : {}),
  };

  // Determine whether this modifier can be auto-applied when the roll matches:
  // - Must have 0 Pool cost
  // - Must NOT have an uncertain narrative condition
  // - Must NOT be a broad 'any' scope without a sheet condition
  // - Must NOT be a training-only passive (to avoid double-counting skills the PC already added to their skill list)
  const hasSpecificScope = scopes.some((s) => s !== 'any' && s !== 'skill_specific');
  const isAutomatic =
    !poolCost &&
    !narrativeCond &&
    !grantsTraining &&
    (hasSpecificScope || !!sheetCond.condition);

  const conditionLabel =
    sheetCond.label ??
    narrativeCond ??
    formatScopeSummary(scopes, keywords, ability.selectedChoice);

  return {
    abilityId: ability.id,
    abilityName: ability.name,
    effect,
    scopes,
    keywords,
    bonusLabel: buildBonusLabel(effect),
    conditionLabel,
    isAutomatic,
    ...(sheetCond.condition ? { sheetCondition: sheetCond.condition } : {}),
    ...(tierScaling ? { tierScaling } : {}),
    ...(usesMechanicsWeaponDamage ? { usesMechanicsWeaponDamage } : {}),
    description: rawDesc,
  };
}

function formatScopeSummary(
  scopes: RollModifierScope[],
  keywords: string[],
  selectedChoice?: string
): string | undefined {
  if (selectedChoice?.trim()) return selectedChoice.trim();
  const labels: string[] = [];
  for (const s of scopes) {
    switch (s) {
      case 'unarmed_attack':
        labels.push('Unarmed attacks');
        break;
      case 'firearm_attack':
        labels.push('Firearm attacks');
        break;
      case 'melee_attack':
        labels.push('Melee attacks');
        break;
      case 'ranged_attack':
        labels.push('Ranged attacks');
        break;
      case 'ability_attack':
        labels.push('Ability attacks');
        break;
      case 'attack':
        labels.push('Attacks');
        break;
      case 'defense_block':
        labels.push('Block');
        break;
      case 'defense_dodge':
        labels.push('Dodge');
        break;
      case 'defense_might':
        labels.push('Might defense');
        break;
      case 'defense_intellect':
        labels.push('Intellect defense');
        break;
      case 'defense':
        labels.push('Defense');
        break;
      case 'initiative':
        labels.push('Initiative');
        break;
      case 'stealth':
        labels.push('Stealth');
        break;
      case 'perception':
        labels.push('Perception');
        break;
      case 'social':
        labels.push('Social');
        break;
      case 'non_attack_might':
        labels.push('Non-attack Might');
        break;
      case 'non_attack_speed':
        labels.push('Non-attack Speed');
        break;
      case 'non_attack_intellect':
        labels.push('Non-attack Intellect');
        break;
      case 'stat_might':
        labels.push('Might tasks');
        break;
      case 'stat_speed':
        labels.push('Speed tasks');
        break;
      case 'stat_intellect':
        labels.push('Intellect tasks');
        break;
      case 'skill_specific':
        if (keywords.length > 0) labels.push(keywords.slice(0, 2).join(', '));
        break;
      default:
        break;
    }
  }
  return labels.length > 0 ? labels.slice(0, 2).join(' / ') : undefined;
}

// ============================================================================
// Context Matching for Dice Roller
// ============================================================================

function isWeaponFirearm(weapon: WeaponItem): boolean {
  const traits = weapon.traits.map((t) => t.toLowerCase());
  if (traits.includes('gun') || traits.includes('firearm')) return true;
  return /\b(gun|pistol|rifle|shotgun|revolver|firearm|smg|carbine|blaster|sniper)\b/i.test(
    weapon.name
  );
}

function evaluateSheetCondition(
  condition: SheetConditionKind,
  character: CypherCharacter,
  context: RollContext
): 'met' | 'unmet' | 'unknown' {
  const { minor, moderate, major } = character.wounds;
  switch (condition) {
    case 'wounded_fury':
      return moderate.current >= 3 || major.current >= 1 ? 'met' : 'unmet';
    case 'ferocious_when_cornered':
      return minor.current >= 3 || moderate.current >= 2 || major.current >= 1
        ? 'met'
        : 'unmet';
    case 'blood_fever': {
      const emptyPool =
        character.stats.might.currentPool <= 0 ||
        character.stats.speed.currentPool <= 0 ||
        character.stats.intellect.currentPool <= 0;
      return emptyPool || moderate.current >= 2 || major.current >= 1 ? 'met' : 'unmet';
    }
    case 'retry':
      if (context.isRetry) return 'met';
      return context.hasGmTask ? 'unmet' : 'unknown';
    case 'untrained':
      return (context.skillSteps ?? 0) <= 0 ? 'met' : 'unmet';
  }
}

function matchesRollContext(mod: ExtractedEnablerModifier, context: RollContext): boolean {
  const haystack = `${context.label} ${context.taskDescription ?? ''}`.toLowerCase();
  const isDefense = context.kind === 'defense' || !!context.defenseKind;
  const isInitiative =
    context.taskType === 'initiative' || /\binitiative\b/i.test(haystack);

  for (const scope of mod.scopes) {
    if (scope === 'any') return true;

    if (context.isAttack) {
      if (scope === 'attack') return true;
      if (scope === 'stat_might' && context.stat === 'might') return true;
      if (scope === 'stat_speed' && context.stat === 'speed') return true;
      if (scope === 'stat_intellect' && context.stat === 'intellect') return true;

      if (context.weapon) {
        const mode = getWeaponAttackMode(context.weapon);
        if (scope === 'unarmed_attack' && context.weapon.weight === 'unarmed') return true;
        if (scope === 'firearm_attack' && isWeaponFirearm(context.weapon)) return true;
        if (scope === 'melee_attack' && mode === 'melee') return true;
        if (scope === 'ranged_attack' && mode === 'ranged') return true;
      } else {
        if (scope === 'ability_attack') return true;
        if (scope === 'unarmed_attack' && /\bunarmed\b/i.test(haystack)) return true;
        if (scope === 'firearm_attack' && /\b(firearm|gun|pistol|rifle)\b/i.test(haystack)) return true;
        if (scope === 'melee_attack' && (context.stat === 'might' || /\bmelee\b/i.test(haystack))) return true;
        if (scope === 'ranged_attack' && (context.stat === 'speed' || /\branged\b/i.test(haystack))) return true;
      }
      continue;
    }

    if (isDefense) {
      if (scope === 'defense') return true;
      if (scope === 'defense_block' && context.defenseKind === 'block') return true;
      if (scope === 'defense_dodge' && context.defenseKind === 'dodge') return true;
      if (scope === 'defense_might' && context.defenseKind === 'might_endure') return true;
      if (scope === 'defense_intellect' && context.defenseKind === 'intellect_resist') return true;
      if (scope === 'stat_might' && context.stat === 'might') return true;
      if (scope === 'stat_speed' && context.stat === 'speed') return true;
      if (scope === 'stat_intellect' && context.stat === 'intellect') return true;
      continue;
    }

    if (isInitiative) {
      if (scope === 'initiative') return true;
      if (scope === 'stat_speed' || scope === 'non_attack_speed') return true;
      continue;
    }

    // General / task / social / treatment rolls
    if (scope === 'non_attack_might' && context.stat === 'might') return true;
    if (scope === 'non_attack_speed' && context.stat === 'speed') return true;
    if (scope === 'non_attack_intellect' && context.stat === 'intellect') return true;
    if (scope === 'stat_might' && context.stat === 'might') return true;
    if (scope === 'stat_speed' && context.stat === 'speed') return true;
    if (scope === 'stat_intellect' && context.stat === 'intellect') return true;

    if (
      scope === 'social' &&
      (context.taskType === 'social' ||
        /\b(intimidat|persuad|charm|decept|bluff|social|negotiat|diplom|interact|talk|convince)\b/i.test(
          haystack
        ))
    ) {
      return true;
    }
    if (
      scope === 'stealth' &&
      /\b(stealth|sneak|hide|hiding|quiet|silent|unseen)\b/i.test(haystack)
    ) {
      return true;
    }
    if (
      scope === 'perception' &&
      /\b(percept|spot|notice|search|look|listen|detect|aware|find|investigat)\b/i.test(haystack)
    ) {
      return true;
    }
    if (
      scope === 'skill_specific' &&
      mod.keywords.some((kw) => haystack.includes(kw.slice(0, Math.max(4, kw.length - 2))))
    ) {
      return true;
    }
    // For custom / generic stat tasks (e.g. "Speed Task", "Intellect Task"), also offer
    // skill/activity modifiers that match the stat if no specific task description narrowed it
    const isGenericLabel = /^(might|speed|intellect)\s+task$|^custom\s+task\s+roll$/i.test(
      context.label.trim()
    );
    if (isGenericLabel) {
      if (scope === 'stealth' && context.stat === 'speed') return true;
      if (scope === 'perception' && context.stat === 'intellect') return true;
      if (scope === 'social' && context.stat === 'intellect') return true;
      if (scope === 'skill_specific') return true;
    }
  }

  return false;
}

// ============================================================================
// Artifact & Trait Roll Modifiers
// ============================================================================

/**
 * Extracts passive or ongoing roll modifiers from a non-depleted Artifact.
 * Returns null if depleted or if the artifact does not grant a roll modifier.
 */
export function extractArtifactRollModifier(
  artifact: ArtifactItem
): ExtractedEnablerModifier | null {
  if (artifact.depleted) return null;
  const text = (artifact.effect ?? '').trim();
  if (!text) return null;
  const level = Math.max(1, artifact.level || 1);

  // Red Riding Hood: +1 asset on all Might tasks, hindered on sneaking/hiding
  if (/\ball\s+tasks\s+involving\s+sneaking\s+and\s+hiding\s+are\s+hindered\b/i.test(text)) {
    return {
      abilityId: artifact.id,
      abilityName: artifact.name,
      sourceKind: 'artifact',
      effect: { easeSteps: 0, assetSteps: 1, damageBonus: 0, freeEffortLevels: 0 },
      scopes: ['stat_might'],
      keywords: [],
      bonusLabel: '+1 asset',
      conditionLabel: 'Might tasks (Stealth hindered)',
      isAutomatic: true,
      description: text,
    };
  }

  // Witch Wand: asset on attack rolls with spells
  if (/\basset\s+on\s+attack\s+rolls?\s+with\s+spells\b/i.test(text)) {
    return {
      abilityId: artifact.id,
      abilityName: artifact.name,
      sourceKind: 'artifact',
      effect: { easeSteps: 0, assetSteps: 1, damageBonus: 0, freeEffortLevels: 0 },
      scopes: ['ability_attack'],
      keywords: [],
      bonusLabel: '+1 asset',
      conditionLabel: 'Spell / ability attacks',
      isAutomatic: false,
      description: text,
    };
  }

  // Cats Hide Their Paws: asset to sneaking, lockpicking, disguise, and deception
  if (/\basset\s+to\s+sneaking,\s+lockpicking,\s+disguise,\s+and\s+deception\b/i.test(text)) {
    return {
      abilityId: artifact.id,
      abilityName: artifact.name,
      sourceKind: 'artifact',
      effect: { easeSteps: 0, assetSteps: 1, damageBonus: 0, freeEffortLevels: 0 },
      scopes: ['stealth', 'social', 'skill_specific'],
      keywords: ['stealth', 'lockpicking', 'deception'],
      bonusLabel: '+1 asset',
      conditionLabel: 'Sneaking, lockpicking, disguise, deception',
      isAutomatic: false,
      description: text,
    };
  }

  // Pearls of Your Grandmother, the Witch: eases all crafting tasks
  if (/\beases?\s+all\s+crafting\s+tasks\b/i.test(text)) {
    return {
      abilityId: artifact.id,
      abilityName: artifact.name,
      sourceKind: 'artifact',
      effect: { easeSteps: 1, assetSteps: 0, damageBonus: 0, freeEffortLevels: 0 },
      scopes: ['skill_specific'],
      keywords: ['crafting'],
      bonusLabel: '+1 ease',
      conditionLabel: 'Crafting & sourcing craft items',
      isAutomatic: true,
      description: text,
    };
  }

  // Your Mama's Biker Jacket: asset to coercion, persuasion, fear, intimidation
  if (/\basset\s+to\s+all\s+interactions\s+involving\s+coercion,\s+persuasion,\s+fear,\s+and\s+intimidation\b/i.test(text)) {
    return {
      abilityId: artifact.id,
      abilityName: artifact.name,
      sourceKind: 'artifact',
      effect: { easeSteps: 0, assetSteps: 1, damageBonus: 0, freeEffortLevels: 0 },
      scopes: ['social'],
      keywords: ['persuasion', 'intimidation'],
      bonusLabel: '+1 asset',
      conditionLabel: 'Coercion, persuasion, intimidation',
      isAutomatic: false,
      description: text,
    };
  }

  // Rainbow Suspenders: asset to positive social interactions
  if (/\basset\s+to\s+all\s+positive\s+social\s+interactions\b/i.test(text)) {
    return {
      abilityId: artifact.id,
      abilityName: artifact.name,
      sourceKind: 'artifact',
      effect: { easeSteps: 0, assetSteps: 1, damageBonus: 0, freeEffortLevels: 0 },
      scopes: ['social'],
      keywords: ['persuasion'],
      bonusLabel: '+1 asset',
      conditionLabel: 'Positive social interactions',
      isAutomatic: false,
      description: text,
    };
  }

  // Soldier's Cloak of Invisibility: asset to hiding, sneaking, remaining undetected
  if (/\basset\s+to\s+hiding,\s+sneaking,\s+and\s+remaining\s+undetected\b/i.test(text)) {
    return {
      abilityId: artifact.id,
      abilityName: artifact.name,
      sourceKind: 'artifact',
      effect: { easeSteps: 0, assetSteps: 1, damageBonus: 0, freeEffortLevels: 0 },
      scopes: ['stealth'],
      keywords: ['stealth'],
      bonusLabel: '+1 asset',
      conditionLabel: 'While not interacting / combat',
      isAutomatic: false,
      description: text,
    };
  }

  // Persuader: when visible, intimidation tasks eased by two steps
  if (/\bintimidation\s+tasks\s+are\s+eased\s+by\s+two\s+steps\b/i.test(text)) {
    return {
      abilityId: artifact.id,
      abilityName: artifact.name,
      sourceKind: 'artifact',
      effect: { easeSteps: 2, assetSteps: 0, damageBonus: 0, freeEffortLevels: 0 },
      scopes: ['social'],
      keywords: ['intimidation'],
      bonusLabel: '+2 ease',
      conditionLabel: 'Intimidation (while visible)',
      isAutomatic: false,
      description: text,
    };
  }

  // Conspicious Badge: persuasion or intimidation eased by 2 (or 3 if level >= 7)
  if (/\bpart\s+of\s+a\s+persuasion\s+or\s+intimidation\s+task,\s+the\s+task\s+is\s+eased\s+by\s+two\s+steps\b/i.test(text)) {
    const steps = level >= 7 ? 3 : 2;
    return {
      abilityId: artifact.id,
      abilityName: artifact.name,
      sourceKind: 'artifact',
      effect: { easeSteps: steps, assetSteps: 0, damageBonus: 0, freeEffortLevels: 0 },
      scopes: ['social'],
      keywords: ['persuasion', 'intimidation'],
      bonusLabel: `+${steps} ease`,
      conditionLabel: 'Persuasion / intimidation (activate)',
      isAutomatic: false,
      description: text,
    };
  }

  // Spirit Reflecting Knife: two assets for noticing invisible creatures/spirits
  if (/\btwo\s+assets\s+for\s+noticing\s+invisible\s+creatures\b/i.test(text)) {
    return {
      abilityId: artifact.id,
      abilityName: artifact.name,
      sourceKind: 'artifact',
      effect: { easeSteps: 0, assetSteps: 2, damageBonus: 0, freeEffortLevels: 0 },
      scopes: ['perception'],
      keywords: ['perception'],
      bonusLabel: '+2 assets',
      conditionLabel: 'Noticing invisible / spirits',
      isAutomatic: false,
      description: text,
    };
  }

  // Darkest Book: eases by three steps any task related to magical lore
  if (/\beases\s+by\s+three\s+steps\s+any\s+task\s+related\s+to\s+magical\s+lore\b/i.test(text)) {
    return {
      abilityId: artifact.id,
      abilityName: artifact.name,
      sourceKind: 'artifact',
      effect: { easeSteps: 3, assetSteps: 0, damageBonus: 0, freeEffortLevels: 0 },
      scopes: ['skill_specific'],
      keywords: ['knowledge'],
      bonusLabel: '+3 ease',
      conditionLabel: 'Magical lore tasks',
      isAutomatic: false,
      description: text,
    };
  }

  // Enviroscanner: asset to interfacing with computerized systems or machines
  if (/\basset\s+to\s+any\s+task\s+related\s+to\s+interfacing\s+with\s+other\s+computerized\s+systems\s+or\s+machines\b/i.test(text)) {
    return {
      abilityId: artifact.id,
      abilityName: artifact.name,
      sourceKind: 'artifact',
      effect: { easeSteps: 0, assetSteps: 1, damageBonus: 0, freeEffortLevels: 0 },
      scopes: ['skill_specific'],
      keywords: ['machines', 'hacking'],
      bonusLabel: '+1 asset',
      conditionLabel: 'Computerized systems / machines',
      isAutomatic: false,
      description: text,
    };
  }

  // Bounding Boots: asset for jumping and running (or +2 ease at lvl 6+)
  if (/\basset\s+for\s+jumping\s+and\s+running\b/i.test(text)) {
    const isHigh = level >= 6;
    return {
      abilityId: artifact.id,
      abilityName: artifact.name,
      sourceKind: 'artifact',
      effect: {
        easeSteps: isHigh ? 2 : 0,
        assetSteps: isHigh ? 0 : 1,
        damageBonus: 0,
        freeEffortLevels: 0,
      },
      scopes: ['skill_specific', 'stat_might', 'stat_speed'],
      keywords: ['athletics', 'jumping', 'running'],
      bonusLabel: isHigh ? '+2 ease' : '+1 asset',
      conditionLabel: 'Jumping & running',
      isAutomatic: false,
      description: text,
    };
  }

  // Vorpal Six-Gun: firearm attacks eased +2 damage
  if (/\battacks\s+made\s+with\s+it\s+are\s+automatically\s+eased\s+and\s+deal\s+an\s+additional\s+2\s+points?\s+of\s+damage\b/i.test(text)) {
    return {
      abilityId: artifact.id,
      abilityName: artifact.name,
      sourceKind: 'artifact',
      effect: { easeSteps: 1, assetSteps: 0, damageBonus: 2, freeEffortLevels: 0 },
      scopes: ['firearm_attack', 'ranged_attack'],
      keywords: [],
      bonusLabel: '+1 ease · +2 dmg',
      conditionLabel: 'Attacking with Vorpal Six-Gun',
      isAutomatic: false,
      description: text,
    };
  }

  // Demon Pistol: attacks eased (or +2 ease at lvl 7+)
  if (/\battacks\s+with\s+the\s+demon\s+pistol\s+are\s+eased\b/i.test(text)) {
    const steps = level >= 7 ? 2 : 1;
    return {
      abilityId: artifact.id,
      abilityName: artifact.name,
      sourceKind: 'artifact',
      effect: { easeSteps: steps, assetSteps: 0, damageBonus: 0, freeEffortLevels: 0 },
      scopes: ['firearm_attack', 'ranged_attack'],
      keywords: [],
      bonusLabel: `+${steps} ease`,
      conditionLabel: 'Attacking with Demon Pistol',
      isAutomatic: false,
      description: text,
    };
  }

  // Nanorifle: onboard AI grants an asset to attacks with the weapon
  if (/\bgranting\s+an\s+asset\s+to\s+any\s+attacks\s+made\s+with\s+the\s+weapon\b/i.test(text)) {
    return {
      abilityId: artifact.id,
      abilityName: artifact.name,
      sourceKind: 'artifact',
      effect: { easeSteps: 0, assetSteps: 1, damageBonus: 0, freeEffortLevels: 0 },
      scopes: ['firearm_attack', 'ranged_attack'],
      keywords: [],
      bonusLabel: '+1 asset',
      conditionLabel: 'Attacking with Nanorifle',
      isAutomatic: false,
      description: text,
    };
  }

  // Spear of Destiny: attacks eased (+4 dmg vs supernatural)
  if (/\battacks\s+with\s+this\s+spear\s+are\s+eased\b/i.test(text)) {
    return {
      abilityId: artifact.id,
      abilityName: artifact.name,
      sourceKind: 'artifact',
      effect: { easeSteps: 1, assetSteps: 0, damageBonus: 0, freeEffortLevels: 0 },
      scopes: ['melee_attack', 'ranged_attack'],
      keywords: [],
      bonusLabel: '+1 ease',
      conditionLabel: 'Spear of Destiny (+4 dmg & ignores Armor vs supernatural)',
      isAutomatic: false,
      description: text,
    };
  }

  // Gate Ring: shield providing +1 asset on Speed defense rolls
  if (/\bproviding\s+an\s+asset\s+on\s+speed\s+defense\s+rolls\s+for\s+the\s+duration\s+of\s+that\s+combat\b/i.test(text)) {
    return {
      abilityId: artifact.id,
      abilityName: artifact.name,
      sourceKind: 'artifact',
      effect: { easeSteps: 0, assetSteps: 1, damageBonus: 0, freeEffortLevels: 0 },
      scopes: ['defense_dodge'],
      keywords: [],
      bonusLabel: '+1 asset',
      conditionLabel: 'While Gate Ring shield active',
      isAutomatic: false,
      description: text,
    };
  }

  // Generic passive artifact fallback (e.g. custom artifacts writing "provides an asset on X" or "eases X tasks")
  const hasPassiveAsset = /\b(?:grants?|provides?)\s+(?:its\s+wearer\s+|the\s+user\s+|you\s+)?an?\s+asset\s+(?:to|on|for)\b/i.test(text);
  const hasPassiveEase = /\b(?:eases?\s+(?:all\s+)?(?:your\s+|the\s+user'?s\s+)?|are\s+eased)\b/i.test(text);
  if ((hasPassiveAsset || hasPassiveEase) && !/\b(?:armor|shield|light\s+melee|medium\s+long|heavy\s+long|fires\s+a|beam|wand\s+emits)\b/i.test(text)) {
    const assetSteps = hasPassiveAsset ? 1 : 0;
    const easeSteps = !hasPassiveAsset && hasPassiveEase ? 1 : 0;
    const keywords = extractKeywords(text);
    const scopes: RollModifierScope[] = [];
    if (/\bsocial|persuad|charm|intimidat|decept/i.test(text)) scopes.push('social');
    if (/\bstealth|sneak|hid/i.test(text)) scopes.push('stealth');
    if (/\bpercept|notic|spot|search/i.test(text)) scopes.push('perception');
    if (scopes.length === 0) scopes.push(keywords.length > 0 ? 'skill_specific' : 'any');
    const effect: EnablerModifierEffect = {
      easeSteps,
      assetSteps,
      damageBonus: 0,
      freeEffortLevels: 0,
    };
    return {
      abilityId: artifact.id,
      abilityName: artifact.name,
      sourceKind: 'artifact',
      effect,
      scopes,
      keywords,
      bonusLabel: buildBonusLabel(effect),
      conditionLabel: 'Artifact',
      isAutomatic: false,
      description: text,
    };
  }

  return null;
}

/**
 * Extracts roll-time modifiers from character Species and Descriptor traits
 * (e.g. Delph pheromone social & camouflage stealth assets, Prota shaped-body asset).
 */
export function extractTraitRollModifiers(
  character: CypherCharacter
): ExtractedEnablerModifier[] {
  const mods: ExtractedEnablerModifier[] = [];
  const speciesName = (character.sentence.species?.name ?? '').trim().toLowerCase();

  if (speciesName === 'delph') {
    mods.push({
      abilityId: 'trait_delph_social',
      abilityName: 'Delph Pheromones',
      sourceKind: 'species',
      effect: { easeSteps: 0, assetSteps: 1, damageBonus: 0, freeEffortLevels: 0 },
      scopes: ['social'],
      keywords: ['persuasion', 'deception'],
      bonusLabel: '+1 asset',
      conditionLabel: 'Positive social (if pheromone affects target)',
      isAutomatic: false,
      description:
        'You can apply an asset to positive social interactions (whether using charm or deception) if your pheromone affects whoever you are talking to.',
    });
    mods.push({
      abilityId: 'trait_delph_stealth',
      abilityName: 'Delph Camouflage',
      sourceKind: 'species',
      effect: { easeSteps: 0, assetSteps: 1, damageBonus: 0, freeEffortLevels: 0 },
      scopes: ['stealth'],
      keywords: ['stealth'],
      bonusLabel: '+1 asset',
      conditionLabel: 'Stealth (after 10m skin adaptation)',
      isAutomatic: false,
      description:
        'When you take ten minutes to update your skin design for a certain environment, you gain an asset to stealth tasks in that environment.',
    });
  } else if (speciesName === 'prota') {
    mods.push({
      abilityId: 'trait_prota_shape',
      abilityName: 'Prota Body Shaping',
      sourceKind: 'species',
      effect: { easeSteps: 0, assetSteps: 1, damageBonus: 0, freeEffortLevels: 0 },
      scopes: ['any'],
      keywords: [],
      bonusLabel: '+1 asset',
      conditionLabel: 'Task you shaped your body for',
      isAutomatic: false,
      description: 'You gain an asset to a specific task that you have shaped your body for.',
    });
  }

  return mods;
}

/**
 * Returns all enabler/passive roll modifiers on the character (abilities, non-depleted artifacts,
 * and species/descriptor traits) that apply (automatically or optionally) to the given roll context.
 */
export function getApplicableEnablerModifiers(
  character: CypherCharacter,
  context: RollContext,
  sheetMods?: ComputedSheetModifiers
): ApplicableEnablerModifier[] {
  const mods = sheetMods ?? computeCharacterSheetModifiers(character);
  const results: ApplicableEnablerModifier[] = [];

  const defenseAlreadyAppliedIds = new Set<string>(
    context.defenseKind ? mods.defenses[context.defenseKind].appliedSourceIds : []
  );
  const weaponBaseDamageSourceIds = new Set<string>(
    context.weapon
      ? getMatchingWeaponDamageBonuses(context.weapon, mods.weaponDamageBonuses).map(
          (b) => b.sourceId
        )
      : []
  );

  const candidates: ExtractedEnablerModifier[] = [];
  for (const ability of character.abilities) {
    const extracted = extractEnablerRollModifier(ability);
    if (extracted) {
      candidates.push({ ...extracted, sourceKind: 'ability' });
    }
  }
  for (const artifact of character.artifacts ?? []) {
    const extracted = extractArtifactRollModifier(artifact);
    if (extracted) {
      candidates.push(extracted);
    }
    // Red Riding Hood also hinders stealth tasks (-1)
    if (
      !artifact.depleted &&
      /\ball\s+tasks\s+involving\s+sneaking\s+and\s+hiding\s+are\s+hindered\b/i.test(
        artifact.effect ?? ''
      )
    ) {
      candidates.push({
        abilityId: `${artifact.id}_stealth_hinder`,
        abilityName: `${artifact.name} (Conspicuous)`,
        sourceKind: 'artifact',
        effect: { easeSteps: -1, assetSteps: 0, damageBonus: 0, freeEffortLevels: 0 },
        scopes: ['stealth'],
        keywords: ['stealth'],
        bonusLabel: '−1 hinder',
        conditionLabel: 'Sneaking / hiding hindered',
        isAutomatic: true,
        description: artifact.effect,
      });
    }
  }
  for (const traitMod of extractTraitRollModifiers(character)) {
    candidates.push(traitMod);
  }

  for (const extracted of candidates) {
    if (!matchesRollContext(extracted, context)) continue;

    // Avoid double-counting passive defense modifiers already folded into getDefenseModifiers()
    if (
      context.defenseKind &&
      defenseAlreadyAppliedIds.has(extracted.abilityId) &&
      extracted.effect.freeEffortLevels === 0
    ) {
      continue;
    }

    let defaultEnabled = extracted.isAutomatic;

    if (extracted.sheetCondition) {
      const status = evaluateSheetCondition(extracted.sheetCondition, character, context);
      if (status === 'unmet') {
        // Sheet state definitively says this condition is not met right now (e.g., not wounded enough)
        continue;
      }
      if (status === 'unknown') {
        // Cannot verify automatically (e.g. freeform roll retry), offer as opt-in toggle
        defaultEnabled = false;
      }
      if (status === 'met' && !extracted.effect.poolCost) {
        defaultEnabled = true;
      }
    }

    const resolvedFreeEffortLevels =
      extracted.tierScaling && character.tier >= extracted.tierScaling.minTier
        ? Math.max(extracted.effect.freeEffortLevels, extracted.tierScaling.freeEffortLevels)
        : extracted.effect.freeEffortLevels;

    const damageAlreadyInWeaponBase =
      !!context.weapon &&
      extracted.effect.damageBonus > 0 &&
      (!!extracted.usesMechanicsWeaponDamage ||
        weaponBaseDamageSourceIds.has(extracted.abilityId));

    // For generic stat task labels ("Speed Task"), don't auto-enable activity-specific scopes
    // like Stealth or Perception — offer them as opt-in toggles instead.
    const isGenericLabel = /^(might|speed|intellect)\s+task$|^custom\s+task\s+roll$/i.test(
      context.label.trim()
    );
    if (
      isGenericLabel &&
      extracted.scopes.every((s) =>
        ['stealth', 'perception', 'social', 'skill_specific'].includes(s)
      )
    ) {
      defaultEnabled = false;
    }

    results.push({
      ...extracted,
      bonusLabel: buildBonusLabel(extracted.effect, resolvedFreeEffortLevels),
      resolvedFreeEffortLevels,
      defaultEnabled,
      damageAlreadyInWeaponBase,
    });
  }

  // Sort automatic modifiers first, then alphabetically by name
  results.sort((a, b) => {
    if (a.defaultEnabled !== b.defaultEnabled) return a.defaultEnabled ? -1 : 1;
    return a.abilityName.localeCompare(b.abilityName);
  });

  return results;
}
