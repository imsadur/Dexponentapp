import { REBALANCED_TOKENS, degenTokensFor, degenVenues, hasFeature, isBasketType, isTargetBasket, type Farm } from "./strategy";
import { indexHoldingWeights, indexWeights, perpBalances, spotComposition } from "./metrics";
import { logActivity } from "./manager-activity";
import { tokenPrice } from "./trading";
import { pickRoute, routeQuotes, type RouteOptions, type RouteQuote } from "./route-quotes";

/**
 * Spot market trades (buy, sell, swap) and perp collateral bridging for a manager's DTF. Preview only: quotes use reference
 * prices and fixed fee estimates, and results are recorded on the DTF locally. Nothing is sent.
 */

/** Tokens a Spot DTF can trade into (plus anything it already holds). */
export const SWAP_TOKENS = ["USDC", "USDT", "ETH", "WBTC", "SOL", "ARB", "LINK"];
/** Estimated route fee, as a fraction. */
export const SWAP_FEE = 0.001;
export const SLIPPAGE_OPTIONS = [0.1, 0.5, 1] as const;

/** Super DTFs keep part of their NAV as perp margin on the venue; that part isn't a spot holding. */
export function venueUsd(farm: Farm) {
  return farm.type === "SUPER" ? Math.max(0, Number(farm.values.venueBalance) || 0) : 0;
}

/** USD value held per asset (Spot and basket DTFs). Excludes a Super DTF's perp margin on the venue. */
export function spotBalancesUsd(farm: Farm): Record<string, number> {
  const out: Record<string, number> = {};
  const spotTvl = Math.max(0, farm.tvl - venueUsd(farm));
  const rows = isBasketType(farm.type) ? indexHoldingWeights(farm) : spotComposition(farm).assets;
  for (const a of rows) out[a.asset] = (out[a.asset] ?? 0) + (spotTvl * a.weight) / 100;
  return out;
}

/** Token units held, by asset. */
export function spotBalanceUnits(farm: Farm, symbol: string) {
  const usd = spotBalancesUsd(farm)[symbol] ?? 0;
  const price = tokenPrice(symbol);
  return price ? usd / price : 0;
}

export function swapTokens(farm: Farm) {
  // Rebalanced and Super DTFs can sell anything they hold and buy any supported Base token.
  if (isTargetBasket(farm.type))
    return Array.from(new Set([String(farm.values.asset || "USDC"), ...farm.allocations.map((a) => a.asset), ...Object.keys(spotBalancesUsd(farm)), ...REBALANCED_TOKENS]));
  // Degen DTFs can trade every token listed on their venues, plus anything they hold.
  if (farm.type === "DEGEN")
    return Array.from(new Set([String(farm.values.asset || "USDC"), ...degenTokensFor(farm.values), ...farm.allocations.map((a) => a.asset), ...Object.keys(spotBalancesUsd(farm))]));
  // Index DTFs trade only their own tokens and their base asset.
  if (isBasketType(farm.type)) return Array.from(new Set([String(farm.values.asset || "USDC"), ...farm.allocations.map((a) => a.asset)]));
  return Array.from(new Set([...spotComposition(farm).assets.map((a) => a.asset), ...SWAP_TOKENS]));
}

export type IndexCap = { asset: string; cap: number; current: number; after: number; roomUsd: number; ok: boolean };

/**
 * Checks a trade into `to` against the Index DTF's indicative allocation. The manager can reduce an asset freely but
 * can't buy it above its cap (% of NAV after the trade). Null when no cap applies (not an Index, or buying the base).
 */
export function indexCapCheck(farm: Farm, from: string, to: string, amountIn: number, withQuote?: SwapQuote | null): IndexCap | null {
  // Rebalanced: the allocation is a target to rebalance back to, not a cap, so swaps aren't blocked.
  // Degen: no caps, any Solana token.
  if (!isBasketType(farm.type) || isTargetBasket(farm.type) || farm.type === "DEGEN" || to === String(farm.values.asset || "USDC")) return null;
  const w = indexWeights(farm).find((x) => x.asset === to);
  const cap = w?.weight ?? 0;
  const current = w?.current ?? 0;
  const balances = spotBalancesUsd(farm);
  const roomUsd = Math.max(0, (cap / 100) * farm.tvl - (balances[to] ?? 0));
  const quote = withQuote ?? quoteSwap(from, to, amountIn);
  if (!quote) return { asset: to, cap, current, after: current, roomUsd, ok: true };
  const tvlAfter = farm.tvl - quote.usdIn + quote.usdOut;
  const after = tvlAfter > 0 ? (((balances[to] ?? 0) + quote.usdOut) / tvlAfter) * 100 : 0;
  return { asset: to, cap, current, after, roomUsd, ok: after <= cap + 0.005 };
}

