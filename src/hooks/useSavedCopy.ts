'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Event } from '@/app/types';
import { isEventEnded } from '@/lib/eventStatus';
import { authService } from '@/lib/services';
import { keepAppCopy, keepImages, type AppCopy } from '@/lib/offline/appCopy';
import { canSaveEvents, forgetSavedEvent, saveEvent } from '@/lib/offline/savedEvents';

/** At most one save in this long, however fast the event changes. */
const SAVE_EVERY_MS = 3000;

/** Keeps the app's page and the event on this computer while its board is open (src/lib/offline). */
export function useSavedCopy({ eventId, uid, lite, connected, images }: { eventId: string; uid: string | undefined; lite: boolean; connected: boolean; images: string[] }) {
  const [appCopy, setAppCopy] = useState<AppCopy>('saving');
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const latest = useRef<(() => Event | undefined) | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const saved = appCopy === 'saved' || appCopy === 'unsupported';
  useEffect(() => {
    // Lite boards inside a training module aren't pages of their own.
    if (saved || !/^\/(lite\/)?events\//.test(window.location.pathname)) return;
    let stopped = false;
    // After the board has loaded: saving the app fetches a few megabytes the first time.
    const id = setTimeout(() => {
      void keepAppCopy(window.location.pathname).then((result) => {
        if (!stopped) setAppCopy(result);
      });
    }, 1500);
    return () => {
      stopped = true;
      clearTimeout(id);
    };
  }, [saved, connected, eventId]);

  // The venue's map images, once the event itself is kept: they're deleted together.
  const [imagesSaved, setImagesSaved] = useState(false);
  const imageList = JSON.stringify(images);
  const eventSaved = savedAt !== null;
  useEffect(() => {
    setImagesSaved(false);
    const urls = JSON.parse(imageList) as string[];
    if (!urls.length || !eventSaved || appCopy !== 'saved') return;
    let stopped = false;
    void keepImages(urls).then((ok) => {
      if (!stopped) setImagesSaved(ok);
    });
    return () => {
      stopped = true;
    };
  }, [imageList, eventSaved, appCopy, connected]);

  const saveNow = useCallback(async () => {
    timer.current = null;
    const event = latest.current?.();
    // Signing out deletes the copies: a save still due then must not bring one back.
    if (!event || !uid || lite || authService.currentUser?.uid !== uid || !canSaveEvents()) return;
    try {
      if (isEventEnded(event)) {
        await forgetSavedEvent(eventId);
        setSavedAt(null);
      } else {
        const now = Date.now();
        await saveEvent(event, eventId, uid, now);
        setSavedAt(now);
      }
    } catch (error) {
      // Full or blocked storage; the status shows the event isn't saved.
      console.error('Could not save the event on this computer:', error);
      setSavedAt(null);
    }
  }, [eventId, uid, lite]);

  /** The server's event changed: save it soon. `read` gives the event as it is by then. */
  const keep = useCallback(
    (read: () => Event | undefined) => {
      latest.current = read;
      timer.current ??= setTimeout(() => void saveNow(), SAVE_EVERY_MS);
    },
    [saveNow],
  );

  useEffect(() => {
    // Leaving within those seconds must not lose the last save.
    const onHide = () => {
      if (!timer.current) return;
      clearTimeout(timer.current);
      void saveNow();
    };
    window.addEventListener('pagehide', onHide);
    return () => {
      window.removeEventListener('pagehide', onHide);
      onHide();
    };
  }, [saveNow]);

  return { appCopy, imagesSaved, savedAt, openedCopy: setSavedAt, keep };
}
