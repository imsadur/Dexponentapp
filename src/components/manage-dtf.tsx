"use client";
import { ManagerStakeCard } from "./stake-ui";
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
  PauseCircle,
  PencilSimple,
  PlayCircle,
  Shield,
  SlidersHorizontal,
  Warning,
  X,
} from "@phosphor-icons/react";
import Link from "next/link";
import { useMemo, useState, type ReactNode } from "react";
import { hasFeature, isBasketType, protocolsOf, isTargetBasket, type Farm } from "@/domain/strategy";
import { INDICATIVE_NOTE, cleanTicker, demoAddress, dtfFromFarm, dtfHistory, dtfStats, explorerUrl, tickerFromName, txExplorerUrl } from "@/domain/dtf";
import { formatCount, formatSignedPct, formatSignedUsd, formatUsdCompact, MISSING, toneOf } from "@/domain/format";
import { indexHoldingWeights, indexWeights, spotComposition } from "@/domain/metrics";
import { farmSwapHref, farmTradeHref, strategyHref } from "@/domain/routes";
import { applyRebalance, rebalancePlan } from "@/domain/swap";
import { findPerpetualMarket, marketPair, placeDemoOrder, tokenChange } from "@/domain/trading";
import { DTF_MAX_LEVERAGE, linkLabel, parseLinks, parseMarkets, parseNetworks, venueByName } from "@/domain/venues";
import {
  activityFeed,
  dayLabel,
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
import { KeyStatsRow } from "./key-stats";
import { ProfileEditor } from "./profile-editor";
import { ActionMenu, type ActionMenuItem } from "./action-menu";
import { DepositsPausedBanner, PauseDepositsDialog } from "./deposit-pause-ui";
import { canControlDeposits, depositPause, resumeDeposits } from "@/domain/deposit-pause";
import { RichTextView } from "./rich-text";
import { thesisOf } from "@/domain/thesis";
import { DtfWithdrawals, DtfWithdrawalsPreview } from "./withdrawal-ui";
import { ContractLink, ShareMenu } from "./dtf-detail";
import { AssetStack, DtfLogo } from "./dtf-shared";
import { useApp } from "./provider";
import { RebalanceForm } from "./manager-actions";
import { PrivateShareButton } from "./private-share";
import { requestLogin } from "./sign-in-dialog";
import { PerformanceCard, type PerformanceMetric } from "./performance-card";
import { AssetIcon, Badge, EmptyState, LabelTip, Modal, money, NetworkIcon, SortableTh, sortRows, type SortState } from "./ui";

/**
 * The manager's workspace for one DTF: header, headline stats and the Overview, Details, Assets,
 * Transactions and Activity tabs. Preview data throughout; see domain/dtf-workspace.
 */

export const DTF_TABS = ["Overview", "Details", "Assets", "Transactions", "Withdrawals", "Fees", "Activity", "Holdings"] as const;
export type DtfTab = (typeof DTF_TABS)[number];

const typeName: Record<Farm["type"], string> = { INDEX: "Index", SPOT: "Spot", PERPETUAL: "Perpetual", DEGEN: "Degen", REBALANCED: "Rebalanced", SUPER: "Super" };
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

/**
 * Manager DTF header. At most two visible actions (secondary, then primary on the right), a Share icon, and a
 * "Manage" menu for everything used less often: edit the profile, pause or reopen deposits, then the
 * caller's extra operations (rebalance, bridge, ...) and anything destructive (liquidate) last.
 */
export function DtfHeader({
  farm,
  status,
  primary,
  secondary,
  menuItems = [],
  canManage = true,
}: {
  farm: Farm;
  status: ReactNode;
  primary?: ReactNode;
  secondary?: ReactNode;
  menuItems?: ActionMenuItem[];
  /** False when signed out: the page stays viewable, but the Manage menu needs an account. */
  canManage?: boolean;
}) {
  const app = useApp();
  const [dialog, setDialog] = useState<"edit" | "pause" | null>(null);
  const pause = depositPause(farm.values);
  const [now] = useState(() => Date.now());
  const dtf = useMemo(() => dtfFromFarm(farm, app.profile.name), [farm, app.profile.name]);
  const nav = useMemo(() => (farm.source === "local" ? null : dtfStats(dtf, now).nav), [farm.source, dtf, now]);
  const networks = parseNetworks(farm.values.launchNetworks, farm.network);
  const local = farm.source === "local";
  const base = String(farm.values.asset || "USDC");
  function reopen() {
    try {
      app.saveFarm(resumeDeposits(farm));
      app.toast("Deposits reopened (preview). No transaction was sent.");
    } catch (e) {
      app.toast(e instanceof Error ? e.message : "Couldn't reopen deposits. Try again.");
    }
  }
  return (
    <header className="dtfd-head dtfw-head">
      {dialog === "edit" && <ProfileEditor farm={farm} onClose={() => setDialog(null)} />}
      {dialog === "pause" && <PauseDepositsDialog farm={farm} onClose={() => setDialog(null)} />}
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
            {pause && <span className="dp-tag">Deposits paused</span>}
          </div>
        </div>
        <div className="dtfw-actions">
          {!local && (farm.values.visibility === "Private" ? <PrivateShareButton farm={farm} /> : <ShareMenu title={farm.name || "DTF"} href={strategyHref(farm.id)} />)}
          {!local && canManage && (
            <ActionMenu
              ariaLabel={`Manage ${farm.name || "DTF"}`}
              items={[
                // Live DTFs: only the profile (logo, thesis, documents) can still change.
                { key: "edit", label: "Edit DTF", hint: "Logo, thesis, files and videos", icon: <PencilSimple size={16} aria-hidden="true" />, onSelect: () => setDialog("edit") },
                ...(canControlDeposits(farm)
                  ? [
                      pause
                        ? { key: "deposits", label: "Reopen deposits", hint: `Paused · ${pause.reason}`, icon: <PlayCircle size={16} aria-hidden="true" />, onSelect: reopen }
                        : { key: "deposits", label: "Pause deposits", hint: "Stop new money; withdrawals stay open", icon: <PauseCircle size={16} aria-hidden="true" />, onSelect: () => setDialog("pause") },
                    ]
                  : []),
                ...menuItems.map((item, i) => (i === 0 ? { ...item, group: true } : item)),
              ]}
            />
          )}
          {secondary}
          {primary}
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
              <LabelTip label="PPS">Price per share: the value of one ${ticker(farm)} share in USD. Started at $1.00 at launch.</LabelTip>
            </dt>
            <dd className="dtfd-nav">{nav === null ? MISSING : `$${nav.toFixed(4)}`}</dd>
          </div>
        </dl>
      )}
    </header>
  );
}

