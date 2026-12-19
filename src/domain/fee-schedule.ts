/**
 * DTF fee schedule: policy limits, deposit-based management fee tiers, quarterly fee maths, entry/exit fee
 * approval, investor-specific (custom) fee offers and the fee change history.
 *
 * Rules the UI relies on:
 *  - Management fees are set as an annual % and collected quarterly (calendar quarters). A full quarter costs
 *    chargeable capital × annual % ÷ 4; a part quarter is prorated by eligible days ÷ 365.
 *  - The deposit amount picks the tier; the fee itself is charged on chargeable capital (NAV of the position).
 *  - LPs keep the fee they agreed to. A lower fee can be applied to existing LPs; a higher one never is
 *    without their consent. Accrued fees are never recalculated.
 *
 * Preview: offers, approvals and history are kept in this browser. In production they live with the vault.
 */

import type { Values } from "./strategy";

/* --------------------------------- policy --------------------------------- */

export type PolicyKey = "managementFee" | "performanceFee";
export const FEE_POLICY: Record<PolicyKey, { default: number; recommendedMax: number; hardMax: number; step: number }> = {
  managementFee: { default: 2, recommendedMax: 3, hardMax: 4, step: 0.05 },
  performanceFee: { default: 10, recommendedMax: 15, hardMax: 20, step: 0.5 },
};

export type FeeLevel = "ok" | "warning" | "error";
/** "warning" above the recommended maximum; "error" above the protocol maximum. */
export function feeLevel(key: PolicyKey, pct: number): FeeLevel {
  const p = FEE_POLICY[key];
  if (!Number.isFinite(pct) || pct < 0 || pct > p.hardMax) return "error";
  return pct > p.recommendedMax ? "warning" : "ok";
}
export function feeLevelMessage(key: PolicyKey, pct: number): string | null {
  const p = FEE_POLICY[key];
  const what = key === "managementFee" ? "% a year" : "%";
  const level = feeLevel(key, pct);
  if (level === "error") return pct < 0 || !Number.isFinite(pct) ? "Enter a fee of 0 or more." : `The protocol maximum is ${p.hardMax}${what}. Lower the fee to launch.`;
  if (level === "warning") return `Above the recommended ${p.recommendedMax}${what}. Subscribers compare fees, so a higher fee can slow deposits.`;
  return null;
}

export const PERF_FREQUENCIES = ["Quarterly", "Annually", "On withdrawal"] as const;
export type PerfFrequency = (typeof PERF_FREQUENCIES)[number];

/* ------------------------------ quarterly maths ------------------------------ */

const DAY = 86_400_000;
export const cents = (n: number) => Math.round(n * 100) / 100;

/** Quarterly equivalent of an annual rate, in %. 2.5% p.a. → 0.625% a quarter. */
export const quarterlyRate = (annualPct: number) => annualPct / 4;
/** Fee for a full quarter on unchanged chargeable capital. */
export const quarterlyFee = (capital: number, annualPct: number) => cents((capital * annualPct) / 100 / 4);
export const annualFee = (capital: number, annualPct: number) => cents((capital * annualPct) / 100);
/** Fee for part of a quarter: capital × annual % × eligible days ÷ 365. */
export const proratedFee = (capital: number, annualPct: number, days: number) => cents((capital * annualPct * Math.max(0, days)) / 100 / 365);

/** End of the calendar quarter containing `at` (the fee collection date). Quarters end 31 Mar, 30 Jun, 30 Sep, 31 Dec. */
export function quarterEnd(at: number | Date): Date {
  const d = new Date(at);
  const q = Math.floor(d.getUTCMonth() / 3);
  return new Date(Date.UTC(d.getUTCFullYear(), q * 3 + 3, 0, 23, 59, 59));
}
export function quarterStart(at: number | Date): Date {
  const d = new Date(at);
  const q = Math.floor(d.getUTCMonth() / 3);
  return new Date(Date.UTC(d.getUTCFullYear(), q * 3, 1));
}
/** Days from `at` to the end of its quarter, counting the day itself. */
export const daysLeftInQuarter = (at: number) => Math.max(1, Math.ceil((quarterEnd(at).getTime() - at) / DAY));
export const quarterLabel = (at: number | Date) => {
  const d = new Date(at);
  return `Q${Math.floor(d.getUTCMonth() / 3) + 1} ${d.getUTCFullYear()}`;
};

