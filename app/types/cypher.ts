// ============================================================================
// 2026 Cypher System: OG-CRD v1.01r TypeScript Schema
// Based on Old Gus' Cypher Reference Document (OG-CRD v1.01r, July 29, 2026)
// and the 2026 Cypher Character Rulebook (CCR).
// ============================================================================

// ============================================================================
// Core Primitives & Genre Definitions
// ============================================================================

export type StatName = 'might' | 'speed' | 'intellect';

export type Tier = 1 | 2 | 3 | 4 | 5 | 6;

export type GenreId =
  | 'real_world'
  | 'real_world_espionage'
  | 'real_world_crime_thriller'
  | 'real_world_action_and_adventure'
  | 'real_world_rescue'
  | 'real_world_historical'
  | 'real_world_horror'
  | 'real_world_magic'
  | 'fantasy'
  | 'fantasy_dungeon'
  | 'fantasy_swords_sorcery'
  | 'fantasy_epic'
  | 'science_fiction'
  | 'hard_sci_fi'
  | 'space_opera'
  | 'postapocalypse'
  | 'superheroes'
  | (string & {});

// ============================================================================
// Stats, Effort, Wounds & Recoveries
// ============================================================================

export interface StatBlock {
  maxPool: number;
  currentPool: number;
  edge: number;
}

export interface CharacterStats {
  might: StatBlock;
  speed: StatBlock;
  intellect: StatBlock;
}

export type WoundSeverity = 'minor' | 'moderate' | 'major';

export interface WoundSlotState {
  current: number;
  max: number;
}

/**
 * 2026 rules replace the old Pool-based Damage Track with Wounds.
 * Excess minor -> moderate -> major; each major wound hinders tasks
 * by 1 step; filling the last major wound is death.
 */
export interface WoundTrack {
  minor: WoundSlotState;
  moderate: WoundSlotState;
  major: WoundSlotState;
  notes?: Partial<Record<WoundSeverity, string[]>>;
}

export type RecoveryDuration =
  | 'one_action'
  | 'ten_minute'
  | 'one_hour'
  | 'ten_hour';

export interface RecoveryRollSlot {
  id: string;
  duration: RecoveryDuration;
  used: boolean;
  label?: string;
}

export interface RecoveryState {
  bonus: number;
  slots: RecoveryRollSlot[];
}

// ============================================================================
// Skills & Combat Proficiencies
// ============================================================================

export type SkillLevel = 'inability' | 'trained' | 'specialized' | 'expert';

export type ProficiencyCategory =
  | 'light_weapon'
  | 'medium_weapon'
  | 'heavy_weapon'
  | 'unarmed'
  | 'light_armor'
  | 'medium_armor'
  | 'heavy_armor'
  | 'shield';

export type DefenseKind =
  | 'block'            // Might task to block an attack
  | 'dodge'            // Speed task to dodge an attack
  | 'might_endure'     // Might defense roll vs. unwanted physical effect
  | 'intellect_resist'; // Intellect defense roll vs. unwanted mental effect

export type AttackTargetKind =
  | 'light_bashing'
  | 'light_bladed'
  | 'light_ranged'
  | 'medium_bashing'
  | 'medium_bladed'
  | 'medium_ranged'
  | 'heavy_bashing'
  | 'heavy_bladed'
  | 'heavy_ranged'
  | 'unarmed'
  | 'ability'
  | 'weapon_name';

export interface SkillEntry {
  id: string;
  name: string;
  level: SkillLevel;
  isTierRestricted: boolean;
  isCombatSkill: boolean;
  defaultStat?: StatName;
  specialization?:
    | { kind: 'attack'; target: AttackTargetKind; label?: string }
    | { kind: 'defense'; target: DefenseKind }
    | { kind: 'subskill'; label: string };
  tierRestrictionBypassed?: boolean;
  /** True when chosen as the OG-CRD 2026 Core Character background skill. */
  isBackgroundSkill?: boolean;
}

// ============================================================================
// Character Sentence (Descriptor, Species, Type, Focus)
// ============================================================================

export type SourcePackId = 'crd_2026' | 'csrd_2015';

export interface CharacterOptionRef {
  id: string;
  name: string;
  summary?: string;
  genre?: GenreId;
  sourcePack?: SourcePackId;
  conversionNotes?: string[];
  rawSourceText?: string;
  /** Tracks which pool stat was chosen when applying a choice descriptor (for clean revert on swap). */
  chosenPoolStat?: StatName;
  /** Tracks which skill was chosen when applying a descriptor/species (for clean revert on swap). */
  chosenSkill?: string;
}

