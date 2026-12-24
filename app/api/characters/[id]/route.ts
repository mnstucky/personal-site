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

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const characterId = parseInt(id, 10);

    if (isNaN(characterId)) {
      return NextResponse.json({ error: 'Invalid ID' }, { status: 400 });
    }

    const character = await prisma.character.findUnique({
      where: { id: characterId },
      include: {
        skills: true,
        abilities: true,
        cyphers: true,
        artifacts: true,
        inventory: true,
      },
    });

    if (!character) {
      return NextResponse.json({ error: 'Character not found' }, { status: 404 });
    }

    return NextResponse.json(
      normalizeCharacterRecord(character as unknown as LegacyCharacterRow)
    );
  } catch (error) {
    console.error('Error fetching character:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const characterId = parseInt(id, 10);

    if (isNaN(characterId)) {
      return NextResponse.json({ error: 'Invalid ID' }, { status: 400 });
    }

    await prisma.character.delete({
      where: { id: characterId },
    });

    return new NextResponse(null, { status: 204 });
  } catch (error) {
    console.error('Error deleting character:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const characterId = parseInt(id, 10);
    const body = await request.json();

    if (isNaN(characterId)) {
      return NextResponse.json({ error: 'Invalid ID' }, { status: 400 });
    }

    if (is2026Payload(body)) {
      const now = new Date().toISOString();
      const sheetToStore: CypherCharacter = {
        ...body,
        id: String(characterId),
        schemaVersion: 'og-crd-2026-v1',
        meta: {
          createdAt: body.meta?.createdAt || now,
          updatedAt: now,
        },
      };
      const legacy = toLegacyDbPayload(sheetToStore);

      const updated = await prisma.$transaction(async (tx) => {
        await tx.character.update({
          where: { id: characterId },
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
          },
        });

        await tx.skill.deleteMany({ where: { characterId } });
        if (legacy.skills.length > 0) {
          await tx.skill.createMany({
            data: legacy.skills.map((s) => ({ ...s, characterId })),
          });
        }

        await tx.ability.deleteMany({ where: { characterId } });
        if (legacy.abilities.length > 0) {
          await tx.ability.createMany({
            data: legacy.abilities.map((a) => ({ ...a, characterId })),
          });
        }

        await tx.cypher.deleteMany({ where: { characterId } });
        if (legacy.cyphers.length > 0) {
          await tx.cypher.createMany({
            data: legacy.cyphers.map((c) => ({ ...c, characterId })),
          });
        }

        await tx.artifact.deleteMany({ where: { characterId } });
        if (legacy.artifacts.length > 0) {
          await tx.artifact.createMany({
            data: legacy.artifacts.map((art) => ({ ...art, characterId })),
          });
        }

        await tx.item.deleteMany({ where: { characterId } });
        if (legacy.inventory.length > 0) {
          await tx.item.createMany({
            data: legacy.inventory.map((g) => ({ ...g, characterId })),
          });
        }

        return tx.character.findUnique({
          where: { id: characterId },
          include: {
            skills: true,
            abilities: true,
            cyphers: true,
            artifacts: true,
            inventory: true,
          },
        });
      });

      if (!updated) {
        return NextResponse.json({ error: 'Character not found' }, { status: 404 });
      }

      return NextResponse.json(
        normalizeCharacterRecord(updated as unknown as LegacyCharacterRow)
      );
    }

    // Legacy update fallback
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
    } = body;

    const character = await prisma.$transaction(async (tx) => {
      await tx.character.update({
        where: { id: characterId },
        data: {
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
        },
      });

      if (skills) {
        await tx.skill.deleteMany({ where: { characterId } });
        if (skills.length > 0) {
          await tx.skill.createMany({
            data: skills.map((s: { name: string; level: 'TRAINED' | 'SPECIALIZED' }) => ({
              name: s.name,
              level: s.level,
              characterId,
            })),
          });
        }
      }

      if (abilities) {
        await tx.ability.deleteMany({ where: { characterId } });
        if (abilities.length > 0) {
          await tx.ability.createMany({
            data: abilities.map((a: { name: string; description?: string; cost: number; statType?: 'MIGHT' | 'SPEED' | 'INTELLECT' }) => ({
              name: a.name,
              description: a.description,
              cost: a.cost,
              statType: a.statType,
              characterId,
            })),
          });
        }
      }

      if (cyphers) {
        await tx.cypher.deleteMany({ where: { characterId } });
        if (cyphers.length > 0) {
          await tx.cypher.createMany({
            data: cyphers.map((c: { name: string; level?: number; effect?: string }) => ({
              name: c.name,
              level: c.level,
              effect: c.effect,
              characterId,
            })),
          });
        }
      }

      if (artifacts) {
        await tx.artifact.deleteMany({ where: { characterId } });
        if (artifacts.length > 0) {
          await tx.artifact.createMany({
            data: artifacts.map((art: { name: string; level?: number; effect?: string; depletion?: string }) => ({
              name: art.name,
              level: art.level,
              effect: art.effect,
              depletion: art.depletion,
              characterId,
            })),
          });
        }
      }

      return await tx.character.findUnique({
        where: { id: characterId },
        include: {
          skills: true,
          abilities: true,
          cyphers: true,
          artifacts: true,
          inventory: true,
        },
      });
    });

    if (!character) {
      return NextResponse.json({ error: 'Character not found' }, { status: 404 });
    }

    return NextResponse.json(
      normalizeCharacterRecord(character as unknown as LegacyCharacterRow)
    );
  } catch (error) {
    console.error('Error updating character:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