/** The user-facing reason a trade breaks the cap. */
export function capMessage(c: IndexCap) {
  if (c.cap <= 0) return `${c.asset} isn't part of this index.`;
  return `${c.asset} is capped at ${c.cap.toFixed(c.cap % 1 ? 1 : 0)}% of NAV by the indicative allocation. This trade would take it to ${c.after.toFixed(1)}%.`;
}

export type SwapQuote = { usdIn: number; amountOut: number; usdOut: number; rate: number; priceImpact: number; fee: number };

/** Quote for selling `amountIn` units of `from` into `to`. Price impact grows with size. */
export function quoteSwap(from: string, to: string, amountIn: number): SwapQuote | null {
  const pIn = tokenPrice(from);
  const pOut = tokenPrice(to);
  if (!pIn || !pOut || !(amountIn > 0) || from === to) return null;
  const usdIn = amountIn * pIn;
  const priceImpact = Math.min(3, (usdIn / 2_000_000) * 100);
  const fee = usdIn * SWAP_FEE;
  const usdOut = (usdIn - fee) * (1 - priceImpact / 100);
  return { usdIn, amountOut: usdOut / pOut, usdOut, rate: pIn / pOut, priceImpact, fee };
}

/** Where a DTF's trades can route: Solana DTFs through Jupiter and their venues, the rest through Base aggregators and DEXs. */
export function routeOptionsFor(farm: Farm): RouteOptions {
  return farm.type === "DEGEN" || farm.network === "Solana" ? { network: "Solana", venues: degenVenues(farm.values).map((v) => v.id) } : { network: "Base" };
}
export const farmRouteQuotes = (farm: Farm, from: string, to: string, amountIn: number) => routeQuotes(from, to, amountIn, routeOptionsFor(farm));

/** A route quote in the shape the rest of the trade flow uses. */
export function routeAsQuote(base: SwapQuote, route: RouteQuote): SwapQuote {
  return { ...base, amountOut: route.amountOut, usdOut: route.usdOut ?? base.usdOut, fee: route.feeUsd ?? base.fee, priceImpact: route.priceImpact ?? base.priceImpact };
}

export type TradeSide = "buy" | "sell" | "swap";

/**
 * Where the trade card opens for a requested side and token. Buy and Sell trade a market token
 * against the base; a stablecoin has no market there, so it opens as a Swap with the base.
 */
export function tradeStart(base: string, markets: string[], side: string | null, asset: string | null): { side: TradeSide; asset?: string; from?: string; to?: string } | null {
  if (side !== "buy" && side !== "sell" && side !== "swap") return null;
  if (!asset || asset === base) return { side };
  if (markets.includes(asset)) return side === "swap" ? { side, from: base, to: asset } : { side, asset };
  return side === "sell" ? { side: "swap", from: asset, to: base } : { side: "swap", from: base, to: asset };
}