/* --------------------------------- tiers --------------------------------- */

/** One deposit band. `max` null = no upper limit. Amounts in USD, whole dollars, inclusive. */
export type FeeTier = { min: number; max: number | null; rate: number };

export const DEFAULT_TIERS: FeeTier[] = [
  { min: 0, max: 49_999, rate: 3 },
  { min: 50_000, max: 99_999, rate: 2.5 },
  { min: 100_000, max: null, rate: 2 },
];

const finite = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);

export function parseTiers(raw: unknown): FeeTier[] {
  if (Array.isArray(raw)) return raw as FeeTier[];
  if (typeof raw !== "string" || !raw) return [];
  try {
    const list = JSON.parse(raw);
    // A blank min or rate stays blank (NaN) so validation flags it; a blank max means "no upper limit".
    const num = (v: unknown) => (v === "" || v === null || v === undefined ? NaN : Number(v));
    return Array.isArray(list) ? list.map((t) => ({ min: num(t.min), max: t.max === null || t.max === "" || t.max === undefined ? null : Number(t.max), rate: num(t.rate) })) : [];
  } catch {
    return [];
  }
}
export const tiersOn = (values: Values) => String(values.feeTiersOn) === "true";
export const tiersOf = (values: Values) => (tiersOn(values) ? parseTiers(values.feeTiers) : []);

export type TierErrors = { rows: Record<number, string>; general: string | null };
/** Tiers must start at $0, follow on with no gaps or overlaps, end with no limit, and respect the fee limits. */
export function validateTiers(tiers: FeeTier[]): TierErrors {
  const rows: Record<number, string> = {};
  let general: string | null = null;
  if (tiers.length < 2) general = "Add at least two tiers, or turn tiers off.";
  tiers.forEach((t, i) => {
    if (!finite(t.min) || !finite(t.rate) || (t.max !== null && !finite(t.max))) rows[i] = "Fill in every field of this tier.";
    else if (t.rate < 0 || t.rate > FEE_POLICY.managementFee.hardMax) rows[i] = `Use a fee from 0% to ${FEE_POLICY.managementFee.hardMax}% p.a.`;
    else if (t.max !== null && t.min >= t.max) rows[i] = "The minimum must be lower than the maximum.";
    else if (i === 0 && t.min !== 0) rows[i] = "The first tier must start at $0.";
    else if (i > 0) {
      const prev = tiers[i - 1];
      if (prev.max === null) rows[i] = "The tier above has no limit, so this one can never apply.";
      else if (t.min <= prev.max) rows[i] = `Overlaps the tier above. Start at ${usd(prev.max + 1)}.`;
      else if (t.min > prev.max + 1) rows[i] = `Leaves a gap after ${usd(prev.max)}. Start at ${usd(prev.max + 1)}.`;
    }
    if (!rows[i] && i === tiers.length - 1 && t.max !== null) rows[i] = "The last tier needs no upper limit, so every deposit has a fee.";
  });
  return { rows, general };
}
export const tiersValid = (tiers: FeeTier[]) => {
  const e = validateTiers(tiers);
  return !e.general && !Object.keys(e.rows).length;
};

/** The tier a deposit amount falls in, or -1 (only possible for invalid tiers). */
export function tierIndexFor(tiers: FeeTier[], amount: number): number {
  const a = Math.max(0, Math.floor(amount));
  return tiers.findIndex((t) => a >= t.min && (t.max === null || a <= t.max));
}
export const tierLabel = (t: FeeTier) => (t.max === null ? `${usd(t.min)} and above` : t.min === 0 ? `Below ${usd(t.max + 1)}` : `${usd(t.min)} – ${usd(t.max)}`);
const usd = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;

