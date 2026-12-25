import { ClientResponseError } from 'pocketbase';
import { pb } from './client';
import type { IDbService } from '../IDbService';
import type { DocSnapshot, QueryConstraint, TransactionContext, Unsubscribe } from '../types';
import { isArrayUnion, isArrayRemove, ServiceError } from '../types';
import { toPbServiceError } from './utils';
import { applyUpdate, isNestedCollection, mergeDeep, MISSING_VERSION, versionOf } from './docPaths';
import * as nested from './nestedDocs';
import { commitWrites, type TxWrite } from './commitWrites';
import { subscribeLive } from './live';
import { isConnectionError } from '@/lib/offline/connection';
import { randomId } from '@/lib/utils';

function toSnapshot<T>(record: Record<string, unknown>): DocSnapshot<T> {
  return { id: record.id as string, exists: true, data: record as T };
}

/** Build a PocketBase filter string from QueryConstraints using pb.filter() for safe value escaping. */
function buildFilter(constraints: QueryConstraint[]): string {
  if (!constraints.length) return '';
  return constraints
    .map((c) => {
      if (c.op === '==') return pb.filter(`${c.field} = {:val}`, { val: c.value });
      if (c.op === '!=') return pb.filter(`${c.field} != {:val}`, { val: c.value });
      if (c.op === '>=') return pb.filter(`${c.field} >= {:val}`, { val: c.value });
      if (c.op === 'array-contains') return pb.filter(`${c.field} ~ {:val}`, { val: c.value });
      return '';
    })
    .filter(Boolean)
    .join(' && ');
}

/** Each transaction in this page waits for the one before it. */
let txQueue: Promise<void> = Promise.resolve();
const noop = () => undefined;
// Several dispatchers saving a big event at once can each be refused many times over before their turn.
const MAX_ATTEMPTS = 40;

/** A document as read, to tell later whether it changed: by its version where PocketBase keeps one, else by its text. */
interface Seen {
  print: string;
  version: string | undefined;
}
const MISSING: Seen = { print: 'missing', version: MISSING_VERSION };

async function readForTx<U>(col: string, id: string): Promise<Seen & { snap: DocSnapshot<U> }> {
  if (isNestedCollection(col)) {
    const { snap, version } = await nested.getNestedForTx<U>(col, id);
    return { snap, ...(snap.exists ? { print: JSON.stringify(snap.data), version } : MISSING) };
  }
  const record = (await pb.collection(col).getOne(id)) as unknown as Record<string, unknown>;
  return { snap: toSnapshot<U>(record), print: JSON.stringify(record), version: versionOf(record) };
}

async function seenNow(col: string, id: string): Promise<Seen> {
  try {
    return await readForTx(col, id);
  } catch (err) {
    if (toPbServiceError(err).code === 'not-found') return MISSING;
    throw err;
  }
}

const splitKey = (key: string): [col: string, id: string] => [key.slice(0, key.lastIndexOf('/')), key.slice(key.lastIndexOf('/') + 1)];

/** Whether any of these documents differs from how it was seen. */
async function anyChanged(docs: [key: string, seen: string][], what: 'print' | 'version'): Promise<boolean> {
  const now = await Promise.all(docs.map(([key]) => seenNow(...splitKey(key))));
  return docs.some(([, seen], i) => now[i][what] !== seen);
}

const toCode = (err: unknown) => (err as { code?: unknown } | null)?.code;

async function attemptTransaction<T>(fn: (tx: TransactionContext) => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    const seen = new Map<string, Seen>();
    const writes: TxWrite[] = [];

    const ctx: TransactionContext = {
      async get<U>(col: string, id: string): Promise<DocSnapshot<U>> {
        const key = `${col}/${id}`;
        try {
          const { snap, print, version } = await readForTx<U>(col, id);
          if (!seen.has(key)) seen.set(key, { print, version });
          return snap;
        } catch (err) {
          if (!seen.has(key) && toPbServiceError(err).code === 'not-found') seen.set(key, MISSING);
          throw err;
        }
      },
      set: (col, id, data) => void writes.push({ kind: 'set', col, id, data: data as Record<string, unknown> }),
      update: (col, id, data) => void writes.push({ kind: 'update', col, id, data: data as Record<string, unknown> }),
      delete: (col, id) => void writes.push({ kind: 'delete', col, id }),
    };

    const result = await fn(ctx);
    if (!writes.length) return result;
    const written = new Set(writes.map((w) => `${w.col}/${w.id}`));
    const versions = new Map([...seen].flatMap(([key, d]) => (written.has(key) && d.version !== undefined ? [[key, d.version] as const] : [])));
    // PocketBase itself checks the versions as it saves. What it can't check is compared here first: documents only
    // read, new ones, and all of them on a server whose setup script hasn't been run since versions were added.
    const unchecked = [...seen].filter(([key]) => (versions.get(key) ?? MISSING_VERSION) === MISSING_VERSION);
    let changed = await anyChanged(unchecked.map(([key, d]) => [key, d.print]), 'print');
    if (!changed) {
      try {
        await commitWrites(writes, versions);
        return result;
      } catch (err) {
        // A refused save reads as "not found", whether the version is old or the document is gone or closed to us.
        if (toCode(err) !== 'not-found' || !(await anyChanged([...versions], 'version'))) throw err;
        changed = true;
      }
    }
    if (attempt >= MAX_ATTEMPTS) throw new ServiceError('aborted', 'The documents kept changing; the transaction gave up.');
    await new Promise((r) => setTimeout(r, Math.min(20 * attempt, 200) * Math.random() + Math.random() * 50));
  }
}

