import { test } from "node:test";
import assert from "node:assert/strict";
import { makeFarm, templates, validateStrategy, farmFeatures, type Farm } from "../src/domain/strategy";
import { applyBridge, applyRebalance, applySwap, bridgeMax, spotBalancesUsd, venueUsd } from "../src/domain/swap";
import { placeDemoOrder } from "../src/domain/trading";

const NOW = new Date("2026-12-13T12:00:00Z");
const template = templates.find((t) => t.type === "SUPER")!;

/** A live Super DTF holding $100k: its targets plus $10k of USDC. */
function liveSuper(features = "swap,rebalance,perps"): Farm {
  const farm = makeFarm(template, "super-test");
  const balances: Record<string, number> = { USDC: 10_000 };
  for (const a of farm.allocations) balances[a.asset] = a.weight * 900;
  return { ...farm, status: "ACTIVE", source: "demo", tvl: 100_000, values: { ...farm.values, features, spotBalances: JSON.stringify(balances) } };
}

test("Super starts with every manager feature on", () => {
  assert.deepEqual(farmFeatures(makeFarm(template, "x")), ["swap", "rebalance", "perps"]);
});

test("Super needs at least one feature, and perps need a leverage cap from 1× to 10×", () => {
  const farm = makeFarm(template, "x");
  const errorsFor = (values: Farm["values"]) => validateStrategy(template, { ...farm.values, name: "Super test", ...values }, farm.allocations, farm.network);
  assert.ok(errorsFor({ features: "" }).features);
  assert.ok(errorsFor({ leverage: 25 }).features);
  assert.equal(errorsFor({}).features, undefined);
});

test("bridging moves base tokens to Hyperliquid without changing NAV beyond the fee", () => {
  const farm = liveSuper();
  assert.equal(bridgeMax(farm, "in"), 10_000);
  const bridged = applyBridge(farm, "in", 6_000, NOW);
  assert.equal(venueUsd(bridged), 6_000);
  assert.equal(spotBalancesUsd(bridged).USDC, 4_000);
  assert.equal(bridged.tvl, 100_000);
  // Swaps and rebalances keep the margin on the venue in NAV.
  const swapped = applySwap(bridged, "USDC", "AAVE", 1_000, NOW, "buy");
  assert.ok(Math.abs(swapped.tvl - (100_000 - 1)) < 5, "only fees leave NAV");
  const rebalanced = applyRebalance(swapped, NOW);
  assert.equal(venueUsd(rebalanced), 6_000);
});

test("only the features that are on can run", () => {
  const swapOnly = liveSuper("swap");
  assert.throws(() => applyRebalance(swapOnly, NOW), /isn't available/);
  assert.throws(() => placeDemoOrder(swapOnly, { side: "Long", type: "Market", size: 1, leverage: 2 } as never), /Perp trading/);
  const noSwap = liveSuper("rebalance");
  assert.throws(() => applySwap(noSwap, "USDC", "ETH", 100, NOW), /Swaps are turned off/);
});
