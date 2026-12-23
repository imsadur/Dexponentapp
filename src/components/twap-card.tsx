"use client";
import { ArrowsDownUp, Info, Wallet, X } from "@phosphor-icons/react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { formatEta, type RouteQuote } from "@/domain/route-quotes";
import { fmtUnits } from "@/domain/swap";
import { TWAP_DURATIONS, TWAP_MAX_PARTS, TWAP_MIN_PARTS, advanceTwap, cancelTwap, impactOf, nextFillAt, twapError, twapPlan, twapQuotes, type TwapOrder } from "@/domain/twap";
import { SWAP_CHAINS, chainFor, formatUnits, parseUnits, tokenOn, type SwapChain } from "@/domain/uniswap";
import { isPreviewWallet, useApp } from "./provider";
import { RouteDetail, RouteList } from "./route-picker";
import { ConnectWalletButton } from "./sign-in-gate";
import { AsideState, SwapBanner } from "./swap-banner";
import { TokenSelect } from "./swap-pages";
import { AssetIcon, NetworkIcon } from "./ui";
import { previewBalances, refPrice, savePreviewBalances, useWalletBalances } from "./use-wallet-balances";
import { NetworkPicker } from "./wallet-swap";

/**
 * TWAP: sell a token for another in equal parts over a chosen time. The preview wallet places simulated orders that
 * fill on schedule at reference prices. Live wallets see estimates only: placing a live order needs a signed order
 * with a TWAP provider, which isn't connected yet.
 */

