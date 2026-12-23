"use client";
import { useId, type ReactNode } from "react";
import { toUnits, unitPrice } from "@/domain/dtf-portfolio";
import { ageInDays, dtfUtilization, type PublicDtf } from "@/domain/dtf";
import { formatPct, formatSignedPct, MISSING, toneOf } from "@/domain/format";
import type { ReturnMetric } from "@/domain/position-metrics";
import type { StrategyType } from "@/domain/strategy";
import { useApp } from "./provider";
import { AssetIcon } from "./ui";

export const typeLabel: Record<StrategyType, string> = { INDEX: "Index", SPOT: "Spot", PERPETUAL: "Perpetual", DEGEN: "Degen", REBALANCED: "Rebalanced", SUPER: "Super" };

export const signedPct = (value: number, digits = 2) => `${value > 0 ? "+" : value < 0 && Number(Math.abs(value).toFixed(digits)) !== 0 ? "−" : ""}${Math.abs(value).toFixed(digits)}%`;

export const usd = (value: number, digits = 2) =>
  value.toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: digits, maximumFractionDigits: digits });

export const signedUsd = (value: number) => `${value < 0 ? "−" : "+"}${usd(Math.abs(value))}`;

/** An amount in token units: 2 decimals for stablecoins, up to 4 for tokens like SOL. */
export const tokenAmount = (value: number, asset: string) => {
  if (unitPrice(asset) === 1) return `${value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${asset}`;
  // Tiny SOL amounts (fees) keep two significant digits instead of rounding to 0.00.
  const tiny = value !== 0 && Math.abs(value) < 0.001;
  return `${value.toLocaleString("en-US", tiny ? { maximumSignificantDigits: 2 } : { minimumFractionDigits: 2, maximumFractionDigits: 4 })} ${asset}`;
};

/** A USD amount shown in the deposit token (same number for stablecoins; converted for SOL). */
export const usdAsToken = (usd: number, asset: string) => tokenAmount(toUnits(usd, asset), asset);

export function DtfLogo({ dtf, size = "md" }: { dtf: PublicDtf; size?: "sm" | "md" | "lg" | "xl" }) {
  const app = useApp();
  const icon = dtf.farmId ? app.farms.find((farm) => farm.id === dtf.farmId)?.icon : undefined;
  return (
    <span className={`dtf-logo ${dtf.type.toLowerCase()} ${size} ${icon ? "has-img" : "gen"}`}>
      {icon ? <img src={icon} alt="" /> : <DtfMark id={dtf.id} type={dtf.type} />}
    </span>
  );
}

/** Stable 32-bit hash so each DTF keeps the same generated mark across renders and sessions. */
const hash = (text: string) => {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
};
const typeHue: Partial<Record<StrategyType, number>> = { INDEX: 262, SPOT: 328, PERPETUAL: 156, DEGEN: 14, REBALANCED: 210, SUPER: 44 };

/** Glyphs drawn on a 40×40 grid, three per strategy type so DTFs of one type still look distinct. */
const glyphs: Record<string, ((fg: string) => ReactNode)[]> = {
  INDEX: [
    (fg) => <g fill={fg}><rect x="10" y="22" width="5" height="9" rx="1.5" opacity=".55" /><rect x="17.5" y="16" width="5" height="15" rx="1.5" opacity=".8" /><rect x="25" y="10" width="5" height="21" rx="1.5" /></g>,
    (fg) => <g fill="none" stroke={fg} strokeWidth="3.2"><circle cx="20" cy="20" r="9" opacity=".45" /><path d="M20 11a9 9 0 0 1 9 9" strokeLinecap="round" /><path d="M20 29a9 9 0 0 1-8.5-6" strokeLinecap="round" opacity=".8" /></g>,
    (fg) => <g fill={fg}><rect x="11" y="11" width="8" height="8" rx="2" /><rect x="21" y="11" width="8" height="8" rx="2" opacity=".55" /><rect x="11" y="21" width="8" height="8" rx="2" opacity=".75" /><rect x="21" y="21" width="8" height="8" rx="2" opacity=".35" /></g>,
  ],
  SPOT: [
    (fg) => <g fill="none" stroke={fg} strokeWidth="2.6"><circle cx="20" cy="20" r="10" opacity=".4" /><circle cx="20" cy="20" r="5.5" opacity=".75" /><circle cx="20" cy="20" r="1.8" fill={fg} stroke="none" /></g>,
    (fg) => <path fill={fg} d="M20 9c4.5 5.6 7.5 9.4 7.5 13.2A7.5 7.5 0 0 1 12.5 22.2C12.5 18.4 15.5 14.6 20 9Z" />,
    (fg) => <g fill={fg}><ellipse cx="20" cy="27" rx="9" ry="3.2" opacity=".45" /><ellipse cx="20" cy="21" rx="9" ry="3.2" opacity=".7" /><ellipse cx="20" cy="15" rx="9" ry="3.2" /></g>,
  ],
  PERPETUAL: [
    (fg) => <g fill="none" stroke={fg} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M11 16h16l-4-4" /><path d="M29 24H13l4 4" opacity=".6" /></g>,
    (fg) => <path fill="none" stroke={fg} strokeWidth="3.2" strokeLinecap="round" d="M9 20c3.7-7 7.3-7 11 0s7.3 7 11 0" />,
    (fg) => <g fill="none" stroke={fg} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="m12 25 8-8 8 8" /><path d="m12 18 8-8 8 8" opacity=".5" /></g>,
  ],
  DEGEN: [
    (fg) => <path fill={fg} d="M22.5 8 12 22h7l-2 10 11-15h-7.2L22.5 8Z" />,
    (fg) => <path fill={fg} d="M20 8c1 5 7 7 7 14a7 7 0 0 1-14 0c0-3 1.6-5 3.5-6.6.2 2.4 1.3 3.6 2.7 4.1C18.3 15.8 18.6 11.6 20 8Z" />,
    (fg) => <path fill={fg} d="m20 8 2.6 7.6L30 13l-4.6 6.4L31 24l-7.6.4L20 32l-3.4-7.6L9 24l5.6-4.6L10 13l7.4 2.6L20 8Z" />,
  ],
};

