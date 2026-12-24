/** @type {import('tailwindcss').Config} */
const { heroui } = require("@heroui/react");
const { BORDER_RADIUS, HEROUI_RADIUS, FONT_FAMILY, scaledPadding } = require("./src/lib/designTokens");
const {
  STATUS_COLORS_HEX,
  TEXT_COLORS,
  ON_ACCENT,
  STATUS_SOLID,
  STATUS_TINT_OPACITY,
  hexToRgb,
} = require("./src/lib/colorTokens");

// "r g b" triplet for the space-separated rgb() syntax Tailwind expects.
function rgbTriplet(hex) {
  const { r, g, b } = hexToRgb(hex);
  return `${r} ${g} ${b}`;
}

// The status fills, the text on them and the faint tints as CSS custom
// properties: `--status-fill-{key}` and `--status-on-{key}` ("r g b" triplets)
// and `--status-tint-opacity-{key}`, declared on :root and overridden on .dark,
// the same light/dark pattern globals.css uses for the surface-* tokens.
// Values are strings: addBase appends "px" to bare numbers.
function statusColorBase() {
  const root = {};
  const dark = {};
  for (const [key, theme] of Object.entries(STATUS_SOLID)) {
    root[`--status-fill-${key}`] = rgbTriplet(theme.light.fill);
    root[`--status-on-${key}`] = rgbTriplet(theme.light.on);
    dark[`--status-fill-${key}`] = rgbTriplet(theme.dark.fill);
    dark[`--status-on-${key}`] = rgbTriplet(theme.dark.on);
  }
  for (const [key, { light, dark: darkValue }] of Object.entries(STATUS_TINT_OPACITY)) {
    root[`--status-tint-opacity-${key}`] = String(light);
    dark[`--status-tint-opacity-${key}`] = String(darkValue);
  }
  // Text versions (text-accent, text-status-*): darker in light mode so they stay readable.
  for (const [key, theme] of Object.entries(TEXT_COLORS)) {
    root[`--text-${key}`] = rgbTriplet(theme.light);
    dark[`--text-${key}`] = rgbTriplet(theme.dark);
  }
  root['--on-accent'] = rgbTriplet(ON_ACCENT.light);
  dark['--on-accent'] = rgbTriplet(ON_ACCENT.dark);
  return { ':root': root, '.dark': dark };
}

const TINT_HEX = { red: STATUS_COLORS_HEX.red, blue: STATUS_COLORS_HEX.blue, green: STATUS_COLORS_HEX.green, yellow: STATUS_COLORS_HEX.orange };
const statusCards = {};
for (const key of Object.keys(STATUS_SOLID)) {
  statusCards[`card-${key}`] = `rgb(var(--status-fill-${key}) / <alpha-value>)`;
  statusCards[`card-ring-${key}`] = `rgb(var(--status-fill-${key}) / <alpha-value>)`;
  statusCards[`on-${key}`] = `rgb(var(--status-on-${key}) / <alpha-value>)`;
  // the fill a shade darker, for hover and press (instead of HeroUI's grey)
  statusCards[`card-hover-${key}`] = `color-mix(in srgb, rgb(var(--status-fill-${key})) 86%, #000)`;
  statusCards[`tint-${key}`] = `rgb(${rgbTriplet(TINT_HEX[key])} / var(--status-tint-opacity-${key}))`;
}

const textVar = (key) => `rgb(var(--text-${key}) / <alpha-value>)`;

