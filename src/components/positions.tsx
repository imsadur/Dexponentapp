"use client";
import { ArrowClockwise, ArrowDown, ArrowRight, ArrowUp, CaretRight, CheckCircle, DotsThreeVertical, MagnifyingGlass, Plus, Stack, Wallet, WarningCircle } from "@phosphor-icons/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { dtfDirectory, filterDtfs, type PublicDtf } from "@/domain/dtf";
import {
  formatCount,
  formatDate,
  formatPct,
  formatSignedPct,
  formatSignedUsd,
  formatUsd,
  formatUsdCompact,
  formatUsdPrecise,
  MISSING,
  toneOf,
} from "@/domain/format";
import { lpSummary, type ReturnMetric } from "@/domain/position-metrics";
import { isManagedFarm, lpRows, managerRows, type LpRow, type ManagerRow } from "@/domain/positions";
import { farmDetailHref, strategyHref } from "@/domain/routes";
import type { StrategyType } from "@/domain/strategy";
import { DtfLogo, typeLabel } from "./dtf-shared";
import { useApp } from "./provider";
import { useDtfPortfolio } from "./use-dtf-portfolio";
import { ConnectWalletButton, ManagerNudge } from "./sign-in-gate";
import { PreviewScenarioBar } from "./preview-scenarios";
import { PageSkeleton } from "./loaders";
import { LabelTip, Metric, NetworkIcon, PageHeading, Tip } from "./ui";
import { useWithdrawals } from "./use-withdrawals";
import { LpWithdrawalsPanel, useClaimWithdrawals } from "./withdrawal-ui";
import { isClaimable, type WithdrawalRequest } from "@/domain/withdrawals";
import { EarningsDialog, useEarnings } from "./earnings-card";
import { keyStats } from "@/domain/key-stats";
import type { DtfPortfolio } from "@/domain/dtf-portfolio";
import { TransactionHistory } from "./tx-history";
import { MyPosts } from "./dtf-community";

type TypeFilter = StrategyType | "ALL";

/** Search and type filters only earn their space once a list is long. */
const FILTER_THRESHOLD = 8;
const SMALL_BALANCE = 1;

const typeFilters: TypeFilter[] = ["ALL", "PERPETUAL", "SPOT", "INDEX", "DEGEN", "REBALANCED", "SUPER"];
const typeFilterLabel: Record<TypeFilter, string> = { ALL: "All types", PERPETUAL: "Perp", SPOT: "Spot", INDEX: "Index", DEGEN: "Degen", REBALANCED: "Rebalanced", SUPER: "Super" };
const shortDate = (iso: string) => formatDate(iso);
export const positionsDetailHref = (id: string, view: "position" | "manage", extra = "") =>
  `${strategyHref(id)}&view=${view}&from=${view === "manage" ? "manager" : "lp"}${extra}`;
const matches = (dtf: Pick<PublicDtf, "name" | "symbol" | "type">, type: TypeFilter, query: string) => {
  const q = query.trim().replace(/^\$/, "").toLowerCase();
  return (type === "ALL" || dtf.type === type) && (!q || dtf.name.toLowerCase().includes(q) || dtf.symbol.toLowerCase().includes(q));
};

/** Positions data and the roles the signed-in user plays. */
export function usePortfolioRoles(network: string) {
  const app = useApp();
  // Both sides follow the connected wallet; signing in is only needed to launch a DTF.
  const { portfolio, connected, wallet, loaded, error: portfolioError, retry: retryPortfolio } = useDtfPortfolio();
  // `?state=error` previews the failed-load state (QA / design review); "Try again" clears it.
  const [forcedError, setForcedError] = useState(false);
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("state") === "error") setForcedError(true);
  }, []);
  const signedIn = Boolean(app.session);
  const [now, setNow] = useState(() => Date.now());
  const managedIds = useMemo(() => new Set(app.myFarms.filter(isManagedFarm).map((f) => f.id)), [app.myFarms]);
  const directory = useMemo(() => filterDtfs(dtfDirectory(app.farms, app.profile.name), { network }), [app.farms, app.profile.name, network]);
  const lp = useMemo(() => lpRows(portfolio, directory, now, managedIds), [portfolio, directory, now, managedIds]);
  // Only DTFs this wallet manages (see ownsFarm).
  const managed = useMemo(
    () => (connected ? managerRows(app.myFarms, app.profile.name, portfolio, now, network) : []),
    [connected, app.myFarms, app.profile.name, portfolio, now, network],
  );
  // Every DTF (any network) so transaction history can name DTFs outside the current filter.
  const allDtfs = useMemo(() => dtfDirectory(app.farms, app.profile.name), [app.farms, app.profile.name]);
  return {
    portfolio,
    allDtfs,
    network,
    ready: app.ready && loaded,
    signedIn,
    connected,
    wallet,
    isLP: lp.length > 0,
    isManager: managed.length > 0,
    lp,
    managed,
    directory,
    now,
    refresh: () => setNow(Date.now()),
    /** A wallet is connected but its data couldn't be read: show the failed-load state, not zeros. */
    lpFailed: connected && (portfolioError || forcedError),
    managerFailed: connected && (app.farmsLoadError || forcedError),
    retry: () => {
      setForcedError(false);
      retryPortfolio();
      if (app.farmsLoadError) app.reloadFarms();
      setNow(Date.now());
    },
  };
}

