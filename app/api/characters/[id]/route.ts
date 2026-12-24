import { NextResponse } from 'next/server';
import { CHARACTERS_COLLECTION, describeFirestoreError, getDb } from '@/app/lib/firestore';
import {
  normalizeAbilities,
  normalizeArtifacts,
  normalizeCyphers,
  normalizeInventory,
  normalizeSkills,
  toCharacter,
} from '@/app/lib/characters';

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;

    if (!id) {
      return NextResponse.json({ error: 'Invalid ID' }, { status: 400 });
    }

    const db = getDb();
    const doc = await db.collection(CHARACTERS_COLLECTION).doc(id).get();

    if (!doc.exists) {
      return NextResponse.json({ error: 'Character not found' }, { status: 404 });
    }

    return NextResponse.json(toCharacter(doc.id, doc.data()!));
  } catch (error) {
    console.error(describeFirestoreError(error, 'fetch character'), error);
    return NextResponse.json(
      { error: 'Failed to load character.' },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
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
    return NextResponse.json(
      { error: 'Failed to delete character.' },
      { status: 500 }
    );
  }
}

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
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

    const {
      name,
      descriptor,
      type,
      focus,
      tier,
      effort,
      xp,
      mightPool,
      mightMax,
      mightEdge,
      speedPool,
      speedMax,
      speedEdge,
      intellectPool,
      intellectMax,
      intellectEdge,
      recoveryRollsUsed,
      damageTrack,
      armor,
      skills,
      abilities,
      cyphers,
      artifacts,
      inventory,
    } = body;

    const updates: Record<string, unknown> = {
      updatedAt: new Date().toISOString(),
    };

    const scalarFields = {
      name,
      descriptor,
      type,
      focus,
      tier,
      effort,
      xp,
      mightPool,
      mightMax,
      mightEdge,
      speedPool,
      speedMax,
      speedEdge,
      intellectPool,
      intellectMax,
      intellectEdge,
      recoveryRollsUsed,
      damageTrack,
      armor,
    };

    for (const [key, value] of Object.entries(scalarFields)) {
      if (value !== undefined) {
        updates[key] = value;
      }
    }

    if (skills !== undefined) updates.skills = normalizeSkills(skills);
    if (abilities !== undefined) updates.abilities = normalizeAbilities(abilities);
    if (cyphers !== undefined) updates.cyphers = normalizeCyphers(cyphers);
    if (artifacts !== undefined) updates.artifacts = normalizeArtifacts(artifacts);
    if (inventory !== undefined) updates.inventory = normalizeInventory(inventory);

    await ref.set(updates, { merge: true });
    const updated = await ref.get();

    return NextResponse.json(toCharacter(updated.id, updated.data()!));
  } catch (error) {
    console.error(describeFirestoreError(error, 'update character'), error);
    return NextResponse.json(
      { error: 'Failed to update character.' },
      { status: 500 }
    );
  }
}
