/**
 * SYMPATHIE — COLOR TEMPLATE
 * ==========================
 * Change the look of the whole app by editing ONE place:
 *
 *   1. Pick a preset below (or duplicate one and tweak the hex values)
 *   2. Set `activeTheme` to that preset's name
 *   3. Save — Tailwind classes, CSS variables, QR codes, charts, and avatars
 *      all follow automatically.
 *
 * The Polaroid palette colors, plus beige (page), cream (sheets) and ink (text),
 * live in `themeColors` below and can also be changed while the app runs:
 *   sympathieTheme.set({ red: "#d9534f" })   // in the browser console
 *   sympathieTheme.reset()
 *
 * Optional: update `web/index.html` <meta name="theme-color"> to match
 * `palette.bg` (used before JS loads on mobile browsers).
 */

// ---------------------------------------------------------------------------
// Presets — copy a block, rename it, tweak hex values, set `activeTheme`.
// ---------------------------------------------------------------------------

// Polaroid palette. Page stays beige; cards, players, avatars and accents draw
// from these hues, so changing a value here recolors the interactive UI.
export const themeColors = {
  aqua: "#9bd5d8",
  cyan: "#88d7da",
  turquoise: "#53bfcc",
  blue: "#4692bb",
  sky: "#79a5c8",
  ice: "#c6dfe2",
  mint: "#96d4bf",
  foam: "#daf1e1",
  sage: "#e3ebb7",
  lime: "#ced986",
  yellow: "#eccd85",
  apricot: "#f3bc72",
  peach: "#edb18c",
  coral: "#f49963",
  terracotta: "#f48068",
  red: "#e15d5e",
  rose: "#f0b0a9",
  blush: "#f3bec7",
  pink: "#f6a5b4",
  magenta: "#ee82a1",
  mauve: "#e1b9c6",
  lilac: "#d0b8de",
  taupe: "#d0c7be",
  stone: "#dfdad9",
  // Kept for page / sheets / text — not from the Polaroid row swatches.
  beige: "#ece3d0",
  cream: "#fbf7ec",
  ink: "#2b271b",
  // Aliases used by accent / border / chart slots in the earthy preset.
  orange: "#f3bc72",
  teal: "#53bfcc",
  purple: "#d0b8de",
  tan: "#d0c7be",
};

const defaultColors = { ...themeColors };
const PALETTE_KEY = "sympathie.palette";
const HEX = /^#[0-9a-f]{6}$/i;

function customColors() {
  return Object.fromEntries(
    Object.entries(themeColors).filter(([key, value]) => value.toLowerCase() !== defaultColors[key].toLowerCase())
  );
}

function adopt(overrides) {
  Object.entries(overrides || {}).forEach(([key, value]) => {
    if (key in defaultColors && HEX.test(value)) themeColors[key] = value;
  });
}

if (typeof localStorage !== "undefined") {
  try {
    adopt(JSON.parse(localStorage.getItem(PALETTE_KEY) || "{}"));
  } catch {
    /* ignore a broken saved palette */
  }
}

/**
 * Change palette colors on the fly, e.g. in the browser console:
 *   sympathieTheme.set({ red: "#d9534f", beige: "#efe6d2" })
 * Cards, players, decks, page and sheets all follow at once. The change is
 * remembered on this device; sympathieTheme.reset() restores the defaults.
 */
export function setPalette(overrides = {}) {
  adopt(overrides);
  try {
    localStorage.setItem(PALETTE_KEY, JSON.stringify(customColors()));
  } catch {
    /* storage blocked */
  }
  applyTheme();
}

export function resetPalette() {
  Object.assign(themeColors, defaultColors);
  try {
    localStorage.removeItem(PALETTE_KEY);
  } catch {
    /* storage blocked */
  }
  applyTheme();
}

