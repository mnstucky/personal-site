import type {
  ArmorItem,
  ArtifactItem,
  CharacterAbility,
  CypherCharacter,
  CypherItem,
  GearItem,
  LegacyCharacterRow,
  SkillEntry,
  SkillLevel,
  StatName,
  WoundTrack,
} from '../types/cypher';
import {
  clampTier,
  createDefaultCypherCharacter,
  createDefaultRecoverySlots,
  getEquippedArmor,
  isCharacterDead,
} from './cypherDefaults';
import { isCypherCharacterShape } from './cypherShared';

function mapLegacySkillLevel(level: string): SkillLevel {
  const lower = level.toLowerCase();
  if (lower === 'inability') return 'inability';
  if (lower === 'specialized') return 'specialized';
  if (lower === 'expert') return 'expert';
  return 'trained';
}

function mapLegacyDamageTrackToWounds(damageTrack: string): WoundTrack {
  let majorCurrent = 0;
  if (damageTrack === 'IMPAIRED') majorCurrent = 1;
  else if (damageTrack === 'DEBILITATED') majorCurrent = 2;
  else if (damageTrack === 'DEAD') majorCurrent = 3;

  return {
    minor: { current: 0, max: 3 },
    moderate: { current: 0, max: 3 },
    major: { current: majorCurrent, max: 3 },
  };
}

function mapWoundsToLegacyDamageTrack(wounds: WoundTrack): 'HALE' | 'IMPAIRED' | 'DEBILITATED' | 'DEAD' {
  if (isCharacterDead(wounds)) return 'DEAD';
  if (wounds.major.current >= 2) return 'DEBILITATED';
  if (wounds.major.current >= 1) return 'IMPAIRED';
  return 'HALE';
}

function mapLegacyStatToStatName(stat: string | null | undefined): StatName {
  const upper = (stat ?? '').toUpperCase();
  if (upper === 'MIGHT') return 'might';
  if (upper === 'SPEED') return 'speed';
  return 'intellect';
}

export function normalizeCharacterRecord(row: LegacyCharacterRow): CypherCharacter {
  const idStr = String(row.id);
  const createdAt =
    row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt || '');
  const updatedAt =
    row.updatedAt instanceof Date ? row.updatedAt.toISOString() : String(row.updatedAt || '');

  if (isCypherCharacterShape(row.sheetData)) {
    const s = row.sheetData;
    return {
      ...createDefaultCypherCharacter(),
      ...s,
      id: idStr,
      name: s.name || row.name,
      tier: clampTier(s.tier ?? row.tier ?? 1),
      meta: {
        createdAt: s.meta?.createdAt || createdAt,
        updatedAt: s.meta?.updatedAt || updatedAt,
      },
      recoveries: {
        bonus: s.recoveries?.bonus ?? 0,
        slots:
          s.recoveries?.slots && s.recoveries.slots.length > 0
            ? s.recoveries.slots
            : createDefaultRecoverySlots(),
      },
      inventory: {
        weapons: s.inventory?.weapons ?? [],
        armor: s.inventory?.armor ?? [],
        shields: s.inventory?.shields ?? [],
        gear: s.inventory?.gear ?? [],
        currency: s.inventory?.currency ?? { unitName: 'Credits / Shins', amount: 0 },
      },
      advancement: {
        xpCurrent: s.advancement?.xpCurrent ?? row.xp ?? 0,
        xpTotalEarned: s.advancement?.xpTotalEarned ?? row.xp ?? 0,
        resourcePoints: s.advancement?.resourcePoints ?? 0,
        tierHistory:
          s.advancement?.tierHistory && s.advancement.tierHistory.length > 0
            ? s.advancement.tierHistory
            : [{ tier: clampTier(s.tier ?? row.tier ?? 1), completedChoices: [] }],
      },
      proficiencies:
        Array.isArray(s.proficiencies) && s.proficiencies.length > 0
          ? s.proficiencies
          : ['light_weapon'],
      followers: Array.isArray(s.followers) ? s.followers : [],
      activeEffects: Array.isArray(s.activeEffects) ? s.activeEffects : [],
      skills: Array.isArray(s.skills) ? s.skills : [],
      abilities: Array.isArray(s.abilities) ? s.abilities : [],
      cyphers: Array.isArray(s.cyphers) ? s.cyphers : [],
      artifacts: Array.isArray(s.artifacts) ? s.artifacts : [],
    };
  }

  // Hydrate from legacy relational columns
  const slots = createDefaultRecoverySlots();
  for (let i = 0; i < Math.min(row.recoveryRollsUsed ?? 0, slots.length); i++) {
    slots[i].used = true;
  }

  const skills: SkillEntry[] = (row.skills ?? []).map((s) => ({
    id: `skill_${s.id}`,
    name: s.name,
    level: mapLegacySkillLevel(s.level),
    isTierRestricted: /attack|defen|gunnery/i.test(s.name),
    isCombatSkill: /attack|defen|gunnery|block|dodge/i.test(s.name),
  }));

  const abilities: CharacterAbility[] = (row.abilities ?? []).map((a) => ({
    id: `ab_${a.id}`,
    name: a.name,
    actionType: a.cost > 0 ? 'action' : 'enabler',
    cost:
      a.cost > 0
        ? {
            stat: mapLegacyStatToStatName(a.statType),
            amount: a.cost,
          }
        : undefined,
    description: a.description ?? '',
  }));

  const cyphers: CypherItem[] = (row.cyphers ?? []).map((c) => ({
    id: `cyp_${c.id}`,
    name: c.name,
    kind: 'subtle',
    level: c.level ?? 1,
    effect: c.effect ?? '',
  }));

  const artifacts: ArtifactItem[] = (row.artifacts ?? []).map((art) => ({
    id: `art_${art.id}`,
    name: art.name,
    level: art.level ?? 1,
    depletion: art.depletion ?? '1 in 1d20',
    form: '',
    effect: art.effect ?? '',
    depleted: false,
  }));

  const gear: GearItem[] = (row.inventory ?? []).map((item) => ({
    id: `item_${item.id}`,
    name: item.name,
    quantity: 1,
    description: item.description ?? '',
  }));

  const armor: ArmorItem[] =
    (row.armor ?? 0) > 0
      ? [
          {
            id: 'legacy_armor',
            name: `Legacy Armor (Value ${row.armor})`,
            weight: row.armor >= 3 ? 'heavy' : row.armor === 2 ? 'medium' : 'light',
            blockModifier: row.armor >= 3 ? 3 : row.armor === 2 ? 2 : 1,
            dodgePenalty: row.armor >= 3 ? 3 : row.armor === 2 ? 2 : 1,
            reducesWoundSeverity: true,
            equipped: true,
          },
        ]
      : [];

  return {
    schemaVersion: 'og-crd-2026-v1',
    id: idStr,
    name: row.name,
    genre: 'fantasy',
    sentence: {
      descriptor: { id: 'desc_legacy', name: row.descriptor },
      type: { id: 'type_legacy', name: row.type },
      focus: { id: 'focus_legacy', name: row.focus, chosenNodeIds: [] },
    },
    tier: clampTier(row.tier ?? 1),
    stats: {
      might: {
        maxPool: row.mightMax,
        currentPool: row.mightPool,
        edge: row.mightEdge,
      },
      speed: {
        maxPool: row.speedMax,
        currentPool: row.speedPool,
        edge: row.speedEdge,
      },
      intellect: {
        maxPool: row.intellectMax,
        currentPool: row.intellectPool,
        edge: row.intellectEdge,
      },
    },
    maxEffort: row.effort ?? 1,
    wounds: mapLegacyDamageTrackToWounds(row.damageTrack),
    recoveries: {
      bonus: 0,
      slots,
    },
    proficiencies: ['light_weapon'],
    skills,
    abilities,
    cypherLimit: 2,
    cyphers,
    artifacts,
    inventory: {
      weapons: [],
      armor,
      shields: [],
      gear,
      currency: { unitName: 'Credits / Shins', amount: 0 },
    },
    advancement: {
      xpCurrent: row.xp ?? 0,
      xpTotalEarned: row.xp ?? 0,
      resourcePoints: 0,
      tierHistory: [{ tier: clampTier(row.tier ?? 1), completedChoices: [] }],
    },
    followers: [],
    activeEffects: [],
    meta: {
      createdAt,
      updatedAt,
    },
  };
}

