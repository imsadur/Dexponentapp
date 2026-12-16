import { hasFeature, type Farm } from "./strategy";

export type PerpetualMarket = {
  base: string;
  quote: "USDC" | "USDT";
  price: number;
  change: number;
  funding: number;
  openInterest: string;
  volume: string;
  group: "Major" | "Alt";
  maxLeverage: number;
  quantityPrecision: number;
  minQuantity: number;
};

export const perpetualMarkets: PerpetualMarket[] = [
  { base: "BTC", quote: "USDC", price: 116420, change: 1.36, funding: 0.0081, openInterest: "$2.74B", volume: "$1.12B", group: "Major", maxLeverage: 10, quantityPrecision: 5, minQuantity: 0.0001 },
  { base: "ETH", quote: "USDC", price: 3826.4, change: 2.84, funding: 0.0108, openInterest: "$1.28B", volume: "$684.2M", group: "Major", maxLeverage: 10, quantityPrecision: 4, minQuantity: 0.001 },
  { base: "SOL", quote: "USDC", price: 249.83, change: -0.72, funding: 0.0124, openInterest: "$486.7M", volume: "$312.4M", group: "Major", maxLeverage: 10, quantityPrecision: 2, minQuantity: 0.01 },
  { base: "ARB", quote: "USDC", price: 1.17, change: 4.18, funding: 0.0064, openInterest: "$186.3M", volume: "$92.8M", group: "Alt", maxLeverage: 7, quantityPrecision: 1, minQuantity: 1 },
  { base: "OP", quote: "USDC", price: 2.84, change: -1.42, funding: -0.0031, openInterest: "$142.8M", volume: "$74.1M", group: "Alt", maxLeverage: 7, quantityPrecision: 1, minQuantity: 1 },
  { base: "AVAX", quote: "USDC", price: 48.62, change: 0.91, funding: 0.0048, openInterest: "$216.5M", volume: "$108.7M", group: "Alt", maxLeverage: 7, quantityPrecision: 2, minQuantity: 0.1 },
  { base: "LINK", quote: "USDC", price: 26.38, change: 3.12, funding: 0.0072, openInterest: "$204.7M", volume: "$126.4M", group: "Alt", maxLeverage: 7, quantityPrecision: 2, minQuantity: 0.1 },
  { base: "DOGE", quote: "USDC", price: 0.284, change: -2.06, funding: -0.0054, openInterest: "$328.1M", volume: "$198.6M", group: "Alt", maxLeverage: 5, quantityPrecision: 0, minQuantity: 10 },
  { base: "BTC", quote: "USDT", price: 116398, change: 1.31, funding: 0.008, openInterest: "$812.6M", volume: "$429.3M", group: "Major", maxLeverage: 10, quantityPrecision: 5, minQuantity: 0.0001 },
  { base: "ETH", quote: "USDT", price: 3825.7, change: 2.79, funding: 0.0105, openInterest: "$604.8M", volume: "$291.5M", group: "Major", maxLeverage: 10, quantityPrecision: 4, minQuantity: 0.001 },
];

export function roundOrderQuantity(value: number, precision: number) {
  if (!Number.isFinite(value) || value <= 0) return 0;
  const factor = 10 ** Math.max(0, precision);
  return Math.floor(value * factor + Number.EPSILON) / factor;
}

export function percentageToSize({ percentage, maxSize, precision }: { percentage: number; maxSize: number; precision: number }) {
  const safePercentage = Math.min(100, Math.max(0, Number.isFinite(percentage) ? percentage : 0));
  const safeMax = Number.isFinite(maxSize) ? Math.max(0, maxSize) : 0;
  return roundOrderQuantity(safeMax * safePercentage / 100, precision);
}

export function sizeToPercentage({ size, maxSize }: { size: number; maxSize: number }) {
  if (!Number.isFinite(size) || !Number.isFinite(maxSize) || maxSize <= 0) return 0;
  return Math.min(100, Math.max(0, size / maxSize * 100));
}

export function maximumOrderNotional({ availableMargin, leverage, feeRate = 0.00035 }: { availableMargin: number; leverage: number; feeRate?: number }) {
  if (!Number.isFinite(availableMargin) || !Number.isFinite(leverage) || availableMargin <= 0 || leverage <= 0) return 0;
  return availableMargin * leverage / (1 + leverage * Math.max(0, feeRate));
}

