import { NextResponse } from 'next/server';
import prisma from '@/app/lib/prisma';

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
    });
    return NextResponse.json(characters);
  } catch (error) {
    console.error('Error fetching characters:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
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
        skills: {
          create: skills,
        },
        abilities: {
          create: abilities,
        },
        cyphers: {
          create: cyphers,
        },
        artifacts: {
          create: artifacts,
        },
      },
      include: {
        skills: true,
        abilities: true,
        cyphers: true,
        artifacts: true,
      },
    });

    return NextResponse.json(character, { status: 201 });
  } catch (error) {
    console.error('Error creating character:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
