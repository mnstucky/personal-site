import {
  AppliedAdvancementDelta,
  CharacterAbility,
  CharacterOptionRef,
  CypherCharacter,
  OtherAdvancementKind,
  ProficiencyCategory,
  SkillEntry,
  SkillLevel,
  StatName,
  Tier,
  TierAdvancementChoice,
  TierAdvancementRecord,
} from '../types/cypher';
import {
  CatalogAbility,
  CatalogFlavor,
  CatalogFocus,
  CatalogFocusAbilityOption,
  CatalogSourcePack,
  CatalogType,
  CypherCatalogPack,
} from '../types/cypherCatalog';
import {
  catalogAbilityToCharacterAbility,
  findAbilityByName,
  findSkillByName,
} from './cypherCatalog';
import { clampTier, getAdvancementResourcePoints, makeId } from './cypherRules';
import { inferSkillStat } from './skillAndAbilityRules';

const STAT_LABELS: Record<StatName, string> = {
  might: 'Might',
  speed: 'Speed',
  intellect: 'Intellect',
};

const SKILL_LEVEL_LABELS_SHORT: Record<SkillLevel, string> = {
  inability: 'Inability',
  trained: 'Trained',
  specialized: 'Specialized',
  expert: 'Expert',
};

const ALL_ARMOR_PROFICIENCIES: ProficiencyCategory[] = [
  'light_armor',
  'medium_armor',
  'heavy_armor',
];

const ALL_WEAPON_PROFICIENCIES: ProficiencyCategory[] = [
  'light_weapon',
  'medium_weapon',
  'heavy_weapon',
];

// ============================================================================
// Name Normalization & Catalog Lookup
// ============================================================================

export function stripAbilityVersionSuffix(name: string): string {
  return name.trim().replace(/^⚡\s*/, '').replace(/-v\d+$/i, '');
}

export function normalizeAbilityKey(name: string): string {
  return stripAbilityVersionSuffix(name).toLowerCase();
}

function levenshteinDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > 2) return 99;
  const dp: number[] = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const temp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = temp;
    }
  }
  return dp[b.length];
}

export function resolveCatalogFocus(
  focusRef: CharacterOptionRef | undefined,
  crdPack?: CypherCatalogPack | null,
  csrdPack?: CypherCatalogPack | null
): CatalogFocus | undefined {
  if (!focusRef) return undefined;
  const id = focusRef.id?.trim();
  const name = focusRef.name?.trim().toLowerCase();
  const preferCsrd = focusRef.sourcePack === 'csrd_2015' || id?.startsWith('csrd_');
  const packs = preferCsrd ? [csrdPack, crdPack] : [crdPack, csrdPack];

  if (id) {
    for (const pack of packs) {
      const byId = pack?.foci.find((f) => f.id === id);
      if (byId) return byId;
    }
  }
  if (name) {
    for (const pack of packs) {
      const byName = pack?.foci.find((f) => f.name.trim().toLowerCase() === name);
      if (byName) return byName;
    }
  }
  return undefined;
}

export function resolveCatalogType(
  typeRef: CharacterOptionRef | undefined,
  crdPack?: CypherCatalogPack | null,
  csrdPack?: CypherCatalogPack | null
): CatalogType | undefined {
  if (!typeRef) return undefined;
  const id = typeRef.id?.trim();
  const name = typeRef.name?.trim().toLowerCase();
  const preferCsrd = typeRef.sourcePack === 'csrd_2015' || id?.startsWith('csrd_');
  const packs = preferCsrd ? [csrdPack, crdPack] : [crdPack, csrdPack];

  if (id) {
    for (const pack of packs) {
      const byId = pack?.types.find((t) => t.id === id);
      if (byId) return byId;
    }
  }
  if (name) {
    for (const pack of packs) {
      const byName = pack?.types.find((t) => t.name.trim().toLowerCase() === name);
      if (byName) return byName;
    }
  }
  return undefined;
}

export function resolveCatalogFlavor(
  flavorRef: CharacterOptionRef | undefined,
  csrdPack?: CypherCatalogPack | null
): CatalogFlavor | undefined {
  if (!flavorRef || !csrdPack) return undefined;
  const id = flavorRef.id?.trim();
  const name = flavorRef.name?.trim().toLowerCase();
  if (id) {
    const byId = csrdPack.flavors.find((f) => f.id === id);
    if (byId) return byId;
  }
  if (name) {
    return csrdPack.flavors.find((f) => f.name.trim().toLowerCase() === name);
  }
  return undefined;
}

// ============================================================================
// Focus Skill Tree Graph & Eligibility
// ============================================================================

export type FocusTreeNodeStatus =
  | 'owned_focus'
  | 'granted_by_type'
  | 'eligible'
  | 'locked_prereq'
  | 'future_tier';

export interface FocusTreeNode {
  /** Exact canonical ability name from the Focus catalog entry */
  name: string;
  /** Display name with trailing -v1/-v2 stripped */
  displayName: string;
  tier: Tier;
  /** Column index within the tier row (0-indexed) */
  columnIndex: number;
  /** Total nodes in this tier row */
  tierNodeCount: number;
  /** Resolved canonical names of prerequisite nodes within the Focus */
  prerequisites: string[];
  /** Resolved canonical names of nodes connected from this node (downward or lateral) */
  connectsTo: string[];
  /** Optional alternative ability names (legacy CSRD "A or B" choice tiers) */
  alternatives: string[];
  /** If an alternative (or primary) is owned in a legacy choice slot, which one */
  ownedAlternativeName?: string;
  /** Whether at least one prerequisite is already owned (true for Tier 1 or linear grants) */
  prereqMet: boolean;
  status: FocusTreeNodeStatus;
  /** Resolved catalog ability record if available */
  ability?: CatalogAbility;
}

