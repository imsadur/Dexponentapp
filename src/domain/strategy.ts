import { z } from "zod";
import { PERP_SYMBOLS, PERP_VENUES } from "./venues";
import { FEE_POLICY } from "./fee-schedule";
import { COOLDOWN_MAX_DAYS, COOLDOWN_MIN_DAYS, FEE_LIMITS_BPS, INSTANT_FEE_DEFAULT_PCT, INSTANT_FEE_MIN_PCT, bpsToPct, type VaultFeeKey } from "./fees";

export type StrategyType = "INDEX" | "SPOT" | "PERPETUAL" | "DEGEN" | "REBALANCED" | "SUPER";
/** Index, Degen, Rebalanced and Super DTFs hold a basket of tokens under an indicative allocation. */
export const isBasketType = (type: StrategyType) => type === "INDEX" || type === "DEGEN" || type === "REBALANCED" || type === "SUPER";
/** Baskets whose allocation is a target (swaps aren't capped; the manager can rebalance back). */
export const isTargetBasket = (type: StrategyType) => type === "REBALANCED" || type === "SUPER";

/**
 * Manager features a DTF type allows. Super DTFs pick theirs at creation (stored as a comma list in
 * `values.features`); every other type has a fixed set.
 */
export const MANAGER_FEATURES = ["swap", "rebalance", "perps"] as const;
export type ManagerFeature = (typeof MANAGER_FEATURES)[number];
export const FEATURE_LABELS: Record<ManagerFeature, { title: string; detail: string }> = {
  swap: { title: "Swap, buy & sell", detail: "Trade between any supported Base tokens, uncapped." },
  rebalance: { title: "Rebalance", detail: "Trade the DTF back to its target weights in one step." },
  perps: { title: "Perp trading", detail: "Long or short perpetual markets on Hyperliquid, with leverage. Bridge margin first." },
};
export function farmFeatures(farm: { type: StrategyType; values: Values }): ManagerFeature[] {
  if (farm.type === "SUPER") {
    const raw = farm.values.features;
    const picked = typeof raw === "string" ? raw.split(",").map((f) => f.trim()) : [...MANAGER_FEATURES];
    return MANAGER_FEATURES.filter((f) => picked.includes(f));
  }
  if (farm.type === "PERPETUAL") return ["perps"];
  if (farm.type === "REBALANCED") return ["swap", "rebalance"];
  return ["swap"];
}
export const hasFeature = (farm: { type: StrategyType; values: Values }, feature: ManagerFeature) => farmFeatures(farm).includes(feature);
/**
 * Solana venues a Degen DTF trades on. Orders are routed by Jupiter across the pools of the venues the manager picks.
 */
export const DEGEN_VENUES = [
  { id: "orca", name: "Orca", pools: ["Whirlpool", "Orca V1", "Orca V2"] },
  { id: "raydium", name: "Raydium", pools: ["Raydium", "Raydium CLMM", "Raydium CP", "Raydium Launchlab"] },
  { id: "meteora", name: "Meteora", pools: ["Meteora", "Meteora DLMM", "Meteora DAMM v2", "Meteora DLMM Pro"] },
  { id: "pumpfun", name: "pump.fun", pools: ["Pump.fun", "Pump.fun Amm"] },
] as const;
export type DegenVenueId = (typeof DEGEN_VENUES)[number]["id"];
export const DEGEN_VENUE_NAMES: string[] = DEGEN_VENUES.map((v) => v.name);

/**
 * Solana tokens and the venues that list them. Memecoins and new launches are volatile and can lose most of their
 * value fast. Preview list; a live build would read Jupiter's token list for the picked venues.
 */
export const DEGEN_TOKEN_VENUES: Record<string, DegenVenueId[]> = {
  SOL: ["orca", "raydium", "meteora", "pumpfun"],
  JUP: ["orca", "raydium", "meteora"],
  BONK: ["orca", "raydium", "meteora"],
  WIF: ["orca", "raydium", "meteora"],
  POPCAT: ["raydium", "meteora"],
  PENGU: ["orca", "raydium", "meteora"],
  TRUMP: ["meteora"],
  FARTCOIN: ["raydium", "meteora", "pumpfun"],
  MEW: ["orca", "raydium"],
  BOME: ["raydium"],
  PNUT: ["raydium", "pumpfun"],
  RAY: ["orca", "raydium"],
  JTO: ["orca", "raydium", "meteora"],
  PYTH: ["orca", "raydium"],
  ORCA: ["orca"],
  RENDER: ["orca", "raydium"],
  HNT: ["orca"],
  W: ["orca", "raydium", "meteora"],
  GOAT: ["raydium", "pumpfun"],
  MOODENG: ["raydium", "pumpfun"],
  CHILLGUY: ["raydium", "pumpfun"],
  FWOG: ["raydium", "pumpfun"],
  ZEREBRO: ["raydium", "pumpfun"],
  AI16Z: ["raydium", "meteora"],
  SPX: ["raydium", "meteora"],
  GIGA: ["orca", "raydium"],
  MICHI: ["raydium"],
  KMNO: ["orca", "meteora"],
  DRIFT: ["orca", "raydium"],
  TNSR: ["orca", "raydium"],
  SAMO: ["orca", "raydium"],
  SLERF: ["raydium"],
  MOBILE: ["orca"],
};
export const DEGEN_TOKENS = Object.keys(DEGEN_TOKEN_VENUES);