export interface FocusSelection extends CharacterOptionRef {
  chosenNodeIds?: string[];
}

export interface CharacterSentence {
  customSentence?: string;
  descriptor: CharacterOptionRef;
  secondaryDescriptor?: CharacterOptionRef;
  species?: CharacterOptionRef;
  type: CharacterOptionRef;
  flavor?: CharacterOptionRef;
  focus: FocusSelection;
}

// ============================================================================
// Abilities
// ============================================================================

export type AbilityActionType =
  | 'enabler'
  | 'action'
  | 'part_of_action'
  | 'reaction'
  | 'extended';

export type AbilityActionTiming =
  | 'first_action'
  | 'action'
  | 'last_action'
  | 'enabler'
  | 'part_of_action'
  | 'reaction'
  | 'extended'
  | 'passive';

export interface AbilityCost {
  stat: StatName;
  /** Additional eligible Pool(s) for choice-cost abilities (e.g. "Might or Speed"). */
  altStats?: StatName[];
  amount: number;
  scalable?: boolean;
  costLabel?: string;
  /** Non-Pool minor wound cost required on activation (e.g. Open Inner Eye). */
  minorWoundCost?: number;
}

export type RecoveryLinkedDuration =
  | 'instant'
  | 'one_round'
  | 'until_ten_minute_recovery'
  | 'until_one_hour_recovery'
  | 'until_ten_hour_recovery'
  | 'permanent'
  | 'special';

export interface AbilityMechanics {
  grantsProficiency?: ProficiencyCategory[];
  addsWoundSlots?: Partial<Record<WoundSeverity, number>>;
  addsCypherLimit?: number;
  weaponDamageBonus?: { value: number; filterTraits?: WeaponTrait[] };
  replacesRecovery?: {
    replaces: RecoveryDuration;
    with: RecoveryDuration;
    label?: string;
  };
  /** Minimum d20 roll floor granted by the ability (e.g. Incredible Instinct). */
  minRollFloor?: number;
  /** True when natural 1 does not trigger a GM intrusion for applicable rolls. */
  preventsNat1Gmi?: boolean;
  /** Passive defense step modifiers (+ = ease, − = hinder) keyed by DefenseKind. */
  defenseMods?: Partial<Record<DefenseKind, number>>;
  /** Passive ease steps applied to initiative rolls (+ = ease). */
  initiativeEaseSteps?: number;
  /** Free Effort levels usable without paying Pool cost (still counts toward 6 cap). */
  freeEffortLevels?: number;
  /** Additional recovery roll slot granted by the ability. */
  extraRecoverySlot?: {
    duration: RecoveryDuration;
    label?: string;
  };
}

export interface CharacterAbility {
  id: string;
  name: string;
  tier?: Tier;
  actionType: AbilityActionType;
  actionTiming?: AbilityActionTiming;
  cost?: AbilityCost;
  /** Expanded GM intrusion ceiling on d20 (default 1; e.g. Gut Ripper is 3 for 1–3). */
  gmIntrusionMax?: number;
  range?: string;
  duration?: RecoveryLinkedDuration;
  description: string;
  sourcePack?: SourcePackId;
  rawSourceText?: string;
  conversionNotes?: string[];
  grantedBy?: 'type' | 'descriptor' | 'species' | 'focus' | 'flavor' | 'genre' | 'manual';
  mechanics?: AbilityMechanics;
  selectedChoice?: string;
  /** True when the player used Skill Training advancement on a rollable ability (+1 ease). */
  isTrained?: boolean;
}

// ============================================================================
// Equipment: Weapons, Armor, Shields, General Gear & Currency
// ============================================================================

export type WeaponWeight = 'light' | 'medium' | 'heavy' | 'unarmed';

export type WeaponTrait =
  | 'melee'
  | 'ranged'
  | 'thrown'
  | 'bladed'
  | 'bashing'
  | 'gun'
  | 'explosive'
  | 'exotic'
  | (string & {});

export interface WeaponItem {
  id: string;
  name: string;
  weight: WeaponWeight;
  traits: WeaponTrait[];
  baseDamage: number;
  range: string;
  /** OG-CRD allows melee attacks with Might or Speed; defaults to Might for melee, Speed for ranged. */
  attackStat?: 'might' | 'speed';
  notes?: string;
  equipped: boolean;
  quantity: number;
}

