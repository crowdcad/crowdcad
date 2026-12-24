import { parseLatLon } from './affine';
import type { LatLon } from './types';

/**
 * Place search for the alignment basemap (D55). Uses a Photon geocoder
 * (OpenStreetMap data), komoot's public instance by default; a deployment can
 * point NEXT_PUBLIC_TAK_GEOCODER_URL at its own, or set it to "off".
 * When the public instance doesn't answer, the same search goes to OpenStreetMap's Nominatim once; a deployment's own
 * geocoder has no such stand-in, so its searches stay with it.
 * Typed coordinates always work, with or without a geocoder. Searches run
 * only when the user submits, never per keystroke.
 */

export interface PlaceResult {
  label: string;
  lat: number;
  lon: number;
  /** [west, south, east, north], when the place has an extent. */
  bbox?: [number, number, number, number];
}

const DEFAULT_GEOCODER = 'https://photon.komoot.io';
const STAND_IN = 'https://nominatim.openstreetmap.org/search';
const ANSWER_MS = 8_000;
const OR_COORDINATES = 'type coordinates instead, e.g. 37.7694, -122.4862.';

export function geocoderUrl(setting: string | undefined = process.env.NEXT_PUBLIC_TAK_GEOCODER_URL): string | null {
  const v = setting?.trim();
  if (v === 'off') return null;
  return (v || DEFAULT_GEOCODER).replace(/\/+$/, '');
}

interface PhotonFeature {
  geometry?: { coordinates?: [number, number] };
  properties?: Record<string, unknown> & { extent?: [number, number, number, number] };
}

/** Results from a Photon response (GeoJSON), with readable labels. */
export function parsePhotonResults(json: unknown): PlaceResult[] {
  const features = (json as { features?: PhotonFeature[] } | null)?.features;
  if (!Array.isArray(features)) return [];
  const out: PlaceResult[] = [];
  for (const f of features) {
    const c = f.geometry?.coordinates;
    if (!c || typeof c[0] !== 'number' || typeof c[1] !== 'number') continue;
    const p = f.properties ?? {};
    const s = (k: string) => (typeof p[k] === 'string' ? (p[k] as string) : '');
    const street = [s('housenumber'), s('street')].filter(Boolean).join(' ');
    const parts = [s('name'), street, s('city') || s('district'), s('state'), s('country')].filter(Boolean);
    const label = [...new Set(parts)].join(', ') || `${c[1].toFixed(5)}, ${c[0].toFixed(5)}`;
    // Photon's extent is [west, north, east, south].
    const e = p.extent;
    const bbox: PlaceResult['bbox'] =
      Array.isArray(e) && e.length === 4 && e.every((n) => typeof n === 'number') ? [e[0], e[3], e[2], e[1]] : undefined;
    out.push({ label, lat: c[1], lon: c[0], ...(bbox ? { bbox } : {}) });
  }
  return out;
}

/** Results from Nominatim (format=jsonv2). Its boundingbox is [south, north, west, east], as text. */
export function parseNominatimResults(json: unknown): PlaceResult[] {
  if (!Array.isArray(json)) return [];
  return (json as { display_name?: unknown; lat?: unknown; lon?: unknown; boundingbox?: unknown[] }[]).flatMap((r) => {
    const lat = Number(r.lat);
    const lon = Number(r.lon);
    if (!r.lat || !r.lon || !Number.isFinite(lat) || !Number.isFinite(lon)) return [];
    const [s, n, w, e] = (r.boundingbox ?? []).map(Number);
    const bbox: PlaceResult['bbox'] = [s, n, w, e].every((x) => Number.isFinite(x)) ? [w!, s!, e!, n!] : undefined;
    return [{ label: typeof r.display_name === 'string' ? r.display_name : `${lat.toFixed(5)}, ${lon.toFixed(5)}`, lat, lon, ...(bbox ? { bbox } : {}) }];
  });
}

/** The answer, or null when the service can't be reached, is too slow or refuses. */
async function ask(url: string, fetchImpl: typeof fetch): Promise<unknown> {
  try {
    const res = await fetchImpl(url, { signal: AbortSignal.timeout(ANSWER_MS) });
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}

/** Searches for a place, or reads typed coordinates. Results near `near` rank first. */
export async function searchPlaces(query: string, near?: LatLon, fetchImpl: typeof fetch = fetch): Promise<PlaceResult[]> {
  const q = query.trim();
  if (!q) return [];
  const coords = parseLatLon(q);
  if (coords) return [{ label: `${coords.lat}, ${coords.lon}`, ...coords }];
  const base = geocoderUrl();
  if (!base) throw new Error(`Place search is turned off here. T${OR_COORDINATES.slice(1)}`);
  const params = new URLSearchParams({ q, limit: '6' });
  if (near) {
    params.set('lat', near.lat.toFixed(4));
    // A map dragged around the world counts past 180.
    params.set('lon', (((((near.lon + 180) % 360) + 360) % 360) - 180).toFixed(4));
  }
  const found = await ask(`${base}/api/?${params}`, fetchImpl);
  if (found) return parsePhotonResults(found);
  if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new Error(`Place search needs the internet. T${OR_COORDINATES.slice(1)}`);
  const second = base === DEFAULT_GEOCODER ? await ask(`${STAND_IN}?${new URLSearchParams({ q, format: 'jsonv2', limit: '6' })}`, fetchImpl) : null;
  if (second) return parseNominatimResults(second);
  throw new Error(`The place search service isn't answering. Try again in a minute, or ${OR_COORDINATES}`);
}

/** Where a map should go to show a place: its extent when it has one, otherwise close in on its point. */
export function viewOfPlace(r: PlaceResult): { bounds: [number, number, number, number] } | { center: LatLon; zoom: number } {
  return r.bbox ? { bounds: r.bbox } : { center: { lat: r.lat, lon: r.lon }, zoom: 17 };
}
