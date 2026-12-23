"use client";
import {
  ArrowSquareOut,
  CaretDown,
  CaretRight,
  Copy,
  DownloadSimple,
  Eye,
  Info,
  LinkSimple,
  ShareNetwork,
  TelegramLogo,
  Wallet,
  XLogo,
  SpinnerGap,
  WarningCircle,
  WarningOctagon,
  IdentificationCard,
} from "@phosphor-icons/react";
import Link from "next/link";
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import {
  ageInDays,
  demoHash,
  dtfCapacity,
  dtfStats,
  dtfActivity,
  dtfAllocation,
  indicativeAllocation,
  INDICATIVE_NOTE,
  dtfContract,
  canViewDtf,
  dtfDirectory,
  dtfDocuments,
  dtfHistory,
  dtfLongDescription,
  dtfReturn24h,
  dtfUtilization,
  explorerUrl,
  maskAddress,
  txExplorerUrl,
  managerSummary,
  similarDtfs,
  type DtfDocument,
  type PublicDtf,
} from "@/domain/dtf";
import {
  minDepositUnits,
  unitPrice,
  applyDeposit,
  applyWithdraw,
  balanceOf,
  depositError,
  heldDays,
  isLocked,
  parseAmount,
  redemption,
  withdrawError,
  type DtfPosition,
} from "@/domain/dtf-portfolio";
import { capError, STAKE_RULES } from "@/domain/manager-stake";
import { accruedFees, dueAtFor, instantLiquidity, withdrawalGasUsd, withdrawalQuote, type WithdrawalKind, type WithdrawalRequest } from "@/domain/withdrawals";
import { WithdrawConfirmDialog } from "./withdraw-confirm";
import { RichTextView } from "./rich-text";
import { DtfCommunity } from "./dtf-community";
import { DtfVideosPanel, VideoPlayer } from "./dtf-videos";
import { cleanVideos, type DtfVideo } from "@/domain/videos";
import { ApplicableFeeRows, FeesAndCharges, InvestmentReviewDialog, PositionFeeDetails, useLpFees } from "./fee-ui";
import { agreementAfterDeposit, rateForDeposit } from "@/domain/fee-schedule";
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
import {
  FEE_TOOLTIPS,
  COOLDOWN_MAX_DAYS,
  COOLDOWN_TOOLTIP,
  formatCooldown,
  depositFeePct,
  earlyExitTooltip,
  estimateShares,
  formatFeePct,
  vaultFees,
  type VaultFees,
} from "@/domain/fees";
import { dtfReturn, isManagedFarm, lpRow, type LpRow } from "@/domain/positions";
import { farmDetailHref, strategyHref } from "@/domain/routes";
import { PerformanceCard, type PerformanceMetric } from "./performance-card";
import { DocIcon } from "./doc-icons";
import { docKey, isPreviewable, openDocFile } from "./doc-store";
import {
  AssetStack,
  DtfLogo,
  DtfAge,
  ReturnFigure,
  tokenAmount,
  usdAsToken,
  typeLabel,
} from "./dtf-shared";
import { useApp } from "./provider";
import { DepositsPausedNotice } from "./deposit-pause-ui";
import { KYC_LEVELS } from "@/domain/kyb";
import { PrivateDtfGate, PrivateShareButton, PrivateTag } from "./private-share";
import { useDtfViewer } from "./use-dtf-viewer";
import { useDtfPortfolio } from "./use-dtf-portfolio";
import { useWithdrawals } from "./use-withdrawals";
import { LpWithdrawalGroup, WithdrawOptions, recentRequests, useCancelWithdrawal, useClaimWithdrawals } from "./withdrawal-ui";
import { Missing, Pct } from "./positions";
import { AssetIcon, EmptyState, LabelTip, Modal, NetworkIcon, Tip } from "./ui";
import { PageSkeleton } from "./loaders";
import { DegenRiskAlert } from "./degen-risk";

/** Cooldown row: the withdrawal settlement time this DTF's manager set. */
function CooldownRow({ fees }: { fees: VaultFees }) {
  return (
    <div>
      <dt><LabelTip label="Cooldown">{COOLDOWN_TOOLTIP}</LabelTip></dt>
      <dd>{formatCooldown(fees.cooldownDays)}</dd>
    </div>
  );
}

/** Lock-in row, only for DTFs that have one. */
function LockInRow({ dtf }: { dtf: PublicDtf }) {
  if (dtf.lockupDays <= 0) return null;
  return (
    <div>
      <dt><LabelTip label="Lock-in">New deposits can't be withdrawn until the lock-in ends. The cooldown starts after you request a withdrawal.</LabelTip></dt>
      <dd>{formatCount(dtf.lockupDays)} days</dd>
    </div>
  );
}


const shortHash = (value: string, start = 6, end = 4) => `${value.slice(0, start)}…${value.slice(-end)}`;
const dateLabel = (launchedAt: string) => formatDate(launchedAt);

export function DtfDetail({ id }: { id: string }) {
  const app = useApp();
  const viewer = useDtfViewer();
  const all = useMemo(() => dtfDirectory(app.farms, app.profile.name), [app.farms, app.profile.name]);
  const dtfs = useMemo(() => all.filter((d) => canViewDtf(d, viewer)), [all, viewer]);
  const dtf = all.find((d) => d.id === id);
  if (!app.ready) return <PageSkeleton variant="detail" label="Loading DTF" />;
  // A private DTF opens only for its manager and the people they invited (by signed-in email).
  if (dtf && !canViewDtf(dtf, viewer)) return <PrivateDtfGate signedIn={Boolean(app.session)} />;
  if (!dtf)
    return (
      <EmptyState
        title="DTF not found"
        description="This DTF may have been retired, or the link is incomplete."
        href="/app/strategies/"
        label="Explore DTFs"
      />
    );
  return <DtfProfile key={dtf.id} dtf={dtf} dtfs={dtfs} />;
}

function useCopy() {
  const app = useApp();
  return async (text: string, what: string) => {
    try {
      await navigator.clipboard.writeText(text);
      app.toast(`${what} copied.`);
    } catch {
      app.toast(`Couldn't copy the ${what.toLowerCase()}. Select it and copy manually.`);
    }
  };
}

/** Share menu. `href` overrides the shared link (defaults to this page), e.g. the public profile. */
export function ShareMenu({ title, href }: { title: string; href?: string }) {
  const copy = useCopy();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const menuId = useId();
  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      if (!ref.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
  const url = () => (href ? new URL(href, window.location.origin).toString() : window.location.href);
  const text = `${title} on Dexponent`;
  function openWindow(href: string) {
    window.open(href, "_blank", "noopener,noreferrer");
    setOpen(false);
  }
  async function nativeShare() {
    try {
      await navigator.share({ title: text, url: url() });
    } catch {
      /* dismissed by the user */
    }
    setOpen(false);
  }
  return (
    <div className="dtfd-share-wrap" ref={ref}>
      <button
        className="button small dtfd-share-btn"
        aria-label="Share this DTF"
        title="Share"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen((v) => !v)}
      >
        <ShareNetwork size={16} aria-hidden="true" />
      </button>
      {open && (
        <div className="dtfd-share-menu" id={menuId} role="menu">
          <button role="menuitem" onClick={() => { copy(url(), "Link"); setOpen(false); }}><LinkSimple size={16} /> Copy link</button>
          <button role="menuitem" onClick={() => openWindow(`https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url())}`)}><XLogo size={16} /> Share on X</button>
          <button role="menuitem" onClick={() => openWindow(`https://t.me/share/url?url=${encodeURIComponent(url())}&text=${encodeURIComponent(text)}`)}><TelegramLogo size={16} /> Share on Telegram</button>
          {typeof navigator !== "undefined" && "share" in navigator && (
            <button role="menuitem" onClick={nativeShare}><ShareNetwork size={16} /> More options…</button>
          )}
        </div>
      )}
    </div>
  );
}

type Panel = "position" | "manage";

function readParams() {
  const params = new URLSearchParams(window.location.search);
  const view = params.get("view");
  const action = params.get("action");
  return {
    view: view === "manage" ? "manage" : view === "position" ? "position" : null,
    action: action === "withdraw" ? "withdraw" : action === "deposit" ? "deposit" : null,
  } as { view: Panel | null; action: Mode | null };
}