export type ArmorWeight = 'none' | 'light' | 'medium' | 'heavy';

export interface ArmorItem {
  id: string;
  name: string;
  weight: ArmorWeight;
  blockModifier: number;
  dodgePenalty: number;
  reducesWoundSeverity?: boolean;
  notes?: string;
  equipped: boolean;
}

export interface ShieldWoundState {
  minor: number;    // 0–3
  moderate: number; // 0–2
  major: number;    // 0–1 (1 = broken)
}

export interface ShieldItem {
  id: string;
  name: string;
  equipped: boolean;
  status: 'intact' | 'damaged' | 'broken';
  /** OG-CRD shield wound track: 3 minor, 2 moderate, 1 major (broken). */
  wounds?: ShieldWoundState;
  notes?: string;
}

export interface GearItem {
  id: string;
  name: string;
  quantity: number;
  description?: string;
  isAssetFor?: string[];
  costText?: string;
  priceCategory?: string;
}

export interface Inventory {
  weapons: WeaponItem[];
  armor: ArmorItem[];
  shields: ShieldItem[];
  gear: GearItem[];
  currency: {
    unitName: string;
    amount: number;
  };
}

// ============================================================================
// Cyphers & Artifacts
// ============================================================================

export type CypherKind = 'subtle' | 'manifest';
export type CypherPowerTier = 'Low' | 'Med' | 'Adv' | 'High' | 'Ultra';

export interface CypherItem {
  id: string;
  name: string;
  kind: CypherKind;
  level: number;
  isFantastic?: boolean;
  isPowerBoost?: boolean;
  powerTier?: CypherPowerTier;
  levelFormula?: string;
  genrePack?: string;
  sourcePack?: SourcePackId;
  nonstandard?: boolean;
  form?: string;
  effect: string;
  explanation?: string;
  notes?: string;
  sourceRef?: string;
  grantedByAbilityId?: string;
}

export interface ArtifactItem {
  id: string;
  name: string;
  level: number;
  depletion: string;
  form: string;
  effect: string;
  depleted?: boolean;
  levelFormula?: string;
  genrePack?: string;
  subcategory?: string;
  sourcePack?: SourcePackId;
  notes?: string;
  sourceRef?: string;
  quirk?: string;
}

// ============================================================================
// XP, Advancement & Resource Points
// ============================================================================

export type AdvancementChoiceType =
  | 'increase_capabilities'
  | 'move_toward_perfection'
  | 'extra_effort'
  | 'skill_training'
  | 'other';

export type OtherAdvancementKind =
  | 'recovery_bonus'
  | 'focus_ability'
  | 'armor_proficiency'
  | 'weapon_proficiency'
  | 'genre_ability'
  | 'type_ability'
  | 'custom';

export interface AppliedAdvancementDelta {
  poolDelta?: Partial<Record<StatName, number>>;
  edgeStat?: StatName;
  effortDelta?: number;
  recoveryDelta?: number;
  addedProficiencies?: ProficiencyCategory[];
  addedAbilityId?: string;
  trainedAbilityId?: string;
  addedFocusNodeName?: string;
  addedSkillId?: string;
  removedSkillSnapshot?: SkillEntry;
  upgradedSkill?: {
    skillId: string;
    previousLevel: SkillLevel;
  };
  grantedResourcePoints?: number;
}

export interface TierAdvancementChoice {
  id?: string;
  type: AdvancementChoiceType;
  detail: string;
  xpCost: number;
  paymentMode?: 'xp' | 'gm_advance';
  grantedResourcePoint?: boolean;
  /** Exact RP awarded (OG-CRD: 1 at T1–2, 2 at T3–4, 3 at T5–6). */
  grantedResourcePoints?: number;
  gmOverrideOtherLimit?: boolean;
  otherKind?: OtherAdvancementKind;
  appliedDelta?: AppliedAdvancementDelta;
}

export interface TierAdvancementRecord {
  tier: Tier;
  completedChoices: TierAdvancementChoice[];
}

export interface CharacterArc {
  id: string;
  name: string;
  goal?: string;
  stepsCompleted: number;
  status: 'active' | 'succeeded' | 'failed';
  notes?: string;
}