/* ------------------------------ applicable fee ------------------------------ */

export type FeeSchedule = {
  managementFee: number;
  performanceFee: number;
  tiers: FeeTier[];
  hurdleRate: number | null;
  catchUp: boolean;
  perfFrequency: PerfFrequency;
  /** Effective entry/exit fees: 0 until Dexponent approves the proposed rate. */
  entryFee: number;
  exitFee: number;
  earlyWithdrawalFee: number;
  minHoldDays: number;
  instantFee: number;
};

const n = (v: unknown, d = 0) => {
  const x = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN;
  return Number.isFinite(x) ? x : d;
};

export type ApprovalStatus = "none" | "pending" | "approved" | "rejected";
export const approvalOf = (values: Values, key: "entryFee" | "exitFee"): ApprovalStatus => {
  const s = values[`${key}Status`];
  if (s === "pending" || s === "approved" || s === "rejected") return s;
  return n(values[key]) > 0 ? "pending" : "none";
};
/** The rate LPs actually pay: the approved rate, or 0 while pending or rejected. */
export const effectiveApprovedFee = (values: Values, key: "entryFee" | "exitFee") => {
  const status = approvalOf(values, key);
  const raw = values[`${key}Approved`];
  const prev = raw === undefined || raw === "" ? null : n(raw);
  const proposed = n(values[key]);
  if (status === "approved") return prev ?? proposed;
  // A change waiting for (or refused) approval: the earlier approved rate stays, and a cut applies at once.
  return prev === null ? 0 : Math.min(prev, proposed);
};

/** The schedule new LPs get, from a DTF's saved settings. */
export function scheduleOf(values: Values, opts: { approvals?: boolean } = {}): FeeSchedule {
  const approvals = opts.approvals ?? true;
  return {
    managementFee: n(values.managementFee, FEE_POLICY.managementFee.default),
    performanceFee: n(values.performanceFee, FEE_POLICY.performanceFee.default),
    tiers: tiersOf(values),
    hurdleRate: String(values.hurdleOn) === "true" ? n(values.hurdleRate, 0) : null,
    catchUp: String(values.catchUp) === "true",
    perfFrequency: (PERF_FREQUENCIES as readonly string[]).includes(String(values.perfFrequency)) ? (values.perfFrequency as PerfFrequency) : "Quarterly",
    entryFee: approvals ? effectiveApprovedFee(values, "entryFee") : n(values.entryFee),
    exitFee: approvals ? effectiveApprovedFee(values, "exitFee") : n(values.exitFee),
    earlyWithdrawalFee: n(values.earlyWithdrawalFee),
    minHoldDays: n(values.minHoldDays),
    instantFee: n(values.earlyExitFee),
  };
}

export type ApplicableFee = { rate: number; source: "standard" | "tier" | "custom" | "reduced"; tierIndex: number; standardRate: number };

/** Management fee for a deposit of `amount` (total deposited, for top-ups) before any custom arrangement. */
export function standardRateFor(s: Pick<FeeSchedule, "managementFee" | "tiers">, amount: number): ApplicableFee {
  if (s.tiers.length) {
    const i = tierIndexFor(s.tiers, amount);
    if (i >= 0) return { rate: s.tiers[i].rate, source: "tier", tierIndex: i, standardRate: s.tiers[i].rate };
  }
  return { rate: s.managementFee, source: "standard", tierIndex: -1, standardRate: s.managementFee };
}

/** The next tier with a lower fee than the one `amount` is in, for "Deposit $X more…" hints. */
export function nextCheaperTier(tiers: FeeTier[], amount: number): { tier: FeeTier; needed: number } | null {
  const i = tierIndexFor(tiers, amount);
  if (i < 0) return null;
  const next = tiers.slice(i + 1).find((t) => t.rate < tiers[i].rate);
  return next ? { tier: next, needed: Math.max(0, next.min - Math.floor(amount)) } : null;
}

