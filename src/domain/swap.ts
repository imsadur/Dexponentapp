import type { Farm } from "./strategy";
import { indexHoldingWeights, indexWeights, perpBalances, spotComposition } from "./metrics";
import { logActivity } from "./manager-activity";
import { tokenPrice } from "./trading";

/**
 * Spot market trades (buy, sell, swap) and perp collateral bridging for a manager's DTF. Preview only: quotes use reference
 * prices and fixed fee estimates, and results are recorded on the DTF locally. Nothing is sent.
 */

/** Tokens a Spot DTF can trade into (plus anything it already holds). */
export const SWAP_TOKENS = ["USDC", "USDT", "ETH", "WBTC", "SOL", "ARB", "LINK"];
/** Estimated route fee, as a fraction. */
export const SWAP_FEE = 0.001;
export const SLIPPAGE_OPTIONS = [0.1, 0.5, 1] as const;

/** USD value held per asset (Spot and Index DTFs). */
export function spotBalancesUsd(farm: Farm): Record<string, number> {
  const out: Record<string, number> = {};
  const rows = farm.type === "INDEX" ? indexHoldingWeights(farm) : spotComposition(farm).assets;
  for (const a of rows) out[a.asset] = (out[a.asset] ?? 0) + (farm.tvl * a.weight) / 100;
  return out;
}

/** Token units held, by asset. */
export function spotBalanceUnits(farm: Farm, symbol: string) {
  const usd = spotBalancesUsd(farm)[symbol] ?? 0;
  const price = tokenPrice(symbol);
  return price ? usd / price : 0;
}

export function swapTokens(farm: Farm) {
  // An Index DTF trades only its own assets and its base asset.
  if (farm.type === "INDEX") return Array.from(new Set([String(farm.values.asset || "USDC"), ...farm.allocations.map((a) => a.asset)]));
  return Array.from(new Set([...spotComposition(farm).assets.map((a) => a.asset), ...SWAP_TOKENS]));
}

export type IndexCap = { asset: string; cap: number; current: number; after: number; roomUsd: number; ok: boolean };

/**
 * Checks a trade into `to` against the Index DTF's indicative allocation. The manager can reduce an asset freely but
 * can't buy it above its cap (% of NAV after the trade). Null when no cap applies (not an Index, or buying the base).
 */
export function indexCapCheck(farm: Farm, from: string, to: string, amountIn: number): IndexCap | null {
  if (farm.type !== "INDEX" || to === String(farm.values.asset || "USDC")) return null;
  const w = indexWeights(farm).find((x) => x.asset === to);
  const cap = w?.weight ?? 0;
  const current = w?.current ?? 0;
  const balances = spotBalancesUsd(farm);
  const roomUsd = Math.max(0, (cap / 100) * farm.tvl - (balances[to] ?? 0));
  const quote = quoteSwap(from, to, amountIn);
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
export function applySwap(farm: Farm, from: string, to: string, amountIn: number, now = new Date(), side: TradeSide = "swap"): Farm {
  const quote = quoteSwap(from, to, amountIn);
  if (!quote) throw new Error("Enter an amount and choose two different tokens.");
  const balances = spotBalancesUsd(farm);
  if ((balances[from] ?? 0) + 1e-6 < quote.usdIn) throw new Error(`Insufficient ${from} in this DTF.`);
  const cap = indexCapCheck(farm, from, to, amountIn);
  if (cap && !cap.ok) throw new Error(capMessage(cap));
  balances[from] = (balances[from] ?? 0) - quote.usdIn;
  balances[to] = (balances[to] ?? 0) + quote.usdOut;
  const tvl = Object.values(balances).reduce((s, v) => s + v, 0);
  const values: Farm["values"] = { ...farm.values, spotBalances: JSON.stringify(balances) };
  // Buying back into assets ends the "fully in base" state after a liquidation.
  delete values.liquidatedAt;
  const next: Farm = { ...farm, tvl, values };
  return logActivity(
    next,
    {
      kind: "trade",
      title: side === "buy" ? `Bought ${to}` : side === "sell" ? `Sold ${from}` : `Swapped ${from} → ${to}`,
      detail: `${fmtUnits(amountIn)} ${from} for ${fmtUnits(quote.amountOut)} ${to}`,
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
  const venueBalance = direction === "in" ? b.onVenue + receive : b.onVenue - amount;
  const next: Farm = { ...farm, tvl: farm.tvl - fee, values: { ...farm.values, venueBalance } };
  const asset = String(farm.values.asset || "USDC");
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