type Role = "lp" | "manager";
const ROLE_KEY = "fm:positions-view";
const roleLabel: Record<Role, string> = { lp: "Subscriber", manager: "Manager" };

/**
 * Positions, split by role: what you hold as an LP, and the DTFs you run as a manager
 * (yield generated and fees earned per DTF). The tab persists in ?view= and across visits.
 */
export function Positions({ network }: { network: string }) {
  const data = usePortfolioRoles(network);
  const [chosen, setChosen] = useState<Role | null>(null);
  const tabRefs = useRef<Record<Role, HTMLButtonElement | null>>({ lp: null, manager: null });

  useEffect(() => {
    const view = new URLSearchParams(window.location.search).get("view");
    if (view === "lp" || view === "manager") return setChosen(view);
    try {
      const stored = localStorage.getItem(ROLE_KEY);
      if (stored === "lp" || stored === "manager") setChosen(stored);
    } catch {
      /* storage blocked: default tab */
    }
  }, []);

  if (!data.ready) return <PositionsSkeleton />;
  // Default to the side where the user has something; LP otherwise.
  const role: Role = chosen ?? (!data.isLP && data.isManager ? "manager" : "lp");
  const choose = (next: Role) => {
    setChosen(next);
    try {
      localStorage.setItem(ROLE_KEY, next);
    } catch {
      /* not critical */
    }
    const url = new URL(window.location.href);
    url.searchParams.set("view", next);
    window.history.replaceState(null, "", url);
  };
  const onTabKey = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const next: Role = event.key === "Home" ? "lp" : event.key === "End" ? "manager" : role === "lp" ? "manager" : "lp";
    choose(next);
    tabRefs.current[next]?.focus();
  };

  return (
    <div className="positions-page">
      <PreviewScenarioBar />
      <PageHeading
        title="Positions"
        description={role === "lp" ? "DTFs you've invested in" : "Yield and fees for DTFs you manage"}
        action={
          role === "lp" ? (
            <Link className="button primary" href="/app/strategies/">
              Explore DTFs
            </Link>
          ) : (
            <Link className="button primary" href="/app/farms/new/">
              <Plus size={16} /> Create DTF
            </Link>
          )
        }
      />
      <div className="tabs positions-tabs" role="tablist" aria-label="Positions by role">
        {(["lp", "manager"] as Role[]).map((value) => (
          <button
            key={value}
            ref={(el) => {
              tabRefs.current[value] = el;
            }}
            role="tab"
            id={`positions-tab-${value}`}
            aria-selected={role === value}
            aria-controls="positions-panel"
            tabIndex={role === value ? 0 : -1}
            className={role === value ? "active" : ""}
            onClick={() => choose(value)}
            onKeyDown={onTabKey}
          >
            {roleLabel[value]}
          </button>
        ))}
      </div>
      <div role="tabpanel" id="positions-panel" aria-labelledby={`positions-tab-${role}`}>
        {role === "lp" ? (
          <LpView rows={data.lp} directory={data.directory} now={data.now} connected={data.connected} wallet={data.wallet} failed={data.lpFailed} onRetry={data.retry} portfolio={data.portfolio} allDtfs={data.allDtfs} network={data.network} />
        ) : (
          <ManagerView rows={data.managed} now={data.now} connected={data.connected} failed={data.managerFailed} onRetry={data.retry} />
        )}
      </div>
      {data.connected && <PricesUpdated at={data.now} onRefresh={data.refresh} />}
    </div>
  );
}

/* --------------------------------- States --------------------------------- */

function PositionsSkeleton() {
  return <PageSkeleton variant="table" label="Loading positions" />;
}