export interface AdvancementState {
  xpCurrent: number;
  xpTotalEarned: number;
  resourcePoints: number;
  tierHistory: TierAdvancementRecord[];
  /** OG-CRD Character Arcs (up to 4 active arcs; 1 XP/step, 4 XP success / 2 XP fail). */
  arcs?: CharacterArc[];
}

// ============================================================================
// Followers (Player-Controlled NPCs)
// ============================================================================

export interface Follower {
  id: string;
  name: string;
  level: number;
  role: string;
  modifications?: string[];
  healthOrWounds?: string;
  damage?: number;
  abilities?: string[];
  notes?: string;
}

// ============================================================================
// Active Effects & Top-Level Character Sheet Interface
// ============================================================================

export interface ActiveEffect {
  id: string;
  name: string;
  description: string;
  duration?: RecoveryLinkedDuration;
  stepModifier?: number;
}

export interface CypherCharacter {
  schemaVersion: 'og-crd-2026-v1';
  id: string;
  name: string;
  playerName?: string;
  genre: GenreId;
  superheroRank?: number;

  sentence: CharacterSentence;
  tier: Tier;
  stats: CharacterStats;
  maxEffort: number;

  wounds: WoundTrack;
  recoveries: RecoveryState;

  proficiencies: ProficiencyCategory[];
  skills: SkillEntry[];
  abilities: CharacterAbility[];

  cypherLimit: number;
  cyphers: CypherItem[];
  artifacts: ArtifactItem[];

  inventory: Inventory;
  advancement: AdvancementState;
  followers: Follower[];

  background?: string;
  appearance?: string;
  connections?: string[];
  notes?: string;

  activeEffects?: ActiveEffect[];

  meta: {
    createdAt: string;
    updatedAt: string;
  };
}

// ============================================================================
// Task Roll Calculator Helper
// ============================================================================

export interface TaskRollInput {
  baseDifficulty: number;     // 0–10 from GM
  skillSteps: number;         // -1 (inability) to +3 (expert)
  assetSteps: number;         // 0 to +2 (or assetCapOverride, e.g. 3 for Improved Initiative cypher)
  assetCapOverride?: number;  // optional cap override above standard 2-asset limit
  effortLevels: number;       // 0 to 6 (applied to ease the roll)
  effortForDamageOrOther?: number; // extra Effort levels not easing the roll (damage / effect)
  freeEffortLevels?: number;  // Effort levels that do not cost Pool (still count toward 6 cap)
  situationalSteps?: number;  // light weapon (+1), unproficient (-1), armor mods, GM mods, etc.
  majorWounds: number;        // each hinders by -1 (or pre-reduced effective wound hindrance)
  moderateWoundHindrance?: number; // +1 when last moderate wound slot is filled (OG-CRD)
  abilityCost?: number;       // Pool cost of ability used (0 if none)
  statEdge: number;           // Edge of the stat being used
}

export interface TaskRollResult {
  netSteps: number;
  finalDifficulty: number;
  targetNumber: number;
  autoSuccess: boolean;
  impossible: boolean;
  totalEffortLevels: number;
  clampedOtherEffort: number;
  paidEffortLevels: number;
  poolCostBeforeEdge: number;
  poolCostAfterEdge: number;
}

export function calculateTaskRoll(input: TaskRollInput): TaskRollResult {
  const assetCap = Math.max(2, input.assetCapOverride ?? 2);
  const clampedSkill = Math.max(-1, Math.min(3, input.skillSteps));
  const clampedAssets = Math.max(0, Math.min(assetCap, input.assetSteps));
  const clampedEaseEffort = Math.max(0, Math.min(6, input.effortLevels));
  const rawOtherEffort = Math.max(0, input.effortForDamageOrOther ?? 0);
  const clampedOtherEffort = Math.min(Math.max(0, 6 - clampedEaseEffort), rawOtherEffort);
  const totalEffortLevels = Math.min(6, clampedEaseEffort + clampedOtherEffort);
  const freeEffort = Math.max(0, Math.min(totalEffortLevels, input.freeEffortLevels ?? 0));
  const paidEffortLevels = Math.max(0, totalEffortLevels - freeEffort);
  const modWoundPenalty = Math.max(0, input.moderateWoundHindrance ?? 0);

  const netSteps =
    clampedSkill +
    clampedAssets +
    clampedEaseEffort +
    (input.situationalSteps ?? 0) -
    input.majorWounds -
    modWoundPenalty;

  const finalDifficulty = Math.max(0, Math.min(10, input.baseDifficulty - netSteps));
  const targetNumber = finalDifficulty * 3;

  const effortCost = paidEffortLevels > 0 ? 1 + paidEffortLevels * 2 : 0;
  const poolCostBeforeEdge = (input.abilityCost ?? 0) + effortCost;
  const poolCostAfterEdge = Math.max(0, poolCostBeforeEdge - input.statEdge);

  return {
    netSteps,
    finalDifficulty,
    targetNumber,
    autoSuccess: finalDifficulty === 0,
    impossible: finalDifficulty >= 7,
    totalEffortLevels,
    clampedOtherEffort,
    paidEffortLevels,
    poolCostBeforeEdge,
    poolCostAfterEdge,
  };
}

