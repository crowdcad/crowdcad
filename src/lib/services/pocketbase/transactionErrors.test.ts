import { ClientResponseError } from 'pocketbase';
import { describe, expect, it, vi } from 'vitest';
import { isConnectionError } from '@/lib/offline/connection';

const getOne = vi.fn();
vi.mock('./client', () => ({ pb: { collection: () => ({ getOne }) } }));
// The setup file has loaded the real client already.
vi.resetModules();
const { PocketbaseDbService } = await import('./PocketbaseDbService');

const failWith = (status: number) => {
  getOne.mockRejectedValue(new ClientResponseError({ status, response: {} }));
  return new PocketbaseDbService().runTransaction((tx) => tx.get('events', 'e')).then(
    () => null,
    (e: unknown) => e,
  );
};

describe('a transaction whose read fails', () => {
  it('says the server was unreachable, so the board keeps the change', async () => {
    for (const status of [0, 502, 503, 504]) expect(isConnectionError(await failWith(status)), String(status)).toBe(true);
  });
  it('says when the server refused', async () => {
    expect(await failWith(403)).toMatchObject({ code: 'permission-denied' });
    expect(await failWith(404)).toMatchObject({ code: 'not-found' });
  });
  it("passes the transaction's own errors as they are", async () => {
    const own = new Error('EVENT_ENDED');
    await expect(new PocketbaseDbService().runTransaction(async () => Promise.reject(own))).rejects.toBe(own);
  });
});