function PricesUpdated({ at, onRefresh }: { at: number; onRefresh: () => void }) {
  const [clock, setClock] = useState(at);
  useEffect(() => {
    setClock(Date.now());
    const id = window.setInterval(() => setClock(Date.now()), 10_000);
    return () => window.clearInterval(id);
  }, [at]);
  const seconds = Math.max(0, Math.round((clock - at) / 1000));
  const stale = seconds > 300;
  const ago = seconds < 60 ? `${seconds}s ago` : `${Math.floor(seconds / 60)}m ago`;
  return (
    <p className={`positions-updated ${stale ? "stale" : ""}`}>
      {stale && <WarningCircle size={13} aria-hidden="true" />}
      Updated {ago}
      {stale && " · may be out of date"}
      <button className="text-link" onClick={onRefresh}>
        <ArrowClockwise size={12} /> Refresh
      </button>
    </p>
  );
}

/* --------------------------------- Shared --------------------------------- */

function Toolbar({ type, setType, query, setQuery, label }: { type: TypeFilter; setType: (t: TypeFilter) => void; query: string; setQuery: (q: string) => void; label: string }) {
  return (
    <div className="dtf-toolbar positions-toolbar">
      <div className="dtf-segment" role="group" aria-label="Filter by strategy type">
        {typeFilters.map((value) => (
          <button key={value} aria-pressed={type === value} onClick={() => setType(value)}>
            {typeFilterLabel[value]}
          </button>
        ))}
      </div>
      <label className="dtf-search">
        <MagnifyingGlass size={16} />
        <span className="sr-only">{label}</span>
        <input type="search" placeholder="Search name or $ticker" value={query} onChange={(event) => setQuery(event.target.value)} />
      </label>
    </div>
  );
}

function DtfCell({ dtf, href, children }: { dtf: PublicDtf; href: string; children?: ReactNode }) {
  return (
    <span className="farm-name positions-dtf">
      <DtfLogo dtf={dtf} />
      <span>
        <Link href={href} onClick={(event) => event.stopPropagation()}>
          <strong>{dtf.name}</strong>
        </Link>
        <small>
          <span className={`strategy-tag ${dtf.type.toLowerCase()}`}>{typeLabel[dtf.type]}</span>
          <span className="dtf-ticker">${dtf.symbol}</span>
          <span className="positions-chain" title={dtf.network}>
            <NetworkIcon network={dtf.network} size={12} />
            <span className="sr-only">{dtf.network}</span>
          </span>
          {children}
        </small>
      </span>
    </span>
  );
}

export function Signed({ value, compact = false }: { value: number | null; compact?: boolean }) {
  if (value === null) return <Missing />;
  return <span className={toneOf(value) ?? ""}>{formatSignedUsd(value, compact)}</span>;
}

export function Pct({ value }: { value: number | null }) {
  if (value === null) return <Missing />;
  return <span className={toneOf(value) ?? ""}>{formatSignedPct(value)}</span>;
}

export function Missing({ why = "Price unavailable" }: { why?: string }) {
  return (
    <Tip tip={why} className="muted">
      {MISSING}
    </Tip>
  );
}

export function ReturnCell({ ret }: { ret: ReturnMetric }) {
  if (ret.value === null) return <Missing why="Not enough history" />;
  return (
    <Tip tip={ret.kind === "apy" ? "Annualised from the trailing 7 days" : "Not annualised: this DTF is under 90 days old"}>
      <span className="positions-stack">
        <span className={ret.kind === "apy" ? "" : toneOf(ret.value) ?? ""}>{ret.kind === "apy" ? formatPct(ret.value) : formatSignedPct(ret.value)}</span>
        <small>{ret.kind === "apy" ? "APY" : "since launch"}</small>
      </span>
    </Tip>
  );
}

/* ----------------------------------- LP ----------------------------------- */