const NOTE = "TWAP quotes are estimates from reference prices and each provider's typical fees. Preview: orders are simulated and nothing is sent on-chain.";
const ordersKey = (wallet: string) => `fm:twap-orders:${wallet.toLowerCase()}`;
const cleanAmount = (raw: string) => raw.replace(/[^0-9.]/g, "").replace(/(\..*)\./g, "$1");
const num = (raw: string) => {
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : 0;
};
const usd = (n: number) => `$${n.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
const when = (ms: number) => new Date(ms).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

function readOrders(wallet: string): TwapOrder[] {
  try {
    const raw = localStorage.getItem(ordersKey(wallet));
    const list = raw ? (JSON.parse(raw) as TwapOrder[]) : [];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}
function writeOrders(wallet: string, list: TwapOrder[]) {
  try {
    localStorage.setItem(ordersKey(wallet), JSON.stringify(list.slice(0, 30)));
  } catch {
    /* lasts for this visit */
  }
}
/** Adds (or removes, if negative) token units to the preview wallet's balance on a network. */
function creditPreview(wallet: string, chain: SwapChain, symbol: string, units: number) {
  const token = tokenOn(chain, symbol);
  if (!token || !units) return;
  const balances = previewBalances(wallet, chain);
  const delta = parseUnits(Math.abs(units).toFixed(token.decimals), token.decimals) ?? 0n;
  const current = balances[symbol] ?? 0n;
  balances[symbol] = units > 0 ? current + delta : current > delta ? current - delta : 0n;
  savePreviewBalances(wallet, chain, balances);
}

export function TwapCard() {
  const app = useApp();
  const connected = Boolean(app.wallet);
  const preview = connected && isPreviewWallet(app.wallet);
  const [previewChainId, setPreviewChainId] = useState(8453);
  const walletChain = preview ? SWAP_CHAINS.find((c) => c.id === previewChainId) : chainFor(app.walletChain);
  const chain = walletChain ?? SWAP_CHAINS[2];
  const unsupported = connected && !preview && !walletChain;
  const { balances, loading } = useWalletBalances(unsupported ? undefined : chain);

  const [fromSym, setFromSym] = useState("USDC");
  const [toSym, setToSym] = useState("ETH");
  const from = tokenOn(chain, fromSym) ?? chain.tokens.find((t) => t.symbol === "USDC")!;
  const to = tokenOn(chain, toSym) ?? chain.tokens[0];
  const [amount, setAmount] = useState("");
  const [durationId, setDurationId] = useState<(typeof TWAP_DURATIONS)[number]["id"]>("1d");
  const [parts, setParts] = useState(12);
  const [providerId, setProviderId] = useState<string | null>(null);
  const [routeOpen, setRouteOpen] = useState<string | null>(null);
  const [orders, setOrders] = useState<TwapOrder[]>([]);
  const [error, setError] = useState("");
  const [now, setNow] = useState(() => Date.now());

  const duration = TWAP_DURATIONS.find((d) => d.id === durationId)!;
  const amountIn = num(amount);
  const priceIn = refPrice(from.symbol);
  const priceOut = refPrice(to.symbol);
  const usdIn = priceIn ? amountIn * priceIn : null;
  const balanceUnits = Number(formatUnits(balances[from.symbol] ?? 0n, from.decimals, from.decimals).replace(/,/g, ""));
  const plan = twapPlan(amountIn, parts, duration.ms);
  const quotes = useMemo(
    () => twapQuotes({ from: from.symbol, to: to.symbol, amountIn, parts, durationMs: duration.ms, chainId: chain.id, priceIn, priceOut }),
    [from.symbol, to.symbol, amountIn, parts, duration.ms, chain.id, priceIn, priceOut],
  );
  const quote = quotes.find((q) => q.id === providerId) ?? quotes[0] ?? null;
  const same = from.symbol === to.symbol;
  const insufficient = connected && amountIn > balanceUnits + 1e-12;
  const rule = amountIn ? twapError(usdIn, parts) : null;
  const oneSwapImpact = usdIn ? impactOf(usdIn) : 0;
  const oneSwapOut = usdIn && priceOut ? (usdIn * (1 - 0.0005) * (1 - oneSwapImpact / 100)) / priceOut : 0;

  // Orders for this wallet; preview orders fill on schedule while the page is open.
  useEffect(() => setOrders(connected ? readOrders(app.wallet) : []), [connected, app.wallet]);
  const tick = useCallback(() => {
    const t = Date.now();
    setNow(t);
    if (!preview) return;
    const list = readOrders(app.wallet);
    let changed = false;
    const next = list.map((o) => {
      const c = SWAP_CHAINS.find((x) => x.id === o.chainId);
      const pIn = refPrice(o.from);
      const pOut = refPrice(o.to);
      const { order, credited } = advanceTwap(o, t, pIn && pOut ? pIn / pOut : null, pIn);
      if (credited && c) {
        creditPreview(app.wallet, c, o.to, credited);
        changed = true;
      }
      return order;
    });
    if (changed) {
      writeOrders(app.wallet, next);
      setOrders(next);
    }
  }, [preview, app.wallet]);
  useEffect(() => {
    tick();
    const id = window.setInterval(tick, 5000);
    return () => window.clearInterval(id);
  }, [tick]);

  const cta = !connected
    ? null
    : unsupported
      ? "Switch to a supported network"
      : !amountIn
        ? "Enter an amount"
        : same
          ? "Choose two different tokens"
          : insufficient
            ? `Insufficient ${from.symbol}`
            : rule
              ? "Adjust the order"
              : !quote
                ? "No provider for this pair"
                : !preview
                  ? "Live TWAP isn't connected yet"
                  : `Place TWAP · ${parts} parts`;
  const canPlace = preview && amountIn > 0 && !same && !insufficient && !rule && Boolean(quote);

  function place() {
    if (!canPlace || !quote) return;
    setError("");
    try {
      const order: TwapOrder = {
        id: `twap-${Date.now().toString(36)}`,
        chainId: chain.id,
        from: from.symbol,
        to: to.symbol,
        amountIn,
        parts,
        intervalMs: plan.intervalMs,
        createdAt: new Date().toISOString(),
        provider: quote.id,
        providerName: quote.name,
        feePct: quote.feePct,
        filledParts: 0,
        received: 0,
        status: "active",
      };
      // The whole sell amount is set aside for the order; unfilled parts come back if it's cancelled.
      creditPreview(app.wallet, chain, from.symbol, -amountIn);
      const list = [order, ...readOrders(app.wallet)];
      writeOrders(app.wallet, list);
      setOrders(list);
      setAmount("");
      tick();
      app.toast(`TWAP placed: ${fmtUnits(amountIn)} ${from.symbol} → ${to.symbol} in ${parts} parts over ${duration.label}. First part filled.`);
    } catch {
      setError("Couldn't place this order. Try again.");
    }
  }
  function cancel(o: TwapOrder) {
    try {
      const { order, refund } = cancelTwap(o);
      const c = SWAP_CHAINS.find((x) => x.id === o.chainId);
      if (c && preview) creditPreview(app.wallet, c, o.from, refund);
      const list = readOrders(app.wallet).map((x) => (x.id === o.id ? order : x));
      writeOrders(app.wallet, list);
      setOrders(list);
      app.toast(`TWAP cancelled. ${fmtUnits(refund)} ${o.from} is back in your wallet.`);
    } catch (e) {
      app.toast(e instanceof Error ? e.message : "Couldn't cancel. Try again.");
    }
  }
  function pick(side: "from" | "to", sym: string) {
    if (side === "from") {
      if (sym === toSym) setToSym(fromSym);
      setFromSym(sym);
    } else {
      if (sym === fromSym) setFromSym(toSym);
      setToSym(sym);
    }
    setProviderId(null);
  }
  const options = chain.tokens.map((t) => t.symbol);
  const openQuote: RouteQuote | null = quotes.find((q) => q.id === routeOpen) ?? null;
  const firstFills = Array.from({ length: Math.min(parts, 6) }, (_, i) => now + i * plan.intervalMs);

  return (
    <>
      <div className="sx-grid">
        <div className="sx-main">
          <section className="swap-card" aria-label="TWAP order">
            <div className="swap-card-top">
              <h2 className="swap-card-title">TWAP</h2>
              <span className="sx-card-hint">Buy or sell over time</span>
            </div>

            <div className={`swap-box sell ${amountIn ? "focus" : ""} ${insufficient ? "invalid" : ""}`}>
              <div className="swap-box-top">
                <span className="sx-box-chain">
                  <label htmlFor="twap-sell">From</label>
                  <NetworkPicker chain={chain} unsupported={unsupported} disabled={!connected || !preview} onPick={(c) => { setPreviewChainId(c.id); setAmount(""); }} />
                </span>
                {connected && !unsupported && (
                  <span className="swap-balance">
                    <Wallet size={14} aria-hidden="true" /> {loading ? "…" : fmtUnits(balanceUnits)} {from.symbol}
                    <button type="button" onClick={() => setAmount(String(+(balanceUnits / 2).toFixed(6)))}>Half</button>
                    <button type="button" onClick={() => setAmount(String(+balanceUnits.toFixed(6)))}>Max</button>
                  </span>
                )}
              </div>
              <div className="swap-box-main">
                <div className="swap-amount">
                  <input id="twap-sell" inputMode="decimal" placeholder="0.0" autoComplete="off" value={amount} onChange={(e) => { setAmount(cleanAmount(e.target.value)); setError(""); }} />
                  <small>{usdIn ? `≈ ${usd(usdIn)}` : " "}</small>
                </div>
                <TokenSelect label="Token to sell" value={from.symbol} options={options} onChange={(v) => pick("from", v)} />
              </div>
            </div>

            <button className="swap-flip" aria-label="Switch sell and buy tokens" onClick={() => { setFromSym(toSym); setToSym(fromSym); setAmount(""); }}>
              <ArrowsDownUp size={16} />
            </button>

            <div className="swap-box buy">
              <div className="swap-box-top"><span className="sx-box-chain">To <span className="sx-chain-static"><NetworkIcon network={chain.name} size={18} /> {unsupported ? "Unsupported network" : chain.name}</span></span></div>
              <div className="swap-box-main">
                <div className="swap-amount">
                  <output aria-live="polite" className={quote ? "" : "empty"}>{quote ? fmtUnits(quote.amountOut) : "0.0"}</output>
                  <small>{quote?.usdOut ? `≈ ${usd(quote.usdOut)}` : " "}</small>
                </div>
                <TokenSelect label="Token to buy" value={to.symbol} options={options} onChange={(v) => pick("to", v)} />
              </div>
            </div>

            <fieldset className="sx-field">
              <legend>Run for</legend>
              <div className="swap-chips">
                {TWAP_DURATIONS.map((d) => (
                  <button key={d.id} type="button" aria-pressed={durationId === d.id} onClick={() => setDurationId(d.id)}>{d.label}</button>
                ))}
              </div>
            </fieldset>

            <div className="sx-field">
              <label htmlFor="twap-parts">
                Split into <strong>{parts} parts</strong>
                {amountIn > 0 && <span> · {fmtUnits(plan.perPart)} {from.symbol} every {formatEta(plan.intervalMs / 1000)}</span>}
              </label>
              <input id="twap-parts" type="range" min={TWAP_MIN_PARTS} max={TWAP_MAX_PARTS} value={parts} onChange={(e) => setParts(Number(e.target.value))} aria-valuetext={`${parts} parts`} />
              <span className="sx-range-ends" aria-hidden="true"><span>{TWAP_MIN_PARTS}</span><span>{TWAP_MAX_PARTS}</span></span>
            </div>

            {quote && !same && (
              <dl className="swap-details">
                <div><dt>Average price (est.)</dt><dd>1 {to.symbol} ≈ {fmtUnits(amountIn / quote.amountOut)} {from.symbol}</dd></div>
                <div><dt>Price impact per part</dt><dd>{(quote.priceImpact ?? 0).toFixed(3)}% <span className="muted">vs {oneSwapImpact.toFixed(2)}% in one swap</span></dd></div>
                <div><dt>Provider fee</dt><dd>{quote.feePct.toFixed(2)}%</dd></div>
                <div><dt>Ends (est.)</dt><dd>{when(now + duration.ms)}</dd></div>
                <div><dt>Provider</dt><dd><button type="button" className="rq-link" onClick={() => setRouteOpen(quote.id)}>{quote.name}</button></dd></div>
              </dl>
            )}
            {rule && amountIn > 0 && <p className="swap-result error" role="alert">{rule}</p>}
            {connected ? (
              <button className="swap-cta" disabled={!canPlace} onClick={place}>{cta}</button>
            ) : (
              <div className="swap-connect"><ConnectWalletButton className="swap-cta" label="Connect wallet to place a TWAP" /></div>
            )}
            {connected && !preview && amountIn > 0 && (
              <p className="sx-live-note"><Info size={14} aria-hidden="true" /> Placing a live TWAP needs a signed order with CoW Protocol or Orbs, which isn&apos;t connected yet. Quotes here are estimates.</p>
            )}
            {error && <p className="swap-result error" role="alert">{error}</p>}
          </section>

          <TwapOrders orders={orders} now={now} onCancel={cancel} />
        </div>

        <aside className="sx-aside" aria-label="TWAP providers">
          {amountIn > 0 && !same && quotes.length ? (
            <>
              <RouteList title="Providers" quotes={quotes} selectedId={quote?.id ?? null} onSelect={setProviderId} to={to.symbol} onDetails={(q) => setRouteOpen(q.id)} rich />
              {quote && (
                <section className="sx-compare" aria-label="TWAP compared with one swap">
                  <h3>Why split it?</h3>
                  <div className="sx-compare-grid">
                    <div><small>One swap now</small><strong className="mono">{fmtUnits(oneSwapOut)} {to.symbol}</strong><span className="negative">{oneSwapImpact.toFixed(2)}% impact</span></div>
                    <div className="on"><small>TWAP · {parts} parts</small><strong className="mono">{fmtUnits(quote.amountOut)} {to.symbol}</strong><span className="positive">{(quote.priceImpact ?? 0).toFixed(3)}% impact each</span></div>
                  </div>
                  {priceOut && quote.amountOut > oneSwapOut && (
                    <p>About <strong>{usd((quote.amountOut - oneSwapOut) * priceOut)}</strong> more at today&apos;s prices, if prices hold. Prices will move while the order runs, so the result can be better or worse.</p>
                  )}
                  <h3>Schedule</h3>
                  <ol className="sx-schedule">
                    {firstFills.map((t, i) => (
                      <li key={i}><span className="mono">#{i + 1}</span> {fmtUnits(plan.perPart)} {from.symbol} <time>{i === 0 ? "When placed" : when(t)}</time></li>
                    ))}
                    {parts > firstFills.length && <li className="more">+ {parts - firstFills.length} more, every {formatEta(plan.intervalMs / 1000)}</li>}
                  </ol>
                </section>
              )}
            </>
          ) : amountIn > 0 && !same ? (
            <AsideState title="No provider for this pair">Try another token pair.</AsideState>
          ) : (
            <SwapBanner kind="twap" />
          )}
        </aside>
      </div>
      {openQuote && (
        <RouteDetail quote={openQuote} quotes={quotes} from={from.symbol} to={to.symbol} amountIn={amountIn} slippage={null} selected={quote?.id === openQuote.id} onSelect={setProviderId} onClose={() => setRouteOpen(null)} footnote={NOTE} />
      )}
      <p className="swap-note"><Info size={14} aria-hidden="true" /> {preview ? NOTE : "TWAP quotes are estimates from reference prices. Live TWAP orders aren't connected yet; use the preview wallet to try the flow."}</p>
    </>
  );
}

function TwapOrders({ orders, now, onCancel }: { orders: TwapOrder[]; now: number; onCancel: (o: TwapOrder) => void }) {
  if (!orders.length) return null;
  return (
    <section className="sx-orders" aria-label="Your TWAP orders">
      <h2>Your TWAP orders</h2>
      <ul>
        {orders.slice(0, 8).map((o) => {
          const pct = Math.round((o.filledParts / o.parts) * 100);
          const next = nextFillAt(o);
          return (
            <li key={o.id} className="sx-order">
              <span className="swap-order-pair"><AssetIcon symbol={o.from} size={22} /><AssetIcon symbol={o.to} size={22} /></span>
              <div className="sx-order-main">
                <strong>{fmtUnits(o.amountIn)} {o.from} → {o.to}</strong>
                <small>
                  {o.filledParts}/{o.parts} parts · got {fmtUnits(o.received)} {o.to} · {o.providerName}
                  {next && o.status === "active" ? ` · next ${next <= now ? "now" : `in ${formatEta((next - now) / 1000)}`}` : ""}
                </small>
                <span className="sx-progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label={`${pct}% filled`}><i style={{ width: `${pct}%` }} /></span>
              </div>
              <span className={`sx-status ${o.status}`}>{o.status === "active" ? "Running" : o.status === "completed" ? "Completed" : "Cancelled"}</span>
              {o.status === "active" && (
                <button type="button" className="icon-button" aria-label={`Cancel TWAP ${o.from} to ${o.to}`} title="Cancel the rest" onClick={() => onCancel(o)}>
                  <X size={15} />
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