export const marketPair = (market: Pick<PerpetualMarket, "base" | "quote">) =>
  `${market.base}/${market.quote}`;

const STABLES = new Set(["USDC", "USDT", "DAI", "USDE", "PYUSD"]);
export const isStable = (symbol: string) => STABLES.has(symbol.toUpperCase());
/**
 * Reference prices for Solana tokens without a perp market here (Degen DTFs). Preview data, not live quotes:
 * [USD price, 24h change %].
 */
const SOLANA_REFERENCE: Record<string, [number, number]> = {
  JUP: [0.92, 3.4], BONK: [0.0000238, -6.8], WIF: [1.42, 9.1], POPCAT: [0.61, -4.2], PENGU: [0.031, 12.5],
  TRUMP: [9.8, -2.7], FARTCOIN: [0.94, 15.3], MEW: [0.0052, -8.9], BOME: [0.0031, 4.6], PNUT: [0.27, -11.4],
  RAY: [3.1, 2.2], JTO: [2.35, 1.1], PYTH: [0.16, -1.9], ORCA: [2.6, 0.8], RENDER: [4.9, 3.7], HNT: [3.4, -0.6], W: [0.11, 2.9],
  GOAT: [0.21, 6.2], MOODENG: [0.18, -5.1], CHILLGUY: [0.07, 8.4], FWOG: [0.09, -7.8], ZEREBRO: [0.05, 11.2], AI16Z: [0.32, -3.3],
  SPX: [1.24, 2.1], GIGA: [0.016, 5.5], MICHI: [0.03, -2.4], KMNO: [0.08, 1.3], DRIFT: [0.62, 0.9], TNSR: [0.21, -1.1],
  SAMO: [0.006, 1.8], SLERF: [0.12, -4.4], MOBILE: [0.0011, -2.2],
  // Base tokens without a perp market here (Rebalanced DTFs). Same caveat: reference data for the preview.
  AERO: [1.12, 2.6], UNI: [9.8, 1.4], AAVE: [285.4, 0.9], COMP: [58.4, -0.8], MORPHO: [2.05, 4.2], VIRTUAL: [1.62, -3.5], WELL: [0.042, 3.1],
  // Tokenized stocks (Index asset search). Reference data for the preview, not live quotes.
  NVDA: [182.4, 1.8], TSLA: [342.1, -2.3], AAPL: [231.6, 0.6], SPY: [612.3, 0.4], COIN: [318.5, 3.2],
};
/** Reference USD price for a token (stables at $1, wrapped BTC/ETH incl. cbBTC/cbETH at the underlying). Preview data. */
export function tokenPrice(symbol: string): number | null {
  if (isStable(symbol)) return 1;
  const key = symbol.toUpperCase();
  return findPerpetualMarket(`${key.replace(/^(W|CB)(?=BTC|ETH)/, "")}/USDC`)?.price ?? SOLANA_REFERENCE[key]?.[0] ?? null;
}
/** 24h change in percent for a token, from the same reference markets. */
export function tokenChange(symbol: string): number {
  if (isStable(symbol)) return 0;
  const key = symbol.toUpperCase();
  return findPerpetualMarket(`${key.replace(/^(W|CB)(?=BTC|ETH)/, "")}/USDC`)?.change ?? SOLANA_REFERENCE[key]?.[1] ?? 0;
}

export function findPerpetualMarket(pair: string) {
  return perpetualMarkets.find((market) => marketPair(market) === pair);
}

export function searchPerpetualMarkets(query: string, group: "All" | PerpetualMarket["group"] = "All") {
  const normalized = query.trim().toLowerCase();
  return perpetualMarkets.filter((market) => {
    const groupMatches = group === "All" || market.group === group;
    const textMatches = !normalized || `${market.base} ${market.quote} ${marketPair(market)}`.toLowerCase().includes(normalized);
    return groupMatches && textMatches;
  });
}

export type DemoOrder = {
  side: "Long" | "Short";
  type: "Market" | "Limit";
  size: number;
  leverage: number;
  price: number;
  market?: Pick<PerpetualMarket, "base" | "quote">;
  quantity?: number;
  reduceOnly?: boolean;
};

