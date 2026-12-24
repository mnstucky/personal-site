import { NextResponse } from 'next/server';
import prisma from '@/app/lib/prisma';
import type { Prisma } from '@/app/generated/prisma/client';
import {
  normalizeCharacterRecord,
  toLegacyDbPayload,
} from '@/app/lib/cypherRules';
import type { CypherCharacter, LegacyCharacterRow } from '@/app/types/cypher';

function is2026Payload(body: unknown): body is CypherCharacter {
  return (
    typeof body === 'object' &&
    body !== null &&
    (body as Partial<CypherCharacter>).schemaVersion === 'og-crd-2026-v1' &&
    typeof (body as Partial<CypherCharacter>).stats === 'object'
  );
}

export async function GET() {
  try {
    const characters = await prisma.character.findMany({
      include: {
        skills: true,
        abilities: true,
        cyphers: true,
        artifacts: true,
        inventory: true,
      },
      orderBy: { id: 'asc' },
    });
    const normalized = characters.map((row) =>
      normalizeCharacterRecord(row as unknown as LegacyCharacterRow)
    );
    return NextResponse.json(normalized);
  } catch (error) {
    console.error('Error fetching characters:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();

    if (is2026Payload(body)) {
      if (!body.name?.trim()) {
        return NextResponse.json({ error: 'Character name is required' }, { status: 400 });
      }
      const now = new Date().toISOString();
      const sheetToStore: CypherCharacter = {
        ...body,
        schemaVersion: 'og-crd-2026-v1',
        meta: {
          createdAt: body.meta?.createdAt || now,
          updatedAt: now,
        },
      };
      const legacy = toLegacyDbPayload(sheetToStore);

      const created = await prisma.character.create({
        data: {
          name: legacy.name,
          descriptor: legacy.descriptor,
          type: legacy.type,
          focus: legacy.focus,
          tier: legacy.tier,
          effort: legacy.effort,
          xp: legacy.xp,
          mightPool: legacy.mightPool,
          mightMax: legacy.mightMax,
          mightEdge: legacy.mightEdge,
          speedPool: legacy.speedPool,
          speedMax: legacy.speedMax,
          speedEdge: legacy.speedEdge,
          intellectPool: legacy.intellectPool,
          intellectMax: legacy.intellectMax,
          intellectEdge: legacy.intellectEdge,
          recoveryRollsUsed: legacy.recoveryRollsUsed,
          damageTrack: legacy.damageTrack,
          armor: legacy.armor,
          schemaVersion: legacy.schemaVersion,
          sheetData: sheetToStore as unknown as Prisma.InputJsonValue,
          skills: { create: legacy.skills },
          abilities: { create: legacy.abilities },
          cyphers: { create: legacy.cyphers },
          artifacts: { create: legacy.artifacts },
          inventory: { create: legacy.inventory },
        },
        include: {
          skills: true,
          abilities: true,
          cyphers: true,
          artifacts: true,
          inventory: true,
        },
      });

      return NextResponse.json(
        normalizeCharacterRecord(created as unknown as LegacyCharacterRow),
        { status: 201 }
      );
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
    } = body;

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

    const character = await prisma.character.create({
      data: {
        name,
        descriptor,
        type,
        focus,
        mightPool,
        mightMax: mightMax ?? mightPool,
        speedPool,
        speedMax: speedMax ?? speedPool,
        intellectPool,
        intellectMax: intellectMax ?? intellectPool,
        mightEdge,
        speedEdge,
        intellectEdge,
        skills: { create: skills },
        abilities: { create: abilities },
        cyphers: { create: cyphers },
        artifacts: { create: artifacts },
      },
      include: {
        skills: true,
        abilities: true,
        cyphers: true,
        artifacts: true,
        inventory: true,
      },
    });

    return NextResponse.json(
      normalizeCharacterRecord(character as unknown as LegacyCharacterRow),
      { status: 201 }
    );
  } catch (error) {
    console.error('Error creating character:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
