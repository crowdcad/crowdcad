import type { Unsubscribe } from '../types';
import { pb } from './client';
import { toPbServiceError } from './utils';

/**
 * Live subscriptions that survive an outage. PocketBase's client reconnects by itself but never says what changed
 * meanwhile, and when the first connection fails it stops trying. So every subscription here reads again after a
 * reconnect, and a failed connection is tried again until it holds.
 */
const RETRY_MS = 5000;
const rereads = new Set<() => void>();
let watching: Promise<() => Promise<void>> | null = null;
/** The next connection follows a lost or failed one, so everything has to be read again. */
let missed = false;
let retry: ReturnType<typeof setInterval> | undefined;

function onConnect() {
  clearInterval(retry);
  retry = undefined;
  if (missed) rereads.forEach((read) => read());
  missed = true;
}

/** The client keeps its listeners after a failed connection; asking for any topic makes it connect for all. */
function keepTrying() {
  missed = true;
  retry ??= setInterval(() => {
    pb.realtime.subscribe('ccad_retry', () => undefined).then(
      (stop) => void stop().catch(() => undefined),
      () => undefined,
    );
  }, RETRY_MS);
}

function watch(read: () => void): Unsubscribe {
  rereads.add(read);
  if (!watching) {
    watching = pb.realtime.subscribe('PB_CONNECT', onConnect);
    // The subscription that needed it reports the failure.
    watching.catch(() => undefined);
  }
  return () => {
    rereads.delete(read);
  };
}

/** Subscribes, calling `read` again whenever changes may have been missed. */
export function subscribeLive(subscribe: () => Promise<() => Promise<void>>, read: () => void, onError?: (e: Error) => void): Unsubscribe {
  let cancelled = false;
  let stop: (() => Promise<void>) | null = null;
  const unwatch = watch(read);
  subscribe()
    // Only this listener: unsubscribing the whole topic would silence other parts of the page.
    .then((unsub) => (cancelled ? void unsub().catch(() => undefined) : (stop = unsub)))
    .catch((err: unknown) => {
      if (cancelled) return;
      onError?.(toPbServiceError(err));
      keepTrying();
    });
  return () => {
    cancelled = true;
    unwatch();
    void stop?.().catch(() => undefined);
  };
}
