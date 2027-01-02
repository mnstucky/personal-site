import type {
  AdvancementChoiceType,
  AttackTargetKind,
  CoopActionKind,
  DefenseKind,
  GenreId,
  GmTaskType,
  ProficiencyCategory,
  RecoveryDuration,
  RecoveryLinkedDuration,
  SkillLevel,
  StatName,
  WoundSeverity,
} from '../types/cypher';

// ============================================================================
// Sheet & Rules Display Labels
// ============================================================================

export const GENRE_OPTIONS: Array<{ id: GenreId; label: string }> = [
  { id: 'real_world', label: 'Real World / Modern' },
  { id: 'real_world_espionage', label: 'Real World / Espionage' },
  { id: 'real_world_crime_thriller', label: 'Real World / Crime Thriller' },
  { id: 'real_world_action_and_adventure', label: 'Real World / Action & Adventure' },
  { id: 'real_world_rescue', label: 'Real World / Rescue' },
  { id: 'real_world_historical', label: 'Real World / Historical' },
  { id: 'real_world_horror', label: 'Real World / Horror' },
  { id: 'real_world_magic', label: "Real World / …and there's Magic" },
  { id: 'fantasy', label: 'Fantasy (General)' },
  { id: 'fantasy_dungeon', label: 'Fantasy / Dungeon Fantasy' },
  { id: 'fantasy_swords_sorcery', label: 'Fantasy / Swords & Sorcery' },
  { id: 'fantasy_epic', label: 'Fantasy / Epic Fantasy' },
  { id: 'science_fiction', label: 'Science Fiction (General)' },
  { id: 'hard_sci_fi', label: 'Hard Sci-Fi' },
  { id: 'space_opera', label: 'Space Opera' },
  { id: 'postapocalypse', label: 'Postapocalypse' },
  { id: 'superheroes', label: 'Superheroes' },
];

export const SKILL_LEVEL_LABELS: Record<SkillLevel, string> = {
  inability: 'Inability (-1)',
  trained: 'Trained (+1)',
  specialized: 'Specialized (+2)',
  expert: 'Expert (+3)',
};

export const PROFICIENCY_LABELS: Record<ProficiencyCategory, string> = {
  light_weapon: 'Light Weapons',
  medium_weapon: 'Medium Weapons',
  heavy_weapon: 'Heavy Weapons',
  unarmed: 'Unarmed',
  light_armor: 'Light Armor',
  medium_armor: 'Medium Armor',
  heavy_armor: 'Heavy Armor',
  shield: 'Shields',
};

export const DEFENSE_LABELS: Record<DefenseKind, string> = {
  block: 'Block (Might)',
  dodge: 'Dodge (Speed)',
  might_endure: 'Might Endurance',
  intellect_resist: 'Intellect Resistance',
};

export const ATTACK_TARGET_LABELS: Record<AttackTargetKind, string> = {
  light_bashing: 'Light Bashing',
  light_bladed: 'Light Bladed',
  light_ranged: 'Light Ranged',
  medium_bashing: 'Medium Bashing',
  medium_bladed: 'Medium Bladed',
  medium_ranged: 'Medium Ranged',
  heavy_bashing: 'Heavy Bashing',
  heavy_bladed: 'Heavy Bladed',
  heavy_ranged: 'Heavy Ranged',
  unarmed: 'Unarmed',
  ability: 'Specific Ability',
  weapon_name: 'Specific Weapon',
};

export const RECOVERY_DURATION_LABELS: Record<RecoveryDuration, string> = {
  one_action: '1 Action',
  ten_minute: '10 Minutes',
  one_hour: '1 Hour',
  ten_hour: '10 Hours',
};

export const RECOVERY_LINKED_LABELS: Record<RecoveryLinkedDuration, string> = {
  instant: 'Instant',
  one_round: '1 Round',
  until_ten_minute_recovery: 'Until 10-min Recovery',
  until_one_hour_recovery: 'Until 1-hr Recovery',
  until_ten_hour_recovery: 'Until 10-hr Recovery',
  permanent: 'Permanent',
  special: 'Special',
};

export const ADVANCEMENT_LABELS: Record<AdvancementChoiceType, { title: string; short: string }> = {
  increase_capabilities: {
    title: 'Increase Capabilities',
    short: '+4 Pool Points',
  },
  move_toward_perfection: {
    title: 'Move Toward Perfection',
    short: '+1 Edge',
  },
  extra_effort: {
    title: 'Extra Effort',
    short: '+1 Effort Cap',
  },
  skill_training: {
    title: 'Skill Training / Spec',
    short: 'Train/Spec Skill',
  },
  other: {
    title: 'Other / Ability Swap',
    short: 'Extra Ability / Option',
  },
};

