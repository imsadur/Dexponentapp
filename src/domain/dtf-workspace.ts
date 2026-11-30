import type { Farm } from "./strategy";
import { demoTxId, dtfFromFarm, dtfStats } from "./dtf";
import { farmFinancialMetrics, indexWeights, perpBalances, perpetualHealth, spotComposition } from "./metrics";
import { logActivity, managerActivity } from "./manager-activity";
import { findPerpetualMarket, perpetualPair } from "./trading";
import { parseMarkets, parseNetworks } from "./venues";

/**
 * Everything the manager's DTF workspace shows, derived from the DTF. Preview data: LP flows,
 * funding and fee rows are simulated from the DTF's demo figures; manager actions come from the
 * DTF's own activity log. Nothing here is read from a chain.
 */

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/* ----------------------------- LP flows ------------------------------ */

export type LpTransaction = {
  hash: string;
  wallet: string;
  type: "Deposit" | "Withdrawal";
  amount: number;
  status: "Confirmed" | "Pending" | "Reverted";
  timestamp: string;
  failureReason?: string;
};

export function demoHex(seed: string, length: number) {
  let state = 2166136261;
  let output = "";
  for (let index = 0; index < seed.length; index += 1) {
    state ^= seed.charCodeAt(index);
    state = Math.imul(state, 16777619) >>> 0;
  }
  for (let index = 0; output.length < length; index += 1) {
    state ^= index + 0x9e3779b9;
    state = Math.imul(state, 2246822519) >>> 0;
    output += state.toString(16).padStart(8, "0");
  }
  return output.slice(0, length);
}

/** Simulated LP deposits and withdrawals, newest first. */
export function lpTransactions(farm: Farm, now = Date.now()): LpTransaction[] {
  if (farm.source === "local" && farm.tvl === 0) return [];
  // Newest entry lands just before the current hour, so the ledger always reads as recent.
  const base = Math.floor(now / HOUR) * HOUR - 30 * 60_000;
  const amounts = [25_000, 8_500, 42_000, 12_750, 6_200, 31_400, 18_000, 9_600, 14_250, 5_800, 21_750, 11_400];
  return Array.from({ length: 42 }, (_, index) => ({
    hash: `0x${demoHex(`${farm.id}:transaction:${index}`, 64)}`,
    wallet: `0x${demoHex(`${farm.id}:wallet:${index % 11}`, 40)}`,
    type: index % 4 === 3 || index % 9 === 6 ? ("Withdrawal" as const) : ("Deposit" as const),
    amount: amounts[index % amounts.length] + Math.floor(index / amounts.length) * 650,
    status: index === 0 || index === 3 ? ("Pending" as const) : index === 4 || index === 29 ? ("Reverted" as const) : ("Confirmed" as const),
    timestamp: new Date(base - index * 7_980_000).toISOString(),
    ...(index === 4 || index === 29 ? { failureReason: index === 4 ? "LP allowance changed before execution" : "Transaction exceeded its gas limit" } : {}),
  }));
}

/* ------------------------------ Ledger ------------------------------- */

export type LedgerKind = "deposit" | "withdrawal" | "trade" | "funding" | "fee";
export type LedgerRow = {
  id: string;
  kind: LedgerKind;
  detail: string;
  /** LP wallet for deposits and withdrawals. */
  address?: string;
  /** Signed USD amount; null when the action has no single amount. */
  amount: number | null;
  network: string;
  hash: string;
  at: string;
  status: LpTransaction["status"];
  failureReason?: string;
};

const tradeKinds = new Set(["trade", "order", "rebalance", "liquidate", "bridge"]);

