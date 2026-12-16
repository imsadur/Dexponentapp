import assert from "node:assert/strict";
import test from "node:test";
import { DEMO_BALANCES, applyDeposit, applyWithdraw, creditBalance, emptyPortfolio, redemption, restoreWithdrawal } from "../src/domain/dtf-portfolio";
import type { VaultFees } from "../src/domain/fees";
import {
  FEE_SPLIT_RULES,
  accruedFees,
  cooldownProgress,
  dueAtFor,
  feeSplit,
  formatTimeLeft,
  instantLiquidity,
  withdrawalGasUsd,
  PROCESSING_MS,
  isProcessing,
  isUrgent,
  parseWithdrawals,
  settleOverdue,
  sortRequests,
  withdrawalQuote,
  type WithdrawalRequest,
} from "../src/domain/withdrawals";

const DAY = 86_400_000;
const t0 = Date.UTC(2026, 11, 1);
const fees: VaultFees = {
  performanceFee: 20,
  protocolSplit: 10,
  managementFee: 2,
  entryFee: 0.5,
  exitFee: 0.5,
  earlyExitFee: 5.5,
  protocolFee: 0.1,
  cooldownDays: 7,
};

const request = (over: Partial<WithdrawalRequest> = {}): WithdrawalRequest => ({
  id: "r1",
  dtfId: "dtf-x",
  dtfName: "X",
  asset: "USDC",
  lp: "0xabc",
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

test("Standard pays exit + protocol fees; Instant adds the instant withdrawal fee", () => {
  const standard = withdrawalQuote(1000, fees, "standard")!;
  assert.equal(standard.feePct, 0.6);
  assert.equal(standard.feeUsd, 6);
  assert.equal(standard.netUsd, 994);
  assert.deepEqual(standard.parts.map((p) => p.label), ["Exit fee", "Protocol fee"]);
  const instant = withdrawalQuote(1000, fees, "instant")!;
  assert.equal(instant.feePct, 6.1);
  assert.equal(instant.netUsd, 939);
  assert.equal(withdrawalQuote(0, fees, "standard"), null);
  assert.equal(withdrawalQuote(NaN, fees, "instant"), null);
  // An unpublished fee: no quote rather than a guess
  assert.equal(withdrawalQuote(100, { ...fees, earlyExitFee: null }, "instant"), null);
  assert.ok(withdrawalQuote(100, { ...fees, earlyExitFee: null }, "standard"));
});

test("the estimated network fee comes off the approximate payout", () => {
  const q = withdrawalQuote(1000, fees, "standard", withdrawalGasUsd("Base"))!;
  assert.equal(q.gasUsd, 0.05);
  assert.equal(q.netUsd, 993.95);
  assert.equal(withdrawalQuote(1000, fees, "standard")!.gasUsd, 0);
  // Never a negative payout
  assert.equal(withdrawalQuote(0.01, fees, "instant", 5)!.netUsd, 0);
});

test("instant liquidity is the DTF's idle funds", () => {
  assert.equal(instantLiquidity(1_000_000, 67), 330_000);
  assert.equal(instantLiquidity(1_000_000, 100), 0);
});

test("missed deadline: the protocol completes it and the manager pays the penalty", () => {
  const { next, settled } = settleOverdue([request(), request({ id: "r2", dueAt: dueAtFor(t0, 30) })], t0 + 7 * DAY);
  assert.deepEqual(settled, ["r1"]);
  assert.equal(next[0].status, "completed");
  assert.equal(next[0].settledBy, "protocol");
  assert.equal(next[0].settledAt, next[0].dueAt);
  assert.equal(next[1].status, "pending");
  // One ms before the deadline nothing settles
  assert.deepEqual(settleOverdue([request()], t0 + 7 * DAY - 1).settled, []);
  // Settled and cancelled requests are left alone
  assert.deepEqual(settleOverdue([request({ status: "cancelled" })], t0 + 99 * DAY).settled, []);
});

test("processing: the manager's payout completes once confirmed, and isn't liquidated meanwhile", () => {
  const started = t0 + 7 * DAY - 10_000; // 10s before the deadline
  const r = request({ processingAt: new Date(started).toISOString() });
  assert.equal(isProcessing(r), true);
  assert.equal(isUrgent(r, started), false);
  // Past the deadline but still confirming: stays pending, no penalty
  assert.deepEqual(settleOverdue([r], started + PROCESSING_MS - 1).settled, []);
  const { next, settled } = settleOverdue([r], started + PROCESSING_MS);
  assert.deepEqual(settled, ["r1"]);
  assert.equal(next[0].settledBy, "manager");
  assert.equal(next[0].settledAt, new Date(started + PROCESSING_MS).toISOString());
});

test("fee split: on time, penalty and instant", () => {
  const onTime = feeSplit({ kind: "standard", settledBy: "manager", accrued: { performanceUsd: 20, managementUsd: 4 } });
  assert.deepEqual([onTime.rule, onTime.managerUsd, onTime.protocolUsd], ["standard", 24, 0]);
  // Penalty: whole performance fee + half the management fee to Dexponent
  const penalty = feeSplit({ kind: "standard", settledBy: "protocol", accrued: { performanceUsd: 20, managementUsd: 4 } });
  assert.deepEqual([penalty.rule, penalty.protocolUsd, penalty.managerUsd], ["penalty", 22, 2]);
  // Instant: both fees split 50/50
  const instant = feeSplit({ kind: "instant", settledBy: "protocol", accrued: { performanceUsd: 20, managementUsd: 4 } });
  assert.deepEqual([instant.rule, instant.protocolUsd, instant.managerUsd], ["instant", 12, 12]);
  assert.equal(FEE_SPLIT_RULES.penalty.performanceToProtocolPct, 100);
  assert.equal(FEE_SPLIT_RULES.penalty.managementToProtocolPct, 50);
});

test("accrued fees: performance on the gain only, management for the time held", () => {
  assert.deepEqual(accruedFees(1100, 1000, 365, fees), { performanceUsd: 20, managementUsd: 22 });
  assert.deepEqual(accruedFees(900, 1000, 0, fees), { performanceUsd: 0, managementUsd: 0 });
});

test("cooldown progress, time left and urgency", () => {
  const r = request();
  const p = cooldownProgress(r, t0 + 1.5 * DAY);
  assert.equal(p.day, 2);
  assert.equal(p.days, 7);
  assert.ok(Math.abs(p.pct - 21.4) < 0.1);
  assert.equal(cooldownProgress(r, t0 + 30 * DAY).pct, 100);
  assert.equal(formatTimeLeft(2 * DAY + 3 * 3_600_000), "2d 3h");
  assert.equal(formatTimeLeft(5 * 3_600_000 + 20 * 60_000), "5h 20m");
  assert.equal(formatTimeLeft(-5), "0m");
  assert.equal(isUrgent(r, t0 + 6.5 * DAY), true);
  assert.equal(isUrgent(r, t0 + 2 * DAY), false);
  assert.equal(isUrgent(request({ status: "completed" }), t0 + 6.9 * DAY), false);
});

test("pending requests sort by nearest deadline, ahead of settled ones", () => {
  const sorted = sortRequests([
    request({ id: "done", status: "completed", settledAt: new Date(t0).toISOString() }),
    request({ id: "late", dueAt: dueAtFor(t0, 9) }),
    request({ id: "soon", dueAt: dueAtFor(t0, 2) }),
  ]);
  assert.deepEqual(sorted.map((r) => r.id), ["soon", "late", "done"]);
});

test("stored requests are read defensively", () => {
  assert.deepEqual(parseWithdrawals(null), []);
  assert.deepEqual(parseWithdrawals("not json"), []);
  assert.deepEqual(parseWithdrawals(JSON.stringify([{ id: 1 }, request()])).map((r) => r.id), ["r1"]);
});

test("Standard request: shares leave the position now, funds arrive at settlement; cancel restores it", () => {
  const dtf = { id: "dtf-x", baseAsset: "USDC", apy7d: 0 };
  const funded = applyDeposit(emptyPortfolio(), dtf, 1000, t0, { nav: 1 });
  const out = redemption(funded, dtf, 400, t0, 1)!;
  assert.equal(out.taken, 400);
  assert.equal(out.costOut, 400);
  assert.equal(out.shares, 400);

  const requested = applyWithdraw(funded, dtf, 400, t0, { nav: 1, ref: "r1", feeUsd: 2.4, credit: false });
  assert.equal(requested.balances.USDC, DEMO_BALANCES.USDC - 1000); // nothing paid yet
  assert.equal(requested.positions[dtf.id].value, 600);
  assert.equal(requested.ledger.at(-1)!.usd, 397.6); // net of fees

  // Settled: the LP is paid the net amount
  assert.equal(creditBalance(requested, "USDC", 397.6).balances.USDC, DEMO_BALANCES.USDC - 1000 + 397.6);

  // Cancelled: shares and cost basis go back, the ledger entry is removed
  const restored = restoreWithdrawal(requested, { id: "r1", dtfId: dtf.id, grossUsd: 400, netUsd: 397.6, costOut: 400, shares: 400 }, t0);
  assert.equal(restored.positions[dtf.id].shares, 1000);
  assert.equal(restored.positions[dtf.id].costBasis, 1000);
  assert.equal(restored.ledger.filter((e) => e.kind === "withdraw").length, 0);
  assert.equal(restored.realized, funded.realized);
});

test("Instant withdrawal pays the LP at once, net of fees", () => {
  const dtf = { id: "dtf-x", baseAsset: "USDC", apy7d: 0 };
  const funded = applyDeposit(emptyPortfolio(), dtf, 1000, t0, { nav: 1 });
  const paid = applyWithdraw(funded, dtf, 1000, t0, { nav: 1, ref: "r2", feeUsd: 61 });
  assert.equal(paid.balances.USDC, DEMO_BALANCES.USDC - 1000 + 939);
  assert.equal(paid.positions[dtf.id], undefined);
  assert.equal(paid.realized, -61);
});
