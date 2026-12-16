import type { Allocation, Farm, StrategyType } from "./strategy";

export type LpPosition = { address: string; depositedUsd: number };

const numberValue = (farm: Farm, key: string, fallback = 0) => {
  const value = Number(farm.values[key]);
  return Number.isFinite(value) ? value : fallback;
};

/**
 * Where a Perpetual DTF's collateral sits. Margin on the venue trades; a buffer stays on the DTF's
 * network for pending withdrawals; the rest is available to bridge to the venue.
 */
export function perpBalances(farm: Farm) {
  if (farm.type === "SUPER") {
    // Super: only the base token held on Base can be bridged; the rest of the NAV is in other tokens.
    const total = Math.max(0, farm.tvl);
    const onVenue = Math.min(total, Math.max(0, numberValue(farm, "venueBalance", 0)));
    const base = String(farm.values.asset || "USDC");
    const stored = storedSpotBalances(farm);
    const baseUsd = stored ? Math.max(0, stored[base] ?? 0) : ((indexHoldingWeights(farm).find((r) => r.asset === base)?.weight ?? 0) / 100) * (total - onVenue);
    return { total, onVenue, buffer: 0, available: Math.max(0, baseUsd) };
  }
  const total = Math.max(0, farm.tvl);
  const onVenue = Math.min(total, Math.max(0, numberValue(farm, "venueBalance", numberValue(farm, "margin"))));
  const buffer = Math.min(total - onVenue, Math.max(0, numberValue(farm, "lockedUsd")));
  return { total, onVenue, buffer, available: Math.max(0, total - onVenue - buffer) };
}

export function farmLpPositions(farm: Farm): LpPosition[] {
  if (farm.lpPositions?.length) return farm.lpPositions;
  const count = Math.max(0, Math.round(numberValue(farm, "activeLps")));
  if (!count || farm.tvl <= 0) return [];
  const topPct = numberValue(farm, "topHolderPct", 8.4);
  const topDeposit = farm.tvl * topPct / 100;
  const remainder = count > 1 ? (farm.tvl - topDeposit) / (count - 1) : 0;
  return Array.from({ length: count }, (_, index) => ({
    address: `demo:${farm.id}:${index}`,
    depositedUsd: index === 0 ? topDeposit : remainder,
  }));
}

export function portfolioMetrics(farms: Farm[]) {
  const active = farms.filter((farm) => farm.status === "ACTIVE");
  const drafts = farms.filter((farm) => farm.status === "DRAFT" || farm.status === "SIMULATION");
  const managedCapital = active.reduce((sum, farm) => sum + farm.tvl, 0);
  const weighted = (key: "apy" | "performance") => managedCapital
    ? active.reduce((sum, farm) => sum + farm[key] * farm.tvl, 0) / managedCapital
    : 0;
  const lockedCapital = active.reduce(
    (sum, farm) => sum + Math.min(farm.tvl, Math.max(0, numberValue(farm, "lockedUsd"))),
    0,
  );
  const providers = active.flatMap(farmLpPositions);
  const byAddress = new Map<string, number>();
  providers.forEach(({ address, depositedUsd }) => byAddress.set(address, (byAddress.get(address) || 0) + depositedUsd));
  const largestDepositor = Math.max(0, ...byAddress.values());
  const allocation = (["INDEX", "SPOT", "PERPETUAL", "DEGEN", "REBALANCED", "SUPER"] as StrategyType[]).map((type) => ({
    type,
    amount: active.filter((farm) => farm.type === type).reduce((sum, farm) => sum + farm.tvl, 0),
  }));
  return {
    active,
    drafts,
    managedCapital,
    blendedApy: weighted("apy"),
    netTrajectory30d: weighted("performance"),
    withdrawableCapital: Math.max(0, managedCapital - lockedCapital),
    withdrawablePct: managedCapital ? ((managedCapital - lockedCapital) / managedCapital) * 100 : 0,
    totalLps: byAddress.size,
    topHolderPct: managedCapital ? (largestDepositor / managedCapital) * 100 : 0,
    allocation,
  };
}

export function performanceForRange(netTrajectory30d: number, range: number) {
  if (range === 30) return netTrajectory30d;
  if (range === 90) return netTrajectory30d * 2.29;
  return netTrajectory30d * 3.5;
}

export function farmFinancialMetrics(farm: Farm, now = new Date()) {
  const totalDeposits = numberValue(
    farm,
    "totalDepositsUsd",
    farm.performance > -99 ? farm.tvl / (1 + farm.performance / 100) : farm.tvl,
  );
  const periodPnl = numberValue(farm, "periodPnlUsd", farm.tvl * farm.performance / 100);
  const performanceFeePct = numberValue(farm, "performanceFee");
  const managerFee = Math.max(0, periodPnl) * performanceFeePct / 100;
  const created = new Date(farm.createdAt);
  const ageDays = Number.isNaN(created.valueOf()) ? 0 : Math.max(0, Math.floor((now.valueOf() - created.valueOf()) / 86_400_000));
  const explicitRealized = Number(farm.values.realizedApy);
  const realizedApy = ageDays < 7
    ? null
    : Number.isFinite(explicitRealized)
      ? explicitRealized
      : totalDeposits > 0
        ? (Math.pow(Math.max(farm.tvl, 0) / totalDeposits, 365 / Math.max(ageDays, 1)) - 1) * 100
        : 0;
  return {
    totalDeposits,
    netSinceInception: farm.tvl - totalDeposits,
    currentApy: farm.apy,
    realizedApy,
    lpYieldDistributed: Math.max(0, periodPnl - managerFee),
    managerFee,
    activeLps: farmLpPositions(farm).length,
    topHolderPct: farm.tvl ? Math.max(0, ...farmLpPositions(farm).map((position) => position.depositedUsd)) / farm.tvl * 100 : 0,
  };
}

