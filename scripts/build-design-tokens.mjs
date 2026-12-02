/**
 * Builds docs/design-system/tokens.json (and public/design-tokens.json for download) from the code.
 *
 * Source of truth:
 * - Colour + font tokens: CSS variables in src/app/globals.css (`:root` = dark, `:root[data-theme="light"]`).
 * - Allocation chart palette: ALLOCATION_COLORS in src/components/manage-dtf.tsx.
 * - Scales (type, spacing, radius, z-index, breakpoints, motion) are NOT CSS variables in the code;
 *   they're the conventions in use (most frequent values in globals.css), marked `"kind": "convention"`.
 *
 * Run: npm run tokens
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const css = readFileSync(resolve(root, "src/app/globals.css"), "utf8");
const manage = readFileSync(resolve(root, "src/components/manage-dtf.tsx"), "utf8");

function vars(selector) {
  const start = css.indexOf(`${selector} {`);
  if (start < 0) throw new Error(`Missing ${selector} block in globals.css`);
  const body = css.slice(start, css.indexOf("}", start));
  return Object.fromEntries([...body.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
}

const dark = vars(":root");
const light = { ...dark, ...vars(':root[data-theme="light"]') };
const palette = manage.match(/ALLOCATION_COLORS = (\[[^\]]+\])/);
if (!palette) throw new Error("ALLOCATION_COLORS not found in manage-dtf.tsx");

const COLOR_ROLES = {
  "--background": "Page background",
  "--sidebar": "Left navigation background",
  "--surface": "Cards, panels, dialogs",
  "--surface-elevated": "Card inside a card, inputs, chips, hover fills",
  "--border": "Divider lines and form-control outlines (never cards)",
  "--border-soft": "Faint dividers inside dense tables",
  "--text-primary": "Headings, values, button text",
  "--text-secondary": "Body copy",
  "--text-muted": "Labels, hints, captions, placeholders",
  "--accent": "Brand green: primary actions, active state, links, positive values, Long/Buy",
  "--accent-hover": "Hover on accent elements",
  "--accent-dim": "Accent tint: selected chips, success notes, active badges",
  "--success": "Positive values and success states (same as --accent in dark)",
  "--warning": "Pending, under review, cautions",
  "--danger": "Errors, negative values, Short/Sell, destructive actions",
  "--purple": "Index DTF logos; fee rows; info badges",
  "--pink": "Spot DTF tags and logos",
  "--shadow": "Floating layers only (menus, dialogs, toasts)",
};

const colorKeys = Object.keys(dark).filter((k) => !k.startsWith("--font"));
const tokens = {
  $meta: {
    name: "Dexponent dashboard design tokens",
    source: ["src/app/globals.css", "src/components/manage-dtf.tsx (ALLOCATION_COLORS)", "src/app/layout.tsx (fonts)"],
    generatedBy: "scripts/build-design-tokens.mjs (npm run tokens)",
    note: "Colours and fonts are CSS variables. Scales marked kind=convention are the values in use, not variables.",
  },
  color: Object.fromEntries(
    colorKeys.map((k) => [k, { cssVar: k, dark: dark[k], light: light[k], role: COLOR_ROLES[k] ?? "" }]),
  ),
  category: {
    kind: "mapping",
    note: "Inconsistent in code: type tags use --accent for Index, DTF logos use --purple (see CHANGELOG-SUMMARY).",
    typeTag: { source: ".dtf-type", INDEX: "--accent", SPOT: "--pink", PERPETUAL: "--accent" },
    logo: { source: ".dtf-logo", INDEX: "--purple", SPOT: "--pink", PERPETUAL: "--accent" },
  },
  chart: {
    up: "--success",
    down: "--danger",
    axisText: "--text-muted",
    crosshairText: "--text-secondary",
    grid: "--border",
    allocation: { source: "ALLOCATION_COLORS", values: JSON.parse(palette[1]) },
  },
  font: {
    ui: { cssVar: "--font-ui", value: dark["--font-ui"], family: "Geist (fallback Inter, then system)" },
    code: { cssVar: "--font-code", value: dark["--font-code"], family: "Geist Mono (fallback ui-monospace, SF Mono, Consolas)" },
    brand: { cssVar: "--font-brand", family: "Anuphan, wordmark only" },
    numeric: { property: "font-variant-numeric", value: "tabular-nums", use: "All numbers in tables, stats and inputs" },
  },
  typeScale: {
    kind: "convention",
    pageTitle: { size: "32px (20px ≤700px)", weight: 600 },
    sectionTitle: { size: "16–20px", weight: 600 },
    body: { size: "14px", weight: 400, lineHeight: 1.6 },
    secondary: { size: "12–13px", weight: 400 },
    label: { size: "11px", weight: 500, transform: "uppercase", letterSpacing: ".07em", font: "--font-code" },
    navItem: { size: "13px", weight: 600 },
    bigNumber: { size: "24–34px", weight: 600 },
    weights: [400, 500, 600, 700],
  },
  spacing: { kind: "convention", scale: [2, 4, 6, 8, 10, 12, 16, 18, 20, 24, 32], unit: "px", cardPadding: "20–24px", cardGap: "18px", fieldGap: "8px" },
  radius: { kind: "convention", chip: "999px", control: "8–10px", input: "10–12px", card: "16–18px", dialog: "18–20px", avatar: "50%" },
  shadow: {
    kind: "convention",
    float: { cssVar: "--shadow", dark: dark["--shadow"], light: light["--shadow"] },
    dialog: "0 30px 80px #0008",
    focusRing: "0 0 0 3px var(--accent-dim)",
    selectedRing: "0 0 0 2px var(--accent)",
    cards: "none (cards have no shadow and no border)",
  },
  breakpoint: { kind: "convention", wide: "1180px", tablet: "1050px", mobile: "760px", small: "520px", note: "max-width media queries; ~20 one-off values exist (see CHANGELOG-SUMMARY tech debt)" },
  zIndex: { kind: "convention", tooltip: 40, menu: 50, assistant: 85, sideLayer: 90, tradeSettings: 240, notices: 280, toasts: 300 },
  motion: {
    kind: "convention",
    fast: ".15–.2s ease-out (hover, tabs, toggles)",
    panel: ".22–.35s cubic-bezier(.2,.8,.2,1) (dialogs, toasts, panels)",
    reducedMotion: "prefers-reduced-motion: reduce stops or slows decorative animation",
  },
};

const json = `${JSON.stringify(tokens, null, 2)}\n`;
for (const out of ["docs/design-system/tokens.json", "public/design-tokens.json"]) {
  const file = resolve(root, out);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, json);
  console.log(`wrote ${out}`);
}
