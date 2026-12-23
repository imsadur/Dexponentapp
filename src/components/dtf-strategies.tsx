"use client";
import { CaretRight, ListBullets, MagnifyingGlass, SquaresFour, Stack, Wallet } from "@phosphor-icons/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  DTF_PAGE_SIZE,
  dtfDirectory,
  dtfReturn24h,
  dtfStats,
  filterDtfRanges,
  isReturnSort,
  NO_RANGE_FILTERS,
  type DtfRangeFilters,
  type DtfReturnSort,
  dtfTotals,
  canViewDtf,
  filterDtfs,
  sortDtfs,
  type DtfSort,
  type PublicDtf,
} from "@/domain/dtf";
import { portfolioSummary, positionValue, type DtfPortfolio } from "@/domain/dtf-portfolio";
import { formatCount, formatPct, formatSignedPct, formatSignedUsd, formatUsd, formatUsdCompact, MISSING } from "@/domain/format";
import type { ReturnMetric } from "@/domain/position-metrics";
import { dtfReturn } from "@/domain/positions";
import { strategyHref } from "@/domain/routes";
import { capitalFlow30d } from "@/domain/key-stats";
import { useDtfViewer } from "./use-dtf-viewer";
import { PrivateTag } from "./private-share";
import type { StrategyType } from "@/domain/strategy";
import { DtfLogo, ReturnFigure, typeLabel } from "./dtf-shared";
import { useApp } from "./provider";
import { useDtfPortfolio } from "./use-dtf-portfolio";
import { HighRiskTag } from "./degen-risk";
import { SortableTh, sortRows, type SortState, EmptyState, LabelTip, Metric, NetworkIcon, PageHeading } from "./ui";
import { DtfGridSkeleton, DtfListSkeleton } from "./loaders";
import { QuickDeposit } from "./quick-deposit";
import { SelectMenu, type MenuOption } from "./select-menu";
import { DtfFiltersMenu } from "./dtf-filters";

const RANK_OPTIONS: MenuOption<DtfSort>[] = [
  { value: "trending", label: "Trending" },
  { value: "views", label: "Most viewed" },
  { value: "nav", label: "Net asset value" },
  { value: "volume", label: "Volume (24h)" },
  { value: "subscribers", label: "Most subscribers" },
];
const RETURN_OPTIONS: MenuOption<DtfReturnSort>[] = [
  { value: "top", label: "24 hours" },
  { value: "ret30d", label: "30 days" },
  { value: "ret6m", label: "6 months" },
  { value: "ret1y", label: "1 year" },
  { value: "retAll", label: "All time" },
];
const RETURN_SHORT: Record<DtfReturnSort, string> = { top: "24H", ret30d: "30D", ret6m: "6M", ret1y: "1Y", retAll: "All time" };
const typeOptions: MenuOption<StrategyType | "ALL">[] = [
  { value: "ALL", label: "All types" },
  ...(["INDEX", "SPOT", "PERPETUAL", "DEGEN"] as StrategyType[]).map((t) => ({ value: t, label: typeLabel[t] })),
];
/** Stored Explore layout ("grid" or "list"). Read by the page skeleton too. */
export const VIEW_KEY = "fm:strategies-view";

export type Holding = { value: number; earned: number };
export type Perf = { ret: ReturnMetric; change24h: number };
/** Position P&L is shown to the cent; sub-cent accruals read as $0.00. */
const cents = (value: number) => Math.round(value * 100) / 100;

function holdingsFor(dtfs: PublicDtf[], portfolio: DtfPortfolio) {
  const now = Date.now();
  const map = new Map<string, Holding>();
  for (const dtf of dtfs) {
    const position = portfolio.positions[dtf.id];
    if (!position) continue;
    const value = positionValue(position, dtf.apy7d, now);
    map.set(dtf.id, { value, earned: value - position.costBasis });
  }
  return map;
}

const STATE_LINKS = [
  { label: "404", href: "/app/this-page-does-not-exist/" },
  { label: "Something went wrong", href: "/app/strategies/?preview=error" },
  { label: "Unable to load", href: "/app/strategies/?preview=load-failed" },
  { label: "Offline", href: "/app/strategies/?preview=offline" },
  { label: "Loading", href: "/app/strategies/?preview=loading" },
];

