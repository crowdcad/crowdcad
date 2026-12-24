import type { Map as MlMap, StyleSpecification } from 'maplibre-gl';
import type { BasemapOption } from './basemaps';

/**
 * The dark street map in charcoal: OpenFreeMap's blue "fiord", every colour turned to a neutral gray of a matching
 * lightness, so blue zones stand out on it. The style, squares and fonts are fiord's own, so maps already saved for
 * offline use keep working.
 */

const LABEL = '#bdbdc0';
/** Fiord's land, and where it goes; the rest spreads out from there. */
const LAND = 0.318;
const TO = 0.19;
const SPREAD = 1.35;
const DARKEST = 0.05;

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    return (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1))) * 255;
  };
  return [f(0), f(8), f(4)];
}

/** A hex, rgb(a) or hsl(a) colour as [r, g, b, alpha]; null for anything else. */
function parse(c: string): [number, number, number, number] | null {
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c)?.[1];
  if (hex) {
    const six = hex.length === 3 ? [...hex].map((x) => x + x).join('') : hex;
    return [parseInt(six.slice(0, 2), 16), parseInt(six.slice(2, 4), 16), parseInt(six.slice(4), 16), 1];
  }
  const fn = /^(rgb|hsl)a?\(([^)]*)\)$/i.exec(c.trim());
  const n = fn?.[2]!.match(/-?[\d.]+/g)?.map(Number);
  if (!fn || !n || n.length < 3) return null;
  const [a, b, d, alpha = 1] = n as [number, number, number, number?];
  return fn[1]!.toLowerCase() === 'hsl' ? [...hslToRgb(a, b / 100, d / 100), alpha] : [a, b, d, alpha];
}

export function charcoalColor(color: string): string {
  const rgb = parse(color);
  if (!rgb) return color;
  const lightness = (0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]) / 255;
  const v = Math.round(Math.max(DARKEST, Math.min(1, TO + (lightness - LAND) * SPREAD)) * 255);
  return `rgba(${v},${v},${Math.min(255, v + 2)},${rgb[3]})`;
}

/** Every colour inside a paint value, expressions and zoom stops included. */
function recolor<T>(value: T): T {
  if (typeof value === 'string') return charcoalColor(value) as T;
  if (Array.isArray(value)) return value.map(recolor) as T;
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, recolor(v)])) as T;
  return value;
}

export function charcoalStyle(style: StyleSpecification): StyleSpecification {
  return {
    ...style,
    layers: style.layers.map((layer) => {
      const paint = recolor((layer.paint ?? {}) as Record<string, unknown>);
      if (layer.type === 'symbol' && paint['text-color']) paint['text-color'] = LABEL;
      return { ...layer, paint } as typeof layer;
    }),
  };
}

/** Puts a basemap on a map, recoloured when it asks for it. A new map gets its first style this way too. */
export function setBasemap(map: MlMap, option: BasemapOption): void {
  map.setStyle(option.style, option.charcoal ? { transformStyle: (_previous, next) => charcoalStyle(next) } : undefined);
}
