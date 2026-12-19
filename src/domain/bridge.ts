import { markBest, type RouteQuote } from "./route-quotes";
import { tokenPrice } from "./trading";

/**
 * Cross-chain transfers from the user's wallet: move a token to another network, optionally arriving as a different
 * token. Preview: provider quotes are estimates from reference prices and typical fees and times; transfers are
 * simulated and nothing is sent.
 */

export type BridgeChain = { id: number; name: string; kind: "evm" | "solana"; tokens: string[]; gasUsd: number };
export const BRIDGE_CHAINS: BridgeChain[] = [
  { id: 1, name: "Ethereum", kind: "evm", tokens: ["ETH", "USDC", "USDT", "WBTC"], gasUsd: 1.4 },
  { id: 42161, name: "Arbitrum", kind: "evm", tokens: ["ETH", "USDC", "USDT", "WBTC", "ARB"], gasUsd: 0.03 },
  { id: 8453, name: "Base", kind: "evm", tokens: ["ETH", "USDC", "cbBTC"], gasUsd: 0.02 },
  { id: 10, name: "Optimism", kind: "evm", tokens: ["ETH", "USDC", "USDT", "OP"], gasUsd: 0.02 },
  { id: 137, name: "Polygon", kind: "evm", tokens: ["USDC", "USDT", "WETH"], gasUsd: 0.01 },
  { id: 56, name: "BNB Chain", kind: "evm", tokens: ["USDC", "USDT", "ETH"], gasUsd: 0.05 },
  { id: 792703809, name: "Solana", kind: "solana", tokens: ["USDC", "SOL"], gasUsd: 0.002 },
];
export const bridgeChain = (id: number) => BRIDGE_CHAINS.find((c) => c.id === id);

/** Reference price, mapping wrapped tokens to their underlying. */
export function bridgePrice(symbol: string) {
  const s = symbol.toUpperCase();
  return tokenPrice(s === "WETH" ? "ETH" : s === "CBBTC" || s === "WBTC" ? "BTC" : s);
}

/** Same asset on both sides, so no swap is needed (ETH and WETH, and the BTC wrappers, count as the same). */
export function sameAsset(a: string, b: string) {
  const norm = (s: string) => (s === "WETH" ? "ETH" : s === "cbBTC" || s === "WBTC" ? "BTC" : s);
  return norm(a) === norm(b);
}

type Provider = { id: string; name: string; fee: number; fixedUsd: number; etaSec: (from: BridgeChain, to: BridgeChain) => number; supports: (o: Q) => boolean; tags: string[] };
type Q = { from: BridgeChain; to: BridgeChain; fromToken: string; toToken: string };

const STABLE_OR_ETH = ["USDC", "USDT", "ETH", "WETH"];
const PROVIDERS: Provider[] = [
  {
    id: "across", name: "Across", fee: 0.0004, fixedUsd: 0.2, tags: ["Intent based"],
    etaSec: (f) => (f.id === 1 ? 25 : 8),
    supports: (o) => o.from.kind === "evm" && o.to.kind === "evm",
  },
  {
    id: "relay", name: "Relay", fee: 0.0005, fixedUsd: 0.1, tags: ["Any token"],
    etaSec: () => 6,
    supports: () => true,
  },
  {
    id: "stargate", name: "Stargate", fee: 0.0006, fixedUsd: 0.4, tags: ["Deep liquidity"],
    etaSec: (f, t) => (f.id === 1 || t.id === 1 ? 180 : 75),
    supports: (o) => o.from.kind === "evm" && o.to.kind === "evm" && sameAsset(o.fromToken, o.toToken) && STABLE_OR_ETH.includes(o.fromToken),
  },
  {
    id: "debridge", name: "deBridge", fee: 0.0004, fixedUsd: 1, tags: ["Any token"],
    etaSec: () => 20,
    supports: () => true,
  },
  {
    id: "cctp", name: "Circle CCTP", fee: 0, fixedUsd: 0, tags: ["Native USDC", "No bridge fee"],
    etaSec: (f) => (f.id === 1 ? 1080 : 30),
    supports: (o) => o.fromToken === "USDC" && o.toToken === "USDC",
  },
  {
    id: "lifi", name: "LI.FI", fee: 0.0025, fixedUsd: 0.1, tags: ["Aggregator"],
    etaSec: () => 45,
    supports: () => true,
  },
];