export const RALLY_SPECS: Record<
  WoundSeverity,
  { mightCost: number; time: string; note: string; genreRestricted?: boolean }
> = {
  minor: {
    mightCost: 2,
    time: 'One action',
    note: 'Spend 2 Might (Edge does not apply)',
  },
  moderate: {
    mightCost: 5,
    time: 'One action',
    note: 'Spend 5 Might (Edge does not apply)',
  },
  major: {
    mightCost: 10,
    time: 'One action',
    note: 'Spend 10 Might (Edge does not apply; genre-restricted, e.g. Superheroes)',
    genreRestricted: true,
  },
};

export const TREATMENT_SPECS: Record<
  WoundSeverity,
  {
    difficulty: number;
    time: string;
    note: string;
  }
> = {
  minor: {
    difficulty: 0,
    time: '1 minute',
    note: 'Routine Intellect task (healing skill relevant)',
  },
  moderate: {
    difficulty: 3,
    time: '10 minutes',
    note: 'Intellect task (healing skill relevant)',
  },
  major: {
    difficulty: 6,
    time: '1 hour',
    note: 'Intellect task (healing skill relevant)',
  },
};

export const RECOVERY_WOUND_NOTES: Record<RecoveryDuration, string> = {
  one_action: 'No wound removal (+2 if Last action)',
  ten_minute: 'Removes all minor wounds',
  one_hour: 'Removes 1 moderate or all minor',
  ten_hour: 'Removes all minor & mod; D6 Might for 1 major',
};

export const COMBAT_MINOR_EFFECT_EXAMPLES: string[] = [
  'Damage object (+3 damage split between foe and held object)',
  'Distract (hinder foe’s tasks for 1 round)',
  'Knock back (forced back a few feet)',
  'Move past (short distance as extra action)',
  'Strike a specific body part (GM-ruled effect)',
];

export const COMBAT_MAJOR_EFFECT_EXAMPLES: string[] = [
  'Disarm (foe drops one held object)',
  'Impair (all foe’s tasks hindered for rest of combat)',
  'Knock down (prone; can get up on their turn)',
  'Stun (foe loses their next action)',
];

// ============================================================================
// GM Task Labels, Difficulty Table & Sign Convention Helpers
// ============================================================================

export const DIFFICULTY_TABLE: Array<{
  level: number;
  label: string;
  tn: number;
  description: string;
}> = [
  { level: 0, label: 'Routine', tn: 0, description: 'Automatic success (no roll required)' },
  { level: 1, label: 'Simple', tn: 3, description: 'Most people can do this most of the time' },
  { level: 2, label: 'Standard', tn: 6, description: 'Typical task, most people can usually do this' },
  { level: 3, label: 'Demanding', tn: 9, description: 'Requires attention' },
  { level: 4, label: 'Difficult', tn: 12, description: 'Training would help' },
  { level: 5, label: 'Challenging', tn: 15, description: 'Even trained people fail' },
  { level: 6, label: 'Intimidating', tn: 18, description: 'Normal people almost never succeed' },
  { level: 7, label: 'Formidable', tn: 21, description: 'Impossible without skills or great effort' },
  { level: 8, label: 'Heroic', tn: 24, description: 'Worthy of tales told for years afterward' },
  { level: 9, label: 'Immortal', tn: 27, description: 'Worthy of legends that last lifetimes' },
  { level: 10, label: 'Impossible', tn: 30, description: 'Normal humans could not consider' },
];

export const GM_TASK_TYPE_META: Record<
  GmTaskType,
  { label: string; short: string; defaultStat: StatName; description: string }
> = {
  action: {
    label: 'Action / Task',
    short: 'Action',
    defaultStat: 'intellect',
    description: 'General action: climb, search, operate, etc.',
  },
  attack: {
    label: 'Attack',
    short: 'Attack',
    defaultStat: 'might',
    description: 'Melee (Might/Speed), ranged (Speed), or ability attack.',
  },
  defense_block: {
    label: 'Defense: Block',
    short: 'Block',
    defaultStat: 'might',
    description: 'Might defense to reduce wound severity by 1 step.',
  },
  defense_dodge: {
    label: 'Defense: Dodge',
    short: 'Dodge',
    defaultStat: 'speed',
    description: 'Speed defense to avoid being hit.',
  },
  defense_might: {
    label: 'Defense: Might Endure',
    short: 'Endure',
    defaultStat: 'might',
    description: 'Might defense vs. poison, disease, or physical effect.',
  },
  defense_intellect: {
    label: 'Defense: Intellect Resist',
    short: 'Resist',
    defaultStat: 'intellect',
    description: 'Intellect defense vs. mental effect or persuasion.',
  },
  initiative: {
    label: 'Initiative',
    short: 'Init',
    defaultStat: 'speed',
    description: 'Speed task vs. NPC level (or d20 + 3×easing).',
  },
  social: {
    label: 'Social Interaction',
    short: 'Social',
    defaultStat: 'intellect',
    description: 'Charm, Deception, Intimidation, or persuasion.',
  },
  object_damage: {
    label: 'Damage Object',
    short: 'Object',
    defaultStat: 'might',
    description: 'Attack vs. object level; damage overcomes armor (= level).',
  },
};

