import { isBasketType, type Farm } from "./strategy";
import { filledOrders, tokenPrice } from "./trading";
import { indexHoldingWeights, perpBalances, spotComposition } from "./metrics";

/**
 * What the DTF holds and what its manager has done. Preview data: holdings are derived from the
 * DTF's demo TVL and reference prices, and actions are recorded locally, never sent on-chain.
 */

export type ManagerActionKind = "deploy" | "rebalance" | "liquidate" | "trade" | "bridge" | "order" | "limit" | "targets" | "profile" | "deposits";
export type ManagerActivity = { id: string; at: string; kind: ManagerActionKind; title: string; detail?: string };

/** Appends a manager action to the DTF's log (and its plain event list, for older views). */
export function logActivity(farm: Farm, entry: Omit<ManagerActivity, "id" | "at">, now = new Date()): Farm {
  const at = now.toISOString();
  const item: ManagerActivity = { id: `${farm.id}-${now.getTime()}-${(farm.activity?.length ?? 0) + 1}`, at, ...entry };
  return {
    ...farm,
    updatedAt: at,
    activity: [...(farm.activity ?? []), item],
    events: [...farm.events, entry.detail ? `${entry.title} · ${entry.detail}` : entry.title],
  };
}

/** Everything the manager did, newest first: logged actions, filled perp orders, and the deploy. */
export function managerActivity(farm: Farm): ManagerActivity[] {
  const orders: ManagerActivity[] = filledOrders(farm).map((o) => ({
    id: o.id,
    at: o.filledAt,
    kind: "order",
    title: `${o.reduceOnly ? "Reduced" : o.side} ${o.pair}`,
    detail: `${o.size.toLocaleString("en-US")} ${o.quote} at ${o.leverage}× · ${o.type} order filled`,
  }));
  const deployed: ManagerActivity[] =
    farm.source === "local" ? [] : [{ id: `${farm.id}-deploy`, at: farm.createdAt, kind: "deploy", title: "DTF deployed", detail: farm.network }];
  return [...(farm.activity ?? []), ...orders, ...deployed].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

export type Holding = {
  asset: string;
  /** Share of the DTF's value, in percent. */
  weight: number;
  /** Units held, when a reference price is known. */
  amount: number | null;
  value: number;
  /** Value not committed to margin or pending withdrawals. */
  available: number;
};

const priceOf = tokenPrice;

/** Holdings by asset. Locked value (pending withdrawals, perp margin in use) is not available. */
export function holdingsFor(farm: Farm): Holding[] {
  if (farm.source === "local" || farm.tvl <= 0) return [];
  const base = String(farm.values.asset || "USDC");
  const locked = Math.min(farm.tvl, Math.max(0, Number(farm.values.lockedUsd) || 0));
  const freeShare = farm.tvl ? (farm.tvl - locked) / farm.tvl : 0;

  const weights: { asset: string; weight: number }[] = farm.values.liquidatedAt
    ? [{ asset: base, weight: 100 }]
    : isBasketType(farm.type)
      ? indexHoldingWeights(farm)
      : farm.type === "SPOT"
        ? spotComposition(farm).assets.map((a) => ({ asset: a.asset, weight: a.weight }))
        : [{ asset: base, weight: 100 }];
  const total = weights.reduce((sum, w) => sum + w.weight, 0) || 100;

  if (farm.type === "PERPETUAL") {
    // Collateral on the venue and the withdrawal buffer are in use; the rest can be bridged.
    return [{ asset: base, weight: 100, amount: farm.tvl, value: farm.tvl, available: perpBalances(farm).available }];
  }
  return weights.map((w) => {
    const value = (farm.tvl * w.weight) / total;
    const price = priceOf(w.asset);
    return {
      asset: w.asset,
      weight: (w.weight / total) * 100,
      amount: price ? value / price : null,
      value,
      available: value * freeShare,
    };
  });
}
