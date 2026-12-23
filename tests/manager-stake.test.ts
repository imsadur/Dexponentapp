import assert from "node:assert/strict";
import test from "node:test";
import { capError, lockDaysFor, lockLabel, raiseCap, STAKE_RULES, stakeError, stakeStatus, stakeWithdrawError, type StakeEvent } from "../src/domain/manager-stake";

const DAY = 86_400_000;
const now = Date.UTC(2026, 11, 23);
const ago = (days: number) => new Date(now - days * DAY).toISOString();

test("cap is 100x the stake and grows with top-ups", () => {
  assert.equal(raiseCap(1_000), 100_000);
  const events: StakeEvent[] = [{ kind: "add", usd: 1_000, at: ago(10) }, { kind: "add", usd: 500, at: ago(1) }];
  const st = stakeStatus(events, "INDEX", 40_000, now);
  assert.equal(st.stake, 1_500);
  assert.equal(st.cap, 150_000);
  assert.equal(st.room, 110_000);
});

test("lock depends on strategy type and reads in months or years", () => {
  assert.equal(lockLabel(lockDaysFor("SPOT")), "4 months");
  assert.equal(lockLabel(lockDaysFor("INDEX")), "6 months");
  assert.equal(lockLabel(lockDaysFor("PERPETUAL")), "1 year");
});

test("nothing can be withdrawn while the stake is locked", () => {
  const st = stakeStatus([{ kind: "add", usd: 10_000, at: ago(30) }], "INDEX", 0, now);
  assert.equal(st.locked, 10_000);
  assert.equal(st.maxWithdraw, 0);
  assert.match(st.withdrawBlock ?? "", /locked until/);
});

test("after the lock, withdrawals are capped at 25% and spaced 30 days apart", () => {
  const unlocked = stakeStatus([{ kind: "add", usd: 10_000, at: ago(200) }], "INDEX", 0, now);
  assert.equal(unlocked.maxWithdraw, 2_500);
  assert.equal(stakeWithdrawError(2_600, unlocked), "You can withdraw up to $2,500 now.");
  assert.equal(stakeWithdrawError(2_500, unlocked), null);
  const recent = stakeStatus([{ kind: "add", usd: 10_000, at: ago(200) }, { kind: "withdraw", usd: 2_500, at: ago(5) }], "INDEX", 0, now);
  assert.equal(recent.maxWithdraw, 0);
  assert.match(recent.withdrawBlock ?? "", /every 30 days/);
});

test("the stake can't drop below what backs subscriber capital", () => {
  // $10,000 stake backs up to $1M; subscribers hold $900K, so only $1,000 may leave.
  const st = stakeStatus([{ kind: "add", usd: 10_000, at: ago(400) }], "PERPETUAL", 900_000, now);
  assert.equal(st.maxWithdraw, 1_000);
});

test("stake and deposit validation", () => {
  assert.equal(stakeError(50, { initial: true }), `Stake at least $${STAKE_RULES.minStakeUsd}.`);
  assert.equal(stakeError(1_000, { initial: true }), null);
  assert.equal(capError(500, 1_000), null);
  assert.equal(capError(1_500, 1_000), "Only $1,000 left before this DTF is full");
  assert.equal(capError(10, 0), "This DTF is full");
  assert.equal(capError(1e9, null), null);
  // Empty input (NaN) or zero is left to the amount validator.
  assert.equal(capError(Number.NaN, 1_000), null);
  assert.equal(capError(0, 1_000), null);
});
