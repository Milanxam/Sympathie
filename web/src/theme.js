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
 * Optional: update `web/index.html` <meta name="theme-color"> to match
 * `palette.bg` (used before JS loads on mobile browsers).
 */

// ---------------------------------------------------------------------------
// Presets — copy a block, rename it, tweak hex values, set `activeTheme`.
// ---------------------------------------------------------------------------

// The twelve palette colors. Page, sheets, cards, players, avatars and charts
// all draw from these, so changing a value here recolors the whole app.
export const themeColors = {
  blush: "#e9cfc9",
  rose: "#d79a9f",
  red: "#cf6a6f",
  orange: "#e3a062",
  yellow: "#dba623",
  lime: "#b9c26a",
  sage: "#a9b79a",
  aqua: "#9fc4c0",
  teal: "#7ea1a8",
  lilac: "#cfc8da",
  purple: "#9c94b5",
  tan: "#c7b89a",
  beige: "#ece3d0",
  cream: "#fbf7ec",
  ink: "#2b271b",
};

export const presets = {
  /** Warm beige paper. Text stays dark olive-brown. */
  earthy: {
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
    accentHover: "#c4921a",
    accentSoft: "#f4dfb4",
    accentText: "#72500c",
    accentDark: themeColors.tan,
    olive: "#6b6c4b",
    success: "#4f6a33",
    successSoft: themeColors.sage,
    warning: "#85601a",
    danger: "#a8432f",
    dangerHover: "#8a3524",
    shadow: themeColors.ink,
    onAccent: themeColors.ink,
    onDark: "#fffaf0",
    overlay: "rgba(43, 39, 27, 0.6)",
    chart: [
      themeColors.yellow,
      themeColors.teal,
      themeColors.rose,
      themeColors.lime,
      themeColors.purple,
      themeColors.orange,
    ],
    avatar: [
      themeColors.orange,
      themeColors.teal,
      themeColors.rose,
      themeColors.lime,
      themeColors.purple,
      themeColors.yellow,
      themeColors.aqua,
      themeColors.tan,
    ],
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

// Distinct hues first (red, green, blue, yellow, orange, then the rest), so the
// five cards of a round never look alike.
export const toneOrder = [
  themeColors.red,
  themeColors.lime,
  themeColors.teal,
  themeColors.yellow,
  themeColors.orange,
  themeColors.rose,
  themeColors.purple,
  themeColors.sage,
  themeColors.aqua,
  themeColors.tan,
];

// Players use the same hues washed out toward cream, so a player's color is
// never mistaken for a card's.
function pastel(hex, amount = 0.52) {
  const mix = (a, b) => Math.round(a + (b - a) * amount);
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const to = (n) => n.toString(16).padStart(2, "0");
  return `#${to(mix(r, 255))}${to(mix(g, 250))}${to(mix(b, 240))}`;
}

export const playerToneOrder = [
  themeColors.orange,
  themeColors.teal,
  themeColors.rose,
  themeColors.lime,
  themeColors.purple,
  themeColors.yellow,
  themeColors.aqua,
  themeColors.red,
  themeColors.sage,
  themeColors.tan,
].map((color) => pastel(color));

// The selected deck wears a soft version of a card color.
export const deckToneOrder = toneOrder.map((color) => pastel(color, 0.42));

export const sectionTones = [themeColors.yellow, themeColors.teal, themeColors.rose, themeColors.lime];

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
export const palette = presets[activeTheme] ?? presets.earthy;

// ---------------------------------------------------------------------------
// CSS custom properties (used by index.css + runtime meta tag)
// ---------------------------------------------------------------------------

export function cssVariables(p = palette) {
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
    "--tone-blush": pastel(themeColors.orange, 0.45),
    "--tone-sage": pastel(themeColors.aqua, 0.4),
    "--tone-rose": pastel(themeColors.rose, 0.35),
    "--tone-mix": pastel(themeColors.lime, 0.45),
  };
  (p.chart || []).forEach((color, i) => {
    vars[`--color-chart-${i}`] = color;
  });
  (p.avatar || []).forEach((color, i) => {
    vars[`--color-avatar-${i}`] = color;
  });
  return vars;
}

/** Read a resolved CSS custom property (for SVG/canvas APIs that need hex). */
export function getCssColor(name) {
  if (typeof document === "undefined") return "";
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

/** Call once at startup — sets CSS vars + mobile theme-color meta tag. */
export function applyTheme(p = palette) {
  const root = document.documentElement;
  Object.entries(cssVariables(p)).forEach(([key, value]) => {
    root.style.setProperty(key, value);
  });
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