/* ------------------------------ LP agreements ------------------------------ */

/** What an LP agreed to when they deposited. Stored on their position. */
export type FeeAgreement = { managementFee: number; performanceFee: number; tierIndex: number; agreedAt: string; history?: { at: string; from: number; to: number; reason: string }[] };

/* ------------------------------ custom offers ------------------------------ */

export type OfferStatus = "draft" | "sent" | "accepted" | "active" | "rejected" | "expired" | "superseded" | "revoked";
export type FeeOffer = {
  id: string;
  dtfId: string;
  dtfName: string;
  /** LP wallet, lower-case. */
  lp: string;
  depositedUsd: number;
  standardRate: number;
  customRate: number;
  effectiveAt: string;
  /** When the custom rate ends. Optional. */
  endsAt?: string;
  reason: string;
  status: Exclude<OfferStatus, "active" | "expired">;
  createdAt: string;
  sentAt?: string;
  respondedAt?: string;
  events: { at: string; label: string }[];
};

/** Unanswered offers expire after this many days. */
export const OFFER_TTL_DAYS = 14;
export const OFFERS_KEY = "fm:fee-offers";
export const OFFERS_EVENT = "fm:fee-offers-change";

/** Status shown to people: an accepted offer is "active" from its effective date; sent ones expire unanswered. */
export function offerStatus(o: FeeOffer, now = Date.now()): OfferStatus {
  if (o.status === "sent" && o.sentAt && now - Date.parse(o.sentAt) > OFFER_TTL_DAYS * DAY) return "expired";
  if (o.status === "accepted") {
    if (o.endsAt && Date.parse(o.endsAt) < now) return "expired";
    return Date.parse(o.effectiveAt) <= now ? "active" : "accepted";
  }
  return o.status;
}
export const OFFER_STATUS_LABEL: Record<OfferStatus, string> = {
  draft: "Draft",
  sent: "Awaiting investor",
  accepted: "Accepted · starts later",
  active: "Active",
  rejected: "Declined",
  expired: "Expired",
  superseded: "Superseded",
  revoked: "Withdrawn",
};

export function parseOffers(raw: string | null): FeeOffer[] {
  if (!raw) return [];
  try {
    const list = JSON.parse(raw);
    return Array.isArray(list) ? list.filter((o) => o && typeof o.id === "string" && finite(o.customRate)) : [];
  } catch {
    return [];
  }
}

export function offerError(o: Pick<FeeOffer, "customRate" | "standardRate" | "effectiveAt" | "endsAt">, now = Date.now()): string | null {
  if (!finite(o.customRate) || o.customRate < 0) return "Enter a fee of 0% or more.";
  if (o.customRate > FEE_POLICY.managementFee.hardMax) return `The protocol maximum is ${FEE_POLICY.managementFee.hardMax}% p.a.`;
  if (o.customRate === o.standardRate) return "Same as the standard fee. Pick a different rate.";
  if (Number.isNaN(Date.parse(o.effectiveAt))) return "Pick an effective date.";
  if (Date.parse(o.effectiveAt) < quarterStart(now).getTime() - DAY) return "The effective date can't be in a past quarter: fees already charged aren't recalculated.";
  if (o.endsAt && Date.parse(o.endsAt) <= Date.parse(o.effectiveAt)) return "The end date must be after the effective date.";
  return null;
}

/** An LP's current fee: their agreement, a live custom offer, or a DTF-wide reduction, whichever applies (lowest wins for reductions). */
export function lpCurrentRate(agreement: FeeAgreement | undefined, offers: FeeOffer[], reduction: { rate: number; effectiveAt: string } | null, now = Date.now()) {
  const base = agreement?.managementFee ?? null;
  const live = offers.filter((o) => offerStatus(o, now) === "active").sort((a, b) => Date.parse(b.effectiveAt) - Date.parse(a.effectiveAt))[0];
  if (live) return { rate: live.customRate, source: "custom" as const, offer: live, original: base };
  if (reduction && base !== null && reduction.rate < base && Date.parse(reduction.effectiveAt) <= now) return { rate: reduction.rate, source: "reduced" as const, offer: null, original: base };
  return { rate: base, source: "agreement" as const, offer: null, original: base };
}

