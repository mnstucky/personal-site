import { randomUUID } from 'node:crypto';
import type { DocumentData } from 'firebase-admin/firestore';
import {
  DamageTrack,
  type Ability,
  type Artifact,
  type Character,
  type Cypher,
  type Item,
  type Skill,
} from '@/app/types/cypher';

export type CharacterDoc = Omit<Character, 'id'>;

function ensureId(value: unknown): string {
  return typeof value === 'string' && value.length > 0 ? value : randomUUID();
}

export function normalizeSkills(input: unknown): Skill[] {
  if (!Array.isArray(input)) return [];
  return input.map((s) => ({
    id: ensureId(s?.id),
    name: String(s?.name ?? ''),
    level: s?.level,
  }));
}

export function normalizeAbilities(input: unknown): Ability[] {
  if (!Array.isArray(input)) return [];
  return input.map((a) => ({
    id: ensureId(a?.id),
    name: String(a?.name ?? ''),
    description: a?.description ?? null,
    cost: Number.isFinite(a?.cost) ? Number(a.cost) : 0,
    statType: a?.statType ?? null,
  }));
}

export function normalizeCyphers(input: unknown): Cypher[] {
  if (!Array.isArray(input)) return [];
  return input.map((c) => ({
    id: ensureId(c?.id),
    name: String(c?.name ?? ''),
    level: Number.isFinite(c?.level) ? Number(c.level) : null,
    effect: c?.effect ?? null,
  }));
}

export function normalizeArtifacts(input: unknown): Artifact[] {
  if (!Array.isArray(input)) return [];
  return input.map((art) => ({
    id: ensureId(art?.id),
    name: String(art?.name ?? ''),
    level: Number.isFinite(art?.level) ? Number(art.level) : null,
    effect: art?.effect ?? null,
    depletion: art?.depletion ?? null,
  }));
}

export function normalizeInventory(input: unknown): Item[] {
  if (!Array.isArray(input)) return [];
  return input.map((item) => ({
    id: ensureId(item?.id),
    name: String(item?.name ?? ''),
    description: item?.description ?? null,
  }));
}

export function toCharacter(id: string, data: DocumentData): Character {
  return {
    id,
    createdAt: typeof data.createdAt === 'string' ? data.createdAt : '',
    updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : '',
    name: data.name ?? '',
    descriptor: data.descriptor ?? '',
    type: data.type ?? '',
    focus: data.focus ?? '',
    tier: data.tier ?? 1,
    effort: data.effort ?? 1,
    xp: data.xp ?? 0,
    mightPool: data.mightPool ?? 0,
    mightEdge: data.mightEdge ?? 0,
    mightMax: data.mightMax ?? data.mightPool ?? 0,
    speedPool: data.speedPool ?? 0,
    speedEdge: data.speedEdge ?? 0,
    speedMax: data.speedMax ?? data.speedPool ?? 0,
    intellectPool: data.intellectPool ?? 0,
    intellectEdge: data.intellectEdge ?? 0,
    intellectMax: data.intellectMax ?? data.intellectPool ?? 0,
    recoveryRollsUsed: data.recoveryRollsUsed ?? 0,
    damageTrack: data.damageTrack ?? DamageTrack.HALE,
    armor: data.armor ?? 0,
    skills: normalizeSkills(data.skills),
    abilities: normalizeAbilities(data.abilities),
    cyphers: normalizeCyphers(data.cyphers),
    artifacts: normalizeArtifacts(data.artifacts),
    inventory: normalizeInventory(data.inventory),
  };
}