/** Every provider's estimate for sending `amountIn` of `fromToken` on `fromChainId` to `toToken` on `toChainId`. Best first. */
export function bridgeQuotes(o: { fromChainId: number; toChainId: number; fromToken: string; toToken: string; amountIn: number }): RouteQuote[] {
  const from = bridgeChain(o.fromChainId);
  const to = bridgeChain(o.toChainId);
  const pIn = bridgePrice(o.fromToken);
  const pOut = bridgePrice(o.toToken);
  if (!from || !to || from.id === to.id || !pIn || !pOut || !(o.amountIn > 0)) return [];
  if (!from.tokens.includes(o.fromToken) || !to.tokens.includes(o.toToken)) return [];
  const q: Q = { from, to, fromToken: o.fromToken, toToken: o.toToken };
  const swap = !sameAsset(o.fromToken, o.toToken);
  const usdIn = o.amountIn * pIn;
  return markBest(
    PROVIDERS.filter((p) => p.supports(q)).map((p): RouteQuote => {
      // A token change adds a swap on the way, with its own fee.
      const fee = p.fee + (swap ? 0.001 : 0);
      const feeUsd = usdIn * fee + p.fixedUsd + to.gasUsd;
      const usdOut = Math.max(0, usdIn - feeUsd);
      const path = swap ? [`${o.fromToken} · ${from.name}`, `${o.toToken} · ${to.name}`] : [from.name, to.name];
      return {
        id: p.id,
        name: p.name,
        kind: p.id === "lifi" ? "aggregator" : "bridge",
        amountOut: usdOut / pOut,
        usdOut,
        feeUsd,
        feePct: usdIn > 0 ? (feeUsd / usdIn) * 100 : 0,
        networkFeeUsd: from.gasUsd,
        priceImpact: null,
        legs: [{ venue: p.name, pool: swap ? `Bridge and swap · ${from.name} → ${to.name}` : `${from.name} → ${to.name}`, pct: 100, path }],
        best: false,
        etaSec: p.etaSec(from, to),
        tags: p.tags,
      };
    }),
  );
}

/** Quickest quote's id, for the "Fastest" tag. */
export function fastestId(quotes: RouteQuote[]) {
  return quotes.reduce<RouteQuote | null>((f, q) => (q.etaSec !== undefined && (!f || q.etaSec < (f.etaSec ?? Infinity)) ? q : f), null)?.id ?? null;
}

export const isEvmAddress = (a: string) => /^0x[0-9a-fA-F]{40}$/.test(a.trim());
/** Base58, 32–44 characters: the shape of a Solana address. */
export const isSolanaAddress = (a: string) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(a.trim());
export function recipientError(chain: BridgeChain, address: string): string | null {
  const a = address.trim();
  if (!a) return chain.kind === "solana" ? "Enter the Solana address that should receive the tokens." : "Enter the address that should receive the tokens.";
  if (chain.kind === "solana" ? !isSolanaAddress(a) : !isEvmAddress(a))
    return chain.kind === "solana" ? "That isn't a Solana address. Check it and try again." : "That isn't an EVM address (0x followed by 40 characters).";
  return null;
}

export type BridgeStatus = "sent" | "bridging" | "received";
export type BridgeTransfer = {
  id: string;
  fromChainId: number;
  toChainId: number;
  fromToken: string;
  toToken: string;
  amountIn: number;
  amountOut: number;
  provider: string;
  providerName: string;
  recipient: string;
  createdAt: string;
  /** Simulated completion time (preview): the estimate, capped so it's watchable. */
  doneAt: string;
  credited?: boolean;
};

/** Where a transfer is by `now`: sent on the source network, in flight, or received. */
export function bridgeStatus(t: BridgeTransfer, now: number): BridgeStatus {
  const start = Date.parse(t.createdAt);
  const done = Date.parse(t.doneAt);
  if (now >= done) return "received";
  return now - start < Math.min(3000, (done - start) / 3) ? "sent" : "bridging";
}

/** Preview transfers finish within this long, whatever the provider's estimate. */
export const PREVIEW_BRIDGE_MAX_MS = 20_000;
