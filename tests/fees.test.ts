import { test } from "node:test";
import assert from "node:assert/strict";
import {
  COOLDOWN_MAX_DAYS,
  FEE_TOOLTIPS,
  FEE_LIMITS_BPS,
  PROTOCOL_CONFIG,
  formatCooldown,
  isFeeInRange,
  COOLDOWN_MIN_DAYS,
  COOLDOWN_TOOLTIP,
  depositFeePct,
  earlyExitTooltip,
  estimateShares,
  formatFeePct,
  totalCycleFeePct,
  vaultFees,
  type VaultFees,
} from "../src/domain/fees";
import { demoDtfCatalogue, dtfFromFarm } from "../src/domain/dtf";
import { makeFarm, templates, validateStrategy } from "../src/domain/strategy";

const fees = (over: Partial<VaultFees> = {}): VaultFees => ({
  performanceFee: 20,
  protocolSplit: 10,
  managementFee: 2,
  entryFee: 0.5,
  exitFee: 0.5,
  earlyExitFee: 5.5,
  protocolFee: 0.1,
  cooldownDays: 7,
  ...over,
});

test("You receive: shares after entry + protocol fees at the current NAV", () => {
  // 1,000 USDC, 0.6% fees → 994 USDC buys shares at $1.25 → 795.2 shares
  assert.equal(estimateShares(1000, 1.25, fees()), 795.2);
  assert.equal(estimateShares(1000, 1, fees({ entryFee: 0, protocolFee: 0 })), 1000);
  assert.ok(Math.abs((estimateShares(1234.56, 1, fees()) ?? 0) - 1227.15264) < 1e-9);
});

test("You receive: empty, invalid or unpriceable input gives no estimate", () => {
  assert.equal(estimateShares(NaN, 1, fees()), null);
  assert.equal(estimateShares(0, 1, fees()), null);
  assert.equal(estimateShares(-5, 1, fees()), null);
  assert.equal(estimateShares(100, null, fees()), null);
  assert.equal(estimateShares(100, 0, fees()), null);
  // A fee that isn't published yet: no guess
  assert.equal(estimateShares(100, 1, fees({ entryFee: null })), null);
});

test("deposit fee is entry + protocol", () => {
  assert.equal(depositFeePct(fees()), 0.6);
  assert.equal(depositFeePct(fees({ protocolFee: null })), null);
});

test("Total fee: entry + exit + protocol on both sides, never the protocol split or ongoing fees", () => {
  // 0.5 + 0.5 + 0.1 × 2
  assert.equal(totalCycleFeePct(fees()), 1.2);
  // Ongoing fees and the protocol split don't move the total
  assert.equal(totalCycleFeePct(fees({ performanceFee: 50, managementFee: 5, protocolSplit: 90, earlyExitFee: 9 })), 1.2);
  assert.equal(totalCycleFeePct(fees({ entryFee: 0.25, exitFee: 0.75, protocolFee: 0.2 })), 1.4);
  // Any unknown one-time fee leaves the total unknown instead of under-reporting it
  assert.equal(totalCycleFeePct(fees({ exitFee: null })), null);
});

test("fee formatting is consistent and shows unknown values as a dash", () => {
  assert.equal(formatFeePct(0.5), "0.5%");
  assert.equal(formatFeePct(20), "20%");
  assert.equal(formatFeePct(0.75), "0.75%");
  assert.equal(formatFeePct(1.2000000001), "1.2%");
  assert.equal(formatFeePct(0), "0%");
  assert.equal(formatFeePct(null), "—");
});

test("vault fees come from the vault config; missing values stay null", () => {
  const dtf = demoDtfCatalogue[0];
  const f = vaultFees(dtf);
  assert.equal(f.managementFee, dtf.managementFee);
  assert.equal(f.performanceFee, dtf.performanceFee);
  assert.equal(f.protocolFee, PROTOCOL_CONFIG.protocolFeePct);
  assert.equal(f.protocolSplit, PROTOCOL_CONFIG.protocolSplitPct);

  const farm = makeFarm(templates[0], "fee-test");
  // Entry fees need Dexponent approval: LPs pay 0% while it's pending.
  assert.equal(vaultFees(dtfFromFarm({ ...farm, values: { ...farm.values, entryFee: "0.3" } }, "Me")).entryFee, 0);
  const listed = dtfFromFarm({ ...farm, values: { ...farm.values, entryFee: "0.3", entryFeeStatus: "approved" } }, "Me");
  const ff = vaultFees(listed);
  assert.equal(ff.entryFee, 0.3);
  assert.equal(ff.exitFee, 0); // creation-flow default
  // A farm saved before the field existed: unknown, not 0%
  const { exitFee: _exit, ...older } = farm.values;
  assert.equal(vaultFees(dtfFromFarm({ ...farm, values: older }, "Me")).exitFee, null);
});

