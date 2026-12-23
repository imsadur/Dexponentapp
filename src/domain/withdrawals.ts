/**
 * LP withdrawal requests: Standard (settled within the DTF's cooldown) and Instant (settled now
 * for the instant withdrawal fee). Simulated in this browser: no funds move. Every view of this
 * data must be labelled as a preview.
 *
 * Lifecycle of a Standard request:
 *   pending ──(manager processes before the deadline)──▶ completed · by manager
 *   pending ──(deadline passes, nobody processed it)───▶ completed · by protocol (manager penalty)
 *   pending ──(LP cancels)─────────────────────────────▶ cancelled
 * Instant requests are completed by the protocol at once.
 *
 * A completed request is "ready to claim": the funds wait in the DTF until the LP claims them
 * (Standard or Instant). Claiming pays the LP's wallet and sets `credited` / `claimedAt`.
 */
import type { VaultFees } from "./fees";

export const WITHDRAWALS_KEY = "fm:withdrawal-requests";
const DAY = 86_400_000;

/**
 * Who gets the fees earned on one withdrawal, in % going to Dexponent.
 * TODO(withdrawals): placeholders until the protocol contract publishes the split.
 */
export const FEE_SPLIT_RULES = {
  /** Manager missed the deadline: Dexponent takes the whole performance fee and half the management fee. */
  penalty: { performanceToProtocolPct: 100, managementToProtocolPct: 50 },
  /** LP chose Instant: the protocol settles it, so both fees are shared equally. */
  instant: { performanceToProtocolPct: 50, managementToProtocolPct: 50 },
} as const;

export type WithdrawalKind = "standard" | "instant";
export type WithdrawalStatus = "pending" | "completed" | "cancelled";
export type SettledBy = "manager" | "protocol" | "lp";

export type WithdrawalRequest = {
  id: string;
  dtfId: string;
  dtfName: string;
  asset: string;
  /** LP wallet address. */
  lp: string;
  kind: WithdrawalKind;
  status: WithdrawalStatus;
  /** Value of the shares redeemed, USD. */
  grossUsd: number;
  /** Exit + protocol (+ instant) fees, % of gross. */
  feePct: number;
  feeUsd: number;
  /** What the LP receives. */
  netUsd: number;
  shares: number | null;
  nav: number | null;
  /** Cost basis taken out of the position (restored on cancel). */
  costOut: number;
  cooldownDays: number;
  requestedAt: string;
  /** Standard: the cooldown deadline. Instant: the request time. */
  dueAt: string;
  settledAt?: string;
  settledBy?: SettledBy;
  /** When the manager started processing it (payout submitted, awaiting confirmation). */
  processingAt?: string;
  /** LP has claimed the funds into their wallet (guards against paying twice). */
  credited?: boolean;
  /** When the LP claimed the funds. */
  claimedAt?: string;
  /** Estimated fees earned on this withdrawal, USD: decides the split when the protocol settles it. */
  accrued: { performanceUsd: number; managementUsd: number };
  /** Sample data seeded for the manager preview: no real LP behind it. */
  sample?: boolean;
};

export type WithdrawalQuote = {
  kind: WithdrawalKind;
  parts: { label: string; pct: number }[];
  feePct: number;
  feeUsd: number;
  /** Estimated network (gas) fee for the payout transaction, deducted from it. */
  gasUsd: number;
  netUsd: number;
};

/**
 * Estimated network fee to pay a withdrawal out, in USD. Simulated: real gas is quoted by the
 * network when the payout is sent and changes with congestion.
 */
export function withdrawalGasUsd(network: string): number {
  return network === "Solana" ? 0.01 : 0.05;
}

const cents = (n: number) => Math.round(n * 100) / 100;
const pctRound = (n: number) => Math.round(n * 100) / 100;

/**
 * What the LP pays and receives. Exit and protocol fees apply to every withdrawal; Instant adds the
 * instant withdrawal fee (the vault's early-exit fee). Null when the amount is invalid or a fee isn't published.
 */
