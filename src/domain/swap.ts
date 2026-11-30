import type { Farm } from "./strategy";
import { perpBalances, spotComposition } from "./metrics";
import { logActivity } from "./manager-activity";
import { tokenPrice } from "./trading";

/**
 * Spot swaps and perp collateral bridging for a manager's DTF. Preview only: quotes use reference
 * prices and fixed fee estimates, and results are recorded on the DTF locally. Nothing is sent.
 */

/** Tokens a Spot DTF can trade into (plus anything it already holds). */
export const SWAP_TOKENS = ["USDC", "USDT", "ETH", "WBTC", "SOL", "ARB", "LINK"];
/** Estimated route fee, as a fraction. */
export const SWAP_FEE = 0.001;
export const SLIPPAGE_OPTIONS = [0.1, 0.5, 1] as const;

/** USD value held per asset. */
export function spotBalancesUsd(farm: Farm): Record<string, number> {
  const out: Record<string, number> = {};
  for (const a of spotComposition(farm).assets) out[a.asset] = (farm.tvl * a.weight) / 100;
  return out;
}

/** Token units held, by asset. */
export function spotBalanceUnits(farm: Farm, symbol: string) {
  const usd = spotBalancesUsd(farm)[symbol] ?? 0;
  const price = tokenPrice(symbol);
  return price ? usd / price : 0;
}

export function swapTokens(farm: Farm) {
  return Array.from(new Set([...spotComposition(farm).assets.map((a) => a.asset), ...SWAP_TOKENS]));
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

/** Executes a market swap on the DTF's balances. Throws with a user-facing message if it can't. */
export function applySwap(farm: Farm, from: string, to: string, amountIn: number, now = new Date()): Farm {
  const quote = quoteSwap(from, to, amountIn);
  if (!quote) throw new Error("Enter an amount and choose two different tokens.");
  const balances = spotBalancesUsd(farm);
  if ((balances[from] ?? 0) + 1e-6 < quote.usdIn) throw new Error(`Insufficient ${from} in this DTF.`);
  balances[from] = (balances[from] ?? 0) - quote.usdIn;
  balances[to] = (balances[to] ?? 0) + quote.usdOut;
  const tvl = Object.values(balances).reduce((s, v) => s + v, 0);
  const next: Farm = { ...farm, tvl, values: { ...farm.values, spotBalances: JSON.stringify(balances) } };
  return logActivity(
    next,
    {
      kind: "trade",
      title: `Swapped ${from} → ${to}`,
      detail: `${fmtUnits(amountIn)} ${from} for ${fmtUnits(quote.amountOut)} ${to}`,
    },
    now,
  );
}

export type LimitOrder = {
  id: string;
  from: string;
  to: string;
  amountIn: number;
  /** USD price of `from` at which the order sells. */
  target: number;
  createdAt: string;
  expiresAt: string;
};

export const EXPIRY_OPTIONS = [
  { id: "1H", label: "1H", ms: 3_600_000 },
  { id: "1D", label: "1D", ms: 86_400_000 },
  { id: "1W", label: "1W", ms: 7 * 86_400_000 },
  { id: "30D", label: "30D", ms: 30 * 86_400_000 },
] as const;

export function limitOrders(farm: Farm): LimitOrder[] {
  const raw = farm.values.spotLimitOrders;
  if (typeof raw !== "string" || !raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function placeLimitOrder(farm: Farm, order: Omit<LimitOrder, "id" | "createdAt">, now = new Date()): Farm {
  if (!(order.amountIn > 0)) throw new Error("Enter an amount.");
  if (!(order.target > 0)) throw new Error("Enter a target price.");
  if (order.from === order.to) throw new Error("Choose two different tokens.");
  if (spotBalanceUnits(farm, order.from) + 1e-9 < order.amountIn) throw new Error(`Insufficient ${order.from} in this DTF.`);
  const full: LimitOrder = { ...order, id: `lo-${now.getTime()}`, createdAt: now.toISOString() };
  const next: Farm = { ...farm, values: { ...farm.values, spotLimitOrders: JSON.stringify([...limitOrders(farm), full]) } };
  return logActivity(
    next,
    { kind: "limit", title: `Limit order: sell ${order.from} for ${order.to}`, detail: `${fmtUnits(order.amountIn)} ${order.from} at $${fmtPrice(order.target)}` },
    now,
  );
}

export function cancelLimitOrder(farm: Farm, id: string, now = new Date()): Farm {
  const order = limitOrders(farm).find((o) => o.id === id);
  if (!order) return farm;
  const next: Farm = { ...farm, values: { ...farm.values, spotLimitOrders: JSON.stringify(limitOrders(farm).filter((o) => o.id !== id)) } };
  return logActivity(next, { kind: "limit", title: "Limit order cancelled", detail: `${fmtUnits(order.amountIn)} ${order.from} at $${fmtPrice(order.target)}` }, now);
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
