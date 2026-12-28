import {
  CharacterAbility,
  CypherCharacter,
  DefenseKind,
  SkillEntry,
  StatName,
  WeaponItem,
} from '../types/cypher';
import { getSkillSteps, getWeaponAttackMode } from './cypherRules';
import {
  RollContext,
  canAbilityBeRolled,
  isEnablerOrPassiveAbility,
} from './enablerModifiers';

// ============================================================================
// Ability Interaction Classification (Enabler vs Use-Only vs Attack vs Task)
// ============================================================================

export type AbilityInteractionMode =
  | 'enabler_passive'
  | 'use_only'
  | 'roll_attack'
  | 'roll_task';

export interface AbilityInteraction {
  mode: AbilityInteractionMode;
  stat: StatName;
  baseDamage?: number;
  isAreaAttack?: boolean;
}

function inferAbilityStat(ability: CharacterAbility): StatName {
  if (ability.cost?.stat) return ability.cost.stat;
  const text = ability.description ?? '';
  if (/\bmight\s+(?:attack|roll|task)\b/i.test(text)) return 'might';
  if (/\bspeed\s+(?:attack|roll|task)\b/i.test(text)) return 'speed';
  if (/\bintellect\s+(?:attack|roll|task)\b/i.test(text)) return 'intellect';
  if (/\bmelee\s+attack\b/i.test(text)) return 'might';
  if (/\branged\s+attack\b/i.test(text)) return 'speed';
  return 'intellect';
}

function extractAbilityBaseDamage(text: string): number | undefined {
  // Ignore "additional X damage" or "extra X damage" (those are modifiers, not base damage)
  const patterns = [
    /\binflict(?:s|ing)?\s+(\d+)\s+(?:points?\s+of\s+)?damage\b/i,
    /\bdeal(?:s|ing)?\s+(\d+)\s+(?:points?\s+of\s+)?damage\b/i,
    /\bfor\s+(\d+)\s+(?:points?\s+of\s+)?damage\b/i,
  ];
  for (const re of patterns) {
    const m = text.match(re);
    if (m) {
      const val = parseInt(m[1], 10);
      if (val > 0 && val <= 20) return val;
    }
  }
  return undefined;
}

/**
 * Classifies how a character ability should be triggered on the character sheet:
 * - `enabler_passive`: Non-rollable enabler/passive (no action button; modifies rolls automatically or via toggle).
 * - `use_only`: Active ability that does NOT require a d20 roll (shows a "Use" button that spends Pool & logs).
 * - `roll_attack`: Attack ability or rollable attack enabler (shows "Attack" and opens DiceRollerModal in attack mode).
 * - `roll_task`: Task ability or rollable task enabler (shows "Roll" and opens DiceRollerModal in task mode).
 */
