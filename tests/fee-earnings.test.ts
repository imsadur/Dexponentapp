import { test } from "node:test";
import assert from "node:assert/strict";
import { demoDtfCatalogue } from "../src/domain/dtf";
import { feeEarnings, sumEarnings, withdrawalPenalties } from "../src/domain/fee-earnings";
import type { WithdrawalRequest } from "../src/domain/withdrawals";

const NOW = Date.parse("2026-12-13T12:00:00Z");
const dtf = demoDtfCatalogue[0];

test("earnings break down by fee type and total their sum", () => {
  const e = feeEarnings(dtf, NOW);
  for (const k of ["performance", "management", "entry", "exit"] as const) assert.ok(e[k] >= 0, k);
  assert.ok(e.management > 0 && e.entry > 0);
  assert.ok(Math.abs(e.total - (e.performance + e.management + e.entry + e.exit)) < 1e-9);
});

test("zero rates earn nothing of that type", () => {
  const e = feeEarnings({ ...dtf, managementFee: 0, entryFee: 0, exitFee: 0 }, NOW);
  assert.equal(e.management, 0);
  assert.equal(e.entry, 0);
  assert.equal(e.exit, 0);
});

test("penalties paid to Dexponent come off the total", () => {
  const request = {
    dtfId: dtf.id, status: "completed", kind: "standard", settledBy: "protocol",
    accrued: { performanceUsd: 10, managementUsd: 4 },
  } as unknown as WithdrawalRequest;
  const paid = withdrawalPenalties([request], new Set([dtf.id]));
  assert.equal(paid, 12); // 100% of performance + 50% of management
  assert.equal(withdrawalPenalties([request], new Set(["other"])), 0);
  const one = feeEarnings(dtf, NOW);
  const sum = sumEarnings([one], paid);
  assert.equal(sum.penalties, 12);
  assert.ok(Math.abs(sum.total - Math.max(0, one.total - 12)) < 1e-9);
});