export function DtfStrategies({ network }: { network: string }) {
  const app = useApp();
  const { portfolio, connected } = useDtfPortfolio();
  const [sort, setSort] = useState<DtfSort>("trending");
  // A list-header sort (NAV, Return, Target APR) overrides Trending / Top 24H until one of those is picked again.
  const [colSort, setColSort] = useState<ColSort>(null);
  const [lastRank, setLastRank] = useState<DtfSort>("trending");
  const [lastReturn, setLastReturn] = useState<DtfReturnSort>("top");
  const [type, setType] = useState<StrategyType | "ALL">("ALL");
  const [ranges, setRanges] = useState<DtfRangeFilters>(NO_RANGE_FILTERS);
  const [query, setQuery] = useState("");
  // Narrow the list to what's mine: DTFs I hold a position in, or DTFs I created.
  const [scope, setScope] = useState<"all" | "positions" | "created">("all");
  const [visible, setVisible] = useState(DTF_PAGE_SIZE);
  // List is the default layout; grid is the alternative.
  const [view, setView] = useState<"grid" | "list">("list");
  // Deposit from the list: a right-side order pad for this DTF.
  const [quick, setQuick] = useState<PublicDtf | null>(null);

  useEffect(() => {
    try {
      if (localStorage.getItem(VIEW_KEY) === "grid") setView("grid");
    } catch {
      /* storage unavailable: keep list */
    }
  }, []);
  // Switching layout shows that layout's shimmer briefly, so the change reads as a reload of the list.
  const [switching, setSwitching] = useState(false);
  useEffect(() => {
    if (!switching) return;
    const t = setTimeout(() => setSwitching(false), 350);
    return () => clearTimeout(t);
  }, [switching]);
  function changeView(next: "grid" | "list") {
    if (next === view) return;
    setView(next);
    setSwitching(true);
    try {
      localStorage.setItem(VIEW_KEY, next);
    } catch {
      /* preference lasts for this visit only */
    }
  }

  const viewer = useDtfViewer();
  // Private DTFs only appear for their manager and the people they invited.
  const all = useMemo(() => dtfDirectory(app.farms, app.profile.name).filter((d) => canViewDtf(d, viewer)), [app.farms, app.profile.name, viewer]);
  const createdCount = all.filter((d) => d.farmId && viewer.ownedFarmIds.has(d.farmId)).length;
  const holdings = useMemo(() => holdingsFor(all, portfolio), [all, portfolio]);
  const [now] = useState(() => Date.now());
  const perf = useMemo(() => new Map<string, Perf>(all.map((d) => [d.id, { ret: dtfReturn(d, now), change24h: dtfReturn24h(d, now) }])), [all, now]);
  const onNetwork = filterDtfs(all, { network });
  const filtered = sortDtfs(filterDtfRanges(filterDtfs(onNetwork, { query, type }), ranges, now), sort, now).filter((d) => (scope === "positions" ? holdings.has(d.id) : scope === "created" ? Boolean(d.farmId && viewer.ownedFarmIds.has(d.farmId)) : true));
  const results = sortRows(filtered, colSort, (d, key) => colValue(d, key, perf));
  const totals = dtfTotals(onNetwork, now);
  // Total capital flow (deposits + withdrawals) across every live DTF on this network. Simulated history.
  const flow = capitalFlow30d(onNetwork, now);
  const summary = useMemo(() => portfolioSummary(portfolio, all, now), [portfolio, all, now]);
  const shown = results.slice(0, visible);
  /** Value-weighted 24h change across open positions, percent. */
  const change24hPct = useMemo(() => {
    const held = summary.rows.filter((r) => r.value > 0);
    const total = held.reduce((sum, r) => sum + r.value, 0);
    return total > 0 ? held.reduce((sum, r) => sum + r.value * (perf.get(r.dtf.id)?.change24h ?? 0), 0) / total : 0;
  }, [summary.rows, perf]);

  useEffect(() => setVisible(DTF_PAGE_SIZE), [query, type, sort, network, scope, colSort, ranges]);

  return (
    <>
      <PageHeading title="Explore DTFs" />
      {/* One link that opens the app's error and loading pages, for design and QA review. */}
      <details className="state-chips">
        <summary>Error pages</summary>
        <nav aria-label="Error pages">
          {STATE_LINKS.map((l) => (
            <Link key={l.href} href={l.href}>
              {l.label}
            </Link>
          ))}
        </nav>
      </details>
      <div className={`dtf-overview ${summary.rows.length ? "with-yours" : ""}`}>
        <section className="overview-metrics capital-metrics positions-metrics dtf-stats-card four-stats" aria-labelledby="dtf-stats-title">
          <h2 id="dtf-stats-title" className="dtf-card-heading">Stats</h2>
          <Metric
            label={<LabelTip label="NAV">Net asset value across all live DTFs{network === "All Chains" ? "" : ` on ${network}`}.</LabelTip>}
            value={formatUsdCompact(totals.tvl)}
            caption={network === "All Chains" ? "All chains" : network}
          />
          <Metric
            label={<LabelTip label="Volume">Total capital flow of deposits and withdrawals across the Dexponent protocol over the last 30 days. Total = deposits + withdrawals.</LabelTip>}
            value={formatUsdCompact(flow.total)}
            caption={`${formatUsdCompact(flow.deposits)} in · ${formatUsdCompact(flow.withdrawals)} out`}
          />
          <Metric
            label={<LabelTip label="Active DTFs">DTFs currently open for deposits.</LabelTip>}
            value={formatCount(totals.count)}
            caption="Open for deposits"
          />
          <Metric
            label={<LabelTip label="Managers">Independent managers running at least one live DTF.</LabelTip>}
            value={formatCount(totals.managers)}
            caption="Running live DTFs"
          />
        </section>
        {summary.rows.length > 0 && (
          <MyPositionCard count={summary.rows.length} value={summary.value} change24hPct={change24hPct} pnl={summary.pnl} pnlPct={summary.pnlPct} />
        )}
      </div>
      <div className="dtf-toolbar explore-toolbar">
        <div className="dtf-filters">
          <SelectMenu
            label="Sort by"
            value={isReturnSort(sort) ? lastRank : sort}
            options={RANK_OPTIONS}
            active={!colSort && !isReturnSort(sort)}
            onChange={(v) => { setSort(v); setLastRank(v); setColSort(null); }}
          />
          <SelectMenu
            label="Sort by return"
            value={isReturnSort(sort) ? sort : lastReturn}
            options={RETURN_OPTIONS}
            active={!colSort && isReturnSort(sort)}
            buttonLabel={`Returns ${RETURN_SHORT[isReturnSort(sort) ? sort : lastReturn]}`}
            onChange={(v) => { setSort(v); setLastReturn(v); setColSort(null); }}
          />
          <SelectMenu
            label="Strategy type"
            value={type}
            options={typeOptions}
            active={type !== "ALL"}
            onChange={setType}
          />
          <DtfFiltersMenu value={ranges} onChange={setRanges} />
          {connected && (
            <>
              <button className="dtf-mine" aria-pressed={scope === "positions"} onClick={() => setScope((s) => (s === "positions" ? "all" : "positions"))}>
                <Wallet size={15} /> My positions{holdings.size > 0 && <span>{holdings.size}</span>}
              </button>
              <button className="dtf-mine" aria-pressed={scope === "created"} onClick={() => setScope((s) => (s === "created" ? "all" : "created"))}>
                <Stack size={15} /> My DTFs{createdCount > 0 && <span>{createdCount}</span>}
              </button>
            </>
          )}
        </div>
        <div className="dtf-toolbar-end">
          <div className="dtf-segment dtf-view" role="group" aria-label="Layout">
            <button aria-pressed={view === "list"} aria-label="List view" title="List view" onClick={() => changeView("list")}>
              <ListBullets size={16} weight={view === "list" ? "bold" : "regular"} />
            </button>
            <button aria-pressed={view === "grid"} aria-label="Grid view" title="Grid view" onClick={() => changeView("grid")}>
              <SquaresFour size={16} weight={view === "grid" ? "fill" : "regular"} />
            </button>
          </div>
          <label className="dtf-search">
            <MagnifyingGlass size={16} />
            <span className="sr-only">Search strategies</span>
            <input
              type="search"
              placeholder="Search name, $ticker, asset, chain"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
        </div>
      </div>
      {switching ? (
        <div role="status" aria-busy="true" aria-label="Loading DTFs">
          {view === "grid" ? <DtfGridSkeleton /> : <DtfListSkeleton />}
        </div>
      ) : shown.length ? (
        view === "grid" ? (
          <div className="dtf-grid">
            {shown.map((dtf) => <DtfCard key={dtf.id} dtf={dtf} perf={perf.get(dtf.id)!} now={now} holding={holdings.get(dtf.id)} onDeposit={() => setQuick(dtf)} />)}
          </div>
        ) : (
          <DtfTable dtfs={shown} perf={perf} colSort={colSort} onSort={setColSort} onDeposit={setQuick} />
        )
      ) : scope === "positions" ? (
        <EmptyState title="No positions yet" description="Deposit into a DTF to track it here." />
      ) : scope === "created" ? (
        <EmptyState title="No live DTFs yet" description="DTFs you create show here once they're live." href="/app/farms/new/" label="Create DTF" />
      ) : (
        <EmptyState
          icon={<MagnifyingGlass size={22} />}
          title="No DTFs found"
          description="Check the spelling, or search by a token, manager name or DTF name."
        />
      )}
      {results.length > 0 && (
        <div className="dtf-more">
          <span>Showing {shown.length} of {results.length}</span>
          {visible < results.length && (
            <button className="button" onClick={() => setVisible(results.length)}>View all {results.length}</button>
          )}
        </div>
      )}
      {quick && <QuickDeposit dtf={quick} onClose={() => setQuick(null)} />}
    </>
  );
}

