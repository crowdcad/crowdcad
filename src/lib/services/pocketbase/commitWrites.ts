import { ServiceError } from '../types';
import { pb } from './client';
import { applyUpdate, isNestedCollection, nestedRecord, pbDocRef } from './docPaths';
import * as nested from './nestedDocs';
import { toPbServiceError } from './utils';

/** One write of a transaction, in the order the transaction made it. */
export type TxWrite =
  | { kind: 'set' | 'update'; col: string; id: string; data: Record<string, unknown> }
  | { kind: 'delete'; col: string; id: string };

/**
 * Saves a transaction's writes in one PocketBase batch request: all of them or none, and nobody sees some
 * without the rest. One at a time, another screen could show part of a change and act on it before the event
 * itself had it.
 */
export async function commitWrites(writes: TxWrite[]): Promise<void> {
  if (!writes.length) return;
  // One write needs no batch.
  if (writes.length === 1) return writeOne(writes[0]);

  const batch = pb.createBatch();
  // Nested documents as this transaction leaves them (null: deleted): each is written whole.
  const docs = new Map<string, Record<string, unknown> | null>();
  let requests = 0;
  for (const w of writes) {
    if (!isNestedCollection(w.col)) {
      const records = batch.collection(w.col);
      if (w.kind === 'delete') records.delete(w.id);
      else if (w.kind === 'update') records.update(w.id, w.data);
      else records.upsert({ ...w.data, id: w.id });
      requests++;
      continue;
    }
    const ref = pbDocRef(w.col, w.id);
    const key = `${w.col}/${w.id}`;
    if (w.kind !== 'set' && !docs.has(key)) {
      const snap = await nested.getNested<Record<string, unknown>>(w.col, w.id);
      docs.set(key, snap.exists ? (snap.data ?? {}) : null);
    }
    const current = docs.get(key);
    if (w.kind === 'delete') {
      // Deleting a document that isn't there is fine, as on Firestore.
      if (current) {
        batch.collection(ref.collection).delete(ref.id);
        requests++;
      }
      docs.set(key, null);
      continue;
    }
    if (w.kind === 'update' && !current) throw new ServiceError('not-found', `No document at ${key}`);
    const data = w.kind === 'update' ? applyUpdate(current!, w.data) : w.data;
    docs.set(key, data);
    batch.collection(ref.collection).upsert({ ...nestedRecord(ref, data), id: ref.id });
    requests++;
  }
  if (!requests) return;

  try {
    await batch.send();
  } catch (err) {
    const status = (err as { status?: number } | null)?.status;
    // Batch requests are off in this PocketBase's settings (scripts/setup-pocketbase.js turns them on): write one
    // by one, the event before the documents that follow from it.
    if (status === 403) {
      for (const w of [...writes].sort((a, b) => Number(isNestedCollection(a.col)) - Number(isNestedCollection(b.col)))) await writeOne(w);
      return;
    }
    throw toPbServiceError(refusedRequest(err) ?? err);
  }
}

/** The request a batch was refused for (PocketBase answers 400 for the whole, with each one's own answer inside). */
function refusedRequest(err: unknown): { status: number; message: string } | null {
  const requests = (err as { response?: { data?: { requests?: Record<string, { response?: { status?: number; message?: string } }> } } } | null)?.response?.data?.requests;
  for (const r of Object.values(requests ?? {})) {
    if (r?.response?.status) return { status: r.response.status, message: r.response.message ?? 'PocketBase refused the change.' };
  }
  return null;
}

async function writeOne(w: TxWrite): Promise<void> {
  if (isNestedCollection(w.col)) {
    if (w.kind === 'delete') return nested.deleteNested(w.col, w.id);
    return w.kind === 'update' ? nested.updateNested(w.col, w.id, w.data) : nested.setNested(w.col, w.id, w.data, false);
  }
  const records = pb.collection(w.col);
  try {
    if (w.kind === 'delete') await records.delete(w.id);
    else if (w.kind === 'update') await records.update(w.id, w.data);
    else {
      try {
        await records.update(w.id, w.data);
      } catch (err) {
        if (toPbServiceError(err).code !== 'not-found') throw err;
        await records.create({ ...w.data, id: w.id });
      }
    }
  } catch (err) {
    throw toPbServiceError(err);
  }
}