module.exports = {
  darkMode: ["class"],
  content: [
    "./src/**/*.{js,ts,jsx,tsx,mdx}",
    "./core/src/**/*.{js,ts,jsx,tsx,mdx}",
    "./node_modules/@heroui/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    // Padding scales with the UI style's density (--ui-pad-scale).
    padding: scaledPadding,
    extend: {
      colors: {
        /* ── App Design Tokens ─────────────────────────────────── */

        // Surface palette — dark-mode background & text hierarchy
        // the brand palette (globals.css --brand-*): marketing pages and the home page
        brand: {
          surface: 'hsl(var(--brand-surface) / <alpha-value>)',
          line:    'hsl(var(--brand-line) / <alpha-value>)',
          muted:   'hsl(var(--brand-muted) / <alpha-value>)',
          signal:  'hsl(var(--brand-signal) / <alpha-value>)',
          live:    'hsl(var(--brand-live) / <alpha-value>)',
        },
        surface: {
          DEFAULT:  'hsl(var(--surface-text) / <alpha-value>)',
          light:    'hsl(var(--surface-text-strong) / <alpha-value>)',
          faint:    'hsl(var(--surface-text-muted) / <alpha-value>)',
          liner:    'hsl(var(--surface-border) / <alpha-value>)',
          deep:     'hsl(var(--surface-bg-1) / <alpha-value>)',
          deeper:   'hsl(var(--surface-bg-2) / <alpha-value>)',
          deeperer: 'hsl(var(--surface-bg-3) / <alpha-value>)',
          deepest:  'hsl(var(--surface-bg-0) / <alpha-value>)',
          base:     'hsl(var(--surface-bg-2) / <alpha-value>)',
        },

        // Accent — primary action & brand highlight colour
        accent: {
          DEFAULT:    textVar('accent'),  // fills, lines and text all take the theme's one accent
          foreground: 'rgb(var(--on-accent) / <alpha-value>)',  // text on accent backgrounds
        },

        // Semantic status colours: see src/lib/colorTokens.js. 'card-*' are the
        // solid fills (chips' status buttons, status selects), 'card-ring-*' the
        // same colour for outlines, 'on-*' the text on a fill and 'tint-*' the
        // faint backgrounds that stay (busy rows and menu items). Each reads a
        // CSS custom property from statusColorBase, so it follows the theme.
        status: {
          red:    STATUS_COLORS_HEX.red,     // errors, danger, destructive actions
          green:  STATUS_COLORS_HEX.green,   // success, active indicators
          blue:   STATUS_COLORS_HEX.blue,    // informational, selected states
          orange: STATUS_COLORS_HEX.orange,  // non-lead members, equipment runs (gold/amber)
          alarm:  STATUS_COLORS_HEX.alarm,   // true orange — pending-call blinking alarm
          ...statusCards,
        },

        /* ── Radix / shadcn-ui primitives (CSS-variable based) ── */
        // These power the few shadcn components still in use
        // (dropdown-menu, resizable)
        card: {
          DEFAULT:    'hsl(var(--card))',
          foreground: 'hsl(var(--card-foreground))',
        },
        popover: {
          DEFAULT:    'hsl(var(--popover))',
          foreground: 'hsl(var(--popover-foreground))',
        },
        muted: {
          DEFAULT:    'hsl(var(--muted))',
          foreground: 'hsl(var(--muted-foreground))',
        },
        destructive: {
          DEFAULT:    'hsl(var(--destructive))',
          foreground: 'hsl(var(--destructive-foreground))',
        },
        border: 'hsl(var(--border))',
        input:  'hsl(var(--input))',
        ring:   'hsl(var(--ring))',
      },

      // Text reads the per-theme versions above; status fills (bg-status-*) keep the bright colours.
      textColor: {
        status: { red: textVar('red'), green: textVar('green'), blue: textVar('blue'), orange: textVar('orange'), alarm: textVar('alarm') },
      },

      /* ── Border Radius & fonts ───────────────────────────── */
      // Shared with the other Tailwind config via src/lib/designTokens.js:
      // every rounded-* tier reads one --ui-radius (so corners match across
      // Tailwind, HeroUI and shadcn components) and font-sans/font-mono read
      // the UI style's fonts. Tune the values in src/styles/ui-style.css.
      borderRadius: BORDER_RADIUS,
      fontFamily: FONT_FAMILY,

      /* ── Animations ──────────────────────────────────────── */
      animation: {
        aurora: 'aurora 92s linear infinite',
        'pending-alarm': 'pending-alarm 1.1s ease-in-out infinite',
      },
      keyframes: {
        aurora: {
          from: { transform: 'translate3d(0, 0, 0) scale(1.06)' },
          to:   { transform: 'translate3d(-14%, 0, 0) scale(1.06)' },
        },
        // Fast fade of the fill between the default grey liner and the alarm orange, used by the Pending
        // call chip once it's been waiting and by the active Surge button. Only the fill pulses: the
        // outline holds the alarm orange (surgeAlarmClass sets it).
        'pending-alarm': {
          '0%, 100%': {
            backgroundColor: 'hsl(var(--surface-border) / 0.3)',
          },
          '50%': {
            backgroundColor: `rgb(${rgbTriplet(STATUS_COLORS_HEX.alarm)} / 0.45)`,
          },
        },
      },
    },
  },
  plugins: [
    function ({ addBase }) {
      addBase(statusColorBase());
    },
    heroui({
      layout: {
        // Same --ui-radius as every rounded-* utility (src/lib/designTokens.js).
        radius: HEROUI_RADIUS,
      },
      themes: {
        light: {
          colors: {
            // The light theme's accent (TEXT_COLORS.accent in colorTokens.js). HeroUI's flat/light variants read
            // the numbered shades, not just DEFAULT, so they are all set.
            primary: {
              50: "#eaf3fb",
              100: "#d0e3f6",
              200: "#a3c8ec",
              300: "#6fa6dd",
              400: "#2f7cc4",
              500: "#0050a0",
              600: "#004588",
              700: "#003a72",
              800: "#002e5b",
              900: "#002244",
              DEFAULT: TEXT_COLORS.accent.light,
              foreground: ON_ACCENT.light,
            },
            // Reads both as text on the page and as a fill under its foreground (HeroUI's own pink-red does neither at 4.5:1).
            danger: { DEFAULT: "#9c2424", foreground: "#ffffff" },
            background: "#f0f0ef", // the page (bg-surface-deepest), which short pages don't cover
            foreground: { DEFAULT: "#111827", 400: "#57575f", 500: "#57575f" },
          },
        },
        dark: {
          colors: {
            // Matches --surface-bg-1 (hsl(240 3% 9%)) — the same dark grey
            // as the dispatch panels' background (bg-surface-deep).
            // HeroUI's flat/light/etc. variants read the numbered shades
            // (bg-primary-100, hover:bg-primary-50, ...), not just DEFAULT —
            // without them, those variants silently fall back to HeroUI's
            // built-in blue scale. Reuses HeroUI's own dark-mode zinc/grey
            // ramp (its "default" color) so every shade stays visually
            // consistent with the rest of the dark theme.
            primary: {
              50: "#18181b",
              100: "#27272a",
              200: "#3f3f46",
              300: "#52525b",
              400: "#71717a",
              500: "#a1a1aa",
              600: "#d4d4d8",
              700: "#e4e4e7",
              800: "#f4f4f5",
              900: "#fafafa",
              DEFAULT: "#161618",
              foreground: "#f4f4f5",
            },
            danger: { DEFAULT: "#e56a6a", foreground: "#111827" },
            background: "#0d0d0e",
            foreground: "#faf9f5",
          },
        },
      },
    }),
  ],
};