// ============================================================================
// Legacy Prisma Types (Retained for backwards compatibility & DB syncing)
// ============================================================================

export enum LegacySkillLevel {
  TRAINED = 'TRAINED',
  SPECIALIZED = 'SPECIALIZED'
}

export enum LegacyStatType {
  MIGHT = 'MIGHT',
  SPEED = 'SPEED',
  INTELLECT = 'INTELLECT'
}

export enum LegacyDamageTrack {
  HALE = 'HALE',
  IMPAIRED = 'IMPAIRED',
  DEBILITATED = 'DEBILITATED',
  DEAD = 'DEAD'
}

export interface LegacyCharacterRow {
  id: string | number;
  createdAt: string | Date;
  updatedAt: string | Date;
  name: string;
  descriptor: string;
  type: string;
  focus: string;
  tier: number;
  effort: number;
  xp: number;
  mightPool: number;
  mightEdge: number;
  mightMax: number;
  speedPool: number;
  speedEdge: number;
  speedMax: number;
  intellectPool: number;
  intellectEdge: number;
  intellectMax: number;
  recoveryRollsUsed: number;
  damageTrack: string;
  armor: number;
  schemaVersion?: string | null;
  sheetData?: unknown;
  skills?: Array<{ id: string | number; name: string; level: string; characterId?: string | number }>;
  abilities?: Array<{ id: string | number; name: string; description: string | null; cost: number; statType: string | null; characterId?: string | number }>;
  cyphers?: Array<{ id: string | number; name: string; level: number | null; effect: string | null; characterId?: string | number }>;
  artifacts?: Array<{ id: string | number; name: string; level: number | null; effect: string | null; depletion: string | null; characterId?: string | number }>;
  inventory?: Array<{ id: string | number; name: string; description: string | null; characterId?: string | number }>;
}

// ============================================================================
// Dice Roll Log & Preset Types
// ============================================================================

export type RollKind =
  | 'task'
  | 'attack'
  | 'defense'
  | 'treatment'
  | 'rally'
  | 'recovery'
  | 'depletion'
  | 'custom';

// ============================================================================
// GM Task & Roll Resolution Workflow (OG-CRD v1.01r)
// ============================================================================

export type GmTaskType =
  | 'action'
  | 'attack'
  | 'defense_block'
  | 'defense_dodge'
  | 'defense_might'
  | 'defense_intellect'
  | 'initiative'
  | 'social'
  | 'object_damage';

export interface GmModifier {
  id: string;
  label: string;
  /** Positive hinders (raises difficulty), negative eases (lowers difficulty). */
  steps: number;
}

export type CoopActionKind =
  | 'help'
  | 'distraction'
  | 'draw_attack'
  | 'take_attack';

export interface CoopAction {
  id: string;
  kind: CoopActionKind;
  actorPcId: string;
  actorName: string;
  /** 1 for normal help, 2 if trained in relevant skill (capped at 2 total assets). */
  assetGrant?: number;
  helperTrained?: boolean;
  note?: string;
  timestamp: string;
}

export type GmTaskStatus = 'pending' | 'resolved' | 'cancelled';

export interface GmTaskSubmission {
  skillSteps: number;
  assetSteps: number;
  effortToEase: number;
  effortToDamage: number;
  effortToEffect: number;
  freeEffortLevels: number;
  paidEffortLevels: number;
  poolCostNet: number;
  poolRefunded: boolean;
  d20: number;
  rawD20?: number;
  minRollFloor?: number;
  minRollSource?: string;
  initiativeTotal?: number;
  effectiveDifficulty: number;
  targetNumber: number;
  succeeded: boolean;
  specialLabel?: string;
  totalDamage?: number;
  xpReroll?: boolean;
  xpSpentLuckyShot?: boolean;
  resolvedAt: string;
}

