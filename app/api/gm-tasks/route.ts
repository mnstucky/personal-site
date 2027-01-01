import { NextResponse } from 'next/server';
import { requireCypherAuth } from '@/app/lib/apiAuth';
import { GM_TASKS_COLLECTION, describeFirestoreError, getDb } from '@/app/lib/firestore';
import type { GmTask } from '@/app/types/cypher';

const MAX_TASKS_LIMIT = 60;

function sanitizeTask(raw: Partial<GmTask>, now: string): Omit<GmTask, 'id'> | null {
  if (!raw || typeof raw !== 'object') return null;
  if (typeof raw.assignedPcId !== 'string' || !raw.assignedPcId.trim()) return null;
  if (typeof raw.assignedPcName !== 'string') return null;
  if (typeof raw.taskType !== 'string' || typeof raw.stat !== 'string') return null;
  if (typeof raw.baseDifficulty !== 'number') return null;

  const { id: _ignoredId, ...rest } = raw;
  void _ignoredId;

  return {
    ...rest,
    assignedPcId: raw.assignedPcId.trim(),
    assignedPcName: raw.assignedPcName,
    description: typeof raw.description === 'string' ? raw.description : '',
    taskType: raw.taskType,
    stat: raw.stat,
    baseDifficulty: raw.baseDifficulty,
    gmModifiers: Array.isArray(raw.gmModifiers) ? raw.gmModifiers : [],
    revealTarget: raw.revealTarget ?? false,
    isAreaAttack: raw.isAreaAttack ?? false,
    isRetry: raw.isRetry ?? false,
    isLuckyShot: raw.isLuckyShot ?? false,
    status: raw.status ?? 'pending',
    coopActions: Array.isArray(raw.coopActions) ? raw.coopActions : [],
    createdAt: raw.createdAt || now,
  };
}

export async function GET() {
  try {
    const authError = await requireCypherAuth();
    if (authError) return authError;

    const db = getDb();
    const snapshot = await db
      .collection(GM_TASKS_COLLECTION)
      .orderBy('createdAt', 'desc')
      .limit(MAX_TASKS_LIMIT)
      .get();

    const tasks: GmTask[] = snapshot.docs.map((doc) => ({
      ...(doc.data() as Omit<GmTask, 'id'>),
      id: doc.id,
    }));

    return NextResponse.json(tasks);
  } catch (error) {
    console.error(describeFirestoreError(error, 'fetch GM tasks'), error);
    return NextResponse.json({ error: 'Failed to load GM tasks.' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const authError = await requireCypherAuth();
    if (authError) return authError;

    const body = await request.json();
    const db = getDb();
    const collection = db.collection(GM_TASKS_COLLECTION);
    const now = new Date().toISOString();

    if (body && Array.isArray(body.tasks)) {
      const rawTasks = body.tasks as Partial<GmTask>[];
      const batch = db.batch();
      const saved: GmTask[] = [];

      for (const raw of rawTasks) {
        const docData = sanitizeTask(raw, now);
        if (!docData) {
          return NextResponse.json({ error: 'Invalid GM task.' }, { status: 400 });
        }
        const ref =
          typeof raw.id === 'string' && raw.id.trim()
            ? collection.doc(raw.id.trim())
            : collection.doc();
        batch.set(ref, docData);
        saved.push({ ...docData, id: ref.id });
      }

      if (saved.length > 0) {
        await batch.commit();
      }
      return NextResponse.json(saved, { status: 201 });
    }

    const raw = body as Partial<GmTask>;
    const docData = sanitizeTask(raw, now);
    if (!docData) {
      return NextResponse.json({ error: 'Invalid GM task.' }, { status: 400 });
    }

    const ref =
      typeof raw.id === 'string' && raw.id.trim()
        ? collection.doc(raw.id.trim())
        : collection.doc();
    await ref.set(docData);

    return NextResponse.json({ ...docData, id: ref.id }, { status: 201 });
  } catch (error) {
    console.error(describeFirestoreError(error, 'create GM task'), error);
    return NextResponse.json({ error: 'Failed to create GM task.' }, { status: 500 });
  }
}
