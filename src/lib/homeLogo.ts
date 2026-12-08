/**
 * The organization's logo on the home page, beside CrowdCAD's (Profile > Admin > Home page logo). One record in
 * the `settings` collection, written by admins and readable by anyone, since the home page shows it before
 * sign-in. The image is shrunk in the browser and kept in the record as a data URL, so it needs no file storage
 * and works the same on Firebase and PocketBase.
 */
import { auditLog, dbService, type Unsubscribe } from '@/lib/services';

const SETTINGS_COLLECTION = 'settings';
/** Exactly 15 lowercase letters, the id format PocketBase requires. Readable signed out (firestore.rules, setup-pocketbase.js). */
export const HOME_LOGO_ID = 'homepagelogoset';
const KEY = 'homeLogo';
/** The longest side of the stored image, in pixels (the home page shows it at 112px; twice that for sharp screens). */
const MAX_SIDE = 256;
/** firestore.rules refuses a larger data URL. */
export const MAX_LOGO_DATA_URL = 300_000;
const DATA_URL = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;

/** A stored record's logo, or null for none (or anything that isn't a small image data URL). */
export function parseHomeLogo(raw: unknown): string | null {
  const url = (raw as { value?: { dataUrl?: unknown } } | null)?.value?.dataUrl;
  return typeof url === 'string' && url.length <= MAX_LOGO_DATA_URL && DATA_URL.test(url) ? url : null;
}

export function subscribeHomeLogo(onChange: (dataUrl: string | null) => void): Unsubscribe {
  return dbService.subscribeToDocument(
    SETTINGS_COLLECTION,
    HOME_LOGO_ID,
    (snap) => onChange(parseHomeLogo(snap.exists ? snap.data : null)),
    () => onChange(null),
  );
}

/** Saves the logo (admins only), or removes it with null, and records the change in the audit log. */
export async function saveHomeLogo(dataUrl: string | null): Promise<void> {
  if (dataUrl !== null && !parseHomeLogo({ value: { dataUrl } })) throw new Error('That image is too large.');
  await dbService.setDocument(SETTINGS_COLLECTION, HOME_LOGO_ID, { key: KEY, value: { dataUrl: dataUrl ?? '' } });
  void auditLog.record({ action: 'settings.homeLogo', target: 'Home page logo', detail: dataUrl ? 'Logo uploaded' : 'Logo removed' });
}

/** Reads an image file and shrinks it to at most MAX_SIDE pixels on its longest side, as a PNG data URL (WebP if smaller). */
export async function shrinkLogo(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('Pick an image file.');
  const source = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Couldn't read that image."));
      el.src = source;
    });
    const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth || MAX_SIDE, img.naturalHeight || MAX_SIDE));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round((img.naturalWidth || MAX_SIDE) * scale));
    canvas.height = Math.max(1, Math.round((img.naturalHeight || MAX_SIDE) * scale));
    canvas.getContext('2d')?.drawImage(img, 0, 0, canvas.width, canvas.height);
    const png = canvas.toDataURL('image/png');
    const webp = canvas.toDataURL('image/webp', 0.9);
    const best = webp.startsWith('data:image/webp') && webp.length < png.length ? webp : png;
    if (best.length > MAX_LOGO_DATA_URL) throw new Error('That image is too detailed to store; try a simpler one.');
    return best;
  } finally {
    URL.revokeObjectURL(source);
  }
}