export class PocketbaseDbService implements IDbService {
  async getDocument<T>(col: string, id: string): Promise<DocSnapshot<T>> {
    if (isNestedCollection(col)) return nested.getNested<T>(col, id);
    try {
      const record = await pb.collection(col).getOne(id);
      return toSnapshot<T>(record as unknown as Record<string, unknown>);
    } catch (err) {
      const sErr = toPbServiceError(err);
      if (sErr.code === 'not-found') return { id, exists: false, data: null };
      throw sErr;
    }
  }

  async getCollection<T>(col: string): Promise<DocSnapshot<T>[]> {
    if (isNestedCollection(col)) return nested.queryNested<T>(col, []);
    try {
      const records = await pb.collection(col).getFullList();
      return records.map((r: unknown) => toSnapshot<T>(r as unknown as Record<string, unknown>));
    } catch (err) {
      throw toPbServiceError(err);
    }
  }

  async queryCollection<T>(col: string, constraints: QueryConstraint[]): Promise<DocSnapshot<T>[]> {
    if (isNestedCollection(col)) return nested.queryNested<T>(col, constraints);
    try {
      const filter = buildFilter(constraints);
      const records = await pb.collection(col).getFullList({ filter: filter || undefined });
      return records.map((r: unknown) => toSnapshot<T>(r as unknown as Record<string, unknown>));
    } catch (err) {
      throw toPbServiceError(err);
    }
  }

  async addDocument<T>(col: string, data: T): Promise<string> {
    if (isNestedCollection(col)) {
      const id = randomId().replace(/-/g, '').slice(0, 20);
      await nested.setNested(col, id, data as Record<string, unknown>);
      return id;
    }
    try {
      const record = await pb.collection(col).create(data as Record<string, unknown>);
      return (record as unknown as Record<string, unknown>).id as string;
    } catch (err) {
      throw toPbServiceError(err);
    }
  }

  async setDocument<T>(
    col: string,
    id: string,
    data: Partial<T>,
    options?: { merge?: boolean },
  ): Promise<void> {
    // PocketBase PATCH always merges — only the provided fields are updated.
    // True overwrite (merge === false) is not natively supported; this adapter
    // always patches. All current call-sites pass { merge: true }, so the
    // behaviour is correct. A full overwrite would require a delete + create.
    if (isNestedCollection(col)) {
      if (!options?.merge) return nested.setNested(col, id, data as Record<string, unknown>);
      return attemptTransaction(async (tx) => {
        const { data: current } = await tx.get<Record<string, unknown>>(col, id);
        tx.set(col, id, mergeDeep(current ?? {}, data as Record<string, unknown>));
      });
    }
    void options;
    try {
      await pb.collection(col).update(id, data as Record<string, unknown>);
    } catch (updateErr) {
      const sErr = toPbServiceError(updateErr);
      if (sErr.code !== 'not-found') throw sErr;
      try {
        await pb.collection(col).create({ id, ...(data as Record<string, unknown>) });
      } catch (createErr) {
        throw toPbServiceError(createErr);
      }
    }
  }

  async updateDocument(col: string, id: string, data: Record<string, unknown>): Promise<void> {
    // Array adds and removes, and any change to a nested document, are made from what's there now.
    if (isNestedCollection(col) || Object.values(data).some((v) => isArrayUnion(v) || isArrayRemove(v))) {
      return attemptTransaction(async (tx) => {
        const { data: current } = await tx.get<Record<string, unknown>>(col, id);
        if (isNestedCollection(col)) return tx.update(col, id, data);
        const next = applyUpdate(current ?? {}, data);
        tx.update(col, id, Object.fromEntries(Object.keys(data).map((key) => [key, next[key]])));
      }).catch((err: unknown) => {
        throw err instanceof ClientResponseError ? toPbServiceError(err) : err;
      });
    }

    try {
      await pb.collection(col).update(id, data);
    } catch (err) {
      throw toPbServiceError(err);
    }
  }

  async deleteDocument(col: string, id: string): Promise<void> {
    if (isNestedCollection(col)) return nested.deleteNested(col, id);
    try {
      await pb.collection(col).delete(id);
    } catch (err) {
      throw toPbServiceError(err);
    }
  }

