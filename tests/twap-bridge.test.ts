import assert from "node:assert/strict";
import test from "node:test";
import { advanceTwap, cancelTwap, impactOf, nextFillAt, partsDue, twapError, twapPlan, twapQuotes, type TwapOrder } from "../src/domain/twap";
import { bridgeQuotes, bridgeStatus, fastestId, recipientError, sameAsset, bridgeChain, type BridgeTransfer } from "../src/domain/bridge";

const H = 3_600_000;

test("a TWAP plan splits the amount and the time evenly", () => {
  assert.deepEqual(twapPlan(1000, 10, 10 * H), { perPart: 100, intervalMs: H });
  assert.match(twapError(5000, 1) ?? "", /2 to 48/);
  assert.match(twapError(50, 10) ?? "", /at least \$10/);
  assert.equal(twapError(5000, 10), null);
});

test("TWAP quotes are best first and split impact beats one big swap", () => {
  const q = twapQuotes({ from: "USDC", to: "ETH", amountIn: 500_000, parts: 20, durationMs: 24 * H, chainId: 8453, priceIn: 1, priceOut: 3826.4 });
  assert.equal(q.length, 2);
  assert.ok(q[0].best);
  assert.ok(q.every((r) => r.kind === "twap" && r.etaSec === 24 * 3600));
  assert.ok(q[0].priceImpact! < impactOf(500_000));
  assert.equal(twapQuotes({ from: "USDC", to: "USDC", amountIn: 1, parts: 2, durationMs: H, chainId: 1, priceIn: 1, priceOut: 1 }).length, 0);
});

const order = (over: Partial<TwapOrder> = {}): TwapOrder => ({
  id: "t1", chainId: 8453, from: "USDC", to: "ETH", amountIn: 1000, parts: 4, intervalMs: H, createdAt: new Date(0).toISOString(),
  provider: "cow", providerName: "CoW Protocol", feePct: 0, filledParts: 0, received: 0, status: "active", ...over,
});

test("TWAP parts fill on schedule, the first one right away", () => {
  const o = order();
  assert.equal(partsDue(o, 0), 1);
  assert.equal(partsDue(o, 2.5 * H), 3);
  assert.equal(partsDue(o, 99 * H), 4);
  const a = advanceTwap(o, 1.5 * H, 0.001, 1);
  assert.equal(a.order.filledParts, 2);
  assert.ok(Math.abs(a.credited - 0.5) < 0.001);
  assert.equal(nextFillAt(a.order), 2 * H);
  const done = advanceTwap(a.order, 10 * H, 0.001, 1);
  assert.equal(done.order.status, "completed");
  assert.equal(nextFillAt(done.order), null);
  assert.equal(advanceTwap(o, H, null, 1).credited, 0);
});

test("cancelling a TWAP refunds the unfilled parts", () => {
  const { order: c, refund } = cancelTwap(order({ filledParts: 1 }));
  assert.equal(c.status, "cancelled");
  assert.equal(refund, 750);
  assert.throws(() => cancelTwap(c), /already finished/);
});

test("bridge quotes only use providers that support the route", () => {
  const usdc = bridgeQuotes({ fromChainId: 1, toChainId: 8453, fromToken: "USDC", toToken: "USDC", amountIn: 1000 });
  assert.ok(usdc.some((q) => q.id === "cctp"));
  assert.ok(usdc[0].best);
  assert.ok(usdc.every((q) => q.amountOut < 1000 && q.etaSec! > 0));
  const eth = bridgeQuotes({ fromChainId: 42161, toChainId: 8453, fromToken: "ETH", toToken: "ETH", amountIn: 1 });
  assert.ok(!eth.some((q) => q.id === "cctp"));
  const toSol = bridgeQuotes({ fromChainId: 8453, toChainId: 792703809, fromToken: "USDC", toToken: "SOL", amountIn: 500 });
  assert.ok(toSol.length > 0 && toSol.every((q) => !["across", "stargate", "cctp"].includes(q.id)));
  assert.equal(bridgeQuotes({ fromChainId: 8453, toChainId: 8453, fromToken: "ETH", toToken: "ETH", amountIn: 1 }).length, 0);
  assert.equal(bridgeQuotes({ fromChainId: 8453, toChainId: 1, fromToken: "ARB", toToken: "ETH", amountIn: 1 }).length, 0);
  assert.equal(fastestId(eth), eth.reduce((f, q) => (q.etaSec! < f.etaSec! ? q : f)).id);
  assert.ok(sameAsset("WETH", "ETH") && sameAsset("cbBTC", "WBTC") && !sameAsset("ETH", "USDC"));
});

test("bridge recipients are checked against the destination network", () => {
  const base = bridgeChain(8453)!;
  const sol = bridgeChain(792703809)!;
  assert.equal(recipientError(base, "0x7a3F9c21B4e8D05a6C1f2E9b8D3c4A5e6F7b8C9d"), null);
  assert.match(recipientError(base, "0x123") ?? "", /EVM address/);
  assert.equal(recipientError(sol, "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM"), null);
  assert.match(recipientError(sol, "0x7a3F9c21B4e8D05a6C1f2E9b8D3c4A5e6F7b8C9d") ?? "", /Solana/);
});

test("a bridge transfer goes sent → bridging → received", () => {
  const t = { createdAt: new Date(0).toISOString(), doneAt: new Date(12_000).toISOString() } as BridgeTransfer;
  assert.equal(bridgeStatus(t, 1000), "sent");
  assert.equal(bridgeStatus(t, 6000), "bridging");
  assert.equal(bridgeStatus(t, 12_000), "received");
});