export interface FocusTreeEdge {
  id: string;
  from: string;
  to: string;
  fromTier: Tier;
  toTier: Tier;
  kind: 'vertical' | 'lateral';
  /** Highlighted when the prerequisite side (or either side for lateral) is owned */
  isActive: boolean;
}

export interface FocusTreeTierRow {
  tier: Tier;
  nodes: FocusTreeNode[];
}

export interface FocusTreeGraph {
  focus: CatalogFocus;
  progressionMode: CatalogFocus['progressionMode'];
  tiers: FocusTreeTierRow[];
  nodesByName: Record<string, FocusTreeNode>;
  edges: FocusTreeEdge[];
  ownedNodeNames: string[];
  eligibleNodeNames: string[];
}

export interface BuildFocusTreeOptions {
  focus: CatalogFocus;
  /** Ability names already owned via the Focus (e.g. chosenNodeIds + focus abilities) */
  ownedFocusAbilityNames: string[];
  /** Ability names granted by Type / Flavor / other sources (count as owned prereqs) */
  typeGrantedAbilityNames?: string[];
  /** Highest tier currently eligible for selection (1 during creation, char.tier or newTier in progression) */
  maxSelectableTier: Tier;
  crdPack?: CypherCatalogPack | null;
  csrdPack?: CypherCatalogPack | null;
}