export function toLegacyDbPayload(sheet: CypherCharacter) {
  const recoveryRollsUsed = sheet.recoveries.slots.filter((s) => s.used).length;
  const armorValue = getEquippedArmor(sheet).reduce((sum, a) => {
    if (a.weight === 'heavy') return sum + 3;
    if (a.weight === 'medium') return sum + 2;
    if (a.weight === 'light') return sum + 1;
    return sum;
  }, 0);

  return {
    name: sheet.name || 'Unnamed Character',
    descriptor: sheet.sentence.descriptor?.name || 'Unknown',
    type: sheet.sentence.type?.name || 'Explorer',
    focus: sheet.sentence.focus?.name || 'Wanders',
    tier: clampTier(sheet.tier),
    effort: sheet.maxEffort,
    xp: sheet.advancement.xpCurrent,
    mightPool: sheet.stats.might.currentPool,
    mightMax: sheet.stats.might.maxPool,
    mightEdge: sheet.stats.might.edge,
    speedPool: sheet.stats.speed.currentPool,
    speedMax: sheet.stats.speed.maxPool,
    speedEdge: sheet.stats.speed.edge,
    intellectPool: sheet.stats.intellect.currentPool,
    intellectMax: sheet.stats.intellect.maxPool,
    intellectEdge: sheet.stats.intellect.edge,
    recoveryRollsUsed,
    damageTrack: mapWoundsToLegacyDamageTrack(sheet.wounds),
    armor: armorValue,
    schemaVersion: 'og-crd-2026-v1',
    skills: sheet.skills
      .filter((s) => s.level !== 'inability')
      .map((s) => ({
        name: s.name || 'Skill',
        level: (s.level === 'specialized' || s.level === 'expert'
          ? 'SPECIALIZED'
          : 'TRAINED') as 'TRAINED' | 'SPECIALIZED',
      })),
    abilities: sheet.abilities.map((a) => ({
      name: a.name || 'Ability',
      description: a.description || null,
      cost: a.cost?.amount ?? 0,
      statType: a.cost
        ? (a.cost.stat.toUpperCase() as 'MIGHT' | 'SPEED' | 'INTELLECT')
        : null,
    })),
    cyphers: sheet.cyphers.map((c) => ({
      name: c.name || 'Cypher',
      level: c.level ?? 1,
      effect: c.effect || null,
    })),
    artifacts: sheet.artifacts.map((art) => ({
      name: art.name || 'Artifact',
      level: art.level ?? 1,
      effect: art.effect || null,
      depletion: art.depletion || null,
    })),
    inventory: sheet.inventory.gear.map((g) => ({
      name: g.name || 'Item',
      description: g.description || null,
    })),
  };
}
