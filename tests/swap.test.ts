import assert from "node:assert/strict";
import test from "node:test";
import { seedFarms } from "../src/adapters/data";
import { perpBalances } from "../src/domain/metrics";
import { holdingsFor } from "../src/domain/manager-activity";
import {
  applyBridge,
  applySwap,
  cancelLimitOrder,
  limitOrders,
  placeLimitOrder,
  quoteSwap,
  spotBalanceUnits,
  spotBalancesUsd,
} from "../src/domain/swap";

const [perp, , spot] = seedFarms();

test("quotes take the fee and price impact out of the output", () => {
  const q = quoteSwap("USDC", "ETH", 10_000)!;
  assert.ok(q.usdOut < 10_000 && q.usdOut > 9_900);
  assert.equal(quoteSwap("USDC", "USDC", 1), null);
  assert.equal(quoteSwap("USDC", "ETH", 0), null);
});

test("a swap moves value between assets and shows up in holdings", () => {
  const before = spotBalancesUsd(spot).USDC;
  const next = applySwap(spot, "USDC", "ETH", 100_000, new Date("2026-11-29T10:00:00Z"));
  assert.ok(Math.abs(spotBalancesUsd(next).USDC - (before - 100_000)) < 1e-6);
  assert.ok(spotBalanceUnits(next, "ETH") > 0);
  assert.ok(holdingsFor(next).some((h) => h.asset === "ETH"));
  assert.equal(next.activity?.at(-1)?.kind, "trade");
  assert.throws(() => applySwap(spot, "ETH", "USDC", 1), /Insufficient ETH/);
});

test("limit orders are stored, validated and cancellable", () => {
  const placed = placeLimitOrder(spot, { from: "USDC", to: "USDT", amountIn: 1000, target: 1.01, expiresAt: "2026-12-06T00:00:00Z" });
  const [order] = limitOrders(placed);
  assert.equal(order.amountIn, 1000);
  assert.deepEqual(limitOrders(cancelLimitOrder(placed, order.id)), []);
  assert.throws(() => placeLimitOrder(spot, { from: "USDC", to: "USDT", amountIn: 1e12, target: 1, expiresAt: "" }), /Insufficient/);
});

test("perp balances add up and bridging moves collateral", () => {
  const b = perpBalances(perp);
  assert.ok(Math.abs(b.available + b.buffer + b.onVenue - perp.tvl) < 1e-6);
  const bridged = applyBridge(perp, "in", 50_000);
  assert.equal(perpBalances(bridged).onVenue, b.onVenue + 50_000);
  const back = applyBridge(bridged, "out", 20_000);
  assert.equal(perpBalances(back).onVenue, b.onVenue + 30_000);
  assert.throws(() => applyBridge(perp, "in", 1), /minimum/);
  assert.throws(() => applyBridge(perp, "out", b.onVenue + 1), /More than/);
});