/** Executes a market trade on the DTF's balances. Throws with a user-facing message if it can't. */
export function applySwap(farm: Farm, from: string, to: string, amountIn: number, now = new Date(), side: TradeSide = "swap", routeId?: string | null): Farm {
  const baseQuote = quoteSwap(from, to, amountIn);
  if (!baseQuote) throw new Error("Enter an amount and choose two different tokens.");
  // A picked route must still be able to quote this trade; never fall back to another provider silently.
  const route = routeId ? pickRoute(farmRouteQuotes(farm, from, to, amountIn), routeId) : null;
  if (routeId && route?.id !== routeId) throw new Error("That route can't quote this trade now. Pick another route and try again.");
  const quote = route ? routeAsQuote(baseQuote, route) : baseQuote;
  if (farm.type === "SUPER" && !hasFeature(farm, "swap")) throw new Error("Swaps are turned off for this DTF.");
  const balances = spotBalancesUsd(farm);
  if ((balances[from] ?? 0) + 1e-6 < quote.usdIn) throw new Error(`Insufficient ${from} in this DTF.`);
  const cap = indexCapCheck(farm, from, to, amountIn, quote);
  if (cap && !cap.ok) throw new Error(capMessage(cap));
  balances[from] = (balances[from] ?? 0) - quote.usdIn;
  balances[to] = (balances[to] ?? 0) + quote.usdOut;
  const tvl = Object.values(balances).reduce((s, v) => s + v, 0) + venueUsd(farm);
  const values: Farm["values"] = { ...farm.values, spotBalances: JSON.stringify(balances) };
  // Buying back into assets ends the "fully in base" state after a liquidation.
  delete values.liquidatedAt;
  const next: Farm = { ...farm, tvl, values };
  return logActivity(
    next,
    {
      kind: "trade",
      title: side === "buy" ? `Bought ${to}` : side === "sell" ? `Sold ${from}` : `Swapped ${from} → ${to}`,
      detail: `${fmtUnits(amountIn)} ${from} for ${fmtUnits(quote.amountOut)} ${to}${route ? ` via ${route.name}` : ""}`,
    },
    now,
  );
}

export type RebalanceLeg = { asset: string; current: number; target: number; currentUsd: number; targetUsd: number; deltaUsd: number };
export type RebalancePlan = { legs: RebalanceLeg[]; tradedUsd: number; feeUsd: number; maxDrift: number };

/**
 * What a rebalance would trade to bring a Rebalanced DTF back to its indicative allocation. Tokens outside the
 * allocation are sold; whatever the allocation leaves unassigned stays in the base asset.
 */
export function rebalancePlan(farm: Farm): RebalancePlan {
  const base = String(farm.values.asset || "USDC");
  const balances = spotBalancesUsd(farm);
  const total = Object.values(balances).reduce((s, v) => s + Math.max(0, v), 0) || farm.tvl;
  const targets: Record<string, number> = {};
  for (const a of farm.allocations) targets[a.asset] = (targets[a.asset] ?? 0) + a.weight;
  const allocated = Object.values(targets).reduce((s, v) => s + v, 0);
  targets[base] = (targets[base] ?? 0) + Math.max(0, 100 - allocated);
  const assets = Array.from(new Set([...farm.allocations.map((a) => a.asset), ...Object.keys(balances), base]));
  const legs = assets
    .map((asset) => {
      const currentUsd = Math.max(0, balances[asset] ?? 0);
      const target = targets[asset] ?? 0;
      const targetUsd = (target / 100) * total;
      return { asset, current: total ? (currentUsd / total) * 100 : 0, target, currentUsd, targetUsd, deltaUsd: targetUsd - currentUsd };
    })
    .filter((l) => l.currentUsd > 0.005 || l.target > 0);
  // Every dollar bought is a dollar sold: count the buy side once, charged at the route fee.
  const tradedUsd = legs.reduce((s, l) => s + (l.deltaUsd > 1 ? l.deltaUsd : 0), 0);
  const maxDrift = legs.reduce((m, l) => Math.max(m, Math.abs(l.current - l.target)), 0);
  return { legs, tradedUsd, feeUsd: tradedUsd * SWAP_FEE, maxDrift };
}