export const presets = {
  /** Warm beige paper. Text stays dark olive-brown. Built from the live palette. */
  get earthy() {
    return {
    mode: "light",
    bg: themeColors.beige,
    surface: themeColors.cream,
    surfaceMuted: "#f6f0e1",
    border: themeColors.tan,
    text: themeColors.ink,
    textSoft: "#47412c",
    textMuted: "#5c5439",
    textFaint: "#665e44",
    accent: themeColors.yellow,
    accentHover: "#d4b06a",
    seePro: "#e4d0a0",
    seeProHover: "#d4c08c",
    accentSoft: "#f5e6c4",
    accentText: "#6e5520",
    accentDark: themeColors.taupe,
    olive: "#6b6c4b",
    success: "#4f6a33",
    successSoft: themeColors.mint,
    warning: "#85601a",
    danger: "#a8432f",
    dangerHover: "#8a3524",
    shadow: themeColors.ink,
    onAccent: themeColors.ink,
    onDark: "#fffaf0",
    overlay: "rgba(43, 39, 27, 0.6)",
    chart: [
      themeColors.yellow,
      themeColors.turquoise,
      themeColors.magenta,
      themeColors.lime,
      themeColors.lilac,
      themeColors.coral,
    ],
    avatar: [
      themeColors.coral,
      themeColors.turquoise,
      themeColors.magenta,
      themeColors.lime,
      themeColors.lilac,
      themeColors.yellow,
      themeColors.mint,
      themeColors.apricot,
    ],
    };
  },
  /** Example: cool ocean — uncomment `activeTheme` below to try it */
  ocean: {
    mode: "light",
    bg: "#E8F4F8",
    surface: "#D4EAF2",
    surfaceMuted: "#C5E3ED",
    border: "#9EC9DC",
    text: "#1A3A4A",
    textSoft: "#2A4F62",
    textMuted: "#5A7F92",
    textFaint: "#7A9FB0",
    accent: "#3B9BBF",
    accentHover: "#2E7E9C",
    seePro: "#6aafc6",
    seeProHover: "#5a9bb3",
    accentSoft: "#6BB8D4",
    accentText: "#2E7E9C",
    accentDark: "#1F5F78",
    olive: "#4A8F6F",
    success: "#3D9B6E",
    successSoft: "#52B080",
    warning: "#E0A030",
    danger: "#D45A45",
    dangerHover: "#B84A38",
    shadow: "#0F2A36",
    onAccent: "#FFFFFF",
    onDark: "#E8F4F8",
    overlay: "rgba(26, 58, 74, 0.88)",
    chart: ["#3B9BBF", "#4A8F6F", "#2E7E9C", "#3D9B6E", "#D45A45", "#1F5F78"],
    avatar: [
      "#3B9BBF",
      "#4A8F6F",
      "#2E7E9C",
      "#3D9B6E",
      "#1F5F78",
      "#6BB8D4",
      "#52B080",
      "#D45A45",
    ],
  },

  /** Example: dark lounge */
  midnight: {
    mode: "dark",
    bg: "#1A1625",
    surface: "#252033",
    surfaceMuted: "#2E2840",
    border: "#3D3555",
    text: "#F0EBF5",
    textSoft: "#D8D0E5",
    textMuted: "#9A8FB0",
    textFaint: "#7A6F95",
    accent: "#9B7FD4",
    accentHover: "#B49AE8",
    seePro: "#a994d0",
    seeProHover: "#b8a6dc",
    accentSoft: "#7A63B0",
    accentText: "#C4AEFF",
    accentDark: "#6B52A0",
    olive: "#6BAF7F",
    success: "#5CB87A",
    successSoft: "#72D090",
    warning: "#E8B84A",
    danger: "#E06B6B",
    dangerHover: "#C85555",
    shadow: "#0D0A14",
    onAccent: "#1A1625",
    onDark: "#F0EBF5",
    overlay: "rgba(13, 10, 20, 0.92)",
    chart: ["#9B7FD4", "#6BAF7F", "#B49AE8", "#5CB87A", "#E06B6B", "#6B52A0"],
    avatar: [
      "#9B7FD4",
      "#6BAF7F",
      "#B49AE8",
      "#5CB87A",
      "#6B52A0",
      "#E8B84A",
      "#E06B6B",
      "#7A63B0",
    ],
  },
};

