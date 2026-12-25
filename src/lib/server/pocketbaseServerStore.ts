import PocketBase, { ClientResponseError } from 'pocketbase';
import { applyUpdate, EVENT_DOCS, fromNestedRecord, isNestedCollection, mergeDeep, MISSING_VERSION, nestedRecord, pbDocRef, versionOf, type PbDocRef } from '@/lib/services/pocketbase/docPaths';
import { serverPocketbaseUrl } from '@/lib/services/pocketbase/url';
import { ServerAuthError, ServerConfigError, type ServerDoc, type ServerStore, type ServerTx } from './serverStore';

/**
 * The server routes' store on PocketBase: a superuser client (PB_ADMIN_EMAIL / PB_ADMIN_PASSWORD at
 * PB_URL, else NEXT_PUBLIC_POCKETBASE_URL). Documents under an event map to EVENT_DOCS (docPaths.ts).
 *
 * PocketBase has no read-write transactions. A transaction here holds a lock per key in this process,
 * reads, then commits its writes in one batch request (all or nothing). Self-hosted PocketBase runs one
 * Next.js server, so every change that goes through the routes is serialized. A browser's own writes don't
 * take the lock, so a write names the version it was made from, PocketBase refuses it if a browser saved
 * since, and the transaction runs again (as the browser's transactions do, PocketbaseDbService). Access
 * rules don't apply to a superuser, and that check is one, so these writes go out as SERVER_ACCOUNTS' one
 * account instead: only the superuser can sign it in, and it may write what routes write and read nothing.
 */

/** Optional: an extension's setup makes this collection. Without it, writes go out as the superuser. */
const SERVER_ACCOUNTS = 'app_server';
const SERVER_ACCOUNT_ID = 'crowdcadserver1';
/** What that account may write. A transaction with anything else in it goes out as the superuser. */
const SERVER_WRITES = new Set([EVENT_DOCS, 'events', 'audit']);
const TOKEN_SECONDS = 3600;

const SYSTEM_FIELDS = ['collectionId', 'collectionName', 'created', 'updated', 'savedAt', 'expand'];

const serverUrl = () => serverPocketbaseUrl();

function splitPath(path: string): { col: string; id: string } {
  const at = path.lastIndexOf('/');
  return { col: path.slice(0, at), id: path.slice(at + 1) };
}

export const isMissing = (err: unknown) => err instanceof ClientResponseError && err.status === 404;

/** A native record as a document: its own fields, without PocketBase's. */
function plain(record: Record<string, unknown>): Record<string, unknown> {
  const out = { ...record };
  for (const key of SYSTEM_FIELDS) delete out[key];
  return out;
}

/** Locks per key: each run waits for the one before it. */
const locks = new Map<string, Promise<void>>();
async function withLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const before = locks.get(key) ?? Promise.resolve();
  let release!: () => void;
  const mine = before.then(() => new Promise<void>((resolve) => (release = resolve)));
  locks.set(key, mine);
  await before;
  try {
    return await fn();
  } finally {
    release();
    if (locks.get(key) === mine) locks.delete(key);
  }
}

const MAX_ATTEMPTS = 40;

/** Whether PocketBase refused a batch because one of its requests found no record its rule allows: how an old version reads. */
function refusedAsMissing(err: unknown): boolean {
  if (!(err instanceof ClientResponseError)) return false;
  const requests = err.response?.data?.requests as Record<string, { response?: { status?: number } }> | undefined;
  return Object.values(requests ?? {}).some((r) => r?.response?.status === 404);
}

/** A document as read, to tell later whether it changed. */
const printOf = (doc: ServerDoc<Record<string, unknown>>) => (doc.exists ? JSON.stringify(doc.data) : 'missing');

