import { NextResponse } from 'next/server';
import { requireCypherAuth } from '@/app/lib/apiAuth';
import { isPlainObject, parseJsonBody } from '@/app/lib/apiHelpers';
import { CHARACTERS_COLLECTION, describeFirestoreError, getDb } from '@/app/lib/firestore';
import {
  is2026Payload,
  toCharacterDocument,
  toCypherCharacter,
} from '@/app/lib/characters';
import { normalizeCharacterRecord } from '@/app/lib/cypherRules';
import type { LegacyCharacterRow } from '@/app/types/cypher';

export async function GET() {
  try {
    const authError = await requireCypherAuth();
    if (authError) return authError;

    const db = getDb();
    const snapshot = await db.collection(CHARACTERS_COLLECTION).get();
    const characters = snapshot.docs.map((doc) => toCypherCharacter(doc.id, doc.data()));
    return NextResponse.json(characters);
  } catch (error) {
    console.error(describeFirestoreError(error, 'fetch characters'), error);
    return NextResponse.json({ error: 'Failed to load characters.' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const authError = await requireCypherAuth();
    if (authError) return authError;

    const parsed = await parseJsonBody<unknown>(request);
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;
    if (!isPlainObject(body)) {
      return NextResponse.json({ error: 'Invalid character payload.' }, { status: 400 });
    }
    const db = getDb();

    if (is2026Payload(body)) {
      if (!body.name?.trim()) {
        return NextResponse.json({ error: 'Character name is required.' }, { status: 400 });
      }
      const docData = toCharacterDocument(body);
      const ref = await db.collection(CHARACTERS_COLLECTION).add(docData);
      return NextResponse.json(toCypherCharacter(ref.id, docData), { status: 201 });
    }

    // Legacy payload fallback
    const {
      name,
      descriptor,
      type,
      focus,
      mightPool,
      mightMax,
      speedPool,
      speedMax,
      intellectPool,
      intellectMax,
      mightEdge = 0,
      speedEdge = 0,
      intellectEdge = 0,
      skills = [],
      abilities = [],
      cyphers = [],
      artifacts = [],
      inventory = [],
    } = body as Partial<LegacyCharacterRow>;

    if (!name || !descriptor || !type || !focus) {
      return NextResponse.json({ error: 'Missing identity fields.' }, { status: 400 });
    }

    if (
      mightPool === undefined ||
      speedPool === undefined ||
      intellectPool === undefined
    ) {
      return NextResponse.json({ error: 'Missing stat pools.' }, { status: 400 });
    }

    const legacy = body as Partial<LegacyCharacterRow>;
    const now = new Date().toISOString();
    const normalized = normalizeCharacterRecord({
      id: '',
      createdAt: now,
      updatedAt: now,
      name,
      descriptor,
      type,
      focus,
      tier: legacy.tier ?? 1,
      effort: legacy.effort ?? 1,
      xp: legacy.xp ?? 0,
      mightPool,
      mightMax: mightMax ?? mightPool,
      mightEdge,
      speedPool,
      speedMax: speedMax ?? speedPool,
      speedEdge,
      intellectPool,
      intellectMax: intellectMax ?? intellectPool,
      intellectEdge,
      recoveryRollsUsed: legacy.recoveryRollsUsed ?? 0,
      damageTrack: legacy.damageTrack ?? 'HALE',
      armor: legacy.armor ?? 0,
      skills,
      abilities,
      cyphers,
      artifacts,
      inventory,
    } as LegacyCharacterRow);

    const docData = toCharacterDocument(normalized, now);
    const ref = await db.collection(CHARACTERS_COLLECTION).add(docData);
    return NextResponse.json(toCypherCharacter(ref.id, docData), { status: 201 });
  } catch (error) {
    console.error(describeFirestoreError(error, 'create character'), error);
    return NextResponse.json({ error: 'Failed to create character.' }, { status: 500 });
  }
}