/** Converts stored GmModifier.steps (+ hinder / − ease) to unified roll convention (+ ease / − hinder). */
export function gmModifierToEaseSteps(modSteps: number): number {
  return modSteps === 0 ? 0 : -modSteps;
}

/** Converts unified roll convention (+ ease / − hinder) to stored GmModifier.steps (+ hinder / − ease). */
export function easeStepsToGmModifierSteps(easeSteps: number): number {
  return easeSteps === 0 ? 0 : -easeSteps;
}

/** Formats a step delta in the unified roll convention (+N ease / −N hinder / 0). */
export function formatEaseStepDelta(easeSteps: number): string {
  if (easeSteps === 0) return '0';
  return easeSteps > 0 ? `+${easeSteps} ease` : `−${Math.abs(easeSteps)} hinder`;
}

export const PRESET_GM_MODIFIERS: Array<{ label: string; steps: number }> = [
  { label: 'Surprise ambush (unaware)', steps: -2 },
  { label: 'Attacker invisible / target blinded', steps: -2 },
  { label: 'Ranged ambush from hidden (unaware)', steps: -2 },
  { label: 'Higher ground (attack)', steps: -1 },
  { label: 'Prone target (melee)', steps: -1 },
  { label: 'Target dazed', steps: -1 },
  { label: 'Target on guard (attacker unseen)', steps: -1 },
  { label: 'Moving short distance', steps: 1 },
  { label: 'Heavy weapon + immediate move', steps: 1 },
  { label: 'Extreme / beyond weapon range (ranged)', steps: 1 },
  { label: 'Running long distance', steps: 2 },
  { label: 'Target guarding', steps: 1 },
  { label: 'Sturdy cover', steps: 1 },
  { label: 'Dim light (short range)', steps: 1 },
  { label: 'Very dim light (immediate range)', steps: 1 },
  { label: 'Very dim light (short range)', steps: 2 },
  { label: 'Mist (ranged) / dense mist (melee)', steps: 1 },
  { label: 'Prone target (ranged)', steps: 1 },
  { label: 'Target moving very fast', steps: 1 },
  { label: 'Moving mount / vehicle (attacker)', steps: 1 },
  { label: 'Listing ship / vibrating platform', steps: 1 },
  { label: 'Deep water (waist+) / underwater stabbing', steps: 1 },
  { label: 'Underwater (bashing / slashing)', steps: 2 },
  { label: 'High gravity (physical / attacks)', steps: 1 },
  { label: 'Low / zero gravity (physical / attacks)', steps: 1 },
  { label: 'Trying to disarm target', steps: 2 },
  { label: 'Aiming for specific limb', steps: 2 },
  { label: 'Trying to blind target', steps: 3 },
  { label: 'Darkness (location known)', steps: 4 },
  { label: 'Area attack (dodge hindered; skip if Area checkbox is set)', steps: 1 },
];

/** Preset GM modifiers converted once to unified roll convention (+ = ease, − = hinder). */
export const PRESET_EASE_MODIFIERS: Array<{ label: string; easeSteps: number }> =
  PRESET_GM_MODIFIERS.map((m) => ({
    label: m.label,
    easeSteps: gmModifierToEaseSteps(m.steps),
  }));

export const COOP_ACTION_LABELS: Record<
  CoopActionKind,
  { label: string; summary: string }
> = {
  help: {
    label: 'Help',
    summary: 'Grants +1 asset (+2 if trained in relevant skill). Subject to 2-asset cap.',
  },
  distraction: {
    label: 'Distraction',
    summary: 'Hinders a foe’s actions by 1 step for 1 round (max 1 from distraction).',
  },
  draw_attack: {
    label: 'Draw the Attack',
    summary: 'Redirects attack to self; self defense hindered by 2 steps.',
  },
  take_attack: {
    label: 'Take the Attack',
    summary: 'Intercept a hit on an ally; take the hit + 1 additional minor wound.',
  },
};
