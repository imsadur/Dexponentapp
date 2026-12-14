/**
 * DTF vault fees: one place that resolves a vault's fees, the maths the LP sees (shares received,
 * the one-time fee total) and the copy that explains them.
 *
 * Sources, in order:
 *  - per-vault settings from the DTF listing (`PublicDtf`), i.e. the vault config: the five vault
 *    fees (performance, management, entry, exit, early-exit) and the withdrawal cooldown;
 *  - protocol-wide values from `PROTOCOL_CONFIG` below.
 * A value that isn't known, or is outside the contract's allowed range, is `null`. It renders as
 * "—", never as 0%, and any total that needs it is `null` too.
 */

import { MISSING } from "./format";
import type { PublicDtf } from "./dtf";

/**
 * Protocol-wide settings, the same for every vault.
 * TODO(fees): read these from the protocol contract / protocol config API once it is exposed.
 * Until then they mirror the published platform terms.
 */
export const PROTOCOL_CONFIG = {
  /** Platform fee charged on every deposit and on every withdrawal, % of the amount. */
  protocolFeePct: 0.1 as number | null,
  /** Share of the performance fee that goes to the protocol, % of that fee. Not an extra charge. */
  protocolSplitPct: 10 as number | null,
};

/**
 * Allowed range of each vault fee in the vault contract, in basis points (100 bps = 1%).
 * Every fee's minimum is 0. The management fee is per year.
 */
export const FEE_LIMITS_BPS = {
  performanceFee: 8000,
  managementFee: 8000,
  entryFee: 8000,
  exitFee: 8000,
  earlyExitFee: 8000,
} as const;
export type VaultFeeKey = keyof typeof FEE_LIMITS_BPS;

/** Withdrawal cooldown range in the vault contract, in days. A vault setting, not a fee. */
export const COOLDOWN_MAX_DAYS = 30;

export const bpsToPct = (bps: number) => bps / 100;
export const pctToBps = (pct: number) => Math.round(pct * 100);

/** Whether a fee (in %) is inside the contract's allowed range. */
export const isFeeInRange = (key: VaultFeeKey, pct: number) => Number.isFinite(pct) && pct >= 0 && pctToBps(pct) <= FEE_LIMITS_BPS[key];

/** Lowest instant withdrawal fee a DTF manager can choose, in %. Every fee runs 0–80%. */
export const INSTANT_FEE_MIN_PCT = 0;
/** Instant withdrawal fee a new DTF starts with, in %. */
export const INSTANT_FEE_DEFAULT_PCT = 5;

/** Cooldown range a DTF manager can choose in the creation flow, in days (the contract itself allows 0). */
export const COOLDOWN_MIN_DAYS = 7;

/**
 * The cooldown is the withdrawal settlement time. One explanation, used wherever it's shown
 * (DTF details Liquidity card, deposit and withdraw pad).
 */
export const COOLDOWN_TOOLTIP = `Withdrawal settlement time. A Standard withdrawal is completed within the cooldown: the DTF manager processes it, and if they don't, Dexponent completes it automatically when the cooldown ends. The manager sets it for each strategy, from ${COOLDOWN_MIN_DAYS} to ${COOLDOWN_MAX_DAYS} days. Choose Instant to skip it for a fee.`;

/** Cooldown as a duration: "7 days", "1 day", "None", or "—". */
export function formatCooldown(cooldownDays: number | null): string {
  if (cooldownDays === null) return MISSING;
  return cooldownDays === 0 ? "None" : `${cooldownDays} day${cooldownDays === 1 ? "" : "s"}`;
}

export const FEE_TOOLTIPS = {
  performance: "Charged only on gains above the vault's high-water mark. It is not charged on your principal.",
  protocolSplit: "The part of the performance fee that goes to the protocol. The rest goes to the vault manager.",
  management: "Annual fee on assets under management for running the DTF. It accrues continuously and is reflected in the share price.",
  entry: "Deducted from your deposit amount before shares are minted.",
  exit: "Deducted from your withdrawal amount when you claim.",
  earlyExit: "Charged only if you choose Instant withdrawal, which pays you now instead of after the cooldown.",
  protocol: "Platform fee charged on every deposit and withdrawal.",
  total: "Combined one-time fees on a full deposit-and-withdrawal cycle. Excludes performance and management fees, which depend on returns and holding time.",
  depositFees: "Taken from your deposit before shares are minted: the vault's entry fee plus the platform fee.",
} as const;

