import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ listed: ['a', 'gone', 'b'], there: ['a', 'b'], unreadable: '' }));
vi.mock('@/lib/services', async (original) => ({
  ...(await original<typeof import('@/lib/services')>()),
  auditLog: { record: vi.fn(async () => {}), forEvent: async (id: string) => (id === state.unreadable ? Promise.reject(new Error('offline')) : []) },
  dbService: {
    getCollection: async (name: string) => (name === 'events' ? state.listed.map((id) => ({ id, exists: true, data: { name: id } })) : [{ id: `${name}1`, exists: true, data: {} }]),
    getDocument: async (_c: string, id: string) => (state.there.includes(id) ? { id, exists: true, data: { name: id } } : { id, exists: false, data: null }),
  },
}));
vi.mock('@/extensions', () => ({ loadExtensionData: async (_id: string, event: object) => event, withMember: () => [] }));

const download = async () => {
  vi.resetModules();
  const { exportAllRecords } = await import('./client');
  return exportAllRecords('admin@x.org');
};

describe('downloading all records', () => {
  beforeEach(() => void (state.unreadable = ''));

  it('is one valid file, without an event deleted while it was being made', async () => {
    const { parts, events } = await download();
    const file = JSON.parse(parts.join(''));
    expect(events).toBe(2);
    expect(file.events.map((e: { eventId: string }) => e.eventId)).toEqual(['a', 'b']);
    expect(file).toMatchObject({ exportedBy: 'admin@x.org', venues: [{ id: 'venues1' }], accounts: [{ id: 'users1' }], auditLog: [{ id: 'audit1' }] });
  });

  it('fails rather than leave out an event it could not read', async () => {
    state.unreadable = 'b';
    await expect(download()).rejects.toThrow('offline');
  });
});