export function buildFocusTreeGraph(options: BuildFocusTreeOptions): FocusTreeGraph {
  const {
    focus,
    ownedFocusAbilityNames,
    typeGrantedAbilityNames = [],
    maxSelectableTier,
    crdPack,
    csrdPack,
  } = options;

  const focusOwnedKeys = new Set(ownedFocusAbilityNames.map(normalizeAbilityKey));
  const typeOwnedKeys = new Set(typeGrantedAbilityNames.map(normalizeAbilityKey));

  // First pass: index every canonical node in this Focus
  const rawNodes: Array<{
    opt: CatalogFocusAbilityOption;
    tier: Tier;
    columnIndex: number;
    tierNodeCount: number;
  }> = [];
  const exactMap = new Map<string, string>();
  const normMap = new Map<string, string>();
  const tierByCanonical = new Map<string, Tier>();

  for (const tierObj of focus.tiers) {
    const count = tierObj.abilities.length;
    tierObj.abilities.forEach((opt, idx) => {
      rawNodes.push({
        opt,
        tier: tierObj.tier,
        columnIndex: idx,
        tierNodeCount: count,
      });
      exactMap.set(opt.name.trim().toLowerCase(), opt.name);
      normMap.set(normalizeAbilityKey(opt.name), opt.name);
      tierByCanonical.set(opt.name, tierObj.tier);
    });
  }

  const allCanonicalNames = rawNodes.map((n) => n.opt.name);

  const resolveReqName = (rawReq: string): string | undefined => {
    const lower = rawReq.trim().toLowerCase();
    const byExact = exactMap.get(lower);
    if (byExact) return byExact;

    const norm = normalizeAbilityKey(rawReq);
    const byNorm = normMap.get(norm);
    if (byNorm) return byNorm;

    // Tolerate minor single-character upstream catalog typos (e.g. "Mind Reding" -> "Mind Reading")
    let bestMatch: string | undefined;
    let bestDist = 2;
    for (const candidate of allCanonicalNames) {
      const dist = levenshteinDistance(norm, normalizeAbilityKey(candidate));
      if (dist < bestDist) {
        bestDist = dist;
        bestMatch = candidate;
      }
    }
    return bestMatch;
  };

  // Determine ownership per canonical node
  const ownershipByNode = new Map<
    string,
    { kind: 'owned_focus' | 'granted_by_type' | 'none'; ownedAlt?: string }
  >();

  for (const { opt } of rawNodes) {
    const candidates = [opt.name, ...(opt.alternatives ?? [])];
    let foundFocusAlt: string | undefined;
    let foundTypeAlt: string | undefined;

    for (const c of candidates) {
      const key = normalizeAbilityKey(c);
      if (focusOwnedKeys.has(key) && !foundFocusAlt) {
        foundFocusAlt = c;
      } else if (typeOwnedKeys.has(key) && !foundTypeAlt) {
        foundTypeAlt = c;
      }
    }

    if (foundFocusAlt) {
      ownershipByNode.set(opt.name, { kind: 'owned_focus', ownedAlt: foundFocusAlt });
    } else if (foundTypeAlt) {
      ownershipByNode.set(opt.name, { kind: 'granted_by_type', ownedAlt: foundTypeAlt });
    } else {
      ownershipByNode.set(opt.name, { kind: 'none' });
    }
  }

  const isNodeOwned = (canonicalName: string): boolean => {
    const o = ownershipByNode.get(canonicalName);
    return o?.kind === 'owned_focus' || o?.kind === 'granted_by_type';
  };

  // Resolve prerequisites & edges
  const prereqsByNode = new Map<string, string[]>();
  const connectsToByNode = new Map<string, Set<string>>();
  for (const name of allCanonicalNames) {
    prereqsByNode.set(name, []);
    connectsToByNode.set(name, new Set());
  }

  const edges: FocusTreeEdge[] = [];
  const seenEdgeIds = new Set<string>();

  if (focus.progressionMode === 'tree_choice') {
    for (const { opt, tier } of rawNodes) {
      const resolvedReqs: string[] = [];
      for (const rawReq of opt.req ?? []) {
        const resolved = resolveReqName(rawReq);
        if (!resolved || resolved === opt.name) continue;
        if (!resolvedReqs.includes(resolved)) {
          resolvedReqs.push(resolved);
        }

        const reqTier = tierByCanonical.get(resolved) ?? tier;
        connectsToByNode.get(resolved)?.add(opt.name);

        if (reqTier === tier) {
          // Lateral sibling link within the same tier (undirected visually)
          connectsToByNode.get(opt.name)?.add(resolved);
          const pair = [resolved, opt.name].sort();
          const edgeId = `lat:${pair[0]}<->${pair[1]}`;
          if (!seenEdgeIds.has(edgeId)) {
            seenEdgeIds.add(edgeId);
            edges.push({
              id: edgeId,
              from: pair[0],
              to: pair[1],
              fromTier: reqTier,
              toTier: tier,
              kind: 'lateral',
              isActive: isNodeOwned(pair[0]) || isNodeOwned(pair[1]),
            });
          }
        } else {
          const edgeId = `ver:${resolved}->${opt.name}`;
          if (!seenEdgeIds.has(edgeId)) {
            seenEdgeIds.add(edgeId);
            edges.push({
              id: edgeId,
              from: resolved,
              to: opt.name,
              fromTier: reqTier,
              toTier: tier,
              kind: 'vertical',
              isActive: isNodeOwned(resolved),
            });
          }
        }
      }
      prereqsByNode.set(opt.name, resolvedReqs);
    }
  } else {
    // Legacy linear_grant Focus: connect each tier cleanly to the next tier
    const sortedTiers = [...focus.tiers].sort((a, b) => a.tier - b.tier);
    for (let i = 0; i < sortedTiers.length - 1; i++) {
      const curr = sortedTiers[i];
      const next = sortedTiers[i + 1];
      for (const a of curr.abilities) {
        for (const b of next.abilities) {
          connectsToByNode.get(a.name)?.add(b.name);
          const list = prereqsByNode.get(b.name) ?? [];
          if (!list.includes(a.name)) {
            list.push(a.name);
            prereqsByNode.set(b.name, list);
          }
          const edgeId = `lin:${a.name}->${b.name}`;
          if (!seenEdgeIds.has(edgeId)) {
            seenEdgeIds.add(edgeId);
            edges.push({
              id: edgeId,
              from: a.name,
              to: b.name,
              fromTier: curr.tier,
              toTier: next.tier,
              kind: 'vertical',
              isActive: isNodeOwned(a.name),
            });
          }
        }
      }
    }
  }

  // Finalize nodes with statuses & resolved catalog ability text
  const nodesByName: Record<string, FocusTreeNode> = {};
  const ownedNodeNames: string[] = [];
  const eligibleNodeNames: string[] = [];

  const tiers: FocusTreeTierRow[] = [...focus.tiers]
    .sort((a, b) => a.tier - b.tier)
    .map((tierObj) => {
      const nodes: FocusTreeNode[] = tierObj.abilities.map((opt, idx) => {
        const ownership = ownershipByNode.get(opt.name) ?? { kind: 'none' };
        const prereqs = prereqsByNode.get(opt.name) ?? [];
        const prereqMet =
          focus.progressionMode === 'linear_grant'
            ? tierObj.tier <= maxSelectableTier
            : tierObj.tier === 1 || prereqs.length === 0 || prereqs.some((p) => isNodeOwned(p));

        let status: FocusTreeNodeStatus;
        if (ownership.kind === 'owned_focus') {
          status = 'owned_focus';
          ownedNodeNames.push(opt.name);
        } else if (ownership.kind === 'granted_by_type') {
          status = 'granted_by_type';
          ownedNodeNames.push(opt.name);
        } else if (tierObj.tier > maxSelectableTier) {
          status = 'future_tier';
        } else if (prereqMet) {
          status = 'eligible';
          eligibleNodeNames.push(opt.name);
        } else {
          status = 'locked_prereq';
        }

        const ability = crdPack
          ? findAbilityByName(opt.name, focus.sourcePack, crdPack, csrdPack)
          : undefined;

        const node: FocusTreeNode = {
          name: opt.name,
          displayName: stripAbilityVersionSuffix(opt.name),
          tier: tierObj.tier,
          columnIndex: idx,
          tierNodeCount: tierObj.abilities.length,
          prerequisites: prereqs,
          connectsTo: Array.from(connectsToByNode.get(opt.name) ?? []),
          alternatives: opt.alternatives ?? [],
          ownedAlternativeName: ownership.ownedAlt,
          prereqMet,
          status,
          ability,
        };
        nodesByName[opt.name] = node;
        return node;
      });

      return { tier: tierObj.tier, nodes };
    });

  return {
    focus,
    progressionMode: focus.progressionMode,
    tiers,
    nodesByName,
    edges,
    ownedNodeNames,
    eligibleNodeNames,
  };
}

/**
 * Derive owned Focus ability names and Type/other ability names from a live CypherCharacter.
 */
export function getCharacterFocusOwnership(character: CypherCharacter): {
  ownedFocusAbilityNames: string[];
  typeGrantedAbilityNames: string[];
} {
  const focusNames = new Set<string>(character.sentence.focus.chosenNodeIds ?? []);
  const typeNames = new Set<string>();

  for (const ab of character.abilities) {
    if (ab.grantedBy === 'focus') {
      focusNames.add(ab.name);
    } else if (ab.grantedBy === 'type' || ab.grantedBy === 'flavor') {
      typeNames.add(ab.name);
    } else if (ab.grantedBy === 'species' || ab.grantedBy === 'genre') {
      // Bonus species (e.g. Mutant) and genre abilities do not count as chosen nodes in the primary Focus tree
      continue;
    } else {
      // Manual / legacy imported abilities without grantedBy can still satisfy Focus ownership
      focusNames.add(ab.name);
    }
  }

  return {
    ownedFocusAbilityNames: Array.from(focusNames),
    typeGrantedAbilityNames: Array.from(typeNames),
  };
}

