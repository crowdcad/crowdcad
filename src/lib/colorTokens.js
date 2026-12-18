/**
 * Single source of truth for status colors, their solid fills and their tints.
 *
 * Consumed by:
 *  - tailwind.config.js, which builds the `status-*` colours, the solid
 *    `status-card-*` fills (and `status-card-ring-*`, the same colour for
 *    outlines), the `status-on-*` text colours that go on them and the faint
 *    `status-tint-*` backgrounds. Fills, text and tints are CSS custom
 *    properties on `:root` / `.dark`, so one class renders the right value in
 *    each theme.
 *  - components that need raw RGB values outside of Tailwind's class-based
 *    system (e.g. availabilitysurgestrip.tsx, which continuously interpolates
 *    between colors and can't express that with a fixed set of classes).
 *
 * To change a status colour, edit STATUS_COLORS_HEX (text and map use) or
 * STATUS_SOLID (fills and outlines).
 */

const STATUS_COLORS_HEX = {
  red: '#e56a6a',
  green: '#51c355',
  blue: '#5eaae8',
  orange: '#e2c93d',
  // True orange (distinct from the gold/amber 'orange' above, which is
  // already used by En Route Eq / Assisting / Delivered Eq). Used for the
  // pending-call blinking alarm.
  alarm: '#e8823c',
};

// Solid status fills and the text colour on each, per theme. Chips, status
// buttons and status selects use these: a solid fill, never the status colour
// at low opacity behind text. Each `on` colour holds 4.5:1 on its fill, and
// each fill holds 3:1 against the page, so it also works as an outline (a chip
// is an empty box outlined in its status button's fill). Yellow is too light
// to outline on a light page, so light mode gets a darker yellow with white text.
const STATUS_SOLID = {
  red:    { light: { fill: '#c53d3d', on: '#ffffff' }, dark: { fill: '#c53d3d', on: '#ffffff' } },
  green:  { light: { fill: '#2a7d3b', on: '#ffffff' }, dark: { fill: '#2a7d3b', on: '#ffffff' } },
  blue:   { light: { fill: '#2f6db5', on: '#ffffff' }, dark: { fill: '#2f6db5', on: '#ffffff' } },
  yellow: { light: { fill: '#856a00', on: '#ffffff' }, dark: { fill: '#e2c93d', on: '#141416' } },
};

// Opacity (0-1) of the faint status tints that stay: a call row while a team is
// on it, a menu item for a unit that's busy, a cleared MCI zone. These sit
// behind ordinary text, never behind text in the same colour.
const STATUS_TINT_OPACITY = {
  red:    { light: 0.25, dark: 0.22 },
  blue:   { light: 0.25, dark: 0.22 },
  green:  { light: 0.25, dark: 0.22 },
  yellow: { light: 0.3, dark: 0.22 }, // the orange/amber status colour
};

// Map marker fills (src/components/geo/mapSymbol.tsx): saturated versions of
// the status colors, so a pin reads on light, dark and satellite basemaps.
// Each holds 3:1 contrast against its glyph (white, or near-black on the
// light ones).
const MAP_INK = {
  available: '#2e9e3e',
  committed: '#d92b2b',
  equipment: '#e2c93d',
  onBreak: '#6b7280',
  other: '#3b37d0',
  pending: '#e8823c',
  place: '#3fb0fc',
  select: '#f97316',
};

function hexToRgb(hex) {
  const n = parseInt(hex.replace('#', ''), 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

module.exports = {
  STATUS_COLORS_HEX,
  STATUS_SOLID,
  STATUS_TINT_OPACITY,
  MAP_INK,
  hexToRgb,
};
