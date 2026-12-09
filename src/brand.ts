import MARKS from "./brand-marks.json";

// Dexponent logo versions (same switch as the marketing site, web-v3/src/lib/brand.ts).
// Every logo in the app and on /design reads from here, so changing versions is this one line.
// "2.0" is the previous mark; "2.1" the current one.
//   public/brand/dexpo_logo_<version>/  holds that version's files (same names in every version)
//   src/brand-marks.json                holds its geometry for the inline brand loader
export type LogoVersion = keyof typeof MARKS;
export const LOGO_VERSIONS = Object.keys(MARKS) as LogoVersion[];
export const LOGO_VERSION: LogoVersion = "2.1";

export const brandDir = (v: LogoVersion = LOGO_VERSION) => `/brand/dexpo_logo_${v}`;
const DIR = brandDir();

export const BRAND = {
  /** primary mark: green gradient with the shimmer (sidebar, top bar, loaders) */
  logo: `${DIR}/dex-logo.svg`,
  /** white mark: on green, photos or busy backgrounds */
  white: `${DIR}/dex-icon-white.svg`,
  /** static gradient mark (favicon, small sizes, embeds) */
  mark: `${DIR}/dexponent-mark.svg`,
  /** mark cropped to its own bounds (auth panel) */
  cropped: `${DIR}/logo-mark.svg`,
  appIcon: `${DIR}/dex-app-icon.svg`,
  appIcon180: `${DIR}/dex-app-icon-180.png`,
  appIcon512: `${DIR}/dex-app-icon-512.png`,
} as const;

export const MARK = MARKS[LOGO_VERSION];

/** SVG transform that fits the active mark's bounds into `box` (same aspect for every version). */
export function fitMark(box: { x: number; y: number; w: number; h: number }) {
  const b = MARK.bbox;
  const s = Math.min(box.w / b.w, box.h / b.h);
  const tx = box.x + (box.w - b.w * s) / 2 - b.x * s;
  const ty = box.y + (box.h - b.h * s) / 2 - b.y * s;
  return `translate(${tx.toFixed(4)} ${ty.toFixed(4)}) scale(${s.toFixed(6)})`;
}
