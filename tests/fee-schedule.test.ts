import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_TIERS,
  existingReduction,
  feeLevel,
  lpCurrentRate,
  nextCheaperTier,
  offerError,
  offerStatus,
  proratedFee,
  quarterEnd,
  quarterlyFee,
  quarterlyRate,
  scheduleOf,
  standardRateFor,
  tierIndexFor,
  validateTiers,
  agreementAfterDeposit,
  investmentBreakdown,
  parseTiers,
  pctQ,
  rateForDeposit,
  type FeeOffer,
} from "../src/domain/fee-schedule";
import { deployDemoFarm } from "../src/domain/farm-actions";
import { makeFarm, templates } from "../src/domain/strategy";

test("quarterly rates keep a third decimal only when it matters", () => {
  assert.equal(pctQ(2.5), "0.625%");
  assert.equal(pctQ(3), "0.75%");
  assert.equal(pctQ(2), "0.50%");
});

test("a top-up that reaches a cheaper tier lowers the agreed fee; it never raises it", () => {
  const s = scheduleOf({ managementFee: 2, performanceFee: 10, feeTiersOn: "true", feeTiers: JSON.stringify(DEFAULT_TIERS) });
  const first = agreementAfterDeposit(s, 25_000, undefined, Date.UTC(2026, 11, 1));
  assert.equal(first.managementFee, 3);
  const topUp = agreementAfterDeposit(s, 60_000, first, Date.UTC(2026, 11, 10));
  assert.equal(topUp.managementFee, 2.5);
  assert.equal(topUp.history?.length, 1);
  // The schedule got more expensive since: the LP keeps their rate.
  const pricier = { ...s, tiers: s.tiers.map((t) => ({ ...t, rate: t.rate + 1 })) };
  assert.equal(agreementAfterDeposit(pricier, 61_000, topUp).managementFee, 2.5);
  // A lower custom rate wins over the tier for the next deposit.
  assert.equal(rateForDeposit(s, 30_000, 1.5).rate, 1.5);
  assert.equal(rateForDeposit(s, 60_000, 3).rate, 2.5);
});

test("blank tier fields read as incomplete, a blank maximum as no limit", () => {
  const t = parseTiers(JSON.stringify([{ min: 0, max: 49_999, rate: "" }, { min: 50_000, max: "", rate: 2 }]));
  assert.ok(Number.isNaN(t[0].rate));
  assert.equal(t[1].max, null);
  assert.match(validateTiers(t).rows[0], /Fill in/);
});

test("investment breakdown: only entry + protocol come out of the deposit; the quarterly fee accrues", () => {
  const s = scheduleOf({ managementFee: 3, performanceFee: 10, entryFee: 0.5, entryFeeStatus: "approved" });
  const b = investmentBreakdown(s, 20_000, 0.1, 3, Date.UTC(2026, 11, 16));
  assert.equal(b.paidNow, 120);
  assert.equal(b.invested, 19_880);
  assert.equal(b.fullQuarter, 149.1);
  assert.deepEqual([...new Set(b.rows.map((r) => r.kind))], ["now", "accrued", "withdrawal", "conditional"]);
  assert.equal(b.collectAt.toISOString().slice(0, 10), "2026-12-31");
});

test("fee changes waiting for approval keep the earlier approved rate, and cuts apply at once", () => {
  assert.equal(scheduleOf({ entryFee: 1, entryFeeStatus: "pending", entryFeeApproved: 0.5 }).entryFee, 0.5);
  assert.equal(scheduleOf({ entryFee: 0.25, entryFeeStatus: "pending", entryFeeApproved: 0.5 }).entryFee, 0.25);
  assert.equal(scheduleOf({ entryFee: 1, entryFeeStatus: "rejected", entryFeeApproved: 0.5 }).entryFee, 0.5);
});

test("deploying sends entry and exit fees for Dexponent approval", () => {
  const farm = makeFarm(templates[0], "approve-test");
  const live = deployDemoFarm({ ...farm, values: { ...farm.values, entryFee: 0.5, exitFee: 0 } }, "MEDIUM", 8);
  assert.equal(live.values.entryFeeStatus, "pending");
  assert.equal(live.values.exitFeeStatus, "none");
  assert.equal(scheduleOf(live.values).entryFee, 0);
});