/**
 * Generated logo for a DTF that has no uploaded image: a gradient tile in the strategy type's
 * colour with a type-specific glyph, varied per DTF.
 */
export function DtfMark({ id, type }: { id: string; type: StrategyType }) {
  const gid = useId();
  const h = hash(id);
  const set = glyphs[type] ?? glyphs.INDEX;
  const hue = ((typeHue[type] ?? 262) + ((h >> 4) % 31) - 15 + 360) % 360;
  const angle = (h >> 9) % 2 ? "0 0 1 1" : "1 0 0 1";
  const [x1, y1, x2, y2] = angle.split(" ");
  return (
    <svg viewBox="0 0 40 40" aria-hidden="true">
      <defs>
        <linearGradient id={gid} x1={x1} y1={y1} x2={x2} y2={y2}>
          <stop offset="0" stopColor={`hsl(${hue} 62% 30%)`} />
          <stop offset="1" stopColor={`hsl(${(hue + 24) % 360} 70% 52%)`} />
        </linearGradient>
      </defs>
      <rect width="40" height="40" fill={`url(#${gid})`} />
      {set[h % set.length](`hsl(${hue} 100% 96%)`)}
    </svg>
  );
}

export function AssetStack({ assets, max = 5, size = 22 }: { assets: string[]; max?: number; size?: number }) {
  const extra = assets.length - max;
  return (
    <span className="dtf-assets" aria-label={`Holdings: ${assets.join(", ")}`}>
      {assets.slice(0, max).map((asset) => <AssetIcon key={asset} symbol={asset} size={size} />)}
      {extra > 0 && <span className="dtf-assets-more">+{extra}</span>}
    </span>
  );
}

export const daysLabel = (days: number) => (days < 1 ? "Under 1 day" : `${days} day${days === 1 ? "" : "s"}`);

/** How old the DTF is: days since its launch date. */
export function DtfAge({ launchedAt, now }: { launchedAt: string; now?: number }) {
  const launched = new Date(`${launchedAt}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
  return (
    <span className="dtf-age" title={`Launched ${launched}`}>
      {daysLabel(ageInDays(launchedAt, now))}
    </span>
  );
}

/** "APY" for DTFs 90+ days old, "Return since launch" for younger ones. */
/** Headline return (APY, or signed return since launch) with the last 24h change beside it. */
export function ReturnFigure({ ret, change24h }: { ret: ReturnMetric; change24h: number | null }) {
  const main = ret.value === null ? MISSING : ret.kind === "apy" ? formatPct(ret.value) : formatSignedPct(ret.value);
  return (
    <span className="dtf-retfig">
      <strong className={ret.kind === "apy" ? "" : toneOf(ret.value) ?? ""}>{main}</strong>
      {change24h !== null && (
        <small className={toneOf(change24h) ?? ""} aria-label={`${formatSignedPct(change24h)} in the last 24 hours`}>
          {formatSignedPct(change24h)} <span>24h</span>
        </small>
      )}
    </span>
  );
}

/** Share of deposits the manager has deployed, with a marker at the most it may deploy (100% − buffer). */
export function UtilizationBar({ dtf, compact = false }: { dtf: Pick<PublicDtf, "id" | "bufferPct">; compact?: boolean }) {
  const used = dtfUtilization(dtf);
  const max = 100 - dtf.bufferPct;
  const tipId = useId();
  return (
    <div className={`dtf-util ${compact ? "compact" : ""}`}>
      <span className="dtf-util-hit" tabIndex={0} aria-describedby={tipId}>
        <span
          className="dtf-util-track"
          role="meter"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(used)}
          aria-label={`${Math.round(used)}% of deposits utilized`}
        >
          <i style={{ width: `${Math.max(2, used)}%` }} />
          <b style={{ left: `${max}%` }} aria-hidden="true" />
        </span>
        <span className="dtf-util-tip" role="tooltip" id={tipId}>
          Share of deposits the manager has put to work. At least {dtf.bufferPct}% stays idle for withdrawals.
        </span>
      </span>
      {!compact && (
        <span className="dtf-util-legend">
          <strong>{Math.round(used)}% utilized</strong>
          <span>Buffer {dtf.bufferPct}%</span>
        </span>
      )}
    </div>
  );
}