// ---------------------------------------------------------------------------
// Active theme — change this one line to switch presets
// ---------------------------------------------------------------------------

export const activeTheme = "earthy";

// Which palette colors the cards and players take, in order. Distinct hues come
// first (red, green, blue, yellow, coral), so the five cards of a round never
// look alike. Tones are CSS variables, so a palette change shows up everywhere
// without a reload.
export const cardToneNames = [
  "red",
  "lime",
  "turquoise",
  "yellow",
  "coral",
  "magenta",
  "blue",
  "mint",
  "apricot",
  "lilac",
];
export const playerToneNames = [
  "coral",
  "turquoise",
  "magenta",
  "lime",
  "lilac",
  "yellow",
  "mint",
  "red",
  "blue",
  "apricot",
  "pink",
  "peach",
  "sky",
  "sage",
  "mauve",
  "cyan",
];

export const toneOrder = cardToneNames.map((_, i) => `var(--card-${i})`);
export const playerToneOrder = playerToneNames.map((_, i) => `var(--player-${i})`);
// The selected deck wears a soft version of a card color.
export const deckToneOrder = cardToneNames.map((_, i) => `var(--deck-${i})`);

// A palette color washed out toward cream: `amount` is how much cream is mixed in.
function pastelMix(name, amount) {
  return `color-mix(in srgb, var(--c-${name}) ${Math.round((1 - amount) * 100)}%, #fffaf0)`;
}
export const sectionTones = [themeColors.yellow, themeColors.turquoise, themeColors.magenta, themeColors.lime];

export const swatches = playerToneOrder;

export function swatchFor(key) {
  const text = String(key || "");
  let hash = 0;
  for (let i = 0; i < text.length; i += 1) {
    hash = (hash * 31 + text.charCodeAt(i)) | 0;
  }
  return swatches[Math.abs(hash) % swatches.length];
}

export function swatchInk() {
  return themeColors.ink;
}

/** Gives every key its own color (up to 10 before any repeat). Order of `keys` decides. */
export function assignTones(keys, order = toneOrder) {
  const map = {};
  [...new Set(keys)].forEach((key, i) => {
    map[key] = order[i % order.length];
  });
  return map;
}
export function currentPalette() {
  return presets[activeTheme] ?? presets.earthy;
}

export const palette = currentPalette();

// ---------------------------------------------------------------------------
// CSS custom properties (used by index.css + runtime meta tag)
// ---------------------------------------------------------------------------

export function cssVariables(p = currentPalette()) {
  const vars = {
    "--color-bg": p.bg,
    "--color-surface": p.surface,
    "--color-surface-muted": p.surfaceMuted,
    "--color-border": p.border,
    "--color-text": p.text,
    "--color-text-soft": p.textSoft,
    "--color-text-muted": p.textMuted,
    "--color-text-faint": p.textFaint,
    "--color-accent": p.accent,
    "--color-accent-hover": p.accentHover,
    "--color-see-pro": p.seePro,
    "--color-see-pro-hover": p.seeProHover,
    "--color-accent-text": p.accentText,
    "--color-accent-soft": p.accentSoft,
    "--color-accent-dark": p.accentDark,
    "--color-olive": p.olive,
    "--color-success": p.success,
    "--color-success-soft": p.successSoft,
    "--color-warning": p.warning,
    "--color-danger": p.danger,
    "--color-danger-hover": p.dangerHover,
    "--color-on-accent": p.onAccent,
    "--color-on-dark": p.onDark,
    "--color-overlay": p.overlay,
    "--color-shadow": p.shadow,
    "--tone-blush": pastelMix("peach", 0.68),
    "--tone-sage": pastelMix("mint", 0.64),
    "--tone-rose": pastelMix("magenta", 0.6),
    "--tone-mix": pastelMix("lime", 0.45),
    "--tone-lilac": pastelMix("lilac", 0.66),
  };
  (p.chart || []).forEach((color, i) => {
    vars[`--color-chart-${i}`] = color;
  });
  (p.avatar || []).forEach((color, i) => {
    vars[`--color-avatar-${i}`] = color;
  });
  Object.entries(themeColors).forEach(([name, value]) => {
    vars[`--c-${name}`] = value;
  });
  cardToneNames.forEach((name, i) => {
    vars[`--card-${i}`] = `var(--c-${name})`;
    vars[`--deck-${i}`] = pastelMix(name, 0.62);
  });
  playerToneNames.forEach((name, i) => {
    vars[`--player-${i}`] = pastelMix(name, 0.62);
  });
  return vars;
}

