"use client";
import { ArrowLeft, ArrowsDownUp, ArrowsLeftRight, CaretDown, ClockCounterClockwise, Info, SlidersHorizontal, Wallet } from "@phosphor-icons/react";
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { hasFeature, type Farm } from "@/domain/strategy";
import { formatUsdCompact } from "@/domain/format";
import { perpBalances } from "@/domain/metrics";
import { farmBridgeHref, farmDetailHref } from "@/domain/routes";
import {
  BRIDGE_MIN,
  SLIPPAGE_OPTIONS,
  applyBridge,
  applySwap,
  bridgeMax,
  bridgeQuote,
  capMessage,
  indexCapCheck,
  fmtPrice,
  fmtUnits,
  farmRouteQuotes,
  quoteSwap,
  routeAsQuote,
  spotBalanceUnits,
  swapTokens,
  tradeStart,
  venueOf,
  type BridgeDirection,
  type TradeSide,
} from "@/domain/swap";
import { isStable, tokenChange, tokenPrice } from "@/domain/trading";
import { managerActivity } from "@/domain/manager-activity";
import { venueByName } from "@/domain/venues";
import { SWAP_HISTORY_EVENT, useApp } from "./provider";
import { AssetIcon, EmptyState, NetworkIcon } from "./ui";
import { DegenTrade } from "./degen-trade";
import { ROUTE_NOTE, RouteButton, RouteDetail, RouteList } from "./route-picker";
import { pickRoute, type RouteQuote } from "@/domain/route-quotes";
import { SwapBanner } from "./swap-banner";


/**
 * Full-page manager tools for a live DTF: Spot trading (market buy, sell and swap) and Perp collateral bridge.
 * Preview environment: quotes use reference prices and results are recorded on the DTF locally.
 */

const PREVIEW_NOTE = "Preview environment: prices are reference data and nothing is sent on-chain.";
const parseAmount = (raw: string) => {
  const n = Number(raw.replace(/,/g, ""));
  return Number.isFinite(n) && n > 0 ? n : 0;
};
const cleanAmount = (raw: string) => raw.replace(/[^0-9.]/g, "").replace(/(\..*)\./g, "$1");

function useManagedFarm(farmId: string, ...types: Farm["type"][]) {
  const app = useApp();
  const farm = app.farms.find((f) => f.id === farmId);
  return { app, farm: farm && types.includes(farm.type) ? farm : undefined };
}

function PageFrame({ farm, title, children, wide = false }: { farm: Farm; title: string; children: ReactNode; wide?: boolean }) {
  return (
    <div className={`swap-page ${wide ? "swap-page-wide" : ""}`}>
      <Link className="swap-back" href={farmDetailHref(farm.id)}>
        <ArrowLeft size={15} /> {farm.name || "DTF"}
      </Link>
      <header className="swap-head">
        <h1>{title}</h1>
        <span className="swap-preview-tag">Preview</span>
      </header>
      {children}
      <p className="swap-note"><Info size={14} aria-hidden="true" /> {PREVIEW_NOTE}</p>
    </div>
  );
}

/** Token pill with a native select laid over it: looks like a pill, behaves like a select. */
export function TokenSelect({ value, options, onChange, label }: { value: string; options: string[]; onChange: (v: string) => void; label: string }) {
  return (
    <span className="swap-token">
      <AssetIcon symbol={value} size={26} />
      <strong>{value}</strong>
      <CaretDown size={14} aria-hidden="true" />
      <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map((o) => <option key={o} value={o}>{o}</option>)}
      </select>
    </span>
  );
}

/** A token pill that can't be changed, for the fixed side of Buy and Sell. */
function TokenFixed({ value }: { value: string }) {
  return (
    <span className="swap-token fixed">
      <AssetIcon symbol={value} size={26} />
      <strong>{value}</strong>
    </span>
  );
}