function DtfProfile({ dtf, dtfs }: { dtf: PublicDtf; dtfs: PublicDtf[] }) {
  const app = useApp();
  // The manager's own Farm, when they're viewing it (only they can share a private DTF).
  const ownFarm = dtf.farmId ? app.myFarms.find((f) => f.id === dtf.farmId) : undefined;
  const { portfolio, save, connected, loaded, wallet } = useDtfPortfolio();
  const [now, setNow] = useState(() => Date.now());
  const withdrawals = useWithdrawals();
  // This wallet's withdrawal requests on this DTF: pending, plus those settled in the last 7 days.
  const myRequests = useMemo(
    () => (wallet ? recentRequests(withdrawals.requests.filter((r) => r.dtfId === dtf.id && r.lp.toLowerCase() === wallet.toLowerCase()), withdrawals.now, 7) : []),
    [withdrawals.requests, withdrawals.now, dtf.id, wallet],
  );
  const cancelRequest = useCancelWithdrawal(() => setNow(Date.now()));
  const claimRequests = useClaimWithdrawals(() => setNow(Date.now()));
  const history = useMemo(() => dtfHistory(dtf, now), [dtf, now]);
  const stats = useMemo(() => dtfStats(dtf, now), [dtf, now]);
  const contract = dtfContract(dtf);
  const ret24h = useMemo(() => dtfReturn24h(dtf, now), [dtf, now]);
  const managedIds = useMemo(() => new Set(app.myFarms.filter(isManagedFarm).map((f) => f.id)), [app.myFarms]);
  // Manager data is gated on the connected wallet owning the DTF, never on the URL.
  const farm = dtf.farmId ? app.myFarms.find((f) => f.id === dtf.farmId && isManagedFarm(f)) : undefined;
  const lp = useMemo(() => lpRow(dtf, portfolio, now, managedIds), [dtf, portfolio, now, managedIds]);
  const isLP = connected && (Boolean(portfolio.positions[dtf.id]) || lp.entries.length > 0 || myRequests.length > 0);
  /** The subscriber's fee terms: the position card shows only a pending offer; the Fees tab shows the rest. */
  const feeTerms = (variant: "offer" | "full") =>
    portfolio.positions[dtf.id] ? (
      <PositionFeeDetails
        variant={variant}
        dtf={dtf}
        position={portfolio.positions[dtf.id]}
        wallet={wallet ?? null}
        value={lp.value}
        deposited={lp.deposited}
        pnl={lp.totalPnl ?? 0}
        firstDepositAt={portfolio.ledger.find((e) => e.dtfId === dtf.id && e.kind === "deposit")?.at ?? null}
      />
    ) : null;
  const [params, setParams] = useState<{ view: Panel | null; action: Mode | null }>({ view: null, action: null });
  useEffect(() => setParams(readParams()), []);

  return (
    <div className="dtfd">

      <div className="dtfd-layout">
        <div className="dtfd-primary">
          <header className="dtfd-head">
            <div className="dtfd-title">
              <DtfLogo dtf={dtf} size="lg" />
              <div>
                <h1>{dtf.name}</h1>
                <div className="dtfd-tags">
                  <span className="dtf-ticker">${dtf.symbol}</span>
                  <span className={`dtf-type ${dtf.type.toLowerCase()}`}>{typeLabel[dtf.type]}</span>
                  {dtf.visibility === "Private" && <PrivateTag />}
                  <span className="dtfd-network" title={dtf.network} role="img" aria-label={`Network: ${dtf.network}`}>
                    <NetworkIcon network={dtf.network} size={18} />
                  </span>
                  {dtf.depositPause && <span className="dp-tag">Deposits paused</span>}
                </div>
              </div>
              {dtf.visibility === "Private" ? (
                // Private: only the manager gets Share (invite by email), top-right like on public DTFs.
                ownFarm ? (
                  <div className="dtfd-share-wrap">
                    <PrivateShareButton farm={ownFarm} />
                  </div>
                ) : null
              ) : (
                <ShareMenu title={dtf.name} />
              )}
            </div>
            <dl className="dtfd-meta">
              <div>
                <dt>CA:</dt>
                <dd>
                  <ContractLink network={dtf.network} address={contract} />
                </dd>
              </div>
              <div><dt>Deposit</dt><dd><AssetIcon symbol={dtf.baseAsset} size={16} /> {dtf.baseAsset}</dd></div>
              <div><dt>Holds</dt><dd><AssetStack assets={dtf.assets} max={4} size={16} /> {formatCount(dtf.assets.length)} token{dtf.assets.length === 1 ? "" : "s"}</dd></div>
              <div>
                <dt><LabelTip label="PPS">Price per share: the value of one ${dtf.symbol} share in USD. Started at $1.00 at launch.</LabelTip></dt>
                <dd className="dtfd-nav">{stats.nav === null ? MISSING : `$${stats.nav.toFixed(4)}`}</dd>
              </div>
            </dl>
          </header>

          {dtf.type === "DEGEN" && <DegenRiskAlert variant="lp" />}

          <dl className="dtfd-stats three">
            <div>
              <dt>
                <LabelTip label="NAV">Net asset value: total value deposited by subscribers, at the latest PPS. Not the manager&apos;s own funds.</LabelTip>
              </dt>
              <dd><Tip tip={formatUsdPrecise(dtf.tvl)}>{formatUsdCompact(dtf.tvl)}</Tip></dd>
            </div>
            <div>
              <dt>
                <LabelTip label="Return">
                  {lp.ret.kind === "apy"
                    ? "APY from the last 7 days, after fees. Small figure is the last 24h. Not guaranteed."
                    : "Return since launch, after fees. Not annualised: under 90 days old. Small figure is the last 24h."}
                </LabelTip>
              </dt>
              <dd className="dtfd-return">
                <span className={lp.ret.kind === "apy" ? "" : toneOf(lp.ret.value) ?? ""}>
                  {lp.ret.value === null ? MISSING : lp.ret.kind === "apy" ? formatPct(lp.ret.value) : formatSignedPct(lp.ret.value)}
                </span>
                <small className={toneOf(ret24h) ?? ""} aria-label={`${formatSignedPct(ret24h)} in the last 24 hours`}>{formatSignedPct(ret24h)}</small>
              </dd>
            </div>
            <div>
              <dt>
                <LabelTip label="Target APR">Manager&apos;s yearly target. Returns are not guaranteed.</LabelTip>
              </dt>
              <dd>{formatPct(dtf.targetApr)}</dd>
            </div>
          </dl>

          <DtfTabs
            panels={{
              performance: () => (
                <>
                  <PerformanceSection dtf={dtf} history={history} />
                  <ActivitySection>
                    <DtfCommunity
                      dtf={dtf}
                      canPost={isLP}
                      blocked={
                        !connected
                          ? { title: "Connect a wallet to post", body: `Subscribers of ${dtf.name} can share their thoughts here.` }
                          : { title: "Deposit to join the conversation", body: `Only subscribers of ${dtf.name} can post. Reading is open to everyone.` }
                      }
                    />
                  </ActivitySection>
                  <SimilarDtfs items={similarDtfs(dtfs, dtf, 3)} now={now} />
                </>
              ),
              thesis: () => <DetailsSection dtf={dtf} />,
              stats: () => <KeyDetailsSection dtf={dtf} contract={contract} now={now} />,
              transactions: () => <TransactionsPanel dtf={dtf} now={now} />,
              fees: () => (isLP && portfolio.positions[dtf.id] ? <div className="fx-pair">{feeTerms("full")}<FeesAndCharges dtf={dtf} title="DTF fees" /></div> : <FeesAndCharges dtf={dtf} />),
              documents: () => <DocumentsCard dtf={dtf} />,
              videos: () => <VideosCard dtf={dtf} />,
              allocation: () => <AllocationSection dtf={dtf} startOpen />,
            }}
          />
        </div>

        <div className="dtfd-side">
          <div className="dtfd-trade">
            <TradeCard
                  key={params.action ?? "deposit"}
                  dtf={dtf}
                  nav={stats.nav}
                  held={lp.value}
                  initialMode={params.action ?? "deposit"}
                  connected={connected}
                  loaded={loaded}
                  portfolio={portfolio}
                  save={save}
                  onRecorded={() => setNow(Date.now())}
                />
            {isLP && (
              <PositionCard
                dtf={dtf}
                row={lp}
                requests={myRequests}
                now={withdrawals.now}
                onCancel={cancelRequest}
                onClaim={claimRequests}
                fees={feeTerms("offer")}
              />
            )}
          </div>
          <div className="dtfd-about">
            {/* Manage link only for the DTF's own manager; gated on workspace ownership, not the URL. */}
            <ManagerCard dtfs={dtfs} manager={dtf.manager} manageHref={farm ? farmDetailHref(farm.id) : undefined} />
          </div>
        </div>
      </div>

    </div>
  );
}