export function withdrawalQuote(amount: number, fees: VaultFees, kind: WithdrawalKind, gasUsd = 0): WithdrawalQuote | null {
  if (!Number.isFinite(amount) || amount <= 0) return null;
  const parts = [
    { label: "Exit fee", pct: fees.exitFee },
    { label: "Protocol fee", pct: fees.protocolFee },
    ...(kind === "instant" ? [{ label: "Instant withdrawal fee", pct: fees.earlyExitFee }] : []),
  ];
  if (parts.some((p) => p.pct === null)) return null;
  const known = parts as { label: string; pct: number }[];
  const feePct = pctRound(known.reduce((sum, p) => sum + p.pct, 0));
  const feeUsd = cents((amount * feePct) / 100);
  const gas = cents(Math.max(0, gasUsd));
  return { kind, parts: known, feePct, feeUsd, gasUsd: gas, netUsd: Math.max(0, cents(amount - feeUsd - gas)) };
}

/** Funds the DTF can pay out right now: its idle balance. Instant withdrawals above this aren't possible. */
export const instantLiquidity = (tvl: number, utilizationPct: number) => Math.max(0, cents(tvl * (1 - utilizationPct / 100)));

export const dueAtFor = (requestedAt: number, cooldownDays: number) => new Date(requestedAt + cooldownDays * DAY).toISOString();

/**
 * Fees earned on the withdrawn value, estimated: the performance fee on its gain and the management
 * fee for the time it was held.
 */
export function accruedFees(grossUsd: number, costOut: number, heldDays: number, fees: Pick<VaultFees, "performanceFee" | "managementFee">) {
  const gain = Math.max(0, grossUsd - costOut);
  return {
    performanceUsd: cents((gain * (fees.performanceFee ?? 0)) / 100),
    managementUsd: cents((grossUsd * (fees.managementFee ?? 0) * Math.max(0, heldDays)) / 100 / 365),
  };
}

export type FeeSplit = { rule: "standard" | "penalty" | "instant"; protocolUsd: number; managerUsd: number; performanceUsd: number; managementUsd: number };

/** How the fees on one settled withdrawal are shared between the manager and Dexponent. */
export function feeSplit(request: Pick<WithdrawalRequest, "kind" | "settledBy" | "accrued">): FeeSplit {
  const { performanceUsd, managementUsd } = request.accrued;
  const rule = request.kind === "instant" ? "instant" : request.settledBy === "protocol" ? "penalty" : "standard";
  if (rule === "standard") return { rule, protocolUsd: 0, managerUsd: cents(performanceUsd + managementUsd), performanceUsd, managementUsd };
  const r = FEE_SPLIT_RULES[rule];
  const protocolUsd = cents((performanceUsd * r.performanceToProtocolPct + managementUsd * r.managementToProtocolPct) / 100);
  return { rule, protocolUsd, managerUsd: cents(performanceUsd + managementUsd - protocolUsd), performanceUsd, managementUsd };
}

/** Standard requests past their deadline are completed by the protocol. Returns the ids it settled. */
export function settleOverdue(requests: WithdrawalRequest[], now: number) {
  const settled: string[] = [];
  const next = requests.map((r) => {
    if (r.status !== "pending") return r;
    if (r.processingAt) {
      // Processing started by the manager: completes by them once confirmed, even past the deadline.
      const confirmedAt = Date.parse(r.processingAt) + PROCESSING_MS;
      if (confirmedAt > now) return r;
      settled.push(r.id);
      return { ...r, status: "completed" as const, settledBy: "manager" as const, settledAt: new Date(confirmedAt).toISOString() };
    }
    if (Date.parse(r.dueAt) > now) return r;
    settled.push(r.id);
    return { ...r, status: "completed" as const, settledBy: "protocol" as const, settledAt: r.dueAt };
  });
  return { next, settled };
}