/**
 * Instant withdrawal fee explanation, naming this vault's cooldown when it's known. In the contract
 * this is the early-exit fee: what an LP pays to skip the cooldown.
 */
export function earlyExitTooltip(cooldownDays: number | null): string {
  return cooldownDays === null || cooldownDays === 0
    ? FEE_TOOLTIPS.earlyExit
    : `Charged only if you choose Instant withdrawal, which pays you now instead of after the ${cooldownDays}-day cooldown.`;
}

export type VaultFees = {
  performanceFee: number | null;
  /** Share of the performance fee, not an extra charge: never part of a total. */
  protocolSplit: number | null;
  managementFee: number | null;
  entryFee: number | null;
  exitFee: number | null;
  earlyExitFee: number | null;
  protocolFee: number | null;
  /** Withdrawal cooldown in days (0–30). A vault setting, not a fee. */
  cooldownDays: number | null;
};

const num = (value: unknown) => (typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value) : NaN);
/** A vault fee in %, or null when missing or outside the contract's range. */
const fee = (key: VaultFeeKey, value: unknown): number | null => {
  const n = num(value);
  return isFeeInRange(key, n) ? n : null;
};
/** A protocol-wide rate in %. */
const rate = (value: unknown): number | null => {
  const n = num(value);
  return Number.isFinite(n) && n >= 0 && n <= 100 ? n : null;
};
const days = (value: unknown, max = Infinity): number | null => {
  const n = num(value);
  return Number.isInteger(n) && n >= 0 && n <= max ? n : null;
};

type FeeSource = Pick<PublicDtf, "managementFee" | "performanceFee" | "entryFee" | "exitFee" | "earlyExitFee" | "cooldownDays">;

/** Every fee for one vault, with unknown or out-of-range values as null. */
export function vaultFees(dtf: FeeSource, protocol: Pick<typeof PROTOCOL_CONFIG, "protocolFeePct" | "protocolSplitPct"> = PROTOCOL_CONFIG): VaultFees {
  return {
    performanceFee: fee("performanceFee", dtf.performanceFee),
    protocolSplit: rate(protocol.protocolSplitPct),
    managementFee: fee("managementFee", dtf.managementFee),
    entryFee: fee("entryFee", dtf.entryFee),
    exitFee: fee("exitFee", dtf.exitFee),
    earlyExitFee: fee("earlyExitFee", dtf.earlyExitFee),
    protocolFee: rate(protocol.protocolFeePct),
    cooldownDays: days(dtf.cooldownDays, COOLDOWN_MAX_DAYS),
  };
}

const sum = (...parts: (number | null)[]) => (parts.every((p): p is number => p !== null) ? round(parts.reduce((a, b) => a + b, 0)) : null);
/** Avoids 0.1 + 0.2 = 0.30000000000000004 in rates. */
const round = (n: number) => Math.round(n * 1e6) / 1e6;

/** Taken from a deposit before shares are minted: entry fee + protocol fee. */
export const depositFeePct = (f: Pick<VaultFees, "entryFee" | "protocolFee">) => sum(f.entryFee, f.protocolFee);

/**
 * One-time fees on a full deposit + withdrawal: entry + exit + the protocol fee on both sides.
 * Excludes performance and management fees, and the protocol split (a share of the performance fee).
 */
export const totalCycleFeePct = (f: Pick<VaultFees, "entryFee" | "exitFee" | "protocolFee">) =>
  sum(f.entryFee, f.exitFee, f.protocolFee === null ? null : f.protocolFee * 2);

/**
 * Estimated shares for a deposit: the amount after entry and protocol fees, at the current NAV.
 * Null when the amount, NAV or fees aren't usable, so the UI can show "—".
 */
export function estimateShares(amount: number, nav: number | null, fees: Pick<VaultFees, "entryFee" | "protocolFee">): number | null {
  if (!Number.isFinite(amount) || amount <= 0 || nav === null || !Number.isFinite(nav) || nav <= 0) return null;
  const fee = depositFeePct(fees);
  if (fee === null || fee >= 100) return null;
  return (amount * (1 - fee / 100)) / nav;
}

/** The one fee formatter: 0.5% · 20% · 0.75% · 1.2%. Up to two decimals, no trailing zeros; unknown → "—". */
export function formatFeePct(value: number | null | undefined): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return MISSING;
  return `${Number(value.toFixed(2)).toString()}%`;
}