/* ------------------------------ change history ------------------------------ */

export type FeeChange = {
  at: string;
  effectiveAt: string;
  changes: { key: string; label: string; from: number | string; to: number | string }[];
  /** How existing LPs are treated. */
  existing: "kept" | "reduced";
  note?: string;
};
export function parseHistory(raw: unknown): FeeChange[] {
  if (typeof raw !== "string" || !raw) return [];
  try {
    const list = JSON.parse(raw);
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}
/** A management fee cut the manager applied to existing LPs (latest one wins). */
export function existingReduction(values: Values): { rate: number; effectiveAt: string } | null {
  const h = parseHistory(values.feeHistory).filter((c) => c.existing === "reduced");
  const last = h[h.length - 1];
  const change = last?.changes.find((c) => c.key === "managementFee");
  return last && change && Number.isFinite(Number(change.to)) ? { rate: Number(change.to), effectiveAt: last.effectiveAt } : null;
}

/** The schedule a DTF offers new LPs. Catalogue DTFs have no stored schedule: their flat published fees apply. */
export function scheduleForDtf(dtf: {
  feeSchedule?: FeeSchedule;
  managementFee: number;
  performanceFee: number;
  entryFee?: number;
  exitFee?: number;
  earlyExitFee?: number;
}): FeeSchedule {
  if (dtf.feeSchedule) return dtf.feeSchedule;
  return {
    managementFee: dtf.managementFee,
    performanceFee: dtf.performanceFee,
    tiers: [],
    hurdleRate: null,
    catchUp: false,
    perfFrequency: "Quarterly",
    entryFee: dtf.entryFee ?? 0,
    exitFee: dtf.exitFee ?? 0,
    earlyWithdrawalFee: 0,
    minHoldDays: 0,
    instantFee: dtf.earlyExitFee ?? 0,
  };
}

/* ------------------------------ agreements over time ------------------------------ */

/**
 * The agreement after a deposit, given the LP's total deposited including it. A first deposit takes the
 * applicable rate; a top-up that reaches a cheaper tier lowers it. A top-up never raises an LP's agreed fee.
 */
export function agreementAfterDeposit(
  schedule: Pick<FeeSchedule, "managementFee" | "performanceFee" | "tiers">,
  totalDeposited: number,
  existing: FeeAgreement | undefined,
  now = Date.now(),
): FeeAgreement {
  const applicable = standardRateFor(schedule, totalDeposited);
  const at = new Date(now).toISOString();
  if (!existing) return { managementFee: applicable.rate, performanceFee: schedule.performanceFee, tierIndex: applicable.tierIndex, agreedAt: at, history: [] };
  if (applicable.rate >= existing.managementFee) return existing;
  return {
    ...existing,
    managementFee: applicable.rate,
    tierIndex: applicable.tierIndex,
    history: [...(existing.history ?? []), { at, from: existing.managementFee, to: applicable.rate, reason: "Your deposits reached a lower fee tier." }],
  };
}

/** Rate a deposit of `amount` would get: the LP's own (agreed or custom) rate when it's lower, else the tier rate. */
export function rateForDeposit(schedule: FeeSchedule, totalDeposited: number, current: number | null): ApplicableFee {
  const std = standardRateFor(schedule, totalDeposited);
  return current !== null && current < std.rate ? { ...std, rate: current, source: "custom" } : std;
}

/* ------------------------------ investment breakdown ------------------------------ */

export type BreakdownKind = "now" | "accrued" | "withdrawal" | "conditional";
export const BREAKDOWN_LABEL: Record<BreakdownKind, string> = {
  now: "Paid now",
  accrued: "Accrued over time",
  withdrawal: "Charged on withdrawal",
  conditional: "Conditional",
};
export type BreakdownRow = { kind: BreakdownKind; label: string; rate: string; amount: string; note: string };

export const money = (v: number) => `$${v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const pct2 = (v: number) => `${v.toFixed(2)}%`;
/** Quarterly equivalent of an annual rate, keeping a third decimal when it matters: 2.5% → 0.625%, 3% → 0.75%. */
export const pctQ = (annualPct: number) => `${(Math.round((annualPct / 4) * 1000) / 1000).toFixed(3).replace(/0$/, "")}%`;
export const dateShort = (d: Date | string | number) =>
  new Date(d).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

/**
 * What an LP pays for a deposit of `amount` USD, grouped by when each charge applies. Only the "Paid now" rows
 * come out of the deposit; the management fee accrues on the position and is collected at quarter end.
 */
export function investmentBreakdown(s: FeeSchedule, amount: number, protocolFeePct: number, managementRate: number, now = Date.now()) {
  const entry = (amount * s.entryFee) / 100;
  const protocol = (amount * protocolFeePct) / 100;
  const paidNow = cents(entry + protocol);
  const invested = cents(Math.max(0, amount - paidNow));
  const days = daysLeftInQuarter(now);
  const firstQuarter = proratedFee(invested, managementRate, days);
  const fullQuarter = quarterlyFee(invested, managementRate);
  const collectAt = quarterEnd(now);
  const rows: BreakdownRow[] = [];
  if (s.entryFee > 0) rows.push({ kind: "now", label: "Entry fee", rate: pct2(s.entryFee), amount: money(entry), note: "Taken from this deposit." });
  if (protocolFeePct > 0) rows.push({ kind: "now", label: "Protocol fee", rate: pct2(protocolFeePct), amount: money(protocol), note: "Dexponent's fee, taken from this deposit." });
  rows.push({
    kind: "accrued",
    label: "Management fee",
    rate: `${pct2(managementRate)} per year`,
    amount: `≈ ${money(fullQuarter)} / quarter`,
    note: `${pctQ(managementRate)} per quarter, collected at quarter end. First collection ${dateShort(collectAt)}: about ${money(firstQuarter)} for ${days} day${days === 1 ? "" : "s"}.`,
  });
  if (s.exitFee > 0) rows.push({ kind: "withdrawal", label: "Exit fee", rate: pct2(s.exitFee), amount: `≈ ${money((invested * s.exitFee) / 100)}`, note: "Taken from each withdrawal. Shown at today's value." });
  if (protocolFeePct > 0)
    rows.push({ kind: "withdrawal", label: "Protocol fee", rate: pct2(protocolFeePct), amount: `≈ ${money((invested * protocolFeePct) / 100)}`, note: "Dexponent's fee on each withdrawal. Shown at today's value." });
  rows.push({
    kind: "conditional",
    label: "Performance fee",
    rate: `${pct2(s.performanceFee)} of profits`,
    amount: "Only on profits",
    note: `Charged ${s.perfFrequency === "On withdrawal" ? "when you withdraw" : s.perfFrequency.toLowerCase()} on profits above your previous peak${s.hurdleRate !== null ? ` and above a ${pct2(s.hurdleRate)} yearly hurdle` : ""}.`,
  });
  if (s.earlyWithdrawalFee > 0 && s.minHoldDays > 0)
    rows.push({ kind: "conditional", label: "Early withdrawal fee", rate: pct2(s.earlyWithdrawalFee), amount: "Only if you leave early", note: `Applies if you withdraw within ${s.minHoldDays} days of depositing.` });
  if (s.instantFee > 0) rows.push({ kind: "conditional", label: "Instant withdrawal fee", rate: pct2(s.instantFee), amount: "Only if you choose Instant", note: "Standard withdrawals don't pay it." });
  return { rows, paidNow, invested, firstQuarter, fullQuarter, collectAt, days };
}
