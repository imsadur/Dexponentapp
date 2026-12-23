import { templateById, type StrategyType } from "./strategy";

/**
 * Create DTF: strategies are grouped into four tabs, and each tab lists its templates. A template card starts the
 * DTF from one template in the library, so every card reuses an existing engine (Index, Spot, Perpetual, ...).
 * Staking and Lending run on the Spot engine with their own defaults.
 */
export type StrategyCategoryId = "STAKING" | "TRADING" | "LENDING" | "CUSTOM";

export type TemplateOption = {
  templateId: string;
  title: string;
  description: string;
  /** Where it runs, shown on the card: a chain, or the venue for perps. */
  network: string;
  /** Short flow drawn on the card: what goes in, and the chip under "Your DTF". Engine graphic when not set. */
  flow?: { inputs: string[]; chip: string };
  highRisk?: boolean;
};

export type StrategyCategory = {
  id: StrategyCategoryId;
  title: string;
  description: string;
  options: TemplateOption[];
};

export const STRATEGY_CATEGORIES: StrategyCategory[] = [
  {
    id: "TRADING",
    title: "Trading",
    description: "Hold, swap and trade tokens and perpetual markets.",
    options: [
      {
        templateId: "blue-chip-index",
        title: "Index",
        description: "A basket of assets, each capped at an indicative allocation.",
        network: "Base",
      },
      {
        templateId: "liquidity-yield",
        title: "Spot",
        description: "Provide liquidity to spot pools and earn their trading fees.",
        network: "Base",
        flow: { inputs: ["ETH", "USDC"], chip: "Trading fees" },
      },
      {
        templateId: "delta-neutral",
        title: "Perp",
        description: "Hedged or directional positions on perpetual markets.",
        network: "Hyperliquid",
      },
      {
        templateId: "rebalanced-base",
        title: "Rebalancing",
        description: "Target weights you can rebalance back to, plus free swaps.",
        network: "Base",
      },
      {
        templateId: "solana-degen",
        title: "Degen",
        description: "Memecoins and new Solana tokens, traded by swapping.",
        network: "Solana",
        highRisk: true,
      },
    ],
  },
  {
    id: "STAKING",
    title: "Staking",
    description: "Earn network staking rewards through liquid staking tokens.",
    options: [
      {
        templateId: "eth-liquid-staking",
        title: "ETH Liquid Staking",
        description: "ETH staked through Lido and Coinbase, held as wstETH and cbETH.",
        network: "Base",
        flow: { inputs: ["Lido · wstETH", "Coinbase · cbETH"], chip: "Staking rewards" },
      },
      {
        templateId: "sol-liquid-staking",
        title: "SOL Liquid Staking",
        description: "SOL staked through Jito and Marinade, held as JitoSOL and mSOL.",
        network: "Solana",
        flow: { inputs: ["Jito · JitoSOL", "Marinade · mSOL"], chip: "Staking rewards" },
      },
      {
        templateId: "staked-eth-yield",
        title: "Staked ETH Yield",
        description: "wstETH supplied to Aave: staking rewards plus lending interest.",
        network: "Base",
        flow: { inputs: ["Stake · wstETH", "Lend · Aave"], chip: "Two yields" },
      },
    ],
  },
  {
    id: "LENDING",
    title: "Lending",
    description: "Supply assets to lending markets and earn interest from borrowers.",
    options: [
      {
        templateId: "stablecoin-yield",
        title: "Stablecoin Lending",
        description: "USDC supplied to established lending markets for variable interest.",
        network: "Base",
        flow: { inputs: ["Aave · USDC"], chip: "Interest" },
      },
      {
        templateId: "lending-optimizer",
        title: "Lending Optimizer",
        description: "Moves stablecoins to the best lending rate within set limits.",
        network: "Base",
        flow: { inputs: ["Morpho", "Aave"], chip: "Best rate" },
      },
      {
        templateId: "conservative-yield",
        title: "Conservative Lending",
        description: "Stablecoin lending with tight exposure caps and weekly harvests.",
        network: "Base",
        flow: { inputs: ["Aave · USDC", "Aave · USDT"], chip: "Capped" },
      },
      {
        templateId: "eth-lending",
        title: "ETH Lending",
        description: "ETH supplied to Aave and Morpho for variable interest.",
        network: "Base",
        flow: { inputs: ["Aave · ETH", "Morpho · ETH"], chip: "Interest" },
      },
    ],
  },
  {
    id: "CUSTOM",
    title: "Custom",
    description: "Pick your own manager features: swap, rebalance and perps.",
    options: [
      {
        templateId: "super-base",
        title: "Super",
        description: "Full manager access: swap, buy & sell, rebalance and perp trading.",
        network: "Base",
      },
    ],
  },
];

export const DEFAULT_CATEGORY: StrategyCategoryId = "TRADING";

/** The engine a template option runs on (from its template). */
export const optionType = (option: TemplateOption): StrategyType => templateById(option.templateId)!.type;

/**
 * Where a saved DTF sits in the tabs: the option for its exact template, else the first option on the same
 * engine (e.g. a Large Cap DeFi Index draft shows under Trading → Index).
 */
export function optionForFarm(farm: { templateId: string; type: StrategyType }): { category: StrategyCategory; option: TemplateOption } | null {
  const resolved = templateById(farm.templateId, farm.type)?.id ?? farm.templateId;
  for (const category of STRATEGY_CATEGORIES) {
    const option = category.options.find((o) => o.templateId === resolved);
    if (option) return { category, option };
  }
  for (const category of STRATEGY_CATEGORIES) {
    const option = category.options.find((o) => optionType(o) === farm.type);
    if (option) return { category, option };
  }
  return null;
}
