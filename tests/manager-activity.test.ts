import assert from "node:assert/strict";
import test from "node:test";
import { seedFarms } from "../src/adapters/data";
import { holdingsFor, logActivity, managerActivity } from "../src/domain/manager-activity";

const [perp, index, spot] = seedFarms();

test("holdings add up to TVL and keep reserved value out of available", () => {
  for (const farm of [perp, index, spot]) {
    const rows = holdingsFor(farm);
    const total = rows.reduce((s, r) => s + r.value, 0);
    assert.ok(Math.abs(total - farm.tvl) < 1, farm.name);
    for (const r of rows) assert.ok(r.available <= r.value + 1e-6);
  }
  // Perp: posted margin is not available.
  const [collateral] = holdingsFor(perp);
  assert.ok(collateral.available < collateral.value);
});

test("a liquidated index holds only its base token", () => {
  const liquidated = { ...index, values: { ...index.values, liquidatedAt: "2026-11-29T10:00:00Z" } };
  assert.deepEqual(holdingsFor(liquidated).map((h) => h.asset), ["USDC"]);
});

test("undeployed DTFs have no holdings or deploy entry", () => {
  const local = { ...index, source: "local" as const };
  assert.deepEqual(holdingsFor(local), []);
  assert.deepEqual(managerActivity(local), []);
});

test("manager activity is newest first and includes the deploy", () => {
  const a = logActivity(index, { kind: "rebalance", title: "Rebalanced" }, new Date("2026-11-01T00:00:00Z"));
  const b = logActivity(a, { kind: "liquidate", title: "Liquidated to USDC" }, new Date("2026-11-02T00:00:00Z"));
  assert.deepEqual(managerActivity(b).map((x) => x.kind), ["liquidate", "rebalance", "deploy"]);
  assert.equal(b.events.at(-1), "Liquidated to USDC");
});
