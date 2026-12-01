import { test } from "node:test";
import assert from "node:assert/strict";
import { tradeStart } from "../src/domain/swap";
import { farmSwapHref } from "../src/domain/routes";

const markets = ["ETH", "ARB"];
test("tradeStart opens Buy/Sell on market tokens and Swap for stablecoins", () => {
  assert.deepEqual(tradeStart("USDC", markets, "buy", "ARB"), { side: "buy", asset: "ARB" });
  assert.deepEqual(tradeStart("USDC", markets, "sell", "ETH"), { side: "sell", asset: "ETH" });
  assert.deepEqual(tradeStart("USDC", markets, "buy", "USDT"), { side: "swap", from: "USDC", to: "USDT" });
  assert.deepEqual(tradeStart("USDC", markets, "sell", "USDT"), { side: "swap", from: "USDT", to: "USDC" });
  assert.deepEqual(tradeStart("USDC", markets, "swap", null), { side: "swap" });
  assert.equal(tradeStart("USDC", markets, "nope", "ETH"), null);
});
test("farmSwapHref encodes side and asset", () => {
  assert.equal(farmSwapHref("demo-2"), "/app/swap/?farm=demo-2");
  assert.equal(farmSwapHref("demo-2", { side: "sell", asset: "ARB" }), "/app/swap/?farm=demo-2&side=sell&asset=ARB");
});
