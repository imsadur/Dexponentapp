"use client";
import { ArrowLeft, ArrowsDownUp, CaretDown, Info, SlidersHorizontal, Wallet, X } from "@phosphor-icons/react";
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Farm } from "@/domain/strategy";
import { formatUsdCompact } from "@/domain/format";
import { perpBalances } from "@/domain/metrics";
import { farmBridgeHref, farmDetailHref } from "@/domain/routes";
import {
  BRIDGE_MIN,
  EXPIRY_OPTIONS,
  SLIPPAGE_OPTIONS,
  applyBridge,
  applySwap,
  bridgeMax,
  bridgeQuote,
  cancelLimitOrder,
  fmtPrice,
  fmtUnits,
  limitOrders,
  placeLimitOrder,
  quoteSwap,
  spotBalanceUnits,
  swapTokens,
  venueOf,
  type BridgeDirection,
} from "@/domain/swap";
import { tokenChange, tokenPrice } from "@/domain/trading";
import { managerActivity } from "@/domain/manager-activity";
import { venueByName } from "@/domain/venues";
import { useApp } from "./provider";
import { AssetIcon, EmptyState, NetworkIcon } from "./ui";

/**
 * Full-page manager tools for a live DTF: Spot swap (market and limit) and Perp collateral bridge.
 * Preview environment: quotes use reference prices and results are recorded on the DTF locally.
 */

const PREVIEW_NOTE = "Preview environment: prices are reference data and nothing is sent on-chain.";
const parseAmount = (raw: string) => {
  const n = Number(raw.replace(/,/g, ""));
  return Number.isFinite(n) && n > 0 ? n : 0;
};
const cleanAmount = (raw: string) => raw.replace(/[^0-9.]/g, "").replace(/(\..*)\./g, "$1");

function useManagedFarm(farmId: string, type: Farm["type"]) {
  const app = useApp();
  const farm = app.farms.find((f) => f.id === farmId);
  return { app, farm: farm && farm.type === type ? farm : undefined };
}

