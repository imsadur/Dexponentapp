/**
 * A subscriber's own transaction history: every deposit and withdrawal from their portfolio ledger,
 * with withdrawal status taken from the matching withdrawal request. Preview data: hashes are simulated.
 */
import type { DtfPortfolio } from "./dtf-portfolio";
import { demoTxId } from "./dtf";
import { isProcessing, type WithdrawalKind, type WithdrawalRequest } from "./withdrawals";

export type TxStatus = "Confirmed" | "Completed" | "Processing" | "In cooldown" | "Ready to claim" | "Claimed" | "Cancelled";

export type TxRow = {
  /** Short reference shown to the subscriber, e.g. DEP-3F9A21. */
  id: string;
  kind: "deposit" | "withdraw";
  /** Withdrawals only. */
  method?: WithdrawalKind;
  dtfId: string;
  dtfName: string;
  network: string;
  asset: string;
  /** USD at transaction time. Deposits: amount paid in. Withdrawals: amount the subscriber receives. */
  usd: number;
  at: string;
  hash: string;
  status: TxStatus;
  /** Withdrawals in cooldown: when the funds are due. */
  dueAt?: string;
};

export type TxDtf = { id: string; name: string; network: string; baseAsset: string };

const isHash = (ref: string) => ref.length >= 32;
const shortRef = (kind: TxRow["kind"], hash: string) => `${kind === "deposit" ? "DEP" : "WDR"}-${hash.replace(/^0x/, "").slice(0, 6).toUpperCase()}`;

function withdrawStatus(r: WithdrawalRequest | undefined): TxStatus {
  // Older withdrawals were paid straight to the wallet, without a request.
  if (!r) return "Completed";
  if (r.status === "cancelled") return "Cancelled";
  if (r.status === "pending") return isProcessing(r) ? "Processing" : "In cooldown";
  return r.credited ? "Claimed" : "Ready to claim";
}

/** Newest first. Cancelled withdrawals stay listed (their ledger entry is removed when cancelled). */
export function transactionHistory(portfolio: DtfPortfolio, requests: WithdrawalRequest[], dtfs: TxDtf[], wallet: string): TxRow[] {
  const byId = new Map(dtfs.map((d) => [d.id, d]));
  const mine = requests.filter((r) => !r.sample && r.lp.toLowerCase() === wallet.toLowerCase());
  const requestByRef = new Map(mine.map((r) => [r.id, r]));
  const rows: TxRow[] = portfolio.ledger.map((e, i) => {
    const dtf = byId.get(e.dtfId);
    const network = dtf?.network ?? "Base";
    const hash = isHash(e.ref) ? e.ref : demoTxId(network, `${e.dtfId}:${e.kind}:${e.at}:${i}`);
    const request = e.kind === "withdraw" ? requestByRef.get(e.ref) : undefined;
    return {
      id: shortRef(e.kind, hash),
      kind: e.kind,
      ...(request ? { method: request.kind } : {}),
      dtfId: e.dtfId,
      dtfName: dtf?.name ?? request?.dtfName ?? "DTF",
      network,
      asset: request?.asset ?? dtf?.baseAsset ?? "USDC",
      usd: e.usd,
      at: e.at,
      hash,
      status: e.kind === "deposit" ? "Confirmed" : withdrawStatus(request),
      ...(request?.status === "pending" ? { dueAt: request.dueAt } : {}),
    };
  });
  for (const r of mine) {
    if (r.status !== "cancelled") continue;
    const dtf = byId.get(r.dtfId);
    rows.push({
      id: shortRef("withdraw", r.id),
      kind: "withdraw",
      method: r.kind,
      dtfId: r.dtfId,
      dtfName: dtf?.name ?? r.dtfName,
      network: dtf?.network ?? "Base",
      asset: r.asset,
      usd: r.netUsd,
      at: r.requestedAt,
      hash: r.id,
      status: "Cancelled",
    });
  }
  return rows.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}