/** One ledger of everything that moved money in the DTF: LP flows, trades, funding and fees. */
export function dtfLedger(farm: Farm, now = Date.now()): LedgerRow[] {
  if (farm.source === "local") return [];
  const networks = parseNetworks(farm.values.launchNetworks, farm.network);
  const net = (i: number) => networks[i % networks.length] ?? farm.network;
  const rows: LedgerRow[] = lpTransactions(farm, now).map((t, i) => ({
    id: t.hash,
    kind: t.type === "Deposit" ? "deposit" : "withdrawal",
    detail: t.type === "Deposit" ? "LP deposit" : "LP withdrawal",
    address: t.wallet,
    amount: t.type === "Deposit" ? t.amount : -t.amount,
    network: net(i),
    hash: demoTxId(net(i), t.hash),
    at: t.timestamp,
    status: t.status,
    failureReason: t.failureReason,
  }));

  managerActivity(farm)
    .filter((a) => tradeKinds.has(a.kind))
    .forEach((a, i) => {
      const size = Number(/\$?([\d,.]+)\s/.exec(a.detail ?? "")?.[1]?.replace(/,/g, ""));
      rows.push({
        id: a.id,
        kind: "trade",
        detail: a.detail ? `${a.title} · ${a.detail}` : a.title,
        amount: Number.isFinite(size) && size > 0 ? size : null,
        network: farm.network,
        hash: demoTxId(farm.network, `${a.id}:tx:${i}`),
        at: a.at,
        status: "Confirmed",
      });
    });

  // Funding every 8 hours over the last 3 days (perpetuals only).
  if (farm.type === "PERPETUAL") {
    const markets = parseMarkets(farm.values.markets, farm.values);
    const funding = perpetualHealth(farm).fundingRate;
    const notional = perpBalances(farm).onVenue * Math.max(1, Number(farm.values.leverage) || 1);
    const last = Math.floor(now / (8 * HOUR)) * 8 * HOUR;
    for (let k = 0; k < 9; k++) {
      markets.forEach((m, j) => {
        const wobble = 1 + Math.sin(k * 1.7 + j) * 0.6;
        const amount = Math.round(((notional / Math.max(1, markets.length)) * (funding / 100) * wobble) * 100) / 100;
        if (!amount) return;
        rows.push({
          id: `${farm.id}:funding:${k}:${m.symbol}`,
          kind: "funding",
          detail: `${m.symbol}-USD · ${amount >= 0 ? "received" : "paid"}`,
          amount,
          network: farm.network,
          hash: demoTxId(farm.network, `${farm.id}:funding:${k}:${m.symbol}`),
          at: new Date(last - k * 8 * HOUR).toISOString(),
          status: "Confirmed",
        });
      });
    }
  }

  // Performance fee crystallised weekly since launch, on gains above the high-water mark.
  feeRows(farm, now).forEach((r) => rows.push(r));
  return rows.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

function feeRows(farm: Farm, now: number): LedgerRow[] {
  const fee = Number(farm.values.performanceFee) || 0;
  if (!fee || farm.apy <= 0) return [];
  const launched = Date.parse(farm.createdAt);
  const weeks = Math.min(52, Math.floor((now - launched) / (7 * DAY)));
  const weekly = (farm.tvl * (farm.apy / 100)) / 52;
  return Array.from({ length: weeks }, (_, k) => {
    const at = now - (k + 1) * 7 * DAY + 6 * HOUR;
    const amount = Math.round(weekly * (fee / 100) * (0.75 + ((k * 37) % 50) / 100) * 100) / 100;
    return {
      id: `${farm.id}:fee:${k}`,
      kind: "fee" as const,
      detail: "Performance fee · high-water mark",
      amount,
      network: farm.network,
      hash: demoTxId(farm.network, `${farm.id}:fee:${k}`),
      at: new Date(at).toISOString(),
      status: "Confirmed" as const,
    };
  });
}

/* ---------------------------- Headline stats ------------------------- */

export function dtfHeadline(farm: Farm, managerName: string, now = Date.now()) {
  const capacity = Number(farm.values.capacity) || 0;
  const week = now - 7 * DAY;
  const lp = lpTransactions(farm, now).filter((t) => t.status === "Confirmed" && Date.parse(t.timestamp) >= week);
  const deposits = lp.filter((t) => t.type === "Deposit");
  const withdrawals = lp.filter((t) => t.type === "Withdrawal");
  const netFlows = deposits.reduce((s, t) => s + t.amount, 0) - withdrawals.reduce((s, t) => s + t.amount, 0);
  const stats = farm.source === "local" ? null : dtfStats(dtfFromFarm(farm, managerName), now);
  const fees = feeRows(farm, now).reduce((s, r) => s + (r.amount ?? 0), 0);
  return {
    tvl: farm.tvl,
    capacity,
    capacityPct: capacity > 0 ? Math.min(100, (farm.tvl / capacity) * 100) : null,
    return30d: stats?.return30dPct ?? null,
    /** TVL change over the last 24 hours, in percent. Null without a day of history. */
    tvlChange24h: stats && stats.tvl24hAgo > 0 ? (stats.tvl / stats.tvl24hAgo - 1) * 100 : null,
    /** Yield the strategy generated for LPs since launch (simulated history). */
    yieldGenerated: stats?.yieldGenerated ?? null,
    nav: stats?.nav ?? null,
    netFlows7d: netFlows,
    deposits7d: deposits.length,
    withdrawals7d: withdrawals.length,
    lps: farmFinancialMetrics(farm).activeLps,
    newLps7d: new Set(deposits.map((t) => t.wallet)).size,
    feesEarned: fees,
    performanceFee: Number(farm.values.performanceFee) || 0,
  };
}

/* --------------------------- Open position --------------------------- */

export type PerpPosition = {
  pair: string;
  market: string;
  side: "Long" | "Short";
  size: number;
  quantity: number;
  entry: number;
  mark: number;
  leverage: number;
  cap: number;
  pnl: number;
  funding: number;
  liquidationAwayPct: number;
};

/** The DTF's open perp position, from its recorded trades. Null when flat. */
export function perpPosition(farm: Farm): PerpPosition | null {
  const size = Number(farm.values.demoTradeSize) || 0;
  if (farm.type !== "PERPETUAL" || size <= 0) return null;
  const pair = String(farm.values.demoTradePair || perpetualPair(farm));
  const market = findPerpetualMarket(pair);
  const mark = market?.price ?? Number(farm.values.markPriceUsd) ?? 0;
  const entry = Number(farm.values.demoEntryPrice) || mark;
  const side = String(farm.values.demoTradeSide) === "Short" ? "Short" : "Long";
  const leverage = Number(farm.values.demoTradeLeverage) || Number(farm.values.leverage) || 1;
  const base = pair.split("/")[0];
  const cap = parseMarkets(farm.values.markets, farm.values).find((m) => m.symbol === base)?.max ?? Number(farm.values.leverage) ?? leverage;
  const pnl = entry ? ((mark - entry) / entry) * size * (side === "Short" ? -1 : 1) : 0;
  return {
    pair,
    market: `${base}-USD`,
    side,
    size,
    quantity: Number(farm.values.demoTradeQuantity) || (entry ? size / entry : 0),
    entry,
    mark,
    leverage,
    cap: Math.max(cap, leverage),
    pnl,
    funding: market?.funding ?? perpetualHealth(farm).fundingRate,
    liquidationAwayPct: Math.max(1, 100 / leverage - 2.5),
  };
}

/* ---------------------------- Capital split -------------------------- */

export type CapitalRow = { label: string; value: number; tone: "deployed" | "idle" | "pending" };

/** Where LP funds sit now. Perpetuals match the bridge balances: free to bridge, buffer, on the venue. */
export function capitalSplit(farm: Farm, now = Date.now()) {
  const base = String(farm.values.asset || "USDC");
  const pending = Math.min(
    farm.tvl,
    lpTransactions(farm, now).filter((t) => t.type === "Withdrawal" && t.status === "Pending").reduce((s, t) => s + t.amount, 0),
  );
  if (farm.type === "PERPETUAL") {
    const b = perpBalances(farm);
    const venue = String(farm.values.venue || "Hyperliquid");
    const rows: CapitalRow[] = [
      { label: `On ${venue} (margin)`, value: b.onVenue, tone: "deployed" },
      { label: "Available to bridge", value: b.available, tone: "idle" },
      { label: `Buffer on ${farm.network} · covers withdrawals`, value: b.buffer, tone: "pending" },
    ];
    return { base, pending, idle: b.available + b.buffer, total: farm.tvl, rows };
  }
  let deployed =
    farm.type === "SPOT"
      ? (farm.tvl * spotComposition(farm).assets.filter((a) => a.asset !== base).reduce((s, a) => s + a.weight, 0)) / 100
      : (farm.tvl * indexWeights(farm).filter((w) => w.asset !== base).reduce((s, w) => s + w.current, 0)) / 100;
  if (farm.values.liquidatedAt) deployed = 0;
  deployed = Math.min(deployed, Math.max(0, farm.tvl - pending));
  const idle = Math.max(0, farm.tvl - deployed - pending);
  const rows: CapitalRow[] = [
    { label: farm.type === "INDEX" ? "In index assets" : "In positions", value: deployed, tone: "deployed" },
    { label: `Idle ${base}`, value: idle, tone: "idle" },
    { label: "Pending withdrawals", value: pending, tone: "pending" },
  ];
  return { base, pending, idle, total: farm.tvl, rows };
}

/* ---------------------------- Needs attention ------------------------ */

export type AttentionAction = "reduce" | "review-market" | "bridge" | "rebalance" | "trade" | "view-withdrawals";
export type AttentionItem = { id: string; tone: "danger" | "warning" | "info"; title: string; detail: string; action?: { label: string; kind: AttentionAction; market?: string } };

export function attentionItems(farm: Farm, now = Date.now()): AttentionItem[] {
  if (farm.source === "local") return [];
  const items: AttentionItem[] = [];
  const position = perpPosition(farm);
  if (position && position.leverage >= position.cap * 0.8)
    items.push({
      id: "leverage",
      tone: "danger",
      title: `${position.market} is at ${position.leverage}× of your ${position.cap}× cap`,
      detail: `Liquidation about ${position.liquidationAwayPct.toFixed(1)}% away`,
      action: { label: "Reduce position", kind: "reduce", market: position.pair },
    });
  if (farm.type === "PERPETUAL") {
    const funding = position?.funding ?? perpetualHealth(farm).fundingRate;
    if (funding < 0)
      items.push({
        id: "funding",
        tone: "warning",
        title: `Funding turned negative on ${position?.market ?? `${String(farm.values.underlying || "ETH")}-USD`}`,
        detail: `${position?.side === "Short" ? "Shorts" : "Longs"} now pay ${Math.abs(funding).toFixed(4)}% / 8h`,
        action: { label: "Review", kind: "review-market", market: position?.pair },
      });
    const b = perpBalances(farm);
    if (b.total > 0 && b.onVenue / b.total < 0.1)
      items.push({
        id: "collateral",
        tone: "warning",
        title: `Little collateral on ${String(farm.values.venue || "Hyperliquid")}`,
        detail: `${b.onVenue / b.total < 0.01 ? "Under 1%" : `${Math.round((b.onVenue / b.total) * 100)}%`} of TVL is on the venue. Bridge more to trade.`,
        action: { label: "Bridge assets", kind: "bridge" },
      });
  }
  if (farm.type === "INDEX" && !farm.values.liquidatedAt) {
    const drifted = indexWeights(farm).filter((w) => w.flagged);
    if (drifted.length)
      items.push({
        id: "drift",
        tone: "warning",
        title: `${drifted.length} asset${drifted.length === 1 ? "" : "s"} drifted past the rebalance threshold`,
        detail: drifted.map((w) => `${w.asset} ${w.drift >= 0 ? "+" : ""}${w.drift.toFixed(1)}pp`).join(" · "),
        action: { label: "Rebalance", kind: "rebalance" },
      });
  }
  if (farm.values.liquidatedAt)
    items.push({
      id: "liquidated",
      tone: "info",
      title: `Fully in ${String(farm.values.asset || "USDC")} after liquidation`,
      detail: "Rebalance to restore the target weights.",
      action: { label: "Rebalance", kind: "rebalance" },
    });
  if (farm.type === "SPOT") {
    const base = String(farm.values.asset || "USDC");
    const idle = spotComposition(farm).assets.find((a) => a.asset === base)?.weight ?? 0;
    if (idle >= 50)
      items.push({ id: "idle", tone: "info", title: `${Math.round(idle)}% sits idle in ${base}`, detail: "Idle funds don't earn the strategy's yield.", action: { label: "Trade", kind: "trade" } });
  }
  const capacity = Number(farm.values.capacity) || 0;
  if (capacity > 0 && farm.tvl / capacity >= 0.85)
    items.push({ id: "capacity", tone: "warning", title: `TVL is at ${Math.round((farm.tvl / capacity) * 100)}% of capacity`, detail: `New deposits stop at ${usd(capacity)}.` });
  const pending = lpTransactions(farm, now).filter((t) => t.type === "Withdrawal" && t.status === "Pending");
  if (pending.length) {
    const total = pending.reduce((s, t) => s + t.amount, 0);
    const { idle } = capitalSplit(farm, now);
    items.push({
      id: "withdrawals",
      tone: idle >= total ? "info" : "warning",
      title: `${pending.length} withdrawal${pending.length === 1 ? "" : "s"} pending · ${usd(total)}`,
      detail: idle >= total ? `Settles within 24 hours. Idle ${String(farm.values.asset || "USDC")} covers it.` : "Idle funds don't cover it. Free up capital before it settles.",
      action: { label: "View", kind: "view-withdrawals" },
    });
  }
  return items;
}

/* ------------------------------ Activity ----------------------------- */

export type FeedCategory = "trade" | "settings" | "alert" | "lp";
export type FeedItem = {
  id: string;
  at: string;
  category: FeedCategory;
  actor: "You" | "System" | "LPs";
  icon: "trade" | "rebalance" | "liquidate" | "bridge" | "deploy" | "alert" | "deposit" | "withdrawal" | "settings";
  tone?: "danger" | "warning";
  title: string;
  detail?: string;
};

const iconFor: Record<string, FeedItem["icon"]> = { targets: "settings", trade: "trade", order: "trade", limit: "trade", rebalance: "rebalance", liquidate: "liquidate", bridge: "bridge", deploy: "deploy" };

/** Manager actions, system alerts and LP flows (grouped per day), newest first. */
export function activityFeed(farm: Farm, now = Date.now()): FeedItem[] {
  const items: FeedItem[] = managerActivity(farm).map((a) => ({
    id: a.id,
    at: a.at,
    category: a.kind === "deploy" || a.kind === "targets" ? "settings" : "trade",
    actor: "You",
    icon: iconFor[a.kind] ?? "settings",
    title: a.title,
    detail: a.detail,
  }));
  attentionItems(farm, now).forEach((a, i) =>
    items.push({
      id: `alert-${a.id}`,
      at: new Date(Math.floor(now / HOUR) * HOUR - (i + 1) * 47 * 60_000).toISOString(),
      category: "alert",
      actor: "System",
      icon: "alert",
      tone: a.tone === "danger" ? "danger" : "warning",
      title: `Alert · ${a.title}`,
      detail: a.detail,
    }),
  );
  // LP flows, one line per day and direction.
  const byDay = new Map<string, { deposits: LpTransaction[]; withdrawals: LpTransaction[] }>();
  lpTransactions(farm, now)
    .filter((t) => t.status === "Confirmed")
    .forEach((t) => {
      const key = t.timestamp.slice(0, 10);
      const day = byDay.get(key) ?? { deposits: [], withdrawals: [] };
      (t.type === "Deposit" ? day.deposits : day.withdrawals).push(t);
      byDay.set(key, day);
    });
  byDay.forEach((day, key) => {
    ([
      ["deposit", day.deposits],
      ["withdrawal", day.withdrawals],
    ] as const).forEach(([kind, list]) => {
      if (!list.length) return;
      const total = list.reduce((s, t) => s + t.amount, 0);
      const wallets = new Set(list.map((t) => t.wallet)).size;
      items.push({
        id: `lp-${kind}-${key}`,
        at: list[0].timestamp,
        category: "lp",
        actor: "LPs",
        icon: kind,
        title: `${list.length} ${kind === "deposit" ? "new deposit" : "withdrawal"}${list.length === 1 ? "" : "s"}`,
        detail: `${usd(total)} total from ${wallets} LP${wallets === 1 ? "" : "s"}`,
      });
    });
  });
  return items.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

/** "Today", "Yesterday" or a date, for grouping the activity feed. */
export function dayLabel(at: string | number, now = Date.now()) {
  const d = new Date(at);
  const startOf = (t: number) => new Date(new Date(t).toDateString()).getTime();
  const diff = Math.round((startOf(now) - startOf(d.getTime())) / DAY);
  if (diff === 0) return "Today";
  if (diff === 1) return "Yesterday";
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

/** Short relative time: "12m ago", "3h ago", "2d ago". */
export function timeAgo(at: string | number, now = Date.now()) {
  const mins = Math.max(0, Math.round((now - new Date(at).getTime()) / 60_000));
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.round(hours / 24)}d ago`;
}

function usd(n: number) {
  return n >= 1_000_000 ? `$${(n / 1_000_000).toFixed(n % 1_000_000 ? 2 : 0)}M` : n >= 10_000 ? `$${(n / 1000).toFixed(1)}K` : `$${Math.round(n).toLocaleString("en-US")}`;
}

/* --------------------------- Index targets --------------------------- */

/**
 * An Index DTF rebalances toward target weights the manager has set. Launch weights are a starting
 * point; the manager reviews and saves targets before the first rebalance.
 */
export function targetsSet(farm: Farm) {
  return farm.type === "INDEX" && farm.allocations.length > 0 && Boolean(farm.values.targetsSetAt);
}

/** Why Rebalance is unavailable, or null when it can run. */
export function rebalanceBlocker(farm: Farm): string | null {
  if (farm.type !== "INDEX") return "Only Index DTFs rebalance.";
  if (!targetsSet(farm)) return "Set target weights before rebalancing.";
  if (!indexWeights(farm).some((w) => Math.abs(w.drift) >= 0.1)) return "Weights already match the targets.";
  return null;
}

/** Problems with proposed targets, or null when they can be saved. */
export function targetErrors(targets: { asset: string; weight: number }[]): string | null {
  if (!targets.length) return "Add at least one asset.";
  if (targets.some((t) => !Number.isFinite(t.weight) || t.weight < 0 || t.weight > 100)) return "Each weight must be between 0% and 100%.";
  const total = Math.round(targets.reduce((s, t) => s + t.weight, 0) * 100) / 100;
  if (total !== 100) return `Weights add up to ${total}%. They must total 100%.`;
  return null;
}

/** Saves new target weights on the DTF and logs the change. Throws with a user-facing message. */
export function applyTargets(farm: Farm, targets: { asset: string; weight: number }[], now = new Date()): Farm {
  const error = targetErrors(targets);
  if (error) throw new Error(error);
  const before = new Map(farm.allocations.map((a) => [a.asset, a.weight]));
  const changed = targets.filter((t) => Math.abs((before.get(t.asset) ?? 0) - t.weight) >= 0.05);
  // Current weights stay where they are; only the targets move, so drift shows what a rebalance will do.
  const current = Object.fromEntries(indexWeights(farm).map((w) => [`currentWeight_${w.asset}`, w.current]));
  const next: Farm = {
    ...farm,
    allocations: targets.map((t) => ({ ...(farm.allocations.find((a) => a.asset === t.asset) ?? {}), asset: t.asset, weight: t.weight })),
    values: { ...farm.values, ...current, targetsSetAt: now.toISOString() },
  };
  return logActivity(
    next,
    {
      kind: "targets",
      title: "Target weights updated",
      detail: changed.length ? changed.map((t) => `${t.asset} ${(before.get(t.asset) ?? 0).toFixed(1)}% → ${t.weight.toFixed(1)}%`).join(", ") : "Launch weights confirmed",
    },
    now,
  );
}