/** The venues a Degen DTF trades on. DTFs saved before venues existed ("Jupiter") use all of them. */
export function degenVenues(values: Values): (typeof DEGEN_VENUES)[number][] {
  const picked = protocolsOf(values).filter((n) => DEGEN_VENUE_NAMES.includes(n));
  return picked.length ? DEGEN_VENUES.filter((v) => picked.includes(v.name)) : [...DEGEN_VENUES];
}

/** Every token listed on at least one of the DTF's venues. */
export function degenTokensFor(values: Values): string[] {
  const ids = new Set<string>(degenVenues(values).map((v) => v.id));
  return DEGEN_TOKENS.filter((t) => DEGEN_TOKEN_VENUES[t].some((v) => ids.has(v)));
}
export const DEGEN_MAX_ASSETS = 10;
/**
 * Base tokens a Rebalanced DTF can hold and swap into. Its indicative allocation is a target, not a cap: the manager
 * can swap into any of these, then Rebalance to return to the target weights. Preview list.
 */
export const REBALANCED_TOKENS = ["ETH", "cbBTC", "cbETH", "LINK", "AERO", "UNI", "AAVE", "COMP", "MORPHO", "VIRTUAL", "WELL", "DAI"];
export const REBALANCED_MAX_ASSETS = 10;
export type FarmStatus =
  | "DRAFT"
  | "SIMULATION"
  | "READY"
  | "DEPLOYING"
  | "ACTIVE"
  | "PAUSED"
  | "FAILED";
export type RiskLevel = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
export type Values = Record<string, string | number>;

/**
 * Protocols (or perp venues) a DTF uses. Several can be picked: `values.protocols` lists them all,
 * and `protocol` / `venue` keep the first one for code that needs a single name.
 */
