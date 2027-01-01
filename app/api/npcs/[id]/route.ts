import { NextResponse } from 'next/server';
import { requireCypherAuth } from '@/app/lib/apiAuth';
import { NPCS_COLLECTION, describeFirestoreError, getDb } from '@/app/lib/firestore';
import type { NpcTarget } from '@/app/types/cypher';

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
    const doc = await db.collection(NPCS_COLLECTION).doc(id).get();
    if (!doc.exists) {
      return NextResponse.json({ error: 'NPC not found' }, { status: 404 });
    }

    return NextResponse.json({
      ...(doc.data() as Omit<NpcTarget, 'id'>),
      id: doc.id,
    });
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

    const { id } = await params;
    if (!id) {
      return NextResponse.json({ error: 'Invalid ID' }, { status: 400 });
    }

    const body = (await request.json()) as Partial<NpcTarget>;
    const db = getDb();
    const ref = db.collection(NPCS_COLLECTION).doc(id);
    const existing = await ref.get();

    if (!existing.exists) {
      return NextResponse.json({ error: 'NPC not found' }, { status: 404 });
    }

    const existingData = existing.data() as Omit<NpcTarget, 'id'>;
    const now = new Date().toISOString();
    const { id: _ignoredId, ...rest } = body;
    void _ignoredId;

    const updated: Omit<NpcTarget, 'id'> = {
      ...existingData,
      ...rest,
      createdAt: existingData.createdAt || body.createdAt || now,
      updatedAt: now,
    };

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

    const { id } = await params;
    if (!id) {
      return NextResponse.json({ error: 'Invalid ID' }, { status: 400 });
    }

    const db = getDb();
    const ref = db.collection(NPCS_COLLECTION).doc(id);
    const existing = await ref.get();

    if (!existing.exists) {
      return NextResponse.json({ error: 'NPC not found' }, { status: 404 });
    }

    await ref.delete();
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    console.error(describeFirestoreError(error, 'delete NPC'), error);
    return NextResponse.json({ error: 'Failed to delete NPC.' }, { status: 500 });
  }
}
