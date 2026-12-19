import { DEGEN_TOKEN_VENUES, DEGEN_VENUES, type DegenVenueId } from "./strategy";
import { isStable, tokenPrice } from "./trading";

/**
 * Quotes from several aggregators and DEXs for one trade, so a manager can pick the route a DTF trades through.
 * Preview: every quote is estimated from reference prices with each provider's typical fee and depth. Nothing is
 * requested from the providers and nothing is sent.
 */

export type RouteKind = "aggregator" | "dex" | "bridge" | "twap";
/** One slice of the order: the share it carries, the venue and pool it fills on, and the tokens it passes through. */
export type RouteLeg = { venue: string; pool: string; pct: number; path: string[] };
export type RouteQuote = {
  id: string;
  name: string;
  kind: RouteKind;
  /** Units of the output token received. */
  amountOut: number;
  /** USD value received, after the provider fee and price impact. Null when the pair has no reference price. */
  usdOut: number | null;
  /** Provider and pool fees, in USD and as a fraction of the input. */
  feeUsd: number | null;
  feePct: number;
  /** Estimated network fee in USD. */
  networkFeeUsd: number | null;
  /** Price impact, as a percentage. */
  priceImpact: number | null;
  legs: RouteLeg[];
  /** Highest value received after the network fee. */
  best: boolean;
  /** Estimated time to complete, in seconds (bridges and TWAP orders). */
  etaSec?: number;
  /** Short facts shown with the quote, e.g. "MEV protected". */
  tags?: string[];
};

/** "12s", "3 min", "2 h", "3 days". */
export function formatEta(sec: number) {
  if (sec < 60) return `${Math.max(1, Math.round(sec))}s`;
  if (sec < 3600) return `${Math.round(sec / 60)} min`;
  if (sec < 86_400) return `${+(sec / 3600).toFixed(1)} h`;
  const d = +(sec / 86_400).toFixed(1);
  return `${d} day${d === 1 ? "" : "s"}`;
}

type Provider = {
  id: string;
  name: string;
  kind: RouteKind;
  /** Fee as a fraction of the input. */
  fee: number;
  /** How deep its liquidity is: lower means less price impact. */
  depth: number;
  /** Network fee in USD. Aggregators split orders, so they cost a little more gas. */
  gasUsd: number;
  /** Venues and pools an aggregator splits across, with the share of each. Empty for a single DEX. */
  split: { venue: string; pool: string; pct: number }[];
};

const BASE_PROVIDERS: Provider[] = [
  { id: "1inch", name: "1inch", kind: "aggregator", fee: 0.0007, depth: 0.82, gasUsd: 0.06, split: [{ venue: "Uniswap", pool: "Uniswap v3 · 0.05%", pct: 55 }, { venue: "Aerodrome", pool: "Slipstream", pct: 45 }] },
  { id: "odos", name: "Odos", kind: "aggregator", fee: 0.0006, depth: 0.8, gasUsd: 0.07, split: [{ venue: "Aerodrome", pool: "Slipstream", pct: 50 }, { venue: "Uniswap", pool: "Uniswap v3 · 0.05%", pct: 35 }, { venue: "Curve", pool: "Stable", pct: 15 }] },
  { id: "0x", name: "0x", kind: "aggregator", fee: 0.0008, depth: 0.86, gasUsd: 0.05, split: [{ venue: "Uniswap", pool: "Uniswap v3 · 0.05%", pct: 70 }, { venue: "Aerodrome", pool: "Volatile", pct: 30 }] },
  { id: "kyberswap", name: "KyberSwap", kind: "aggregator", fee: 0.0008, depth: 0.9, gasUsd: 0.06, split: [{ venue: "Uniswap", pool: "Uniswap v3 · 0.3%", pct: 60 }, { venue: "Aerodrome", pool: "Slipstream", pct: 40 }] },
  { id: "uniswap", name: "Uniswap v3", kind: "dex", fee: 0.0005, depth: 1.15, gasUsd: 0.03, split: [] },
  { id: "aerodrome", name: "Aerodrome", kind: "dex", fee: 0.0005, depth: 1.05, gasUsd: 0.03, split: [] },
];

const SOLANA_POOLS: Record<DegenVenueId, string> = { orca: "Whirlpool", raydium: "Raydium CLMM", meteora: "Meteora DLMM", pumpfun: "Pump.fun Amm" };
const SOLANA_DEX: Record<DegenVenueId, { fee: number; depth: number }> = {
  orca: { fee: 0.003, depth: 1.05 },
  raydium: { fee: 0.0025, depth: 1 },
  meteora: { fee: 0.002, depth: 1.1 },
  pumpfun: { fee: 0.0025, depth: 1.6 },
};