export function protocolsOf(values: Values, perp = false): string[] {
  const list = String(values.protocols ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  if (list.length) return list;
  const one = String((perp ? values.venue : values.protocol) ?? "").trim();
  return one ? [one] : [];
}
export type Field = {
  key: string;
  label: string;
  kind: "text" | "textarea" | "number" | "select" | "range";
  options?: string[];
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  help?: string;
  advanced?: boolean;
};
export type StrategyTemplate = {
  id: string;
  name: string;
  type: StrategyType;
  description: string;
  risk: RiskLevel;
  complexity: string;
  assets: string[];
  networks: string[];
  protocols: string[];
  allocations?: Allocation[];
  defaults: Values;
  fields: Field[];
};
export type Allocation = { asset: string; weight: number };
export type Farm = {
  id: string;
  name: string;
  type: StrategyType;
  templateId: string;
  status: FarmStatus;
  network: string;
  values: Values;
  allocations: Allocation[];
  step: number;
  tvl: number;
  apy: number;
  performance: number;
  risk: RiskLevel;
  createdAt: string;
  updatedAt: string;
  source: "demo" | "local";
  events: string[];
  /** Manager actions with timestamps (see manager-activity.ts). */
  activity?: import("./manager-activity").ManagerActivity[];
  icon?: string;
  /** `id` keys the file in browser storage; older drafts have metadata only. */
  documents?: { id?: string; name: string; size: number; type: string; category?: string }[];
  /** Wallet that built or launched this DTF. Sample DTFs have none and belong to the preview wallet. */
  owner?: string;
  lpPositions?: { address: string; depositedUsd: number }[];
  /** Manager's own stake after launch: additions and withdrawals (see manager-stake.ts). */
  stakeEvents?: import("./manager-stake").StakeEvent[];
  /** Manager videos shown on the DTF page's Videos tab. */
  videos?: import("./videos").DtfVideo[];
};
export type User = { name: string; workspace: string };
export type FarmManager = User & { wallet?: string };
export type Asset = {
  symbol: string;
  name: string;
  network: string;
  address?: string;
};
export type Protocol = {
  name: string;
  networks: string[];
  integrated: boolean;
};
export type Position = {
  asset: string;
  value: number;
  weight: number;
  source: "demo" | "live";
};
export type RiskProfile = {
  level: RiskLevel;
  reasons: string[];
  audited: boolean;
};
export type Strategy = Pick<
  Farm,
  "type" | "templateId" | "values" | "allocations"
>;

const select = (
  key: string,
  label: string,
  options: string[],
  advanced = false,
): Field => ({ key, label, options, kind: "select", advanced });
const number = (
  key: string,
  label: string,
  min: number,
  max: number,
  unit = "",
  advanced = false,
): Field => ({
  key,
  label,
  min,
  max,
  unit,
  advanced,
  kind: "number",
  step: 0.1,
});
/** A vault fee field; its maximum is the vault contract's limit. Fees go in 1 bps (0.01%) steps. */
const feeField = (key: VaultFeeKey, label: string, unit: string): Field => ({
  ...number(key, label, 0, bpsToPct(FEE_LIMITS_BPS[key]), unit, true),
  step: 0.01,
});
/** Networks where DTFs can be created. */
export const NETWORKS = ["Base", "Solana"] as const;
const LEGACY_NETWORKS = new Set(["Arbitrum", "Ethereum"]);
/** Saved drafts from older builds may reference networks that are no longer offered. */
export function normalizeNetwork(network: string): string {
  return LEGACY_NETWORKS.has(network) ? "Base" : network;
}
const common: Field[] = [
  { key: "name", label: "DTF name", kind: "text" },
  {
    key: "description",
    label: "Short description",
    kind: "textarea",
    help: "The objective and source of return, in plain language.",
  },
  select("asset", "Base token", ["USDC", "ETH", "WBTC", "SOL"]),
  number("capacity", "NAV capacity", 100, 100000000, "USD"),
  { ...select("visibility", "Visibility", ["Public", "Private"]), help: "Shown to subscribers on the DTF page." },
  select("risk", "Risk profile", ["Balanced", "Conservative", "Aggressive"]),
  number("assumedApr", "Assumed annual gross return", -80, 100, "%", true),
  // Dexponent policy caps these below the contract limit: 4% p.a. and 20% of profits.
  { ...feeField("managementFee", "Management fee", "% / year"), max: FEE_POLICY.managementFee.hardMax, step: FEE_POLICY.managementFee.step },
  { ...feeField("performanceFee", "Performance fee", "% of gains"), max: FEE_POLICY.performanceFee.hardMax, step: FEE_POLICY.performanceFee.step },
  feeField("entryFee", "Entry fee", "%"),
  feeField("exitFee", "Exit fee", "%"),
  { ...feeField("earlyExitFee", "Instant withdrawal fee", "%"), min: INSTANT_FEE_MIN_PCT },
  { ...number("cooldownDays", "Cooldown", COOLDOWN_MIN_DAYS, COOLDOWN_MAX_DAYS, "days", true), step: 1 },
  { ...number("earlyWithdrawalFee", "Early withdrawal fee", 0, 5, "%", true), step: 0.05 },
  { ...number("minHoldDays", "Minimum holding period", 0, 365, "days", true), step: 1 },
];
const protocolOptions: Record<StrategyType, string[]> = {
  INDEX: ["Uniswap", "Aerodrome", "Jupiter"],
  SPOT: ["Aave", "Morpho", "Aerodrome", "Kamino", "Lido", "Coinbase", "Jito", "Marinade"],
  PERPETUAL: ["Hyperliquid", "Drift"],
  DEGEN: ["Orca", "Raydium", "Meteora", "pump.fun"],
  REBALANCED: ["Aerodrome", "Uniswap"],
  SUPER: ["Aerodrome", "Uniswap"],
};
const indexFields: Field[] = [
  select("allocationMethod", "Allocation method", [
    "Custom Weight",
    "Equal Weight",
    "Market Cap",
    "Risk Weighted",
  ]),
  number("minWeight", "Minimum asset weight", 0, 50, "%", true),
  number("maxWeight", "Maximum asset weight", 25, 100, "%", true),
];
const rebalancedFields: Field[] = [
  ...indexFields,
  number("rebalanceThreshold", "Drift alert", 1, 50, "%", true),
];
// Super's features and max perp leverage are set with dedicated controls in the builder.
const superFields: Field[] = rebalancedFields;
const spotFields: Field[] = [
  select("pool", "Pool", [
    "USDC lending market",
    "USDT lending market",
    "ETH lending market",
    "ETH / USDC",
    "USDC / USDT",
    "ETH staking (wstETH / cbETH)",
    "SOL staking (JitoSOL / mSOL)",
    "wstETH lending market",
  ]),
  select("strategy", "Strategy", [
    "Lending",
    "Liquidity Provision",
    "Auto Compound",
    "Liquid Staking",
  ]),
  number("allocation", "Capital allocation", 1, 100, "%"),
  number("minApy", "Minimum APY threshold", 0, 50, "%"),
  number("slippage", "Maximum slippage", 0.1, 5, "%", true),
  select("harvest", "Harvest frequency", ["Daily", "Weekly", "Monthly"], true),
  number("rebalanceThreshold", "Rebalance threshold", 1, 50, "%", true),
  number("maxExposure", "Maximum protocol exposure", 1, 100, "%", true),
];
const perpFields: Field[] = [
  select("underlying", "Base asset", PERP_SYMBOLS),
  select("quoteAsset", "Quote asset", ["USDC", "USDT"]),
  select("venue", "Trading venue", PERP_VENUES.map((v) => v.name)),
  select("direction", "Direction", ["Delta Neutral", "Long", "Short"]),
  {
    key: "leverage",
    label: "Leverage",
    kind: "range",
    min: 1,
    max: 10,
    step: 0.5,
    unit: "×",
    help: "Leverage amplifies losses. Your entire margin can be liquidated.",
  },
  number("margin", "Margin", 100, 10000000, "USDC"),
  select(
    "entry",
    "Entry condition",
    ["Manual activation", "Funding above threshold", "Price breakout"],
    true,
  ),
  select(
    "exit",
    "Exit condition",
    ["Risk limit reached", "Funding below threshold", "Manual exit"],
    true,
  ),
  number("fundingThreshold", "Funding threshold", -1, 1, "% / 8h", true),
  number("stopLoss", "Stop loss", 0.5, 30, "%", true),
  number("takeProfit", "Take profit", 1, 100, "%", true),
  number("maxDrawdown", "Maximum drawdown", 1, 50, "%", true),
  number("rebalanceThreshold", "Hedge rebalance threshold", 1, 30, "%", true),
];

export const families: {
  type: StrategyType;
  title: string;
  description: string;
  use: string;
  risk: RiskLevel;
  /** Where it runs, shown on the strategy card: a chain, or the venue for perps. */
  network: string;
}[] = [
  {
    type: "INDEX",
    title: "Index",
    description: "A basket of assets, each capped at an indicative allocation.",
    use: "Capped multi-asset baskets",
    risk: "MEDIUM",
    network: "Base",
  },
  {
    type: "SPOT",
    title: "Spot",
    description: "Lending and liquidity yield from spot markets.",
    use: "Lending, liquidity & compounding",
    risk: "LOW",
    network: "Base",
  },
  {
    type: "PERPETUAL",
    title: "Perpetual",
    description: "Hedged or directional positions on perpetual markets.",
    use: "Hedging, funding & leverage",
    risk: "HIGH",
    network: "Hyperliquid",
  },
  {
    type: "DEGEN",
    title: "Degen",
    description: "Memecoins and new Solana tokens, traded by swapping.",
    use: "Memecoins & new launches · swap only",
    risk: "CRITICAL",
    network: "Solana",
  },
  {
    type: "REBALANCED",
    title: "Rebalanced",
    description: "Target weights you can rebalance back to, plus free swaps.",
    use: "Target mix · rebalance & swap",
    risk: "MEDIUM",
    network: "Base",
  },
  {
    type: "SUPER",
    title: "Super",
    description: "Full manager access: swap, buy & sell, rebalance and perp trading.",
    use: "Pick the features you need · all actions",
    risk: "HIGH",
    network: "Base",
  },
];

/** Shared defaults; each template overrides what defines it. */
const baseDefaults: Values = {
  asset: "USDC",
  capacity: 1000000,
  visibility: "Public",
  risk: "Balanced",
  managementFee: FEE_POLICY.managementFee.default,
  performanceFee: FEE_POLICY.performanceFee.default,
  entryFee: 0,
  exitFee: 0,
  earlyExitFee: INSTANT_FEE_DEFAULT_PCT,
  earlyWithdrawalFee: 0,
  minHoldDays: 0,
  perfFrequency: "Quarterly",
  hurdleOn: "false",
  hurdleRate: 5,
  catchUp: "false",
  feeTiersOn: "false",
  cooldownDays: 7,
  allocationMethod: "Custom Weight",
  minWeight: 5,
  maxWeight: 60,
  pool: "USDC lending market",
  strategy: "Lending",
  allocation: 100,
  minApy: 3,
  slippage: 0.5,
  harvest: "Daily",
  maxExposure: 100,
  rebalanceThreshold: 5,
  underlying: "ETH",
  quoteAsset: "USDC",
  venue: "Hyperliquid",
  direction: "Delta Neutral",
  leverage: 2,
  margin: 10000,
  entry: "Manual activation",
  exit: "Risk limit reached",
  fundingThreshold: 0.01,
  stopLoss: 5,
  takeProfit: 15,
  maxDrawdown: 10,
};

type TemplateSpec = {
  id: string;
  name: string;
  type: StrategyType;
  description: string;
  risk: RiskLevel;
  assets: string[];
  protocols: string[];
  allocations?: Allocation[];
  defaults: Values;
  /** Networks it can launch on; all of NETWORKS when not set. */
  networks?: string[];
};

const specs: TemplateSpec[] = [
  {
    id: "blue-chip-index",
    name: "Blue Chip Index",
    type: "INDEX",
    description: "Core exposure to BTC, ETH and SOL, each capped at its indicative allocation.",
    risk: "MEDIUM",
    assets: ["WBTC", "ETH", "SOL"],
    protocols: ["Uniswap"],
    allocations: [
      { asset: "WBTC", weight: 45 },
      { asset: "ETH", weight: 35 },
      { asset: "SOL", weight: 20 },
    ],
    defaults: { assumedApr: 12, protocol: "Uniswap" },
  },
  {
    id: "large-cap-defi-index",
    name: "Large Cap DeFi Index",
    type: "INDEX",
    description: "Governance tokens of the largest lending, exchange and staking protocols.",
    risk: "HIGH",
    assets: ["AAVE", "UNI", "LDO", "JUP"],
    protocols: ["Uniswap", "Jupiter"],
    allocations: [
      { asset: "AAVE", weight: 30 },
      { asset: "UNI", weight: 25 },
      { asset: "LDO", weight: 25 },
      { asset: "JUP", weight: 20 },
    ],
    defaults: {
      assumedApr: 16,
      protocol: "Uniswap",
      risk: "Aggressive",
      maxWeight: 40,
      managementFee: 1.5,
      performanceFee: 15,
    },
  },
  {
    id: "balanced-crypto-index",
    name: "Balanced Crypto Index",
    type: "INDEX",
    description: "Majors paired with a stablecoin sleeve to soften drawdowns.",
    risk: "MEDIUM",
    assets: ["WBTC", "ETH", "SOL", "USDC"],
    protocols: ["Aerodrome"],
    allocations: [
      { asset: "WBTC", weight: 30 },
      { asset: "ETH", weight: 30 },
      { asset: "SOL", weight: 10 },
      { asset: "USDC", weight: 30 },
    ],
    defaults: { assumedApr: 9, protocol: "Aerodrome", maxWeight: 50 },
  },
  {
    id: "stablecoin-index",
    name: "Stablecoin Index",
    type: "INDEX",
    description: "Spread across major stablecoins to limit single-issuer risk.",
    risk: "LOW",
    assets: ["USDC", "USDT", "DAI"],
    protocols: ["Uniswap"],
    allocations: [
      { asset: "USDC", weight: 50 },
      { asset: "USDT", weight: 30 },
      { asset: "DAI", weight: 20 },
    ],
    defaults: {
      assumedApr: 4,
      protocol: "Uniswap",
      risk: "Conservative",
      minWeight: 10,
      managementFee: 0.5,
      performanceFee: 5,
    },
  },
  {
    id: "stablecoin-yield",
    name: "Stablecoin Yield",
    type: "SPOT",
    description: "USDC supplied to established lending markets for variable interest.",
    risk: "LOW",
    assets: ["USDC"],
    protocols: ["Aave"],
    defaults: { assumedApr: 6, protocol: "Aave", risk: "Conservative" },
  },
  {
    id: "lending-optimizer",
    name: "Lending Optimizer",
    type: "SPOT",
    description: "Moves stablecoins to the best lending rate within set exposure limits.",
    risk: "MEDIUM",
    assets: ["USDC", "USDT"],
    protocols: ["Morpho", "Aave"],
    defaults: {
      assumedApr: 8,
      protocol: "Morpho",
      strategy: "Auto Compound",
      rebalanceThreshold: 2,
      minApy: 4,
    },
  },
  {
    id: "liquidity-yield",
    name: "Liquidity Yield",
    type: "SPOT",
    description: "Trading fees from a concentrated ETH/USDC liquidity position.",
    risk: "MEDIUM",
    assets: ["ETH", "USDC"],
    protocols: ["Aerodrome"],
    defaults: {
      assumedApr: 14,
      protocol: "Aerodrome",
      pool: "ETH / USDC",
      strategy: "Liquidity Provision",
      rebalanceThreshold: 10,
      performanceFee: 15,
    },
  },
  {
    id: "conservative-yield",
    name: "Conservative Yield",
    type: "SPOT",
    description: "Stablecoin lending with tight exposure caps and weekly harvests.",
    risk: "LOW",
    assets: ["USDC", "USDT"],
    protocols: ["Aave"],
    defaults: {
      assumedApr: 4.5,
      protocol: "Aave",
      risk: "Conservative",
      allocation: 80,
      maxExposure: 80,
      harvest: "Weekly",
      minApy: 2,
      managementFee: 0.5,
      performanceFee: 5,
    },
  },
  {
    id: "eth-liquid-staking",
    name: "ETH Liquid Staking",
    type: "SPOT",
    description: "ETH staked through Lido and Coinbase, held as wstETH and cbETH.",
    risk: "LOW",
    assets: ["ETH", "wstETH", "cbETH"],
    protocols: ["Lido", "Coinbase"],
    networks: ["Base"],
    defaults: {
      assumedApr: 3,
      protocol: "Lido",
      protocols: "Lido,Coinbase",
      pool: "ETH staking (wstETH / cbETH)",
      strategy: "Liquid Staking",
      harvest: "Weekly",
      risk: "Conservative",
      managementFee: 0.5,
      performanceFee: 5,
    },
  },
  {
    id: "sol-liquid-staking",
    name: "SOL Liquid Staking",
    type: "SPOT",
    description: "SOL staked through Jito and Marinade, held as JitoSOL and mSOL.",
    risk: "LOW",
    assets: ["SOL", "JitoSOL", "mSOL"],
    protocols: ["Jito", "Marinade"],
    networks: ["Solana"],
    defaults: {
      assumedApr: 7,
      protocol: "Jito",
      protocols: "Jito,Marinade",
      pool: "SOL staking (JitoSOL / mSOL)",
      strategy: "Liquid Staking",
      harvest: "Weekly",
      risk: "Conservative",
      managementFee: 0.5,
      performanceFee: 5,
    },
  },
  {
    id: "staked-eth-yield",
    name: "Staked ETH Yield",
    type: "SPOT",
    description: "wstETH supplied to Aave: staking rewards plus lending interest.",
    risk: "MEDIUM",
    assets: ["ETH", "wstETH"],
    protocols: ["Lido", "Aave"],
    networks: ["Base"],
    defaults: {
      assumedApr: 4,
      protocol: "Lido",
      protocols: "Lido,Aave",
      pool: "wstETH lending market",
      strategy: "Auto Compound",
    },
  },
  {
    id: "eth-lending",
    name: "ETH Lending",
    type: "SPOT",
    description: "ETH supplied to Aave and Morpho for variable interest.",
    risk: "LOW",
    assets: ["ETH"],
    protocols: ["Aave", "Morpho"],
    networks: ["Base"],
    defaults: {
      assumedApr: 2.5,
      protocol: "Aave",
      protocols: "Aave,Morpho",
      pool: "ETH lending market",
      strategy: "Lending",
      risk: "Conservative",
    },
  },
  {
    id: "delta-neutral",
    name: "Delta Neutral",
    type: "PERPETUAL",
    description: "Long spot ETH, short ETH perp; earns funding with little price exposure.",
    risk: "HIGH",
    assets: ["ETH", "USDC"],
    protocols: ["Hyperliquid"],
    defaults: { assumedApr: 14, protocol: "Hyperliquid" },
  },
  {
    id: "funding-capture",
    name: "Funding Capture",
    type: "PERPETUAL",
    description: "Hedged BTC position opened only while funding rates stay elevated.",
    risk: "HIGH",
    assets: ["BTC", "USDC"],
    protocols: ["Hyperliquid"],
    defaults: {
      assumedApr: 16,
      protocol: "Hyperliquid",
      underlying: "BTC",
      entry: "Funding above threshold",
      exit: "Funding below threshold",
      fundingThreshold: 0.02,
      performanceFee: 15,
    },
  },
  {
    id: "market-neutral",
    name: "Market Neutral",
    type: "PERPETUAL",
    description: "Offsetting SOL long and short legs to isolate basis and funding.",
    risk: "HIGH",
    assets: ["SOL", "USDC"],
    protocols: ["Drift"],
    defaults: {
      assumedApr: 11,
      protocol: "Drift",
      venue: "Drift",
      underlying: "SOL",
      maxDrawdown: 8,
      performanceFee: 15,
    },
  },
  {
    id: "solana-degen",
    name: "Solana Degen",
    type: "DEGEN",
    description: "Buy and sell Solana tokens on Orca, Raydium, Meteora and pump.fun.",
    risk: "CRITICAL",
    assets: ["SOL", "BONK", "WIF", "POPCAT"],
    protocols: ["Orca", "Raydium", "Meteora", "pump.fun"],
    networks: ["Solana"],
    // No token list at launch: a Degen DTF can trade any Solana token.
    allocations: [],
    defaults: {
      assumedApr: 30,
      protocol: "Orca",
      protocols: "Orca,Raydium,Meteora,pump.fun",
      risk: "Aggressive",
      minWeight: 0,
      maxWeight: 100,
      performanceFee: 15,
    },
  },
  {
    id: "rebalanced-base",
    name: "Rebalanced",
    type: "REBALANCED",
    description: "ETH, cbBTC and Base DeFi held at target weights, rebalanced when they drift.",
    risk: "MEDIUM",
    assets: ["ETH", "cbBTC", "AERO", "LINK"],
    protocols: ["Aerodrome", "Uniswap"],
    networks: ["Base"],
    allocations: [
      { asset: "ETH", weight: 35 },
      { asset: "cbBTC", weight: 35 },
      { asset: "AERO", weight: 15 },
      { asset: "LINK", weight: 15 },
    ],
    defaults: {
      assumedApr: 12,
      protocol: "Aerodrome",
      minWeight: 0,
      maxWeight: 100,
      rebalanceThreshold: 5,
      performanceFee: 15,
    },
  },
  {
    id: "super-base",
    name: "Super",
    type: "SUPER",
    description: "Base tokens plus Hyperliquid perps, with every manager action switched on.",
    risk: "HIGH",
    assets: ["ETH", "cbBTC", "AERO", "LINK"],
    protocols: ["Aerodrome", "Uniswap", "Hyperliquid"],
    networks: ["Base"],
    allocations: [
      { asset: "ETH", weight: 30 },
      { asset: "cbBTC", weight: 30 },
      { asset: "AERO", weight: 20 },
      { asset: "LINK", weight: 20 },
    ],
    defaults: {
      assumedApr: 16,
      protocol: "Aerodrome",
      venue: "Hyperliquid",
      underlying: "ETH",
      quoteAsset: "USDC",
      leverage: 3,
      features: "swap,rebalance,perps",
      minWeight: 0,
      maxWeight: 100,
      rebalanceThreshold: 5,
      performanceFee: 15,
    },
  },
  {
    id: "hedged-yield",
    name: "Hedged Yield",
    type: "PERPETUAL",
    description: "ETH yield position with a partial perp hedge to limit drawdowns.",
    risk: "MEDIUM",
    assets: ["ETH", "USDC"],
    protocols: ["Hyperliquid"],
    defaults: {
      assumedApr: 9,
      protocol: "Hyperliquid",
      direction: "Short",
      leverage: 1,
      stopLoss: 8,
      maxDrawdown: 12,
    },
  },
];

export const templates: StrategyTemplate[] = specs.map((spec) => ({
  id: spec.id,
  name: spec.name,
  type: spec.type,
  description: spec.description,
  risk: spec.risk,
  complexity: spec.type === "PERPETUAL" || spec.type === "DEGEN" || spec.type === "SUPER" ? "Advanced" : "Standard",
  assets: spec.assets,
  networks: spec.networks ?? [...NETWORKS],
  protocols: spec.protocols,
  allocations: spec.allocations,
  defaults: {
    ...baseDefaults,
    name: spec.name,
    description: spec.description,
    ...spec.defaults,
  },
  fields: [
    ...common.slice(0, 3),
    select("protocol", "Protocol", protocolOptions[spec.type]),
    ...(spec.type === "SUPER"
      ? superFields
      : spec.type === "REBALANCED"
      ? rebalancedFields
      : isBasketType(spec.type)
      ? indexFields
      : spec.type === "SPOT"
        ? spotFields
        : perpFields),
    ...common.slice(3),
  ],
}));

/** Template ids retired when the library was consolidated; saved DTFs keep resolving. */
const legacyTemplateIds: Record<string, string> = {
  "defi-index": "large-cap-defi-index",
  "market-cap-weighted-index": "blue-chip-index",
  "equal-weight-index": "balanced-crypto-index",
  "custom-index": "blue-chip-index",
  "single-asset-yield": "stablecoin-yield",
  "lending-yield": "lending-optimizer",
  "lp-farming": "liquidity-yield",
  "auto-compound": "lending-optimizer",
  "delta-neutral-spot": "conservative-yield",
  "funding-rate-capture": "funding-capture",
  "long-short": "market-neutral",
  "leveraged-long": "hedged-yield",
  "leveraged-short": "hedged-yield",
  "basis-trade": "funding-capture",
};
export const templateById = (
  id: string,
  type?: StrategyType,
): StrategyTemplate | undefined =>
  templates.find((t) => t.id === id) ??
  templates.find((t) => t.id === legacyTemplateIds[id]) ??
  (type ? templates.find((t) => t.type === type) : undefined);
export function defaultAllocations(template: StrategyTemplate): Allocation[] {
  return (
    template.allocations?.map((a) => ({ ...a })) ?? [
      { asset: "USDC", weight: 100 },
    ]
  );
}
export function makeFarm(
  t: StrategyTemplate,
  id: string,
  now = new Date().toISOString(),
): Farm {
  return {
    id,
    name: t.name,
    type: t.type,
    templateId: t.id,
    status: "DRAFT",
    network: t.networks[0],
    values: {
      ...t.defaults,
      // Dexponent's recommended default; the manager sets it in the Fees section.
      managementFee: FEE_POLICY.managementFee.default,
      tokenName: String(t.defaults.name ?? t.name),
      minDeposit: 100,
      launchNetworks: t.networks[0],
      ...(t.type === "PERPETUAL" ? { markets: `${t.defaults.underlying}:${t.defaults.leverage}` } : {}),
    },
    allocations: defaultAllocations(t),
    step: 2,
    tvl: 0,
    apy: 0,
    performance: 0,
    risk: t.risk,
    source: "local",
    createdAt: now,
    updatedAt: now,
    events: [],
    documents: [],
  };
}
export function validateStrategy(
  t: StrategyTemplate,
  values: Values,
  allocations: Allocation[],
  network: string,
): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const f of t.fields) {
    // Drafts saved before a field existed use the template's default for it.
    const value = values[f.key] ?? t.defaults[f.key];
    if (f.kind === "number" || f.kind === "range") {
      if (
        value === "" ||
        !z
          .number()
          .min(f.min ?? -Infinity)
          .max(f.max ?? Infinity)
          .safeParse(value).success
      )
        errors[f.key] = `Enter a number from ${f.min} to ${f.max}.`;
    } else if (typeof value !== "string" || !value.trim())
      errors[f.key] = "This field is required.";
    else if (f.options && !f.options.includes(value))
      errors[f.key] = "Choose a supported option.";
  }
  if (String(values.name).trim().length > 60)
    errors.name = "Use 60 characters or fewer.";
  if (!t.networks.includes(network))
    errors.network = "This template is not available on this network.";
  // Degen DTFs pick no tokens up front: they can trade any Solana token, so there's no allocation to check.
  if (isBasketType(t.type) && t.type !== "DEGEN") {
    if (t.type === "SUPER" && !farmFeatures({ type: t.type, values }).length)
      errors.features = "Turn on at least one manager feature.";
    if (t.type === "SUPER" && farmFeatures({ type: t.type, values }).includes("perps") && !(Number(values.leverage) >= 1 && Number(values.leverage) <= 10))
      errors.features = "Max perp leverage must be between 1× and 10×.";
    if (isTargetBasket(t.type) && allocations.length > REBALANCED_MAX_ASSETS)
      errors.allocations = `A Rebalanced DTF can hold up to ${REBALANCED_MAX_ASSETS} tokens.`;
    if (
      !allocations.length ||
      Math.abs(allocations.reduce((s, a) => s + a.weight, 0) - 100) > 0.01
    )
      errors.allocations = "The indicative allocation must total exactly 100%.";
    if (
      allocations.some(
        (a) =>
          !Number.isFinite(a.weight) ||
          a.weight < Number(values.minWeight) ||
          a.weight > Number(values.maxWeight),
      )
    )
      errors.allocations =
        "Each weight must be within the configured minimum and maximum.";
  }
  if (
    t.type === "SPOT" &&
    Number(values.allocation) > Number(values.maxExposure)
  )
    errors.maxExposure =
      "Protocol exposure must cover the selected allocation.";
  return errors;
}
export function riskFor(t: StrategyTemplate, v: Values): RiskLevel {
  // Memecoins can lose most of their value in hours: always the top risk level.
  if (t.type === "DEGEN") return "CRITICAL";
  if (t.type === "PERPETUAL" && Number(v.leverage) >= 5) return "CRITICAL";
  if (t.type === "PERPETUAL" && Number(v.leverage) >= 3) return "HIGH";
  return v.risk === "Aggressive" && t.risk !== "CRITICAL" ? "HIGH" : t.risk;
}
export type Scenario = "Bull" | "Base" | "Bear" | "Stress";
export type Simulation = {
  points: number[];
  returnPct: number;
  apr: number;
  apy: number;
  volatility: number;
  drawdown: number;
  sharpe: number;
  scenario: Scenario;
  days: number;
};
export function simulate(
  v: Values,
  type: StrategyType,
  scenario: Scenario,
  days: number,
): Simulation {
  const leverage = type === "PERPETUAL" ? Number(v.leverage) : 1;
  const adjustment = { Bull: 12, Base: 0, Bear: -25, Stress: -65 }[scenario];
  const gross = (Number(v.assumedApr) + adjustment) * leverage;
  const apr = Math.max(
    -95,
    gross -
      (Math.max(0, gross) * Number(v.performanceFee)) / 100 -
      Number(v.managementFee),
  );
  const daily = apr / 100 / 365;
  const amplitude =
    (type === "DEGEN" ? 0.02 : type === "SUPER" ? 0.01 : type === "INDEX" || type === "REBALANCED" ? 0.006 : type === "SPOT" ? 0.001 : 0.004 * leverage) *
    (scenario === "Stress" ? 3 : 1);
  const points = [10000];
  for (let i = 1; i <= days; i++) {
    const change =
      daily +
      Math.sin(i * 1.7) * amplitude +
      Math.cos(i * 0.43) * amplitude * 0.6;
    points.push(Math.max(1, points[i - 1] * (1 + change)));
  }
  let peak = points[0],
    drawdown = 0;
  for (const p of points) {
    peak = Math.max(peak, p);
    drawdown = Math.max(drawdown, ((peak - p) / peak) * 100);
  }
  const returns = points.slice(1).map((p, i) => p / points[i] - 1);
  const mean = returns.reduce((s, n) => s + n, 0) / returns.length;
  const sd = Math.sqrt(
    returns.reduce((s, n) => s + (n - mean) ** 2, 0) / returns.length,
  );
  return {
    points,
    returnPct: (points.at(-1)! / points[0] - 1) * 100,
    apr,
    apy: ((1 + daily) ** 365 - 1) * 100,
    volatility: sd * Math.sqrt(365) * 100,
    drawdown,
    sharpe: sd ? (mean / sd) * Math.sqrt(365) : 0,
    scenario,
    days,
  };
}
export const farmSchema = z.object({
  id: z.string(),
  name: z.string(),
  type: z.enum(["INDEX", "SPOT", "PERPETUAL", "DEGEN", "REBALANCED", "SUPER"]),
  templateId: z.string(),
  status: z.enum([
    "DRAFT",
    "SIMULATION",
    "READY",
    "DEPLOYING",
    "ACTIVE",
    "PAUSED",
    "FAILED",
  ]),
  network: z.string(),
  values: z.record(z.string(), z.union([z.string(), z.number()])),
  allocations: z.array(z.object({ asset: z.string(), weight: z.number() })),
  step: z.number().int().min(0).max(5),
  tvl: z.number(),
  apy: z.number(),
  performance: z.number(),
  risk: z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]),
  source: z.enum(["demo", "local"]),
  createdAt: z.string(),
  updatedAt: z.string(),
  events: z.array(z.string()),
  activity: z
    .array(
      z.object({
        id: z.string(),
        at: z.string(),
        kind: z.enum(["deploy", "rebalance", "liquidate", "trade", "bridge", "order", "limit", "targets", "profile", "deposits"]),
        title: z.string(),
        detail: z.string().optional(),
      }),
    )
    .optional(),
  icon: z.string().optional(),
  owner: z.string().optional(),
  documents: z
    .array(z.object({ id: z.string().optional(), name: z.string(), size: z.number(), type: z.string(), category: z.string().optional() }))
    .optional(),
  stakeEvents: z
    .array(z.object({ kind: z.enum(["add", "withdraw"]), usd: z.number(), at: z.string() }))
    .optional(),
  videos: z
    .array(
      z.object({
        id: z.string(),
        title: z.string(),
        description: z.string(),
        url: z.string().optional(),
        file: z.object({ name: z.string(), size: z.number(), type: z.string() }).optional(),
        poster: z.string().optional(),
        at: z.string(),
      }),
    )
    .optional(),
  lpPositions: z
    .array(z.object({ address: z.string(), depositedUsd: z.number() }))
    .optional(),
});

/**
 * Whether `wallet` manages `farm`. A recorded owner must match; sample DTFs belong to the preview
 * wallet; DTFs built in this browser before any wallet was connected go to whoever connects.
 */
export function ownsFarm(farm: Farm, wallet: string, previewWallet: string): boolean {
  if (!wallet) return false;
  if (farm.owner) return farm.owner.toLowerCase() === wallet.toLowerCase();
  if (farm.source === "demo") return wallet.toLowerCase() === previewWallet.toLowerCase();
  return true;
}
