import { test } from "node:test";
import assert from "node:assert/strict";
import { seedFarms } from "../src/adapters/data";
import { attentionItems } from "../src/domain/dtf-workspace";
import { indexHoldingWeights, indexWeights } from "../src/domain/metrics";
import { applySwap, indexCapCheck, spotBalancesUsd, swapTokens } from "../src/domain/swap";
import { demoDtfCatalogue, dtfAllocation, indicativeAllocation } from "../src/domain/dtf";
import { tokenPrice } from "../src/domain/trading";

const index = seedFarms().find((f) => f.type === "INDEX")!;
const base = String(index.values.asset || "USDC");
const NOW = new Date("2026-12-13T12:00:00Z");

test("index holdings include the unallocated base asset and total 100%", () => {
  const rows = indexHoldingWeights(index);
  assert.ok(Math.abs(rows.reduce((s, r) => s + r.weight, 0) - 100) < 1e-9);
  assert.ok(rows.some((r) => r.asset === base));
});

test("an Index DTF trades only its own assets and base", () => {
  assert.deepEqual(new Set(swapTokens(index)), new Set([base, ...index.allocations.map((a) => a.asset)]));
});

test("buying inside the cap works; buying past it is blocked", () => {
  const w = indexWeights(index)[0];
  const price = tokenPrice(base)!;
  const small = (w.headroom / 100) * index.tvl * 0.5 / price;
  assert.equal(indexCapCheck(index, base, w.asset, small)?.ok, true);
  const next = applySwap(index, base, w.asset, small, NOW, "buy");
  assert.ok(indexWeights(next)[0].current <= w.weight);

  const big = (w.headroom / 100) * index.tvl * 1.5 / price;
  const check = indexCapCheck(index, base, w.asset, big)!;
  assert.equal(check.ok, false);
  assert.throws(() => applySwap(index, base, w.asset, big, NOW, "buy"), /capped at/);
});

test("selling and buying the base asset have no cap", () => {
  const w = indexWeights(index)[0];
  assert.equal(indexCapCheck(index, w.asset, base, 1), null);
});

test("price moves above a cap raise an attention item with Swap, never Rebalance", () => {
  const w = indexWeights(index)[0];
  const lifted = { ...index, values: { ...index.values, [`currentWeight_${w.asset}`]: w.weight + 4 } };
  const item = attentionItems(lifted).find((a) => a.id === "over-cap");
  assert.ok(item);
  assert.equal(item.action?.kind, "trade");
  assert.ok(!attentionItems(lifted).some((a) => (a.action?.kind as string) === "rebalance"));
});

test("a recorded swap is the source of current weights", () => {
  const w = indexWeights(index)[1];
  const next = applySwap(index, w.asset, base, 0.0001, NOW, "sell");
  const balances = spotBalancesUsd(next);
  assert.ok(Math.abs(Object.values(balances).reduce((s, v) => s + v, 0) - next.tvl) < 1e-6);
});

test("LP view: index caps total 100% and holdings sit at or below each cap", () => {
  for (const dtf of demoDtfCatalogue.filter((d) => d.type === "INDEX")) {
    const caps = indicativeAllocation(dtf);
    assert.equal(caps.reduce((s, c) => s + c.cap, 0), 100, dtf.id);
    const rows = dtfAllocation(dtf);
    for (const c of caps) {
      const share = rows.find((r) => r.asset === c.asset && r.id !== "idle")?.share ?? 0;
      assert.ok(share <= c.cap + 1e-9, `${dtf.id} ${c.asset} ${share} > ${c.cap}`);
    }
  }
});