test("quarterly maths: $25,000 at 4% p.a. is $250 a full quarter; part quarters are prorated by days", () => {
  assert.equal(quarterlyFee(25_000, 4), 250);
  assert.equal(quarterlyRate(4), 1);
  assert.equal(quarterlyRate(2.5), 0.625);
  assert.equal(quarterlyFee(25_000, 3), 187.5);
  assert.equal(quarterlyFee(60_000, 2.5), 375);
  assert.equal(proratedFee(25_000, 4, 46), 126.03);
  assert.equal(quarterEnd(Date.UTC(2026, 11, 16)).toISOString().slice(0, 10), "2026-12-31");
  assert.equal(quarterEnd(Date.UTC(2027, 0, 1)).toISOString().slice(0, 10), "2027-03-31");
});

test("fee policy: management warns above 3% and stops above 4%; performance at 15% and 20%", () => {
  assert.equal(feeLevel("managementFee", 2), "ok");
  assert.equal(feeLevel("managementFee", 3.5), "warning");
  assert.equal(feeLevel("managementFee", 4.01), "error");
  assert.equal(feeLevel("performanceFee", 15), "ok");
  assert.equal(feeLevel("performanceFee", 18), "warning");
  assert.equal(feeLevel("performanceFee", 25), "error");
});

test("tiers: boundaries, below/above, and the next cheaper tier", () => {
  assert.equal(tierIndexFor(DEFAULT_TIERS, 25_000), 0);
  assert.equal(tierIndexFor(DEFAULT_TIERS, 49_999.99), 0);
  assert.equal(tierIndexFor(DEFAULT_TIERS, 50_000), 1);
  assert.equal(tierIndexFor(DEFAULT_TIERS, 100_000), 2);
  assert.equal(tierIndexFor(DEFAULT_TIERS, 5_000_000), 2);
  assert.deepEqual(nextCheaperTier(DEFAULT_TIERS, 25_000), { tier: DEFAULT_TIERS[1], needed: 25_000 });
  assert.equal(nextCheaperTier(DEFAULT_TIERS, 150_000), null);
  const s = { managementFee: 2, tiers: DEFAULT_TIERS };
  assert.equal(standardRateFor(s, 25_000).rate, 3);
  assert.equal(standardRateFor(s, 60_000).rate, 2.5);
  assert.equal(standardRateFor({ managementFee: 2, tiers: [] }, 60_000).rate, 2);
});

test("tier validation: gaps, overlaps, order, open top tier and limits", () => {
  assert.deepEqual(validateTiers(DEFAULT_TIERS), { rows: {}, general: null });
  const overlap = validateTiers([{ min: 0, max: 50_000, rate: 3 }, { min: 50_000, max: null, rate: 2 }]);
  assert.match(overlap.rows[1], /Overlaps/);
  const gap = validateTiers([{ min: 0, max: 49_999, rate: 3 }, { min: 60_000, max: null, rate: 2 }]);
  assert.match(gap.rows[1], /gap/);
  assert.match(validateTiers([{ min: 0, max: 10, rate: 3 }, { min: 11, max: 20, rate: 2 }]).rows[1], /no upper limit/);
  assert.match(validateTiers([{ min: 0, max: 49_999, rate: 5 }, { min: 50_000, max: null, rate: 2 }]).rows[0], /0% to 4%/);
  assert.match(validateTiers([{ min: 10, max: 49_999, rate: 3 }, { min: 50_000, max: null, rate: 2 }]).rows[0], /start at \$0/);
  assert.match(validateTiers([{ min: 0, max: 0, rate: 3 }, { min: 1, max: null, rate: 2 }]).rows[0], /lower than the maximum/);
  assert.match(validateTiers([{ min: 0, max: NaN, rate: 3 }, { min: 1, max: null, rate: 2 }]).rows[0], /Fill in/);
  assert.ok(validateTiers([{ min: 0, max: null, rate: 3 }]).general);
});

