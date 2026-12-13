import { dtfHistory, type PublicDtf } from "./dtf";
import { PROTOCOL_CONFIG, vaultFees } from "./fees";
import { performanceFees } from "./position-metrics";
import { feeSplit, type WithdrawalRequest } from "./withdrawals";

/**
 * What a DTF manager has earned in fees, by fee type. Estimated from the DTF's simulated hourly history:
 *  - performance: the manager's share of the performance fee on positive LP yield (after Dexponent's protocol split)
 *  - management: annual rate on NAV, accrued hourly
 *  - entry / exit: rate on LP deposits / withdrawals, which are the NAV changes not explained by the share price
 * Penalties are the part of accrued fees paid to Dexponent on missed withdrawal deadlines and Instant withdrawals.
 */
export type FeeEarnings = { performance: number; management: number; entry: number; exit: number; penalties: number; total: number };

export const EMPTY_EARNINGS: FeeEarnings = { performance: 0, management: 0, entry: 0, exit: 0, penalties: 0, total: 0 };

const cache = new Map<string, Omit<FeeEarnings, "penalties" | "total">>();
const HOURS_PER_YEAR = 8760;

export function feeEarnings(dtf: PublicDtf, now = Date.now()): FeeEarnings {
  const key = `${dtf.id}:${dtf.tvl}:${dtf.apy7d}:${dtf.launchedAt}:${dtf.performanceFee}:${dtf.managementFee}:${dtf.entryFee}:${dtf.exitFee}:${Math.floor(now / 3_600_000)}`;
  let base = cache.get(key);
  if (!base) {
    const fees = vaultFees(dtf);
    const live = dtfHistory(dtf, now).filter((p) => p.live);
    let generated = 0;
    let management = 0;
    let deposits = 0;
    let withdrawals = 0;
    for (let i = 1; i < live.length; i += 1) {
      const prev = live[i - 1];
      const point = live[i];
      const grown = prev.tvl * (point.price / prev.price);
      generated += grown - prev.tvl;
      management += prev.tvl * ((fees.managementFee ?? 0) / 100) / HOURS_PER_YEAR;
      const flow = point.tvl - grown;
      if (flow > 0) deposits += flow;
      else withdrawals -= flow;
    }
    const managerShare = 1 - (fees.protocolSplit ?? PROTOCOL_CONFIG.protocolSplitPct ?? 0) / 100;
    base = {
      performance: performanceFees(generated, fees.performanceFee ?? 0) * managerShare,
      management,
      entry: deposits * ((fees.entryFee ?? 0) / 100),
      exit: withdrawals * ((fees.exitFee ?? 0) / 100),
    };
    if (cache.size > 500) cache.clear();
    cache.set(key, base);
  }
  return withTotal({ ...base, penalties: 0 });
}

function withTotal(e: Omit<FeeEarnings, "total">): FeeEarnings {
  return { ...e, total: Math.max(0, e.performance + e.management + e.entry + e.exit - e.penalties) };
}

/** Fees paid to Dexponent out of the manager's accrued fees, from settled withdrawal requests on these DTFs. */
export function withdrawalPenalties(requests: WithdrawalRequest[], dtfIds: Set<string>) {
  return requests
    .filter((r) => r.status === "completed" && dtfIds.has(r.dtfId))
    .reduce((sum, r) => sum + feeSplit(r).protocolUsd, 0);
}

/** Adds up earnings across DTFs, less penalties. */
export function sumEarnings(list: FeeEarnings[], penalties = 0): FeeEarnings {
  const add = (k: keyof FeeEarnings) => list.reduce((s, e) => s + e[k], 0);
  return withTotal({ performance: add("performance"), management: add("management"), entry: add("entry"), exit: add("exit"), penalties: add("penalties") + penalties });
}