/** How long a payout the manager started takes to confirm (preview). */
export const PROCESSING_MS = 60_000;

/** The manager has started paying this request out; it isn't confirmed yet. */
export const isProcessing = (r: Pick<WithdrawalRequest, "status" | "processingAt">) => r.status === "pending" && !!r.processingAt;

/** Cooldown progress for a pending request. */
export function cooldownProgress(request: Pick<WithdrawalRequest, "requestedAt" | "dueAt" | "cooldownDays">, now: number) {
  const start = Date.parse(request.requestedAt);
  const end = Date.parse(request.dueAt);
  const total = Math.max(1, end - start);
  const elapsed = Math.min(total, Math.max(0, now - start));
  const day = Math.min(request.cooldownDays, Math.floor(elapsed / DAY) + 1);
  return { pct: Math.round((elapsed / total) * 1000) / 10, remainingMs: Math.max(0, end - now), day, days: request.cooldownDays };
}

/** "6d 4h", "5h 20m", "12m", "0m". */
export function formatTimeLeft(ms: number) {
  const minutes = Math.max(0, Math.floor(ms / 60_000));
  const d = Math.floor(minutes / 1440);
  const h = Math.floor((minutes % 1440) / 60);
  const m = minutes % 60;
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

/** Less than a day left: the manager should act now. */
export const isUrgent = (request: Pick<WithdrawalRequest, "status" | "dueAt" | "processingAt">, now: number) =>
  request.status === "pending" && !request.processingAt && Date.parse(request.dueAt) - now < DAY;

/** Settled and waiting for the LP to claim it into their wallet. Sample requests have no LP to claim them. */
export const isClaimable = (r: Pick<WithdrawalRequest, "status" | "credited" | "sample">) => r.status === "completed" && !r.credited && !r.sample;

/** Still needs the LP's attention: in cooldown, being paid out, or ready to claim. */
export const isOpenForLp = (r: Pick<WithdrawalRequest, "status" | "credited" | "sample">) => r.status === "pending" || isClaimable(r);

export const shortAddress = (address: string) => (address.length > 12 ? `${address.slice(0, 6)}…${address.slice(-4)}` : address);

const finite = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);
const iso = (s: unknown): s is string => typeof s === "string" && !Number.isNaN(Date.parse(s));

/** Reads stored requests defensively; malformed entries are dropped. */
export function parseWithdrawals(raw: string | null): WithdrawalRequest[] {
  if (!raw) return [];
  try {
    const data: unknown = JSON.parse(raw);
    if (!Array.isArray(data)) return [];
    return data.filter(
      (r): r is WithdrawalRequest =>
        r && typeof r.id === "string" && typeof r.dtfId === "string" && typeof r.lp === "string" &&
        (r.kind === "standard" || r.kind === "instant") &&
        (r.status === "pending" || r.status === "completed" || r.status === "cancelled") &&
        finite(r.grossUsd) && finite(r.netUsd) && finite(r.feeUsd) && finite(r.costOut) &&
        iso(r.requestedAt) && iso(r.dueAt) && r.accrued && finite(r.accrued.performanceUsd) && finite(r.accrued.managementUsd),
    );
  } catch {
    return [];
  }
}

/** Newest first; pending requests closest to their deadline first. */
export const sortRequests = (requests: WithdrawalRequest[]) =>
  [...requests].sort((a, b) =>
    a.status === "pending" && b.status === "pending"
      ? Date.parse(a.dueAt) - Date.parse(b.dueAt)
      : a.status === "pending" ? -1 : b.status === "pending" ? 1 : Date.parse(b.settledAt ?? b.requestedAt) - Date.parse(a.settledAt ?? a.requestedAt),
  );

