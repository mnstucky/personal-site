import type {
  ArmorItem,
  CypherCharacter,
  RecoveryRollSlot,
  Tier,
  WoundTrack,
} from '../types/cypher';

export function makeId(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

export function clampTier(tier: number): Tier {
  const rounded = Math.round(tier);
  if (rounded <= 1) return 1;
  if (rounded >= 6) return 6;
  return rounded as Tier;
}

export function createDefaultRecoverySlots(): RecoveryRollSlot[] {
  return [
    { id: 'rec_one_action', duration: 'one_action', used: false, label: '1 Action' },
    { id: 'rec_ten_minute', duration: 'ten_minute', used: false, label: '10 Minutes' },
    { id: 'rec_one_hour', duration: 'one_hour', used: false, label: '1 Hour' },
    { id: 'rec_ten_hour', duration: 'ten_hour', used: false, label: '10 Hours' },
  ];
}

export function createDefaultCypherCharacter(overrides?: Partial<CypherCharacter>): CypherCharacter {
  const now = new Date().toISOString();
  return {
    schemaVersion: 'og-crd-2026-v1',
    id: overrides?.id ?? '0',
    name: '',
    playerName: '',
    genre: 'fantasy',
    sentence: {
      descriptor: { id: makeId('desc'), name: '' },
      type: { id: makeId('type'), name: '' },
      focus: { id: makeId('focus'), name: '', chosenNodeIds: [] },
    },
    tier: 1,
    stats: {
      might: { maxPool: 10, currentPool: 10, edge: 0 },
      speed: { maxPool: 10, currentPool: 10, edge: 0 },
      intellect: { maxPool: 10, currentPool: 10, edge: 0 },
    },
    maxEffort: 1,
    wounds: {
      minor: { current: 0, max: 3 },
      moderate: { current: 0, max: 3 },
      major: { current: 0, max: 3 },
    },
    recoveries: {
      bonus: 0,
      slots: createDefaultRecoverySlots(),
    },
    proficiencies: ['light_weapon'],
    skills: [],
    abilities: [],
    cypherLimit: 2,
    cyphers: [],
    artifacts: [],
    inventory: {
      weapons: [],
      armor: [],
      shields: [],
      gear: [],
      currency: { unitName: 'Credits / Shins', amount: 0 },
    },
    advancement: {
      xpCurrent: 0,
      xpTotalEarned: 0,
      resourcePoints: 0,
      tierHistory: [
        {
          tier: 1,
          completedChoices: [],
        },
      ],
    },
    followers: [],
    background: '',
    appearance: '',
    connections: [],
    notes: '',
    activeEffects: [],
    meta: {
      createdAt: now,
      updatedAt: now,
    },
    ...overrides,
  };
}

export function isCharacterDead(track: WoundTrack): boolean {
  return track.major.max > 0 && track.major.current >= track.major.max;
}

export function getEquippedArmor(char: CypherCharacter): ArmorItem[] {
  return (char.inventory?.armor ?? []).filter((a) => a.equipped && a.weight !== 'none');
}
