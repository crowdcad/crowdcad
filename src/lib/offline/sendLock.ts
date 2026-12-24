/**
 * Lets one tab at a time send an event's waiting changes, so two never send the same one, or send them out of
 * order. Uses the browser's Web Locks; a plain-HTTP address (a basic LAN install) has none, so there a short lease
 * in storage stands in. The lease isn't airtight, but sending a change twice is harmless (eventPatch.ts).
 */
const TAB = Math.random().toString(36).slice(2);
const LEASE_MS = 15_000;

interface Lease {
  tab: string;
  until: number;
}

function readLease(key: string): Lease | null {
  try {
    return JSON.parse(globalThis.localStorage?.getItem(key) ?? 'null') as Lease | null;
  } catch {
    return null;
  }
}

function writeLease(key: string, tab: string) {
  try {
    globalThis.localStorage?.setItem(key, JSON.stringify({ tab, until: Date.now() + LEASE_MS }));
  } catch {
    // Storage full: carry on without the lease, or nothing would ever be sent.
  }
}

/** Runs `send` unless another tab is already sending this event's changes; returns whether it ran. */
export async function withSendLock(eventId: string, send: () => Promise<void>, tab: string = TAB): Promise<boolean> {
  const name = `ccad-dispatch-send:${eventId}`;
  const locks = typeof navigator === 'undefined' ? undefined : navigator.locks;
  if (locks) {
    return locks.request(name, { ifAvailable: true }, async (lock) => {
      if (!lock) return false;
      await send();
      return true;
    });
  }

  const held = readLease(name);
  if (held && held.tab !== tab && held.until > Date.now()) return false;
  writeLease(name, tab);
  const renew = setInterval(() => writeLease(name, tab), LEASE_MS / 3);
  try {
    await send();
    return true;
  } finally {
    clearInterval(renew);
    try {
      if (readLease(name)?.tab === tab) globalThis.localStorage?.removeItem(name);
    } catch {
      // It runs out by itself.
    }
  }
}
