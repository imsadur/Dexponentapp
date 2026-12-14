import test from "node:test";
import assert from "node:assert/strict";
import { isClaimable, isOpenForLp, settleOverdue, type WithdrawalRequest } from "../src/domain/withdrawals";
import { parseMarkets } from "../src/domain/venues";

const base: WithdrawalRequest = {
  id: "r1", dtfId: "d", dtfName: "D", asset: "USDC", lp: "0xabc", kind: "standard", status: "pending",
  grossUsd: 100, feePct: 0.1, feeUsd: 0.1, netUsd: 99.9, shares: 100, nav: 1, costOut: 100, cooldownDays: 7,
  requestedAt: new Date(0).toISOString(), dueAt: new Date(1000).toISOString(), accrued: { performanceUsd: 0, managementUsd: 0 },
};

test("a processed request waits for the LP to claim it", () => {
  assert.equal(isClaimable(base), false);
  assert.equal(isOpenForLp(base), true);
  const { next } = settleOverdue([base], 5000);
  assert.equal(next[0].status, "completed");
  assert.equal(next[0].credited, undefined, "settling never pays the wallet");
  assert.equal(isClaimable(next[0]), true);
  const claimed = { ...next[0], credited: true, claimedAt: new Date(6000).toISOString() };
  assert.equal(isClaimable(claimed), false);
  assert.equal(isOpenForLp(claimed), false);
  assert.equal(isClaimable({ ...next[0], sample: true }), false, "sample requests have no LP to claim");
});

test("perp pairs are optional: an empty list stays empty", () => {
  assert.deepEqual(parseMarkets("", { underlying: "ETH", leverage: 2 }), []);
  assert.deepEqual(parseMarkets(undefined, { underlying: "ETH", leverage: 2 }), [{ symbol: "ETH", max: 2 }]);
});