const TRADE_TABS: { id: TradeSide; label: string }[] = [
  { id: "buy", label: "Buy" },
  { id: "sell", label: "Sell" },
  { id: "swap", label: "Swap" },
];
type RunState = { phase: "idle" } | { phase: "pending" } | { phase: "done"; text: string } | { phase: "error"; text: string };

export function SpotSwap(props: { farmId: string; openSide?: string | null; openAsset?: string | null }) {
  const app = useApp();
  const farm = app.farms.find((f) => f.id === props.farmId);
  // Degen DTFs trade with Buy / Sell orders (Market and Limit) and an order book, not a swap card.
  if (farm?.type === "DEGEN") return <DegenTrade farm={farm} openSide={props.openSide} openAsset={props.openAsset} />;
  return <SpotSwapCard {...props} />;
}

function SpotSwapCard({ farmId, openSide = null, openAsset = null }: { farmId: string; openSide?: string | null; openAsset?: string | null }) {
  // Spot, Index and Degen DTFs trade here. Index and Degen trade only their own tokens, inside each indicative allocation cap.
  const { app, farm } = useManagedFarm(farmId, "SPOT", "INDEX", "REBALANCED", "SUPER");
  const tokens = farm ? swapTokens(farm) : [];
  const base = farm ? String(farm.values.asset || "USDC") : "USDC";
  // Buy and Sell trade a market token against the DTF's base asset; Swap trades any pair.
  const markets = tokens.filter((t) => t !== base && !isStable(t));
  const [side, setSide] = useState<TradeSide>("buy");
  const [asset, setAsset] = useState("ETH");
  const [swapFrom, setSwapFrom] = useState(base);
  const [swapTo, setSwapTo] = useState("ETH");
  const [amount, setAmount] = useState("");
  const [slippage, setSlippage] = useState<number>(0.5);
  const [showSettings, setShowSettings] = useState(false);
  const [run, setRun] = useState<RunState>({ phase: "idle" });
  const [view, setView] = useState<"trade" | "history">("trade");
  // Null follows the best route as quotes change; a picked provider sticks while it can quote the trade.
  const [routeId, setRouteId] = useState<string | null>(null);
  const [routeOpen, setRouteOpen] = useState<RouteQuote | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  // A toast's "View history" opens the recent trades in this card.
  useEffect(() => {
    const open = () => setView("history");
    window.addEventListener(SWAP_HISTORY_EVENT, open);
    return () => window.removeEventListener(SWAP_HISTORY_EVENT, open);
  }, []);
  // Opened from a position row (Buy / Sell): start on that side and token once the DTF is loaded.
  const started = useRef(false);
  useEffect(() => {
    if (!farm || started.current) return;
    started.current = true;
    const start = tradeStart(base, markets, openSide, openAsset);
    if (!start) return;
    setSide(start.side);
    if (start.asset) setAsset(start.asset);
    if (start.from) setSwapFrom(start.from);
    if (start.to) setSwapTo(start.to);
  }, [farm, base, markets, openSide, openAsset]);

  if (!farm)
    return <EmptyState title="DTF not found" description="Open Trade from a Spot, Index or Degen DTF you manage." href="/app/farms" label="View My DTFs" />;

  // Fall back to a token this DTF can trade when the default isn't one of them.
  const market = markets.includes(asset) ? asset : markets[0] ?? base;
  const swapOut = tokens.includes(swapTo) && swapTo !== swapFrom ? swapTo : tokens.find((t) => t !== swapFrom) ?? base;
  const from = side === "buy" ? base : side === "sell" ? market : swapFrom;
  const to = side === "buy" ? market : side === "sell" ? base : swapOut;
  const amountIn = parseAmount(amount);
  const balance = spotBalanceUnits(farm, from);
  const priceFrom = tokenPrice(from) ?? 0;
  const quotes = farmRouteQuotes(farm, from, to, amountIn);
  const route = pickRoute(quotes, routeId);
  const baseQuote = quoteSwap(from, to, amountIn);
  const quote = baseQuote && route ? routeAsQuote(baseQuote, route) : baseQuote;
  const insufficient = amountIn > balance + 1e-9;
  const cap = indexCapCheck(farm, from, to, amountIn, quote);
  const overCap = Boolean(cap && amountIn > 0 && !cap.ok);
  const same = from === to;
  const busy = run.phase === "pending";
  const recent = managerActivity(farm).filter((a) => a.kind === "trade");
  const action = side === "buy" ? `Buy ${to}` : side === "sell" ? `Sell ${from}` : "Swap";

  const cta = !amountIn
    ? "Enter an amount"
    : same
      ? "Choose two different tokens"
      : insufficient
        ? `Insufficient ${from}`
        : overCap
          ? `Above ${to}'s ${cap?.cap}% cap`
          : busy
          ? side === "buy" ? "Buying…" : side === "sell" ? "Selling…" : "Swapping…"
          : action;
  const canSubmit = amountIn > 0 && !same && !insufficient && !overCap && !busy;

  function reset() {
    setAmount("");
    setRun({ phase: "idle" });
  }
  function flip() {
    setSwapFrom(swapOut);
    setSwapTo(swapFrom);
    reset();
  }
  function submit() {
    if (!farm || !canSubmit) return;
    setRun({ phase: "pending" });
    const out = quote?.amountOut ?? 0;
    // Same toast as the perp order pad. Buy reads "Bought <out> <to> for <in> <from>"; Sell and Swap read "<verb> <in> <from> for <out> <to>".
    const order =
      side === "buy"
        ? ({ orderType: "Spot", side: "Buy", asset: to, quote: from, size: out, farmId: farm.id } as const)
        : ({ orderType: "Spot", side: side === "sell" ? "Sell" : "Swap", asset: from, quote: to, size: amountIn, farmId: farm.id } as const);
    const toastId = app.orderToast.start(order, "sending");
    timer.current = setTimeout(() => {
      try {
        app.saveFarm(applySwap(farm, from, to, amountIn, new Date(), side, route?.id));
        app.orderToast.update(toastId, { status: "filled", amountQuote: side === "buy" ? amountIn : out });
        setRun({ phase: "idle" });
        setAmount("");
      } catch (error) {
        app.orderToast.update(toastId, { status: "rejected", rawError: error });
        setRun({ phase: "error", text: error instanceof Error ? error.message : "Couldn't complete this. Try again." });
      }
    }, 900);
  }

  const payLabel = side === "buy" ? "Spend" : side === "sell" ? "Sell" : "You pay";
  const getLabel = side === "swap" ? "You receive (estimated)" : "Receive (estimated)";

  return (
    <PageFrame farm={farm} title="Trade" wide>
      <div className="sx-grid">
      <div className="sx-main">
      <section className="swap-card" aria-label="Trade">
        <div className="swap-card-top">
          {view === "history" ? (
            <button className="swap-back-btn" onClick={() => setView("trade")}>
              <ArrowLeft size={16} /> Recent trades
            </button>
          ) : (
          <div className="swap-tabs" role="tablist" aria-label="Trade type">
            {TRADE_TABS.map((t) => (
              <button key={t.id} role="tab" aria-selected={side === t.id} className={t.id} onClick={() => { setSide(t.id); reset(); }}>
                {t.label}
              </button>
            ))}
          </div>
          )}
          <span className="swap-card-actions">
            <button
              className="swap-icon-btn"
              aria-label={view === "history" ? "Back to trade" : "Recent trades"}
              aria-pressed={view === "history"}
              title="Recent trades"
              onClick={() => setView((v) => (v === "history" ? "trade" : "history"))}
            >
              <ClockCounterClockwise size={18} />
            </button>
            {view === "trade" && (
              <button className="swap-icon-btn" aria-label="Trade settings" aria-expanded={showSettings} onClick={() => setShowSettings((s) => !s)}>
                <SlidersHorizontal size={18} />
              </button>
            )}
          </span>
        </div>
        {view === "history" ? (
          recent.length ? (
            <ul className="swap-history" aria-label="Recent trades">
              {recent.map((r) => (
                <li className="swap-history-row" key={r.id}>
                  <span className="swap-order-pair"><ArrowsLeftRight size={18} aria-hidden="true" /></span>
                  <div>
                    <strong>{r.title}</strong>
                    <small>{r.detail}</small>
                  </div>
                  <time dateTime={r.at}>{new Date(r.at).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</time>
                </li>
              ))}
            </ul>
          ) : (
            <div className="swap-history-empty">
              <ArrowsLeftRight size={22} aria-hidden="true" />
              <strong>No trades yet</strong>
              <small>Buys, sells and swaps from this DTF will show here.</small>
            </div>
          )
        ) : (
        <>
        {showSettings && (
          <div className="swap-settings">
            <span>Max slippage</span>
            <div className="swap-chips">
              {SLIPPAGE_OPTIONS.map((s) => (
                <button key={s} aria-pressed={slippage === s} onClick={() => setSlippage(s)}>{s}%</button>
              ))}
            </div>
          </div>
        )}

        {side !== "swap" && (
          <div className="swap-market-pick">
            <span>Market order · fills now at the best available price</span>
          </div>
        )}

        <div className={`swap-box sell ${amountIn ? "focus" : ""} ${insufficient ? "invalid" : ""}`}>
          <div className="swap-box-top">
            <label htmlFor="swap-sell">{payLabel}</label>
            <span className="swap-balance">
              <Wallet size={14} aria-hidden="true" /> {fmtUnits(balance)} {from}
              <button type="button" onClick={() => setAmount(String(+(balance / 2).toFixed(6)))}>Half</button>
              <button type="button" onClick={() => setAmount(String(+balance.toFixed(6)))}>Max</button>
            </span>
          </div>
          <div className="swap-box-main">
            <div className="swap-amount">
              <input id="swap-sell" inputMode="decimal" placeholder="0.0" value={amount} autoComplete="off" onChange={(e) => { setAmount(cleanAmount(e.target.value)); setRun({ phase: "idle" }); }} />
              <small>{amountIn ? `≈ $${fmtPrice(amountIn * priceFrom)}` : " "}</small>
            </div>
            {side === "buy" ? (
              <TokenFixed value={from} />
            ) : side === "sell" ? (
              <TokenSelect label="Token to sell" value={from} options={markets} onChange={(v) => { setAsset(v); reset(); }} />
            ) : (
              <TokenSelect label="Token to pay" value={from} options={tokens} onChange={(v) => { setSwapFrom(v); if (v === swapOut) setSwapTo(swapFrom); reset(); }} />
            )}
          </div>
        </div>

        {side === "swap" ? (
          <button className="swap-flip" aria-label="Switch pay and receive tokens" onClick={flip}><ArrowsDownUp size={16} /></button>
        ) : (
          <span className="swap-flip static" aria-hidden="true"><ArrowsDownUp size={16} /></span>
        )}

        <div className="swap-box buy">
          <div className="swap-box-top">
            <span>{getLabel}</span>
            <span className="swap-balance"><Wallet size={14} aria-hidden="true" /> {fmtUnits(spotBalanceUnits(farm, to))} {to}</span>
          </div>
          <div className="swap-box-main">
            <div className="swap-amount">
              <output aria-live="polite" className={amountIn ? "" : "empty"}>
                {amountIn && quote ? fmtUnits(quote.amountOut) : "0.0"}
              </output>
              <small>
                {amountIn && quote ? (
                  <>≈ ${fmtPrice(quote.usdOut)} <span className={quote.priceImpact > 1 ? "negative" : ""}>(−{quote.priceImpact.toFixed(2)}%)</span></>
                ) : " "}
              </small>
            </div>
            {side === "buy" ? (
              <TokenSelect label="Token to buy" value={to} options={markets} onChange={(v) => { setAsset(v); reset(); }} />
            ) : side === "sell" ? (
              <TokenFixed value={to} />
            ) : (
              <TokenSelect label="Token to receive" value={to} options={tokens} onChange={(v) => { setSwapTo(v); if (v === swapFrom) setSwapFrom(swapOut); reset(); }} />
            )}
          </div>
        </div>

        {quote && !same && (
          <dl className="swap-details">
            <div><dt>{side === "swap" ? "Rate" : "Price"}</dt><dd>{side === "buy" ? `1 ${to} = ${fmtPrice(1 / quote.rate)} ${from}` : `1 ${from} = ${fmtPrice(quote.rate)} ${to}`}</dd></div>
            <div><dt>Price impact</dt><dd className={quote.priceImpact > 1 ? "negative" : ""}>{quote.priceImpact.toFixed(2)}%</dd></div>
            <div><dt>Route fee (est.)</dt><dd>${fmtPrice(quote.fee)}</dd></div>
            {route?.networkFeeUsd != null && <div><dt>Network fee (est.)</dt><dd>${fmtPrice(route.networkFeeUsd)}</dd></div>}
            <div><dt>Max slippage</dt><dd>{slippage}%</dd></div>
            <div><dt>Minimum received</dt><dd>{fmtUnits(quote.amountOut * (1 - slippage / 100))} {to}</dd></div>
            <div><dt>Route</dt><dd>{route ? <RouteButton quote={route} onOpen={() => setRouteOpen(route)} /> : String(farm.values.protocol || "Best route")}</dd></div>
          </dl>
        )}
        {routeOpen && (
          <RouteDetail
            quote={quotes.find((q) => q.id === routeOpen.id) ?? routeOpen}
            quotes={quotes}
            from={from}
            to={to}
            amountIn={amountIn}
            slippage={slippage}
            selected={route?.id === routeOpen.id}
            onSelect={setRouteId}
            onClose={() => setRouteOpen(null)}
            footnote={ROUTE_NOTE}
          />
        )}

        {cap && (
          <p className={`swap-cap ${overCap ? "invalid" : ""}`} role={overCap ? "alert" : undefined}>
            <Info size={14} aria-hidden="true" />
            <span>
              {overCap
                ? capMessage(cap)
                : `${to} indicative allocation: up to ${cap.cap}% of NAV. Holds ${cap.current.toFixed(1)}%, room to buy about ${formatUsdCompact(cap.roomUsd)}.`}
            </span>
          </p>
        )}
        <button className={`swap-cta ${side}`} disabled={!canSubmit} onClick={submit}>{cta}</button>
        {run.phase === "error" && <p className="swap-result error" role="alert">{run.text}</p>}
        </>
        )}
      </section>

      <div className="swap-tokens">
        {[from, to].filter((t, i, a) => a.indexOf(t) === i).map((t) => {
          const change = tokenChange(t);
          return (
            <div className="swap-token-card" key={t}>
              <AssetIcon symbol={t} size={36} />
              <div>
                <strong>{t}</strong>
                <small>DTF holds {formatUsdCompact(spotBalanceUnits(farm, t) * (tokenPrice(t) ?? 0))}</small>
              </div>
              <div className="swap-token-price">
                <strong>${fmtPrice(tokenPrice(t) ?? 0)}</strong>
                <small className={change > 0 ? "positive" : change < 0 ? "negative" : ""}>{change > 0 ? "+" : ""}{change.toFixed(2)}%</small>
              </div>
            </div>
          );
        })}
      </div>
      </div>
      <aside className="sx-aside" aria-label="Routes">
        {view === "trade" && amountIn > 0 && quote && !same ? (
          <RouteList
            quotes={quotes}
            selectedId={route?.id ?? null}
            onSelect={setRouteId}
            to={to}
            label="Estimated"
            onDetails={setRouteOpen}
            limit={6}
            rich
            from={from}
            amountIn={amountIn}
          />
        ) : (
          <SwapBanner
            kind="swap"
            copy={{
              title: `Trade ${farm.name || "this DTF"}'s tokens`,
              body: `Quotes from aggregators and DEXs on ${farm.network}. The best route is picked for you, and you can choose another before the trade is recorded.`,
              points: farm.type === "INDEX" ? ["Best route picked for you", "Choose your own route", "Stays inside allocation caps"] : ["Best route picked for you", "Choose your own route", "Every fee shown first"],
            }}
          />
        )}
      </aside>
      </div>
    </PageFrame>
  );
}

/** Where a Perpetual DTF's collateral is: free to bridge, kept on its network, or on the venue. */
export function PerpBalanceStrip({ farm, action }: { farm: Farm; action?: boolean }) {
  const b = perpBalances(farm);
  const asset = String(farm.values.asset || "USDC");
  const fmt = (n: number) =>
    `${n.toLocaleString("en-US", n >= 100_000 ? { notation: "compact", maximumFractionDigits: 2 } : { maximumFractionDigits: 2 })} ${asset}`;
  return (
    <section className="perp-balances" aria-label="Collateral balances">
      <div><small>Available to bridge</small><strong>{fmt(b.available)}</strong></div>
      <div><small>Buffer on {farm.network}</small><strong>{fmt(b.buffer)}</strong></div>
      <div><small>On {venueOf(farm)}</small><strong>{fmt(b.onVenue)}</strong></div>
      {action && <Link className="button perp-balances-action" href={farmBridgeHref(farm.id)}>Bridge</Link>}
    </section>
  );
}

function NetworkPill({ name }: { name: string }) {
  const known = ["Base", "Solana", "Ethereum", "Arbitrum"].includes(name);
  return (
    <span className="swap-network">
      {known ? <NetworkIcon network={name} size={18} /> : <span className="swap-venue-mark" aria-hidden="true">{venueByName(name)?.code ?? name.slice(0, 2).toUpperCase()}</span>}
      {name}
    </span>
  );
}

export function PerpBridge({ farmId }: { farmId: string }) {
  const managed = useManagedFarm(farmId, "PERPETUAL", "SUPER");
  const { app } = managed;
  // Super DTFs bridge margin only when perp trading is turned on.
  const farm = managed.farm && (managed.farm.type === "PERPETUAL" || hasFeature(managed.farm, "perps")) ? managed.farm : undefined;
  const [direction, setDirection] = useState<BridgeDirection>("in");
  const [amount, setAmount] = useState("");
  const [run, setRun] = useState<RunState>({ phase: "idle" });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  if (!farm)
    return <EmptyState title="Perpetual DTF not found" description="Open Bridge from a Perpetual DTF, or a Super DTF with perp trading on." href="/app/farms" label="View My DTFs" />;

  const asset = String(farm.values.asset || "USDC");
  const venue = venueOf(farm);
  const from = direction === "in" ? farm.network : venue;
  const to = direction === "in" ? venue : farm.network;
  const value = parseAmount(amount);
  const max = bridgeMax(farm, direction);
  const quote = bridgeQuote(direction, value);
  const busy = run.phase === "pending";
  const tooBig = value > max + 1e-6;
  const tooSmall = value > 0 && value < BRIDGE_MIN;
  const cta = !value ? "Enter an amount" : tooBig ? `Insufficient ${asset} on ${from}` : tooSmall ? `Minimum ${BRIDGE_MIN} ${asset}` : busy ? "Bridging…" : `Bridge to ${to}`;
  const canSubmit = value > 0 && !tooBig && !tooSmall && !busy;
  const recent = managerActivity(farm).filter((a) => a.kind === "bridge").slice(0, 4);

  function submit() {
    if (!farm || !canSubmit) return;
    setRun({ phase: "pending" });
    timer.current = setTimeout(() => {
      try {
        app.saveFarm(applyBridge(farm, direction, value));
        setRun({ phase: "done", text: `Bridged ${fmtUnits(value)} ${asset} to ${to}.` });
        setAmount("");
      } catch (error) {
        setRun({ phase: "error", text: error instanceof Error ? error.message : "Couldn't bridge. Try again." });
      }
    }, 900);
  }

  return (
    <PageFrame farm={farm} title="Bridge collateral">
      <PerpBalanceStrip farm={farm} />
      <section className="swap-card" aria-label="Bridge">
        <div className="swap-card-top">
          <div className="swap-tabs" role="tablist" aria-label="Bridge direction">
            <button role="tab" aria-selected={direction === "in"} onClick={() => { setDirection("in"); setAmount(""); setRun({ phase: "idle" }); }}>Bridge in</button>
            <button role="tab" aria-selected={direction === "out"} onClick={() => { setDirection("out"); setAmount(""); setRun({ phase: "idle" }); }}>Bridge out</button>
          </div>
        </div>
        <div className={`swap-box sell ${value ? "focus" : ""} ${tooBig ? "invalid" : ""}`}>
          <div className="swap-box-top">
            <span className="swap-box-label"><label htmlFor="bridge-amount">Send</label> <NetworkPill name={from} /></span>
            <span className="swap-balance">
              <Wallet size={14} aria-hidden="true" /> {fmtUnits(max)} {asset}
              <button type="button" onClick={() => setAmount(String(+max.toFixed(2)))}>Max</button>
            </span>
          </div>
          <div className="swap-box-main">
            <div className="swap-amount">
              <input id="bridge-amount" inputMode="decimal" placeholder="0.0" value={amount} autoComplete="off" onChange={(e) => { setAmount(cleanAmount(e.target.value)); setRun({ phase: "idle" }); }} />
              <small>{value ? `≈ $${fmtPrice(value)}` : " "}</small>
            </div>
            <span className="swap-token static"><AssetIcon symbol={asset} size={26} /><strong>{asset}</strong></span>
          </div>
        </div>
        <button className="swap-flip" aria-label="Switch bridge direction" onClick={() => { setDirection(direction === "in" ? "out" : "in"); setAmount(""); }}>
          <ArrowsDownUp size={16} />
        </button>
        <div className="swap-box buy">
          <div className="swap-box-top">
            <span className="swap-box-label">Receive <NetworkPill name={to} /></span>
          </div>
          <div className="swap-box-main">
            <div className="swap-amount">
              <output className={value ? "" : "empty"} aria-live="polite">{value ? fmtUnits(quote.receive) : "0.0"}</output>
              <small>{" "}</small>
            </div>
            <span className="swap-token static"><AssetIcon symbol={asset} size={26} /><strong>{asset}</strong></span>
          </div>
        </div>
        <dl className="swap-details">
          <div><dt>Bridge fee (est.)</dt><dd>{quote.fee ? `${quote.fee} ${asset}` : "None"}</dd></div>
          <div><dt>Est. time</dt><dd>{quote.eta}</dd></div>
          <div><dt>Minimum</dt><dd>{BRIDGE_MIN} {asset}</dd></div>
        </dl>
        <button className="swap-cta" disabled={!canSubmit} onClick={submit}>{cta}</button>
        {run.phase === "done" && <p className="swap-result ok" role="status">{run.text} Recorded in preview; no transaction was sent.</p>}
        {run.phase === "error" && <p className="swap-result error" role="alert">{run.text}</p>}
      </section>
      {recent.length > 0 && (
        <section className="swap-orders" aria-label="Recent bridges">
          <h2>Recent bridges</h2>
          {recent.map((r) => (
            <div className="swap-order" key={r.id}>
              <span className="swap-order-pair"><AssetIcon symbol={asset} size={20} /></span>
              <div><strong>{r.title}</strong><small>{r.detail}</small></div>
              <time dateTime={r.at}>{new Date(r.at).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</time>
            </div>
          ))}
        </section>
      )}
    </PageFrame>
  );
}
