"use client";
import { Copy, DownloadSimple, MagnifyingGlass, X } from "@phosphor-icons/react";
import Link from "next/link";
import { useMemo, useState } from "react";
import type { DtfPortfolio } from "@/domain/dtf-portfolio";
import { timeAgo } from "@/domain/dtf-workspace";
import { formatCount } from "@/domain/format";
import { strategyHref } from "@/domain/routes";
import { transactionHistory, type TxDtf, type TxRow, type TxStatus } from "@/domain/tx-history";
import type { WithdrawalRequest } from "@/domain/withdrawals";
import { usdAsToken } from "./dtf-shared";
import { useApp } from "./provider";
import { EmptyState, NetworkIcon, SortableTh, sortRows, type SortState } from "./ui";

/*
 * The subscriber's own deposits and withdrawals. Same look and behaviour as the manager's
 * Transactions tab (filters, search, sortable headers, CSV export, Load more).
 */

type Filter = "all" | TxRow["kind"];
type SortKey = "type" | "dtf" | "amount" | "status" | "network" | "time";
const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "deposit", label: "Deposits" },
  { id: "withdraw", label: "Withdrawals" },
];
const KIND: Record<TxRow["kind"], { label: string; cls: string }> = {
  deposit: { label: "Deposit", cls: "deposit" },
  withdraw: { label: "Withdrawal", cls: "withdrawal" },
};
/** Status pill tone; settled transactions stay quiet like the manager table's Confirmed rows. */
const STATUS_TONE: Record<TxStatus, string> = {
  Confirmed: "done",
  Completed: "done",
  Claimed: "done",
  "Ready to claim": "ready",
  Processing: "pending",
  "In cooldown": "pending",
  Cancelled: "cancelled",
};
const short = (v: string) => (v.length > 12 ? `${v.slice(0, 6)}…${v.slice(-4)}` : v);
const dateOnly = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });

export function TransactionHistory({
  portfolio,
  requests,
  dtfs,
  wallet,
  network,
  embedded = false,
}: {
  embedded?: boolean;
  portfolio: DtfPortfolio;
  requests: WithdrawalRequest[];
  dtfs: TxDtf[];
  wallet: string;
  network: string;
}) {
  const app = useApp();
  const [now] = useState(() => Date.now());
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState(10);
  const [sort, setSort] = useState<SortState<SortKey>>(null);
  const all = useMemo(
    () => transactionHistory(portfolio, requests, dtfs, wallet).filter((r) => network === "All Chains" || r.network === network),
    [portfolio, requests, dtfs, wallet, network],
  );
  const q = query.trim().toLowerCase();
  const rows = sortRows(
    all.filter((r) => (filter === "all" || r.kind === filter) && (!q || r.hash.toLowerCase().includes(q) || r.id.toLowerCase().includes(q) || r.dtfName.toLowerCase().includes(q))),
    sort,
    (r, key) =>
      key === "type" ? KIND[r.kind].label : key === "dtf" ? r.dtfName : key === "amount" ? (r.kind === "deposit" ? r.usd : -r.usd) : key === "status" ? r.status : key === "network" ? r.network : Date.parse(r.at),
  );
  const visible = rows.slice(0, shown);

  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      app.toast("Transaction hash copied.");
    } catch {
      app.toast("Couldn't copy. Select the hash and copy it manually.");
    }
  }

  function exportCsv() {
    const csv = [
      ["Transaction ID", "Type", "Method", "DTF", "Amount", "Asset", "Amount USD", "Status", "Network", "Tx hash", "Time UTC"],
      ...rows.map((r) => [r.id, KIND[r.kind].label, r.method ?? "", r.dtfName, usdAsToken(r.usd, r.asset).replace(/[^\d.,]/g, ""), r.asset, r.kind === "deposit" ? r.usd : -r.usd, r.status, r.network, r.hash, r.at]),
    ]
      .map((row) => row.map((v) => `"${String(v).replaceAll('"', '""')}"`).join(","))
      .join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "my-dtf-transactions.csv";
    a.click();
    URL.revokeObjectURL(url);
    app.toast(`${rows.length} transactions exported.`);
  }

  return (
    <section className={embedded ? "tx-history embedded" : "tx-history"} aria-label={embedded ? `Transactions (${all.length})` : undefined} aria-labelledby={embedded ? undefined : "tx-history-title"}>
      {!embedded && (
        <div className="positions-table-head">
          <h2 id="tx-history-title">
            Transaction history <span className="muted">({all.length})</span>
          </h2>
        </div>
      )}
      {!all.length ? (
        <EmptyState title="No transactions yet" description="Your deposits and withdrawals show here, with their status and transaction hash." href="/app/strategies/" label="Explore DTFs" />
      ) : (
        <div className="dtfw-tx">
          <div className="dtfw-toolbar">
            <div className="dtfw-filter" role="group" aria-label="Transaction type">
              {FILTERS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  aria-pressed={filter === f.id}
                  onClick={() => {
                    setFilter(f.id);
                    setShown(10);
                  }}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <label className="dtfw-search">
              <MagnifyingGlass size={15} aria-hidden="true" />
              <input aria-label="Search DTF, ID or tx hash" placeholder="Search DTF, ID or tx hash" value={query} onChange={(e) => setQuery(e.target.value)} />
              {query && (
                <button type="button" aria-label="Clear search" onClick={() => setQuery("")}>
                  <X size={13} />
                </button>
              )}
            </label>
            <button type="button" className="button" onClick={exportCsv} disabled={!rows.length}>
              <DownloadSimple size={16} /> Export CSV
            </button>
          </div>
          <div className="panel dtfw-table-wrap">
            <table className="dtfw-table dtfw-ledger tx-ledger">
              <thead>
                <tr>
                  <SortableTh col="type" label="type" sort={sort} onSort={setSort} firstDir="asc">Type</SortableTh>
                  <SortableTh col="dtf" label="DTF" sort={sort} onSort={setSort} firstDir="asc">DTF</SortableTh>
                  <SortableTh col="amount" label="amount" sort={sort} onSort={setSort}>Amount</SortableTh>
                  <SortableTh col="status" label="status" sort={sort} onSort={setSort} firstDir="asc">Status</SortableTh>
                  <SortableTh col="network" label="network" sort={sort} onSort={setSort} firstDir="asc">Network</SortableTh>
                  <th scope="col">Tx hash</th>
                  <SortableTh col="time" label="time" sort={sort} onSort={setSort}>Time</SortableTh>
                </tr>
              </thead>
              <tbody>
                {visible.map((r) => (
                  <tr key={`${r.kind}:${r.hash}:${r.at}`}>
                    <td>
                      <span className={`dtfw-kind ${KIND[r.kind].cls}`}>{KIND[r.kind].label}</span>
                      {r.method && <small className="tx-sub">{r.method === "instant" ? "Instant" : "Standard"}</small>}
                    </td>
                    <td>
                      <Link className="tx-dtf" href={strategyHref(r.dtfId)}>{r.dtfName}</Link>
                      <small className="tx-sub mono">{r.id}</small>
                    </td>
                    <td className={`mono ${r.status === "Cancelled" ? "muted" : r.kind === "deposit" ? "positive" : "negative"}`}>
                      {r.kind === "deposit" ? "+" : "−"}
                      {usdAsToken(r.usd, r.asset)}
                    </td>
                    <td>
                      <span className={`tx-status ${STATUS_TONE[r.status]}`}>{r.status}</span>
                      {r.dueAt && r.status === "In cooldown" && <small className="tx-sub">Due {dateOnly(r.dueAt)}</small>}
                    </td>
                    <td>
                      <span className="dtfw-net">
                        <NetworkIcon network={r.network} size={14} /> {r.network}
                      </span>
                    </td>
                    <td>
                      <span className="dtfw-addr mono" title={r.hash}>
                        {short(r.hash)}
                        <button type="button" aria-label={`Copy transaction hash for ${r.id}`} onClick={() => copy(r.hash)}>
                          <Copy size={12} />
                        </button>
                      </span>
                    </td>
                    <td>
                      <time dateTime={r.at} title={new Date(r.at).toLocaleString()}>
                        {timeAgo(r.at, now)}
                      </time>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!visible.length && (
              <div className="dtfw-empty">
                <MagnifyingGlass size={18} /> No matching transactions. Clear the filter or search for another DTF.
              </div>
            )}
          </div>
          <div className="dtfw-foot">
            <span>
              Showing {visible.length} of {formatCount(rows.length)} · simulated preview data
            </span>
            {shown < rows.length && (
              <button type="button" className="button small" onClick={() => setShown((n) => n + 10)}>
                Load more
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