function LpView({
  rows,
  directory,
  now,
  connected,
  wallet,
  failed = false,
  onRetry,
  portfolio,
  allDtfs,
  network,
}: {
  rows: LpRow[];
  directory: PublicDtf[];
  now: number;
  connected: boolean;
  wallet: string;
  failed?: boolean;
  onRetry: () => void;
  portfolio: DtfPortfolio;
  allDtfs: PublicDtf[];
  network: string;
}) {
  const router = useRouter();
  const withdrawals = useWithdrawals();
  const claim = useClaimWithdrawals();
  // This wallet's withdrawals per DTF: in cooldown (a pill) and ready to claim (a pill and the Claim action).
  const pendingByDtf = new Map<string, number>();
  const claimableByDtf = new Map<string, WithdrawalRequest[]>();
  for (const r of withdrawals.requests) {
    if (!connected || r.lp.toLowerCase() !== wallet.toLowerCase()) continue;
    if (r.status === "pending") pendingByDtf.set(r.dtfId, (pendingByDtf.get(r.dtfId) ?? 0) + r.netUsd);
    else if (isClaimable(r)) claimableByDtf.set(r.dtfId, [...(claimableByDtf.get(r.dtfId) ?? []), r]);
  }
  const claimTotal = (id: string) => (claimableByDtf.get(id) ?? []).reduce((sum, r) => sum + r.netUsd, 0);
  const [type, setType] = useState<TypeFilter>("ALL");
  const [query, setQuery] = useState("");
  const [showClosed, setShowClosed] = useState(false);
  const [hideSmall, setHideSmall] = useState(false);

  const summary = lpSummary(rows);
  const empty = rows.length === 0;
  // No wallet, or the positions failed to load: same cards showing "—" (never a misleading $0).
  const visitor = !connected || failed;
  const open = rows.filter((r) => !r.closed);
  const closedCount = rows.length - open.length;
  const base = (showClosed ? rows : open).filter((r) => !hideSmall || r.closed || r.value === null || r.value >= SMALL_BALANCE);
  const filtered = open.length > FILTER_THRESHOLD;
  const shown = filtered ? base.filter((r) => matches(r.dtf, type, query)) : base;
  const withdrawableDiffers = Math.abs(summary.withdrawable - summary.value) >= 0.005;
  const nextUnlock = open.filter((r) => r.lockedUntil).sort((a, b) => Date.parse(a.lockedUntil!) - Date.parse(b.lockedUntil!))[0];

  return (
    <section id="dtf-positions" className="positions-section" aria-label="Your DTF holdings">
      {connected && (
        <p className="positions-wallet">
          Showing positions for <span className="mono">{wallet.slice(0, 6)}…{wallet.slice(-4)}</span>
          <span aria-hidden="true"> · </span>
          <Link className="text-link" href="/app/settings/wallet/">
            Switch wallet
          </Link>
        </p>
      )}
      {summary.excluded > 0 && (
        <p className="positions-warning" role="status">
          <WarningCircle size={14} /> {summary.excluded} position{summary.excluded === 1 ? "" : "s"} excluded: price unavailable
        </p>
      )}
      <div className="overview-metrics capital-metrics positions-metrics">
        <Metric
          label={<LabelTip label="Portfolio value">Sum of shares × PPS (price per share) across open positions. Positions without a price are left out.</LabelTip>}
          value={visitor ? MISSING : formatUsd(summary.value)}
          caption={
            visitor ? (failed ? "Couldn't load positions" : "Connect a wallet to see your value") : <>
              <Signed value={summary.change24h} /> (<Pct value={summary.change24hPct ?? (empty ? 0 : null)} />) 24h
              {withdrawableDiffers && (
                <span className="positions-sub">
                  {formatUsd(summary.withdrawable)} withdrawable{nextUnlock ? ` · rest unlocks ${shortDate(nextUnlock.lockedUntil!)}` : ""}
                </span>
              )}
            </>
          }
        />
        <Metric
          label={<LabelTip label="Net deposited">{`Deposited ${formatUsd(summary.deposited)} − withdrawn ${formatUsd(summary.withdrawn)}, in USD at the time of each transaction.`}</LabelTip>}
          value={visitor ? MISSING : formatUsd(summary.netDeposited)}
          caption={visitor ? "Deposits minus withdrawals" : `${formatUsd(summary.deposited)} in · ${formatUsd(summary.withdrawn)} out`}
        />
        <Metric
          label={<LabelTip label="Total P&L">{`Value + withdrawn − deposited. The % is over total deposits. Realised ${formatSignedUsd(summary.realizedPnl)}, unrealised ${formatSignedUsd(summary.unrealizedPnl)}.`}</LabelTip>}
          value={visitor ? MISSING : formatSignedUsd(summary.totalPnl)}
          suffix={visitor ? undefined : `(${formatSignedPct(summary.totalPnlPct ?? 0, 1)})`}
          tone={visitor ? undefined : toneOf(summary.totalPnl)}
          caption={visitor ? "Realised and unrealised" : `Realised ${formatSignedUsd(summary.realizedPnl)} · unrealised ${formatSignedUsd(summary.unrealizedPnl)}`}
        />
        <Metric
          label={<LabelTip label="Avg return">Value-weighted. APY for DTFs 90+ days old; return since launch (not annualised) for younger DTFs.</LabelTip>}
          value={visitor ? MISSING : summary.avgReturn === null ? (empty ? formatPct(0) : MISSING) : formatPct(summary.avgReturn)}
          tone={summary.avgReturn !== null && summary.avgReturn < 0 ? "negative" : undefined}
          caption="value-weighted · APY or since launch"
        />
      </div>

      {connected && !failed && <LpWithdrawalsPanel wallet={wallet} />}

      <div className="positions-table-head">
        <h2>
          Positions <span className="muted">({open.length})</span>
        </h2>
        {!empty && !failed && <div className="positions-toggles">
          {closedCount > 0 && (
            <label>
              <input type="checkbox" checked={showClosed} onChange={(e) => setShowClosed(e.target.checked)} /> Show closed positions ({closedCount})
            </label>
          )}
          <label>
            <input type="checkbox" checked={hideSmall} onChange={(e) => setHideSmall(e.target.checked)} /> Hide small balances (&lt; $1)
          </label>
        </div>}
      </div>
      {filtered && <Toolbar type={type} setType={setType} query={query} setQuery={setQuery} label="Search your positions" />}

      {failed ? (
        <EmptyTable columns={LP_COLUMNS}>
          <LoadError onRetry={onRetry} />
        </EmptyTable>
      ) : empty ? (
        <EmptyTable columns={LP_COLUMNS}>
          <DepositNudge connected={connected} />
        </EmptyTable>
      ) : !shown.length ? (
        <div className="empty-state positions-nomatch">
          <h3>No positions match</h3>
          <p>Try another filter, or show small balances again.</p>
          <button
            className="button"
            onClick={() => {
              setType("ALL");
              setQuery("");
              setHideSmall(false);
            }}
          >
            Clear filters
          </button>
        </div>
      ) : (
        <div className="farm-table-wrap positions-table-wrap">
          <table className="farm-table positions-table">
            <thead>
              <tr>
                <th scope="col">DTF</th>
                <th scope="col" className="numeric">Value</th>
                <th scope="col" className="numeric">Net deposited</th>
                <th scope="col" className="numeric">P&amp;L</th>
                <th scope="col" className="numeric">24h</th>
                <th scope="col" className="numeric">APY / Return</th>
                <th scope="col" className="positions-actions-head">Actions</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => {
                const href = positionsDetailHref(r.dtf.id, "position");
                return (
                  <tr key={r.dtf.id} className={r.closed ? "closed" : ""} onClick={() => router.push(href)}>
                    <td data-label="DTF">
                      <DtfCell dtf={r.dtf} href={href}>
                        {r.yourDtf && <span className="positions-pill own">Your DTF</span>}
                        {r.closed && <span className="positions-pill">Closed</span>}
                        {r.lockedUntil && <span className="positions-pill amber">Locked until {shortDate(r.lockedUntil)}</span>}
                        {pendingByDtf.has(r.dtf.id) && <span className="positions-pill amber">Withdrawing</span>}
                        {claimableByDtf.has(r.dtf.id) && <span className="positions-pill own">Ready to claim</span>}
                      </DtfCell>
                    </td>
                    <td className="numeric" data-label="Value">
                      {r.value === null ? (
                        <Missing />
                      ) : (
                        <Tip
                          tip={
                            r.shares !== null && r.nav !== null && !r.closed
                              ? `${r.shares.toLocaleString("en-US", { maximumFractionDigits: 6 })} shares × ${formatUsdPrecise(r.nav)} PPS = ${formatUsdPrecise(r.value)}`
                              : formatUsdPrecise(r.value)
                          }
                        >
                          {formatUsd(r.value)}
                        </Tip>
                      )}
                    </td>
                    <td className="numeric" data-label="Net deposited">
                      {formatUsd(r.netDeposited)}
                    </td>
                    <td className="numeric" data-label="P&L">
                      {r.totalPnl === null ? (
                        <Missing />
                      ) : (
                        <Tip tip={`Realised ${formatSignedUsd(r.realizedPnl)} · unrealised ${formatSignedUsd(r.unrealizedPnl)}`}>
                          <span className={`positions-stack ${toneOf(r.totalPnl) ?? ""}`}>
                            {formatSignedUsd(r.totalPnl)}
                            <small>{formatSignedPct(r.totalPnlPct)}</small>
                          </span>
                        </Tip>
                      )}
                    </td>
                    <td className="numeric" data-label="24h">
                      {r.closed ? <span className="muted">{MISSING}</span> : <Pct value={r.change24hPct} />}
                    </td>
                    <td className="numeric" data-label="APY / Return">
                      <ReturnCell ret={r.ret} />
                    </td>
                    <td className="positions-actions" data-label="Actions">
                      <RowActions
                        name={r.dtf.name}
                        depositHref={positionsDetailHref(r.dtf.id, "position", "&action=deposit")}
                        withdrawHref={r.closed ? undefined : positionsDetailHref(r.dtf.id, "position", "&action=withdraw")}
                        claimable={claimTotal(r.dtf.id)}
                        onClaim={() => claim(claimableByDtf.get(r.dtf.id) ?? [])}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {connected && !failed && <MyActivity portfolio={portfolio} requests={withdrawals.requests} dtfs={allDtfs} wallet={wallet} network={network} />}
    </section>
  );
}

/** Centered "connect your wallet" state inside an empty table: icon, title, one line, two actions. */
/**
 * Row actions behind a ⋯ button: Deposit, Withdraw and Claim. Claim is enabled only when a
 * withdrawal from this DTF is ready to claim, and claims all of them.
 */
function RowActions({
  name,
  depositHref,
  withdrawHref,
  claimable,
  onClaim,
}: {
  name: string;
  depositHref: string;
  withdrawHref?: string;
  claimable: number;
  onClaim: () => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const menuId = useId();
  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => !ref.current?.contains(event.target as Node) && setOpen(false);
    const onKey = (event: globalThis.KeyboardEvent) => event.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    // Focus the first item so the menu works from the keyboard.
    ref.current?.querySelector<HTMLElement>("[role=menuitem]")?.focus();
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
  const onMenuKey = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    const items = [...(ref.current?.querySelectorAll<HTMLElement>("[role=menuitem]:not([aria-disabled=true])") ?? [])];
    const at = items.indexOf(document.activeElement as HTMLElement);
    items[(at + (event.key === "ArrowDown" ? 1 : -1) + items.length) % items.length]?.focus();
  };
  return (
    <div className="row-actions" ref={ref} onClick={(e) => e.stopPropagation()}>
      <button
        type="button"
        className="icon-button row-actions-btn"
        aria-label={`Actions for ${name}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen((v) => !v)}
      >
        <DotsThreeVertical size={18} weight="bold" aria-hidden="true" />
        {claimable > 0 && <i className="row-actions-dot" aria-hidden="true" />}
      </button>
      {open && (
        <div className="row-actions-menu" id={menuId} role="menu" aria-label={`${name} actions`} onKeyDown={onMenuKey}>
          <Link role="menuitem" href={depositHref} onClick={() => setOpen(false)}>
            <ArrowDown size={16} aria-hidden="true" /> Deposit
          </Link>
          {withdrawHref && (
            <Link role="menuitem" href={withdrawHref} onClick={() => setOpen(false)}>
              <ArrowUp size={16} aria-hidden="true" /> Withdraw
            </Link>
          )}
          <button
            type="button"
            role="menuitem"
            aria-disabled={claimable <= 0}
            className={claimable > 0 ? "ready" : ""}
            title={claimable > 0 ? undefined : "Nothing is ready to claim yet"}
            onClick={() => {
              if (claimable <= 0) return;
              setOpen(false);
              onClaim();
            }}
          >
            <CheckCircle size={16} aria-hidden="true" /> Claim
            <small>{claimable > 0 ? formatUsd(claimable) : "Nothing yet"}</small>
          </button>
        </div>
      )}
    </div>
  );
}

function ConnectEmpty({ icon, title, body, children }: { icon: ReactNode; title: string; body: string; children: ReactNode }) {
  return (
    <div className="connect-empty">
      <span className="connect-empty-icon" aria-hidden="true">{icon}</span>
      <h3>{title}</h3>
      <p>{body}</p>
      <div className="connect-empty-actions">
        <ConnectWalletButton />
        {children}
      </div>
    </div>
  );
}

/**
 * Failed-load state inside an empty table: what happened, what to do, and a retry. "Try again"
 * shows a short pending state so the click visibly does something even when it fails again.
 */
function LoadError({ onRetry }: { onRetry: () => void }) {
  const [pending, setPending] = useState(false);
  useEffect(() => {
    if (!pending) return;
    const timer = window.setTimeout(() => {
      onRetry();
      setPending(false);
    }, 600);
    return () => window.clearTimeout(timer);
  }, [pending, onRetry]);
  return (
    <div className="connect-empty load-error" role="alert">
      <span className="connect-empty-icon" aria-hidden="true">
        <WarningCircle size={20} />
      </span>
      <h3>We couldn&apos;t load your DTFs</h3>
      <p>Check your connection and try again.</p>
      <div className="connect-empty-actions">
        <button type="button" className="button" onClick={() => setPending(true)} disabled={pending} aria-busy={pending}>
          <ArrowClockwise size={15} className={pending ? "spin" : undefined} /> {pending ? "Trying again…" : "Try again"}
        </button>
      </div>
    </div>
  );
}

const LP_COLUMNS = ["DTF", "Value", "Net deposited", "P&L", "24h", "APY / Return", "Actions"];
const MANAGER_COLUMNS = ["DTF", "NAV", "Return", "Fees earned"];

/** The table's header with a nudge in place of rows, so an empty page keeps its structure. */
function EmptyTable({ columns, children }: { columns: string[]; children: ReactNode }) {
  return (
    <div className="farm-table-wrap positions-table-wrap positions-empty-table">
      <table className="farm-table positions-table">
        <thead>
          <tr>
            {columns.map((c, i) => (
              <th key={c} scope="col" className={i ? "numeric" : undefined}>
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr>
            <td colSpan={columns.length}>{children}</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

/** Empty LP state: same page structure, with a nudge toward any DTF (not only ones you manage). */
function DepositNudge({ connected }: { connected: boolean }) {
  return (
    <div className="connect-empty">
      <span className="connect-empty-icon" aria-hidden="true">
        <Wallet size={20} />
      </span>
      <h3>{connected ? "Make your first deposit" : "Your positions will show up here"}</h3>
      <p>
        {connected
          ? "Explore DTFs and deposit USDC to start earning. Your value, P&L and return show up here."
          : "Connect the wallet you invest with to see live value, P&L and what you can withdraw. No sign-in needed."}
      </p>
      <div className="connect-empty-actions">
        {!connected && <ConnectWalletButton />}
        <Link className={`button ${connected ? "primary" : ""}`} href="/app/strategies/">
          Explore DTFs
        </Link>
      </div>
    </div>
  );
}

/* --------------------------------- Manager -------------------------------- */

/** DTFs the user runs: the manager's fee earnings first, then each DTF's NAV, return and fees. */
function ManagerView({ rows, now, connected, failed = false, onRetry }: { rows: ManagerRow[]; now: number; connected: boolean; failed?: boolean; onRetry: () => void }) {
  const router = useRouter();
  const live = rows.filter((r) => r.live);
  const liveDtfs = useMemo(() => rows.filter((r) => r.live).map((r) => r.dtf), [rows]);
  const earnings = useEarnings(liveDtfs, now);
  const stats = useMemo(() => keyStats(liveDtfs, now), [liveDtfs, now]);
  const [showEarnings, setShowEarnings] = useState(false);
  const zero = !connected || !live.length;
  const ready = connected && !failed;
  const has = ready && !zero;
  // Before there's data, every stat says why it's empty.
  const emptyCaption = !connected ? "Connect a wallet to see your DTFs" : failed ? "Couldn't load your DTFs" : "Appears once a DTF is live";
  const pct30 = (pct: number | null) => (pct === null ? "Since launch" : <><span className={toneOf(pct) ?? ""}>{formatSignedPct(pct)}</span> 30D</>);

  return (
    <section className="positions-section" aria-label="DTFs you manage">
      {/* Same figures as Key stats on the manager Overview, across all live DTFs. */}
      <section className="overview-metrics capital-metrics positions-metrics manager-stats" aria-label="Your DTFs at a glance">
        <Metric
          label={<LabelTip label="NAV">Net asset value of your live DTFs, to date. Withdrawal amounts are not counted in NAV.</LabelTip>}
          value={has ? formatUsdCompact(stats.nav) : MISSING}
          caption={has ? pct30(stats.navPct) : emptyCaption}
        />
        <Metric
          label={<LabelTip label="Total yield generated">Yield your live DTFs earned for subscribers since launch, before fees. Can be negative. Simulated history.</LabelTip>}
          value={has ? formatSignedUsd(stats.yieldTotal, true) : MISSING}
          tone={has ? toneOf(stats.yieldTotal) : undefined}
          caption={has ? "Since launch" : emptyCaption}
        />
        <Metric
          label={<LabelTip label="Total fees earned">Your performance, management, entry and exit fees across your live DTFs since launch, less anything paid to Dexponent on withdrawals. Estimated from simulated history; not yet claimed.</LabelTip>}
          value={has ? formatUsd(Math.round(earnings.total * 100) / 100) : MISSING}
          tone={has ? "positive" : undefined}
          caption={
            has ? (
              <>
                Since launch ·{" "}
                <button type="button" className="earnings-more" onClick={() => setShowEarnings(true)} aria-haspopup="dialog">
                  View more
                </button>
              </>
            ) : (
              emptyCaption
            )
          }
        />
      </section>
      {showEarnings && <EarningsDialog earnings={earnings} scope="across your live DTFs" onClose={() => setShowEarnings(false)} byDtfLink={false} />}

      <div className="positions-table-head">
        <h2>
          DTFs <span className="muted">({formatCount(rows.length)})</span>
        </h2>
      </div>

      {failed ? (
        <EmptyTable columns={MANAGER_COLUMNS}>
          <LoadError onRetry={onRetry} />
        </EmptyTable>
      ) : !rows.length ? (
        <EmptyTable columns={MANAGER_COLUMNS}>
          {connected ? (
            <ManagerNudge connected />
          ) : (
            <ConnectEmpty
              icon={<Stack size={20} />}
              title="Your managed DTFs will show up here"
              body="Connect the wallet you manage DTFs with to see their NAV and the fees you earn."
            >
              <Link className="button" href="/app/farms/new/">
                <Plus size={15} /> Create DTF
              </Link>
            </ConnectEmpty>
          )}
        </EmptyTable>
      ) : (
        <div className="farm-table-wrap positions-table-wrap">
          <table className="farm-table positions-table">
            <thead>
              <tr>
                <th scope="col">DTF</th>
                <th scope="col" className="numeric">NAV</th>
                <th scope="col" className="numeric">Return</th>
                <th scope="col" className="numeric">Fees earned</th>
                <th scope="col">
                  <span className="sr-only">Open</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const href = farmDetailHref(r.farm.id);
                const notLive = <Missing why="Not live yet" />;
                return (
                  <tr key={r.id} onClick={() => router.push(href)}>
                    <td data-label="DTF">
                      <DtfCell dtf={r.dtf} href={href}>
                        {!r.live && <span className="positions-pill">{r.farm.status === "READY" ? "Ready" : "Not live"}</span>}
                      </DtfCell>
                    </td>
                    <td className="numeric" data-label="NAV">
                      {r.tvl === null ? notLive : <Tip tip={formatUsdPrecise(r.tvl)}>{formatUsdCompact(r.tvl)}</Tip>}
                    </td>
                    <td className="numeric" data-label="Return">{r.live ? <ReturnCell ret={r.ret} /> : notLive}</td>
                    <td className="numeric" data-label="Fees earned">{r.live ? formatUsd(r.feesEarned) : notLive}</td>
                    <td className="positions-caret">
                      <CaretRight size={14} aria-hidden="true" />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {rows.length > 0 && (
        <p className="table-footnote">Fees are estimated from each DTF&apos;s fee rates and simulated history, before anything paid to Dexponent. Nothing has been claimed.</p>
      )}
    </section>
  );
}

/** Positions → My activity: the subscriber's own transactions, and the posts they wrote on DTFs. */
function MyActivity(props: { portfolio: DtfPortfolio; requests: WithdrawalRequest[]; dtfs: PublicDtf[]; wallet: string; network: string }) {
  const [tab, setTab] = useState<"transactions" | "posts">("transactions");
  const id = useId();
  return (
    <section className="my-activity" aria-labelledby={`${id}-title`}>
      <div className="positions-table-head">
        <h2 id={`${id}-title`}>My activity</h2>
      </div>
      <div className="dtfw-filter cm-tabs" role="tablist" aria-label="My activity">
        {(["transactions", "posts"] as const).map((t) => (
          <button key={t} type="button" role="tab" id={`${id}-${t}`} aria-selected={tab === t} aria-pressed={tab === t} aria-controls={`${id}-panel`} onClick={() => setTab(t)}>
            {t === "transactions" ? "Transactions" : "Posts"}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-${tab}`}>
        {tab === "transactions" ? <TransactionHistory {...props} embedded /> : <MyPosts dtfs={props.dtfs} />}
      </div>
    </section>
  );
}
