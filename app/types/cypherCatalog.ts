import type { ProficiencyCategory, StatName, Tier } from './cypher';

export type CatalogSourcePack = 'crd_2026' | 'csrd_2015';

export type CatalogActionTiming =
  | 'first_action'
  | 'action'
  | 'last_action'
  | 'enabler'
  | 'part_of_action'
  | 'reaction'
  | 'extended'
  | 'passive';

export interface CatalogSkill {
  id: string;
  sourcePack: CatalogSourcePack;
  slug: string;
  name: string;
  description: string;
  combat: boolean;
  tierRestricted: boolean;
  sidebar?: string;
  ref: string[];
}

export interface CatalogDescriptorPoolBonus {
  /** 'might' | 'speed' | 'intellect' | 'choice' | 'custom' | 'none' */
  kind: 'single' | 'choice' | 'modifiers' | 'none';
  /** For OG-CRD single or choice bonuses (always +2) */
  amount?: number;
  /** Eligible stats for 'single' or 'choice' */
  stats?: StatName[];
  /** Explicit per-stat deltas for OG-CSRD (e.g. Clumsy: { speed: -2, might: 2 }) */
  modifiers?: Partial<Record<StatName, number>>;
  /** Free points to divide among pools (e.g. Hideous: 4) */
  bonusChoicePoints?: number;
}

export interface CatalogDescriptorTrait {
  label: string;
  text: string;
}

export interface CatalogDescriptor {
  id: string;
  sourcePack: CatalogSourcePack;
  slug: string;
  name: string;
  description: string;
  poolBonus: CatalogDescriptorPoolBonus;
  /** OG-CRD: pick 1 of these skill names */
  skillChoices?: string[];
  /** OG-CSRD: granted skill statements */
  skills?: string[];
  /** OG-CSRD: inabilities */
  inabilities?: string[];
  /** OG-CSRD: non-skill traits / quirks */
  traits?: CatalogDescriptorTrait[];
  /** OG-CSRD: starting gear strings */
  equipment?: string[];
  /** OG-CSRD: armor bonus converted to +Block ease */
  armorBonus?: number;
  /** OG-CSRD: recovery roll bonus */
  recoveryBonus?: number;
  /** OG-CSRD: special pool (e.g. Lucky descriptor's Luck Pool) */
  specialPool?: { name: string; max: number };
  rawSourceText?: string;
  conversionNotes?: string[];
  ref: string[];
}

export interface CatalogSpecies {
  id: string;
  sourcePack: CatalogSourcePack;
  slug: string;
  name: string;
  genres: string[];
  summary: string;
  skill?: string;
  skillQualifier?: string;
  skillChoice?: string[];
  resistance?: string;
  damage?: string;
  noGmiDefense?: string;
  extraMinorWounds?: number;
  benefits: string[];
  sidebar?: string;
  ref: string[];
}

export interface CatalogType {
  id: string;
  sourcePack: CatalogSourcePack;
  slug: string;
  name: string;
  genres: string[];
  summary: string;
  backgrounds?: string[];
  progressionMode: 'auto_scale' | 'pick_per_tier';
  /**
   * OG-CRD: bonuses added on top of 2026 core character (8/8/8 + 6 flex).
   * OG-CSRD: starting base pools (e.g. Warrior 10/10/8) + 6 flex.
   */
  basePools: {
    might: number;
    speed: number;
    intellect: number;
  };
  bonusPoolPoints: number;
  edge: {
    might: number;
    speed: number;
    intellect: number;
    /** e.g. OG-CSRD Warrior chooses 1 in Might OR Speed */
    choiceBetween?: StatName[];
    /** e.g. OG-CRD types give +1 Edge to one stat of choice */
    choiceAmount?: number;
  };
  woundsBonus: {
    minor: number;
    moderate: number;
  };
  proficiencies: ProficiencyCategory[];
  customWeapons?: string[];
  startingWeaponCount?: number;
  cypherLimit: number;
  superheroRank?: number;
  powerShifts?: number;
  /** OG-CRD starting abilities granted immediately */
  startingAbilities: string[];
  /** OG-CSRD pick-N abilities at Tier 1 */
  pickCountTier1?: number;
  /** OG-CSRD ability names grouped by tier (1–6) */
  tierAbilities?: Partial<Record<Tier, string[]>>;
  equipment: string[];
  sidebar?: string;
  conversionNotes?: string[];
  rawSourceText?: string;
  ref: string[];
}

export interface CatalogFlavor {
  id: string;
  sourcePack: CatalogSourcePack;
  slug: string;
  name: string;
  summary: string;
  tiers: Partial<Record<Tier, string[]>>;
  ref: string[];
}

export interface CatalogFocusAbilityOption {
  name: string;
  /** OG-CRD prerequisites within the Focus */
  req?: string[];
  /** Optional alternative ability names (e.g. OG-CSRD "A or B") */
  alternatives?: string[];
}

export interface CatalogFocusTier {
  tier: Tier;
  abilities: CatalogFocusAbilityOption[];
}

export interface CatalogFocus {
  id: string;
  sourcePack: CatalogSourcePack;
  slug: string;
  name: string;
  genres: Array<{ name: string; theme?: string }>;
  summary: string;
  progressionMode: 'tree_choice' | 'linear_grant';
  equipment: string[];
  gmIntrusions?: string[];
  tiers: CatalogFocusTier[];
  conversionNotes?: string[];
  ref: string[];
}