export interface GmTask {
  id: string;
  /** Shared ID when a GM spawns a batch of tasks (one per assigned PC). */
  groupId?: string;
  assignedPcId: string;
  assignedPcName: string;
  title?: string;
  description: string;
  taskType: GmTaskType;
  stat: StatName;
  baseDifficulty: number;
  gmModifiers: GmModifier[];
  revealTarget: boolean;
  abilityCost?: number;
  isAreaAttack: boolean;
  isRetry: boolean;
  isLuckyShot: boolean;
  objectArmor?: number;
  /** Optional NPC / hazard metadata when calling for a defense or initiative roll from an NPC sheet. */
  sourceNpcId?: string;
  sourceNpcName?: string;
  /** True for conventional attacks where the defending PC chooses Block (Might) or Dodge (Speed). */
  isConventionalAttack?: boolean;
  /** Consequence type when a defense roll fails. */
  defenseDamageKind?: 'wound' | 'pool' | 'special';
  defenseWoundSeverity?: WoundSeverity;
  defensePoolStat?: StatName;
  defensePoolAmount?: number;
  defenseSpecialEffect?: string;
  /** Unconscious / cannot defend / extreme surprise: attack automatically hits. */
  defenseAutoHit?: boolean;
  /** Unaware target: PC can still defend, but GM may disallow easing the difficulty. */
  defenseUnawareNoEase?: boolean;
  status: GmTaskStatus;
  coopActions: CoopAction[];
  submission?: GmTaskSubmission;
  createdAt: string;
  resolvedAt?: string;
}

export interface DiceRollPreset {
  label: string;
  kind: RollKind;
  stat: StatName;
  baseDifficulty?: number;
  skillSteps?: number;
  assetSteps?: number;
  effortLevels?: number;
  situationalSteps?: number;
  situationalNotes?: string[];
  abilityCost?: number;
  abilityId?: string;
  abilityAltStats?: StatName[];
  abilityScalable?: boolean;
  abilityMinorWoundCost?: number;
  gmIntrusionMax?: number;
  weaponId?: string;
  weaponBaseDamage?: number;
  defenseKind?: DefenseKind;
  treatmentSeverity?: WoundSeverity;
  isAttack?: boolean;
  isAreaAttack?: boolean;
  isLuckyShot?: boolean;
  abilityTrained?: boolean;
  weaponTraits?: WeaponTrait[];
  isInitiative?: boolean;
  /** If fulfilling a GM-assigned task, links the roller to that task. */
  gmTask?: GmTask;
  sourceLabel?: string;
  targetId?: string;
}

export type NpcTargetKind = 'npc' | 'object';

export interface NpcTarget {
  id: string;
  name: string;
  kind: NpcTargetKind;
  level: number;
  maxHealth: number;
  currentHealth: number;
  armor: number;
  revealTarget?: boolean;
  guarding?: boolean;
  hidden?: boolean;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export type GameLogEntryType =
  | 'roll'
  | 'task_assigned'
  | 'task_cancelled'
  | 'coop_action'
  | 'gm_intrusion'
  | 'player_intrusion'
  | 'cypher_used'
  | 'note';

export interface DiceRollLogEntry {
  id: string;
  timestamp: string;
  entryType?: GameLogEntryType;
  isPrivate?: boolean;
  taskId?: string;
  characterId: string;
  characterName: string;
  kind: RollKind;
  label: string;
  description?: string;
  taskType?: GmTaskType;
  stat?: StatName;
  d20?: number;
  rawD20?: number;
  minRollFloor?: number;
  minRollSource?: string;
  dieLabel?: string;
  dieValue?: number;
  baseDifficulty?: number;
  finalDifficulty?: number;
  targetNumber?: number;
  revealTarget?: boolean;
  netSteps?: number;
  succeeded?: boolean;
  special?: string;
  bonusDamage?: number;
  totalDamage?: number;
  poolSpent?: number;
  poolRefunded?: boolean;
  xpReroll?: boolean;
  isAreaAttack?: boolean;
  initiativeTotal?: number;
  coopKind?: CoopActionKind;
  intrusionXpAwarded?: number;
  intrusionTargetName?: string;
  intrusionAllyName?: string;
  targetId?: string;
  targetName?: string;
  summary: string;
}