// ============================================================================
// Tier Scaling & Legacy Type Ability Helpers
// ============================================================================

export interface TierScalingCallout {
  abilityName: string;
  tier: Tier;
  text: string;
}

/**
 * Extracts "At tier N: ..." scaling clauses from a character's existing abilities
 * (e.g. 2026 auto_scale Type abilities that automatically upgrade at higher tiers).
 */
export function extractTierScalingNotes(
  abilities: CharacterAbility[],
  targetTier: Tier
): TierScalingCallout[] {
  const results: TierScalingCallout[] = [];
  const pattern = new RegExp(
    `At\\s+tier\\s+${targetTier}\\s*:\\s*([^\\n]+?)(?=(?:\\s+At\\s+tier\\s+\\d+\\s*:)|$)`,
    'gi'
  );

  for (const ab of abilities) {
    const desc = ab.description ?? '';
    let match: RegExpExecArray | null;
    pattern.lastIndex = 0;
    while ((match = pattern.exec(desc)) !== null) {
      const text = match[1].trim();
      if (text) {
        results.push({
          abilityName: ab.name,
          tier: targetTier,
          text,
        });
      }
    }
  }
  return results;
}

export interface LegacyTypeAbilityOption {
  name: string;
  tier: Tier;
  source: 'type' | 'flavor';
  alreadyOwned: boolean;
  ability?: CatalogAbility;
}

/**
 * Recommended CSRD Type ability pick counts on tier-up (used as non-blocking guidance).
 */
export function getRecommendedLegacyTypePicks(typeName: string, newTier: Tier): number {
  const lower = typeName.trim().toLowerCase();
  if (lower === 'adept') {
    return newTier % 2 === 0 ? 1 : 2;
  }
  return newTier % 2 === 0 ? 2 : 3;
}

/**
 * Lists eligible Type + Flavor abilities up to `maxTier` for a legacy `pick_per_tier` Type.
 */
