import assert from "node:assert/strict";
import test from "node:test";
import { batchSummary, dueAtFor, isProcessable, startProcessingBatch, type WithdrawalRequest } from "../src/domain/withdrawals";

const t0 = Date.parse("2026-12-20T00:00:00Z");
const req = (id: string, over: Partial<WithdrawalRequest> = {}): WithdrawalRequest => ({
  id,
  dtfId: "a",
  dtfName: "Alpha",
  asset: "USDC",
  lp: `0x${id}`,
  kind: "standard",
  status: "pending",
  grossUsd: 1000,
  feePct: 0.6,
  feeUsd: 6,
  netUsd: 994,
  shares: null,
  nav: null,
  costOut: 900,
  cooldownDays: 7,
  requestedAt: new Date(t0).toISOString(),
  dueAt: dueAtFor(t0, 7),
  accrued: { performanceUsd: 20, managementUsd: 4 },
  ...over,
});

test("only pending requests that aren't already processing can be batched", () => {
  assert.ok(isProcessable(req("1")));
  assert.ok(!isProcessable(req("2", { processingAt: new Date(t0).toISOString() })));
  assert.ok(!isProcessable(req("3", { status: "cancelled" })));
  assert.ok(!isProcessable(req("4", { status: "completed" })));
});

test("batch summary totals the payouts with one transaction per DTF and liquidity per DTF", () => {
  const list = [
    req("1"),
    req("2", { grossUsd: 3000, feeUsd: 18, netUsd: 2982, dueAt: dueAtFor(t0, 2) }),
    req("3", { dtfId: "b", dtfName: "Beta" }),
    req("4", { status: "cancelled" }), // ignored
  ];
  const info = new Map([["a", { network: "Base", idleUsd: 1500 }], ["b", { network: "Solana", idleUsd: 50_000 }]]);
  const s = batchSummary(list, info);
  assert.equal(s.count, 3);
  assert.equal(s.grossUsd, 5000);
  assert.equal(s.feeUsd, 30);
  assert.equal(s.netUsd, 4970);
  assert.equal(s.transactions, 2);
  assert.equal(s.gasUsd, 0.06); // Base 0.05 + Solana 0.01
  assert.equal(s.earliestDueAt, dueAtFor(t0, 2));
  const a = s.lines.find((l) => l.dtfId === "a")!;
  assert.equal(a.count, 2);
  assert.equal(a.toSellUsd, 2500); // 4,000 out of the DTF, 1,500 idle
  assert.equal(s.lines.find((l) => l.dtfId === "b")!.toSellUsd, 0);
});

test("starting a batch marks every processable request and reports the ones that changed meanwhile", () => {
  const at = new Date(t0 + 1000).toISOString();
  const list = [req("1"), req("2", { status: "cancelled" }), req("3"), req("4", { processingAt: at })];
  const { next, started, skipped } = startProcessingBatch(list, ["1", "2", "3", "4", "gone"], at);
  assert.deepEqual(started, ["1", "3"]);
  assert.deepEqual(skipped.sort(), ["2", "4", "gone"]);
  assert.equal(next.find((r) => r.id === "1")!.processingAt, at);
  assert.equal(next.find((r) => r.id === "2")!.processingAt, undefined);
  assert.equal(next.length, 4);
});