test("cooldown and early withdrawal fee copy", () => {
  assert.match(COOLDOWN_TOOLTIP, /^Withdrawal settlement time\./);
  assert.match(COOLDOWN_TOOLTIP, /from 7 to 30 days/);
  assert.equal(formatCooldown(7), "7 days");
  assert.equal(formatCooldown(1), "1 day");
  assert.equal(formatCooldown(0), "None");
  assert.equal(formatCooldown(null), "—");
  // The early withdrawal fee window is the cooldown, never a "minimum holding period"
  assert.equal(earlyExitTooltip(7), "Charged only if you choose Instant withdrawal, which pays you now instead of after the 7-day cooldown.");
  assert.equal(earlyExitTooltip(null), FEE_TOOLTIPS.earlyExit);
  assert.match(FEE_TOOLTIPS.earlyExit, /Instant withdrawal/);
  assert.match(COOLDOWN_TOOLTIP, /Dexponent completes it automatically/);
  assert.doesNotMatch(Object.values(FEE_TOOLTIPS).join(" ") + earlyExitTooltip(null), /holding period/);
});

test("fee limits match the vault contract (bps)", () => {
  assert.deepEqual(FEE_LIMITS_BPS, { performanceFee: 8000, managementFee: 8000, entryFee: 8000, exitFee: 8000, earlyExitFee: 8000 });
  assert.equal(COOLDOWN_MAX_DAYS, 30);
  assert.ok(isFeeInRange("performanceFee", 80));
  assert.ok(!isFeeInRange("performanceFee", 80.01));
  assert.ok(isFeeInRange("managementFee", 80));
  assert.ok(!isFeeInRange("managementFee", 80.01));
  assert.ok(isFeeInRange("earlyExitFee", 0));
  assert.ok(!isFeeInRange("entryFee", -0.1));
});

test("out-of-range fees and cooldowns are shown as unknown, never clamped", () => {
  const dtf = demoDtfCatalogue[0];
  const f = vaultFees({ ...dtf, performanceFee: 81, managementFee: 90, entryFee: 10, exitFee: 80.5, earlyExitFee: 80, cooldownDays: 31 });
  assert.equal(f.performanceFee, null);
  assert.equal(f.managementFee, null);
  assert.equal(f.entryFee, 10);
  assert.equal(f.exitFee, null);
  assert.equal(f.earlyExitFee, 80);
  assert.equal(f.cooldownDays, null);
  assert.equal(vaultFees({ ...dtf, cooldownDays: 30 }).cooldownDays, 30);
  assert.equal(vaultFees({ ...dtf, cooldownDays: 0 }).cooldownDays, 0);
  assert.equal(vaultFees({ ...dtf, cooldownDays: 2.5 }).cooldownDays, null);
});

test("cooldown is per vault: demo catalogue default, farm config otherwise", () => {
  assert.equal(vaultFees(demoDtfCatalogue[0]).cooldownDays, 7);
  const farm = makeFarm(templates[0], "cooldown-test");
  assert.equal(vaultFees(dtfFromFarm({ ...farm, values: { ...farm.values, cooldownDays: "14" } }, "Me")).cooldownDays, 14);
  assert.equal(vaultFees(dtfFromFarm(farm, "Me")).cooldownDays, 7); // creation-flow default
  const { cooldownDays: _cd, ...older } = farm.values;
  assert.equal(vaultFees(dtfFromFarm({ ...farm, values: older }, "Me")).cooldownDays, null);
});

test("creation flow: fee fields use the contract limits; old drafts fall back to template defaults", () => {
  const t = templates[0];
  const field = (key: string) => t.fields.find((f) => f.key === key)!;
  for (const key of ["earlyExitFee"]) {
    assert.equal(field(key).min, 0);
    assert.equal(field(key).max, 80);
  }
  // Dexponent policy: management up to 4% p.a., performance up to 20%.
  assert.equal(field("managementFee").max, 4);
  assert.equal(field("performanceFee").max, 20);
  for (const key of ["entryFee", "exitFee"]) {
    assert.equal(field(key).min, 0);
    assert.equal(field(key).max, 80);
    assert.equal(field(key).advanced, true);
  }
  assert.equal(field("cooldownDays").min, COOLDOWN_MIN_DAYS);
  assert.equal(field("cooldownDays").max, 30);
  const farm = makeFarm(t, "wizard-fees");
  const errs = (values: Record<string, unknown>) => validateStrategy(t, values as never, farm.allocations, farm.network);
  assert.equal(errs(farm.values).entryFee, undefined);
  assert.equal(farm.values.earlyExitFee, 0);
  assert.equal(errs({ ...farm.values, earlyExitFee: 0 }).earlyExitFee, undefined);
  assert.match(errs({ ...farm.values, earlyExitFee: 81 }).earlyExitFee ?? "", /0 to 80/);
  assert.match(errs({ ...farm.values, entryFee: 80.5 }).entryFee ?? "", /0 to 80/);
  assert.match(errs({ ...farm.values, performanceFee: 21 }).performanceFee ?? "", /0 to 20/);
  assert.match(errs({ ...farm.values, managementFee: 4.5 }).managementFee ?? "", /0 to 4/);
  assert.match(errs({ ...farm.values, cooldownDays: 31 }).cooldownDays ?? "", /7 to 30/);
  assert.match(errs({ ...farm.values, cooldownDays: 3 }).cooldownDays ?? "", /7 to 30/);
  const { entryFee: _e, cooldownDays: _c, ...older } = farm.values;
  assert.equal(errs(older).entryFee, undefined);
  assert.equal(errs(older).cooldownDays, undefined);
});
