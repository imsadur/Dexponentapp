import assert from "node:assert/strict";
import test from "node:test";
import { applyDeposit, applyWithdraw, emptyPortfolio } from "../src/domain/dtf-portfolio";
import { transactionHistory } from "../src/domain/tx-history";
import { dueAtFor, type WithdrawalRequest } from "../src/domain/withdrawals";

const t0 = Date.parse("2026-12-01T10:00:00Z");
const DAY = 86_400_000;
const dtf = { id: "d1", baseAsset: "USDC", apy7d: 10, name: "Blue Chip", network: "Base" };
const H = (c: string) => `0x${c.repeat(64)}`;
const req = (over: Partial<WithdrawalRequest>): WithdrawalRequest => ({
  id: H("b"), dtfId: "d1", dtfName: "Blue Chip", asset: "USDC", lp: "0xABC", kind: "standard", status: "pending",
  grossUsd: 300, feePct: 0.5, feeUsd: 1.5, netUsd: 298.5, shares: null, nav: 1, costOut: 300, cooldownDays: 7,
  requestedAt: new Date(t0 + DAY).toISOString(), dueAt: dueAtFor(t0 + DAY, 7), accrued: { performanceUsd: 0, managementUsd: 0 }, ...over,
});

test("history: deposits confirmed, withdrawals take the request's status, newest first", () => {
  let p = applyDeposit(emptyPortfolio(), dtf, 1000, t0, { nav: 1, ref: H("a") });
  p = applyWithdraw(p, dtf, 300, t0 + DAY, { nav: 1, ref: H("b"), feeUsd: 1.5, credit: false });
  const rows = transactionHistory(p, [req({})], [dtf], "0xabc");
  assert.deepEqual(rows.map((r) => [r.kind, r.status, r.usd]), [["withdraw", "In cooldown", 298.5], ["deposit", "Confirmed", 1000]]);
  assert.equal(rows[1].id, "DEP-AAAAAA");
  assert.equal(rows[0].hash, H("b"));
  assert.equal(rows[0].method, "standard");
  assert.ok(rows[0].dueAt);
  // Claimable, then claimed.
  assert.equal(transactionHistory(p, [req({ status: "completed" })], [dtf], "0xabc")[0].status, "Ready to claim");
  assert.equal(transactionHistory(p, [req({ status: "completed", credited: true })], [dtf], "0xabc")[0].status, "Claimed");
});

test("history: cancelled requests stay listed; other wallets and samples are excluded", () => {
  const p = applyDeposit(emptyPortfolio(), dtf, 1000, t0, { nav: 1, ref: "preview" });
  const rows = transactionHistory(p, [req({ status: "cancelled" }), req({ id: H("c"), lp: "0xother", status: "cancelled" }), req({ id: H("d"), sample: true, status: "cancelled" })], [dtf], "0xabc");
  assert.deepEqual(rows.map((r) => r.status), ["Cancelled", "Confirmed"]);
  // Ledger refs that aren't hashes get a network-format demo hash.
  assert.match(rows[1].hash, /^0x[0-9a-f]{64}$/);
});