/** Penalty copy, shared by the manager dashboard and the creation flow. */
export const PENALTY_COPY =
  "If a request isn't processed before its cooldown ends, the protocol liquidates holdings to complete it and you pay a penalty: the performance fee on that withdrawal goes to Dexponent, and its management fee is split 50/50 with Dexponent.";

/* ───────────── Batch processing (manager pays several requests at once) ───────────── */

/** A request the manager can still pay out: pending and not already being processed. */
export const isProcessable = (r: Pick<WithdrawalRequest, "status" | "processingAt">) => r.status === "pending" && !r.processingAt;

export type BatchDtfLine = {
  dtfId: string;
  dtfName: string;
  network: string;
  asset: string;
  count: number;
  netUsd: number;
  /** Idle funds in the DTF; null when the DTF isn't known. */
  idleUsd: number | null;
  /** Holdings that must be sold to cover this DTF's payouts. */
  toSellUsd: number | null;
  /** Estimated network fee for this DTF's single batch transaction. */
  gasUsd: number;
};

export type BatchSummary = {
  count: number;
  grossUsd: number;
  feeUsd: number;
  netUsd: number;
  /** One payout transaction per DTF contract. */
  transactions: number;
  gasUsd: number;
  earliestDueAt: string | null;
  lines: BatchDtfLine[];
};

/**
 * Totals for paying `requests` in one go: what leaves each DTF, what subscribers receive, whether idle
 * funds cover it, and one transaction per DTF. Requests that can't be processed are ignored.
 */
export function batchSummary(
  requests: WithdrawalRequest[],
  dtfs: Map<string, { network: string; idleUsd: number }>,
): BatchSummary {
  const list = requests.filter(isProcessable);
  const byDtf = new Map<string, WithdrawalRequest[]>();
  for (const r of list) byDtf.set(r.dtfId, [...(byDtf.get(r.dtfId) ?? []), r]);
  const lines: BatchDtfLine[] = [...byDtf.entries()].map(([dtfId, rs]) => {
    const info = dtfs.get(dtfId);
    const netUsd = cents(rs.reduce((s, r) => s + r.netUsd, 0));
    const grossUsd = rs.reduce((s, r) => s + r.grossUsd, 0);
    const network = info?.network ?? "";
    return {
      dtfId,
      dtfName: rs[0].dtfName,
      network,
      asset: rs[0].asset,
      count: rs.length,
      netUsd,
      idleUsd: info ? info.idleUsd : null,
      toSellUsd: info ? cents(Math.max(0, grossUsd - info.idleUsd)) : null,
      gasUsd: withdrawalGasUsd(network),
    };
  });
  const due = list.map((r) => r.dueAt).sort((a, b) => Date.parse(a) - Date.parse(b));
  return {
    count: list.length,
    grossUsd: cents(list.reduce((s, r) => s + r.grossUsd, 0)),
    feeUsd: cents(list.reduce((s, r) => s + r.feeUsd, 0)),
    netUsd: cents(list.reduce((s, r) => s + r.netUsd, 0)),
    transactions: lines.length,
    gasUsd: cents(lines.reduce((s, l) => s + l.gasUsd, 0)),
    earliestDueAt: due[0] ?? null,
    lines: lines.sort((a, b) => b.netUsd - a.netUsd),
  };
}

/**
 * Marks every still-processable request in `ids` as being paid out, in one write. Requests settled,
 * cancelled or already processing in the meantime are skipped and returned, so the caller can say so.
 */
export function startProcessingBatch(requests: WithdrawalRequest[], ids: string[], at: string) {
  const wanted = new Set(ids);
  const started: string[] = [];
  const skipped: string[] = [];
  const next = requests.map((r) => {
    if (!wanted.has(r.id)) return r;
    if (!isProcessable(r)) {
      skipped.push(r.id);
      return r;
    }
    started.push(r.id);
    return { ...r, processingAt: at };
  });
  for (const id of wanted) if (!requests.some((r) => r.id === id)) skipped.push(id);
  return { next, started, skipped };
}
