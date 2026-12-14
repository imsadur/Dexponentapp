import test from "node:test";
import assert from "node:assert/strict";
import { farmSchema, protocolsOf, templates, makeFarm } from "../src/domain/strategy";
import { logActivity } from "../src/domain/manager-activity";
import { searchTokens, parsePairs, pairsOf } from "../src/domain/token-pairs";

test("a profile edit is logged and the farm still loads from storage", () => {
  const farm = makeFarm(templates[0], "profile-test");
  const next = logActivity({ ...farm, values: { ...farm.values, description: "New text" } }, { kind: "profile", title: "Profile updated", detail: "description" });
  const parsed = farmSchema.safeParse(JSON.parse(JSON.stringify(next)));
  assert.ok(parsed.success, parsed.success ? "" : parsed.error.message);
  assert.equal(next.activity?.at(-1)?.kind, "profile");
});

test("protocols: several can be picked; older farms fall back to the single protocol", () => {
  assert.deepEqual(protocolsOf({ protocols: "Uniswap,Aerodrome", protocol: "Uniswap" }), ["Uniswap", "Aerodrome"]);
  assert.deepEqual(protocolsOf({ protocol: "Aave" }), ["Aave"]);
  assert.deepEqual(protocolsOf({ venue: "Drift", protocol: "Drift" }, true), ["Drift"]);
});

test("token search lists pairs only on the launch networks", () => {
  const base = searchTokens("nvda", ["Base"]);
  assert.equal(base.length, 1);
  assert.ok(base[0].pairs.every((p) => p.network === "Base"));
  const both = searchTokens("NVDA", ["Base", "Solana"]);
  assert.ok(both[0].pairs.length > base[0].pairs.length);
  assert.equal(searchTokens("jup", ["Base"]).length, 0);
  const ids = parsePairs("NVDA:USDC:Base:Aerodrome, TSLA:USDC:Base:Uniswap");
  assert.deepEqual(pairsOf(ids, "NVDA"), ["NVDA:USDC:Base:Aerodrome"]);
});

test("KYC: a DTF requires verification only when the manager turns it on", async () => {
  const { dtfFromFarm } = await import("../src/domain/dtf");
  const farm = makeFarm(templates[0], "kyc-test");
  assert.equal(dtfFromFarm(farm, "Me").kycRequired, false);
  assert.equal(dtfFromFarm({ ...farm, values: { ...farm.values, kyc: "On" } }, "Me").kycRequired, true);
  assert.equal(dtfFromFarm({ ...farm, values: { ...farm.values, kyc: "Off" } }, "Me").kycRequired, false);
});

test("capital flow counts deposits and withdrawals both as positive volume", async () => {
  const { capitalFlow30d } = await import("../src/domain/key-stats");
  const { demoDtfCatalogue } = await import("../src/domain/dtf");
  const now = Date.parse("2026-12-14T12:00:00Z");
  const f = capitalFlow30d(demoDtfCatalogue.slice(0, 3), now);
  assert.ok(f.deposits > 0 && f.withdrawals > 0);
  assert.ok(Math.abs(f.total - (f.deposits + f.withdrawals)) < 1e-6);
  assert.deepEqual(capitalFlow30d([], now), { deposits: 0, withdrawals: 0, total: 0 });
});
