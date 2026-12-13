import { test } from "node:test";
import assert from "node:assert/strict";
import { attentionItems } from "../src/domain/dtf-workspace";
import { REBALANCED_TOKENS, makeFarm, templates, type Farm } from "../src/domain/strategy";
import { applyRebalance, applySwap, indexCapCheck, rebalancePlan, spotBalancesUsd, swapTokens } from "../src/domain/swap";
import { tokenPrice } from "../src/domain/trading";

const NOW = new Date("2026-12-13T12:00:00Z");
const template = templates.find((t) => t.type === "REBALANCED")!;

/** A live Rebalanced DTF with $100k exactly on target. */
function liveRebalanced(): Farm {
  const farm = makeFarm(template, "rebal-test");
  const balances: Record<string, number> = {};
  for (const a of farm.allocations) balances[a.asset] = a.weight * 1000;
  return { ...farm, status: "ACTIVE", source: "demo", tvl: 100_000, values: { ...farm.values, spotBalances: JSON.stringify(balances) } };
}

test("Rebalanced is a Base-only template with prices for every supported token", () => {
  assert.deepEqual(template.networks, ["Base"]);
  for (const t of REBALANCED_TOKENS) assert.ok(tokenPrice(t), t);
});

test("a Rebalanced DTF can swap into any supported Base token, uncapped", () => {
  const farm = liveRebalanced();
  for (const t of REBALANCED_TOKENS) assert.ok(swapTokens(farm).includes(t), t);
  assert.equal(indexCapCheck(farm, "ETH", "UNI", 1), null);
  const next = applySwap(farm, "ETH", "UNI", 5, NOW, "swap");
  assert.ok((spotBalancesUsd(next).UNI ?? 0) > 0, "UNI is held after the swap");
});

test("rebalance sells tokens outside the allocation and returns to target weights", () => {
  const farm = applySwap(liveRebalanced(), "ETH", "UNI", 5, NOW, "swap");
  const plan = rebalancePlan(farm);
  assert.ok(plan.tradedUsd > 1 && plan.maxDrift > 0);
  assert.ok(plan.legs.find((l) => l.asset === "UNI")!.deltaUsd < 0, "UNI is sold");
  const done = applyRebalance(farm, NOW);
  const after = rebalancePlan(done);
  for (const l of after.legs) assert.ok(Math.abs(l.current - l.target) < 0.05, `${l.asset} back on target`);
  assert.equal(spotBalancesUsd(done).UNI ?? 0, 0);
  assert.equal(done.activity?.at(-1)?.kind, "rebalance");
  assert.ok(done.tvl < farm.tvl, "the route fee is charged");
});

test("an on-target DTF has nothing to rebalance", () => {
  assert.throws(() => applyRebalance(liveRebalanced(), NOW), /Already at the indicative allocation/);
});

test("drift past the alert threshold asks the manager to rebalance", () => {
  const farm = applySwap(liveRebalanced(), "ETH", "AERO", 4, NOW, "swap");
  const item = attentionItems(farm, NOW.getTime()).find((i) => i.id === "drift");
  assert.equal(item?.action?.kind, "rebalance");
});