function PageFrame({ farm, title, children }: { farm: Farm; title: string; children: ReactNode }) {
  return (
    <div className="swap-page">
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
function TokenSelect({ value, options, onChange, label }: { value: string; options: string[]; onChange: (v: string) => void; label: string }) {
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

type SwapMode = "market" | "limit";
type RunState = { phase: "idle" } | { phase: "pending" } | { phase: "done"; text: string } | { phase: "error"; text: string };

export function SpotSwap({ farmId }: { farmId: string }) {
  const { app, farm } = useManagedFarm(farmId, "SPOT");
  const tokens = farm ? swapTokens(farm) : [];
  const base = farm ? String(farm.values.asset || "USDC") : "USDC";
  const [mode, setMode] = useState<SwapMode>("market");
  const [from, setFrom] = useState(base);
  const [to, setTo] = useState("ETH");
  const [amount, setAmount] = useState("");
  const [slippage, setSlippage] = useState<number>(0.5);
  const [showSettings, setShowSettings] = useState(false);
  const [target, setTarget] = useState("");
  const [expiry, setExpiry] = useState<(typeof EXPIRY_OPTIONS)[number]["id"]>("1W");
  const [run, setRun] = useState<RunState>({ phase: "idle" });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  if (!farm)
    return <EmptyState title="Spot DTF not found" description="Open Trade from a Spot DTF you manage." href="/app/farms" label="View My DTFs" />;

  const amountIn = parseAmount(amount);
  const balance = spotBalanceUnits(farm, from);
  const priceFrom = tokenPrice(from) ?? 0;
  const priceTo = tokenPrice(to) ?? 0;
  const quote = quoteSwap(from, to, amountIn);
  const targetPrice = parseAmount(target) || priceFrom;
  const limitOut = priceTo ? (amountIn * targetPrice) / priceTo : 0;
  const insufficient = amountIn > balance + 1e-9;
  const same = from === to;
  const busy = run.phase === "pending";
  const orders = limitOrders(farm);

  const cta = !amountIn
    ? "Enter an amount"
    : same
      ? "Choose two different tokens"
      : insufficient
        ? `Insufficient ${from}`
        : mode === "limit" && !(parseAmount(target) > 0)
          ? "Enter a target price"
          : busy
            ? mode === "market" ? "Swapping…" : "Placing order…"
            : mode === "market" ? "Swap" : "Place limit order";
  const canSubmit = amountIn > 0 && !same && !insufficient && !busy && (mode === "market" || parseAmount(target) > 0);

  function flip() {
    setFrom(to);
    setTo(from);
    setAmount("");
    setTarget("");
  }
  function submit() {
    if (!farm || !canSubmit) return;
    setRun({ phase: "pending" });
    timer.current = setTimeout(() => {
      try {
        if (mode === "market") {
          app.saveFarm(applySwap(farm, from, to, amountIn));
          setRun({ phase: "done", text: `Swapped ${fmtUnits(amountIn)} ${from} for ${fmtUnits(quote?.amountOut ?? 0)} ${to}.` });
        } else {
          const ms = EXPIRY_OPTIONS.find((e) => e.id === expiry)!.ms;
          app.saveFarm(placeLimitOrder(farm, { from, to, amountIn, target: targetPrice, expiresAt: new Date(Date.now() + ms).toISOString() }));
          setRun({ phase: "done", text: `Limit order placed: sell ${fmtUnits(amountIn)} ${from} at $${fmtPrice(targetPrice)}.` });
        }
        setAmount("");
        setTarget("");
      } catch (error) {
        setRun({ phase: "error", text: error instanceof Error ? error.message : "Couldn't complete this. Try again." });
      }
    }, 900);
  }

  return (
    <PageFrame farm={farm} title="Trade">
      <section className="swap-card" aria-label="Swap">
        <div className="swap-card-top">
          <div className="swap-tabs" role="tablist" aria-label="Order type">
            {(["market", "limit"] as SwapMode[]).map((m) => (
              <button key={m} role="tab" aria-selected={mode === m} onClick={() => { setMode(m); setRun({ phase: "idle" }); }}>
                {m === "market" ? "Market" : "Limit"}
              </button>
            ))}
          </div>
          <button className="swap-icon-btn" aria-label="Swap settings" aria-expanded={showSettings} onClick={() => setShowSettings((s) => !s)}>
            <SlidersHorizontal size={18} />
          </button>
        </div>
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

        {mode === "limit" && (
          <div className="swap-hint">
            <strong>Sell when {from} reaches your target</strong>
            <span>Fills at your price or better, possibly in parts. Unfilled orders expire.</span>
          </div>
        )}

        <div className={`swap-box sell ${amountIn ? "focus" : ""} ${insufficient ? "invalid" : ""}`}>
          <div className="swap-box-top">
            <label htmlFor="swap-sell">Sell</label>
            <span className="swap-balance">
              <Wallet size={14} aria-hidden="true" /> {fmtUnits(balance)} {from}
              <button type="button" onClick={() => setAmount(String(+(balance / 2).toFixed(6)))}>Half</button>
              <button type="button" onClick={() => setAmount(String(+balance.toFixed(6)))}>Max</button>
            </span>
          </div>
          <div className="swap-box-main">
            <div className="swap-amount">
              <input id="swap-sell" inputMode="decimal" placeholder="0.0" value={amount} autoComplete="off" onChange={(e) => { setAmount(cleanAmount(e.target.value)); setRun({ phase: "idle" }); }} />
              <small>{amountIn ? `≈ $${fmtPrice(amountIn * priceFrom)}` : " "}</small>
            </div>
            <TokenSelect label="Token to sell" value={from} options={tokens} onChange={(v) => { setFrom(v); if (v === to) setTo(from); }} />
          </div>
        </div>

        <button className="swap-flip" aria-label="Switch sell and buy tokens" onClick={flip}><ArrowsDownUp size={16} /></button>

        <div className="swap-box buy">
          <div className="swap-box-top">
            <span>{mode === "limit" ? "Receive" : "Buy"}</span>
            <span className="swap-balance"><Wallet size={14} aria-hidden="true" /> {fmtUnits(spotBalanceUnits(farm, to))} {to}</span>
          </div>
          <div className="swap-box-main">
            <div className="swap-amount">
              <output aria-live="polite" className={amountIn ? "" : "empty"}>
                {amountIn ? fmtUnits(mode === "market" ? quote?.amountOut ?? 0 : limitOut) : "0.0"}
              </output>
              <small>
                {amountIn && mode === "market" && quote ? (
                  <>≈ ${fmtPrice(quote.usdOut)} <span className={quote.priceImpact > 1 ? "negative" : ""}>(−{quote.priceImpact.toFixed(2)}%)</span></>
                ) : " "}
              </small>
            </div>
            <TokenSelect label="Token to buy" value={to} options={tokens} onChange={(v) => { setTo(v); if (v === from) setFrom(to); }} />
          </div>
        </div>

        {mode === "limit" && (
          <div className="swap-box target">
            <div className="swap-box-top">
              <label htmlFor="swap-target">Sell when 1 <AssetIcon symbol={from} size={16} /> {from} reaches</label>
            </div>
            <div className="swap-target-input">
              <span>$</span>
              <input id="swap-target" inputMode="decimal" placeholder={fmtPrice(priceFrom)} value={target} onChange={(e) => setTarget(cleanAmount(e.target.value))} />
            </div>
            <div className="swap-target-foot">
              <small>Market ${fmtPrice(priceFrom)}</small>
              <div className="swap-chips">
                {[0, 1, 5, 10].map((pct) => {
                  const value = +(priceFrom * (1 + pct / 100)).toFixed(priceFrom < 1 ? 6 : 2);
                  return (
                    <button key={pct} aria-pressed={parseAmount(target) === value} onClick={() => setTarget(String(value))}>
                      {pct === 0 ? "Market" : `+${pct}%`}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
        {mode === "limit" && (
          <div className="swap-expiry">
            <span>Expires in</span>
            <div className="swap-chips">
              {EXPIRY_OPTIONS.map((e) => (
                <button key={e.id} aria-pressed={expiry === e.id} onClick={() => setExpiry(e.id)}>{e.label}</button>
              ))}
            </div>
          </div>
        )}

        {mode === "market" && quote && !same && (
          <dl className="swap-details">
            <div><dt>Rate</dt><dd>1 {from} = {fmtPrice(quote.rate)} {to}</dd></div>
            <div><dt>Price impact</dt><dd className={quote.priceImpact > 1 ? "negative" : ""}>{quote.priceImpact.toFixed(2)}%</dd></div>
            <div><dt>Route fee (est.)</dt><dd>${fmtPrice(quote.fee)}</dd></div>
            <div><dt>Max slippage</dt><dd>{slippage}%</dd></div>
            <div><dt>Minimum received</dt><dd>{fmtUnits(quote.amountOut * (1 - slippage / 100))} {to}</dd></div>
            <div><dt>Route</dt><dd>{String(farm.values.protocol || "Best route")}</dd></div>
          </dl>
        )}

        <button className="swap-cta" disabled={!canSubmit} onClick={submit}>{cta}</button>
        {run.phase === "done" && <p className="swap-result ok" role="status">{run.text} Recorded in preview; no transaction was sent.</p>}
        {run.phase === "error" && <p className="swap-result error" role="alert">{run.text}</p>}
      </section>

      {orders.length > 0 && (
        <section className="swap-orders" aria-label="Open limit orders">
          <h2>Open limit orders</h2>
          {orders.map((o) => (
            <div className="swap-order" key={o.id}>
              <span className="swap-order-pair"><AssetIcon symbol={o.from} size={20} /><AssetIcon symbol={o.to} size={20} /></span>
              <div>
                <strong>Sell {fmtUnits(o.amountIn)} {o.from} → {o.to}</strong>
                <small>At ${fmtPrice(o.target)} · expires {new Date(o.expiresAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })}</small>
              </div>
              <button className="swap-icon-btn" aria-label={`Cancel order to sell ${o.from}`} onClick={() => app.saveFarm(cancelLimitOrder(farm, o.id))}><X size={15} /></button>
            </div>
          ))}
        </section>
      )}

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
  const { app, farm } = useManagedFarm(farmId, "PERPETUAL");
  const [direction, setDirection] = useState<BridgeDirection>("in");
  const [amount, setAmount] = useState("");
  const [run, setRun] = useState<RunState>({ phase: "idle" });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  if (!farm)
    return <EmptyState title="Perpetual DTF not found" description="Open Bridge from a Perpetual DTF you manage." href="/app/farms" label="View My DTFs" />;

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
