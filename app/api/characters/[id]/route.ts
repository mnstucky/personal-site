import { NextResponse } from 'next/server';
import { requireCypherAuth } from '@/app/lib/apiAuth';
import { CHARACTERS_COLLECTION, describeFirestoreError, getDb } from '@/app/lib/firestore';
import {
  is2026Payload,
  toCharacterDocument,
  toCypherCharacter,
} from '@/app/lib/characters';
import type { LegacyCharacterRow } from '@/app/types/cypher';

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authError = await requireCypherAuth();
    if (authError) return authError;

    const { id } = await params;

    if (!id) {
      return NextResponse.json({ error: 'Invalid ID' }, { status: 400 });
    }

    const db = getDb();
    const doc = await db.collection(CHARACTERS_COLLECTION).doc(id).get();

    if (!doc.exists) {
      return NextResponse.json({ error: 'Character not found' }, { status: 404 });
    }

    return NextResponse.json(toCypherCharacter(doc.id, doc.data()!));
  } catch (error) {
    console.error(describeFirestoreError(error, 'fetch character'), error);
    return NextResponse.json({ error: 'Failed to load character.' }, { status: 500 });
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authError = await requireCypherAuth();
    if (authError) return authError;

    const { id } = await params;

    if (!id) {
      return NextResponse.json({ error: 'Invalid ID' }, { status: 400 });
    }

    const db = getDb();
    const ref = db.collection(CHARACTERS_COLLECTION).doc(id);
    const doc = await ref.get();

    if (!doc.exists) {
      return NextResponse.json({ error: 'Character not found' }, { status: 404 });
    }

    await ref.delete();
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    console.error(describeFirestoreError(error, 'delete character'), error);
    return NextResponse.json({ error: 'Failed to delete character.' }, { status: 500 });
  }
}

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authError = await requireCypherAuth();
    if (authError) return authError;

    const { id } = await params;
    const body = await request.json();

    if (!id) {
      return NextResponse.json({ error: 'Invalid ID' }, { status: 400 });
    }

    const db = getDb();
    const ref = db.collection(CHARACTERS_COLLECTION).doc(id);
    const existing = await ref.get();

    if (!existing.exists) {
      return NextResponse.json({ error: 'Character not found' }, { status: 404 });
    }

    const now = new Date().toISOString();

    if (is2026Payload(body)) {
      const existingData = existing.data()!;
      const docData = toCharacterDocument(
        {
          ...body,
          meta: {
            createdAt:
              body.meta?.createdAt ||
              existingData.meta?.createdAt ||
              existingData.createdAt ||
              now,
            updatedAt: now,
          },
        },
        now
      );

      await ref.set(docData);
      return NextResponse.json(toCypherCharacter(ref.id, docData));
    }

    // Legacy update fallback: merge onto existing document and normalize to 2026 shape.
    const updates: Partial<LegacyCharacterRow> & Record<string, unknown> = {
      updatedAt: now,
    };

    const fields = [
      'name',
      'descriptor',
      'type',
      'focus',
      'tier',
      'effort',
      'xp',
      'mightPool',
      'mightMax',
      'mightEdge',
      'speedPool',
      'speedMax',
      'speedEdge',
      'intellectPool',
      'intellectMax',
      'intellectEdge',
      'recoveryRollsUsed',
      'damageTrack',
      'armor',
      'skills',
      'abilities',
      'cyphers',
      'artifacts',
      'inventory',
    ] as const;

    for (const field of fields) {
      if (body[field] !== undefined) {
        updates[field] = body[field];
      }
    }

    await ref.set(updates, { merge: true });
    const updated = await ref.get();
    return NextResponse.json(toCypherCharacter(updated.id, updated.data()!));
  } catch (error) {
    console.error(describeFirestoreError(error, 'update character'), error);
    return NextResponse.json({ error: 'Failed to update character.' }, { status: 500 });
  }
}
