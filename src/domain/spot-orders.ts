import type { Farm } from "./strategy";
import { applySwap, quoteSwap, spotBalanceUnits } from "./swap";
import { logActivity } from "./manager-activity";
import { tokenPrice } from "./trading";

/**
 * Buy / Sell orders for a manager's Degen DTF. Under the hood every fill is a swap through the route (Jupiter);
 * the manager sees an exchange-style ticket: Market fills now, Limit waits for a price.
 * Preview only: the order book is generated around reference prices and resting orders are kept on the DTF locally.
 */

export type OrderSide = "buy" | "sell";
export type OrderType = "market" | "limit";
export type BookLevel = { price: number; size: number; total: number };

export type LimitOrder = {
  id: string;
  side: OrderSide;
  /** The token bought or sold. */
  asset: string;
  /** Base asset paid (buy) or received (sell). */
  quote: string;
  /** Limit price in the quote asset per token. */
  price: number;
  /** Buy: quote spent. Sell: tokens sold. */
  amount: number;
  createdAt: string;
};

const SPREAD = 0.0012;
const STEP = 0.0009;

/** Price of `symbol` in `quote` units (USDC is about a dollar; SOL for a SOL-based DTF). */
export function quotePrice(symbol: string, quote = "USDC") {
  const p = tokenPrice(symbol);
  const q = tokenPrice(quote);
  return p && q ? p / q : null;
}

/**
 * A preview order book around the token's reference price, quoted in the DTF's base token: asks above, bids below,
 * depth growing away from the mid.
 */
export function orderBook(symbol: string, levels = 8, quote = "USDC"): { mid: number; asks: BookLevel[]; bids: BookLevel[] } | null {
  const mid = quotePrice(symbol, quote);
  const usd = tokenPrice(symbol);
  if (!mid || !usd) return null;
  // Deterministic per token so the book doesn't jump on every render.
  const seed = [...symbol].reduce((s, c) => s + c.charCodeAt(0), 0);
  const notional = (i: number) => 1_800 + ((seed * (i + 3) * 37) % 2_600) + i * 900;
  const side = (dir: 1 | -1) => {
    let total = 0;
    return Array.from({ length: levels }, (_, i) => {
      const price = mid * (1 + dir * (SPREAD / 2 + i * STEP));
      const size = notional(i + (dir > 0 ? 0 : 5)) / (usd * (price / mid));
      total += size;
      return { price, size, total };
    });
  };
  const asks = side(1).reverse(); // highest first, best ask last (next to the mid)
  const bids = side(-1); // best bid first
  return { mid, asks, bids };
}

export const bestAsk = (symbol: string, quote = "USDC") => orderBook(symbol, 1, quote)?.asks[0].price ?? null;
export const bestBid = (symbol: string, quote = "USDC") => orderBook(symbol, 1, quote)?.bids[0].price ?? null;

export function openOrders(farm: Farm): LimitOrder[] {
  const raw = farm.values.openOrders;
  if (typeof raw !== "string" || !raw) return [];
  try {
    const list = JSON.parse(raw) as LimitOrder[];
    return Array.isArray(list) ? list.filter((o) => o && typeof o.id === "string" && o.price > 0 && o.amount > 0) : [];
  } catch {
    return [];
  }
}

const withOrders = (farm: Farm, orders: LimitOrder[]): Farm => ({ ...farm, values: { ...farm.values, openOrders: JSON.stringify(orders) } });

/** Quote and tokens a resting order has set aside, so new orders can't spend the same balance twice. */
export function reserved(farm: Farm, symbol: string) {
  return openOrders(farm).reduce((sum, o) => sum + (o.side === "buy" ? (o.quote === symbol ? o.amount : 0) : o.asset === symbol ? o.amount : 0), 0);
}

/** What a balance can still spend once resting orders are set aside. */
export const availableUnits = (farm: Farm, symbol: string) => Math.max(0, spotBalanceUnits(farm, symbol) - reserved(farm, symbol));