export function perpetualHealth(farm: Farm) {
  const leverage = Math.max(1, numberValue(farm, "leverage", 1));
  const markPrice = numberValue(farm, "markPriceUsd", String(farm.values.underlying) === "BTC" ? 77_669 : 2_505.1);
  const margin = Math.max(0, numberValue(farm, "margin"));
  const marginHealth = Math.max(0, Math.min(100, numberValue(farm, "marginHealthPct", margin > 0 ? 100 / leverage + 42 : 0)));
  const direction = String(farm.values.direction || "Neutral").replace("Delta Neutral", "Neutral");
  const liquidationDistance = markPrice * (marginHealth / 100) / leverage;
  const liquidationPrice = direction === "Short" ? markPrice + liquidationDistance : Math.max(0, markPrice - liquidationDistance);
  const fundingRate = numberValue(farm, "fundingRate8h", numberValue(farm, "fundingThreshold"));
  return { direction, marginHealth, liquidationPrice, fundingRate };
}

/**
 * An Index DTF's holdings against its indicative allocation. `weight` is the cap: the most of the DTF (% of NAV) the
 * asset may hold. The manager can hold less (the rest sits in the base asset) but can't buy above it. `flagged` marks
 * an asset that price moves have lifted above its cap. Once the manager has swapped, current weights come from the
 * recorded balances; before that, the demo starts each asset a little under its cap.
 */
export function indexWeights(farm: Farm) {
  const startUnder = [3, 4, 1, 2];
  const stored = storedSpotBalances(farm);
  const storedTotal = stored ? Object.values(stored).reduce((sum, v) => sum + Math.max(0, v), 0) : 0;
  return farm.allocations.map((allocation: Allocation, index) => {
    const current =
      stored && storedTotal > 0
        ? (Math.max(0, stored[allocation.asset] ?? 0) / storedTotal) * 100
        : numberValue(farm, `currentWeight_${allocation.asset}`, Math.max(0, allocation.weight - (startUnder[index] ?? 1)));
    const drift = current - allocation.weight;
    return { ...allocation, current, drift, headroom: Math.max(0, -drift), flagged: drift > 0.05 };
  });
}

/** Index weights including the base asset that isn't allocated (sums to 100). */
export function indexHoldingWeights(farm: Farm): { asset: string; weight: number }[] {
  const base = String(farm.values.asset || "USDC");
  // Rebalanced DTFs can swap into tokens outside the allocation: report every stored balance.
  // Degen DTFs trade any Solana token, so they also hold tokens outside any allocation.
  const stored = farm.type === "REBALANCED" || farm.type === "SUPER" || farm.type === "DEGEN" ? storedSpotBalances(farm) : null;
  const storedTotal = stored ? Object.values(stored).reduce((sum, v) => sum + Math.max(0, v), 0) : 0;
  if (stored && storedTotal > 0)
    return Object.entries(stored)
      .filter(([, v]) => v > 0.005)
      .map(([asset, v]) => ({ asset, weight: (v / storedTotal) * 100 }));
  const rows = indexWeights(farm).map((w) => ({ asset: w.asset, weight: w.current }));
  const held = rows.find((r) => r.asset === base);
  const rest = Math.max(0, 100 - rows.reduce((sum, r) => sum + r.weight, 0));
  if (held) held.weight += rest;
  else if (rest > 0.005) rows.push({ asset: base, weight: rest });
  return rows;
}

/** Spot balances in USD by asset, once the manager has swapped (stored as JSON on the DTF). */
export function storedSpotBalances(farm: Farm): Record<string, number> | null {
  const raw = farm.values.spotBalances;
  if (typeof raw !== "string" || !raw) return null;
  try {
    const parsed = JSON.parse(raw) as Record<string, number>;
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

export function spotComposition(farm: Farm) {
  const primary = String(farm.values.asset || "USDC");
  const paired = primary === "USDC" ? "USDT" : "USDC";
  const stored = storedSpotBalances(farm);
  const storedTotal = stored ? Object.values(stored).reduce((sum, v) => sum + Math.max(0, v), 0) : 0;
  if (stored && storedTotal > 0)
    return {
      impermanentLoss: numberValue(farm, "impermanentLossPct", -0.34),
      assets: Object.entries(stored)
        .filter(([, v]) => v > 0.005)
        .sort((a, b) => b[1] - a[1])
        .map(([asset, v]) => ({ asset, weight: (v / storedTotal) * 100 })),
    };
  return {
    impermanentLoss: numberValue(farm, "impermanentLossPct", -0.34),
    assets: [
      { asset: primary, weight: numberValue(farm, `composition_${primary}`, 58) },
      { asset: paired, weight: numberValue(farm, `composition_${paired}`, 42) },
    ],
  };
}
