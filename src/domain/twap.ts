import { formatEta, markBest, type RouteQuote } from "./route-quotes";

/**
 * TWAP (time-weighted average price) orders: one trade split into equal parts, filled at even intervals, so a big
 * order moves the price less. Preview: provider quotes are estimates and fills are simulated at reference prices.
 */

export const TWAP_DURATIONS = [
  { id: "1h", label: "1 hour", ms: 3_600_000 },
  { id: "4h", label: "4 hours", ms: 4 * 3_600_000 },
  { id: "12h", label: "12 hours", ms: 12 * 3_600_000 },
  { id: "1d", label: "1 day", ms: 86_400_000 },
  { id: "3d", label: "3 days", ms: 3 * 86_400_000 },
  { id: "7d", label: "7 days", ms: 7 * 86_400_000 },
] as const;
export const TWAP_MIN_PARTS = 2;
export const TWAP_MAX_PARTS = 48;
/** Smallest part worth sending: below this, network fees eat the order. */
export const TWAP_MIN_PART_USD = 10;

/** Network fee per transaction, in USD, by chain id (estimates). */
const GAS_USD: Record<number, number> = { 1: 1.4, 42161: 0.03, 8453: 0.02, 10: 0.02 };
export const gasUsd = (chainId: number) => GAS_USD[chainId] ?? 0.05;

export type TwapPlan = { perPart: number; intervalMs: number };
export function twapPlan(amountIn: number, parts: number, durationMs: number): TwapPlan {
  return { perPart: parts > 0 ? amountIn / parts : 0, intervalMs: parts > 0 ? durationMs / parts : 0 };
}

/** Why an order can't be placed, or null. */
export function twapError(usdIn: number | null, parts: number): string | null {
  if (!Number.isInteger(parts) || parts < TWAP_MIN_PARTS || parts > TWAP_MAX_PARTS) return `Choose ${TWAP_MIN_PARTS} to ${TWAP_MAX_PARTS} parts.`;
  if (usdIn !== null && usdIn / parts < TWAP_MIN_PART_USD) return `Each part must be at least $${TWAP_MIN_PART_USD}. Use fewer parts or a bigger amount.`;
  return null;
}

/** Price impact in percent of one market order of this size (same depth model as the swap quotes). */
export const impactOf = (usd: number, depth = 1) => Math.min(5, (usd / 2_000_000) * 100 * depth);

type TwapProvider = { id: string; name: string; fee: number; depth: number; gasless: boolean; tags: string[] };
const PROVIDERS: TwapProvider[] = [
  { id: "cow", name: "CoW Protocol", fee: 0.0002, depth: 0.85, gasless: true, tags: ["MEV protected", "Gasless"] },
  { id: "orbs", name: "Orbs dTWAP", fee: 0.0005, depth: 1, gasless: false, tags: ["Any DEX liquidity"] },
];

/**
 * Each provider's estimate for the whole order: every part fills at the reference rate less its fee and the price
 * impact of that part's size. Best first.
 */
export function twapQuotes(o: { from: string; to: string; amountIn: number; parts: number; durationMs: number; chainId: number; priceIn: number | null; priceOut: number | null }): RouteQuote[] {
  const { from, to, amountIn, parts, durationMs, chainId, priceIn, priceOut } = o;
  if (!priceIn || !priceOut || !(amountIn > 0) || from === to || parts < 1) return [];
  const usdIn = amountIn * priceIn;
  const partUsd = usdIn / parts;
  const { intervalMs } = twapPlan(amountIn, parts, durationMs);
  return markBest(
    PROVIDERS.map((p): RouteQuote => {
      const impact = impactOf(partUsd, p.depth);
      const feeUsd = usdIn * p.fee;
      // CoW takes its network fee out of the sell token; the others need gas for every part.
      const networkFeeUsd = gasUsd(chainId) * parts;
      const usdOut = Math.max(0, (usdIn - feeUsd - (p.gasless ? networkFeeUsd : 0)) * (1 - impact / 100));
      return {
        id: p.id,
        name: p.name,
        kind: "twap",
        amountOut: usdOut / priceOut,
        usdOut,
        feeUsd,
        feePct: p.fee * 100,
        networkFeeUsd: p.gasless ? 0 : networkFeeUsd,
        priceImpact: impact,
        legs: [{ venue: p.name, pool: `${parts} parts · every ${formatEta(intervalMs / 1000)}`, pct: 100, path: [from, to] }],
        best: false,
        etaSec: durationMs / 1000,
        tags: p.tags,
      };
    }),
  );
}

export type TwapStatus = "active" | "completed" | "cancelled";
export type TwapOrder = {
  id: string;
  chainId: number;
  from: string;
  to: string;
  amountIn: number;
  parts: number;
  intervalMs: number;
  createdAt: string;
  provider: string;
  providerName: string;
  feePct: number;
  filledParts: number;
  received: number;
  status: TwapStatus;
};

/** Parts due by `now`. The first part fills when the order is placed. */
export function partsDue(order: TwapOrder, now: number) {
  if (order.status !== "active") return order.filledParts;
  const elapsed = now - Date.parse(order.createdAt);
  return Math.max(0, Math.min(order.parts, Math.floor(elapsed / order.intervalMs) + 1));
}

/**
 * Fills the parts that came due. `rate` is units of `to` per unit of `from` at fill time (null waits for a price).
 * Returns how much was received, so the caller can credit the wallet.
 */
export function advanceTwap(order: TwapOrder, now: number, rate: number | null, priceIn: number | null): { order: TwapOrder; credited: number } {
  const due = partsDue(order, now);
  if (order.status !== "active" || due <= order.filledParts || !rate) return { order, credited: 0 };
  const newParts = due - order.filledParts;
  const perPart = order.amountIn / order.parts;
  const impact = priceIn ? impactOf(perPart * priceIn) : 0;
  const credited = newParts * perPart * rate * (1 - order.feePct / 100) * (1 - impact / 100);
  return {
    order: { ...order, filledParts: due, received: order.received + credited, status: due >= order.parts ? "completed" : "active" },
    credited,
  };
}

/** Cancels the rest of an order; the unfilled amount goes back to the wallet. */
export function cancelTwap(order: TwapOrder): { order: TwapOrder; refund: number } {
  if (order.status !== "active") throw new Error("This order has already finished.");
  const refund = (order.amountIn / order.parts) * (order.parts - order.filledParts);
  return { order: { ...order, status: "cancelled" }, refund };
}

/** When the next part fills, or null when nothing is left. */
export function nextFillAt(order: TwapOrder) {
  if (order.status !== "active" || order.filledParts >= order.parts) return null;
  return Date.parse(order.createdAt) + order.filledParts * order.intervalMs;
}