/** A limit order that can fill right away: a buy at or above the best ask, a sell at or below the best bid. */
export function isMarketable(side: OrderSide, asset: string, price: number, quote = "USDC") {
  const touch = side === "buy" ? bestAsk(asset, quote) : bestBid(asset, quote);
  return touch !== null && (side === "buy" ? price >= touch : price <= touch);
}

/** Estimated fill of a limit order at its own price (fees as for a market order). */
export function limitFill(side: OrderSide, price: number, amount: number) {
  if (!(price > 0) || !(amount > 0)) return null;
  const fee = 0.001;
  return side === "buy" ? { receive: (amount / price) * (1 - fee), total: amount } : { receive: amount * price * (1 - fee), total: amount * price };
}

/** Market order: fills now at the best available price. Throws with a user-facing message. */
export function placeMarket(farm: Farm, side: OrderSide, asset: string, quote: string, amount: number, now = new Date(), routeId?: string | null): Farm {
  const from = side === "buy" ? quote : asset;
  const to = side === "buy" ? asset : quote;
  if (amount > availableUnits(farm, from) + 1e-9) throw new Error(`Not enough ${from} free in this DTF. Open orders hold part of it.`);
  return applySwap(farm, from, to, amount, now, side, routeId);
}

/**
 * Limit order. If it can fill now it fills like a market order (at the market price, never worse than the limit);
 * otherwise it rests until the price reaches it or the manager cancels it.
 */
export function placeLimit(farm: Farm, order: Omit<LimitOrder, "id" | "createdAt">, now = new Date()): { farm: Farm; filled: boolean } {
  const from = order.side === "buy" ? order.quote : order.asset;
  if (!(order.price > 0)) throw new Error("Enter a limit price.");
  if (!(order.amount > 0)) throw new Error("Enter an amount.");
  if (order.amount > availableUnits(farm, from) + 1e-9) throw new Error(`Not enough ${from} free in this DTF. Open orders hold part of it.`);
  if (isMarketable(order.side, order.asset, order.price, order.quote) && quoteSwap(from, order.side === "buy" ? order.asset : order.quote, order.amount))
    return { farm: placeMarket(farm, order.side, order.asset, order.quote, order.amount, now), filled: true };
  const id = `lo-${now.getTime().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const next = withOrders(farm, [{ ...order, id, createdAt: now.toISOString() }, ...openOrders(farm)]);
  return {
    filled: false,
    farm: logActivity(next, {
      kind: "trade",
      title: `Limit ${order.side} ${order.asset} placed`,
      detail: `${order.side === "buy" ? `${fmt(order.amount)} ${order.quote}` : `${fmt(order.amount)} ${order.asset}`} at ${fmtPrice(order.price)} ${order.quote}`,
    }, now),
  };
}

export function cancelOrder(farm: Farm, id: string, now = new Date()): Farm {
  const order = openOrders(farm).find((o) => o.id === id);
  if (!order) throw new Error("This order is no longer open.");
  return logActivity(withOrders(farm, openOrders(farm).filter((o) => o.id !== id)), {
    kind: "trade",
    title: `Limit ${order.side} ${order.asset} cancelled`,
    detail: `At ${fmtPrice(order.price)} ${order.quote}`,
  }, now);
}

const fmt = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: n >= 1 ? 2 : 6 });
/** Price with enough digits for sub-cent memecoins. */
export const fmtPrice = (p: number) =>
  p >= 1 ? p.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 4 }) : p.toPrecision(4).replace(/0+$/, "").replace(/\.$/, "");

/** Fixed decimals for every level of one book, so prices line up: 2 for $1+ tokens, more for sub-cent ones. */
export function bookDecimals(mid: number) {
  if (!(mid > 0)) return 2;
  return mid >= 1 ? 2 : Math.min(10, Math.ceil(-Math.log10(mid)) + 3);
}