export type FilledOrder = {
  id: string;
  pair: string;
  side: "Long" | "Short";
  type: "Market" | "Limit";
  size: number;
  leverage: number;
  price: number;
  quote: string;
  fee: number;
  filledAt: string;
  base?: string;
  quantity?: number;
  reduceOnly?: boolean;
};

export function filledOrders(farm: Farm): FilledOrder[] {
  const raw = farm.values.demoFilledOrders;
  if (typeof raw !== "string" || !raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function perpetualPair(farm: Farm) {
  return `${String(farm.values.underlying || "ETH")}/${String(farm.values.quoteAsset || "USDC")}`;
}

export function placeDemoOrder(farm: Farm, order: DemoOrder): Farm {
  if (farm.type !== "PERPETUAL" && !(farm.type === "SUPER" && hasFeature(farm, "perps")))
    throw new Error("Perp trading is available only for Perpetual DTFs and Super DTFs with perps turned on.");
  if (farm.status !== "ACTIVE")
    throw new Error("Resume this DTF before placing a trade.");
  if (!Number.isFinite(order.size) || order.size <= 0)
    throw new Error("Enter a position size greater than zero.");
  if (!Number.isFinite(order.leverage) || order.leverage < 1 || order.leverage > 10)
    throw new Error("Choose leverage between 1× and 10×.");
  if (order.type === "Limit" && (!Number.isFinite(order.price) || order.price <= 0))
    throw new Error("Enter a valid limit price.");

  const base = order.market?.base || String(farm.values.underlying || "ETH");
  const quote = order.market?.quote || String(farm.values.quoteAsset || "USDC");
  const pair = `${base}/${quote}`;
  const filledAt = new Date().toISOString();
  const orderRecord: FilledOrder = {
    id: `demo-${Date.now()}-${filledOrders(farm).length + 1}`,
    pair,
    side: order.side,
    type: order.type,
    size: order.size,
    leverage: order.leverage,
    price: order.price,
    quote,
    fee: order.size * 0.00035,
    filledAt,
    base,
    quantity: order.quantity,
    reduceOnly: order.reduceOnly,
  };
  const existingPair = String(farm.values.demoTradePair || "");
  const existingNotional = Number(farm.values.demoTradeSize || 0);
  const existingQuantity = Number(farm.values.demoTradeQuantity || (existingNotional && Number(farm.values.demoEntryPrice) ? existingNotional / Number(farm.values.demoEntryPrice) : 0));
  if (order.reduceOnly && (existingPair !== pair || existingNotional <= 0))
    throw new Error(`No open ${pair} position is available to reduce.`);
  const orderQuantity = Number(order.quantity || order.size / order.price);
  if (order.reduceOnly && orderQuantity > existingQuantity + Number.EPSILON)
    throw new Error("Reduce-only size cannot exceed the open position.");
  const existingSide = String(farm.values.demoTradeSide || "");
  if (order.reduceOnly && ((existingSide === "Long" && order.side !== "Short") || (existingSide === "Short" && order.side !== "Long")))
    throw new Error(`A ${existingSide} position must be reduced with a ${existingSide === "Long" ? "Short" : "Long"} order.`);
  const remainingQuantity = order.reduceOnly ? Math.max(0, existingQuantity - orderQuantity) : orderQuantity;
  const remainingNotional = order.reduceOnly ? existingNotional * (existingQuantity ? remainingQuantity / existingQuantity : 0) : order.size;
  const nextSide = order.reduceOnly ? String(farm.values.demoTradeSide || order.side) : order.side;
  return {
    ...farm,
    values: {
      ...farm.values,
      demoTradePair: pair,
      demoTradeBase: base,
      demoTradeQuote: quote,
      demoTradeSide: nextSide,
      demoTradeType: order.type,
      demoTradeSize: remainingNotional,
      demoTradeQuantity: remainingQuantity,
      demoTradeLeverage: order.leverage,
      demoEntryPrice: order.price,
      demoFilledOrders: JSON.stringify([...filledOrders(farm), orderRecord]),
    },
    updatedAt: filledAt,
    events: [
      ...farm.events,
      `${order.reduceOnly ? "Reduce" : order.side} ${pair} · ${order.size.toLocaleString()} ${quote} at ${order.leverage}× · order filled`,
    ],
  };
}