/** Solana: Jupiter splits across the DTF's venues that list the token; each venue can also be traded directly. */
function solanaProviders(token: string, venues: readonly DegenVenueId[]): Provider[] {
  const listed = venues.filter((v) => DEGEN_TOKEN_VENUES[token]?.includes(v) ?? true);
  if (!listed.length) return [];
  const shares = listed.length === 1 ? [100] : listed.length === 2 ? [60, 40] : listed.length === 3 ? [50, 30, 20] : [40, 30, 20, 10];
  const nameOf = (id: DegenVenueId) => DEGEN_VENUES.find((v) => v.id === id)?.name ?? id;
  return [
    { id: "jupiter", name: "Jupiter", kind: "aggregator", fee: 0.0015, depth: 0.78, gasUsd: 0.004, split: listed.map((v, i) => ({ venue: nameOf(v), pool: SOLANA_POOLS[v], pct: shares[i] })) },
    ...listed.map((v) => ({ id: v, name: nameOf(v), kind: "dex" as const, ...SOLANA_DEX[v], gasUsd: 0.002, split: [] })),
  ];
}

/** Small, stable per-provider variation so quotes differ the way real ones do, without changing between renders. */
function wobble(key: string) {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  return ((h >>> 0) % 1000) / 1000; // 0..1
}

/** Tokens the order passes through: direct when one side is a stablecoin, otherwise through USDC. */
function pathFor(from: string, to: string) {
  return isStable(from) || isStable(to) || from === "USDC" || to === "USDC" ? [from, to] : [from, "USDC", to];
}

export type RouteNetwork = "Base" | "Solana";
export type RouteOptions = { network: RouteNetwork; venues?: readonly DegenVenueId[] };

/** Every provider's quote for selling `amountIn` of `from` into `to`, best first. Empty when the trade can't be priced. */
export function routeQuotes(from: string, to: string, amountIn: number, opts: RouteOptions): RouteQuote[] {
  const pIn = tokenPrice(from);
  const pOut = tokenPrice(to);
  if (!pIn || !pOut || !(amountIn > 0) || from === to) return [];
  const usdIn = amountIn * pIn;
  const market = isStable(from) ? to : from;
  const providers = opts.network === "Solana" ? solanaProviders(market, opts.venues ?? DEGEN_VENUES.map((v) => v.id)) : BASE_PROVIDERS;
  const path = pathFor(from, to);
  const quotes = providers.map((p): RouteQuote => {
    const w = wobble(`${p.id}:${from}:${to}`);
    const depth = p.depth * (0.92 + w * 0.16);
    const fee = p.fee * (0.9 + w * 0.2);
    const priceImpact = Math.min(5, (usdIn / 2_000_000) * 100 * depth);
    const feeUsd = usdIn * fee;
    const usdOut = (usdIn - feeUsd) * (1 - priceImpact / 100);
    const legs = p.split.length ? p.split.map((s) => ({ ...s, path })) : [{ venue: p.name, pool: p.kind === "dex" && opts.network === "Solana" ? SOLANA_POOLS[p.id as DegenVenueId] : p.id === "uniswap" ? "0.05% fee pool" : "Slipstream pool", pct: 100, path }];
    return { id: p.id, name: p.name, kind: p.kind, amountOut: usdOut / pOut, usdOut, feeUsd, feePct: fee * 100, networkFeeUsd: p.gasUsd, priceImpact, legs, best: false };
  });
  return markBest(quotes);
}

/** Sorts by value received after the network fee and flags the best one. */
export function markBest(quotes: RouteQuote[]): RouteQuote[] {
  // Only net off the network fee when the output has a USD value; otherwise compare token amounts.
  const net = (q: RouteQuote) => (q.usdOut === null ? q.amountOut : q.usdOut - (q.networkFeeUsd ?? 0));
  const sorted = [...quotes].sort((a, b) => net(b) - net(a));
  return sorted.map((q, i) => ({ ...q, best: i === 0 }));
}

/** The quote to use: the picked provider if it can still quote this trade, otherwise the best. */
export function pickRoute(quotes: RouteQuote[], id: string | null | undefined): RouteQuote | null {
  return (id && quotes.find((q) => q.id === id)) || quotes[0] || null;
}

/** How much less a quote returns than the best one, as a percentage (0 for the best). */
export function behindBest(quotes: RouteQuote[], q: RouteQuote) {
  const best = quotes[0];
  if (!best || best.id === q.id || !best.amountOut) return 0;
  return ((best.amountOut - q.amountOut) / best.amountOut) * 100;
}

/** "1inch · 2 venues", "Orca". */
export function routeSummary(q: RouteQuote) {
  const venues = new Set(q.legs.map((l) => l.venue)).size;
  return q.kind === "aggregator" ? `${q.name} · ${venues} venue${venues === 1 ? "" : "s"}` : q.name;
}
