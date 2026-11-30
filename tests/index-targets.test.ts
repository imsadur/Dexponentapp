import { test } from "node:test";
import assert from "node:assert/strict";
import { seedFarms } from "../src/adapters/data";
import { activityFeed, applyTargets, rebalanceBlocker, targetErrors, targetsSet } from "../src/domain/dtf-workspace";
import { indexWeights } from "../src/domain/metrics";

const index = seedFarms().find((f) => f.type === "INDEX")!;
const NOW = new Date("2026-11-30T12:00:00Z");

test("rebalance waits until targets are set", () => {
  assert.equal(targetsSet(index), false);
  assert.equal(rebalanceBlocker(index), "Set target weights before rebalancing.");
});

test("targets must total 100% with weights in range", () => {
  assert.equal(targetErrors([]), "Add at least one asset.");
  assert.match(targetErrors([{ asset: "A", weight: 60 }, { asset: "B", weight: 30 }])!, /add up to 90%/);
  assert.match(targetErrors([{ asset: "A", weight: 120 }, { asset: "B", weight: -20 }])!, /between 0% and 100%/);
  assert.equal(targetErrors([{ asset: "A", weight: 60.5 }, { asset: "B", weight: 39.5 }]), null);
});

test("applying targets keeps current weights, moves targets and logs the change", () => {
  const before = indexWeights(index);
  const targets = before.map((w, i) => ({ asset: w.asset, weight: i === 0 ? 100 - before.slice(1).reduce((s, x) => s + x.weight, 0) - 5 : w.weight + (i === 1 ? 5 : 0) }));
  const next = applyTargets(index, targets, NOW);
  assert.equal(targetsSet(next), true);
  assert.deepEqual(indexWeights(next).map((w) => w.current), before.map((w) => w.current));
  assert.deepEqual(next.allocations.map((a) => a.weight), targets.map((t) => t.weight));
  assert.equal(rebalanceBlocker(next), null);
  const entry = activityFeed(next, NOW.getTime()).find((f) => f.title === "Target weights updated");
  assert.ok(entry);
  assert.equal(entry.category, "settings");
});

test("applyTargets rejects totals other than 100%", () => {
  assert.throws(() => applyTargets(index, [{ asset: "WBTC", weight: 50 }], NOW), /must total 100%/);
});

test("a DTF with saved targets passes the stored-data schema (survives reload)", async () => {
  const { farmSchema } = await import("../src/domain/strategy");
  const w = indexWeights(index);
  const next = applyTargets(index, w.map((x) => ({ asset: x.asset, weight: x.weight })), NOW);
  assert.equal(farmSchema.safeParse(JSON.parse(JSON.stringify(next))).success, true);
});