export function classifyAbilityInteraction(ability: CharacterAbility): AbilityInteraction {
  const stat = inferAbilityStat(ability);
  const text = (ability.description ?? '').trim();

  if (isEnablerOrPassiveAbility(ability)) {
    if (!canAbilityBeRolled(ability)) {
      return { mode: 'enabler_passive', stat };
    }
    const isAttack =
      /\b(?:make\s+an?\s+(?:additional\s+|immediate\s+|unmodified\s+|extra\s+|free\s+|melee\s+|ranged\s+|might\s+|speed\s+|intellect\s+)?attack|you\s+can\s+attack\s+up\s+to)\b/i.test(
        text
      );
    if (isAttack) {
      return {
        mode: 'roll_attack',
        stat,
        baseDamage: extractAbilityBaseDamage(text),
        isAreaAttack: /\b(area|all\s+targets|up\s+to\s+(?:three|four|five)\s+targets)\b/i.test(text),
      };
    }
    return { mode: 'roll_task', stat };
  }

  // Non-enabler action abilities: distinguish attack rolls, task rolls, and no-roll utility/buff actions.
  const isAttack =
    /\b(?:attack\s+roll|make\s+an?\s+(?:hindered\s+|eased\s+|melee\s+|ranged\s+|might\s+|speed\s+|intellect\s+)?attack|separate\s+attacks?|melee\s+attack|ranged\s+attack|intellect\s+attack|might\s+attack|speed\s+attack|attack\s+a\s+foe|attack\s+with\s+a\b|inflict(?:s|ing)?\s+\d+\s+(?:points?\s+of\s+)?damage|deal(?:s|ing)?\s+\d+\s+(?:points?\s+of\s+)?damage|throw\s+your\s+shield\s+as\s+a)\b/i.test(
      text
    ) &&
    !/\bautomatically\s+inflicts?\b/i.test(text) &&
    !/\bno\s+roll\s+required\b/i.test(text);

  if (isAttack) {
    return {
      mode: 'roll_attack',
      stat,
      baseDamage: extractAbilityBaseDamage(text),
      isAreaAttack:
        /\b(adjacent\s+immediate\s+area|all\s+creatures\s+within|all\s+targets\s+within|everyone\s+within|up\s+to\s+(?:three|four|five)\s+targets\s+in\s+the\s+area)\b/i.test(
          text
        ),
    };
  }

  const requiresTaskRoll =
    /\b(?:succeed\s+(?:at|on)\s+an?\s+|make\s+an?\s+(?:might|speed|intellect)\s+(?:roll|task)|attempt\s+an?\s+(?:difficulty\s+\d+\s+)?(?:might|speed|intellect|stealth|perception|persuasion|deception|intimidation)\s+(?:roll|task)|intellect\s+roll|might\s+roll|speed\s+roll|intellect\s+task|might\s+task|speed\s+task|difficulty\s+\d+|roll\s+a\s+d\d+|opposing\s+(?:might|speed|intellect)|brainwash|persuade|intimidate|deceive|hack\s+into|pick\s+a\s+lock)\b/i.test(
      text
    );

  if (requiresTaskRoll) {
    return { mode: 'roll_task', stat };
  }

  return { mode: 'use_only', stat };
}

// ============================================================================
// Skill Stat Inference, Rollability & Roll Matching
// ============================================================================

export type SkillRollRole = 'defense_modifier' | 'attack_modifier' | 'rollable';

export function getDefenseKindFromSkill(skill: SkillEntry): DefenseKind | undefined {
  if (skill.specialization?.kind === 'defense') {
    return skill.specialization.target;
  }
  const lower = skill.name.toLowerCase();
  if (/\bblock(?:ing)?\b/.test(lower)) return 'block';
  if (/\bdodg(?:e|ing)\b|\bspeed\s+defense\b/.test(lower)) return 'dodge';
  if (/\bmight\s+defense\b|\bmight\s+endur/.test(lower)) return 'might_endure';
  if (/\bintellect\s+defense\b|\bintellect\s+resist/.test(lower)) return 'intellect_resist';
  return undefined;
}

/**
 * Determines whether a skill is a combat modifier-only skill (applied automatically
 * to defense rolls or weapon attacks) vs a standalone rollable skill.
 */
export function getSkillRollRole(skill: SkillEntry): SkillRollRole {
  if (
    skill.specialization?.kind === 'defense' ||
    getDefenseKindFromSkill(skill) !== undefined ||
    /^(?:defend(?:ing)?|defense\s*\/)/i.test(skill.name.trim())
  ) {
    return 'defense_modifier';
  }

  if (
    (skill.specialization?.kind === 'attack' && skill.specialization.target !== 'ability') ||
    /^attack(?:ing)?\b|\b(?:light|medium|heavy)\s+(?:bashing|bladed|ranged|weapons?)\b/i.test(
      skill.name.trim()
    )
  ) {
    return 'attack_modifier';
  }

  return 'rollable';
}

const MIGHT_SKILL_RE =
  /\b(athletics|climb(?:ing)?|jump(?:ing)?|swim(?:ming)?|lift(?:ing)?|carry(?:ing)?|smash(?:ing)?|break(?:ing)?|endurance|block(?:ing)?|might\s+defense|woodcutting|mining|firefighting|heavy\s+equipment|melee|unarmed|bashing)\b/i;