export interface CatalogAbility {
  id: string;
  sourcePack: CatalogSourcePack;
  slug: string;
  name: string;
  cost?: number;
  costPool?: StatName;
  /** All eligible Pools when an ability offers a choice (e.g. "Might or Speed") */
  costPools?: StatName[];
  /** Non-numeric cost indicator (e.g. "variable") */
  costLabel?: string;
  isVariableCost?: boolean;
  /** Non-Pool minor wound cost (e.g. Open Inner Eye). */
  minorWoundCost?: number;
  /** Expanded GM intrusion ceiling on d20 (e.g. Gut Ripper: 3 for 1–3). */
  gmIntrusionMax?: number;
  actionType: CatalogActionTiming;
  actionText?: string;
  genreRestricted?: boolean;
  note?: string;
  sidebar?: string;
  dupMajor?: string | boolean;
  dupMinor?: string | boolean;
  effects: string[];
  summary: string;
  rawSourceText?: string;
  conversionNotes?: string[];
  ref: string[];
}

export type CatalogCypherCategory = 'manifest' | 'subtle' | 'power-boost' | 'fantastic';
export type CatalogCypherPowerTier = 'Low' | 'Med' | 'Adv' | 'High' | 'Ultra';

export interface CatalogCypher {
  id: string;
  sourcePack: CatalogSourcePack;
  slug: string;
  name: string;
  category: CatalogCypherCategory[];
  genrePack?: string;
  powerTiers?: CatalogCypherPowerTier[];
  levelFormula?: string;
  nonstandard?: boolean;
  effect: string;
  explanation?: string;
  genreForms?: Record<string, string>;
  defaultForm?: string;
  notes?: string;
  sourceRef: string;
  crdEquivalentId?: string;
}

export interface CypherCatalogPack {
  schemaVersion: 'cypher-catalog-v1';
  sourcePack: CatalogSourcePack;
  label: string;
  sourceUrl: string;
  version: string;
  updated: string;
  license: string;
  attribution: string;
  skills: CatalogSkill[];
  descriptors: CatalogDescriptor[];
  species: CatalogSpecies[];
  types: CatalogType[];
  flavors: CatalogFlavor[];
  foci: CatalogFocus[];
  abilities: CatalogAbility[];
  cyphers: CatalogCypher[];
}

export interface CatalogArtifact {
  id: string;
  name: string;
  sourcePack: CatalogSourcePack;
  edition: 'og-csrd-legacy';
  genrePack: string;
  subcategory?: string;
  levelFormula: string;
  form: string;
  effect: string;
  depletion: string;
  notes?: string;
  sourceRef: string;
}

export interface ArtifactQuirkEntry {
  roll: number;
  text: string;
}

export interface ArtifactCatalogPack {
  schemaVersion: 'artifact-catalog-v1';
  sourcePack: CatalogSourcePack;
  edition: 'og-csrd-legacy';
  label: string;
  sourceUrl: string;
  version: string;
  updated: string;
  license: string;
  attribution: string;
  artifacts: CatalogArtifact[];
  quirks: {
    d10: ArtifactQuirkEntry[];
    d20: ArtifactQuirkEntry[];
  };
}

// ============================================================================
// OG-CRD (2026) Reference Bundle Types
// ============================================================================

export type OgCrdWoundPacing = 'realistic' | 'standard' | 'heroic';

export interface OgCrdGenreAlert {
  name: string;
  description: string;
}

export interface OgCrdGenreEntry {
  id: string;
  genre: string;
  subgenre?: string;
  summary: string;
  touchstones: string[];
  character?: string[];
  skills?: string;
  skillsOptions: string[];
  species?: string;
  speciesOptions?: string[];
  types?: string;
  typeOptions?: string[];
  focus?: string;
  focusOptions: string[];
  currency?: string;
  equipment?: string[];
  equipmentTable?: string;
  manifestCyphers?: string;
  backgroundOptions?: string[];
  alert?: OgCrdGenreAlert;
  wounds?: string;
  woundPacing?: OgCrdWoundPacing;
  advancement?: string;
  abilitiesOrigin: string[];
  abilitiesMid: string[];
  abilitiesHigh: string[];
  ref: string[];
}

export interface OgCrdNamedEntry {
  name: string;
  description: string;
  effortAllowed?: boolean;
}

export interface OgCrdResourceActivity {
  name: string;
  cost: number;
  plus?: boolean;
  description: string;
  sidebar?: string[];
}

export interface OgCrdModificationGroup {
  name: string;
  items: string[];
}

export interface OgCrdCharacteristicEntry {
  term: string;
  description: string[];
  sidebar?: string[];
  ref: string[];
}

export interface OgCrdTableEntry {
  name: string;
  cols: string[];
  rows: string[][];
  ref: string[];
}

export interface OgCrdGlossaryEntry {
  term: string;
  def: string;
}

export interface OgCrdReferencePack {
  schemaVersion: 'og-crd-reference-v1';
  sourcePack: 'crd_2026';
  label: string;
  sourceUrl: string;
  version: string;
  updated: string;
  license: string;
  attribution: string;
  genres: OgCrdGenreEntry[];
  powerShifts: OgCrdNamedEntry[];
  playerIntrusions: OgCrdNamedEntry[];
  gmIntrusions: string[];
  minorEffects?: OgCrdNamedEntry[];
  majorEffects?: OgCrdNamedEntry[];
  specialDamage?: OgCrdNamedEntry[];
  modifications?: OgCrdModificationGroup[];
  resourceActivities?: OgCrdResourceActivity[];
  characteristics?: OgCrdCharacteristicEntry[];
  tables: OgCrdTableEntry[];
  glossary: OgCrdGlossaryEntry[];
  differences: OgCrdNamedEntry[];
  arcIdeas: OgCrdNamedEntry[];
}
