import { NextResponse } from 'next/server';
import { requireCypherAuth } from '@/app/lib/apiAuth';
import {
  chunkArray,
  isPlainObject,
  mapFirestoreDoc,
  parseJsonBody,
  resolveDocRef,
} from '@/app/lib/apiHelpers';
import { MAX_GM_TASKS_LIMIT } from '@/app/lib/cypherShared';
import { GM_TASKS_COLLECTION, describeFirestoreError, getDb } from '@/app/lib/firestore';
import type { GmTask } from '@/app/types/cypher';

const ALLOWED_OPTIONAL_TASK_FIELDS = [
  'groupId',
  'title',
  'abilityCost',
  'objectArmor',
  'sourceNpcId',
  'sourceNpcName',
  'isConventionalAttack',
  'defenseDamageKind',
  'defenseWoundSeverity',
  'defensePoolStat',
  'defensePoolAmount',
  'defenseSpecialEffect',
  'defenseAutoHit',
  'defenseUnawareNoEase',
  'submission',
  'resolvedAt',
] as const;

function sanitizeTask(raw: unknown, now: string): Omit<GmTask, 'id'> | null {
  if (!isPlainObject(raw)) return null;
  if (typeof raw.assignedPcId !== 'string' || !raw.assignedPcId.trim()) return null;
  if (typeof raw.assignedPcName !== 'string') return null;
  if (typeof raw.taskType !== 'string' || typeof raw.stat !== 'string') return null;
  if (typeof raw.baseDifficulty !== 'number') return null;

  const gmModifiers = Array.isArray(raw.gmModifiers)
    ? raw.gmModifiers.filter(isPlainObject)
    : [];
  const coopActions = Array.isArray(raw.coopActions)
    ? raw.coopActions.filter(isPlainObject)
    : [];

  const task: Record<string, unknown> = {
    assignedPcId: raw.assignedPcId.trim(),
    assignedPcName: raw.assignedPcName,
    description: typeof raw.description === 'string' ? raw.description : '',
    taskType: raw.taskType,
    stat: raw.stat,
    baseDifficulty: raw.baseDifficulty,
    gmModifiers,
    revealTarget: typeof raw.revealTarget === 'boolean' ? raw.revealTarget : false,
    isAreaAttack: typeof raw.isAreaAttack === 'boolean' ? raw.isAreaAttack : false,
    isRetry: typeof raw.isRetry === 'boolean' ? raw.isRetry : false,
    isLuckyShot: typeof raw.isLuckyShot === 'boolean' ? raw.isLuckyShot : false,
    status:
      raw.status === 'pending' ||
      raw.status === 'resolved' ||
      raw.status === 'cancelled'
        ? raw.status
        : 'pending',
    coopActions,
    createdAt: typeof raw.createdAt === 'string' && raw.createdAt ? raw.createdAt : now,
  };

  for (const field of ALLOWED_OPTIONAL_TASK_FIELDS) {
    if (raw[field] !== undefined) {
      task[field] = raw[field];
    }
  }

  return task as Omit<GmTask, 'id'>;
}

export async function GET() {
  try {
    const authError = await requireCypherAuth();
    if (authError) return authError;

    const db = getDb();
    const snapshot = await db
      .collection(GM_TASKS_COLLECTION)
      .orderBy('createdAt', 'desc')
      .limit(MAX_GM_TASKS_LIMIT)
      .get();

    const tasks = snapshot.docs.map((doc) =>
      mapFirestoreDoc<GmTask>(doc.id, doc.data())
    );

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

    const parsed = await parseJsonBody<unknown>(request);
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;
    const db = getDb();
    const collection = db.collection(GM_TASKS_COLLECTION);
    const now = new Date().toISOString();

    if (isPlainObject(body) && Array.isArray(body.tasks)) {
      const prepared: Array<{ ref: FirebaseFirestore.DocumentReference; data: Omit<GmTask, 'id'> }> = [];
      const saved: GmTask[] = [];

      for (const raw of body.tasks) {
        const docData = sanitizeTask(raw, now);
        if (!docData) {
          return NextResponse.json({ error: 'Invalid GM task.' }, { status: 400 });
        }
        const ref = resolveDocRef(collection, isPlainObject(raw) ? raw.id : undefined);
        prepared.push({ ref, data: docData });
        saved.push({ ...docData, id: ref.id });
      }

      for (const chunk of chunkArray(prepared)) {
        const batch = db.batch();
        for (const { ref, data } of chunk) {
          batch.set(ref, data);
        }
        await batch.commit();
      }
      return NextResponse.json(saved, { status: 201 });
    }

    const docData = sanitizeTask(body, now);
    if (!docData) {
      return NextResponse.json({ error: 'Invalid GM task.' }, { status: 400 });
    }

    const ref = resolveDocRef(collection, isPlainObject(body) ? body.id : undefined);
    await ref.set(docData);

    return NextResponse.json({ ...docData, id: ref.id }, { status: 201 });
  } catch (error) {
    console.error(describeFirestoreError(error, 'create GM task'), error);
    return NextResponse.json({ error: 'Failed to create GM task.' }, { status: 500 });
  }
}
