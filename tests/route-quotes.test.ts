import assert from "node:assert/strict";
import test from "node:test";
import { seedFarms } from "../src/adapters/data";
import { behindBest, pickRoute, routeQuotes, routeSummary } from "../src/domain/route-quotes";
import { applySwap, farmRouteQuotes, spotBalanceUnits } from "../src/domain/swap";

const [, , spot] = seedFarms();

test("Base routes list aggregators and DEXs, best first, and stay the same between calls", () => {
  const q = routeQuotes("USDC", "ETH", 10_000, { network: "Base" });
  assert.ok(q.length >= 4);
  assert.ok(q.some((r) => r.kind === "aggregator") && q.some((r) => r.kind === "dex"));
  assert.equal(q.filter((r) => r.best).length, 1);
  assert.ok(q[0].best);
  const net = (r: (typeof q)[number]) => r.usdOut! - r.networkFeeUsd!;
  for (let i = 1; i < q.length; i++) assert.ok(net(q[i - 1]) >= net(q[i]));
  assert.deepEqual(routeQuotes("USDC", "ETH", 10_000, { network: "Base" }), q);
  for (const r of q) assert.equal(r.legs.reduce((s, l) => s + l.pct, 0), 100);
  assert.equal(behindBest(q, q[0]), 0);
  assert.ok(behindBest(q, q.at(-1)!) >= 0);
  assert.match(routeSummary(q.find((r) => r.kind === "aggregator")!), /venues?$/);
});

test("Solana routes use Jupiter plus only the venues that list the token", () => {
  const q = routeQuotes("USDC", "POPCAT", 500, { network: "Solana", venues: ["orca", "raydium", "meteora"] });
  const ids = q.map((r) => r.id).sort();
  assert.deepEqual(ids, ["jupiter", "meteora", "raydium"]);
  assert.equal(routeQuotes("USDC", "USDC", 1, { network: "Solana" }).length, 0);
  assert.equal(routeQuotes("USDC", "ETH", 0, { network: "Base" }).length, 0);
});

test("non-stable pairs route through USDC", () => {
  const q = routeQuotes("ETH", "LINK", 2, { network: "Base" });
  assert.deepEqual(q[0].legs[0].path, ["ETH", "USDC", "LINK"]);
});

test("pickRoute keeps the chosen provider and falls back to the best", () => {
  const q = routeQuotes("USDC", "ETH", 10_000, { network: "Base" });
  const last = q.at(-1)!;
  assert.equal(pickRoute(q, last.id)?.id, last.id);
  assert.equal(pickRoute(q, "nope")?.id, q[0].id);
  assert.equal(pickRoute(q, null)?.id, q[0].id);
  assert.equal(pickRoute([], null), null);
});

test("a swap fills at the picked route and records it", () => {
  const quotes = farmRouteQuotes(spot, "USDC", "ETH", 50_000);
  const worst = quotes.at(-1)!;
  const best = applySwap(spot, "USDC", "ETH", 50_000, new Date("2026-12-01T00:00:00Z"), "buy", quotes[0].id);
  const picked = applySwap(spot, "USDC", "ETH", 50_000, new Date("2026-12-01T00:00:00Z"), "buy", worst.id);
  const before = spotBalanceUnits(spot, "ETH");
  assert.ok(Math.abs(spotBalanceUnits(picked, "ETH") - before - worst.amountOut) < 1e-9);
  assert.ok(spotBalanceUnits(best, "ETH") >= spotBalanceUnits(picked, "ETH"));
  assert.match(picked.activity!.at(-1)!.detail ?? "", new RegExp(`via ${worst.name}`));
  assert.throws(() => applySwap(spot, "USDC", "ETH", 50_000, new Date(), "buy", "unknown-route"), /Pick another route/);
});
