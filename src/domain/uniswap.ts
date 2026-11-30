/**
 * Uniswap v3 swaps from the user's own wallet: SwapRouter02 for execution and QuoterV2 for quotes.
 * No web3 library: calls are ABI-encoded here and sent through the connected EIP-1193 wallet.
 *
 * Contracts: https://docs.uniswap.org/contracts/v3/reference/deployments
 */

export type SwapToken = { symbol: string; name: string; address: string; decimals: number; native?: boolean };
export type SwapChain = {
  id: number;
  hex: string;
  name: string;
  explorer: string;
  router: string;
  quoter: string;
  weth: string;
  tokens: SwapToken[];
};

const NATIVE = "0x0000000000000000000000000000000000000000";
/** SwapRouter02 sentinel: keep output in the router so it can be unwrapped in the same call. */
export const ADDRESS_THIS = "0x0000000000000000000000000000000000000002";
/** Fee tiers tried for every quote, in hundredths of a basis point. */
export const FEE_TIERS = [100, 500, 3000, 10000] as const;
export const SLIPPAGE_BPS = [10, 50, 100] as const;

const eth = (weth: string): SwapToken[] => [
  { symbol: "ETH", name: "Ether", address: NATIVE, decimals: 18, native: true },
  { symbol: "WETH", name: "Wrapped Ether", address: weth, decimals: 18 },
];

