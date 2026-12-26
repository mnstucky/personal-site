import { normalizeCharacterRecord } from '@/app/lib/cypherRules';
import type { CypherCharacter, LegacyCharacterRow } from '@/app/types/cypher';

type FirestoreRecord = Record<string, unknown>;

export type CypherCharacterDoc = Omit<CypherCharacter, 'id'>;

export function is2026Payload(body: unknown): body is CypherCharacter {
  return (
    typeof body === 'object' &&
    body !== null &&
    (body as Partial<CypherCharacter>).schemaVersion === 'og-crd-2026-v1' &&
    typeof (body as Partial<CypherCharacter>).stats === 'object' &&
    (body as Partial<CypherCharacter>).stats !== null
  );
}

export function toCharacterDocument(
  character: CypherCharacter,
  now = new Date().toISOString()
): CypherCharacterDoc {
  const { id: _ignoredId, ...rest } = character;
  void _ignoredId;
  return {
    ...rest,
    schemaVersion: 'og-crd-2026-v1',
    meta: {
      createdAt: character.meta?.createdAt || now,
      updatedAt: now,
    },
  };
}

export function toCypherCharacter(id: string, data: FirestoreRecord): CypherCharacter {
  if (is2026Payload(data)) {
    return normalizeCharacterRecord({
      id,
      createdAt: data.meta?.createdAt ?? '',
      updatedAt: data.meta?.updatedAt ?? '',
      name: data.name ?? '',
      descriptor: data.sentence?.descriptor?.name ?? '',
      type: data.sentence?.type?.name ?? '',
      focus: data.sentence?.focus?.name ?? '',
      tier: data.tier ?? 1,
      effort: data.tier ?? 1,
      xp: data.advancement?.xpCurrent ?? 0,
      mightPool: data.stats?.might?.currentPool ?? 0,
      mightEdge: data.stats?.might?.edge ?? 0,
      mightMax: data.stats?.might?.maxPool ?? 0,
      speedPool: data.stats?.speed?.currentPool ?? 0,
      speedEdge: data.stats?.speed?.edge ?? 0,
      speedMax: data.stats?.speed?.maxPool ?? 0,
      intellectPool: data.stats?.intellect?.currentPool ?? 0,
      intellectEdge: data.stats?.intellect?.edge ?? 0,
      intellectMax: data.stats?.intellect?.maxPool ?? 0,
      recoveryRollsUsed: 0,
      damageTrack: 'HALE',
      armor: 0,
      schemaVersion: 'og-crd-2026-v1',
      sheetData: data,
    });
  }

  return normalizeCharacterRecord({
    ...(data as unknown as LegacyCharacterRow),
    id,
  });
}