/** The green "My Position" card on Explore: net value (24h change) and P&L across open positions. */
export function MyPositionCard({ count, value, change24hPct, pnl, pnlPct }: { count: number; value: number; change24hPct: number; pnl: number; pnlPct: number }) {
  return (
    <section className="overview-metrics capital-metrics positions-metrics dtf-yours-card" aria-labelledby="dtf-yours-title">
      <h2 id="dtf-yours-title" className="dtf-card-heading">
        <Link className="dtf-yours-title-link" href="/app/positions/" aria-label={`My Position, ${count} open. View all positions`}>
          My Position <span className="dtf-yours-count" aria-hidden="true">({count})</span>
          <CaretRight size={14} weight="bold" aria-hidden="true" />
        </Link>
      </h2>
      <Metric
        label={<LabelTip label="Net value">Current value of your open positions, at each DTF&apos;s latest PPS. The % is the value-weighted change over the last 24 hours.</LabelTip>}
        value={formatUsd(value)}
        caption={<>{formatSignedPct(change24hPct)} <span className="dtf-yours-period">(24h)</span></>}
      />
      <Metric
        label={<LabelTip label="P&L">Change in value of your open positions versus what you paid for them. The % is over that cost, since your first deposit.</LabelTip>}
        value={formatSignedUsd(cents(pnl))}
        caption={<>{formatSignedPct(pnlPct)} <span className="dtf-yours-period">(all time)</span></>}
      />
    </section>
  );
}

