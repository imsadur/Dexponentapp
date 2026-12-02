"use client";
import {
  ArrowDown,
  ArrowRight,
  ArrowSquareOut,
  ArrowUp,
  ArrowUpRight,
  ArrowsClockwise,
  ArrowsLeftRight,
  Bell,
  Bridge,
  Copy,
  CurrencyCircleDollar,
  DownloadSimple,
  MagnifyingGlass,
  RocketLaunch,
  Info,
  Shield,
  SlidersHorizontal,
  Warning,
  X,
} from "@phosphor-icons/react";
import Link from "next/link";
import { useMemo, useState, type ReactNode } from "react";
import type { Farm } from "@/domain/strategy";
import { cleanTicker, demoAddress, dtfFromFarm, dtfHistory, dtfStats, explorerUrl, tickerFromName, txExplorerUrl } from "@/domain/dtf";
import { formatCount, formatSignedPct, formatSignedUsd, formatUsdCompact, MISSING, toneOf } from "@/domain/format";
import { indexWeights, spotComposition } from "@/domain/metrics";
import { farmSwapHref, farmTradeHref, strategyHref } from "@/domain/routes";
import { findPerpetualMarket, marketPair, placeDemoOrder } from "@/domain/trading";
import { linkLabel, parseLinks, parseMarkets, parseNetworks, venueByName } from "@/domain/venues";
import {
  activityFeed,
  applyTargets,
  targetErrors,
  targetsSet,
  dayLabel,
  dtfHeadline,
  dtfLedger,
  perpPosition,
  timeAgo,
  type AttentionAction,
  type FeedCategory,
  type FeedItem,
  type LedgerKind,
  type PerpPosition,
} from "@/domain/dtf-workspace";
import { DocIcon, docExt } from "./doc-icons";
import { ContractLink, ShareMenu } from "./dtf-detail";
import { AssetStack, DtfLogo } from "./dtf-shared";
import { useApp } from "./provider";
import { PrivateShareButton } from "./private-share";
import { requestLogin } from "./sign-in-dialog";
import { WeightSlider } from "./wizard-steps";
import { setWeight } from "@/domain/allocation";
import { TradingViewPerformanceChart } from "./tradingview-performance-chart";
import { AssetIcon, Badge, EmptyState, LabelTip, Modal, money, NetworkIcon } from "./ui";

/**
 * The manager's workspace for one DTF: header, headline stats and the Overview, Details, Assets,
 * Transactions and Activity tabs. Preview data throughout; see domain/dtf-workspace.
 */

export const DTF_TABS = ["Overview", "Details", "Assets", "Transactions", "Activity", "Holdings"] as const;
export type DtfTab = (typeof DTF_TABS)[number];

const typeName: Record<Farm["type"], string> = { INDEX: "Index", SPOT: "Spot", PERPETUAL: "Perpetual" };
const short = (value: string, start = 6, end = 4) => (value.length > start + end + 1 ? `${value.slice(0, start)}…${value.slice(-end)}` : value);
const ticker = (farm: Farm) => cleanTicker(farm.values.tokenSymbol) || tickerFromName(farm.name || "DTF");

function useCopy() {
  const app = useApp();
  return async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      app.toast(`${label} copied.`);
    } catch {
      app.toast(`Couldn't copy. Select the ${label.toLowerCase()} and copy it manually.`);
    }
  };
}

/* ------------------------------- Header ------------------------------- */

export function DtfHeader({ farm, status, actions }: { farm: Farm; status: ReactNode; actions: ReactNode }) {
  const app = useApp();
  const [now] = useState(() => Date.now());
  const dtf = useMemo(() => dtfFromFarm(farm, app.profile.name), [farm, app.profile.name]);
  const nav = useMemo(() => (farm.source === "local" ? null : dtfStats(dtf, now).nav), [farm.source, dtf, now]);
  const networks = parseNetworks(farm.values.launchNetworks, farm.network);
  const local = farm.source === "local";
  const base = String(farm.values.asset || "USDC");
  return (
    <header className="dtfd-head dtfw-head">
      <div className="dtfd-title">
        <DtfLogo dtf={dtf} size="lg" />
        <div>
          <h1>{farm.name || "Untitled DTF"}</h1>
          <div className="dtfd-tags">
            <span className="dtf-ticker">${ticker(farm)}</span>
            <span className={`dtf-type ${farm.type.toLowerCase()}`}>{typeName[farm.type]}</span>
            {networks.map((n) => (
              <span key={n} className="dtfd-network" title={n} role="img" aria-label={`Network: ${n}`}>
                <NetworkIcon network={n} size={18} />
              </span>
            ))}
            {status}
          </div>
        </div>
        <div className="dtfw-actions">
          {actions}
          {!local && (farm.values.visibility === "Private" ? <PrivateShareButton farm={farm} /> : <ShareMenu title={farm.name || "DTF"} href={strategyHref(farm.id)} />)}
        </div>
      </div>
      {!local && (
        <dl className="dtfd-meta">
          <div>
            <dt>CA:</dt>
            <dd>
              <ContractLink network={farm.network} address={demoAddress(farm.network, `${farm.id}:contract`)} />
            </dd>
          </div>
          <div>
            <dt>Deposit</dt>
            <dd>
              <AssetIcon symbol={base} size={16} /> {base}
            </dd>
          </div>
          <div>
            <dt>Holds</dt>
            <dd>
              <AssetStack assets={dtf.assets} max={4} size={16} /> {formatCount(dtf.assets.length)} token{dtf.assets.length === 1 ? "" : "s"}
            </dd>
          </div>
          <div>
            <dt>
              <LabelTip label="NAV">Value of one ${ticker(farm)} share in USD. Started at $1.00 at launch.</LabelTip>
            </dt>
            <dd className="dtfd-nav">{nav === null ? MISSING : `$${nav.toFixed(4)}`}</dd>
          </div>
        </dl>
      )}
    </header>
  );
}

