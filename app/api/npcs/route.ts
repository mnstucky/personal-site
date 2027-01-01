import { NextResponse } from 'next/server';
import { requireCypherAuth } from '@/app/lib/apiAuth';
import {
  isPlainObject,
  mapFirestoreDoc,
  parseJsonBody,
  resolveDocRef,
} from '@/app/lib/apiHelpers';
import { NPCS_COLLECTION, describeFirestoreError, getDb } from '@/app/lib/firestore';
import type { NpcTarget } from '@/app/types/cypher';

export async function GET() {
  try {
    const authError = await requireCypherAuth();
    if (authError) return authError;

    const db = getDb();
    const snapshot = await db.collection(NPCS_COLLECTION).get();
    const npcs = snapshot.docs.map((doc) =>
      mapFirestoreDoc<NpcTarget>(doc.id, doc.data())
    );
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

    const parsed = await parseJsonBody<Partial<NpcTarget>>(request);
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;
    if (!isPlainObject(body) || typeof body.name !== 'string' || !body.name.trim()) {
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
      revealTarget: typeof body.revealTarget === 'boolean' ? body.revealTarget : false,
      guarding: typeof body.guarding === 'boolean' ? body.guarding : false,
      hidden: typeof body.hidden === 'boolean' ? body.hidden : false,
      notes: typeof body.notes === 'string' ? body.notes : '',
      createdAt: typeof body.createdAt === 'string' && body.createdAt ? body.createdAt : now,
      updatedAt: now,
    };

    const db = getDb();
    const ref = resolveDocRef(db.collection(NPCS_COLLECTION), body.id);
    await ref.set(docData);

    return NextResponse.json({ ...docData, id: ref.id }, { status: 201 });
  } catch (error) {
    console.error(describeFirestoreError(error, 'create NPC'), error);
    return NextResponse.json({ error: 'Failed to create NPC.' }, { status: 500 });
  }
}