const ppsText = (dtf: PublicDtf, now: number) => {
  const pps = dtfStats(dtf, now).nav;
  return pps === null ? MISSING : `$${pps.toFixed(4)}`;
};

export function DtfCard({ dtf, perf, now, holding, onDeposit }: { dtf: PublicDtf; perf: Perf; now: number; holding?: Holding; onDeposit?: () => void }) {
  return (
    <article className={`dtf-card ${holding ? "held" : ""}`}>
      <header className="dtf-card-head">
        <DtfLogo dtf={dtf} size="xl" />
        <div className="dtf-card-title">
          <h2><Link className="dtf-card-link" href={strategyHref(dtf.id)}>{dtf.name}</Link></h2>
          <p>
            <span className="dtf-ticker">${dtf.symbol}</span>
            <span className={`dtf-type ${dtf.type.toLowerCase()}`}>{typeLabel[dtf.type]}</span>
            {dtf.type === "DEGEN" && <HighRiskTag />}
            {dtf.visibility === "Private" && <PrivateTag />}
            <span className="dtf-card-network" title={dtf.network}>
              <NetworkIcon network={dtf.network} size={14} />
              <span className="sr-only">{dtf.network}</span>
            </span>
          </p>
        </div>
      </header>
      <div className="dtf-card-apy">
        <div>
          <span>
            <LabelTip label="Return">
              {perf.ret.kind === "apy" ? "APY: annualised yield after fees." : "Return since launch, after fees. Switches to APY once the DTF is 90 days old."}
            </LabelTip>
          </span>
          <ReturnFigure ret={perf.ret} change24h={perf.change24h} />
        </div>
        <div className="dtf-card-target">
          <span>Target APR</span>
          <strong>{formatPct(dtf.targetApr)}</strong>
        </div>
      </div>
      <dl className="dtf-card-rows">
        <div><dt>NAV</dt><dd>{formatUsdCompact(dtf.tvl)}</dd></div>
        <div><dt><LabelTip label="PPS">Price per share: the value of one ${dtf.symbol} share in USD. Started at $1.00 at launch.</LabelTip></dt><dd>{ppsText(dtf, now)}</dd></div>
        <div><dt><LabelTip label="Subscribers">People who have put money into this DTF.</LabelTip></dt><dd>{formatCount(dtf.lps)}</dd></div>
      </dl>
      {onDeposit && (
        dtf.depositPause ? (
          <button type="button" className="button dtf-quick-deposit" disabled aria-label={`Deposits paused for ${dtf.name}`} title={`Deposits paused: ${dtf.depositPause.reason}`}>
            Deposits paused
          </button>
        ) : (
          <button type="button" className="button primary dtf-quick-deposit" onClick={onDeposit} aria-label={`Deposit into ${dtf.name}`}>
            Deposit
          </button>
        )
      )}
    </article>
  );
}