export function DtfStats({ farm }: { farm: Farm }) {
  const app = useApp();
  const [now] = useState(() => Date.now());
  const h = useMemo(() => dtfHeadline(farm, app.profile.name, now), [farm, app.profile.name, now]);
  const local = farm.source === "local";
  return (
    <section className="dtfw-stats" aria-label="Key figures">
      <div>
        <span className="dtfw-stat-label">TVL</span>
        <strong>{local ? MISSING : formatUsdCompact(h.tvl)}</strong>
        <small>
          {h.tvlChange24h === null ? (
            "24h change unavailable"
          ) : (
            <>
              <span className={toneOf(h.tvlChange24h) ?? ""}>{formatSignedPct(h.tvlChange24h)}</span> 24h
            </>
          )}
        </small>
      </div>
      <div>
        <span className="dtfw-stat-label">30D return</span>
        <strong className={toneOf(h.return30d) ?? ""}>{h.return30d === null ? MISSING : formatSignedPct(h.return30d)}</strong>
        <small>After fees · simulated</small>
      </div>
      <div>
        <span className="dtfw-stat-label">Yield</span>
        <strong className={h.yieldGenerated === null ? "" : toneOf(h.yieldGenerated) ?? ""}>{h.yieldGenerated === null ? MISSING : formatSignedUsd(h.yieldGenerated, true)}</strong>
        <small>Generated for LPs since launch · simulated</small>
      </div>
      <div>
        <span className="dtfw-stat-label">LPs</span>
        <strong>{local ? MISSING : formatCount(h.lps)}</strong>
        <small>+{h.newLps7d} this week</small>
      </div>
      <div>
        <span className="dtfw-stat-label">Fees earned</span>
        <strong>{local ? MISSING : formatUsdCompact(h.feesEarned)}</strong>
        <small>Since launch · {h.performanceFee}% perf · estimated</small>
      </div>
    </section>
  );
}

/* ------------------------------ Overview ------------------------------ */

export function OverviewTab({ farm, onAction, onTab }: { farm: Farm; onAction: (kind: AttentionAction, market?: string) => void; onTab: (tab: DtfTab, filter?: LedgerKind) => void }) {
  const [now] = useState(() => Date.now());
  const feed = useMemo(() => activityFeed(farm, now).slice(0, 5), [farm, now]);
  const hasPosition = farm.type === "PERPETUAL" && perpPosition(farm) !== null;
  if (farm.source === "local")
    return <EmptyState title="Performance begins after deployment" description="This DTF isn't deployed yet, so it holds no assets and has no activity." />;
  return (
    <div className="dtfw-overview">
      {/* Perp: markets first; open positions follow them, or drop to the end of the page while there are none. */}
      {farm.type === "PERPETUAL" ? <DtfPairs farm={farm} /> : farm.type === "INDEX" ? <IndexAllocation farm={farm} /> : <SpotHoldingsSummary farm={farm} />}
      {farm.type === "PERPETUAL" && hasPosition && <PerpPositions farm={farm} />}

      <div className="dtfw-split">
        <NavPanel farm={farm} />
        <section className="panel dtfw-activity-panel">
          <div className="dtfw-panel-head">
            <div>
              <h3>Activity</h3>
              <p>Your actions, alerts and LP flows</p>
            </div>
            <button type="button" className="text-link" onClick={() => onTab("Activity")}>
              View all <ArrowRight size={13} />
            </button>
          </div>
          <div className="dtfw-list">
            {feed.map((item) => (
              <div className="dtfw-recent" key={item.id}>
                <FeedIcon item={item} />
                <span>
                  <strong>{item.title}</strong>
                  {item.detail && <small>{item.detail}</small>}
                </span>
                <time dateTime={item.at}>{timeAgo(item.at, now)}</time>
              </div>
            ))}
          </div>
        </section>
      </div>

      {farm.type === "PERPETUAL" && !hasPosition && <PerpPositions farm={farm} />}
    </div>
  );
}

