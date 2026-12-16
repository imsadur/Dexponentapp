import assert from "node:assert/strict";
import test from "node:test";
import { makeFarm, templates, validateStrategy } from "../src/domain/strategy";
import { availableUnits, cancelOrder, isMarketable, openOrders, orderBook, placeLimit, placeMarket } from "../src/domain/spot-orders";
import { spotBalanceUnits, swapTokens } from "../src/domain/swap";
import { dtfFromFarm } from "../src/domain/dtf";

const t = templates.find((x) => x.type === "DEGEN")!;
const live = () => ({ ...makeFarm(t, "degen-test"), status: "ACTIVE" as const, tvl: 100_000, network: "Solana" });

test("a Degen DTF launches without picking tokens and can trade any Solana token", () => {
  const f = live();
  assert.deepEqual(f.allocations, []);
  assert.equal(validateStrategy(t, f.values, [], "Solana").allocations, undefined);
  for (const token of ["SOL", "BONK", "WIF", "FARTCOIN"]) assert.ok(swapTokens(f).includes(token), token);
  // Before any trade it holds only the base asset.
  assert.deepEqual(dtfFromFarm(f, "M").assets, ["USDC"]);
});

test("order book: asks above the mid, bids below, best levels nearest", () => {
  const book = orderBook("WIF")!;
  assert.ok(book.asks.every((l) => l.price > book.mid));
  assert.ok(book.bids.every((l) => l.price < book.mid));
  assert.ok(book.asks.at(-1)!.price < book.asks[0].price);
  assert.ok(book.bids[0].price > book.bids.at(-1)!.price);
});

test("market buy fills now; holdings then list the token", () => {
  const next = placeMarket(live(), "buy", "WIF", "USDC", 1_000);
  assert.ok(spotBalanceUnits(next, "WIF") > 0);
  assert.ok(dtfFromFarm(next, "M").assets.includes("WIF"));
  assert.equal(next.activity?.at(-1)?.title, "Bought WIF");
});

test("a limit away from the market rests, reserves funds, and can be cancelled", () => {
  const f = live();
  const free = availableUnits(f, "USDC");
  const { farm: placed, filled } = placeLimit(f, { side: "buy", asset: "BONK", quote: "USDC", price: 0.00001, amount: 5_000 });
  assert.equal(filled, false);
  assert.equal(openOrders(placed).length, 1);
  assert.ok(Math.abs(availableUnits(placed, "USDC") - (free - 5_000)) < 1e-6);
  assert.throws(() => placeLimit(placed, { side: "buy", asset: "BONK", quote: "USDC", price: 0.00001, amount: free }), /Not enough USDC/);
  const cancelled = cancelOrder(placed, openOrders(placed)[0].id);
  assert.equal(openOrders(cancelled).length, 0);
});

test("a limit at or through the best price fills right away", () => {
  const ask = orderBook("WIF")!.asks.at(-1)!.price;
  assert.ok(isMarketable("buy", "WIF", ask * 1.01));
  const { farm, filled } = placeLimit(live(), { side: "buy", asset: "WIF", quote: "USDC", price: ask * 1.01, amount: 500 });
  assert.equal(filled, true);
  assert.equal(openOrders(farm).length, 0);
  assert.ok(spotBalanceUnits(farm, "WIF") > 0);
});

test("a Degen DTF can take SOL deposits; wallet balances move in SOL while positions stay in USD", async () => {
  const { applyDeposit, applyWithdraw, depositError, emptyPortfolio, toUnits, unitPrice, creditBalance } = await import("../src/domain/dtf-portfolio");
  const f = live();
  assert.equal(validateStrategy(t, { ...f.values, asset: "SOL" }, [], "Solana").asset, undefined);
  const sol = unitPrice("SOL");
  assert.ok(sol > 1);
  assert.equal(unitPrice("USDC"), 1);
  const dtf = { id: "d", baseAsset: "SOL", apy7d: 0 };
  const start = emptyPortfolio();
  // 2 SOL in: position worth 2 × price in USD, wallet down 2 SOL.
  const dep = applyDeposit(start, dtf, 2 * sol, Date.now(), { nav: 1 });
  assert.ok(Math.abs(dep.balances.SOL - (start.balances.SOL - 2)) < 1e-6);
  assert.ok(Math.abs(dep.positions.d.value - 2 * sol) < 0.01);
  // Minimums and balances are checked in SOL.
  assert.equal(depositError(0.01, { balance: 40, asset: "SOL", min: 0.1 }), "Minimum 0.1 SOL");
  assert.equal(depositError(50, { balance: 40, asset: "SOL" }), "Insufficient SOL balance");
  // Paying out USD credits the wallet in SOL.
  assert.ok(Math.abs(creditBalance(start, "SOL", sol).balances.SOL - (start.balances.SOL + 1)) < 1e-6);
  const out = applyWithdraw(dep, dtf, sol, Date.now(), { nav: 1 });
  assert.ok(Math.abs(out.balances.SOL - dep.balances.SOL - toUnits(sol, "SOL")) < 1e-4);
});

test("a SOL-based Degen DTF trades with prices quoted in SOL", () => {
  const f = { ...live(), values: { ...live().values, asset: "SOL" } };
  const book = orderBook("WIF", 8, "SOL")!;
  assert.ok(book.mid < 1); // WIF costs a fraction of a SOL
  const next = placeMarket(f, "buy", "WIF", "SOL", 1);
  assert.ok(spotBalanceUnits(next, "WIF") > 0);
  assert.ok(!swapTokens(f).filter((x) => x !== "SOL").includes("SOL"));
});

test("Degen venues: Orca, Raydium, Meteora and pump.fun; tokens follow the picked venues", async () => {
  const { DEGEN_VENUES, degenTokensFor, degenVenues } = await import("../src/domain/strategy");
  assert.deepEqual(DEGEN_VENUES.map((v) => v.name), ["Orca", "Raydium", "Meteora", "pump.fun"]);
  assert.deepEqual(DEGEN_VENUES.find((v) => v.id === "pumpfun")!.pools, ["Pump.fun", "Pump.fun Amm"]);
  const all = degenTokensFor(live().values);
  const pumpOnly = degenTokensFor({ protocols: "pump.fun" });
  assert.ok(pumpOnly.includes("GOAT") && !pumpOnly.includes("ORCA"));
  assert.ok(all.length > pumpOnly.length);
  // Older DTFs saved with "Jupiter" trade on every venue.
  assert.equal(degenVenues({ protocol: "Jupiter" }).length, 4);
  assert.ok(swapTokens({ ...live(), values: { ...live().values, protocols: "pump.fun" } }).includes("MOODENG"));
});