  /**
   * PocketBase has no read-write transactions, so this runs them the way Firestore does on the client:
   * the transaction's reads, then its writes, all together (commitWrites). Each write to an event or a document
   * under one names the version it was made from, and PocketBase refuses it if someone else has saved since. The
   * transaction then runs again on what's there now (like Firestore, `fn` may run more than once). Transactions in
   * this page also run one at a time, so two of the page's own writes never build on the same stale read.
   * Other collections have no version: they are compared just before the write, and a write landing between the two
   * can still be lost.
   */
  runTransaction<T>(fn: (tx: TransactionContext) => Promise<T>): Promise<T> {
    const run = txQueue
      .then(() => attemptTransaction(fn))
      // A failed read comes as PocketBase's own error, with a status and no code: callers go by the code to tell
      // a server they can't reach from one that refused. The transaction's own errors pass as they are.
      .catch((err: unknown) => {
        throw err instanceof ClientResponseError ? toPbServiceError(err) : err;
      });
    txQueue = run.then(noop, noop);
    return run;
  }

  subscribeToDocument<T>(
    col: string,
    id: string,
    callback: (snapshot: DocSnapshot<T>) => void,
    onError?: (error: Error) => void,
  ): Unsubscribe {
    if (isNestedCollection(col)) return nested.subscribeNested<T>(col, id, callback, onError);
    // A setting nobody has saved has no record, which is ordinary: it's reported at once, so the page can show the
    // default. Saving it later arrives as a live event.
    const missingIsOrdinary = col === 'settings';
    let cancelled = false;
    // Set by the first answer, from either the read below or a live event, so the other doesn't fire it twice.
    let answered = false;

    /** Reads the document now. False when it should be tried again. */
    const read = async (missingIsFinal: boolean): Promise<boolean> => {
      try {
        const record = await pb.collection(col).getOne(id);
        if (cancelled) return true;
        answered = true;
        callback(toSnapshot<T>(record as unknown as Record<string, unknown>));
        return true;
      } catch (err) {
        if (cancelled) return true;
        const sErr = toPbServiceError(err);
        if (sErr.code === 'permission-denied' || sErr.code === 'unauthenticated') {
          onError?.(sErr);
          return true;
        }
        if (sErr.code === 'not-found' && missingIsFinal) {
          answered = true;
          callback({ id, exists: false, data: null });
          return true;
        }
        lastError = sErr;
        return false;
      }
    };
    let lastError: ServiceError | null = null;

    const stop = subscribeLive(
      () =>
        pb.collection(col).subscribe(id, (event: { action: string; record: unknown }) => {
          if (cancelled) return;
          answered = true;
          if (event.action === 'delete') callback({ id, exists: false, data: null });
          else callback(toSnapshot<T>(event.record as unknown as Record<string, unknown>));
        }),
      // After an outage: whatever changed meanwhile.
      () => void (answered && read(true)),
      onError,
    );

    // The first read is repeated until it answers. PocketBase (SQLite WAL) can take several seconds to show a
    // record written under heavy parallel load, so a missing one only counts as missing after 30 seconds. An
    // unreachable server is reported at once, and asked again for as long as someone is subscribed.
    const POLL_INTERVAL_MS = 100;
    const UNREACHABLE_INTERVAL_MS = 2000;
    const deadline = Date.now() + 30_000;
    let reported = false;
    const readUntilAnswered = async () => {
      while (!cancelled && !answered) {
        const late = Date.now() >= deadline;
        lastError = null;
        if (await read(late || missingIsOrdinary)) return;
        const unreachable = isConnectionError(lastError);
        if ((unreachable || late) && !reported) {
          reported = true;
          onError?.(lastError!);
        }
        if (late && !unreachable) return;
        await new Promise<void>((r) => setTimeout(r, unreachable ? UNREACHABLE_INTERVAL_MS : POLL_INTERVAL_MS));
      }
    };
    void readUntilAnswered();

    return () => {
      cancelled = true;
      stop();
    };
  }

  subscribeToQuery<T>(
    col: string,
    constraints: QueryConstraint[],
    callback: (snapshots: DocSnapshot<T>[]) => void,
    onError?: (error: Error) => void,
  ): Unsubscribe {
    if (isNestedCollection(col)) return nested.subscribeNestedQuery<T>(col, constraints, callback, onError);
    let cancelled = false;
    const filter = buildFilter(constraints);

    const refetch = () =>
      pb.collection(col)
        .getFullList({ filter: filter || undefined })
        .then((records: unknown[]) => {
          if (!cancelled)
            callback(records.map((r: unknown) => toSnapshot<T>(r as unknown as Record<string, unknown>)));
        })
        .catch((err: unknown) => { if (!cancelled) onError?.(toPbServiceError(err)); });

    // Initial load
    refetch();

    // Re-fetch on any change in the collection, and after an outage
    const stop = subscribeLive(() => pb.collection(col).subscribe('*', () => { if (!cancelled) refetch(); }), refetch, onError);

    return () => {
      cancelled = true;
      stop();
    };
  }
}