const SPEED_SKILL_RE =
  /\b(stealth|sneak(?:ing)?|gymnastics|balanc(?:e|ing)|initiative|dodg(?:e|ing)|speed\s+defense|escap(?:e|ing)|lockpicking|pickpocketing|pilot(?:ing)?|driv(?:e|ing)|rid(?:e|ing)|run(?:ning)?|sprint(?:ing)?|reflex|acrobatics|disarming\s+traps|zero-g|gunnery|ranged|firearm|throw(?:ing)?|sleight\s+of\s+hand)\b/i;

export function inferSkillStat(skill: SkillEntry): StatName {
  if (skill.defaultStat) return skill.defaultStat;

  if (skill.specialization?.kind === 'defense') {
    const t = skill.specialization.target;
    if (t === 'block' || t === 'might_endure') return 'might';
    if (t === 'intellect_resist') return 'intellect';
    return 'speed';
  }

  if (skill.specialization?.kind === 'attack') {
    const t = skill.specialization.target;
    if (t.includes('ranged')) return 'speed';
    if (t === 'ability') return 'intellect';
    return 'might';
  }

  if (MIGHT_SKILL_RE.test(skill.name)) return 'might';
  if (SPEED_SKILL_RE.test(skill.name)) return 'speed';
  return 'intellect';
}

function doesAttackSkillMatchWeapon(skill: SkillEntry, weapon: WeaponItem): boolean {
  const weaponTraits = weapon.traits.map((t) => t.toLowerCase());
  if (skill.specialization?.kind === 'attack') {
    const target = skill.specialization.target;
    if (target === 'unarmed') return weapon.weight === 'unarmed';
    if (target === 'weapon_name') {
      return (
        !!skill.specialization.label &&
        weapon.name.toLowerCase().includes(skill.specialization.label.toLowerCase())
      );
    }
    if (target === 'ability') return false;
    const [w, trait] = target.split('_');
    return w === weapon.weight && weaponTraits.includes(trait);
  }

  // Name-based fallback for skills like "Attacking (Unarmed)" or "Attacking (Light Bladed)"
  const lower = skill.name.toLowerCase();
  if (!/\b(attack|weapon|unarmed|gunnery|bashing|bladed|ranged)\b/.test(lower)) return false;
  if (lower.includes('unarmed')) return weapon.weight === 'unarmed';
  if (lower.includes(weapon.name.toLowerCase())) return true;
  const mode = getWeaponAttackMode(weapon);
  const weightMatch =
    (weapon.weight === 'light' && lower.includes('light')) ||
    (weapon.weight === 'medium' && lower.includes('medium')) ||
    (weapon.weight === 'heavy' && lower.includes('heavy'));
  if (weightMatch) {
    if (lower.includes('bashing')) return weaponTraits.includes('bashing');
    if (lower.includes('bladed')) return weaponTraits.includes('bladed');
    if (lower.includes('ranged')) return mode === 'ranged';
    if (lower.includes('weapon')) return true;
  }
  return false;
}

export interface MatchedSkillsForRoll {
  /** Unambiguous best-matching skill for this roll context, if any. */
  autoSkill: SkillEntry | null;
  /**
   * Combined skill steps from all exact-matching skills (clamped to [-1, 3]).
   * Handles cases like two separate Initiative trainings stacking to Specialized (+2)
   * or a Trained skill cancelling an Inability to 0.
   */
  autoSkillSteps: number;
  /** All exact-matching skills that contributed to autoSkillSteps. */
  autoMatchedSkills: SkillEntry[];
  /** Plausibly relevant skills (including Inabilities) to offer as quick-select chips. */
  suggestedSkills: SkillEntry[];
}

/**
 * Finds character skills that automatically match or plausibly apply to a roll.
 * Includes both positive skills (Trained/Specialized/Expert) and Inabilities (-1).
 */
