import assert from "node:assert/strict";
import test from "node:test";
import { seedFarms } from "../src/adapters/data";
import { emptyPortfolio } from "../src/domain/dtf-portfolio";
import { attentionReasons, matchesStatus, rowReturn, sortManagedFarms } from "../src/domain/manager-sort";
import { managerRow, type ManagerRow } from "../src/domain/positions";
import type { Farm } from "../src/domain/strategy";

const NOW = Date.parse("2026-12-23T12:00:00Z");
const live = seedFarms();
const draft: Farm = { ...live[0], id: "draft-1", name: "Draft", status: "DRAFT", tvl: 0, updatedAt: "2026-12-22T00:00:00Z" };
const rowsFor = (farms: Farm[]) => farms.map((f) => managerRow(f, "Alex", emptyPortfolio(), NOW));

test("status filter groups deploying with live and the pre-launch states with drafts", () => {
  assert.ok(matchesStatus({ status: "ACTIVE" }, "LIVE"));
  assert.ok(matchesStatus({ status: "DEPLOYING" }, "LIVE"));
  assert.ok(matchesStatus({ status: "SIMULATION" }, "DRAFT"));
  assert.ok(!matchesStatus({ status: "PAUSED" }, "LIVE"));
  assert.ok(matchesStatus({ status: "FAILED" }, "FAILED"));
  assert.ok(matchesStatus({ status: "PAUSED" }, "ALL"));
});

test("metric sorts rank live DTFs and always put drafts last", () => {
  const farms = [draft, ...live];
  const rows = rowsFor(farms);
  const byNav = sortManagedFarms(farms, rows, "nav", NOW);
  assert.equal(byNav.at(-1)!.id, "draft-1");
  const navs = byNav.slice(0, -1).map((f) => rows.find((r) => r.farm.id === f.id)!.tvl ?? 0);
  assert.deepEqual(navs, [...navs].sort((a, b) => b - a));
  for (const sort of ["flows", "subscribers", "fees", "ret24h", "ret7d", "ret30d", "retAll"] as const) {
    assert.equal(sortManagedFarms(farms, rows, sort, NOW).at(-1)!.id, "draft-1", sort);
  }
  // Recently updated mixes drafts in by edit time.
  const updated = sortManagedFarms(farms, rows, "updated", NOW).map((f) => Date.parse(f.updatedAt));
  assert.deepEqual(updated, [...updated].sort((a, b) => b - a));
});

test("needs attention ranks paused and failed DTFs first and explains why", () => {
  const paused: Farm = { ...live[2], id: "paused-1", status: "PAUSED" };
  const failed: Farm = { ...live[1], id: "failed-1", status: "FAILED" };
  const farms = [...live, paused, failed];
  const rows = rowsFor(farms);
  const order = sortManagedFarms(farms, rows, "attention", NOW).map((f) => f.id);
  assert.deepEqual(order.slice(0, 2), ["failed-1", "paused-1"]);
  assert.equal(attentionReasons(failed, rows.find((r) => r.farm.id === "failed-1"))[0].label, "Deploy failed");
  assert.equal(attentionReasons(paused, rows.find((r) => r.farm.id === "paused-1"))[0].label, "Paused");
});

test("a DTF near its deposit cap is flagged with how full it is", () => {
  const farm = live[0];
  const [row] = rowsFor([farm]);
  const full: ManagerRow = { ...row, live: true, dtf: { ...row.dtf, managerStake: 10_000, tvl: 950_000 } };
  assert.equal(attentionReasons(farm, full).find((a) => a.weight === 60)?.label, "Deposit cap 95% full");
  const outflow: ManagerRow = { ...row, live: true, tvl: 1_000_000, netFlows30d: -80_000 };
  assert.ok(attentionReasons(farm, outflow).some((a) => a.label === "Net outflows (30D)"));
});

test("period returns are null for drafts and finite for live DTFs", () => {
  const [d] = rowsFor([draft]);
  assert.equal(rowReturn(d, "ret7d", NOW), null);
  const [r] = rowsFor([live[0]]);
  if (r.live) for (const p of ["ret24h", "ret7d", "ret30d", "retAll"] as const) assert.ok(Number.isFinite(rowReturn(r, p, NOW)!), p);
});