type ColKey = "nav" | "ret" | "apr";
type ColSort = SortState<ColKey>;
const colValue = (d: PublicDtf, key: ColKey, perf: Map<string, Perf>) =>
  key === "nav" ? d.tvl : key === "apr" ? d.targetApr : perf.get(d.id)?.ret.value ?? null;

function DtfTable({ dtfs, perf, colSort, onSort, onDeposit }: { dtfs: PublicDtf[]; perf: Map<string, Perf>; colSort: ColSort; onSort: (s: ColSort) => void; onDeposit: (dtf: PublicDtf) => void }) {
  const router = useRouter();
  return (
    <div className="dtf-table-wrap explore-table">
      <table className="dtf-table">
        <thead>
          <tr>
            <th scope="col">DTF</th>
            <th scope="col">Type</th>
            <SortableTh col="nav" label="NAV" sort={colSort} onSort={onSort} className="numeric" />
            <SortableTh col="ret" label="return" sort={colSort} onSort={onSort} className="numeric">
              <LabelTip label="Return">After fees. APY for DTFs 90+ days old, return since launch for younger ones.</LabelTip>
            </SortableTh>
            <SortableTh col="apr" label="target APR" sort={colSort} onSort={onSort} className="numeric" />
            <th scope="col"><span className="sr-only">Actions</span></th>
          </tr>
        </thead>
        <tbody>
          {dtfs.map((dtf) => {
            const p = perf.get(dtf.id)!;
            return (
              <tr key={dtf.id} onClick={() => router.push(strategyHref(dtf.id))}>
                <td>
                  <span className="dtf-row-name">
                    <DtfLogo dtf={dtf} />
                    <span>
                      <Link className="dtf-row-link" href={strategyHref(dtf.id)} onClick={(event) => event.stopPropagation()}>{dtf.name}</Link>
                      <small>
                        <span className="dtf-ticker">${dtf.symbol}</span>
                        <span className="dtf-row-network" title={dtf.network}>
                          <NetworkIcon network={dtf.network} size={16} />
                          <span className="sr-only">{dtf.network}</span>
                        </span>
                      </small>
                    </span>
                  </span>
                </td>
                <td>
                  <span className={`dtf-type ${dtf.type.toLowerCase()}`}>{typeLabel[dtf.type]}</span>
                  {dtf.type === "DEGEN" && <HighRiskTag />}
                  {dtf.visibility === "Private" && <PrivateTag />}
                </td>
                <td className="numeric">{formatUsdCompact(dtf.tvl)}</td>
                <td className="numeric">
                  {/* Main return on top, last-24h change underneath. */}
                  <span className="dtf-row-return">
                    <ReturnFigure ret={p.ret} change24h={null} />
                  </span>
                </td>
                <td className="numeric">{formatPct(dtf.targetApr)}</td>
                <td className="dtf-row-actions">
                  {dtf.depositPause ? (
                    <button type="button" className="button small dtf-quick-deposit" disabled aria-label={`Deposits paused for ${dtf.name}`} title={`Deposits paused: ${dtf.depositPause.reason}`} onClick={(event) => event.stopPropagation()}>
                      Paused
                    </button>
                  ) : (
                  <button
                    type="button"
                    className="button small primary dtf-quick-deposit"
                    aria-label={`Deposit into ${dtf.name}`}
                    onClick={(event) => {
                      event.stopPropagation();
                      onDeposit(dtf);
                    }}
                  >
                    Deposit
                  </button>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
