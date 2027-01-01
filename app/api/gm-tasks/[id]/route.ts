import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { requireCypherAuth } from '@/app/lib/apiAuth';
import {
  getValidatedIdParam,
  isPlainObject,
  mapFirestoreDoc,
  parseJsonBody,
} from '@/app/lib/apiHelpers';
import { GM_TASKS_COLLECTION, describeFirestoreError, getDb } from '@/app/lib/firestore';
import type { CoopAction, GmTask, GmTaskSubmission } from '@/app/types/cypher';

type GmTaskPatchBody =
  | { action: 'resolve'; submission: GmTaskSubmission }
  | { action: 'cancel' }
  | { action: 'add_coop'; coopAction: CoopAction };

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authError = await requireCypherAuth();
    if (authError) return authError;

    const idResult = await getValidatedIdParam(params);
    if (!idResult.ok) return idResult.response;

    const db = getDb();
    const doc = await db.collection(GM_TASKS_COLLECTION).doc(idResult.id).get();
    if (!doc.exists) {
      return NextResponse.json({ error: 'GM task not found.' }, { status: 404 });
    }

    return NextResponse.json(mapFirestoreDoc<GmTask>(doc.id, doc.data()!));
  } catch (error) {
    console.error(describeFirestoreError(error, 'fetch GM task'), error);
    return NextResponse.json({ error: 'Failed to load GM task.' }, { status: 500 });
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authError = await requireCypherAuth();
    if (authError) return authError;

    const idResult = await getValidatedIdParam(params);
    if (!idResult.ok) return idResult.response;

    const parsed = await parseJsonBody<Partial<GmTaskPatchBody>>(request);
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;
    if (!isPlainObject(body)) {
      return NextResponse.json({ error: 'Invalid task action payload.' }, { status: 400 });
    }

    const db = getDb();
    const ref = db.collection(GM_TASKS_COLLECTION).doc(idResult.id);
    const existing = await ref.get();

    if (!existing.exists) {
      return NextResponse.json({ error: 'GM task not found.' }, { status: 404 });
    }

    const currentStatus = (existing.data() as Partial<GmTask> | undefined)?.status;
    if (currentStatus !== 'pending') {
      return NextResponse.json(
        { error: `Cannot modify a ${currentStatus ?? 'closed'} GM task.` },
        { status: 409 }
      );
    }

    if (body.action === 'resolve') {
      if (!isPlainObject(body.submission)) {
        return NextResponse.json({ error: 'Task submission is required.' }, { status: 400 });
      }
      const submission = body.submission as unknown as GmTaskSubmission;
      const resolvedAt =
        typeof submission.resolvedAt === 'string' && submission.resolvedAt
          ? submission.resolvedAt
          : new Date().toISOString();
      await ref.update({
        status: 'resolved',
        submission: { ...submission, resolvedAt },
        resolvedAt,
      });
    } else if (body.action === 'cancel') {
      await ref.update({
        status: 'cancelled',
      });
    } else if (body.action === 'add_coop') {
      if (!isPlainObject(body.coopAction)) {
        return NextResponse.json({ error: 'Co-op action is required.' }, { status: 400 });
      }
      await ref.update({
        coopActions: FieldValue.arrayUnion(body.coopAction),
      });
    } else {
      return NextResponse.json({ error: 'Invalid task action.' }, { status: 400 });
    }

    const updated = await ref.get();
    return NextResponse.json(mapFirestoreDoc<GmTask>(updated.id, updated.data()!));
  } catch (error) {
    console.error(describeFirestoreError(error, 'update GM task'), error);
    return NextResponse.json({ error: 'Failed to update GM task.' }, { status: 500 });
  }
}
