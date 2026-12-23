/**
 * Sorting and filtering for the manager's own DTFs (My DTFs). Unlike Explore, a manager isn't shopping:
 * they want to see what needs action first, then what is growing, earning or losing money.
 */
import { dtfCapacity, dtfReturnOver } from "./dtf";
import type { ManagerRow } from "./positions";
import type { Farm, StrategyType } from "./strategy";

export type ManagerSort = "attention" | "nav" | "flows" | "subscribers" | "fees" | "updated";
export type ManagerReturnSort = "ret24h" | "ret7d" | "ret30d" | "retAll";
export type ManagerStatusFilter = "ALL" | "LIVE" | "PAUSED" | "DRAFT" | "FAILED";
export type ManagerTypeFilter = StrategyType | "ALL";

export const isManagerReturnSort = (s: ManagerSort | ManagerReturnSort): s is ManagerReturnSort => s.startsWith("ret");

const RETURN_HOURS: Record<ManagerReturnSort, number> = { ret24h: 24, ret7d: 168, ret30d: 720, retAll: Number.POSITIVE_INFINITY };

export const isDraftFarm = (f: Pick<Farm, "status">) => f.status === "DRAFT" || f.status === "SIMULATION" || f.status === "READY";

export function matchesStatus(f: Pick<Farm, "status">, filter: ManagerStatusFilter): boolean {
  if (filter === "ALL") return true;
  if (filter === "DRAFT") return isDraftFarm(f);
  if (filter === "LIVE") return f.status === "ACTIVE" || f.status === "DEPLOYING";
  return f.status === filter;
}

export type Attention = { label: string; weight: number };

/** Why a DTF needs the manager's attention, most urgent first. Empty when nothing stands out. */
export function attentionReasons(farm: Farm, row: ManagerRow | undefined): Attention[] {
  const out: Attention[] = [];
  if (farm.status === "FAILED") out.push({ label: "Deploy failed", weight: 100 });
  if (farm.status === "PAUSED") out.push({ label: "Paused", weight: 80 });
  if (!row?.live) return out;
  // A deliberate choice, so it ranks low: a reminder that new money is off, not an alarm.
  if (farm.values.depositsPausedAt) out.push({ label: "Deposits paused", weight: 20 });
  const cap = dtfCapacity(row.dtf);
  if (cap && cap.pct >= 90) out.push({ label: cap.room <= 0 ? "Deposit cap full" : `Deposit cap ${Math.floor(cap.pct)}% full`, weight: 60 });
  if (row.tvl && row.netFlows30d !== null && row.netFlows30d < -0.05 * row.tvl) out.push({ label: "Net outflows (30D)", weight: 40 });
  if (row.change24hPct !== null && row.change24hPct <= -3) out.push({ label: `Down ${Math.abs(row.change24hPct).toFixed(1)}% today`, weight: 30 });
  if (row.depositors === 0) out.push({ label: "No subscribers yet", weight: 10 });
  return out.sort((a, b) => b.weight - a.weight);
}

/** A live row's return over the chosen period, percent. Null for drafts and DTFs without a price yet. */
export function rowReturn(row: ManagerRow | undefined, sort: ManagerReturnSort, now = Date.now()): number | null {
  if (!row?.live) return null;
  if (sort === "ret24h") return row.change24hPct;
  try {
    const v = dtfReturnOver(row.dtf, RETURN_HOURS[sort], now);
    return Number.isFinite(v) ? v : null;
  } catch {
    return null;
  }
}

/** Live DTFs ranked by the chosen sort; drafts always after them, most recently edited first. */
export function sortManagedFarms(farms: Farm[], rows: ManagerRow[], sort: ManagerSort | ManagerReturnSort, now = Date.now()): Farm[] {
  const byFarm = new Map(rows.map((r) => [r.farm.id, r]));
  const score = (f: Farm): number | null => {
    const row = byFarm.get(f.id);
    if (sort === "updated") return Date.parse(f.updatedAt) || 0;
    if (sort === "attention") return attentionReasons(f, row).reduce((s, a) => s + a.weight, 0);
    if (!row?.live) return null;
    if (sort === "nav") return row.tvl;
    if (sort === "flows") return row.netFlows30d;
    if (sort === "subscribers") return row.depositors;
    if (sort === "fees") return row.feesEarned;
    return rowReturn(row, sort, now);
  };
  const tvl = (f: Farm) => byFarm.get(f.id)?.tvl ?? 0;
  const scored = farms.map((f) => ({ f, s: score(f), draft: isDraftFarm(f) }));
  return scored
    .sort((a, b) => {
      if (sort !== "updated" && a.draft !== b.draft) return a.draft ? 1 : -1;
      if (a.s === null || b.s === null) return a.s === null ? (b.s === null ? 0 : 1) : -1;
      return b.s - a.s || tvl(b.f) - tvl(a.f) || (Date.parse(b.f.updatedAt) || 0) - (Date.parse(a.f.updatedAt) || 0);
    })
    .map((x) => x.f);
}