/** Key stats and the green "Your earnings" card for this DTF, as on the manager Overview. */
export function DtfStats({ farm }: { farm: Farm }) {
  const app = useApp();
  const [now] = useState(() => Date.now());
  const dtfs = useMemo(() => (farm.source === "local" ? [] : [dtfFromFarm(farm, app.profile.name)]), [farm, app.profile.name]);
  return <KeyStatsRow dtfs={dtfs} now={now} scope="dtf" emptyCaption="Not deployed yet" />;
}

/* ------------------------------ Overview ------------------------------ */

export function OverviewTab({ farm, onAction, onTab }: { farm: Farm; onAction: (kind: AttentionAction, market?: string) => void; onTab: (tab: DtfTab, filter?: LedgerKind) => void }) {
  const [now] = useState(() => Date.now());
  const feed = useMemo(() => activityFeed(farm, now).slice(0, 5), [farm, now]);
  const hasPosition = farm.type === "PERPETUAL" && perpPosition(farm) !== null;
  const app = useApp();
  const dtf = useMemo(() => dtfFromFarm(farm, app.profile.name), [farm, app.profile.name]);
  if (farm.source === "local")
    return <EmptyState title="Performance begins after deployment" description="This DTF isn't deployed yet, so it holds no assets and has no activity." />;
  return (
    <div className="dtfw-overview">
      <DepositsPausedBanner farm={farm} />
      {/* Withdrawal requests first: they have deadlines. */}
      <DtfWithdrawalsPreview dtf={dtf} onViewAll={() => onTab("Withdrawals")} />
      <ManagerStakeCard farm={farm} />
      {/* Perp: markets first; open positions follow them, or drop to the end of the page while there are none. */}
      {farm.type === "PERPETUAL" ? <DtfPairs farm={farm} /> : isTargetBasket(farm.type) ? <RebalancedAllocation farm={farm} /> : isBasketType(farm.type) ? <IndexAllocation farm={farm} /> : <SpotHoldingsSummary farm={farm} />}
      {farm.type === "PERPETUAL" && hasPosition && <PerpPositions farm={farm} />}

      <div className="dtfw-split">
        <NavPanel farm={farm} />
        <section className="dtfw-section dtfw-split-col" aria-labelledby="dtfw-activity-title">
          <div className="dtfw-section-head">
            <div>
              <h2 id="dtfw-activity-title">Activity</h2>
              <p>Your actions, alerts and subscriber flows</p>
            </div>
            <button type="button" className="text-link dtfw-view-all" onClick={() => onTab("Activity")}>
              View all <ArrowRight size={13} />
            </button>
          </div>
          <div className="panel dtfw-activity-panel">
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

const MANAGER_METRICS: PerformanceMetric[] = [
  { id: "tvl", label: "NAV" },
  { id: "pps", label: "PPS" },
  { id: "return", label: "Yield" },
];

function NavPanel({ farm }: { farm: Farm }) {
  const app = useApp();
  const [now] = useState(() => Date.now());
  const dtf = useMemo(() => dtfFromFarm(farm, app.profile.name), [farm, app.profile.name]);
  const history = useMemo(() => dtfHistory(dtf, now), [dtf, now]);
  return (
    <section className="dtfw-section dtfw-split-col" aria-labelledby="dtfw-performance-title">
      <div className="dtfw-section-head">
        <div>
          <h2 id="dtfw-performance-title">Performance</h2>
          <p>NAV, share price and yield of this DTF</p>
        </div>
      </div>
      <div className="panel dtfw-nav">
        <PerformanceCard history={history} metrics={MANAGER_METRICS} targetApr={dtf.targetApr} footnote="Simulated" />
      </div>
    </section>
  );
}

/* ------------------------------- Details ------------------------------ */

export function DetailsTab({ farm }: { farm: Farm }) {
  const copy = useCopy();
  const networks = parseNetworks(farm.values.launchNetworks, farm.network);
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
          [protocolsOf(farm.values, true).length > 1 ? "Trading venues" : "Trading venue", protocolsOf(farm.values, true).join(", ") || "Hyperliquid"],
          [
            "Markets",
            parseMarkets(farm.values.markets, farm.values).length ? (
              <span className="dtfw-pills" key="m">
                {parseMarkets(farm.values.markets, farm.values).map((m) => (
                  <span key={m.symbol}>
                    {m.symbol} {m.max}×
                  </span>
                ))}
              </span>
            ) : (
              `Any market · up to ${DTF_MAX_LEVERAGE}×`
            ),
          ],
        ]
      : isBasketType(farm.type)
        ? [
            [protocolsOf(farm.values).length > 1 ? "Protocols" : "Protocol", protocolsOf(farm.values).join(", ") || MISSING],
            [
              "Assets",
              <span className="dtfw-pills" key="a">
                {farm.allocations.map((a) => (
                  <span key={a.asset}>
                    {a.asset} ≤ {a.weight}%
                  </span>
                ))}
              </span>,
            ],
          ]
        : [
            [protocolsOf(farm.values).length > 1 ? "Protocols" : "Protocol", protocolsOf(farm.values).join(", ") || MISSING],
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
    ["Subscriber verification", farm.values.kyc === "On" ? "KYC required" : "Not required"],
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
          {thesisOf(farm.values) ? <RichTextView html={thesisOf(farm.values)} className="dtfw-about" /> : <p className="dtfw-about">No thesis yet.</p>}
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

type LedgerSortKey = "type" | "wallet" | "amount" | "network" | "time";

export function TransactionsTab({ farm, initialFilter = "all" }: { farm: Farm; initialFilter?: "all" | LedgerKind }) {
  const app = useApp();
  const copy = useCopy();
  const [now] = useState(() => Date.now());
  // LP capital only: deposits and withdrawals.
  const ledger = useMemo(() => dtfLedger(farm, now).filter((r) => r.kind === "deposit" || r.kind === "withdrawal"), [farm, now]);
  const [filter, setFilter] = useState<"all" | LedgerKind>(initialFilter);
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState(10);
  const [sort, setSort] = useState<SortState<LedgerSortKey>>(null);
  const q = query.trim().toLowerCase();
  const rows = sortRows(
    ledger.filter((r) => (filter === "all" || r.kind === filter) && (!q || r.hash.toLowerCase().includes(q) || (r.address ?? "").toLowerCase().includes(q) || r.detail.toLowerCase().includes(q))),
    sort,
    (r, key) => (key === "type" ? kindLabel[r.kind] : key === "wallet" ? r.address ?? r.detail : key === "amount" ? r.amount : key === "network" ? r.network : Date.parse(r.at)),
  );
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

  if (!ledger.length) return <EmptyState title="No subscriber transactions yet" description="Subscriber deposits and withdrawals appear here once the DTF is live." />;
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
              <SortableTh col="type" label="type" sort={sort} onSort={setSort} firstDir="asc">Type</SortableTh>
              <SortableTh col="wallet" label="subscriber wallet" sort={sort} onSort={setSort} firstDir="asc">Subscriber wallet</SortableTh>
              <SortableTh col="amount" label="amount" sort={sort} onSort={setSort}>Amount</SortableTh>
              <SortableTh col="network" label="network" sort={sort} onSort={setSort} firstDir="asc">Network</SortableTh>
              <th scope="col">Tx hash</th>
              <SortableTh col="time" label="time" sort={sort} onSort={setSort}>Time</SortableTh>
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
                        <button type="button" aria-label="Copy subscriber address" onClick={() => copy(r.address!, "Subscriber address")}>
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
          <button type="button" className="button small" onClick={() => setShown((n) => n + 10)}>
            Load more
          </button>
        )}
      </div>
    </div>
  );
}

