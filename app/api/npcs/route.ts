import { NextResponse } from 'next/server';
import { requireCypherAuth } from '@/app/lib/apiAuth';
import { NPCS_COLLECTION, describeFirestoreError, getDb } from '@/app/lib/firestore';
import type { NpcTarget } from '@/app/types/cypher';

export async function GET() {
  try {
    const authError = await requireCypherAuth();
    if (authError) return authError;

    const db = getDb();
    const snapshot = await db.collection(NPCS_COLLECTION).get();
    const npcs: NpcTarget[] = snapshot.docs.map((doc) => ({
      ...(doc.data() as Omit<NpcTarget, 'id'>),
      id: doc.id,
    }));
    npcs.sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''));
    return NextResponse.json(npcs);
  } catch (error) {
    console.error(describeFirestoreError(error, 'fetch NPCs'), error);
    return NextResponse.json({ error: 'Failed to load NPCs.' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const authError = await requireCypherAuth();
    if (authError) return authError;

    const body = (await request.json()) as Partial<NpcTarget>;
    if (!body?.name?.trim()) {
      return NextResponse.json({ error: 'NPC name is required.' }, { status: 400 });
    }

    const now = new Date().toISOString();
    const level = typeof body.level === 'number' ? body.level : 1;
    const maxHealth = typeof body.maxHealth === 'number' ? body.maxHealth : level * 3;
    const currentHealth =
      typeof body.currentHealth === 'number' ? body.currentHealth : maxHealth;

    const docData: Omit<NpcTarget, 'id'> = {
      name: body.name.trim(),
      kind: body.kind === 'object' ? 'object' : 'npc',
      level,
      maxHealth,
      currentHealth,
      armor: typeof body.armor === 'number' ? body.armor : 0,
      revealTarget: body.revealTarget ?? false,
      guarding: body.guarding ?? false,
      hidden: body.hidden ?? false,
      notes: body.notes ?? '',
      createdAt: body.createdAt || now,
      updatedAt: now,
    };

    const db = getDb();
    const ref =
      typeof body.id === 'string' && body.id.trim()
        ? db.collection(NPCS_COLLECTION).doc(body.id.trim())
        : db.collection(NPCS_COLLECTION).doc();
    await ref.set(docData);

    return NextResponse.json({ ...docData, id: ref.id }, { status: 201 });
  } catch (error) {
    console.error(describeFirestoreError(error, 'create NPC'), error);
    return NextResponse.json({ error: 'Failed to create NPC.' }, { status: 500 });
  }
}
