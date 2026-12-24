import { NextResponse } from 'next/server';
import { CHARACTERS_COLLECTION, describeFirestoreError, getDb } from '@/app/lib/firestore';
import {
  normalizeAbilities,
  normalizeArtifacts,
  normalizeCyphers,
  normalizeInventory,
  normalizeSkills,
  toCharacter,
  type CharacterDoc,
} from '@/app/lib/characters';
import { DamageTrack } from '@/app/types/cypher';

export async function GET() {
  try {
    const db = getDb();
    const snapshot = await db.collection(CHARACTERS_COLLECTION).get();
    const characters = snapshot.docs.map((doc) => toCharacter(doc.id, doc.data()));
    return NextResponse.json(characters);
  } catch (error) {
    console.error(describeFirestoreError(error, 'fetch characters'), error);
    return NextResponse.json(
      { error: 'Failed to load characters.' },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const {
      name,
      descriptor,
      type,
      focus,
      tier = 1,
      effort = 1,
      xp = 0,
      mightPool,
      mightMax,
      speedPool,
      speedMax,
      intellectPool,
      intellectMax,
      mightEdge = 0,
      speedEdge = 0,
      intellectEdge = 0,
      recoveryRollsUsed = 0,
      damageTrack = DamageTrack.HALE,
      armor = 0,
      skills = [],
      abilities = [],
      cyphers = [],
      artifacts = [],
      inventory = [],
    } = body;

    // Basic validation
    if (!name || !descriptor || !type || !focus) {
      return NextResponse.json({ error: 'Missing identity fields' }, { status: 400 });
    }

    if (
      mightPool === undefined ||
      speedPool === undefined ||
      intellectPool === undefined
    ) {
      return NextResponse.json({ error: 'Missing stat pools' }, { status: 400 });
    }

    const now = new Date().toISOString();
    const docData: CharacterDoc = {
      createdAt: now,
      updatedAt: now,
      name,
      descriptor,
      type,
      focus,
      tier,
      effort,
      xp,
      mightPool,
      mightMax: mightMax ?? mightPool,
      mightEdge,
      speedPool,
      speedMax: speedMax ?? speedPool,
      speedEdge,
      intellectPool,
      intellectMax: intellectMax ?? intellectPool,
      intellectEdge,
      recoveryRollsUsed,
      damageTrack,
      armor,
      skills: normalizeSkills(skills),
      abilities: normalizeAbilities(abilities),
      cyphers: normalizeCyphers(cyphers),
      artifacts: normalizeArtifacts(artifacts),
      inventory: normalizeInventory(inventory),
    };

    const db = getDb();
    const ref = await db.collection(CHARACTERS_COLLECTION).add(docData);
    return NextResponse.json({ id: ref.id, ...docData }, { status: 201 });
  } catch (error) {
    console.error(describeFirestoreError(error, 'create character'), error);
    return NextResponse.json(
      { error: 'Failed to create character.' },
      { status: 500 }
    );
  }
}