export function getLegacyTypeAbilityPool(
  catalogType: CatalogType | undefined,
  catalogFlavor: CatalogFlavor | undefined,
  maxTier: Tier,
  existingAbilities: CharacterAbility[],
  crdPack?: CypherCatalogPack | null,
  csrdPack?: CypherCatalogPack | null
): LegacyTypeAbilityOption[] {
  if (!catalogType || catalogType.progressionMode !== 'pick_per_tier') return [];

  const ownedKeys = new Set(existingAbilities.map((a) => normalizeAbilityKey(a.name)));
  const seen = new Set<string>();
  const options: LegacyTypeAbilityOption[] = [];

  for (let t = maxTier; t >= 1; t--) {
    const tier = t as Tier;
    for (const name of catalogType.tierAbilities?.[tier] ?? []) {
      const key = `${tier}:type:${normalizeAbilityKey(name)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      options.push({
        name,
        tier,
        source: 'type',
        alreadyOwned: ownedKeys.has(normalizeAbilityKey(name)),
        ability: crdPack
          ? findAbilityByName(name, catalogType.sourcePack, crdPack, csrdPack)
          : undefined,
      });
    }
    for (const name of catalogFlavor?.tiers[tier] ?? []) {
      const key = `${tier}:flavor:${normalizeAbilityKey(name)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      options.push({
        name,
        tier,
        source: 'flavor',
        alreadyOwned: ownedKeys.has(normalizeAbilityKey(name)),
        ability: crdPack ? findAbilityByName(name, 'csrd_2015', crdPack, csrdPack) : undefined,
      });
    }
  }

  return options;
}

// ============================================================================
// Advancement & Tier-Up Pure State Transitions
// ============================================================================

export function getCurrentTierRecord(character: CypherCharacter): TierAdvancementRecord {
  return (
    character.advancement.tierHistory.find((t) => t.tier === character.tier) ?? {
      tier: character.tier,
      completedChoices: [],
    }
  );
}

export function canAdvanceToNextTier(character: CypherCharacter): boolean {
  if (character.tier >= 6) return false;
  return getCurrentTierRecord(character).completedChoices.length >= 4;
}

export type AdvancementPayload =
  | {
      type: 'increase_capabilities';
      allocation: Record<StatName, number>;
    }
  | {
      type: 'move_toward_perfection';
      stat: StatName;
    }
  | {
      type: 'extra_effort';
    }
  | {
      type: 'skill_training';
      mode: 'new_skill' | 'upgrade_skill' | 'cancel_inability' | 'train_ability';
      /** Required when mode === 'new_skill' */
      newSkillName?: string;
      newSkillStat?: StatName;
      bypassTierRestriction?: boolean;
      /** Required when mode === 'upgrade_skill' or 'cancel_inability' */
      targetSkillId?: string;
      /** Required when mode === 'train_ability' */
      targetAbilityId?: string;
    }
  | {
      type: 'other';
      otherKind: OtherAdvancementKind;
      /** For otherKind === 'focus_ability' */
      focusAbilityName?: string;
      focusSourcePack?: CatalogSourcePack;
      /** For otherKind === 'genre_ability' */
      genreAbilityName?: string;
      /** For otherKind === 'type_ability' */
      typeAbilityName?: string;
      typeAbilitySource?: 'type' | 'flavor';
      typeAbilitySourcePack?: CatalogSourcePack;
      /** For otherKind === 'custom' */
      customDetail?: string;
    };

export interface ApplyAdvancementOptions {
  paymentMode: 'xp' | 'gm_advance';
  grantResourcePoint: boolean;
  /** Allow taking more than one 'other' advancement in the same tier (house rule / GM override). */
  gmOverrideOtherLimit?: boolean;
  /** Allow picking a Genre ability before Tier 3 (house rule / GM override). */
  gmOverrideGenreTier?: boolean;
  crdPack?: CypherCatalogPack | null;
  csrdPack?: CypherCatalogPack | null;
}

export interface ProgressionResult {
  character: CypherCharacter;
  summary: string;
  error?: string;
}

function buildAbilityRecordFromCatalog(
  name: string,
  preferredPack: CatalogSourcePack,
  tier: Tier,
  grantedBy: CharacterAbility['grantedBy'],
  crdPack?: CypherCatalogPack | null,
  csrdPack?: CypherCatalogPack | null
): CharacterAbility {
  const found = crdPack
    ? findAbilityByName(name, preferredPack, crdPack, csrdPack)
    : undefined;
  if (found) {
    return catalogAbilityToCharacterAbility(found, { tier, grantedBy });
  }
  return {
    id: makeId('ab'),
    name: stripAbilityVersionSuffix(name),
    tier,
    actionType: 'enabler',
    actionTiming: 'enabler',
    description: `Granted by ${grantedBy}.`,
    sourcePack: preferredPack,
    grantedBy,
  };
}

function upsertTierHistory(
  history: TierAdvancementRecord[],
  tier: Tier,
  choices: TierAdvancementChoice[]
): TierAdvancementRecord[] {
  const exists = history.some((t) => t.tier === tier);
  if (exists) {
    return history.map((t) => (t.tier === tier ? { ...t, completedChoices: choices } : t));
  }
  return [...history, { tier, completedChoices: choices }];
}

export function applyAdvancementChoice(
  character: CypherCharacter,
  payload: AdvancementPayload,
  options: ApplyAdvancementOptions
): ProgressionResult {
  const xpCost = options.paymentMode === 'xp' ? 4 : 0;
  if (xpCost > 0 && character.advancement.xpCurrent < xpCost) {
    return {
      character,
      summary: '',
      error: 'Need 4 XP to purchase this advancement (or switch to GM Advance).',
    };
  }

  const currentRecord = getCurrentTierRecord(character);
  if (currentRecord.completedChoices.length >= 4) {
    return {
      character,
      summary: '',
      error: `Tier ${character.tier} already has 4/4 advancements complete. Advance to Tier ${Math.min(6, character.tier + 1)} next.`,
    };
  }

  // Per OG-CRD, each main advancement AND the 'other' slot can each be taken once per tier
  // (unless the GM explicitly overrides the 'other' limit).
  if (
    currentRecord.completedChoices.some((c) => c.type === payload.type) &&
    !(payload.type === 'other' && options.gmOverrideOtherLimit)
  ) {
    return {
      character,
      summary: '',
      error:
        payload.type === 'other'
          ? `You already used your "Other" advancement in Tier ${character.tier} (enable GM override to allow another).`
          : `You already completed this advancement in Tier ${character.tier}.`,
    };
  }

  const rpToGrant = options.grantResourcePoint ? getAdvancementResourcePoints(character.tier) : 0;

  let next: CypherCharacter = {
    ...character,
    stats: {
      might: { ...character.stats.might },
      speed: { ...character.stats.speed },
      intellect: { ...character.stats.intellect },
    },
    recoveries: {
      ...character.recoveries,
      slots: character.recoveries.slots.map((s) => ({ ...s })),
    },
    proficiencies: [...character.proficiencies],
    skills: character.skills.map((s) => ({ ...s })),
    abilities: character.abilities.map((a) => ({ ...a })),
    sentence: {
      ...character.sentence,
      focus: {
        ...character.sentence.focus,
        chosenNodeIds: [...(character.sentence.focus.chosenNodeIds ?? [])],
      },
    },
    advancement: {
      ...character.advancement,
      xpCurrent: character.advancement.xpCurrent - xpCost,
      resourcePoints: character.advancement.resourcePoints + rpToGrant,
    },
  };

  let detail = '';
  let otherKind: OtherAdvancementKind | undefined;
  const appliedDelta: AppliedAdvancementDelta = {
    ...(rpToGrant > 0 ? { grantedResourcePoints: rpToGrant } : {}),
  };

  switch (payload.type) {
    case 'increase_capabilities': {
      const m = Math.max(0, Math.floor(payload.allocation.might || 0));
      const s = Math.max(0, Math.floor(payload.allocation.speed || 0));
      const i = Math.max(0, Math.floor(payload.allocation.intellect || 0));
      if (m + s + i !== 4) {
        return {
          character,
          summary: '',
          error: 'Allocate exactly 4 pool points across Might, Speed, and Intellect.',
        };
      }
      next.stats.might.maxPool += m;
      next.stats.might.currentPool += m;
      next.stats.speed.maxPool += s;
      next.stats.speed.currentPool += s;
      next.stats.intellect.maxPool += i;
      next.stats.intellect.currentPool += i;

      const parts: string[] = [];
      if (m > 0) parts.push(`+${m} Might`);
      if (s > 0) parts.push(`+${s} Speed`);
      if (i > 0) parts.push(`+${i} Intellect`);
      detail = `Increasing Capabilities (${parts.join(', ')})`;
      appliedDelta.poolDelta = { might: m, speed: s, intellect: i };
      break;
    }

    case 'move_toward_perfection': {
      next.stats[payload.stat].edge += 1;
      detail = `Moving Toward Perfection (+1 ${STAT_LABELS[payload.stat]} Edge)`;
      appliedDelta.edgeStat = payload.stat;
      break;
    }

    case 'extra_effort': {
      if (character.maxEffort >= 6) {
        return {
          character,
          summary: '',
          error: 'Max Effort is already at the cap of 6.',
        };
      }
      next.maxEffort = Math.min(6, character.maxEffort + 1);
      detail = `Extra Effort (Max Effort → ${next.maxEffort})`;
      appliedDelta.effortDelta = 1;
      break;
    }

    case 'skill_training': {
      if (payload.mode === 'new_skill') {
        const cleanName = payload.newSkillName?.trim() ?? '';
        if (!cleanName) {
          return { character, summary: '', error: 'Enter or select a skill name.' };
        }
        const catalogSkill = findSkillByName(cleanName, options.crdPack);
        const isRestricted = catalogSkill?.tierRestricted ?? false;
        const bypassed = payload.bypassTierRestriction ?? false;
        if (isRestricted && !bypassed && character.tier < 2) {
          return {
            character,
            summary: '',
            error: `${cleanName} is a tier-restricted combat skill and requires Tier 2+ to become trained (enable bypass to override).`,
          };
        }
        const defaultStat =
          payload.newSkillStat ??
          inferSkillStat({
            id: '',
            name: cleanName,
            level: 'trained',
            isTierRestricted: isRestricted,
            isCombatSkill: catalogSkill?.combat ?? false,
          });
        const newSkill: SkillEntry = {
          id: makeId('sk'),
          name: cleanName,
          level: 'trained',
          defaultStat,
          isCombatSkill: catalogSkill?.combat ?? false,
          isTierRestricted: isRestricted,
          tierRestrictionBypassed: bypassed,
        };
        next.skills.push(newSkill);
        detail = `Skill Training (Trained: ${cleanName})`;
        appliedDelta.addedSkillId = newSkill.id;
      } else if (payload.mode === 'train_ability') {
        const targetAb = next.abilities.find((a) => a.id === payload.targetAbilityId);
        if (!targetAb) {
          return { character, summary: '', error: 'Select an ability that requires a roll.' };
        }
        if (targetAb.isTrained) {
          return { character, summary: '', error: `${targetAb.name} is already trained.` };
        }
        targetAb.isTrained = true;
        detail = `Skill Training (Trained Ability: ${targetAb.name})`;
        appliedDelta.trainedAbilityId = targetAb.id;
      } else if (payload.mode === 'cancel_inability') {
        const target = next.skills.find((s) => s.id === payload.targetSkillId);
        if (!target || target.level !== 'inability') {
          return { character, summary: '', error: 'Select an inability to cancel.' };
        }
        next.skills = next.skills.filter((s) => s.id !== target.id);
        detail = `Skill Training (Canceled Inability: ${target.name})`;
        appliedDelta.removedSkillSnapshot = { ...target };
      } else {
        const target = next.skills.find((s) => s.id === payload.targetSkillId);
        if (!target) {
          return { character, summary: '', error: 'Select a skill to upgrade.' };
        }
        const prevLevel = target.level;
        // Per OG-CRD, training in a skill with an inability cancels the inability out to untrained.
        if (prevLevel === 'inability') {
          next.skills = next.skills.filter((s) => s.id !== target.id);
          detail = `Skill Training (Canceled Inability: ${target.name})`;
          appliedDelta.removedSkillSnapshot = { ...target };
          break;
        }
        const nextLevel: SkillLevel | null =
          prevLevel === 'trained'
            ? 'specialized'
            : prevLevel === 'specialized'
              ? 'expert'
              : null;
        if (!nextLevel) {
          return { character, summary: '', error: `${target.name} is already at Expert.` };
        }
        const bypassed =
          Boolean(payload.bypassTierRestriction) || Boolean(target.tierRestrictionBypassed);
        if (!bypassed) {
          if (target.isTierRestricted && (nextLevel === 'specialized' || nextLevel === 'expert') && character.tier < 4) {
            return {
              character,
              summary: '',
              error: `${target.name} is a tier-restricted combat skill and requires Tier 4+ to become ${SKILL_LEVEL_LABELS_SHORT[nextLevel]} (enable bypass to override).`,
            };
          }
          if (!target.isTierRestricted && nextLevel === 'specialized' && character.tier < 2) {
            return {
              character,
              summary: '',
              error: `Specializing in ${target.name} requires Tier 2+ (enable bypass to override).`,
            };
          }
        }
        if (payload.bypassTierRestriction) {
          target.tierRestrictionBypassed = true;
        }
        target.level = nextLevel;
        detail = `Skill Training (${target.name} → ${SKILL_LEVEL_LABELS_SHORT[nextLevel]})`;
        appliedDelta.upgradedSkill = { skillId: target.id, previousLevel: prevLevel };
      }
      break;
    }

    case 'other': {
      otherKind = payload.otherKind;
      switch (payload.otherKind) {
        case 'recovery_bonus': {
          next.recoveries.bonus += 2;
          detail = `Other: +2 Recovery Rolls (bonus → +${next.recoveries.bonus})`;
          appliedDelta.recoveryDelta = 2;
          break;
        }
        case 'armor_proficiency': {
          const added = ALL_ARMOR_PROFICIENCIES.filter((p) => !next.proficiencies.includes(p));
          next.proficiencies.push(...added);
          detail = 'Other: Armor Proficiency (freely use all armor)';
          appliedDelta.addedProficiencies = added;
          break;
        }
        case 'weapon_proficiency': {
          const added = ALL_WEAPON_PROFICIENCIES.filter((p) => !next.proficiencies.includes(p));
          next.proficiencies.push(...added);
          detail = 'Other: Weapon Proficiency (freely use all weapons)';
          appliedDelta.addedProficiencies = added;
          break;
        }
        case 'focus_ability': {
          const nodeName = payload.focusAbilityName?.trim();
          if (!nodeName) {
            return { character, summary: '', error: 'Select an ability from your Focus tree.' };
          }
          const pack =
            payload.focusSourcePack ?? character.sentence.focus.sourcePack ?? 'crd_2026';
          const newAb = buildAbilityRecordFromCatalog(
            nodeName,
            pack,
            character.tier,
            'focus',
            options.crdPack,
            options.csrdPack
          );
          next.abilities.push(newAb);
          const chosen = next.sentence.focus.chosenNodeIds ?? [];
          if (!chosen.some((n) => normalizeAbilityKey(n) === normalizeAbilityKey(nodeName))) {
            next.sentence.focus.chosenNodeIds = [...chosen, nodeName];
          }
          detail = `Other: Focus Ability (${newAb.name})`;
          appliedDelta.addedAbilityId = newAb.id;
          appliedDelta.addedFocusNodeName = nodeName;
          break;
        }
        case 'genre_ability': {
          if (character.tier < 3 && !options.gmOverrideGenreTier) {
            return {
              character,
              summary: '',
              error: 'Genre abilities require Tier 3+ per OG-CRD rules (enable Tier override to allow earlier).',
            };
          }
          const abName = payload.genreAbilityName?.trim();
          if (!abName) {
            return { character, summary: '', error: 'Select or enter a Genre ability name.' };
          }
          const newAb = buildAbilityRecordFromCatalog(
            abName,
            'crd_2026',
            character.tier,
            'genre',
            options.crdPack,
            options.csrdPack
          );
          next.abilities.push(newAb);
          detail = `Other: Genre Ability (${newAb.name})`;
          appliedDelta.addedAbilityId = newAb.id;
          break;
        }
        case 'type_ability': {
          const abName = payload.typeAbilityName?.trim();
          if (!abName) {
            return { character, summary: '', error: 'Select a Type or Flavor ability.' };
          }
          const pack =
            payload.typeAbilitySourcePack ?? character.sentence.type.sourcePack ?? 'csrd_2015';
          const grantedBy = payload.typeAbilitySource ?? 'type';
          const newAb = buildAbilityRecordFromCatalog(
            abName,
            pack,
            character.tier,
            grantedBy,
            options.crdPack,
            options.csrdPack
          );
          next.abilities.push(newAb);
          detail = `Other: ${grantedBy === 'flavor' ? 'Flavor' : 'Type'} Ability (${newAb.name})`;
          appliedDelta.addedAbilityId = newAb.id;
          break;
        }
        case 'custom': {
          const text = payload.customDetail?.trim() || 'Special / Other Advancement';
          detail = `Other: ${text}`;
          break;
        }
      }
      break;
    }
  }

  const choiceRecord: TierAdvancementChoice = {
    id: makeId('adv'),
    type: payload.type,
    detail,
    xpCost,
    paymentMode: options.paymentMode,
    grantedResourcePoint: rpToGrant > 0,
    ...(rpToGrant > 0 ? { grantedResourcePoints: rpToGrant } : {}),
    ...(payload.type === 'other' && options.gmOverrideOtherLimit
      ? { gmOverrideOtherLimit: true }
      : {}),
    ...(otherKind ? { otherKind } : {}),
    appliedDelta,
  };

  const nextChoices = [...currentRecord.completedChoices, choiceRecord];
  next = {
    ...next,
    advancement: {
      ...next.advancement,
      tierHistory: upsertTierHistory(next.advancement.tierHistory, character.tier, nextChoices),
    },
  };

  const costLabel = xpCost > 0 ? `-${xpCost} XP` : 'GM Advance';
  const rpLabel = rpToGrant > 0 ? `, +${rpToGrant} RP` : '';
  return {
    character: next,
    summary: `${detail} (${costLabel}${rpLabel})`,
  };
}

/**
 * Reverses a completed advancement choice in the character's current tier.
 * Cleanly undoes stat/skill/ability/proficiency deltas if `appliedDelta` is present,
 * and refunds XP & Resource Points.
 */
export function undoAdvancementChoice(
  character: CypherCharacter,
  choiceIndex: number
): ProgressionResult {
  const currentRecord = getCurrentTierRecord(character);
  const target = currentRecord.completedChoices[choiceIndex];
  if (!target) {
    return { character, summary: '', error: 'Advancement entry not found.' };
  }

  const rpToRefund =
    target.appliedDelta?.grantedResourcePoints ??
    target.grantedResourcePoints ??
    (target.grantedResourcePoint ? 1 : 0);

  const next: CypherCharacter = {
    ...character,
    stats: {
      might: { ...character.stats.might },
      speed: { ...character.stats.speed },
      intellect: { ...character.stats.intellect },
    },
    recoveries: {
      ...character.recoveries,
      slots: character.recoveries.slots.map((s) => ({ ...s })),
    },
    proficiencies: [...character.proficiencies],
    skills: character.skills.map((s) => ({ ...s })),
    abilities: character.abilities.map((a) => ({ ...a })),
    sentence: {
      ...character.sentence,
      focus: {
        ...character.sentence.focus,
        chosenNodeIds: [...(character.sentence.focus.chosenNodeIds ?? [])],
      },
    },
    advancement: {
      ...character.advancement,
      xpCurrent: character.advancement.xpCurrent + (target.xpCost || 0),
      resourcePoints: Math.max(0, character.advancement.resourcePoints - rpToRefund),
      tierHistory: upsertTierHistory(
        character.advancement.tierHistory,
        character.tier,
        currentRecord.completedChoices.filter((_, idx) => idx !== choiceIndex)
      ),
    },
  };

  const delta = target.appliedDelta;
  if (delta) {
    if (delta.poolDelta) {
      for (const stat of ['might', 'speed', 'intellect'] as StatName[]) {
        const amt = delta.poolDelta[stat] ?? 0;
        if (amt > 0) {
          next.stats[stat].maxPool = Math.max(1, next.stats[stat].maxPool - amt);
          next.stats[stat].currentPool = Math.max(
            0,
            Math.min(next.stats[stat].maxPool, next.stats[stat].currentPool - amt)
          );
        }
      }
    }
    if (delta.edgeStat) {
      next.stats[delta.edgeStat].edge = Math.max(0, next.stats[delta.edgeStat].edge - 1);
    }
    if (delta.effortDelta) {
      next.maxEffort = Math.max(1, next.maxEffort - delta.effortDelta);
    }
    if (delta.recoveryDelta) {
      next.recoveries.bonus -= delta.recoveryDelta;
    }
    if (delta.addedProficiencies?.length) {
      const toRemove = new Set(delta.addedProficiencies);
      next.proficiencies = next.proficiencies.filter((p) => !toRemove.has(p));
    }
    if (delta.addedAbilityId) {
      next.abilities = next.abilities.filter((a) => a.id !== delta.addedAbilityId);
    }
    if (delta.trainedAbilityId) {
      const ab = next.abilities.find((a) => a.id === delta.trainedAbilityId);
      if (ab) {
        ab.isTrained = false;
      }
    }
    if (delta.addedFocusNodeName) {
      const norm = normalizeAbilityKey(delta.addedFocusNodeName);
      next.sentence.focus.chosenNodeIds = (next.sentence.focus.chosenNodeIds ?? []).filter(
        (n) => normalizeAbilityKey(n) !== norm
      );
    }
    if (delta.addedSkillId) {
      next.skills = next.skills.filter((s) => s.id !== delta.addedSkillId);
    }
    if (delta.removedSkillSnapshot) {
      next.skills.push({ ...delta.removedSkillSnapshot });
    }
    if (delta.upgradedSkill) {
      const sk = next.skills.find((s) => s.id === delta.upgradedSkill?.skillId);
      if (sk) {
        sk.level = delta.upgradedSkill.previousLevel;
      }
    }
  }

  return {
    character: next,
    summary: `Undid ${target.detail}${target.xpCost > 0 ? ` (+${target.xpCost} XP refunded)` : ''}${rpToRefund > 0 ? ` (−${rpToRefund} RP)` : ''}`,
  };
}

export interface TierUpSelection {
  /** Selected Focus ability name(s) for the new tier (1 node for 2026 tree_choice, or resolved linear/choice abilities for CSRD) */
  chosenFocusAbilityNames: string[];
  focusSourcePack?: CatalogSourcePack;
  /** Optional chosen Legacy Type / Flavor abilities for pick_per_tier Types */
  chosenTypeAbilities?: Array<{
    name: string;
    source: 'type' | 'flavor';
    sourcePack?: CatalogSourcePack;
  }>;
}

export function applyTierUp(
  character: CypherCharacter,
  selection: TierUpSelection,
  packs?: {
    crdPack?: CypherCatalogPack | null;
    csrdPack?: CypherCatalogPack | null;
  }
): ProgressionResult {
  if (character.tier >= 6) {
    return { character, summary: '', error: 'Character is already at maximum Tier 6.' };
  }

  const newTier = clampTier(character.tier + 1);
  const nextAbilities = character.abilities.map((a) => ({ ...a }));
  const chosenNodeIds = [...(character.sentence.focus.chosenNodeIds ?? [])];
  const addedLabels: string[] = [];

  const focusPack = selection.focusSourcePack ?? character.sentence.focus.sourcePack ?? 'crd_2026';

  for (const rawName of selection.chosenFocusAbilityNames) {
    const name = rawName.trim();
    if (!name) continue;
    const norm = normalizeAbilityKey(name);
    if (!chosenNodeIds.some((n) => normalizeAbilityKey(n) === norm)) {
      chosenNodeIds.push(name);
    }
    if (!nextAbilities.some((a) => normalizeAbilityKey(a.name) === norm)) {
      const ab = buildAbilityRecordFromCatalog(
        name,
        focusPack,
        newTier,
        'focus',
        packs?.crdPack,
        packs?.csrdPack
      );
      nextAbilities.push(ab);
      addedLabels.push(ab.name);
    }
  }

  for (const item of selection.chosenTypeAbilities ?? []) {
    const name = item.name.trim();
    if (!name) continue;
    const norm = normalizeAbilityKey(name);
    if (!nextAbilities.some((a) => normalizeAbilityKey(a.name) === norm)) {
      const pack =
        item.sourcePack ??
        (item.source === 'flavor'
          ? 'csrd_2015'
          : character.sentence.type.sourcePack ?? 'csrd_2015');
      const ab = buildAbilityRecordFromCatalog(
        name,
        pack,
        newTier,
        item.source,
        packs?.crdPack,
        packs?.csrdPack
      );
      nextAbilities.push(ab);
      addedLabels.push(ab.name);
    }
  }

  const next: CypherCharacter = {
    ...character,
    tier: newTier,
    abilities: nextAbilities,
    sentence: {
      ...character.sentence,
      focus: {
        ...character.sentence.focus,
        chosenNodeIds,
      },
    },
  };

  const addedSuffix = addedLabels.length > 0 ? ` — gained ${addedLabels.join(', ')}` : '';
  return {
    character: next,
    summary: `Advanced to Tier ${newTier}!${addedSuffix}`,
  };
}