/** Executes a rebalance: balances move to the target weights, net of the route fee. */
export function applyRebalance(farm: Farm, now = new Date()): Farm {
  if (!isTargetBasket(farm.type) || !hasFeature(farm, "rebalance")) throw new Error("Rebalancing isn't available for this DTF.");
  const plan = rebalancePlan(farm);
  if (plan.tradedUsd < 1) throw new Error("Already at the indicative allocation. Nothing to trade.");
  const balances: Record<string, number> = {};
  // The route fee comes out of the whole DTF, so every token lands on its target weight of what's left.
  const total = plan.legs.reduce((s, l) => s + l.currentUsd, 0);
  const keep = total > 0 ? Math.max(0, total - plan.feeUsd) / total : 0;
  for (const l of plan.legs) if (l.targetUsd > 0.005) balances[l.asset] = l.targetUsd * keep;
  const tvl = Object.values(balances).reduce((s, v) => s + v, 0) + venueUsd(farm);
  const { liquidatedAt: _cleared, ...kept } = farm.values;
  void _cleared;
  const values: Farm["values"] = { ...kept, spotBalances: JSON.stringify(balances), lastRebalancedAt: now.toISOString() };
  const trades = plan.legs.filter((l) => Math.abs(l.deltaUsd) > 1).length;
  return logActivity(
    { ...farm, tvl, values },
    {
      kind: "rebalance",
      title: "Rebalanced to indicative allocation",
      detail: `${trades} trade${trades === 1 ? "" : "s"} · $${Math.round(plan.tradedUsd).toLocaleString("en-US")} moved · max drift ${plan.maxDrift.toFixed(1)}%`,
    },
    now,
  );
}

export type BridgeDirection = "in" | "out";
/** Estimated fixed fee to withdraw from the venue, in the base token. Preview estimate. */
export const BRIDGE_OUT_FEE = 1;
export const BRIDGE_MIN = 5;

export function bridgeQuote(direction: BridgeDirection, amount: number) {
  const fee = direction === "out" ? BRIDGE_OUT_FEE : 0;
  return { fee, receive: Math.max(0, amount - fee), eta: direction === "in" ? "About 1 minute" : "About 3–5 minutes" };
}

/** The most that can be bridged in a direction. */
export function bridgeMax(farm: Farm, direction: BridgeDirection) {
  if (farm.type === "SUPER")
    return direction === "in" ? Math.max(0, spotBalancesUsd(farm)[String(farm.values.asset || "USDC")] ?? 0) : venueUsd(farm);
  const b = perpBalances(farm);
  return direction === "in" ? b.available : b.onVenue;
}

/** Moves collateral between the DTF's network and the venue. */
export function applyBridge(farm: Farm, direction: BridgeDirection, amount: number, now = new Date()): Farm {
  if (!(amount >= BRIDGE_MIN)) throw new Error(`The minimum is ${BRIDGE_MIN} ${String(farm.values.asset || "USDC")}.`);
  const max = bridgeMax(farm, direction);
  if (amount > max + 1e-6) throw new Error(direction === "in" ? "More than is available to bridge." : `More than is on ${venueOf(farm)}.`);
  const b = perpBalances(farm);
  const { fee, receive } = bridgeQuote(direction, amount);
  const asset = String(farm.values.asset || "USDC");
  let next: Farm;
  if (farm.type === "SUPER") {
    // Margin leaves (or returns to) the DTF's base-token holding on Base.
    const balances = spotBalancesUsd(farm);
    const onVenue = venueUsd(farm);
    balances[asset] = (balances[asset] ?? 0) + (direction === "in" ? -amount : receive);
    const venueBalance = direction === "in" ? onVenue + receive : onVenue - amount;
    next = { ...farm, tvl: farm.tvl - fee, values: { ...farm.values, venueBalance, spotBalances: JSON.stringify(balances) } };
  } else {
    const venueBalance = direction === "in" ? b.onVenue + receive : b.onVenue - amount;
    next = { ...farm, tvl: farm.tvl - fee, values: { ...farm.values, venueBalance } };
  }
  return logActivity(
    next,
    {
      kind: "bridge",
      title: direction === "in" ? `Bridged ${asset} to ${venueOf(farm)}` : `Bridged ${asset} to ${farm.network}`,
      detail: `${fmtUnits(amount)} ${asset} from ${direction === "in" ? farm.network : venueOf(farm)}`,
    },
    now,
  );
}

export const venueOf = (farm: Farm) => String(farm.values.venue || "Hyperliquid");

export function fmtUnits(n: number) {
  if (!Number.isFinite(n)) return "0";
  const digits = n === 0 ? 2 : n < 1 ? 6 : n < 100 ? 4 : 2;
  return n.toLocaleString("en-US", { maximumFractionDigits: digits });
}
export function fmtPrice(n: number) {
  return n.toLocaleString("en-US", { maximumFractionDigits: n < 1 ? 6 : n < 100 ? 4 : 2 });
}
