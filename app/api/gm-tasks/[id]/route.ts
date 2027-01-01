import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { requireCypherAuth } from '@/app/lib/apiAuth';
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

    const { id } = await params;
    if (!id) {
      return NextResponse.json({ error: 'Invalid ID' }, { status: 400 });
    }

    const db = getDb();
    const doc = await db.collection(GM_TASKS_COLLECTION).doc(id).get();
    if (!doc.exists) {
      return NextResponse.json({ error: 'GM task not found' }, { status: 404 });
    }

    return NextResponse.json({
      ...(doc.data() as Omit<GmTask, 'id'>),
      id: doc.id,
    });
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

    const { id } = await params;
    if (!id) {
      return NextResponse.json({ error: 'Invalid ID' }, { status: 400 });
    }

    const body = (await request.json()) as Partial<GmTaskPatchBody>;
    const db = getDb();
    const ref = db.collection(GM_TASKS_COLLECTION).doc(id);
    const existing = await ref.get();

    if (!existing.exists) {
      return NextResponse.json({ error: 'GM task not found' }, { status: 404 });
    }

    if (body.action === 'resolve') {
      if (!body.submission || typeof body.submission !== 'object') {
        return NextResponse.json({ error: 'Task submission is required.' }, { status: 400 });
      }
      const resolvedAt = body.submission.resolvedAt || new Date().toISOString();
      await ref.update({
        status: 'resolved',
        submission: { ...body.submission, resolvedAt },
        resolvedAt,
      });
    } else if (body.action === 'cancel') {
      await ref.update({
        status: 'cancelled',
      });
    } else if (body.action === 'add_coop') {
      if (!body.coopAction || typeof body.coopAction !== 'object') {
        return NextResponse.json({ error: 'Co-op action is required.' }, { status: 400 });
      }
      await ref.update({
        coopActions: FieldValue.arrayUnion(body.coopAction),
      });
    } else {
      return NextResponse.json({ error: 'Invalid task action.' }, { status: 400 });
    }

    const updated = await ref.get();
    return NextResponse.json({
      ...(updated.data() as Omit<GmTask, 'id'>),
      id: updated.id,
    });
  } catch (error) {
    console.error(describeFirestoreError(error, 'update GM task'), error);
    return NextResponse.json({ error: 'Failed to update GM task.' }, { status: 500 });
  }
}
