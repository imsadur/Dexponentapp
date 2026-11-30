/** A signed-in user's wallet swaps, kept in this browser per wallet address. */

export type SwapStatus = "pending" | "confirmed" | "failed" | "simulated";
export type SwapRecord = {
  id: string;
  at: string;
  chainId: number;
  chain: string;
  from: string;
  to: string;
  /** Display amounts, already formatted. */
  amountIn: string;
  amountOut: string;
  status: SwapStatus;
  hash?: string;
  explorerUrl?: string;
};

export const HISTORY_LIMIT = 50;
export const swapHistoryKey = (wallet: string) => `fm:swap-history:${wallet.toLowerCase()}`;

export function parseHistory(raw: string | null): SwapRecord[] {
  if (!raw) return [];
  try {
    const list = JSON.parse(raw);
    if (!Array.isArray(list)) return [];
    return list.filter(
      (r): r is SwapRecord =>
        r && typeof r.id === "string" && typeof r.at === "string" && typeof r.from === "string" && typeof r.to === "string" && ["pending", "confirmed", "failed", "simulated"].includes(r.status),
    );
  } catch {
    return [];
  }
}

/** Adds or replaces a record (by id), newest first, capped. */
export function upsertRecord(list: SwapRecord[], record: SwapRecord): SwapRecord[] {
  const rest = list.filter((r) => r.id !== record.id);
  return [record, ...rest].sort((a, b) => b.at.localeCompare(a.at)).slice(0, HISTORY_LIMIT);
}

export function readHistory(wallet: string): SwapRecord[] {
  try {
    return parseHistory(localStorage.getItem(swapHistoryKey(wallet)));
  } catch {
    return [];
  }
}
export function writeHistory(wallet: string, list: SwapRecord[]) {
  try {
    localStorage.setItem(swapHistoryKey(wallet), JSON.stringify(list));
  } catch {
    /* history lasts for this visit only */
  }
}
