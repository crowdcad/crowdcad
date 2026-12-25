import { describe, expect, it } from 'vitest';
import { boardStatus, formatBytes, storageLow } from './boardStatus';

const ok = { connected: true, waiting: 0, refused: 0, unsafe: 0, signIn: false, storageLow: false };

describe('boardStatus', () => {
  it('shows the worst thing first', () => {
    expect(boardStatus(ok)).toMatchObject({ tone: 'ok', label: 'Connected' });
    expect(boardStatus({ ...ok, waiting: 2 })).toMatchObject({ tone: 'busy', label: 'Sending 2' });
    expect(boardStatus({ ...ok, connected: false, waiting: 2 })).toMatchObject({ tone: 'warn', label: 'Offline, 2 waiting' });
    expect(boardStatus({ ...ok, connected: false, waiting: 2, refused: 1 })).toMatchObject({ tone: 'bad', label: '1 not saved' });
    expect(boardStatus({ ...ok, connected: false, refused: 1, unsafe: 3 })).toMatchObject({ tone: 'bad', label: '3 at risk' });
    expect(boardStatus({ ...ok, signIn: true, waiting: 1 }).label).toBe('Sign in to send 1');
  });
  it('keeps the word still and counts the changes beside it', () => {
    expect(boardStatus({ ...ok, connected: false, waiting: 2 })).toMatchObject({ word: 'Offline', count: 2 });
    expect(boardStatus({ ...ok, connected: false }).count).toBeUndefined();
    expect(boardStatus({ ...ok, connected: false, waiting: 1 }).hint).toBe("No connection. 1 change kept on this computer, sent when it's back.");
  });
  it('warns as the event fills up', () => {
    expect(boardStatus({ ...ok, eventShare: 0.599 }).tone).toBe('ok');
    expect(boardStatus({ ...ok, eventShare: 0.6 })).toMatchObject({ tone: 'warn', label: 'Storage 60% Full' });
    expect(boardStatus({ ...ok, eventShare: 0.83, waiting: 1 })).toMatchObject({ tone: 'bad', label: 'Storage 83% Full' });
    expect(boardStatus({ ...ok, eventShare: 0.83 }).hint).toContain('83%');
    expect(boardStatus({ ...ok, eventShare: 0.83, connected: false }).label).toBe('Offline');
  });
  it('knows when storage runs low', () => {
    expect(storageLow(null)).toBe(false);
    expect(storageLow({ usedBytes: 95, quotaBytes: 100, persisted: true })).toBe(true);
    expect(formatBytes(640_400)).toBe('640 KB');
    expect(formatBytes(14_200_000)).toBe('14 MB');
    expect(formatBytes(2_340_000_000)).toBe('2.3 GB');
  });
});
