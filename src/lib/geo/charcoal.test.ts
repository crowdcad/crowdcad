import { describe, expect, it } from 'vitest';
import type { StyleSpecification } from 'maplibre-gl';
import { charcoalColor, charcoalStyle } from './charcoal';

const channels = (c: string) => c.match(/[\d.]+/g)!.map(Number) as [number, number, number, number];

describe('charcoal map', () => {
  it('turns any colour neutral and keeps its transparency', () => {
    for (const c of ['#45516e', 'rgb(69,81,110)', 'hsla(222, 23%, 35%, 0.5)', '#38435C']) {
      const [r, g, b] = channels(charcoalColor(c));
      expect(r).toBe(g);
      expect(b - r).toBeLessThanOrEqual(2);
    }
    expect(channels(charcoalColor('hsla(222, 23%, 35%, 0.5)'))[3]).toBe(0.5);
  });
  it('keeps lighter things lighter', () => {
    expect(channels(charcoalColor('#7c8fbf'))[0]).toBeGreaterThan(channels(charcoalColor('#45516e'))[0]);
  });
  it('leaves words that are not colours alone, inside expressions too', () => {
    const style = {
      version: 8,
      sources: {},
      layers: [
        { id: 'road', type: 'line', source: 's', paint: { 'line-color': ['match', ['get', 'class'], 'path', '#45516e', '#7c8fbf'], 'line-width': { base: 1.2, stops: [[4, 1]] } } },
        { id: 'name', type: 'symbol', source: 's', layout: { 'text-field': '#45516e' }, paint: { 'text-color': '#90daee' } },
      ],
    } as unknown as StyleSpecification;
    const [road, name] = charcoalStyle(style).layers as unknown as { paint: Record<string, unknown[]>; layout?: unknown }[];
    expect(road!.paint['line-color']!.slice(0, 3)).toEqual(['match', ['get', 'class'], 'path']);
    expect(road!.paint['line-color']![3]).toMatch(/^rgba/);
    expect(road!.paint['line-width']).toEqual({ base: 1.2, stops: [[4, 1]] });
    expect(name!.paint['text-color']).toBe('#bdbdc0');
    expect(name!.layout).toEqual({ 'text-field': '#45516e' });
  });
});