/* ------------------------------ Withdrawals ------------------------------ */

/** LP withdrawal requests on this DTF, with the liquidity available to pay them. */
export function WithdrawalsTab({ farm }: { farm: Farm }) {
  const app = useApp();
  const dtf = useMemo(() => dtfFromFarm(farm, app.profile.name), [farm, app.profile.name]);
  if (farm.source === "local") return <EmptyState title="No withdrawal requests yet" description="Subscriber withdrawal requests appear here once the DTF is live." />;
  return <DtfWithdrawals dtf={dtf} />;
}

/* ------------------------------ Activity ------------------------------ */

const FEED_FILTERS: { id: "all" | FeedCategory; label: string }[] = [
  { id: "all", label: "All" },
  { id: "trade", label: "Trades" },
  { id: "settings", label: "Settings" },
  { id: "alert", label: "Alerts" },
  { id: "lp", label: "Subscriber flows" },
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
  const venue = String(farm.values.venue || "Hyperliquid");
  const chosen = parseMarkets(farm.values.markets, farm.values);
  // No pairs set at launch: the DTF can trade any market on its venue, up to the DTF leverage limit.
  const anyMarket = chosen.length === 0;
  const picks = anyMarket
    ? (venueByName(venue)?.markets ?? []).map((m) => ({ symbol: m.symbol, max: Math.min(m.venueMax, DTF_MAX_LEVERAGE) }))
    : chosen;
  const position = perpPosition(farm);
  const quote = String(farm.values.quoteAsset || "USDC");
  const venueMax = (symbol: string) => venueByName(venue)?.markets.find((m) => m.symbol === symbol)?.venueMax;
  return (
    <section className="dtfw-section">
      <div className="dtfw-section-head">
        <div>
          <h2>Perp Market</h2>
          <p>
            {anyMarket
              ? `No pairs set at launch: the DTF can trade any ${venue} market, up to ${DTF_MAX_LEVERAGE}×.`
              : `Set at launch on ${venue}. The DTF trades only these pairs, up to each leverage cap.`}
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
  if (farm.type === "DEGEN") return <DegenHoldings farm={farm} />;
  if (isTargetBasket(farm.type)) return <RebalancedAllocation farm={farm} />;
  if (isBasketType(farm.type)) return <IndexAllocation farm={farm} />;
  if (farm.type === "PERPETUAL") return <DtfPairs farm={farm} />;
  return <SpotHoldingsSummary farm={farm} />;
}

/** Degen DTFs: what the DTF holds right now. No caps or targets: it can buy and sell any Solana token. */
function DegenHoldings({ farm }: { farm: Farm }) {
  const base = String(farm.values.asset || "USDC");
  const rows = indexHoldingWeights(farm)
    .filter((r) => r.weight > 0.005)
    .sort((a, b) => (a.asset === base ? 1 : b.asset === base ? -1 : b.weight - a.weight));
  return (
    <section className="dtfw-section">
      <div className="dtfw-section-head">
        <div>
          <h2>Holdings</h2>
          <p>This DTF can buy and sell any Solana token. Whatever isn&apos;t in a token stays in {base}.</p>
        </div>
        <Link className="button small primary" href={farmSwapHref(farm.id)}>
          <ArrowsLeftRight size={14} /> Trade
        </Link>
      </div>
      <div className="panel dtfw-table-wrap">
        <table className="dtfw-table">
          <thead>
            <tr>
              <th>Token</th>
              <th>Value</th>
              <th>Share of NAV</th>
              <th>24h</th>
              <th><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const isBase = r.asset === base;
              const ch = tokenChange(r.asset);
              return (
                <tr key={r.asset}>
                  <td><span className="dtfw-market"><AssetIcon symbol={r.asset} size={22} /><strong>{r.asset}</strong></span></td>
                  <td className="mono">{formatUsdCompact((r.weight / 100) * farm.tvl)}</td>
                  <td className="mono">{r.weight.toFixed(1)}%</td>
                  <td className={`mono ${isBase ? "" : toneOf(ch) ?? ""}`}>{isBase ? "—" : formatSignedPct(ch)}</td>
                  <td>
                    {isBase ? (
                      <span className="dtfw-row-note">Base asset</span>
                    ) : (
                      <span className="dtfw-row-actions">
                        <Link className="button small dtfw-buy" href={farmSwapHref(farm.id, { side: "buy", asset: r.asset })} aria-label={`Buy ${r.asset}`}>Buy</Link>
                        <Link className="button small dtfw-sell" href={farmSwapHref(farm.id, { side: "sell", asset: r.asset })} aria-label={`Sell ${r.asset}`}>Sell</Link>
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {rows.length <= 1 && (
        <p className="dtfw-note">
          <Info size={14} aria-hidden="true" /> No tokens yet. Open Trade to buy your first Solana token.
        </p>
      )}
    </section>
  );
}

const ALLOCATION_COLORS = ["#f5a524", "#818cf8", "#f472b6", "#5fd0ae", "#61a5fa", "#f97362"];
const colorAt = (i: number) => ALLOCATION_COLORS[i % ALLOCATION_COLORS.length];

/**
 * Index DTF holdings against the indicative allocation set at launch. Each asset's weight is a cap: the manager swaps
 * freely below it (the rest stays in the base asset) but a buy that would go above it is blocked.
 */
function IndexAllocation({ farm }: { farm: Farm }) {
  const weights = indexWeights(farm);
  const over = weights.filter((w) => w.flagged);
  const base = String(farm.values.asset || "USDC");
  const allocated = weights.reduce((sum, w) => sum + w.current, 0);
  return (
    <section className="dtfw-section">
      <div className="dtfw-section-head">
        <div>
          <h2>Holdings vs. indicative allocation</h2>
          <p>Each asset&apos;s cap was set at launch. You can hold less, but can&apos;t buy above it.</p>
        </div>
        <Link className="button small primary" href={farmSwapHref(farm.id, { side: "swap" })}>
          <ArrowsLeftRight size={14} /> Swap
        </Link>
      </div>
      <div className="panel dtfw-table-wrap">
        <table className="dtfw-table index-cap-table">
          <thead>
            <tr>
              <th>Asset</th>
              <th>Value</th>
              <th>Current</th>
              <th><LabelTip label="Indicative allocation">{INDICATIVE_NOTE}</LabelTip></th>
              <th>Room to buy</th>
              <th><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            {weights.map((w) => {
              const room = (w.headroom / 100) * farm.tvl;
              return (
                <tr key={w.asset}>
                  <td>
                    <span className="dtfw-market">
                      <AssetIcon symbol={w.asset} size={22} />
                      <strong>{w.asset}</strong>
                    </span>
                  </td>
                  <td className="mono">{formatUsdCompact((w.current / 100) * farm.tvl)}</td>
                  <td>
                    <span className="dtfw-lev">
                      <span className={`mono ${w.flagged ? "warning-text" : ""}`}>{w.current.toFixed(1)}%</span>
                      <span className="dtfw-lev-bar index-cap-bar" aria-hidden="true">
                        <i style={{ width: `${w.weight ? Math.min(100, (w.current / w.weight) * 100) : 0}%` }} />
                      </span>
                    </span>
                  </td>
                  <td className="mono">≤ {w.weight.toFixed(w.weight % 1 ? 1 : 0)}%</td>
                  <td className="mono">{w.flagged ? <span className="warning-text">Above cap</span> : formatUsdCompact(room)}</td>
                  <td>
                    <span className="dtfw-row-actions">
                      {w.flagged || room < 1 ? (
                        <span className="button small dtfw-buy" aria-disabled="true" title={`${w.asset} is at its ${w.weight}% cap`}>Buy</span>
                      ) : (
                        <Link className="button small dtfw-buy" href={farmSwapHref(farm.id, { side: "buy", asset: w.asset })} aria-label={`Buy ${w.asset}`}>Buy</Link>
                      )}
                      {w.current > 0.005 ? (
                        <Link className="button small dtfw-sell" href={farmSwapHref(farm.id, { side: "sell", asset: w.asset })} aria-label={`Sell ${w.asset}`}>Sell</Link>
                      ) : (
                        <span className="button small dtfw-sell" aria-disabled="true" title={`This DTF holds no ${w.asset}`}>Sell</span>
                      )}
                    </span>
                  </td>
                </tr>
              );
            })}
            <tr>
              <td>
                <span className="dtfw-market">
                  <AssetIcon symbol={base} size={22} />
                  <strong>{base}</strong>
                </span>
              </td>
              <td className="mono">{formatUsdCompact((Math.max(0, 100 - allocated) / 100) * farm.tvl)}</td>
              <td className="mono">{Math.max(0, 100 - allocated).toFixed(1)}%</td>
              <td className="mono">—</td>
              <td className="mono">—</td>
              <td><span className="dtfw-row-note">Base asset</span></td>
            </tr>
          </tbody>
        </table>
      </div>
      <p className="dtfw-note">
        <Info size={14} aria-hidden="true" />{" "}
        {over.length
          ? `${over.map((w) => w.asset).join(", ")} rose above its cap with price moves. You can sell or hold it, but not buy more until it's back under.`
          : "Index DTFs don't rebalance. Swap between assets to change the mix, inside each cap."}
      </p>
    </section>
  );
}

/**
 * Rebalanced DTFs: holdings against the indicative allocation, read as targets. Swaps can move the mix anywhere
 * (including tokens outside the allocation); Rebalance trades it back. Drift beyond the alert threshold is flagged.
 */
function RebalancedAllocation({ farm }: { farm: Farm }) {
  const app = useApp();
  const [open, setOpen] = useState(false);
  const plan = useMemo(() => rebalancePlan(farm), [farm]);
  const threshold = Number(farm.values.rebalanceThreshold) || 5;
  const drifted = plan.legs.filter((l) => Math.abs(l.current - l.target) >= threshold);
  const last = typeof farm.values.lastRebalancedAt === "string" ? farm.values.lastRebalancedAt : "";
  const base = String(farm.values.asset || "USDC");
  // Super DTFs show only the actions the manager turned on.
  const canRebalance = hasFeature(farm, "rebalance");
  const canSwap = hasFeature(farm, "swap");
  const canPerps = farm.type === "SUPER" && hasFeature(farm, "perps");
  function confirm() {
    try {
      app.saveFarm(applyRebalance(farm));
      app.toast("Rebalanced in preview. No transaction was sent.");
    } catch (e) {
      app.toast(e instanceof Error ? e.message : "Couldn't rebalance. Try again.");
    }
    setOpen(false);
  }
  return (
    <section className="dtfw-section">
      <div className="dtfw-section-head">
        <div>
          <h2>Holdings vs. indicative allocation</h2>
          <p>
            Targets set at launch.
            {canSwap ? " Swap into any supported token" : ""}
            {canSwap && canRebalance ? ", then rebalance back to the targets." : canRebalance ? " Rebalance back to them when prices move." : canSwap ? "." : ""}
            {canPerps ? " Perp positions are on the trading page." : ""}
          </p>
        </div>
        <span className="dtfw-row-actions">
          {canRebalance && (
            <button className="button small" onClick={() => setOpen(true)}>
              <ArrowsClockwise size={14} /> Rebalance
            </button>
          )}
          {canSwap && (
            <Link className={`button small ${canPerps ? "" : "primary"}`} href={farmSwapHref(farm.id, { side: "swap" })}>
              <ArrowsLeftRight size={14} /> Swap
            </Link>
          )}
          {canPerps && (
            <Link className="button small primary" href={farmTradeHref(farm.id)}>
              <ArrowUpRight size={14} /> Trade perps
            </Link>
          )}
        </span>
      </div>
      <div className="panel dtfw-table-wrap">
        <table className="dtfw-table index-cap-table">
          <thead>
            <tr>
              <th>Asset</th>
              <th>Value</th>
              <th>Current</th>
              <th><LabelTip label="Indicative allocation">Target weight for each token, set at launch. Rebalance trades the DTF back to these weights. Not a guarantee of future holdings.</LabelTip></th>
              <th>Drift</th>
              <th><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            {plan.legs.map((l) => {
              const drift = l.current - l.target;
              const off = Math.abs(drift) >= threshold;
              const isBase = l.asset === base;
              return (
                <tr key={l.asset}>
                  <td>
                    <span className="dtfw-market">
                      <AssetIcon symbol={l.asset} size={22} />
                      <strong>{l.asset}</strong>
                    </span>
                  </td>
                  <td className="mono">{formatUsdCompact(l.currentUsd)}</td>
                  <td>
                    <span className="dtfw-lev">
                      <span className="mono">{l.current.toFixed(1)}%</span>
                      <span className="dtfw-lev-bar index-cap-bar" aria-hidden="true">
                        <i style={{ width: `${l.target ? Math.min(100, (l.current / l.target) * 100) : l.current > 0 ? 100 : 0}%` }} />
                      </span>
                    </span>
                  </td>
                  <td className="mono">{l.target > 0 ? `${l.target.toFixed(l.target % 1 ? 1 : 0)}%` : isBase ? "0%" : "Not in allocation"}</td>
                  <td className={`mono ${off ? "warning-text" : ""}`}>{`${drift >= 0 ? "+" : "−"}${Math.abs(drift).toFixed(1)}%`}</td>
                  <td>
                    {isBase || !canSwap ? (
                      <span className="dtfw-row-note">{isBase ? "Base asset" : ""}</span>
                    ) : (
                      <span className="dtfw-row-actions">
                        <Link className="button small dtfw-buy" href={farmSwapHref(farm.id, { side: "buy", asset: l.asset })} aria-label={`Buy ${l.asset}`}>Buy</Link>
                        {l.currentUsd > 0.005 ? (
                          <Link className="button small dtfw-sell" href={farmSwapHref(farm.id, { side: "sell", asset: l.asset })} aria-label={`Sell ${l.asset}`}>Sell</Link>
                        ) : (
                          <span className="button small dtfw-sell" aria-disabled="true" title={`This DTF holds no ${l.asset}`}>Sell</span>
                        )}
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="dtfw-note">
        <Info size={14} aria-hidden="true" />{" "}
        {drifted.length
          ? `${drifted.map((l) => l.asset).join(", ")} ${drifted.length === 1 ? "is" : "are"} ${threshold}% or more away from target.${canRebalance ? " Rebalance to bring the DTF back." : ""}`
          : `Within ${threshold}% of every target.`}
        {last ? ` Last rebalanced ${new Date(last).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })}.` : ""}
      </p>
      {open && (
        <Modal title={`Rebalance ${farm.name}`} onClose={() => setOpen(false)}>
          <RebalanceForm farm={farm} onCancel={() => setOpen(false)} onConfirm={confirm} />
        </Modal>
      )}
    </section>
  );
}
