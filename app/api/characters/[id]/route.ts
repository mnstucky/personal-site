import { NextResponse } from 'next/server';
import prisma from '@/app/lib/prisma';

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const characterId = parseInt(id);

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

    return NextResponse.json(character);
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
    const characterId = parseInt(id);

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
    const characterId = parseInt(id);
    const body = await request.json();

    if (isNaN(characterId)) {
      return NextResponse.json({ error: 'Invalid ID' }, { status: 400 });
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
    } = body;

    // Use a transaction to handle deletes and updates for related entities if provided
    const character = await prisma.$transaction(async (tx) => {
      // Basic update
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

      // Update skills if provided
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

      // Update abilities if provided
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

      // Update cyphers if provided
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

      // Update artifacts if provided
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

    return NextResponse.json(character);
  } catch (error) {
    console.error('Error updating character:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