function Description({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className="dtfd-desc">
      <p id={id} className={open ? "open" : ""}>{text}</p>
      <button className="text-link" aria-expanded={open} aria-controls={id} onClick={() => setOpen((v) => !v)}>
        {open ? "Show less" : "Show more"}
      </button>
    </div>
  );
}

/* ------------------------------- Performance ------------------------------ */

const metricTabs: PerformanceMetric[] = [
  { id: "return", label: "Return" },
  { id: "tvl", label: "NAV" },
  { id: "apy", label: "APY" },
];

function PerformanceSection({ dtf, history }: { dtf: PublicDtf; history: ReturnType<typeof dtfHistory> }) {
  return (
    <section className="dtfd-section" aria-labelledby="dtf-performance">
      <div className="dtfd-section-head">
        <h2 id="dtf-performance">Performance</h2>
      </div>
      {/* Young DTFs default to their whole history; older ones to the last 30 days. */}
      <PerformanceCard history={history} metrics={metricTabs} targetApr={dtf.targetApr} defaultRange={ageInDays(dtf.launchedAt) < 90 ? "ALL" : "30D"} />
    </section>
  );
}

/* -------------------------------- Allocation ------------------------------ */

function AllocationSection({ dtf, startOpen = false }: { dtf: PublicDtf; startOpen?: boolean }) {
  const rows = useMemo(() => dtfAllocation(dtf), [dtf]);
  const caps = useMemo(() => indicativeAllocation(dtf), [dtf]);
  const capped = caps.length > 0;
  const hasRates = rows.some((row) => row.apy !== null);
  const [open, setOpen] = useState(startOpen);
  const bodyId = useId();
  const count = capped ? caps.length : rows.length;
  return (
    <section className="dtfd-section" aria-labelledby="dtf-allocation">
      <div className="dtfd-section-head">
        <h2 id="dtf-allocation">
          <button type="button" className="dtfd-collapse" aria-expanded={open} aria-controls={bodyId} onClick={() => setOpen((v) => !v)}>
            Allocation
            <span className="dtfd-collapse-meta">{count} {count === 1 ? "asset" : "assets"}</span>
            <CaretDown size={16} weight="bold" aria-hidden="true" />
          </button>
        </h2>
      </div>
      <div id={bodyId} className="dtfd-collapse-body" hidden={!open}>
      <div className="dtfd-table-wrap">
        {capped ? (
          // Index DTFs: only the indicative allocation set at creation (each asset's maximum).
          <table className="dtfd-table">
            <thead>
              <tr>
                <th scope="col">Asset</th>
                <th scope="col" className="numeric">
                  Allocation <LabelTip label="(Indicative)">{INDICATIVE_NOTE}</LabelTip>
                </th>
              </tr>
            </thead>
            <tbody>
              {caps.map((cap) => (
                <tr key={cap.asset}>
                  <td>
                    <span className="dtfd-market">
                      <AssetIcon symbol={cap.asset} size={26} />
                      <span><strong>{cap.asset}</strong></span>
                    </span>
                  </td>
                  <td className="numeric"><strong className="dtfd-cap">{dtf.type === "REBALANCED" || dtf.type === "SUPER" ? `Target ${cap.cap}%` : `Up to ${cap.cap}%`}</strong></td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
        <table className="dtfd-table">
          <thead>
            <tr>
              <th scope="col">Asset</th>
              {hasRates && <th scope="col" className="numeric">APY</th>}
              <th scope="col" className="numeric">Allocation</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <td>
                  <span className="dtfd-market">
                    <AssetIcon symbol={row.asset} size={26} />
                    <span><strong>{row.label}</strong><small>{row.venue}</small></span>
                  </span>
                </td>
                {hasRates && <td className="numeric">{row.apy === null ? <span className="muted" title={row.id === "idle" ? "Idle capital earns no yield" : "Spot holdings earn price movement, not yield"}>—</span> : `${row.apy.toFixed(2)}%`}</td>}
                <td className="numeric">
                  <span className="dtfd-share"><strong>{row.share.toFixed(2)}%</strong><small>{formatUsdCompact((row.share / 100) * dtf.tvl)}</small></span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        )}
      </div>
      {capped && (
        <p className="dtfd-cap-note" role="note">
          <Info size={15} aria-hidden="true" />
          <span><strong>Indicative allocation is a maximum.</strong> {INDICATIVE_NOTE} Capital not in these assets is held in {dtf.baseAsset}.</span>
        </p>
      )}
      <p className="dtfd-note"><Info size={13} /> {hasRates ? "Market rates are shown before DTF fees." : "Spot holdings earn price movement rather than yield."}</p>
      </div>
    </section>
  );
}

const docSize = (bytes: number) => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

export function ContractLink({ network, address, start = 6, end = 4 }: { network: string; address: string; start?: number; end?: number }) {
  const href = explorerUrl(network, address);
  const text = shortHash(address, start, end);
  if (!href) return <code className="dtfd-ca">{text}</code>;
  return (
    <a className="dtfd-ca" href={href} target="_blank" rel="noreferrer" title={`View on ${network} explorer`}>
      <code>{text}</code>
      <ArrowSquareOut size={12} aria-hidden="true" />
      <span className="sr-only"> (opens {network} explorer in a new tab)</span>
    </a>
  );
}

/** One document: type icon, name and size, plus View (or Download for Office files). */
/** Placeholder files behind the example DTFs' documents; each says it is a sample. */
const SAMPLE_FILES: Record<string, string> = { PDF: "/samples/sample.pdf", DOCX: "/samples/sample.docx", DOC: "/samples/sample.docx", PPTX: "/samples/sample.pptx", PPT: "/samples/sample.pptx" };

/** One document: type icon, name and size, plus View (or Download for Office files). */
function DocumentRow({ doc, farmId }: { doc: DtfDocument; farmId?: string }) {
  const [state, setState] = useState<"idle" | "opening" | "missing">("idle");
  const sample = doc.demo ? SAMPLE_FILES[doc.type.toUpperCase()] : undefined;
  const stored = Boolean(farmId && doc.id);
  const label = isPreviewable(doc.type) ? "View" : "Download";
  const open = async () => {
    if (sample) {
      if (label === "View") {
        window.open(sample, "_blank", "noopener");
        return;
      }
      // Fetch first: hosts can send their own filename header, which overrides `download` on a plain link.
      setState("opening");
      try {
        const response = await fetch(sample);
        if (!response.ok) throw new Error(String(response.status));
        const url = URL.createObjectURL(await response.blob());
        const link = document.createElement("a");
        link.href = url;
        link.download = doc.name;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
        setState("idle");
      } catch {
        setState("missing");
      }
      return;
    }
    if (!farmId || !doc.id) return;
    setState("opening");
    const ok = await openDocFile(docKey(farmId, doc.id), doc.name, doc.type);
    setState(ok ? "idle" : "missing");
  };
  // A failed sample download can be retried; a missing upload cannot.
  const unavailable = !sample && (!stored || state === "missing");
  const why = sample ? "Couldn't download this file. Try again." : stored ? "This file isn't stored in this browser. Ask the manager to upload it again." : "No file is attached to this document.";
  return (
    <li>
      <span className={`dtfd-doc-type ${doc.type.toLowerCase()}`}><DocIcon type={doc.type} size={20} /></span>
      <span>
        <strong>{doc.name}</strong>
        <small>{doc.type} · {docSize(doc.size)}{sample ? " · Sample file" : ""}</small>
      </span>
      <button
        type="button"
        className="button small dtfd-doc-view"
        onClick={open}
        disabled={unavailable || state === "opening"}
        title={unavailable ? why : undefined}
        aria-label={`${label} ${doc.name}`}
      >
        {label === "View" ? <Eye size={14} aria-hidden="true" /> : <DownloadSimple size={14} aria-hidden="true" />}
        {state === "opening" ? "Opening…" : sample && state === "missing" ? "Retry" : label}
      </button>
    </li>
  );
}

/** About the DTF: the generated summary, then the manager's thesis with the date it was last updated. */
function DetailsSection({ dtf }: { dtf: PublicDtf }) {
  const app = useApp();
  const own = dtf.farmId ? app.farms.find((farm) => farm.id === dtf.farmId) : undefined;
  const uploads = own?.documents;
  const [video, setVideo] = useState<DtfVideo | null>(null);
  return (
    <section className="dtfd-section" id="dtf-terms" aria-labelledby="dtf-details-title">
      <div className="dtfd-section-head"><h2 id="dtf-details-title">DTF details</h2></div>
      <Description text={dtfLongDescription(dtf)} />
      {dtf.thesis && (
        <div className="dtfd-thesis" aria-labelledby="dtf-thesis-title">
          <div className="dtfd-thesis-head">
            <h3 id="dtf-thesis-title" className="sr-only">DTF thesis</h3>
            <p className="dtfd-updated">
              <span>Updated on</span> <time dateTime={dtf.thesisUpdatedAt ?? dtf.launchedAt}>{dtf.thesisUpdatedAt ? formatDate(dtf.thesisUpdatedAt) : dateLabel(dtf.launchedAt)}</time>
            </p>
          </div>
          <RichTextView
            html={dtf.thesis}
            onOpenDoc={(docId) => {
              const doc = uploads?.find((d) => d.id === docId);
              if (!doc || !dtf.farmId) return;
              openDocFile(docKey(dtf.farmId, docId), doc.name, (doc.name.split(".").pop() || "file").toUpperCase()).then((ok) => ok || app.toast("This file isn't available in this browser."));
            }}
            onOpenVideo={(videoId) => {
              const v = cleanVideos(own?.videos).find((x) => x.id === videoId);
              if (v) setVideo(v);
              else app.toast("This video was removed by the manager.");
            }}
          />
        </div>
      )}
      {video && <VideoPlayer video={video} farmId={dtf.farmId} onClose={() => setVideo(null)} />}
    </section>
  );
}

/** Token, terms, liquidity and trust facts, shown below the performance chart. */
function KeyDetailsSection({ dtf, contract, now }: { dtf: PublicDtf; contract: string; now: number }) {
  const copy = useCopy();
  const fees = vaultFees(dtf);
  return (
    <section className="dtfd-section" aria-labelledby="dtf-key-details">
      <div className="dtfd-section-head"><h2 id="dtf-key-details">Key details</h2></div>
      <div className="dtfd-groups">
        <DetailGroup title="Token">
          <div><dt>Token name</dt><dd>{dtf.name}</dd></div>
          <div><dt>Ticker</dt><dd className="dtf-ticker">${dtf.symbol}</dd></div>
          <div><dt>Network</dt><dd className="dtfd-inline"><NetworkIcon network={dtf.network} size={14} /> {dtf.network}</dd></div>
          <div>
            <dt>Contract</dt>
            <dd className="dtfd-contract-row">
              <ContractLink network={dtf.network} address={contract} />
              <button className="dtfd-icon-btn" aria-label="Copy contract address" title="Copy" onClick={() => copy(contract, "Contract address")}><Copy size={13} /></button>
            </dd>
          </div>
        </DetailGroup>
        <DetailGroup title="Terms">
          <div><dt>Minimum deposit</dt><dd>{formatCount(minDepositUnits(dtf.baseAsset, dtf.minDeposit))} {dtf.baseAsset}</dd></div>
          {dtf.kycRequired && <div><dt>Subscriber verification</dt><dd>KYC required</dd></div>}
          <div><dt><LabelTip label="Visibility">Set by the manager. Public DTFs are open to any subscriber; private DTFs are shared by the manager.</LabelTip></dt><dd>{dtf.visibility ?? "Public"}</dd></div>
        </DetailGroup>
        <DetailGroup title="Liquidity">
          <CooldownRow fees={fees} />
          <LockInRow dtf={dtf} />
          <div><dt><LabelTip label="Liquidity buffer">Share of NAV always kept idle to pay withdrawals.</LabelTip></dt><dd>{dtf.bufferPct}% minimum</dd></div>
          <CapacityRow dtf={dtf} />
        </DetailGroup>
        <DetailGroup title="Trust">
          {dtf.managerStake !== undefined && (
            <div><dt><LabelTip label="Manager stake">The manager&apos;s own money in this DTF. It&apos;s locked, and it sets how much subscribers can deposit.</LabelTip></dt><dd>{formatUsdCompact(dtf.managerStake)}</dd></div>
          )}
          <div><dt><LabelTip label="Total subscribers">People who have put money into this DTF. They can withdraw under its withdrawal terms.</LabelTip></dt><dd>{formatCount(dtf.lps)}</dd></div>
          <div><dt>Age</dt><dd><Tip tip={`Launched ${dateLabel(dtf.launchedAt)}`}><DtfAge launchedAt={dtf.launchedAt} now={now} /></Tip></dd></div>
        </DetailGroup>
      </div>
    </section>
  );
}

/** Supporting documents, in the right column below the deposit and position cards. */
function DocumentsCard({ dtf }: { dtf: PublicDtf }) {
  const app = useApp();
  const own = dtf.farmId ? app.farms.find((farm) => farm.id === dtf.farmId) : undefined;
  const docs = dtfDocuments(dtf, own?.documents);
  return (
    <section className="dtfd-side-docs" id="dtf-risks" aria-labelledby="dtf-docs">
      <h2 id="dtf-docs" className="dtfd-side-title">Documents {docs.length > 0 && <span className="muted">({docs.length})</span>}</h2>
      {docs.length ? (
        <ul className="dtfd-docs">
          {docs.map((doc) => (
            <DocumentRow key={doc.id ?? doc.name} doc={doc} farmId={dtf.farmId} />
          ))}
        </ul>
      ) : (
        <p className="dtfd-empty-line">The manager hasn&apos;t published any documents yet.</p>
      )}
    </section>
  );
}

function VideosCard({ dtf }: { dtf: PublicDtf }) {
  const app = useApp();
  const own = dtf.farmId ? app.farms.find((farm) => farm.id === dtf.farmId) : undefined;
  const videos = useMemo(() => cleanVideos(own?.videos), [own?.videos]);
  return <DtfVideosPanel videos={videos} farmId={dtf.farmId} dtfName={dtf.name} />;
}

/** Subscriber posts, under the performance chart. Old ?tab=activity links scroll here. */
function ActivitySection({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (q.get("tab") === "activity" || window.location.hash === "#dtf-activity") ref.current?.scrollIntoView({ block: "start" });
  }, []);
  return (
    <section className="dtfd-section" id="dtf-activity" aria-labelledby="dtf-activity-title" ref={ref}>
      <div className="dtfd-section-head">
        <h2 id="dtf-activity-title">Activity</h2>
      </div>
      {children}
    </section>
  );
}

function DetailGroup({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section className="dtfd-group" aria-labelledby={id}>
      <h3 id={id}>{title}</h3>
      <dl>{children}</dl>
    </section>
  );
}

/** "Deposits": how full the DTF is against the cap its manager's stake allows. */
function CapacityRow({ dtf }: { dtf: PublicDtf }) {
  const c = dtfCapacity(dtf);
  if (!c) return <div><dt>Deposits</dt><dd>Open · no cap</dd></div>;
  return (
    <div>
      <dt><LabelTip label="Deposit cap">{STAKE_RULES.capMultiple}× the manager&apos;s {formatUsdCompact(c.stake)} stake. It rises when the manager adds more.</LabelTip></dt>
      <dd className="dtfd-cap">
        <span className="dtfd-cap-bar" aria-hidden="true"><i style={{ width: `${c.pct}%` }} /></span>
        {formatUsdCompact(dtf.tvl)} of {formatUsdCompact(c.cap)}{c.room <= 0 ? " · Full" : ""}
      </dd>
    </div>
  );
}

/** Key facts under the deposit amount: estimated shares, fees and withdrawal terms. */
function DepositInfo({ dtf, fees, depositFee, shares, nav, amount, position, currentRate }: { dtf: PublicDtf; fees: VaultFees; depositFee: number | null; shares: number | null; nav: number | null; amount: number; position?: DtfPosition; currentRate: number | null }) {
  const sharesText = shares === null ? MISSING : `~${shares.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} $${dtf.symbol}`;
  return (
    <dl className="dtfd-summary dtfd-deposit-info" aria-label="Deposit summary">
      <div>
        <dt>You receive</dt>
        <dd aria-live="polite">
          {shares === null || nav === null ? sharesText : (
            <Tip tip={`Estimate at ${formatUsdPrecise(nav)} PPS after fees. The share price can change before you confirm.`}>{sharesText}</Tip>
          )}
        </dd>
      </div>
      <FeesRow fees={fees} depositFee={depositFee} />
      <ApplicableFeeRows dtf={dtf} amount={amount} position={position} currentRate={currentRate} />
      <CooldownRow fees={fees} />
      <LockInRow dtf={dtf} />
    </dl>
  );
}

/** Fees row of the deposit pad: the fee charged on this deposit, with "View fees" opening every vault fee below the row. */
function FeesRow({ fees, depositFee }: { fees: VaultFees; depositFee: number | null }) {
  const [open, setOpen] = useState(false);
  const rowRef = useRef<HTMLDivElement>(null);
  const popId = useId();
  useEffect(() => {
    if (!open) return;
    const onDown = (event: PointerEvent) => {
      if (!rowRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
  const pct = (value: number | null, suffix = "") => (value === null ? MISSING : `${formatFeePct(value)}${suffix}`);
  const rows: [string, string, string][] = [
    ["Entry fee", pct(fees.entryFee), FEE_TOOLTIPS.entry],
    ["Protocol fee", pct(fees.protocolFee), FEE_TOOLTIPS.protocol],
    ["Exit fee", pct(fees.exitFee), FEE_TOOLTIPS.exit],
    ["Instant withdrawal fee", fees.earlyExitFee === null ? MISSING : `~${formatFeePct(fees.earlyExitFee)}`, earlyExitTooltip(fees.cooldownDays)],
    ["Performance fee", pct(fees.performanceFee, " of profits"), FEE_TOOLTIPS.performance],
    ["Management fee", pct(fees.managementFee, " / year"), FEE_TOOLTIPS.management],
  ];
  return (
    <div className="dtfd-fees-row" ref={rowRef}>
      <dt><LabelTip label="Fees">{FEE_TOOLTIPS.depositFees}</LabelTip></dt>
      <dd>
        {pct(depositFee)}
        <button type="button" className="dtfd-fee-toggle" aria-expanded={open} aria-controls={popId} onClick={() => setOpen((v) => !v)}>
          View fees
        </button>
      </dd>
      {open && (
        <section id={popId} className="dtfd-fee-pop" aria-label="All fees">
          <dl>
            {rows.map(([label, value, tip]) => (
              <div key={label} title={tip}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          <p>Charged on this deposit: <strong>{pct(depositFee)}</strong> (entry + protocol).</p>
        </section>
      )}
    </div>
  );
}

/* -------------------------------- Activity -------------------------------- */

const ACTIVITY_PAGE = 6;

function activityTime(time: number, now: number) {
  const date = new Date(time);
  const recent = now - time < 6 * 86_400_000;
  return date.toLocaleString("en-US", recent
    ? { weekday: "short", hour: "numeric", minute: "2-digit" }
    : { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

function TxLink({ network, hash }: { network: string; hash: string }) {
  const href = txExplorerUrl(network, hash);
  const text = shortHash(hash);
  if (!href) return <code>{text}</code>;
  return (
    <a className="dtfd-ca dtfd-tx" href={href} target="_blank" rel="noreferrer" title={`View on ${network} explorer`}>
      <code>{text}</code>
      <ArrowSquareOut size={12} aria-hidden="true" />
      <span className="sr-only"> (opens {network} explorer in a new tab)</span>
    </a>
  );
}

/* ---------------------------------- Tabs ---------------------------------- */

const DTF_TABS = [
  { id: "performance", label: "Performance" },
  { id: "thesis", label: "Thesis" },
  { id: "stats", label: "Key stats" },
  { id: "transactions", label: "Transactions" },
  { id: "fees", label: "Fees" },
  { id: "documents", label: "Documents" },
  { id: "videos", label: "Videos" },
  { id: "allocation", label: "Allocation" },
] as const;
type DtfTab = (typeof DTF_TABS)[number]["id"];
const isDtfTab = (v: string | null): v is DtfTab => DTF_TABS.some((t) => t.id === v);

/** The DTF page below its headline stats: one section at a time. The open tab is kept in the address (?tab=). */
function DtfTabs({ panels }: { panels: Record<DtfTab, () => ReactNode> }) {
  const [tab, setTab] = useState<DtfTab>("performance");
  const id = useId();
  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get("tab");
    if (isDtfTab(t)) setTab(t);
  }, []);
  function select(next: DtfTab, focus = false) {
    setTab(next);
    const url = new URL(window.location.href);
    if (next === "performance") url.searchParams.delete("tab");
    else url.searchParams.set("tab", next);
    window.history.replaceState(null, "", url);
    if (focus) document.getElementById(`${id}-${next}`)?.focus();
  }
  function onKey(e: React.KeyboardEvent) {
    const i = DTF_TABS.findIndex((t) => t.id === tab);
    const next = e.key === "ArrowRight" ? i + 1 : e.key === "ArrowLeft" ? i - 1 : e.key === "Home" ? 0 : e.key === "End" ? DTF_TABS.length - 1 : null;
    if (next === null) return;
    e.preventDefault();
    select(DTF_TABS[(next + DTF_TABS.length) % DTF_TABS.length].id, true);
  }
  return (
    <div className="dtfd-main dtfd-tabbed">
      <div className="tabs detail-tabs dtfw-tabs dtfd-tabs" role="tablist" aria-label="DTF sections" onKeyDown={onKey}>
        {DTF_TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`${id}-${t.id}`}
            aria-selected={tab === t.id}
            aria-controls={`${id}-panel`}
            tabIndex={tab === t.id ? 0 : -1}
            className={tab === t.id ? "active" : ""}
            onClick={() => select(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div className="dtfd-tabpanel" role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-${tab}`} tabIndex={0}>
        {panels[tab]()}
      </div>
    </div>
  );
}

function TransactionsPanel({ dtf, now }: { dtf: PublicDtf; now: number }) {
  const items = useMemo(() => dtfActivity(dtf, now), [dtf, now]);
  const [page, setPage] = useState(0);
  const pages = Math.max(1, Math.ceil(items.length / ACTIVITY_PAGE));
  const shown = items.slice(page * ACTIVITY_PAGE, page * ACTIVITY_PAGE + ACTIVITY_PAGE);
  return (
    <>
      {items.length ? (
        <>
          <div className="dtfd-table-wrap">
            <table className="dtfd-table dtfd-activity">
              <thead>
                <tr>
                  <th scope="col">Date</th>
                  <th scope="col">Type</th>
                  <th scope="col">Subscriber</th>
                  <th scope="col" className="numeric">Amount</th>
                  <th scope="col" className="numeric">Transaction</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((item) => (
                  <tr key={item.id}>
                    <td>{activityTime(item.time, now)}</td>
                    <td>
                      <span className={`dtfw-kind ${item.type === "Deposit" ? "deposit" : "withdrawal"}`}>{item.type}</span>
                    </td>
                    <td><code aria-label="Subscriber wallet, masked">{maskAddress(item.wallet)}</code></td>
                    <td className="numeric">
                      <span className={item.type === "Deposit" ? "positive" : "negative"}>
                        {item.type === "Deposit" ? "+" : "−"}{usdAsToken(item.amount, dtf.baseAsset)}
                      </span>
                    </td>
                    <td className="numeric"><TxLink network={dtf.network} hash={item.hash} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="dtfd-pager">
            <span>
              Showing {page * ACTIVITY_PAGE + 1}–{Math.min(items.length, (page + 1) * ACTIVITY_PAGE)} of {items.length} · simulated preview data
            </span>
            <span className="dtfd-pager-nav">
              <button className="button small" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>Previous</button>
              <span>Page {page + 1} of {pages}</span>
              <button className="button small" disabled={page >= pages - 1} onClick={() => setPage((p) => p + 1)}>Next</button>
            </span>
          </div>
        </>
      ) : (
        <div className="dtfd-chart-empty"><strong>No transactions yet</strong></div>
      )}
    </>
  );
}

/* ------------------------------ Side column ------------------------------- */

export function PositionCard({
  dtf,
  row,
  requests = [],
  now = Date.now(),
  onCancel,
  onClaim,
  fees,
}: {
  dtf: PublicDtf;
  row: LpRow;
  /** A pending custom-fee offer for this subscriber, if any. */
  fees?: ReactNode;
  requests?: WithdrawalRequest[];
  now?: number;
  onCancel?: (request: WithdrawalRequest) => void;
  onClaim?: (requests: WithdrawalRequest[]) => void;
}) {
  const withdrawableDiffers = row.lockedUntil && row.value !== null && row.value > 0;
  return (
    <section className="dtfd-card dtfd-position" aria-labelledby="dtf-position">
      <div className="dtfd-card-head">
        <h2 id="dtf-position" className="dtfd-card-title">Your Position</h2>
      </div>
      <div className="dtfd-position-top">
        <div>
          <span><LabelTip label="Value">Shares × current PPS (price per share). The % is the change over the last 24 hours.</LabelTip></span>
          <strong className="dtfd-position-value">
            {row.value === null ? (
              <Missing />
            ) : (
              <Tip tip={row.shares !== null && row.nav !== null ? `${row.shares.toLocaleString("en-US", { maximumFractionDigits: 6 })} shares × ${formatUsdPrecise(row.nav)} PPS` : formatUsdPrecise(row.value)}>
                {formatUsd(row.value)}
              </Tip>
            )}
          </strong>
          {!row.closed && (
            <small>
              <Pct value={row.change24hPct} /> <i>(24h)</i>
            </small>
          )}
        </div>
        <div>
          <span>
            <LabelTip label="P&L">
              Value + withdrawn − deposited. The % is over total deposits. Realised {formatSignedUsd(row.realizedPnl)} · unrealised {formatSignedUsd(row.unrealizedPnl)}.
            </LabelTip>
          </span>
          <strong className={`dtfd-position-value ${toneOf(row.totalPnl) ?? ""}`}>{formatSignedUsd(row.totalPnl)}</strong>
          <small>
            <Pct value={row.totalPnlPct} /> <i>(all time)</i>
          </small>
        </div>
      </div>
      <dl>
        <div>
          <dt><LabelTip label="Net deposited">Deposited {formatUsd(row.deposited)} − withdrawn {formatUsd(row.withdrawn)}, in USD at the time of each transaction.</LabelTip></dt>
          <dd>{formatUsd(row.netDeposited)}</dd>
        </div>
        <div>
          <dt><LabelTip label="DTF share">Your value as a share of this DTF&apos;s NAV.</LabelTip></dt>
          <dd>{row.shareOfDtf === null ? MISSING : `${row.shareOfDtf < 0.01 ? "<0.01" : row.shareOfDtf.toFixed(2)}%`}</dd>
        </div>
        {withdrawableDiffers && (
          <div>
            <dt>Withdrawable</dt>
            <dd>{formatUsd(0)} · unlocks {formatDate(row.lockedUntil!)}</dd>
          </div>
        )}
      </dl>
      {fees}
      <LpWithdrawalGroup requests={requests} now={now} onCancel={onCancel} onClaim={onClaim} limit={1} className="wd-position" />
    </section>
  );
}

export type Mode = "deposit" | "withdraw";

/** Verification partner's site. Verification runs there, in a new tab; no data passes through this app. */
const KYC_URL = "https://sumsub.com";

/** Shown when an LP taps Deposit on a DTF that requires KYC. */
function KycDialog({ dtfName, level, onClose }: { dtfName: string; level?: 1 | 2 | 3; onClose: () => void }) {
  const lvl = level ? KYC_LEVELS[level - 1] : null;
  return (
    <Modal title="Verify your identity to deposit" onClose={onClose} className="kyc-dialog">
      <div className="kyc-dialog-icon" aria-hidden="true">
        <IdentificationCard size={26} />
      </div>
      <p>
        {dtfName} only accepts deposits from verified subscribers. Complete a quick identity check (KYC) with our partner Sumsub. It usually takes a few minutes.
      </p>
      {lvl && <p className="kyc-dialog-level"><strong>{lvl.title}</strong> · {lvl.detail}</p>}
      <ul className="kyc-dialog-points">
        <li>Opens in a new tab: keep this page open.</li>
        {level !== 1 && <li>Have a government ID ready.</li>}
        <li>Nothing is deposited until you&apos;re verified.</li>
      </ul>
      <div className="modal-actions">
        <button type="button" className="button" onClick={onClose}>
          I&apos;ll do it later
        </button>
        <button
          type="button"
          className="button primary"
          onClick={() => {
            window.open(KYC_URL, "_blank", "noopener,noreferrer");
            onClose();
          }}
        >
          Continue to verification <ArrowSquareOut size={15} aria-hidden="true" />
        </button>
      </div>
    </Modal>
  );
}

/** Withdraw pad summary: shares redeemed, fees, what the LP receives and when. */
function WithdrawSummary({
  dtf,
  fees,
  kind,
  amount,
  nav,
  valid,
  cooldownDays,
  unlocks,
}: {
  dtf: PublicDtf;
  fees: VaultFees;
  kind: WithdrawalKind;
  amount: number;
  nav: number | null;
  valid: boolean;
  cooldownDays: number;
  unlocks?: string;
}) {
  const quote = withdrawalQuote(amount, fees, kind, withdrawalGasUsd(dtf.network));
  // Rate only, for the resting state before an amount is entered.
  const rate = withdrawalQuote(1, fees, kind);
  const asset = dtf.baseAsset;
  const show = valid && quote !== null;
  // Each fee in USD, rounded to the cent; the last absorbs rounding so they add up to the quoted total.
  const partUsd = (quote?.parts ?? []).map((p) => Math.round(amount * p.pct) / 100);
  if (quote && partUsd.length) partUsd[partUsd.length - 1] = Math.round((quote.feeUsd - partUsd.slice(0, -1).reduce((a, b) => a + b, 0)) * 100) / 100;
  return (
    <dl className="dtfd-summary">
      {show && nav !== null && (
        <div>
          <dt>Shares redeemed</dt>
          <dd>
            <Tip tip={`At ${formatUsdPrecise(nav)} PPS`}>
              ≈ {(amount / nav).toLocaleString("en-US", { maximumFractionDigits: 4 })} ${dtf.symbol}
            </Tip>
          </dd>
        </div>
      )}
      {unlocks && <div><dt>Unlocks</dt><dd>{unlockDate(unlocks)}</dd></div>}
      {show && <div><dt>You withdraw</dt><dd>{usdAsToken(amount, asset)}</dd></div>}
      {rate === null ? (
        <div><dt>Fees</dt><dd>{MISSING}</dd></div>
      ) : (
        rate.parts.map((part, i) => (
          <div key={part.label} className="dtfd-summary-fee">
            <dt>{part.label} · {formatFeePct(part.pct)}</dt>
            <dd>{show ? `− ${usdAsToken(partUsd[i], asset)}` : formatFeePct(part.pct)}</dd>
          </div>
        ))
      )}
      {kind === "standard" && rate !== null && <div className="dtfd-summary-fee"><dt>Instant withdrawal fee</dt><dd>None on Standard</dd></div>}
      <div className="dtfd-summary-fee">
        <dt><LabelTip label="Network fee">Estimated gas to send the withdrawal on {dtf.network}. Paid from the amount you withdraw.</LabelTip></dt>
        <dd>{show ? `≈ − ${usdAsToken(quote.gasUsd, asset)}` : MISSING}</dd>
      </div>
      <div className="dtfd-summary-total">
        <dt>
          <LabelTip label="You get (estimated)">
            What&apos;s left after the fees above. The final amount follows the share price when the withdrawal settles, so it can differ slightly.
          </LabelTip>
        </dt>
        <dd aria-live="polite">{show ? `≈ ${usdAsToken(quote.netUsd, asset)}` : MISSING}</dd>
      </div>
      <div>
        <dt>
          <LabelTip label="Arrives">
            {kind === "instant" ? "Instant withdrawals are paid at once from the DTF's idle funds." : COOLDOWN_TOOLTIP}
          </LabelTip>
        </dt>
        <dd>{kind === "instant" ? "Now" : `By ${formatDate(Date.now() + cooldownDays * 86_400_000)} · ${formatCooldown(cooldownDays)}`}</dd>
      </div>
    </dl>
  );
}

const unlockDate = (iso: string) => formatDate(iso);

/** The DTF deposit / withdraw pad (right column of a DTF profile). */
export function TradeCard({
  dtf,
  nav,
  held: heldValue,
  initialMode,
  connected,
  loaded,
  portfolio,
  save,
  onRecorded,
  depositOnly = false,
}: {
  /** Deposit form only, no Deposit / Withdraw tabs (Explore's quick deposit panel). */
  depositOnly?: boolean;
  dtf: PublicDtf;
  nav: number | null;
  held: number | null;
  initialMode: Mode;
  onRecorded: () => void;
  /** A wallet is connected. Depositing never needs a sign-in. */
  connected: boolean;
  loaded: boolean;
  portfolio: ReturnType<typeof useDtfPortfolio>["portfolio"];
  save: ReturnType<typeof useDtfPortfolio>["save"];
}) {
  const app = useApp();
  const [mode, setMode] = useState<Mode>(initialMode);
  const [kind, setKind] = useState<WithdrawalKind>("standard");
  const withdrawals = useWithdrawals();
  const [text, setText] = useState("");
  const [pending, setPending] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const errorId = useId();
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const asset = dtf.baseAsset;
  const position = portfolio.positions[dtf.id];
  const balance = balanceOf(portfolio, asset);
  // A missing NAV means the position cannot be priced: block withdrawals instead of treating it as $0.
  const priceMissing = heldValue === null;
  const held = heldValue ?? 0;
  // The LP types token units; everything priced (positions, fees, quotes) is in USD. 1:1 for stablecoins.
  const rate = unitPrice(asset);
  const dp = rate === 1 ? 2 : 4;
  const units = parseAmount(text);
  const amount = units * rate;
  const fees = useMemo(() => vaultFees(dtf), [dtf]);
  // Instant withdrawals are paid from the DTF's idle funds, so they can't exceed them.
  const liquidity = instantLiquidity(dtf.tvl, dtfUtilization(dtf));
  const gasUsd = withdrawalGasUsd(dtf.network);
  const quote = mode === "withdraw" ? withdrawalQuote(amount, fees, kind, gasUsd) : null;
  const [confirm, setConfirm] = useState<{ amount: number; kind: WithdrawalKind } | null>(null);
  const cooldownDays = Math.max(1, fees.cooldownDays ?? COOLDOWN_MAX_DAYS);
  const capacity = dtfCapacity(dtf);
  // A full DTF matters more than the wallet balance, so the cap check runs first.
  const baseError =
    mode === "deposit"
      ? (capError(amount, capacity ? capacity.room : null) ??
        depositError(units, { balance, asset, min: dtf.minDeposit }))
      : priceMissing
        ? "Price unavailable"
        : withdrawError(amount, held, { lockedUntil: position?.lockedUntil });
  const error =
    baseError ??
    (mode === "withdraw"
      ? kind === "instant" && amount > liquidity
        ? "Exceeds instant liquidity"
        : !quote
          ? "Fee data unavailable"
          : null
      : null);
  // "Enter an amount" is the resting state, not a mistake: don't paint the input red for it.
  const invalid = Boolean(error) && text !== "" && error !== "Enter an amount";
  const locked = mode === "withdraw" && isLocked(position);
  const depositFee = depositFeePct(fees);
  // Live estimate while typing; "—" for an empty or invalid amount.
  const shares = mode === "deposit" && !invalid ? estimateShares(amount, nav, fees) : null;
  // In token units.
  const pickBase = mode === "deposit" ? balance : held / rate;
  const verb = mode === "deposit" ? "Deposit" : kind === "instant" ? "Withdraw instantly" : "Request withdrawal";

  const [kycOpen, setKycOpen] = useState(false);
  const lpFees = useLpFees(dtf, position, app.wallet);
  const [review, setReview] = useState<{ amount: number; text: string } | null>(null);
  /** Rate this deposit gets: the tier for the LP's total, or their own rate when it's lower. */
  const depositRate = (value: number) => rateForDeposit(lpFees.schedule, (position?.costBasis ?? 0) + value, position ? lpFees.current.rate : null).rate;
  function switchMode(next: Mode) {
    if (pending) return;
    setMode(next);
    setText("");
  }
  function onChange(raw: string) {
    const cleaned = raw.replace(/[^\d.]/g, "");
    const [whole, ...rest] = cleaned.split(".");
    setText(rest.length ? `${whole}.${rest.join("").slice(0, dp)}` : whole);
  }
  function pick(fraction: number) {
    const value = Math.floor(pickBase * fraction * 10 ** dp) / 10 ** dp;
    setText(value > 0 ? value.toFixed(dp) : "");
  }
  function submit() {
    // Paused by the manager: no deposit goes through, whatever the form says.
    if (mode === "deposit" && dtf.depositPause) return;
    if (error || pending) {
      inputRef.current?.focus();
      return;
    }
    // KYC DTFs: LPs verify first. Nothing is deposited until verification is approved.
    if (mode === "deposit" && dtf.kycRequired) {
      setKycOpen(true);
      return;
    }
    // Withdrawals: show every charge and verify the LP before anything is recorded.
    if (mode === "withdraw") {
      setConfirm({ amount, kind });
      return;
    }
    // Deposits: show every fee and get the LP's acknowledgement first.
    setReview({ amount, text: `${units.toLocaleString("en-US", { maximumFractionDigits: dp })} ${asset}` });
  }
  function record(current: Mode, chosen: WithdrawalKind, value: number) {
    setPending(true);
    timer.current = window.setTimeout(() => {
      try {
        const now = Date.now();
        const ref = demoHash(`${dtf.id}:${current}:${now}`);
        if (current === "deposit") {
          const fee = agreementAfterDeposit(lpFees.schedule, (position?.costBasis ?? 0) + value, lpFees.agreement, now);
          save(applyDeposit(portfolio, dtf, value, now, { nav, ref, fee }));
          app.notify({ kind: "success", title: "Deposit recorded", body: `${usdAsToken(value, asset)} · ${dtf.name}` });
        } else {
          const q = withdrawalQuote(value, fees, chosen, gasUsd);
          const out = redemption(portfolio, dtf, value, now, nav);
          if (!q || !out || !app.wallet) throw new Error("unpriced");
          const instant = chosen === "instant";
          const requestedAt = new Date(now).toISOString();
          const request: WithdrawalRequest = {
            id: ref,
            dtfId: dtf.id,
            dtfName: dtf.name,
            asset,
            lp: app.wallet,
            kind: chosen,
            status: instant ? "completed" : "pending",
            grossUsd: Math.round(out.taken * 100) / 100,
            feePct: q.feePct,
            feeUsd: q.feeUsd,
            netUsd: q.netUsd,
            shares: out.shares,
            nav,
            costOut: out.costOut,
            cooldownDays,
            requestedAt,
            dueAt: instant ? requestedAt : dueAtFor(now, cooldownDays),
            // Instant is settled at once and waits for the LP to claim it, like a processed Standard request.
            ...(instant ? { settledBy: "protocol" as const, settledAt: requestedAt } : {}),
            accrued: accruedFees(out.taken, out.costOut, heldDays(portfolio, dtf.id, now), fees),
          };
          // Shares leave the position now; the funds reach the wallet when the LP claims them.
          save(applyWithdraw(portfolio, dtf, value, now, { nav, ref, feeUsd: q.feeUsd, credit: false }));
          try {
            withdrawals.add(request);
          } catch (error) {
            save(portfolio);
            throw error;
          }
          app.notify(
            instant
              ? { kind: "success", title: "Ready to claim", body: `${usdAsToken(q.netUsd, asset)} is ready. Claim it to send it to your wallet · ${dtf.name}` }
              : { kind: "success", title: "Withdrawal requested", body: `${usdAsToken(q.netUsd, asset)} arrives by ${formatDate(request.dueAt)} · ${dtf.name}` },
          );
        }
        onRecorded();
        setText("");
      } catch {
        app.notify({ kind: "error", title: `${current === "deposit" ? "Deposit" : "Withdrawal"} failed`, body: "Nothing was recorded. Allow site storage and try again." });
      } finally {
        setPending(false);
      }
    }, 900);
  }

  // Degen DTFs: the deposit action is red, so the risk can't be missed.
  const degen = dtf.type === "DEGEN";
  let cta: ReactNode;
  if (!connected) {
    cta = (
      <button className="button primary full large" onClick={app.connect} disabled={app.connecting}>
        {app.connecting ? "Check your wallet…" : "Connect wallet"}
      </button>
    );
  } else {
    // No amount yet: keep the action's own label and show it as inactive, not as an error.
    const empty = error === "Enter an amount";
    cta = (
      <button
        className={`button ${degen && mode === "deposit" ? "danger-fill" : "primary"} full large ${empty ? "idle" : ""}`}
        onClick={submit}
        disabled={!loaded || pending || Boolean(error)}
        aria-describedby={invalid ? errorId : undefined}
      >
        {pending ? <><SpinnerGap size={16} className="spin" /> {mode === "deposit" ? "Depositing…" : kind === "instant" ? "Withdrawing…" : "Submitting request…"}</> : empty ? verb : error ?? verb}
      </button>
    );
  }

  return (
    <section className="dtfd-card dtfd-trade-card" aria-label="Deposit or withdraw">
      {!depositOnly && (
        <div className="dtfd-trade-tabs" role="tablist" aria-label="Action">
          {(["deposit", "withdraw"] as Mode[]).map((value) => (
            <button key={value} role="tab" aria-selected={mode === value} disabled={pending} onClick={() => switchMode(value)}>
              {value === "deposit" ? "Deposit" : "Withdraw"}
            </button>
          ))}
        </div>
      )}

      <div className="dtfd-trade-body">
        {mode === "deposit" && dtf.depositPause ? (
          <DepositsPausedNotice pause={dtf.depositPause} onWithdraw={!depositOnly && held > 0 ? () => switchMode("withdraw") : undefined} />
        ) : (
        <>
        <div className="dtfd-amount-top">
          <span className="dtfd-wallet" title={mode === "deposit" ? "Wallet balance" : "Your position"}>
            <Wallet size={15} aria-hidden="true" />
            <span className="sr-only">{mode === "deposit" ? "Wallet balance" : "Your position"}</span>
            {connected ? (mode === "deposit" ? tokenAmount(balance, asset) : usdAsToken(held, asset)) : "—"}
          </span>
          {connected && (
            <span className="dtfd-picks">
              <button onClick={() => pick(1)} disabled={pickBase <= 0 || pending || locked}>MAX</button>
              <button onClick={() => pick(0.5)} disabled={pickBase <= 0 || pending || locked}>50%</button>
            </span>
          )}
        </div>
        <div className={`dtfd-amount ${invalid ? "invalid" : ""} ${degen && mode === "deposit" ? "risk" : ""}`}>
          <input
            ref={inputRef}
            aria-label={`Amount of ${asset} to ${mode}`}
            inputMode="decimal"
            autoComplete="off"
            placeholder={dp === 2 ? "0.00" : "0.0000"}
            value={text}
            onChange={(event) => onChange(event.target.value)}
            onKeyDown={(event) => event.key === "Enter" && submit()}
            aria-invalid={invalid}
            aria-describedby={invalid ? errorId : undefined}
            disabled={!connected || pending || locked}
          />
          <span className="dtfd-token"><AssetIcon symbol={asset} size={20} /> {asset}</span>
        </div>
        {invalid && <span className="sr-only" id={errorId} role="alert">{error}</span>}
        {mode === "deposit" && degen && (
          <p className="dtfd-degen-line">
            <WarningOctagon size={14} weight="fill" aria-hidden="true" /> Very high risk: you can lose your entire deposit
          </p>
        )}
        {mode === "deposit" && <DepositInfo dtf={dtf} fees={fees} depositFee={depositFee} shares={shares} nav={nav} amount={amount} position={position} currentRate={position ? lpFees.current.rate : null} />}
        {app.walletError && !app.wallet && (
          <p className="dtfd-error" role="alert">
            <WarningCircle size={14} /> {app.walletError.startsWith("No browser wallet") ? "No wallet found." : app.walletError}{" "}
            <button className="text-link" onClick={app.connectDemo}>Use preview wallet</button>
          </p>
        )}

        {mode === "withdraw" && (
          <>
            <WithdrawOptions
              kind={kind}
              onChange={setKind}
              cooldownDays={fees.cooldownDays}
              instantFeePct={fees.earlyExitFee}
              liquidity={liquidity}
              amount={amount}
              asset={asset}
              disabled={!connected || pending || locked}
            />
            <WithdrawSummary
              dtf={dtf}
              fees={fees}
              kind={kind}
              amount={amount}
              nav={nav}
              valid={!error}
              cooldownDays={cooldownDays}
              unlocks={position?.lockedUntil && locked ? position.lockedUntil : undefined}
            />
          </>
        )}

        {mode === "deposit" && dtf.kycRequired && (
          <p className="dtfd-kyc-note">
            <IdentificationCard size={14} aria-hidden="true" /> Identity verification (KYC) required to deposit
          </p>
        )}
        {cta}
        <p className="dtfd-hint center">
          By continuing, I confirm I&apos;ve read the{" "}
          <a href="https://dexponent.com/terms" target="_blank" rel="noopener noreferrer">Terms</a>,{" "}
          <a href="https://docs.dexponent.com/beta-scope-and-risks" target="_blank" rel="noopener noreferrer">Risks</a>, and{" "}
          <a href="https://docs.dexponent.com/fees-and-costs" target="_blank" rel="noopener noreferrer">Fees</a>.
        </p>
        </>
        )}
      </div>
      {kycOpen && <KycDialog dtfName={dtf.name} level={dtf.kycLevel} onClose={() => setKycOpen(false)} />}
      {review && (
        <InvestmentReviewDialog
          dtf={dtf}
          amount={review.amount}
          assetAmount={review.text}
          rate={depositRate(review.amount)}
          onClose={() => setReview(null)}
          onConfirm={() => {
            const value = review.amount;
            setReview(null);
            record("deposit", kind, value);
          }}
        />
      )}
      {confirm && (() => {
        const q = withdrawalQuote(confirm.amount, fees, confirm.kind, gasUsd);
        if (!q) return null;
        return (
          <WithdrawConfirmDialog
            dtfName={dtf.name}
            asset={asset}
            network={dtf.network}
            kind={confirm.kind}
            amount={confirm.amount}
            quote={q}
            cooldownDays={cooldownDays}
            onClose={() => setConfirm(null)}
            onConfirm={() => {
              setConfirm(null);
              record("withdraw", confirm.kind, confirm.amount);
            }}
          />
        );
      })()}
    </section>
  );
}

function ManagerCard({ dtfs, manager, manageHref }: { dtfs: PublicDtf[]; manager: string; manageHref?: string }) {
  const summary = managerSummary(dtfs, manager);
  const initials = manager.split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase();
  return (
    <section className="dtfd-card" aria-labelledby="dtf-manager">
      <div className="dtfd-card-head">
        <h2 className="dtfd-card-title">Managed by</h2>
        {manageHref && (
          <Link className="button small dtfd-manage-link" href={manageHref}>
            Manage
          </Link>
        )}
      </div>
      <div className="dtfd-manager">
        <span className="dtfd-avatar" aria-hidden="true">{initials}</span>
        <div><h2 id="dtf-manager">{manager}</h2><small>Manager</small></div>
      </div>
      {summary.bio && <p className="dtfd-manager-bio">{summary.bio}</p>}
      <dl className="dtfd-manager-stats">
        <div><dt>DTFs</dt><dd>{formatCount(summary.count)}</dd></div>
        <div><dt>NAV</dt><dd>{formatUsdCompact(summary.tvl)}</dd></div>
        <div><dt>Since</dt><dd>{summary.since}</dd></div>
      </dl>
    </section>
  );
}

/** Performance tab → Similar DTFs: up to three cards under the chart, each opening that DTF. */
function SimilarDtfs({ items, now }: { items: PublicDtf[]; now: number }) {
  if (!items.length) return null;
  return (
    <section className="dtfd-similar-section" aria-labelledby="dtf-similar">
      <h2 id="dtf-similar" className="dtfd-side-title">Similar DTFs</h2>
      <ul className="dtfd-similar-grid">
        {items.map((item) => {
          const ret = dtfReturn(item, now);
          return (
            <li key={item.id}>
              <Link className="dtfd-similar-card" href={strategyHref(item.id)}>
                <span className="dtfd-similar-top">
                  <DtfLogo dtf={item} size="sm" />
                  <span>
                    <strong>{item.name}</strong>
                    <small>
                      <span className="dtf-ticker">${item.symbol}</span>
                      <span className={`dtf-type ${item.type.toLowerCase()}`}>{typeLabel[item.type]}</span>
                    </small>
                  </span>
                </span>
                <dl>
                  <div><dt>{ret.kind === "apy" ? "APY" : "Return"}</dt><dd><ReturnFigure ret={ret} change24h={null} /></dd></div>
                  <div><dt>Target APR</dt><dd>{formatPct(item.targetApr)}</dd></div>
                  <div><dt>NAV</dt><dd>{formatUsdCompact(item.tvl)}</dd></div>
                </dl>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
