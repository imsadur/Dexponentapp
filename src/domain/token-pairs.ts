/**
 * Token search for the Create DTF flow: each token with the pairs it trades in, by network and venue,
 * the way a DEX screener lists search results. Preview data: pairs and venues are illustrative.
 */

export type TokenPair = { id: string; base: string; quote: string; network: string; venue: string };
export type CatalogueToken = { symbol: string; name: string; kind: "crypto" | "stock"; pairs: TokenPair[] };

type Spec = [symbol: string, name: string, kind: CatalogueToken["kind"], pairs: [quote: string, network: string, venue: string][]];

const SPECS: Spec[] = [
  ["WBTC", "Wrapped Bitcoin", "crypto", [["USDC", "Base", "Uniswap"], ["ETH", "Base", "Aerodrome"], ["USDC", "Solana", "Orca"]]],
  ["cbBTC", "Coinbase Wrapped BTC", "crypto", [["USDC", "Base", "Aerodrome"], ["ETH", "Base", "Uniswap"], ["SOL", "Solana", "Raydium"]]],
  ["ETH", "Ether", "crypto", [["USDC", "Base", "Aerodrome"], ["USDC", "Base", "Uniswap"], ["SOL", "Solana", "Raydium"]]],
  ["SOL", "Solana", "crypto", [["USDC", "Solana", "Raydium"], ["USDC", "Solana", "Orca"], ["ETH", "Base", "Aerodrome"]]],
  ["USDC", "USD Coin", "crypto", [["USDT", "Solana", "Orca"], ["DAI", "Base", "Uniswap"]]],
  ["DAI", "Dai", "crypto", [["USDC", "Base", "Uniswap"], ["USDC", "Base", "Aerodrome"]]],
  ["LINK", "Chainlink", "crypto", [["ETH", "Base", "Uniswap"], ["USDC", "Solana", "Raydium"]]],
  ["UNI", "Uniswap", "crypto", [["ETH", "Base", "Uniswap"], ["USDC", "Base", "Uniswap"]]],
  ["AAVE", "Aave", "crypto", [["ETH", "Base", "Uniswap"], ["USDC", "Base", "Aerodrome"]]],
  ["AERO", "Aerodrome", "crypto", [["USDC", "Base", "Aerodrome"], ["ETH", "Base", "Aerodrome"]]],
  ["JUP", "Jupiter", "crypto", [["USDC", "Solana", "Jupiter"], ["SOL", "Solana", "Meteora"]]],
  ["BONK", "Bonk", "crypto", [["SOL", "Solana", "Raydium"], ["USDC", "Solana", "Orca"]]],
  ["WIF", "dogwifhat", "crypto", [["SOL", "Solana", "Raydium"], ["USDC", "Solana", "Meteora"]]],
  ["NVDA", "NVIDIA · tokenized stock", "stock", [["USDC", "Solana", "Backpack"], ["SOL", "Solana", "Raydium"], ["USDC", "Solana", "Jupiter"], ["USDC", "Base", "Aerodrome"]]],
  ["TSLA", "Tesla · tokenized stock", "stock", [["USDC", "Solana", "Backpack"], ["SOL", "Solana", "Raydium"], ["USDC", "Base", "Uniswap"]]],
  ["AAPL", "Apple · tokenized stock", "stock", [["USDC", "Solana", "Backpack"], ["USDC", "Solana", "Jupiter"], ["USDC", "Base", "Aerodrome"]]],
  ["SPY", "S&P 500 ETF · tokenized", "stock", [["USDC", "Solana", "Backpack"], ["USDC", "Base", "Uniswap"]]],
  ["COIN", "Coinbase · tokenized stock", "stock", [["USDC", "Solana", "Backpack"], ["USDC", "Base", "Aerodrome"]]],
];

export const pairId = (base: string, quote: string, network: string, venue: string) => `${base}:${quote}:${network}:${venue}`;

export const TOKEN_CATALOGUE: CatalogueToken[] = SPECS.map(([symbol, name, kind, pairs]) => ({
  symbol,
  name,
  kind,
  pairs: pairs.map(([quote, network, venue]) => ({ id: pairId(symbol, quote, network, venue), base: symbol, quote, network, venue })),
}));

/** Tokens matching a search, with only the pairs on the given networks. Tokens with no such pair are left out. */
export function searchTokens(query: string, networks: string[]): CatalogueToken[] {
  const q = query.trim().replace(/^\$/, "").toUpperCase();
  return TOKEN_CATALOGUE.map((t) => ({ ...t, pairs: t.pairs.filter((p) => networks.includes(p.network)) }))
    .filter((t) => t.pairs.length > 0)
    .filter((t) => !q || t.symbol.toUpperCase().includes(q) || t.name.toUpperCase().includes(q) || t.pairs.some((p) => p.venue.toUpperCase().includes(q)));
}

/** Pair ids saved on a farm (`values.pairs`, comma-separated). */
export const parsePairs = (raw: unknown): string[] => String(raw ?? "").split(",").map((s) => s.trim()).filter(Boolean);
export const pairsOf = (ids: string[], symbol: string) => ids.filter((id) => id.startsWith(`${symbol}:`));
/** Readable pair from its id. */
export function pairFromId(id: string): TokenPair | null {
  const [base, quote, network, venue] = id.split(":");
  return base && quote && network && venue ? { id, base, quote, network, venue } : null;
}
