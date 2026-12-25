import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

/** What PocketBase was asked, in order, and how it answers a batch. The rest runs on a real one (PocketbaseDbService.integration.test.ts). */
const { asked, answer } = vi.hoisted(() => ({ asked: [] as string[], answer: { error: null as unknown } }));

vi.mock('./client', () => {
  const records = (name: string, log: string[]) => ({
    update: (id: string, data?: { basedOn?: string }) => log.push(`update ${name}/${id}${data?.basedOn ? ` from ${data.basedOn}` : ''}`),
    upsert: (data: { id: string }) => log.push(`upsert ${name}/${data.id}`),
  });
  return {
    pb: {
      collection: (name: string) => ({ update: async (id: string) => void records(name, asked).update(id) }),
      createBatch: () => {
        const sent: string[] = [];
        return {
          collection: (name: string) => records(name, sent),
          send: async () => {
            if (answer.error) throw answer.error;
            asked.push(`batch: ${sent.length}`, ...sent.filter((line) => line.includes(' from ')));
          },
        };
      },
    },
  };
});
vi.mock('./nestedDocs', () => ({ setNested: async (col: string, id: string) => void asked.push(`set ${col}/${id}`) }));

import type { TxWrite } from './commitWrites';

const board: TxWrite[] = [
  { kind: 'set', col: 'events/e/field', id: 'unit', data: {} },
  { kind: 'update', col: 'events', id: 'e', data: {} },
];

describe('commitWrites', () => {
  let commitWrites: (writes: TxWrite[], versions?: Map<string, string>) => Promise<void>;

  beforeAll(async () => {
    // The extension packs' setup already loaded the real client.
    vi.resetModules();
    ({ commitWrites } = await import('./commitWrites'));
  });

  beforeEach(() => {
    asked.length = 0;
    answer.error = null;
  });

  it('sends several writes in one batch, and a single one on its own', async () => {
    await commitWrites(board);
    await commitWrites(board.slice(1));
    await commitWrites([]);
    expect(asked).toEqual(['batch: 2', 'update events/e']);
  });

  it('names the version a document was read at, once, and never outside a batch', async () => {
    const versions = new Map([['events/e', 'v1']]);
    await commitWrites(board.slice(1), versions);
    expect(asked).toEqual(['batch: 1', 'update events/e from v1']);
    asked.length = 0;
    await commitWrites([board[1], board[1]], versions);
    expect(asked).toEqual(['batch: 2', 'update events/e from v1']);
  });

  it('writes one by one, the event first, where batch requests are off', async () => {
    answer.error = { status: 403, message: 'Batch requests are not allowed.' };
    await commitWrites(board);
    expect(asked).toEqual(['update events/e', 'set events/e/field/unit']);
  });

  it('says why a request inside the batch was refused, and saves nothing else', async () => {
    answer.error = { status: 400, message: 'Batch transaction failed.', response: { data: { requests: { 1: { response: { status: 404, message: 'Missing.' } } } } } };
    await expect(commitWrites(board)).rejects.toMatchObject({ code: 'not-found', message: 'Missing.' });
    expect(asked).toEqual([]);
  });

  it('passes on a lost connection, so the board keeps the change to send later', async () => {
    answer.error = { status: 0, message: 'Something went wrong.' };
    await expect(commitWrites(board)).rejects.toMatchObject({ code: 'pocketbase/0' });
  });
});
