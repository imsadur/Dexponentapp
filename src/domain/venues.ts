/**
 * Where a DTF can trade, by strategy type. Preview data: market lists and leverage caps are
 * illustrative and are not read from the venues.
 */

/** Highest leverage a DTF may allow on any market, whatever the venue offers. */
export const DTF_MAX_LEVERAGE = 10;

export type PerpMarket = { symbol: string; venueMax: number };
export type Venue = {
  name: string;
  /** Short code shown in the venue tile. */
  code: string;
  /** Where the venue settles, shown under its name. */
  chain: string;
  /** DTF networks that can trade on this venue. */
  networks: string[];
  markets: PerpMarket[];
};

export const PERP_VENUES: Venue[] = [
  {
    name: "Hyperliquid",
    code: "HL",
    chain: "Hyperliquid L1",
    networks: ["Base", "Solana"],
    markets: [
      { symbol: "BTC", venueMax: 40 },
      { symbol: "ETH", venueMax: 25 },
      { symbol: "SOL", venueMax: 20 },
      { symbol: "XRP", venueMax: 20 },
      { symbol: "DOGE", venueMax: 10 },
      { symbol: "AVAX", venueMax: 10 },
      { symbol: "LINK", venueMax: 10 },
      { symbol: "ARB", venueMax: 10 },
      { symbol: "OP", venueMax: 5 },
      { symbol: "SUI", venueMax: 10 },
      { symbol: "ATOM", venueMax: 5 },
      { symbol: "APT", venueMax: 10 },
      { symbol: "INJ", venueMax: 10 },
      { symbol: "TIA", venueMax: 10 },
      { symbol: "SEI", venueMax: 10 },
      { symbol: "NEAR", venueMax: 10 },
    ],
  },
  {
    name: "Drift",
    code: "DR",
    chain: "Solana",
    networks: ["Solana"],
    markets: [
      { symbol: "SOL", venueMax: 20 },
      { symbol: "BTC", venueMax: 20 },
      { symbol: "ETH", venueMax: 20 },
      { symbol: "JUP", venueMax: 10 },
      { symbol: "WIF", venueMax: 10 },
      { symbol: "BONK", venueMax: 10 },
      { symbol: "JTO", venueMax: 10 },
      { symbol: "PYTH", venueMax: 10 },
    ],
  },
  {
    name: "Jupiter Perps",
    code: "JP",
    chain: "Solana",
    networks: ["Solana"],
    markets: [
      { symbol: "SOL", venueMax: 100 },
      { symbol: "ETH", venueMax: 100 },
      { symbol: "BTC", venueMax: 100 },
    ],
  },
  {
    name: "Avantis",
    code: "AV",
    chain: "Base",
    networks: ["Base"],
    markets: [
      { symbol: "BTC", venueMax: 50 },
      { symbol: "ETH", venueMax: 50 },
      { symbol: "SOL", venueMax: 25 },
      { symbol: "DOGE", venueMax: 25 },
      { symbol: "LINK", venueMax: 25 },
    ],
  },
];

/** Every perp market symbol any venue lists. */
export const PERP_SYMBOLS = Array.from(new Set(PERP_VENUES.flatMap((v) => v.markets.map((m) => m.symbol))));

/** Spot and index protocols, with the networks each is available on. */
export const PROTOCOL_NETWORKS: Record<string, { chain: string; networks: string[] }> = {
  Uniswap: { chain: "Base", networks: ["Base"] },
  Aerodrome: { chain: "Base", networks: ["Base"] },
  Jupiter: { chain: "Solana", networks: ["Solana"] },
  Aave: { chain: "Base", networks: ["Base"] },
  Morpho: { chain: "Base", networks: ["Base"] },
  Kamino: { chain: "Solana", networks: ["Solana"] },
  Orca: { chain: "Solana", networks: ["Solana"] },
  Raydium: { chain: "Solana", networks: ["Solana"] },
  Meteora: { chain: "Solana", networks: ["Solana"] },
  "pump.fun": { chain: "Solana", networks: ["Solana"] },
  Lido: { chain: "Base", networks: ["Base"] },
  Coinbase: { chain: "Base", networks: ["Base"] },
  Jito: { chain: "Solana", networks: ["Solana"] },
  Marinade: { chain: "Solana", networks: ["Solana"] },
};

export const NETWORK_INFO: Record<string, { sub: string }> = {
  Base: { sub: "Ethereum L2" },
  Solana: { sub: "Solana mainnet" },
};

export const venueByName = (name: string) => PERP_VENUES.find((v) => v.name === name);

/** Selected perp markets, stored on the DTF as "ETH:5,BTC:3" (symbol and the DTF's max leverage). */
export type MarketPick = { symbol: string; max: number };
export function parseMarkets(raw: unknown, fallback?: { underlying?: unknown; leverage?: unknown }): MarketPick[] {
  // An empty string is a deliberate choice (no pairs: the DTF may trade any market on its venue).
  // Only farms saved before markets existed fall back to their single underlying.
  if (typeof raw !== "string" && fallback?.underlying)
    return [{ symbol: String(fallback.underlying).toUpperCase(), max: Math.max(1, Number(fallback.leverage) || 1) }];
  if (typeof raw !== "string" || !raw.trim()) return [];
  return raw
    .split(",")
    .map((part) => {
      const [symbol, max] = part.split(":");
      return { symbol: symbol.trim().toUpperCase(), max: Math.max(1, Number(max) || 1) };
    })
    .filter((m) => m.symbol);
}
export const serializeMarkets = (markets: MarketPick[]) => markets.map((m) => `${m.symbol}:${m.max}`).join(",");

/** Networks a DTF launches on, stored as "Base,Solana". Falls back to its primary network. */
export function parseNetworks(raw: unknown, fallback: string): string[] {
  const list = typeof raw === "string" ? raw.split(",").map((n) => n.trim()).filter(Boolean) : [];
  return list.length ? list : [fallback];
}

/** Links the manager shares (X, Telegram, Discord, website), one per line. */
export function parseLinks(raw: unknown): string[] {
  return typeof raw === "string" ? raw.split("\n").map((l) => l.trim()).filter(Boolean) : [];
}
export type LinkKind = "x" | "telegram" | "discord" | "website";
export function linkKind(link: string): LinkKind {
  const l = link.toLowerCase();
  if (/(^|\/\/|\.)(x|twitter)\.com/.test(l)) return "x";
  if (/t\.me|telegram/.test(l)) return "telegram";
  if (/discord\.(gg|com)/.test(l)) return "discord";
  return "website";
}
/** Short label for a link chip: @handle for socials, host for websites. */
export function linkLabel(link: string): string {
  try {
    const url = new URL(/^https?:\/\//i.test(link) ? link : `https://${link}`);
    const path = url.pathname.replace(/^\/+|\/+$/g, "");
    const kind = linkKind(link);
    if ((kind === "x" || kind === "telegram") && path) return `@${path.split("/")[0]}`;
    if (kind === "discord" && path) return path.split("/").pop() || url.host;
    return url.host.replace(/^www\./, "") + (path ? `/${path}` : "");
  } catch {
    return link;
  }
}
/** Accepts a URL or a bare domain with a dot; rejects anything with spaces. */
export function isValidLink(link: string) {
  if (!link || /\s/.test(link)) return false;
  try {
    const url = new URL(/^https?:\/\//i.test(link) ? link : `https://${link}`);
    return url.hostname.includes(".");
  } catch {
    return false;
  }
}
