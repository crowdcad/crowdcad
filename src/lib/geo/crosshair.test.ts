import { describe, expect, it } from 'vitest';
import { arrowDirection, panIntoView, stepOnImage } from './crosshair';

describe('crosshair', () => {
  it('moves by a step, or a tenth of one with Shift', () => {
    expect(stepOnImage({ x: 50, y: 50 }, arrowDirection('ArrowRight')!, false)).toEqual({ x: 52, y: 50 });
    expect(stepOnImage({ x: 50, y: 50 }, arrowDirection('ArrowUp')!, true)).toEqual({ x: 50, y: 49.8 });
  });
  it('stays on the image', () => {
    expect(stepOnImage({ x: 99.5, y: 0 }, arrowDirection('ArrowRight')!, false)).toEqual({ x: 100, y: 0 });
    expect(stepOnImage({ x: 5, y: 1 }, arrowDirection('ArrowUp')!, false)).toEqual({ x: 5, y: 0 });
  });
  it('ignores other keys', () => {
    expect(arrowDirection('Tab')).toBeNull();
  });
  it('pans only when the point is near or past an edge', () => {
    const view = { left: 0, top: 0, right: 400, bottom: 300 };
    expect(panIntoView({ x: 200, y: 150 }, view)).toEqual({ dx: 0, dy: 0 });
    expect(panIntoView({ x: 500, y: -10 }, view)).toEqual({ dx: -132, dy: 42 });
  });
});
