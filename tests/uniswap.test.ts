import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ADDRESS_THIS,
  SELECTORS,
  SWAP_CHAINS,
  buildSwap,
  chainFor,
  decodeWord,
  encodeMulticall,
  encodeQuote,
  formatUnits,
  minOut,
  parseUnits,
  tokenOn,
} from "../src/domain/uniswap";
import { parseHistory, upsertRecord, HISTORY_LIMIT, type SwapRecord } from "../src/domain/swap-history";

const base = SWAP_CHAINS.find((c) => c.id === 8453)!;
const T = (s: string) => tokenOn(base, s)!;

test("chainFor reads hex ids, decimal ids and names", () => {
  assert.equal(chainFor("0x2105")?.name, "Base");
  assert.equal(chainFor("42161")?.name, "Arbitrum");
  assert.equal(chainFor("Ethereum")?.id, 1);
  assert.equal(chainFor("0x89"), undefined);
  assert.equal(chainFor(""), undefined);
});

test("parseUnits and formatUnits round-trip and reject bad input", () => {
  assert.equal(parseUnits("1.5", 6), 1_500_000n);
  assert.equal(parseUnits(".25", 18), 250_000_000_000_000_000n);
  assert.equal(parseUnits("0", 6), null);
  assert.equal(parseUnits("1.1234567", 6), null);
  assert.equal(parseUnits("abc", 6), null);
  assert.equal(formatUnits(1_500_000n, 6), "1.5");
  assert.equal(formatUnits(1_234_567_890_000n, 6), "1,234,567.89");
  assert.equal(formatUnits(1n, 18, 6), "0.000001");
});

test("minOut applies slippage in basis points", () => {
  assert.equal(minOut(10_000n, 50), 9_950n);
  assert.equal(minOut(10_000n, 0), 10_000n);
});

test("quote calldata is selector plus five words", () => {
  const data = encodeQuote(T("WETH").address, T("USDC").address, 10n ** 18n, 500);
  assert.ok(data.startsWith(SELECTORS.quoteExactInputSingle));
  assert.equal(data.length, 10 + 64 * 5);
  assert.equal(decodeWord("0x" + data.slice(10), 3), 500n);
});

test("multicall encodes a dynamic bytes array", () => {
  const data = encodeMulticall(7n, ["0xaabbccdd", "0x11"]);
  const body = "0x" + data.slice(10);
  assert.equal(decodeWord(body, 0), 7n); // deadline
  assert.equal(decodeWord(body, 1), 64n); // offset to array
  assert.equal(decodeWord(body, 2), 2n); // length
  assert.equal(decodeWord(body, 3), 64n); // first element offset
  assert.equal(decodeWord(body, 4), 128n); // second element offset (32 len + 32 data)
  assert.equal(decodeWord(body, 5), 4n);
  assert.ok(body.slice(2 + 64 * 6).startsWith("aabbccdd"));
});

test("buildSwap: ETH in sends value; ETH out routes to the router then unwraps", () => {
  const args = { amountIn: 10n ** 17n, amountOutMin: 1n, fee: 500, recipient: "0x00000000000000000000000000000000000000aa", deadline: 1n };
  const ethIn = buildSwap(base, { ...args, from: T("ETH"), to: T("USDC") });
  assert.equal(ethIn.to, base.router);
  assert.equal(ethIn.value, args.amountIn);
  assert.ok(ethIn.data.includes(SELECTORS.exactInputSingle.slice(2)));
  assert.ok(ethIn.data.includes(base.weth.slice(2).toLowerCase()));

  const ethOut = buildSwap(base, { ...args, from: T("USDC"), to: T("ETH") });
  assert.equal(ethOut.value, 0n);
  assert.ok(ethOut.data.includes(ADDRESS_THIS.slice(2)));
  assert.ok(ethOut.data.includes(SELECTORS.unwrapWETH9.slice(2)));
});

test("buildSwap: ETH ↔ WETH uses the WETH contract directly", () => {
  const args = { amountIn: 5n, amountOutMin: 5n, fee: 0, recipient: "0x00000000000000000000000000000000000000aa", deadline: 1n };
  const wrap = buildSwap(base, { ...args, from: T("ETH"), to: T("WETH") });
  assert.deepEqual([wrap.to, wrap.data, wrap.value], [base.weth, SELECTORS.deposit, 5n]);
  const unwrap = buildSwap(base, { ...args, from: T("WETH"), to: T("ETH") });
  assert.ok(unwrap.data.startsWith(SELECTORS.withdraw));
  assert.equal(unwrap.value, 0n);
});

test("swap history: parses safely, upserts by id, caps length", () => {
  assert.deepEqual(parseHistory("not json"), []);
  assert.deepEqual(parseHistory(JSON.stringify([{ id: 1 }])), []);
  const rec = (id: string, at: string, status: SwapRecord["status"] = "pending"): SwapRecord => ({ id, at, chainId: 1, chain: "Ethereum", from: "ETH", to: "USDC", amountIn: "1", amountOut: "1", status });
  let list = upsertRecord([], rec("a", "2026-01-01T00:00:00Z"));
  list = upsertRecord(list, rec("b", "2026-01-02T00:00:00Z"));
  list = upsertRecord(list, rec("a", "2026-01-01T00:00:00Z", "confirmed"));
  assert.deepEqual(list.map((r) => [r.id, r.status]), [["b", "pending"], ["a", "confirmed"]]);
  for (let i = 0; i < HISTORY_LIMIT + 5; i++) list = upsertRecord(list, rec(`x${i}`, new Date(Date.UTC(2026, 1, 1, 0, i)).toISOString()));
  assert.equal(list.length, HISTORY_LIMIT);
});