export const SWAP_CHAINS: SwapChain[] = [
  {
    id: 1,
    hex: "0x1",
    name: "Ethereum",
    explorer: "https://etherscan.io",
    router: "0x68b3465833fb72A70ecDF485E0e4C7bD8665Fc45",
    quoter: "0x61fFE014bA17989E743c5F6cB21bF9697530B21e",
    weth: "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2",
    tokens: [
      ...eth("0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2"),
      { symbol: "USDC", name: "USD Coin", address: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48", decimals: 6 },
      { symbol: "USDT", name: "Tether USD", address: "0xdAC17F958D2ee523a2206206994597C13D831ec7", decimals: 6 },
      { symbol: "WBTC", name: "Wrapped Bitcoin", address: "0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599", decimals: 8 },
      { symbol: "LINK", name: "Chainlink", address: "0x514910771AF9Ca656af840dff83E8264EcF986CA", decimals: 18 },
    ],
  },
  {
    id: 42161,
    hex: "0xa4b1",
    name: "Arbitrum",
    explorer: "https://arbiscan.io",
    router: "0x68b3465833fb72A70ecDF485E0e4C7bD8665Fc45",
    quoter: "0x61fFE014bA17989E743c5F6cB21bF9697530B21e",
    weth: "0x82aF49447D8a07e3bd95BD0d56f35241523fBab1",
    tokens: [
      ...eth("0x82aF49447D8a07e3bd95BD0d56f35241523fBab1"),
      { symbol: "USDC", name: "USD Coin", address: "0xaf88d065e77c8cC2239327C5EDb3A432268e5831", decimals: 6 },
      { symbol: "USDT", name: "Tether USD", address: "0xFd086bC7CD5C481DCC9C85ebE478A1C0b69FCbb9", decimals: 6 },
      { symbol: "WBTC", name: "Wrapped Bitcoin", address: "0x2f2a2543B76A4166549F7aaB2e75Bef0aefC5B0f", decimals: 8 },
      { symbol: "ARB", name: "Arbitrum", address: "0x912CE59144191C1204E64559FE8253a0e49E6548", decimals: 18 },
      { symbol: "LINK", name: "Chainlink", address: "0xf97f4df75117a78c1A5a0DBb814Af92458539FB4", decimals: 18 },
    ],
  },
  {
    id: 8453,
    hex: "0x2105",
    name: "Base",
    explorer: "https://basescan.org",
    router: "0x2626664c2603336E57B271c5C0b26F421741e481",
    quoter: "0x3d4e44Eb1374240CE5F1B871ab261CD16335B76a",
    weth: "0x4200000000000000000000000000000000000006",
    tokens: [
      ...eth("0x4200000000000000000000000000000000000006"),
      { symbol: "USDC", name: "USD Coin", address: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", decimals: 6 },
      { symbol: "cbBTC", name: "Coinbase Wrapped BTC", address: "0xcbB7C0000aB88B473b1f5aFd9ef808440eed33Bf", decimals: 8 },
    ],
  },
];

/** The swap chain for a wallet chain id ("0x2105", "8453") or name ("Base"). */
export function chainFor(walletChain: string): SwapChain | undefined {
  const raw = walletChain.trim().toLowerCase();
  if (!raw) return undefined;
  const id = raw.startsWith("0x") ? parseInt(raw, 16) : /^\d+$/.test(raw) ? Number(raw) : NaN;
  return SWAP_CHAINS.find((c) => c.id === id || c.name.toLowerCase() === raw);
}
export const tokenOn = (chain: SwapChain, symbol: string) => chain.tokens.find((t) => t.symbol === symbol);
/** The address the router trades for a token (native ETH trades as WETH). */
export const routedAddress = (chain: SwapChain, t: SwapToken) => (t.native ? chain.weth : t.address);
/** ETH ↔ WETH is a wrap, not a pool trade. */
export const isWrapPair = (a: SwapToken, b: SwapToken) => (a.native && b.symbol === "WETH") || (b.native && a.symbol === "WETH");

/* ------------------------------- amounts ------------------------------- */

/** "1.5" with 6 decimals → 1500000n. Returns null for invalid or zero input. */
export function parseUnits(value: string, decimals: number): bigint | null {
  const v = value.trim();
  if (!/^\d*\.?\d*$/.test(v) || v === "" || v === ".") return null;
  const [whole = "", frac = ""] = v.split(".");
  if (frac.length > decimals) return null;
  const n = BigInt((whole || "0") + frac.padEnd(decimals, "0"));
  return n > 0n ? n : null;
}
/** 1500000n with 6 decimals → "1.5". Trims to `maxFraction` digits. */
export function formatUnits(value: bigint, decimals: number, maxFraction = 6): string {
  const neg = value < 0n;
  const abs = neg ? -value : value;
  const base = 10n ** BigInt(decimals);
  const whole = abs / base;
  let frac = (abs % base).toString().padStart(decimals, "0").slice(0, maxFraction).replace(/0+$/, "");
  if (!frac && whole === 0n && abs > 0n) frac = "0".repeat(Math.max(0, maxFraction - 1)) + "1";
  const w = whole.toLocaleString("en-US");
  return `${neg ? "-" : ""}${w}${frac ? `.${frac}` : ""}`;
}
/** Minimum out after slippage, in basis points. */
export const minOut = (amountOut: bigint, slippageBps: number) => (amountOut * BigInt(10_000 - slippageBps)) / 10_000n;

/* ------------------------------ ABI encoding ----------------------------- */

const word = (n: bigint) => n.toString(16).padStart(64, "0");
const addr = (a: string) => a.toLowerCase().replace(/^0x/, "").padStart(64, "0");
const strip = (hex: string) => hex.replace(/^0x/, "");

export const SELECTORS = {
  balanceOf: "0x70a08231",
  allowance: "0xdd62ed3e",
  approve: "0x095ea7b3",
  /** QuoterV2.quoteExactInputSingle((address,address,uint256,uint24,uint160)) */
  quoteExactInputSingle: "0xc6a5026a",
  /** SwapRouter02.exactInputSingle((address,address,uint24,address,uint256,uint256,uint160)) */
  exactInputSingle: "0x04e45aaf",
  /** SwapRouter02.multicall(uint256 deadline, bytes[] data) */
  multicall: "0x5ae401dc",
  /** SwapRouter02.unwrapWETH9(uint256 amountMinimum, address recipient) */
  unwrapWETH9: "0x49404b7c",
  /** WETH9 */
  deposit: "0xd0e30db0",
  withdraw: "0x2e1a7d4d",
} as const;

export const encodeBalanceOf = (owner: string) => SELECTORS.balanceOf + addr(owner);
export const encodeAllowance = (owner: string, spender: string) => SELECTORS.allowance + addr(owner) + addr(spender);
export const encodeApprove = (spender: string, amount: bigint) => SELECTORS.approve + addr(spender) + word(amount);
export const encodeQuote = (tokenIn: string, tokenOut: string, amountIn: bigint, fee: number) =>
  SELECTORS.quoteExactInputSingle + addr(tokenIn) + addr(tokenOut) + word(amountIn) + word(BigInt(fee)) + word(0n);
export const encodeExactInputSingle = (p: { tokenIn: string; tokenOut: string; fee: number; recipient: string; amountIn: bigint; amountOutMinimum: bigint }) =>
  SELECTORS.exactInputSingle + addr(p.tokenIn) + addr(p.tokenOut) + word(BigInt(p.fee)) + addr(p.recipient) + word(p.amountIn) + word(p.amountOutMinimum) + word(0n);
export const encodeUnwrapWETH9 = (amountMinimum: bigint, recipient: string) => SELECTORS.unwrapWETH9 + word(amountMinimum) + addr(recipient);
export const encodeWithdraw = (amount: bigint) => SELECTORS.withdraw + word(amount);

/** multicall(uint256 deadline, bytes[] data), standard ABI encoding for a dynamic bytes array. */
export function encodeMulticall(deadline: bigint, calls: string[]): string {
  const bodies = calls.map((c) => {
    const hex = strip(c);
    const len = hex.length / 2;
    return word(BigInt(len)) + hex.padEnd(Math.ceil(hex.length / 64) * 64, "0");
  });
  let offset = calls.length * 32;
  const offsets = bodies.map((b) => {
    const o = word(BigInt(offset));
    offset += b.length / 2;
    return o;
  });
  return SELECTORS.multicall + word(deadline) + word(64n) + word(BigInt(calls.length)) + offsets.join("") + bodies.join("");
}

/** Reads the n-th 32-byte word of a return value. */
export function decodeWord(hex: string, index = 0): bigint {
  const h = strip(hex);
  const w = h.slice(index * 64, index * 64 + 64);
  return w ? BigInt(`0x${w}`) : 0n;
}

/* ------------------------------ swap plan ------------------------------ */

export type SwapPlan = { to: string; data: string; value: bigint };

/**
 * The transaction for a quoted swap.
 * - ETH → WETH / WETH → ETH: WETH9 deposit / withdraw.
 * - ETH in: exactInputSingle with msg.value (the router wraps it).
 * - ETH out: multicall(exactInputSingle to the router, unwrapWETH9 to the wallet).
 */
export function buildSwap(chain: SwapChain, p: { from: SwapToken; to: SwapToken; amountIn: bigint; amountOutMin: bigint; fee: number; recipient: string; deadline: bigint }): SwapPlan {
  if (isWrapPair(p.from, p.to))
    return p.from.native
      ? { to: chain.weth, data: SELECTORS.deposit, value: p.amountIn }
      : { to: chain.weth, data: encodeWithdraw(p.amountIn), value: 0n };
  const tokenIn = routedAddress(chain, p.from);
  const tokenOut = routedAddress(chain, p.to);
  const value = p.from.native ? p.amountIn : 0n;
  const swap = encodeExactInputSingle({ tokenIn, tokenOut, fee: p.fee, recipient: p.to.native ? ADDRESS_THIS : p.recipient, amountIn: p.amountIn, amountOutMinimum: p.amountOutMin });
  const calls = p.to.native ? [swap, encodeUnwrapWETH9(p.amountOutMin, p.recipient)] : [swap];
  return { to: chain.router, data: encodeMulticall(p.deadline, calls), value };
}

export const toHex = (n: bigint) => `0x${n.toString(16)}`;
export const txUrl = (chain: SwapChain, hash: string) => `${chain.explorer}/tx/${hash}`;