test("entry and exit fees stay at 0% for LPs until Dexponent approves them", () => {
  assert.equal(scheduleOf({ entryFee: 1 }).entryFee, 0);
  assert.equal(scheduleOf({ entryFee: 1, entryFeeStatus: "pending" }).entryFee, 0);
  assert.equal(scheduleOf({ entryFee: 1, entryFeeStatus: "rejected" }).entryFee, 0);
  assert.equal(scheduleOf({ entryFee: 1, entryFeeStatus: "approved", entryFeeApproved: 1 }).entryFee, 1);
  // A later change needs reapproval; the approved rate stays in force meanwhile.
  assert.equal(scheduleOf({ entryFee: 1.5, entryFeeStatus: "approved", entryFeeApproved: 1 }).entryFee, 1);
});

const offer = (over: Partial<FeeOffer> = {}): FeeOffer => ({
  id: "o1", dtfId: "d", dtfName: "D", lp: "0xabc", depositedUsd: 25_000, standardRate: 3, customRate: 2,
  effectiveAt: new Date(Date.UTC(2026, 11, 1)).toISOString(), reason: "", status: "sent", createdAt: new Date(Date.UTC(2026, 11, 1)).toISOString(),
  sentAt: new Date(Date.UTC(2026, 11, 10)).toISOString(), events: [], ...over,
});

test("custom offers: awaiting, expiry, accepted then active, and the LP's current rate", () => {
  const now = Date.UTC(2026, 11, 16);
  assert.equal(offerStatus(offer(), now), "sent");
  assert.equal(offerStatus(offer({ sentAt: new Date(Date.UTC(2026, 10, 1)).toISOString() }), now), "expired");
  assert.equal(offerStatus(offer({ status: "accepted" }), now), "active");
  assert.equal(offerStatus(offer({ status: "accepted", effectiveAt: new Date(Date.UTC(2027, 0, 1)).toISOString() }), now), "accepted");
  const agreement = { managementFee: 3, performanceFee: 10, tierIndex: 0, agreedAt: "" };
  assert.equal(lpCurrentRate(agreement, [offer({ status: "accepted" })], null, now).rate, 2);
  assert.equal(lpCurrentRate(agreement, [offer()], null, now).rate, 3);
  // A DTF-wide cut applies only when it lowers the LP's fee.
  assert.equal(lpCurrentRate(agreement, [], { rate: 2.5, effectiveAt: new Date(Date.UTC(2026, 11, 1)).toISOString() }, now).rate, 2.5);
  assert.equal(lpCurrentRate({ ...agreement, managementFee: 2 }, [], { rate: 2.5, effectiveAt: new Date(Date.UTC(2026, 11, 1)).toISOString() }, now).rate, 2);
  assert.match(offerError({ customRate: 5, standardRate: 3, effectiveAt: new Date(now).toISOString() }, now)!, /maximum/);
  assert.match(offerError({ customRate: 3, standardRate: 3, effectiveAt: new Date(now).toISOString() }, now)!, /Same/);
  assert.match(offerError({ customRate: 2, standardRate: 3, effectiveAt: new Date(Date.UTC(2026, 5, 1)).toISOString() }, now)!, /past quarter/);
  assert.equal(offerError({ customRate: 2, standardRate: 3, effectiveAt: new Date(now).toISOString() }, now), null);
});

test("a fee cut applied to existing LPs is read from the change history", () => {
  const history = JSON.stringify([
    { at: "2026-12-01", effectiveAt: "2027-01-01", existing: "kept", changes: [{ key: "managementFee", label: "Management fee", from: 3, to: 3.5 }] },
    { at: "2026-12-02", effectiveAt: "2027-01-01", existing: "reduced", changes: [{ key: "managementFee", label: "Management fee", from: 3, to: 2.5 }] },
  ]);
  assert.deepEqual(existingReduction({ feeHistory: history }), { rate: 2.5, effectiveAt: "2027-01-01" });
  assert.equal(existingReduction({}), null);
});
