import { NextResponse } from 'next/server';
import { requireCypherAuth } from '@/app/lib/apiAuth';
import {
  getValidatedIdParam,
  isPlainObject,
  mapFirestoreDoc,
  parseJsonBody,
} from '@/app/lib/apiHelpers';
import { NPCS_COLLECTION, describeFirestoreError, getDb } from '@/app/lib/firestore';
import type { NpcTarget } from '@/app/types/cypher';

function applyAllowedNpcUpdates(
  existing: Omit<NpcTarget, 'id'>,
  body: Record<string, unknown>,
  now: string
): Omit<NpcTarget, 'id'> {
  return {
    name:
      typeof body.name === 'string' && body.name.trim()
        ? body.name.trim()
        : existing.name,
    kind:
      body.kind === 'npc' || body.kind === 'object' ? body.kind : existing.kind,
    level: typeof body.level === 'number' ? body.level : existing.level,
    maxHealth:
      typeof body.maxHealth === 'number' ? body.maxHealth : existing.maxHealth,
    currentHealth:
      typeof body.currentHealth === 'number'
        ? body.currentHealth
        : existing.currentHealth,
    armor: typeof body.armor === 'number' ? body.armor : existing.armor,
    revealTarget:
      typeof body.revealTarget === 'boolean'
        ? body.revealTarget
        : existing.revealTarget,
    guarding:
      typeof body.guarding === 'boolean' ? body.guarding : existing.guarding,
    hidden: typeof body.hidden === 'boolean' ? body.hidden : existing.hidden,
    notes: typeof body.notes === 'string' ? body.notes : existing.notes,
    createdAt:
      existing.createdAt ||
      (typeof body.createdAt === 'string' && body.createdAt ? body.createdAt : now),
    updatedAt: now,
  };
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authError = await requireCypherAuth();
    if (authError) return authError;

    const idResult = await getValidatedIdParam(params);
    if (!idResult.ok) return idResult.response;

    const db = getDb();
    const doc = await db.collection(NPCS_COLLECTION).doc(idResult.id).get();
    if (!doc.exists) {
      return NextResponse.json({ error: 'NPC not found.' }, { status: 404 });
    }

    return NextResponse.json(mapFirestoreDoc<NpcTarget>(doc.id, doc.data()!));
  } catch (error) {
    console.error(describeFirestoreError(error, 'fetch NPC'), error);
    return NextResponse.json({ error: 'Failed to load NPC.' }, { status: 500 });
  }
}

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authError = await requireCypherAuth();
    if (authError) return authError;

    const idResult = await getValidatedIdParam(params);
    if (!idResult.ok) return idResult.response;

    const parsed = await parseJsonBody<unknown>(request);
    if (!parsed.ok) return parsed.response;
    if (!isPlainObject(parsed.data)) {
      return NextResponse.json({ error: 'Invalid NPC payload.' }, { status: 400 });
    }

    const db = getDb();
    const ref = db.collection(NPCS_COLLECTION).doc(idResult.id);
    const existing = await ref.get();

    if (!existing.exists) {
      return NextResponse.json({ error: 'NPC not found.' }, { status: 404 });
    }

    const existingData = existing.data() as Omit<NpcTarget, 'id'>;
    const now = new Date().toISOString();
    const updated = applyAllowedNpcUpdates(existingData, parsed.data, now);

    await ref.set(updated);
    return NextResponse.json({ ...updated, id: ref.id });
  } catch (error) {
    console.error(describeFirestoreError(error, 'update NPC'), error);
    return NextResponse.json({ error: 'Failed to update NPC.' }, { status: 500 });
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authError = await requireCypherAuth();
    if (authError) return authError;

    const idResult = await getValidatedIdParam(params);
    if (!idResult.ok) return idResult.response;

    const db = getDb();
    const ref = db.collection(NPCS_COLLECTION).doc(idResult.id);
    const existing = await ref.get();

    if (!existing.exists) {
      return NextResponse.json({ error: 'NPC not found.' }, { status: 404 });
    }

    await ref.delete();
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    console.error(describeFirestoreError(error, 'delete NPC'), error);
    return NextResponse.json({ error: 'Failed to delete NPC.' }, { status: 500 });
  }
}