function PerpPositions({ farm }: { farm: Farm }) {
  const signedIn = Boolean(useApp().session);
  const position = perpPosition(farm);
  const markets = parseMarkets(farm.values.markets, farm.values);
  const venue = String(farm.values.venue || "Hyperliquid");
  const [closing, setClosing] = useState<PerpPosition | null>(null);
  return (
    <section className="dtfw-section">
      <div className="dtfw-section-head">
        <div>
          <h2>Open positions</h2>
          <p>
            {markets.length} market{markets.length === 1 ? "" : "s"} on {venue} · {position ? "1 open" : "no open positions"}
          </p>
        </div>
        <Link className="button small primary" href={farmTradeHref(farm.id)}>
          + New order
        </Link>
      </div>
      <div className="panel dtfw-table-wrap">
        <table className="dtfw-table">
          <thead>
            <tr>
              <th>Market</th>
              <th>Side</th>
              <th>Size</th>
              <th>Leverage</th>
              <th>Unreal. PnL</th>
              <th>Funding 8h</th>
              <th>
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {position ? (
              <tr>
                <td>
                  <span className="dtfw-market">
                    <AssetIcon symbol={position.market.split("-")[0]} size={22} />
                    <strong>{position.market}</strong>
                  </span>
                </td>
                <td className={position.side === "Long" ? "positive" : "negative"}>{position.side}</td>
                <td className="mono">{formatUsdCompact(position.size)}</td>
                <td>
                  <span className="dtfw-lev">
                    <span className="mono">
                      {position.leverage}× <small>/ {position.cap}×</small>
                    </span>
                    <span className={`dtfw-lev-bar ${position.leverage >= position.cap * 0.8 ? "hot" : ""}`}>
                      <i style={{ width: `${Math.min(100, (position.leverage / position.cap) * 100)}%` }} />
                    </span>
                  </span>
                </td>
                <td className={`mono ${toneOf(position.pnl) ?? ""}`}>{formatSignedUsd(position.pnl, true)}</td>
                <td className={`mono ${toneOf(position.funding) ?? ""}`}>{formatSignedPct(position.funding, 4)}</td>
                <td>
                  <span className="dtfw-row-actions">
                    <Link className="button small" href={farmTradeHref(farm.id, position.pair)}>
                      Adjust
                    </Link>
                    <button type="button" className="button small" onClick={() => (signedIn ? setClosing(position) : requestLogin("You need to log in to trade"))}>
                      Close
                    </button>
                  </span>
                </td>
              </tr>
            ) : (
              <tr className="dtfw-empty-row">
                <td colSpan={7}>
                  No open positions. Allowed markets: {markets.map((m) => `${m.symbol}-USD up to ${m.max}×`).join(", ") || "none set"}.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {closing && <ClosePositionModal farm={farm} position={closing} onClose={() => setClosing(null)} />}
    </section>
  );
}

function ClosePositionModal({ farm, position, onClose }: { farm: Farm; position: PerpPosition; onClose: () => void }) {
  const app = useApp();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  function confirm() {
    const market = findPerpetualMarket(position.pair);
    if (!market) return setError("This market isn't available right now. Try again from the trade page.");
    setBusy(true);
    try {
      app.saveFarm(
        placeDemoOrder(farm, {
          side: position.side === "Long" ? "Short" : "Long",
          type: "Market",
          size: position.size,
          leverage: Math.min(10, Math.max(1, position.leverage)),
          price: market.price,
          market,
          quantity: position.quantity,
          reduceOnly: true,
        }),
      );
      app.toast(`${position.market} position closed in preview. No order was sent.`);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't close the position. Try again.");
      setBusy(false);
    }
  }
  return (
    <Modal title={`Close ${position.market} ${position.side.toLowerCase()}`} onClose={onClose}>
      <div className="review-list">
        <div>
          <span>Size</span>
          <strong>{money(position.size)}</strong>
        </div>
        <div>
          <span>Mark price</span>
          <strong>{position.mark.toLocaleString("en-US")}</strong>
        </div>
        <div>
          <span>Unrealized PnL (estimated)</span>
          <strong className={toneOf(position.pnl) ?? ""}>{formatSignedUsd(position.pnl)}</strong>
        </div>
        <div>
          <span>Order</span>
          <strong>Market · reduce only</strong>
        </div>
      </div>
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
      <div className="modal-actions">
        <button type="button" className="button" onClick={onClose}>
          Cancel
        </button>
        <button type="button" className="button primary" onClick={confirm} disabled={busy}>
          {busy ? "Closing…" : "Close position"}
        </button>
      </div>
    </Modal>
  );
}

function SpotHoldingsSummary({ farm }: { farm: Farm }) {
  const assets = spotComposition(farm).assets;
  const base = String(farm.values.asset || "USDC");
  return (
    <section className="dtfw-section">
      <div className="dtfw-section-head">
        <div>
          <h2>Position</h2>
          <p>
            {String(farm.values.strategy || "Yield")} on {String(farm.values.protocol || "the protocol")}
            {farm.values.pool ? ` · ${String(farm.values.pool)}` : ""}
          </p>
        </div>
        <Link className="button small primary" href={farmSwapHref(farm.id, { side: "swap" })}>
          <ArrowsLeftRight size={14} /> Swap
        </Link>
      </div>
      <div className="panel dtfw-table-wrap">
        <table className="dtfw-table">
          <thead>
            <tr>
              <th>Asset</th>
              <th>Value</th>
              <th>Weight</th>
              <th>
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {assets.map((a) => (
              <tr key={a.asset}>
                <td>
                  <span className="dtfw-market">
                    <AssetIcon symbol={a.asset} size={22} />
                    <strong>{a.asset}</strong>
                  </span>
                </td>
                <td className="mono">{formatUsdCompact((a.weight / 100) * farm.tvl)}</td>
                <td>
                  <span className="dtfw-lev">
                    <span className="mono">{a.weight.toFixed(1)}%</span>
                    <span className="dtfw-lev-bar">
                      <i style={{ width: `${Math.min(100, a.weight)}%` }} />
                    </span>
                  </span>
                </td>
                <td>
                  {a.asset === base ? (
                    <span className="dtfw-row-note">Base asset</span>
                  ) : (
                    <span className="dtfw-row-actions">
                      <Link className="button small dtfw-buy" href={farmSwapHref(farm.id, { side: "buy", asset: a.asset })} aria-label={`Buy ${a.asset}`}>
                        Buy
                      </Link>
                      {(a.weight / 100) * farm.tvl > 0 ? (
                        <Link className="button small dtfw-sell" href={farmSwapHref(farm.id, { side: "sell", asset: a.asset })} aria-label={`Sell ${a.asset}`}>
                          Sell
                        </Link>
                      ) : (
                        <span className="button small dtfw-sell" aria-disabled="true" title={`This DTF holds no ${a.asset}`}>
                          Sell
                        </span>
                      )}
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

const NAV_RANGES = [
  { id: "7D", days: 7 },
  { id: "30D", days: 30 },
  { id: "All", days: 0 },
] as const;

function NavPanel({ farm }: { farm: Farm }) {
  const app = useApp();
  const [range, setRange] = useState<(typeof NAV_RANGES)[number]["id"]>("30D");
  const [now] = useState(() => Date.now());
  const history = useMemo(() => dtfHistory(dtfFromFarm(farm, app.profile.name), now).filter((p) => p.live), [farm, app.profile.name, now]);
  const launch = history[0]?.price ?? 1;
  const daily = history.filter((_, i) => (history.length - 1 - i) % 24 === 0).map((p) => p.price / launch);
  const days = NAV_RANGES.find((r) => r.id === range)!.days || daily.length - 1;
  const points = daily.slice(-(days + 1));
  return (
    <section className="panel dtfw-nav">
      <div className="dtfw-panel-head">
        <div>
          <h3>Performance</h3>
          <p>NAV per share</p>
        </div>
        <div className="segmented" role="group" aria-label="Chart range">
          {NAV_RANGES.map((r) => (
            <button key={r.id} className={range === r.id ? "active" : ""} aria-pressed={range === r.id} onClick={() => setRange(r.id)}>
              {r.id}
            </button>
          ))}
        </div>
      </div>
      {points.length > 1 ? (
        <TradingViewPerformanceChart points={points} days={Math.max(1, points.length - 1)} label="NAV" endTime={history.at(-1)?.time} />
      ) : (
        <EmptyState title="Not enough history" description="The chart fills in after the first full day live." />
      )}
      <div className="dtfw-nav-foot">
        <span>Simulated</span>
        <span className="mono">NAV {points.at(-1)?.toFixed(4) ?? MISSING}</span>
      </div>
    </section>
  );
}

/* ------------------------------- Details ------------------------------ */

export function DetailsTab({ farm }: { farm: Farm }) {
  const copy = useCopy();
  const networks = parseNetworks(farm.values.launchNetworks, farm.network);
  const description = String(farm.values.description || farm.values.shortDescription || "");
  const local = farm.source === "local";
  const contracts = local
    ? []
    : [
        ...networks.map((n) => ({ label: `${n} · ${n === "Solana" ? "program" : "DTF"}`, network: n, value: demoAddress(n, `${farm.id}:contract`) })),
        { label: `${farm.network} · token $${ticker(farm)}`, network: farm.network, value: demoAddress(farm.network, `${farm.id}:token`) },
        ...(farm.owner ? [{ label: "Manager wallet", network: farm.network, value: farm.owner }] : []),
      ];
  const links = parseLinks(farm.values.links);
  const strategyRows: [string, ReactNode][] =
    farm.type === "PERPETUAL"
      ? [
          ["Trading venue", String(farm.values.venue || "Hyperliquid")],
          [
            "Markets",
            <span className="dtfw-pills" key="m">
              {parseMarkets(farm.values.markets, farm.values).map((m) => (
                <span key={m.symbol}>
                  {m.symbol} {m.max}×
                </span>
              ))}
            </span>,
          ],
        ]
      : farm.type === "INDEX"
        ? [
            ["Protocol", String(farm.values.protocol || MISSING)],
            [
              "Assets",
              <span className="dtfw-pills" key="a">
                {farm.allocations.map((a) => (
                  <span key={a.asset}>
                    {a.asset} {a.weight}%
                  </span>
                ))}
              </span>,
            ],
            ["Rebalance", String(farm.values.rebalance || MISSING)],
          ]
        : [
            ["Protocol", String(farm.values.protocol || MISSING)],
            ["Strategy", String(farm.values.strategy || MISSING)],
            ["Pool", String(farm.values.pool || MISSING)],
            ["Capital allocated", `${Number(farm.values.allocation) || 0}%`],
          ];
  strategyRows.push([
    "Networks",
    <span className="dtfw-pills plain" key="n">
      {networks.map((n) => (
        <span key={n}>
          <NetworkIcon network={n} size={14} /> {n}
        </span>
      ))}
    </span>,
  ]);
  const fees: [string, ReactNode][] = [
    [
      "Base token",
      <span className="dtfw-token" key="b">
        <AssetIcon symbol={String(farm.values.asset || "USDC")} size={18} /> {String(farm.values.asset || "USDC")}
      </span>,
    ],
    ["Minimum deposit", Number(farm.values.minDeposit) > 0 ? `$${Number(farm.values.minDeposit).toLocaleString("en-US")}` : MISSING],
    [
      "Performance fee",
      <span key="p">
        {Number(farm.values.performanceFee) || 0}% <small className="muted">high-water mark</small>
      </span>,
    ],
    ...(Number(farm.values.managementFee) > 0 ? [["Management fee", `${farm.values.managementFee}% / year`] as [string, ReactNode]] : []),
  ];
  return (
    <div className="dtfw-details">
      <div className="dtfw-col">
        <section className="panel dtfw-card">
          <h3>About</h3>
          <p className="dtfw-about">{description || "No description yet."}</p>
          <div className="dtfw-pills">
            <span>{typeName[farm.type]}</span>
            <span>{farm.values.visibility === "Private" ? "Private" : "Public"}</span>
            <span>{local ? "Not deployed" : `Launched ${new Date(farm.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}`}</span>
          </div>
        </section>
        <DetailCard title="Strategy" rows={strategyRows} />
        <DetailCard title="Deposits & fees" rows={fees} />
        <p className="dtfw-locked">
          <Shield size={14} /> A live DTF&apos;s strategy, fees and limits are fixed on-chain and can&apos;t be edited.
        </p>
      </div>
      <div className="dtfw-col">
        <section className="panel dtfw-card">
          <h3>Contracts</h3>
          {contracts.length ? (
            <dl className="dtfw-rows">
              {contracts.map((c) => {
                const href = explorerUrl(c.network, c.value);
                return (
                  <div key={c.label}>
                    <dt>{c.label}</dt>
                    <dd className="mono">
                      {short(c.value)}
                      <button type="button" aria-label={`Copy ${c.label}`} onClick={() => copy(c.value, c.label)}>
                        <Copy size={13} />
                      </button>
                      {href && (
                        <a href={href} target="_blank" rel="noreferrer" aria-label={`Open ${c.label} in explorer`}>
                          <ArrowSquareOut size={13} />
                        </a>
                      )}
                    </dd>
                  </div>
                );
              })}
            </dl>
          ) : (
            <p className="muted">Contract addresses appear after deployment.</p>
          )}
          {!local && <small className="dtfw-note">Preview addresses: not deployed on a real network.</small>}
        </section>
        <section className="panel dtfw-card">
          <h3>Documents &amp; links</h3>
          {(farm.documents || []).length ? (
            <div className="dtfw-docs">
              {farm.documents!.map((d) => (
                <div className="dtfw-doc" key={d.id ?? d.name}>
                  <DocIcon type={docExt(d.name, d.type)} size={20} />
                  <span>
                    <strong>{d.name}</strong>
                    <small>
                      {docExt(d.name, d.type).toUpperCase()} · {Math.max(1, Math.round(d.size / 1024)).toLocaleString()} KB
                    </small>
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="muted">No documents published.</p>
          )}
          {links.length > 0 && (
            <div className="dtfw-pills links">
              {links.map((l) => (
                <a key={l} href={/^https?:\/\//.test(l) ? l : `https://${l}`} target="_blank" rel="noreferrer">
                  {linkLabel(l)} <ArrowUpRight size={12} />
                </a>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

function DetailCard({ title, rows }: { title: string; rows: [string, ReactNode][] }) {
  return (
    <section className="panel dtfw-card">
      <h3>{title}</h3>
      <dl className="dtfw-rows">
        {rows.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/* ---------------------------- Transactions ---------------------------- */

const LEDGER_FILTERS: { id: "all" | LedgerKind; label: string }[] = [
  { id: "all", label: "All" },
  { id: "deposit", label: "Deposits" },
  { id: "withdrawal", label: "Withdrawals" },
];
const kindLabel: Record<LedgerKind, string> = { deposit: "Deposit", withdrawal: "Withdrawal", trade: "Trade", funding: "Funding", fee: "Fee" };

export function TransactionsTab({ farm, initialFilter = "all" }: { farm: Farm; initialFilter?: "all" | LedgerKind }) {
  const app = useApp();
  const copy = useCopy();
  const [now] = useState(() => Date.now());
  // LP capital only: deposits and withdrawals.
  const ledger = useMemo(() => dtfLedger(farm, now).filter((r) => r.kind === "deposit" || r.kind === "withdrawal"), [farm, now]);
  const [filter, setFilter] = useState<"all" | LedgerKind>(initialFilter);
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState(10);
  const q = query.trim().toLowerCase();
  const rows = ledger.filter((r) => (filter === "all" || r.kind === filter) && (!q || r.hash.toLowerCase().includes(q) || (r.address ?? "").toLowerCase().includes(q) || r.detail.toLowerCase().includes(q)));
  const visible = rows.slice(0, shown);

  function exportCsv() {
    const csv = [
      ["Type", "Details", "Address", "Amount USD", "Network", "Tx hash", "Status", "Time UTC"],
      ...rows.map((r) => [kindLabel[r.kind], r.detail, r.address ?? "", r.amount ?? "", r.network, r.hash, r.status, r.at]),
    ]
      .map((row) => row.map((v) => `"${String(v).replaceAll('"', '""')}"`).join(","))
      .join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${(farm.name || "dtf").toLowerCase().replace(/[^a-z0-9]+/g, "-")}-transactions.csv`;
    a.click();
    URL.revokeObjectURL(url);
    app.toast(`${rows.length} transactions exported.`);
  }

  if (!ledger.length) return <EmptyState title="No LP transactions yet" description="LP deposits and withdrawals appear here once the DTF is live." />;
  return (
    <div className="dtfw-tx">
      <div className="dtfw-toolbar">
        <div className="dtfw-filter" role="group" aria-label="Transaction type">
          {LEDGER_FILTERS.map((f) => (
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
          <input aria-label="Search address or tx hash" placeholder="Search address or tx hash" value={query} onChange={(e) => setQuery(e.target.value)} />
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
        <table className="dtfw-table dtfw-ledger">
          <thead>
            <tr>
              <th>Type</th>
              <th>LP wallet</th>
              <th>Amount</th>
              <th>Network</th>
              <th>Tx hash</th>
              <th>Time</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((r) => {
              const href = txExplorerUrl(r.network, r.hash);
              return (
                <tr key={r.id}>
                  <td>
                    <span className={`dtfw-kind ${r.kind}`}>{kindLabel[r.kind]}</span>
                  </td>
                  <td>
                    {r.address ? (
                      <span className="dtfw-addr mono">
                        {short(r.address)}
                        <button type="button" aria-label="Copy LP address" onClick={() => copy(r.address!, "LP address")}>
                          <Copy size={12} />
                        </button>
                      </span>
                    ) : (
                      r.detail
                    )}
                    {r.status !== "Confirmed" && (
                      <span className={`dtfw-status ${r.status.toLowerCase()}`} title={r.failureReason}>
                        {r.status}
                      </span>
                    )}
                  </td>
                  <td className={`mono ${r.status === "Reverted" ? "muted" : r.kind === "fee" ? "fee" : r.amount !== null && r.kind !== "trade" ? toneOf(r.amount) ?? "" : ""}`}>
                    {r.amount === null ? MISSING : r.kind === "trade" ? money(r.amount) : formatSignedUsd(r.amount)}
                  </td>
                  <td>
                    <span className="dtfw-net">
                      <NetworkIcon network={r.network} size={14} /> {r.network}
                    </span>
                  </td>
                  <td>
                    <span className="dtfw-addr mono">
                      {short(r.hash)}
                      {href && (
                        <a href={href} target="_blank" rel="noreferrer" aria-label="Open transaction in explorer">
                          <ArrowSquareOut size={12} />
                        </a>
                      )}
                    </span>
                  </td>
                  <td>
                    <time dateTime={r.at} title={new Date(r.at).toLocaleString()}>
                      {timeAgo(r.at, now)}
                    </time>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!visible.length && (
          <div className="dtfw-empty">
            <MagnifyingGlass size={18} /> No matching transactions. Clear the filter or search for another address.
          </div>
        )}
      </div>
      <div className="dtfw-foot">
        <span>
          Showing {visible.length} of {formatCount(rows.length)} · simulated preview data
        </span>
        {shown < rows.length && (
          <button type="button" className="button" onClick={() => setShown((n) => n + 10)}>
            Load more
          </button>
        )}
      </div>
    </div>
  );
}

/* ------------------------------ Activity ------------------------------ */

const FEED_FILTERS: { id: "all" | FeedCategory; label: string }[] = [
  { id: "all", label: "All" },
  { id: "trade", label: "Trades" },
  { id: "settings", label: "Settings" },
  { id: "alert", label: "Alerts" },
  { id: "lp", label: "LP flows" },
];

function FeedIcon({ item }: { item: FeedItem }) {
  const icons: Record<FeedItem["icon"], ReactNode> = {
    trade: <ArrowsLeftRight size={15} />,
    rebalance: <ArrowsClockwise size={15} />,
    liquidate: <CurrencyCircleDollar size={15} />,
    bridge: <Bridge size={15} />,
    deploy: <RocketLaunch size={15} />,
    alert: item.tone === "danger" ? <Warning size={15} /> : <Bell size={15} />,
    deposit: <ArrowDown size={15} />,
    withdrawal: <ArrowUp size={15} />,
    settings: <SlidersHorizontal size={15} />,
  };
  return (
    <span className={`dtfw-feed-icon ${item.icon} ${item.tone ?? ""}`} aria-hidden="true">
      {icons[item.icon]}
    </span>
  );
}

export function ActivityTab({ farm }: { farm: Farm }) {
  const [now] = useState(() => Date.now());
  const feed = useMemo(() => activityFeed(farm, now), [farm, now]);
  const [filter, setFilter] = useState<"all" | FeedCategory>("all");
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const items = feed.filter((i) => (filter === "all" || i.category === filter) && (!q || `${i.title} ${i.detail ?? ""}`.toLowerCase().includes(q)));
  const groups: { label: string; items: FeedItem[] }[] = [];
  items.forEach((i) => {
    const label = dayLabel(i.at, now);
    const last = groups.at(-1);
    if (last?.label === label) last.items.push(i);
    else groups.push({ label, items: [i] });
  });
  return (
    <div className="dtfw-activity">
      <div className="dtfw-toolbar">
        <div className="dtfw-filter" role="group" aria-label="Activity type">
          {FEED_FILTERS.map((f) => (
            <button key={f.id} type="button" aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}>
              {f.label}
            </button>
          ))}
        </div>
        <label className="dtfw-search">
          <MagnifyingGlass size={15} aria-hidden="true" />
          <input aria-label="Search activity" placeholder="Search activity" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
      </div>
      {groups.length ? (
        groups.map((g) => (
          <section className="panel dtfw-day" key={g.label} aria-label={g.label}>
            <h3>{g.label}</h3>
            <ol>
              {g.items.map((i) => (
                <li key={i.id}>
                  <FeedIcon item={i} />
                  <span>
                    <strong>{i.title}</strong>
                    {i.detail && <small>{i.detail}</small>}
                  </span>
                  <span className="dtfw-when">
                    <time dateTime={i.at}>{new Date(i.at).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hour12: false })}</time>
                    <small>{i.actor}</small>
                  </span>
                </li>
              ))}
            </ol>
          </section>
        ))
      ) : (
        <div className="panel dtfw-empty">
          <MagnifyingGlass size={18} /> No activity matches. Try another filter or search.
        </div>
      )}
    </div>
  );
}

/* -------------------------------- Assets ------------------------------- */

/**
 * The pairs this Perpetual DTF trades, as set at creation (market and leverage cap), with live
 * market figures, the DTF's open position in each, and a Trade action per pair.
 */
function DtfPairs({ farm }: { farm: Farm }) {
  const picks = parseMarkets(farm.values.markets, farm.values);
  const position = perpPosition(farm);
  const venue = String(farm.values.venue || "Hyperliquid");
  const quote = String(farm.values.quoteAsset || "USDC");
  const venueMax = (symbol: string) => venueByName(venue)?.markets.find((m) => m.symbol === symbol)?.venueMax;
  return (
    <section className="dtfw-section">
      <div className="dtfw-section-head">
        <div>
          <h2>Perp Market</h2>
          <p>
            Set at launch on {venue}. The DTF trades only these pairs, up to each leverage cap.
          </p>
        </div>
      </div>
      <div className="panel dtfw-table-wrap">
        <table className="dtfw-table">
          <thead>
            <tr>
              <th>Pair</th>
              <th>Mark price</th>
              <th>24h change</th>
              <th>Funding 8h</th>
              <th>Leverage cap</th>
              <th>Open position</th>
              <th>
                <span className="sr-only">Action</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {picks.map((m) => {
              const pair = `${m.symbol}/${quote}`;
              const market = findPerpetualMarket(pair) ?? findPerpetualMarket(`${m.symbol}/USDC`);
              const open = position && position.pair.split("/")[0] === m.symbol ? position : null;
              const max = venueMax(m.symbol);
              return (
                <tr key={m.symbol}>
                  <td>
                    <span className="dtfw-market">
                      <span className="pair-icons">
                        <AssetIcon symbol={m.symbol} size={24} />
                        <AssetIcon symbol={quote} size={18} />
                      </span>
                      <span className="dtfw-pair">
                        <strong>{pair}</strong>
                        <small>Perpetual · {venue}</small>
                      </span>
                    </span>
                  </td>
                  <td className="mono">{market ? market.price.toLocaleString("en-US") : MISSING}</td>
                  <td className={`mono ${market ? toneOf(market.change) ?? "" : ""}`}>{market ? formatSignedPct(market.change) : MISSING}</td>
                  <td className={`mono ${market ? toneOf(market.funding) ?? "" : ""}`}>{market ? formatSignedPct(market.funding, 4) : MISSING}</td>
                  <td>
                    <span className="mono">{m.max}×</span>
                    {max ? <small className="muted"> / venue {max}×</small> : null}
                  </td>
                  <td>
                    {open ? (
                      <span className="dtfw-pair">
                        <strong className={open.side === "Long" ? "positive" : "negative"}>
                          {open.side} {formatUsdCompact(open.size)}
                        </strong>
                        <small>
                          {open.leverage}× · PnL <span className={toneOf(open.pnl) ?? ""}>{formatSignedUsd(open.pnl, true)}</span>
                        </small>
                      </span>
                    ) : (
                      <span className="muted">None</span>
                    )}
                  </td>
                  <td>
                    <Link className="button small" href={farmTradeHref(farm.id, market ? marketPair(market) : pair)}>
                      Trade
                    </Link>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function AssetsTab({ farm }: { farm: Farm }) {
  if (farm.type === "INDEX") return <IndexAllocation farm={farm} />;
  if (farm.type === "PERPETUAL") return <DtfPairs farm={farm} />;
  return <SpotHoldingsSummary farm={farm} />;
}

const ALLOCATION_COLORS = ["#f5a524", "#818cf8", "#f472b6", "#5fd0ae", "#61a5fa", "#f97362"];
const colorAt = (i: number) => ALLOCATION_COLORS[i % ALLOCATION_COLORS.length];

/**
 * Index DTF allocation: live weights against the manager's target model, with Edit targets.
 * Rebalancing (header action) only runs once targets are set.
 */
function IndexAllocation({ farm }: { farm: Farm }) {
  const signedIn = Boolean(useApp().session);
  const [editing, setEditing] = useState(false);
  const weights = indexWeights(farm);
  const flagged = weights.filter((w) => w.flagged);
  const set = targetsSet(farm);
  return (
    <section className="panel index-allocation-panel">
      <div className="panel-heading">
        <div>
          <h3>Asset weights vs. target</h3>
          <p>Compare the live allocation with your target model.</p>
        </div>
        <div className="allocation-head-actions">
          {set &&
            (flagged.length ? (
              <span className="allocation-alert">
                <Shield size={15} />
                {flagged.length} asset{flagged.length === 1 ? "" : "s"} over threshold
              </span>
            ) : (
              <Badge tone="mint">ON TARGET</Badge>
            ))}
          <button type="button" className={`button ${set ? "" : "primary"}`} onClick={() => (signedIn ? setEditing(true) : requestLogin("You need to log in to manage your DTF"))}>
            <SlidersHorizontal size={16} /> {set ? "Edit targets" : "Set targets"}
          </button>
        </div>
      </div>
      {!set && (
        <p className="allocation-unset" role="status">
          <Info size={15} aria-hidden="true" />
          The target model shows your launch weights. Review and save targets to enable Rebalance.
        </p>
      )}
      <div className="allocation-comparison">
        <div>
          <span><i className="current-dot" />Current allocation</span>
          <strong>100%</strong>
        </div>
        <div className="allocation-segments current">
          {weights.map((w, i) => (
            <i key={w.asset} style={{ width: `${w.current}%`, background: colorAt(i) }} title={`${w.asset} ${w.current.toFixed(1)}%`}>
              <span>{w.current >= 12 ? `${w.asset} ${w.current.toFixed(0)}%` : ""}</span>
            </i>
          ))}
        </div>
        <div>
          <span><i className="target-dot" />{set ? "Target model" : "Target model · launch weights"}</span>
          <strong>100%</strong>
        </div>
        <div className={`allocation-segments target ${set ? "" : "unset"}`}>
          {weights.map((w, i) => (
            <i key={w.asset} style={{ width: `${w.weight}%`, background: colorAt(i) }} title={`${w.asset} ${w.weight.toFixed(1)}%`}>
              <span>{w.weight >= 7 ? `${w.weight.toFixed(0)}%` : ""}</span>
            </i>
          ))}
        </div>
      </div>
      <div className="allocation-assets">
        {weights.map((w, i) => (
          <div className={set && w.flagged ? "flagged" : ""} key={w.asset}>
            <span className="allocation-asset-name">
              <AssetIcon symbol={w.asset} size={24} />
              <span>
                <strong>{w.asset}</strong>
                <small>{money((w.current / 100) * farm.tvl, true)}</small>
              </span>
            </span>
            <span><small>Current</small><strong>{w.current.toFixed(1)}%</strong></span>
            <span><small>Target</small><strong>{w.weight.toFixed(1)}%</strong></span>
            <b style={{ color: set && w.flagged ? "var(--warning)" : colorAt(i) }}>
              {w.drift >= 0 ? "+" : ""}
              {w.drift.toFixed(1)}pp
            </b>
          </div>
        ))}
      </div>
      {editing && <EditTargetsModal farm={farm} onClose={() => setEditing(false)} />}
    </section>
  );
}

/** Target weights editor: slider and exact % per asset, kept at 100% in total. */
function EditTargetsModal({ farm, onClose }: { farm: Farm; onClose: () => void }) {
  const app = useApp();
  const weights = indexWeights(farm);
  const initial = weights.map((w) => ({ asset: w.asset, weight: w.weight }));
  const [targets, setTargets] = useState(initial);
  const [error, setError] = useState("");
  const total = Math.round(targets.reduce((sum, t) => sum + t.weight, 0) * 100) / 100;
  const problem = targetErrors(targets);
  const changed = targets.some((t, i) => Math.abs(t.weight - initial[i].weight) >= 0.05);
  const firstTime = !targetsSet(farm);

  function update(index: number, weight: number) {
    setTargets((list) => setWeight(list, index, weight));
    setError("");
  }
  function save() {
    try {
      app.saveFarm(applyTargets(farm, targets));
      app.toast("Targets saved. Rebalance moves the portfolio to them. Preview only; nothing was sent on-chain.");
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save the targets. Try again.");
    }
  }
  return (
    <Modal title={firstTime ? "Set target weights" : "Edit target weights"} onClose={onClose} className="targets-modal">
      <p className="targets-intro">
        Set the weight each asset should hold. Rebalance then buys and sells to move the portfolio to these targets.
      </p>
      <div className="targets-preview" aria-hidden="true">
        {targets.map((t, i) => (
          <i key={t.asset} style={{ width: `${t.weight}%`, background: colorAt(i) }} />
        ))}
      </div>
      <ul className="targets-list">
        {targets.map((t, i) => {
          const now = weights[i]?.current ?? 0;
          const delta = t.weight - now;
          return (
            <li key={t.asset}>
              <span className="targets-asset">
                <AssetIcon symbol={t.asset} size={32} />
                <span>
                  <strong>
                    <i style={{ background: colorAt(i) }} aria-hidden="true" />
                    {t.asset}
                  </strong>
                  <small>Now {now.toFixed(1)}%</small>
                </span>
              </span>
              <WeightSlider label={t.asset} value={t.weight} onChange={(v) => update(i, v)} />
              <small className={`targets-delta ${Math.abs(delta) < 0.05 ? "" : delta > 0 ? "positive" : "negative"}`} title="Change from the current weight">
                {Math.abs(delta) < 0.05 ? "No change" : `${delta > 0 ? "Buy" : "Sell"} ${Math.abs(delta).toFixed(1)}pp`}
              </small>
            </li>
          );
        })}
      </ul>
      <div className={`targets-total ${problem ? "invalid" : ""}`}>
        <span>Total</span>
        <span className="targets-total-tools">
          <button
            type="button"
            className="text-link"
            onClick={() => {
              const n = targets.length;
              const each = Math.round((100 / n) * 10) / 10;
              setTargets(targets.map((t, i) => ({ ...t, weight: i === n - 1 ? Math.round((100 - each * (n - 1)) * 10) / 10 : each })));
            }}
          >
            Split equally
          </button>
          <button type="button" className="text-link" disabled={!changed} onClick={() => setTargets(initial)}>
            Reset
          </button>
          <strong>{total.toFixed(1)}%</strong>
        </span>
      </div>
      {(error || problem) && <p className="field-error" role="alert">{error || problem}</p>}
      <p className="targets-note">
        <Info size={14} aria-hidden="true" /> Preview: targets are saved on this DTF in this browser. Nothing is sent on-chain.
      </p>
      <div className="modal-actions">
        <button type="button" className="button" onClick={onClose}>Cancel</button>
        <button type="button" className="button primary" disabled={Boolean(problem) || (!changed && !firstTime)} onClick={save}>
          {firstTime && !changed ? "Confirm targets" : "Save targets"} <ArrowRight size={15} />
        </button>
      </div>
    </Modal>
  );
}
