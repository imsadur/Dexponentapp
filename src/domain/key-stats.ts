import { dtfHistory, dtfStats, type PublicDtf } from "./dtf";
import { splitTvlChange } from "./position-metrics";

/** NAV, 30D LP volume and yield generated across one or more live DTFs (simulated history). */
export type KeyStats = {
  nav: number;
  /** NAV change over 30 days, %. Null when no DTF was live 30 days ago. */
  navPct: number | null;
  /** LP deposits minus withdrawals over 30 days, USD. */
  volume: number;
  /** Volume as a % of NAV 30 days ago. */
  volumePct: number | null;
  /** Yield generated for LPs since launch, USD (can be negative). */
  yieldTotal: number;
  /** The part of `yieldTotal` earned in the last 30 days, USD. */
  yield30d: number;
  /** How much cumulative yield grew over 30 days, %. Null when it was zero or negative 30 days ago. */
  yieldPct: number | null;
};

export function keyStats(dtfs: PublicDtf[], now: number): KeyStats {
  let nav = 0;
  let nav30 = 0;
  let volume = 0;
  let yieldTotal = 0;
  let yield30d = 0;
  for (const dtf of dtfs) {
    const s = dtfStats(dtf, now);
    nav += s.tvl;
    nav30 += s.tvl30dAgo;
    // Launched within 30 days: everything not earned came in as deposits.
    volume += s.tvl30dAgo > 0 ? splitTvlChange(s.tvl30dAgo, s.tvl, s.return30dPct).flows : s.tvl - s.yieldGenerated;
    yieldTotal += s.yieldGenerated;
    yield30d += s.yield30d;
  }
  const yieldBefore = yieldTotal - yield30d;
  return {
    nav,
    navPct: nav30 > 0 ? (nav / nav30 - 1) * 100 : null,
    volume,
    volumePct: nav30 > 0 ? (volume / nav30) * 100 : null,
    yieldTotal,
    yield30d,
    yieldPct: yieldBefore > 0 ? (yield30d / yieldBefore) * 100 : null,
  };
}

const HOUR = 3_600_000;

/**
 * Total capital flow over the last 30 days: deposits + withdrawals, both counted as positive amounts.
 * From the simulated hourly history, where NAV moves with LP flows: a rise is a deposit, a fall a withdrawal.
 */
export function capitalFlow30d(dtfs: PublicDtf[], now: number) {
  const since = now - 30 * 24 * HOUR;
  let deposits = 0;
  let withdrawals = 0;
  for (const dtf of dtfs) {
    const history = dtfHistory(dtf, now);
    for (let i = 1; i < history.length; i += 1) {
      const point = history[i];
      if (point.time <= since || !point.live || !history[i - 1].live) continue;
      const flow = point.tvl - history[i - 1].tvl;
      if (flow > 0) deposits += flow;
      else withdrawals -= flow;
    }
  }
  return { deposits, withdrawals, total: deposits + withdrawals };
}