export function getMatchingSkillsForRoll(
  character: CypherCharacter,
  context: RollContext
): MatchedSkillsForRoll {
  const haystack = `${context.label} ${context.taskDescription ?? ''}`.toLowerCase();
  const isDefense = context.kind === 'defense' || !!context.defenseKind;
  const isInitiative =
    !!context.isInitiative ||
    context.taskType === 'initiative' ||
    /\binitiative\b/i.test(haystack);

  const exactMatches: SkillEntry[] = [];
  const suggested: SkillEntry[] = [];

  for (const skill of character.skills) {
    const role = getSkillRollRole(skill);

    if (isDefense) {
      if (role !== 'defense_modifier') continue;
      const defKind = getDefenseKindFromSkill(skill);
      if (defKind && defKind === context.defenseKind) {
        exactMatches.push(skill);
      } else if (!defKind) {
        suggested.push(skill);
      }
      continue;
    }

    if (context.isAttack) {
      const isAbilityAttackSkill =
        skill.specialization?.kind === 'attack' && skill.specialization.target === 'ability';
      if (role !== 'attack_modifier' && !isAbilityAttackSkill) continue;
      if (context.weapon) {
        if (doesAttackSkillMatchWeapon(skill, context.weapon)) {
          exactMatches.push(skill);
        }
      } else {
        if (isAbilityAttackSkill || /\battack\b/i.test(skill.name)) {
          suggested.push(skill);
        }
      }
      continue;
    }

    // Non-attack, non-defense rolls: exclude combat attack/defense modifier skills
    if (role !== 'rollable') continue;

    if (isInitiative) {
      if (/\binitiative\b/i.test(skill.name)) {
        exactMatches.push(skill);
      } else if (/\b(percept|aware|reflex)\b/i.test(skill.name)) {
        suggested.push(skill);
      }
      continue;
    }

    if (context.kind === 'treatment') {
      if (/\b(heal|medic|treat|first aid)\b/i.test(skill.name)) {
        exactMatches.push(skill);
      }
      continue;
    }

    // Check explicit keyword match between skill name and roll label/description
    const tokens = skill.name
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((t) => t.length >= 4);
    const matchesText =
      tokens.length > 0 &&
      tokens.some((tok) => {
        const stem = tok.replace(/(?:ation|ition|tion|sion|ing|ment|ness|ity|er|ed|es|s)$/, '');
        const key = stem.length >= 4 ? stem : tok;
        return haystack.includes(key);
      });

    if (matchesText) {
      exactMatches.push(skill);
      continue;
    }

    if (
      context.taskType === 'social' &&
      /\b(charm|decept|intimidat|persuad|social|diplom|bluff|negotiat|motive|insight)\b/i.test(
        skill.name
      )
    ) {
      suggested.push(skill);
      continue;
    }

    // Offer same-stat skills as quick-select chips on general tasks
    if (inferSkillStat(skill) === context.stat) {
      suggested.push(skill);
    }
  }

  // Pick best autoSkill if there's an exact match:
  // For initiative with multiple matching skills (e.g. Trained + Inability or two Trainings),
  // combine steps clamped to [-1, 3] per Cypher rules.
  let autoSkill: SkillEntry | null = null;
  let autoSkillSteps = 0;
  let autoMatchedSkills: SkillEntry[] = [];
  if (exactMatches.length > 0) {
    const sorted = [...exactMatches].sort(
      (a, b) => getSkillSteps(b.level) - getSkillSteps(a.level)
    );
    if (isInitiative && exactMatches.length > 1) {
      const summed = exactMatches.reduce((sum, s) => sum + getSkillSteps(s.level), 0);
      autoSkillSteps = Math.max(-1, Math.min(3, summed));
      autoMatchedSkills = sorted;
      autoSkill = autoSkillSteps === 0 ? null : sorted[0];
    } else {
      autoSkill = sorted[0];
      autoSkillSteps = getSkillSteps(sorted[0].level);
      autoMatchedSkills = [sorted[0]];
    }
  }

  const seen = new Set<string>();
  const combinedSuggested: SkillEntry[] = [];
  for (const s of [...exactMatches, ...suggested]) {
    if (seen.has(s.id)) continue;
    seen.add(s.id);
    combinedSuggested.push(s);
  }

  return {
    autoSkill,
    autoSkillSteps,
    autoMatchedSkills,
    suggestedSkills: combinedSuggested,
  };
}