/** Read a resolved CSS custom property (for SVG/canvas APIs that need hex). */
export function getCssColor(name) {
  if (typeof document === "undefined") return "";
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

/** Call once at startup — sets CSS vars + mobile theme-color meta tag. */
export function applyTheme(p = currentPalette()) {
  const root = document.documentElement;
  Object.entries(cssVariables(p)).forEach(([key, value]) => {
    root.style.setProperty(key, value);
  });
  if (typeof window !== "undefined") {
    window.sympathieTheme = { set: setPalette, reset: resetPalette, colors: themeColors };
  }
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", p.bg);
}

// ---------------------------------------------------------------------------
// Tailwind color map — every utility points at CSS variables so runtime
// applyTheme() updates the whole app (not just semantic utility classes).
// ---------------------------------------------------------------------------

const c = {
  bg: "var(--color-bg)",
  surface: "var(--color-surface)",
  surfaceMuted: "var(--color-surface-muted)",
  border: "var(--color-border)",
  text: "var(--color-text)",
  textSoft: "var(--color-text-soft)",
  textMuted: "var(--color-text-muted)",
  textFaint: "var(--color-text-faint)",
  accent: "var(--color-accent)",
  accentSoft: "var(--color-accent-soft)",
  accentText: "var(--color-accent-text)",
  accentDark: "var(--color-accent-dark)",
  success: "var(--color-success)",
  successSoft: "var(--color-success-soft)",
  warning: "var(--color-warning)",
  danger: "var(--color-danger)",
  dangerHover: "var(--color-danger-hover)",
  shadow: "var(--color-shadow)",
  olive: "var(--color-olive)",
};

export function toTailwindColors() {
  return {
    cream: c.bg,
    tan: c.surface,
    sand: c.surfaceMuted,
    sage: c.border,
    caramel: c.accent,
    clay: c.accentText,
    olive: c.olive,
    ink: c.text,

    // Slate scale: high numbers = backgrounds, low numbers = text.
    slate: {
      100: c.text,
      200: c.textSoft,
      300: c.textSoft,
      400: c.textMuted,
      500: c.textFaint,
      600: c.border,
      700: c.border,
      800: c.surfaceMuted,
      900: c.surface,
      950: c.bg,
    },
    violet: {
      200: c.accentDark,
      300: c.accentText,
      400: c.border,
      500: c.accent,
      600: c.accentSoft,
      900: c.shadow,
    },
    fuchsia: {
      400: c.accent,
      500: c.accent,
      600: c.accentSoft,
    },
    emerald: {
      300: c.success,
      400: c.success,
      500: c.successSoft,
    },
    amber: {
      200: c.accentText,
      300: c.accentText,
      400: c.warning,
      500: c.accent,
      950: c.text,
    },
    rose: {
      400: c.dangerHover,
      500: c.danger,
      600: c.dangerHover,
    },
    indigo: {
      500: c.accentDark,
    },
  };
}