function tokenPayload(token: string): { id?: string; collectionId?: string; type?: string } {
  try {
    const part = token.split('.')[1] ?? '';
    return JSON.parse(Buffer.from(part.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'));
  } catch {
    return {};
  }
}

/** A signed-in superuser client, signed in again when its token runs out. ServerConfigError without credentials. */
export async function pocketbaseSuperuser(): Promise<() => Promise<PocketBase>> {
  const email = process.env.PB_ADMIN_EMAIL;
  const password = process.env.PB_ADMIN_PASSWORD;
  if (!email || !password) throw new ServerConfigError('PB_ADMIN_EMAIL and PB_ADMIN_PASSWORD are not set.');
  const su = new PocketBase(serverUrl());
  su.autoCancellation(false);
  const signIn = async () => {
    try {
      await su.collection('_superusers').authWithPassword(email, password);
    } catch (err) {
      throw new ServerConfigError(`PocketBase superuser sign-in failed: ${String((err as Error).message ?? err)}`);
    }
  };
  await signIn();
  return async () => {
    if (!su.authStore.isValid) await signIn();
    return su;
  };
}

type Write =
  | { kind: 'set'; path: string; data: Record<string, unknown>; merge: boolean }
  | { kind: 'update'; path: string; patch: Record<string, unknown> }
  | { kind: 'add'; col: string; data: Record<string, unknown> };

export async function createPocketbaseServerStore(): Promise<ServerStore> {
  const ready = await pocketbaseSuperuser();

  let writer: { client: PocketBase; until: number } | null = null;
  /** The client that writes as the server's own account, or null where scripts/setup-pocketbase.js hasn't made its collection. */
  async function serverWriter(): Promise<PocketBase | null> {
    if (writer && Date.now() < writer.until) return writer.client;
    const accounts = (await ready()).collection(SERVER_ACCOUNTS);
    const signIn = () => accounts.impersonate(SERVER_ACCOUNT_ID, TOKEN_SECONDS);
    let client: PocketBase;
    try {
      client = await signIn();
    } catch (err) {
      if (!isMissing(err)) throw err;
      const password = crypto.randomUUID();
      try {
        await accounts.create({ id: SERVER_ACCOUNT_ID, email: 'server@crowdcad.invalid', password, passwordConfirm: password });
      } catch (createErr) {
        if (isMissing(createErr)) return null;
        // Another request may have just made it: signing in says.
      }
      client = await signIn();
    }
    client.autoCancellation(false);
    writer = { client, until: Date.now() + (TOKEN_SECONDS / 2) * 1000 };
    return client;
  }

  /** A document, whether its record exists, and its version. */
  async function read(path: string): Promise<{ ref: PbDocRef; doc: ServerDoc<Record<string, unknown>>; version: string | undefined }> {
    const { col, id } = splitPath(path);
    const ref = pbDocRef(col, id);
    try {
      const record = (await (await ready()).collection(ref.collection).getOne(ref.id)) as unknown as Record<string, unknown>;
      return { ref, doc: { exists: true, data: ref.nested ? fromNestedRecord(record).data : plain(record) }, version: versionOf(record) };
    } catch (err) {
      if (isMissing(err)) return { ref, doc: { exists: false, data: undefined }, version: MISSING_VERSION };
      throw err;
    }
  }

  /**
   * Commits a transaction's writes in one batch, from the documents as they stand (`known` from its reads, at
   * `versions`; documents read here are added).
   */
  async function commit(writes: Write[], known: Map<string, ServerDoc<Record<string, unknown>>>, versions: Map<string, string | undefined>): Promise<void> {
    if (!writes.length) return;
    const client = await ready();
    const docs = new Map(known);
    const final = new Map<string, { ref: PbDocRef; data: Record<string, unknown>; existed: boolean; patch?: Record<string, unknown> }>();
    const adds: { col: string; data: Record<string, unknown> }[] = [];
    for (const w of writes) {
      if (w.kind === 'add') {
        adds.push({ col: w.col, data: w.data });
        continue;
      }
      if (!docs.has(w.path)) {
        const { doc, version } = await read(w.path);
        docs.set(w.path, doc);
        versions.set(w.path, version);
      }
      const current = docs.get(w.path)!;
      const { col, id } = splitPath(w.path);
      const ref = pbDocRef(col, id);
      const base = final.get(w.path)?.data ?? current.data ?? {};
      if (w.kind === 'update' && !current.exists && !final.has(w.path)) throw new Error(`No document at ${w.path}`);
      const data = w.kind === 'update' ? applyUpdate(base, w.patch) : w.merge ? mergeDeep(base, w.data) : w.data;
      // A native record (an event) gets only the fields an update names, so a dispatcher's write to its
      // other fields in the meantime stands. A set, or any nested record, is written whole.
      const prior = final.get(w.path);
      let patch: Record<string, unknown> | undefined;
      if (!ref.nested && w.kind === 'update') patch = !prior ? { ...w.patch } : prior.patch ? { ...prior.patch, ...w.patch } : undefined;
      final.set(w.path, { ref, data, existed: current.exists, patch });
      docs.set(w.path, { exists: true, data });
    }

    // Making a new event has nothing to check it against, so it stays with the superuser.
    const allowed = [...final.values()].every((f) => SERVER_WRITES.has(f.ref.collection) && (f.ref.nested || f.existed)) && adds.every((a) => SERVER_WRITES.has(a.col));
    const own = allowed ? await serverWriter() : null;
    const bodies = [...final].map(([path, f]) => ({
      ...f,
      basedOn: own && versions.get(path) !== undefined ? { basedOn: versions.get(path) } : {},
      body: f.ref.nested ? nestedRecord(f.ref, f.data) : f.patch ?? { id: f.ref.id, ...f.data },
    }));
    const batch = (own ?? client).createBatch();
    for (const b of bodies) {
      if (b.ref.nested || !b.patch) batch.collection(b.ref.collection).upsert({ ...b.body, ...b.basedOn, id: b.ref.id });
      else batch.collection(b.ref.collection).update(b.ref.id, { ...b.body, ...b.basedOn });
    }
    for (const a of adds) batch.collection(a.col).create(a.data);
    try {
      await batch.send();
    } catch (err) {
      // Batch requests are off in this PocketBase's settings (scripts/setup-pocketbase.js turns them on):
      // write one by one, still under the lock.
      if (!(err instanceof ClientResponseError) || err.status !== 403) {
        if (err instanceof ClientResponseError) {
          if (refusedAsMissing(err)) throw err;
          throw new Error(`PocketBase refused the batch: ${JSON.stringify(err.response)}`, { cause: err });
        }
        throw err;
      }
      console.warn('PocketBase batch requests are off; writing one by one. Run scripts/setup-pocketbase.js to turn them on.');
      for (const b of bodies) {
        const records = client.collection(b.ref.collection);
        if (b.ref.nested || !b.patch) {
          if (b.existed) await records.update(b.ref.id, b.body);
          else await records.create({ ...b.body, id: b.ref.id });
        } else await records.update(b.ref.id, b.body);
      }
      for (const a of adds) await client.collection(a.col).create(a.data);
    }
  }

  /** Records of a native collection matching a filter (`{:v}` is `value`, escaped); none when the collection doesn't exist here. */
  async function find(collection: string, expr: string, value: string | number | boolean): Promise<Record<string, unknown>[]> {
    const client = await ready();
    try {
      return (await client.collection(collection).getFullList({ filter: client.filter(expr, { v: value }), batch: 500 })) as unknown as Record<string, unknown>[];
    } catch (err) {
      if (isMissing(err)) return [];
      throw err;
    }
  }

  async function removeAll(collection: string, records: Record<string, unknown>[]): Promise<number> {
    const client = await ready();
    for (const r of records) {
      try {
        await client.collection(collection).delete(String(r.id));
      } catch (err) {
        if (!isMissing(err)) throw err;
      }
    }
    return records.length;
  }

  function runTransaction<T>(lockKey: string, fn: (tx: ServerTx) => Promise<T>): Promise<T> {
    return withLock(lockKey, async () => {
      for (let attempt = 1; ; attempt++) {
        const known = new Map<string, ServerDoc<Record<string, unknown>>>();
        const seen = new Map<string, string>();
        const versions = new Map<string, string | undefined>();
        const writes: Write[] = [];
        const tx: ServerTx = {
          async get<U>(path: string) {
            const { doc, version } = await read(path);
            known.set(path, doc);
            if (!seen.has(path)) {
              seen.set(path, printOf(doc));
              versions.set(path, version);
            }
            return doc as ServerDoc<U>;
          },
          set: (path, data, options) => void writes.push({ kind: 'set', path, data: data as Record<string, unknown>, merge: !!options?.merge }),
          update: (path, patch) => void writes.push({ kind: 'update', path, patch }),
          add: (col, data) => void writes.push({ kind: 'add', col, data: data as Record<string, unknown> }),
        };
        const result = await fn(tx);
        if (!writes.length) return result;
        // Documents only read, and servers with no versions yet, are compared here. PocketBase checks the rest as it saves.
        const now = await Promise.all([...seen.keys()].map(async (path) => printOf((await read(path)).doc)));
        if (![...seen.values()].some((print, i) => print !== now[i])) {
          try {
            await commit(writes, known, versions);
            return result;
          } catch (err) {
            if (!refusedAsMissing(err)) throw err;
            const latest = await Promise.all([...versions.keys()].map(async (path) => (await read(path)).version));
            if (![...versions.values()].some((version, i) => version !== latest[i])) {
              // Not an old version: the server's sign-in may no longer hold (a restored database). The next change makes a new one.
              writer = null;
              throw err;
            }
          }
        }
        if (attempt >= MAX_ATTEMPTS) throw new Error('The documents kept changing; the transaction gave up.');
        await new Promise((r) => setTimeout(r, Math.min(20 * attempt, 200) * Math.random() + Math.random() * 50));
      }
    });
  }

  return {
    async verify(token) {
      const payload = tokenPayload(token);
      if (payload.type !== 'auth' || !payload.collectionId) throw new ServerAuthError('Not an auth token.');
      // Refreshing checks the signature, the record's token key (a new password rotates it) and the
      // collection's authRule (a disabled account is refused).
      const caller = new PocketBase(serverUrl());
      caller.autoCancellation(false);
      caller.authStore.save(token, null);
      try {
        const { record } = await caller.collection(payload.collectionId).authRefresh();
        return { uid: record.id, email: typeof record.email === 'string' ? record.email : undefined, emailVerified: record.verified === true };
      } catch (err) {
        if (err instanceof ClientResponseError && err.status > 0 && err.status < 500) throw new ServerAuthError(err.message);
        throw err;
      }
    },

    async get<T>(path: string) {
      return (await read(path)).doc as ServerDoc<T>;
    },

    async update(path, patch) {
      await runTransaction(path, async (tx) => {
        await tx.get(path);
        tx.update(path, patch);
      });
    },

    async add(collection, data) {
      await (await ready()).collection(collection).create(data);
    },

    runTransaction,

    async list<T>(collectionPath: string) {
      if (isNestedCollection(collectionPath)) {
        return (await find(EVENT_DOCS, 'path = {:v}', collectionPath)).map((r) => fromNestedRecord(r) as { id: string; data: T });
      }
      return (await find(collectionPath, 'id != {:v}', '')).map((r) => ({ id: String(r.id), data: plain(r) as T }));
    },

    async where<T>(collection: string, field: string, value: string | number | boolean) {
      const records = await find(collection, `${field} = {:v}`, value);
      return records.map((r) => ({ id: String(r.id), data: plain(r) as T }));
    },

    async deleteWhere(collection, field, value) {
      return removeAll(collection, await find(collection, `${field} = {:v}`, value));
    },

    async deleteTree(path) {
      const { col, id } = splitPath(path);
      if (isNestedCollection(col)) {
        const prefix = `${path}/`;
        await removeAll(EVENT_DOCS, await find(EVENT_DOCS, 'path ~ {:v}', prefix));
        await removeAll(EVENT_DOCS, [{ id: pbDocRef(col, id).id }]);
        return;
      }
      // Documents under a native record (events/{e}/...) are EVENT_DOCS records named for it.
      if (col === 'events') await removeAll(EVENT_DOCS, await find(EVENT_DOCS, 'event = {:v}', id));
      await removeAll(EVENT_DOCS, await find(EVENT_DOCS, 'path ~ {:v}', `${path}/`));
      await removeAll(col, [{ id }]);
    },

    // A map's link holds its record's id.
    async deleteUploads(keepText) {
      const files = await find('_storage', 'id != {:v}', '');
      return removeAll('_storage', files.filter((f) => !keepText.includes(String(f.id))));
    },

    // PocketBase installs have no organizations.
    orgMembers: async () => [],
  };
}
