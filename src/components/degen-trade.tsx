"use client";
import { ArrowLeft, Info, MagnifyingGlass, Wallet, X } from "@phosphor-icons/react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { DEGEN_TOKEN_VENUES, degenVenues, type Farm } from "@/domain/strategy";
import { formatUsdCompact } from "@/domain/format";
import { farmDetailHref } from "@/domain/routes";
import { SLIPPAGE_OPTIONS, farmRouteQuotes, fmtUnits, quoteSwap, routeAsQuote, spotBalanceUnits, swapTokens } from "@/domain/swap";
import { pickRoute, type RouteQuote } from "@/domain/route-quotes";
import { ROUTE_NOTE, RouteButton, RouteDetail, RouteList } from "./route-picker";
import {
  availableUnits,
  bookDecimals,
  cancelOrder,
  fmtPrice,
  isMarketable,
  limitFill,
  openOrders,
  orderBook,
  placeLimit,
  quotePrice,
  placeMarket,
  type BookLevel,
  type OrderSide,
  type OrderType,
} from "@/domain/spot-orders";
import { isStable, tokenChange, tokenPrice } from "@/domain/trading";
import { managerActivity } from "@/domain/manager-activity";
import { useApp } from "./provider";
import { AssetIcon } from "./ui";
import { DegenRiskAlert } from "./degen-risk";

/**
 * Degen DTF trading: every Solana token in a list, an order book, and a Buy / Sell ticket with Market and Limit
 * orders. Fills are swaps through Jupiter under the hood. Preview: reference prices, nothing is sent on-chain.
 */

const parseAmount = (raw: string) => {
  const n = Number(raw.replace(/,/g, ""));
  return Number.isFinite(n) && n > 0 ? n : 0;
};
const cleanAmount = (raw: string) => raw.replace(/[^0-9.]/g, "").replace(/(\..*)\./g, "$1");
const signed = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n).toFixed(2)}%`;
const tone = (n: number) => (n > 0 ? "positive" : n < 0 ? "negative" : "");
const compactQty = (n: number) => n.toLocaleString("en-US", n >= 10_000 ? { notation: "compact", maximumFractionDigits: 2 } : { maximumFractionDigits: n >= 1 ? 2 : 4 });

export function DegenTrade({ farm, openSide, openAsset }: { farm: Farm; openSide?: string | null; openAsset?: string | null }) {
  const app = useApp();
  const base = String(farm.values.asset || "USDC");
  // Every supported Solana token plus anything the DTF already holds.
  const tokens = useMemo(() => swapTokens(farm).filter((t) => t !== base && !isStable(t) && tokenPrice(t)), [farm, base]);
  const [asset, setAsset] = useState(() => (openAsset && tokens.includes(openAsset) ? openAsset : tokens[0] ?? "SOL"));
  const [side, setSide] = useState<OrderSide>(openSide === "sell" ? "sell" : "buy");
  const [type, setType] = useState<OrderType>("market");
  const [amount, setAmount] = useState("");
  const [limit, setLimit] = useState("");
  const [slippage, setSlippage] = useState<number>(1);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<"open" | "history">("open");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  // Prices are quoted in the DTF's deposit token: dollars for USDC, SOL for a SOL-based DTF.
  const usdQuote = isStable(base);
  const price = quotePrice(asset, base) ?? 0;
  const book = orderBook(asset, 8, base);
  const px = (p: number) => (usdQuote ? `$${fmtPrice(p)}` : `${fmtPrice(p)} ${base}`);
  const from = side === "buy" ? base : asset;
  const to = side === "buy" ? asset : base;
  const free = availableUnits(farm, from);
  const amountIn = parseAmount(amount);
  const limitPrice = parseAmount(limit);
  const [routeId, setRouteId] = useState<string | null>(null);
  const [routeOpen, setRouteOpen] = useState<RouteQuote | null>(null);
  // Market orders route through Jupiter or straight to one of the DTF's venues; the best is picked unless the manager chooses.
  const quotes = farmRouteQuotes(farm, from, to, amountIn);
  const route = pickRoute(quotes, routeId);
  const baseQuote = quoteSwap(from, to, amountIn);
  const marketQuote = baseQuote && route ? routeAsQuote(baseQuote, route) : baseQuote;
  const limitQuote = limitFill(side, limitPrice, amountIn);
  const receive = type === "market" ? marketQuote?.amountOut ?? 0 : limitQuote?.receive ?? 0;
  const orders = openOrders(farm);
  const history = managerActivity(farm).filter((a) => a.kind === "trade");
  const q = query.trim().replace(/^\$/, "").toUpperCase();
  // Venues this DTF trades on; Jupiter routes each order across their pools.
  const venues = degenVenues(farm.values);
  const [venue, setVenue] = useState<string>("all");
  const venueNames = (t: string) => venues.filter((v) => DEGEN_TOKEN_VENUES[t]?.includes(v.id)).map((v) => v.name);
  const listedOn = (t: string): readonly string[] | undefined => DEGEN_TOKEN_VENUES[t];
  // Tokens the DTF holds but no venue lists (older DTFs) stay visible under every filter.
  const shown = tokens.filter((t) => (!q || t.includes(q)) && (venue === "all" || (listedOn(t)?.includes(venue) ?? true)));
  const venueList = `Jupiter · ${venues.map((v) => v.name).join(", ")}`;
  const crosses = type === "limit" && limitPrice > 0 && isMarketable(side, asset, limitPrice, base);

  const problem = !amountIn
    ? "Enter an amount"
    : amountIn > free + 1e-9
      ? `Not enough ${from}`
      : type === "limit" && !limitPrice
        ? "Enter a limit price"
        : null;
  const verb = side === "buy" ? "Buy" : "Sell";
  const cta = busy ? (type === "market" ? `${side === "buy" ? "Buying" : "Selling"}…` : "Placing order…") : problem ?? `${verb} ${asset}${type === "limit" ? " at limit" : ""}`;

  function pickToken(t: string) {
    setAsset(t);
    setAmount("");
    setLimit("");
    setError("");
  }
  function pickSide(s: OrderSide) {
    setSide(s);
    setAmount("");
    setError("");
  }
  function pickType(t: OrderType) {
    setType(t);
    setError("");
    if (t === "limit" && !limit) setLimit(fmtPrice(price).replace(/,/g, ""));
  }
  function pct(fraction: number) {
    const v = free * fraction;
    setAmount(v > 0 ? String(+v.toFixed(side === "buy" ? 2 : 6)) : "");
  }

  function submit() {
    if (problem || busy) return;
    setBusy(true);
    setError("");
    const order = type;
    const s = side;
    const a = asset;
    const amt = amountIn;
    const lp = limitPrice;
    const out = receive;
    const routeUsed = route?.id ?? null;
    const toastId =
      order === "market"
        ? app.orderToast.start(
            s === "buy"
              ? { orderType: "Spot", side: "Buy", asset: a, quote: base, size: out, farmId: farm.id }
              : { orderType: "Spot", side: "Sell", asset: a, quote: base, size: amt, farmId: farm.id },
            "sending",
          )
        : null;
    timer.current = setTimeout(() => {
      try {
        if (order === "market") {
          app.saveFarm(placeMarket(farm, s, a, base, amt, new Date(), routeUsed));
          app.orderToast.update(toastId!, { status: "filled", amountQuote: s === "buy" ? amt : out });
        } else {
          const result = placeLimit(farm, { side: s, asset: a, quote: base, price: lp, amount: amt });
          app.saveFarm(result.farm);
          app.notify(
            result.filled
              ? { kind: "success", title: `Limit ${s} filled`, body: `Your price was already available, so it filled now · ${a}` }
              : { kind: "success", title: "Limit order placed", body: `${verb} ${a} at ${fmtPrice(lp)} ${base}. It fills if the price gets there.` },
          );
          setTab("open");
        }
        setAmount("");
      } catch (e) {
        const text = e instanceof Error ? e.message : "Couldn't place this order. Try again.";
        if (toastId) app.orderToast.update(toastId, { status: "rejected", rawError: e });
        setError(text);
      } finally {
        setBusy(false);
      }
    }, 900);
  }

  function cancel(id: string) {
    try {
      app.saveFarm(cancelOrder(farm, id));
      app.toast("Order cancelled. Funds are free again.");
    } catch (e) {
      app.toast(e instanceof Error ? e.message : "Couldn't cancel. Try again.");
    }
  }

  return (
    <div className="dgx-page">
      <Link className="swap-back" href={farmDetailHref(farm.id)}>
        <ArrowLeft size={15} /> {farm.name || "DTF"}
      </Link>
      <header className="swap-head">
        <h1>Trade</h1>
        <span className="swap-preview-tag">Preview</span>
      </header>
      <DegenRiskAlert variant="trade" />

      <div className="dgx-grid">
        <section className="dgx-panel dgx-tokens" aria-label="Solana tokens">
          <div className="dgx-panel-head">
            <h2>Tokens</h2>
            <small>{tokens.length} on your venues</small>
          </div>
          <div className="dgx-venues" role="group" aria-label="Filter by venue">
            {[{ id: "all", name: "All" }, ...venues].map((v) => (
              <button key={v.id} type="button" aria-pressed={venue === v.id} onClick={() => setVenue(v.id)}>{v.name}</button>
            ))}
          </div>
          <label className="ws-search dgx-search">
            <MagnifyingGlass size={14} aria-hidden="true" />
            <input type="search" placeholder="Search tokens" aria-label="Search tokens" value={query} onChange={(e) => setQuery(e.target.value)} />
          </label>
          <div className="dgx-token-cols" aria-hidden="true"><span>Token</span><span>Price</span><span>24h</span></div>
          <ul className="dgx-token-list">
            {shown.map((t) => {
              const ch = tokenChange(t);
              const units = spotBalanceUnits(farm, t);
              return (
                <li key={t}>
                  <button type="button" aria-pressed={t === asset} onClick={() => pickToken(t)}>
                    <AssetIcon symbol={t} size={24} />
                    <span className="dgx-token-name">
                      <strong>{t}</strong>
                      <small>{units > 0 ? `Hold ${formatUsdCompact(units * (tokenPrice(t) ?? 0))}` : venueNames(t).join(" · ")}</small>
                    </span>
                    <span className="mono">${fmtPrice(tokenPrice(t) ?? 0)}</span>
                    <span className={`mono ${tone(ch)}`}>{signed(ch)}</span>
                  </button>
                </li>
              );
            })}
            {!shown.length && <li className="dgx-empty">No token matches “{query}”.</li>}
          </ul>
        </section>

        <section className="dgx-panel dgx-market" aria-label={`${asset} price`}>
          <div className="dgx-market-head">
            <AssetIcon symbol={asset} size={32} />
            <div>
              <strong>{asset}<span>/{base}</span></strong>
              <small>DTF holds {fmtUnits(spotBalanceUnits(farm, asset))} {asset}</small>
            </div>
            <div className="dgx-market-price">
              <strong className="mono">{px(price)}</strong>
              <small className={tone(tokenChange(asset))}>{signed(tokenChange(asset))} 24h</small>
            </div>
          </div>
        </section>

        <section className="dgx-panel dgx-book" aria-label={`${asset} order book`}>
          <div className="dgx-panel-head"><h2>Order book</h2><small>Via Jupiter · preview</small></div>
          {book ? (
            <div className="dgx-ob" role="table" aria-label="Order book">
              <div className="dgx-ob-cols" role="row"><span role="columnheader">Price ({base})</span><span role="columnheader">Size ({asset})</span><span role="columnheader">Total</span></div>
              {book.asks.map((l) => <BookRow key={`a${l.price}`} level={l} side="ask" dp={bookDecimals(book.mid)} max={book.asks[0].total} onPick={() => { pickType("limit"); setLimit(l.price.toFixed(bookDecimals(book.mid))); }} />)}
              <div className="dgx-ob-mid" role="row">
                <strong className="mono">{px(book.mid)}</strong>
                <small>Spread {(((book.asks[book.asks.length - 1].price - book.bids[0].price) / book.mid) * 100).toFixed(2)}%</small>
              </div>
              {book.bids.map((l) => <BookRow key={`b${l.price}`} level={l} side="bid" dp={bookDecimals(book.mid)} max={book.bids[book.bids.length - 1].total} onPick={() => { pickType("limit"); setLimit(l.price.toFixed(bookDecimals(book.mid))); }} />)}
            </div>
          ) : (
            <p className="dgx-empty">No price for {asset} right now.</p>
          )}
          <p className="dgx-hint">Tap a price to use it for a limit order.</p>
        </section>

        <section className="dgx-panel dgx-ticket" aria-label="Order">
          <div className="dgx-sides" role="tablist" aria-label="Order side">
            <button role="tab" aria-selected={side === "buy"} className="buy" onClick={() => pickSide("buy")}>Buy</button>
            <button role="tab" aria-selected={side === "sell"} className="sell" onClick={() => pickSide("sell")}>Sell</button>
          </div>
          <div className="dgx-types" role="radiogroup" aria-label="Order type">
            {(["market", "limit"] as OrderType[]).map((t) => (
              <button key={t} role="radio" aria-checked={type === t} onClick={() => pickType(t)}>{t === "market" ? "Market" : "Limit"}</button>
            ))}
          </div>
          <p className="dgx-type-help">
            {type === "market" ? "Fills now at the best available price." : "Fills only at your price or better. Waits until then; cancel anytime."}
          </p>

          {type === "limit" && (
            <label className="dgx-input">
              <span>Limit price</span>
              <span className="dgx-input-box">
                <input inputMode="decimal" placeholder="0.00" value={limit} onChange={(e) => { setLimit(cleanAmount(e.target.value)); setError(""); }} aria-describedby="dgx-limit-note" />
                <em>{base}</em>
                <button type="button" onClick={() => setLimit(String(+price.toPrecision(6)))}>Market</button>
              </span>
            </label>
          )}

          <label className="dgx-input">
            <span>
              {side === "buy" ? "Spend" : "Sell"}
              <small><Wallet size={12} aria-hidden="true" /> {fmtUnits(free)} {from} free</small>
            </span>
            <span className={`dgx-input-box ${amountIn > free + 1e-9 ? "invalid" : ""}`}>
              <input inputMode="decimal" placeholder="0.00" value={amount} onChange={(e) => { setAmount(cleanAmount(e.target.value)); setError(""); }} />
              <em>{from}</em>
            </span>
          </label>
          <div className="dgx-pcts">
            {[0.25, 0.5, 0.75, 1].map((f) => (
              <button key={f} type="button" onClick={() => pct(f)} disabled={free <= 0}>{f === 1 ? "Max" : `${f * 100}%`}</button>
            ))}
          </div>

          <dl className="dgx-details">
            <div><dt>You get (est.)</dt><dd className="mono">{receive ? `${fmtUnits(receive)} ${to}` : "—"}</dd></div>
            <div><dt>Price</dt><dd className="mono">{type === "limit" && limitPrice ? `${fmtPrice(limitPrice)} ${base}` : `≈ ${fmtPrice(price)} ${base}`}</dd></div>
            {type === "market" ? (
              <>
                <div><dt>Price impact</dt><dd className={`mono ${marketQuote && marketQuote.priceImpact > 1 ? "negative" : ""}`}>{marketQuote ? `${marketQuote.priceImpact.toFixed(2)}%` : "—"}</dd></div>
                <div>
                  <dt>Max slippage</dt>
                  <dd className="dgx-slip">
                    {SLIPPAGE_OPTIONS.map((sv) => <button key={sv} type="button" aria-pressed={slippage === sv} onClick={() => setSlippage(sv)}>{sv}%</button>)}
                  </dd>
                </div>
              </>
            ) : null}
            {type === "market" && route ? (
              <>
                <div><dt>Route fee (est.)</dt><dd className="mono">{route.feePct.toFixed(2)}%</dd></div>
                {route.networkFeeUsd !== null && <div><dt>Network fee (est.)</dt><dd className="mono">${route.networkFeeUsd.toFixed(3)}</dd></div>}
                <div><dt>Route</dt><dd className="dgx-route"><RouteButton quote={route} onOpen={() => setRouteOpen(route)} /></dd></div>
              </>
            ) : (
              <>
                <div><dt>Route fee (est.)</dt><dd className="mono">0.10%</dd></div>
                <div><dt>Route</dt><dd className="dgx-route">{venueNames(asset).length ? `Jupiter · ${venueNames(asset).join(", ")}` : venueList}</dd></div>
              </>
            )}
          </dl>
          {type === "market" && amountIn > 0 && <RouteList quotes={quotes} selectedId={route?.id ?? null} onSelect={setRouteId} to={to} onDetails={setRouteOpen} />}
          {routeOpen && (
            <RouteDetail
              quote={quotes.find((x) => x.id === routeOpen.id) ?? routeOpen}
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
          {crosses && (
            <p className="dgx-note" id="dgx-limit-note"><Info size={14} aria-hidden="true" /> This price is already available, so the order fills right away.</p>
          )}
          <button className={`swap-cta ${side}`} disabled={Boolean(problem) || busy} onClick={submit}>{cta}</button>
          {error && <p className="swap-result error" role="alert">{error}</p>}
        </section>
      </div>

      <section className="dgx-panel dgx-orders" aria-label="Orders">
        <div className="dgx-tabs" role="tablist" aria-label="Orders">
          <button role="tab" aria-selected={tab === "open"} onClick={() => setTab("open")}>Open orders <span>({orders.length})</span></button>
          <button role="tab" aria-selected={tab === "history"} onClick={() => setTab("history")}>Trade history</button>
        </div>
        {tab === "open" ? (
          orders.length ? (
            <div className="dgx-table-wrap">
              <table className="dgx-table">
                <thead><tr><th>Token</th><th>Side</th><th>Limit price</th><th>Amount</th><th>Now</th><th><span className="sr-only">Actions</span></th></tr></thead>
                <tbody>
                  {orders.map((o) => (
                    <tr key={o.id}>
                      <td><span className="dgx-cell-token"><AssetIcon symbol={o.asset} size={20} /> {o.asset}</span></td>
                      <td className={o.side === "buy" ? "positive" : "negative"}>{o.side === "buy" ? "Buy" : "Sell"}</td>
                      <td className="mono">{fmtPrice(o.price)} {o.quote}</td>
                      <td className="mono">{o.side === "buy" ? `${compactQty(o.amount)} ${o.quote}` : `${compactQty(o.amount)} ${o.asset}`}</td>
                      <td className="mono">{fmtPrice(quotePrice(o.asset, o.quote) ?? 0)}</td>
                      <td><button type="button" className="button small" onClick={() => cancel(o.id)} aria-label={`Cancel ${o.side} ${o.asset} order`}><X size={13} aria-hidden="true" /> Cancel</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="dgx-empty">No open orders. Limit orders wait here until they fill or you cancel them.</p>
          )
        ) : history.length ? (
          <ul className="dgx-history">
            {history.slice(0, 12).map((h) => (
              <li key={h.id}>
                <div><strong>{h.title}</strong><small>{h.detail}</small></div>
                <time dateTime={h.at}>{new Date(h.at).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</time>
              </li>
            ))}
          </ul>
        ) : (
          <p className="dgx-empty">No trades yet. Buys and sells from this DTF show here.</p>
        )}
      </section>
      <p className="swap-note"><Info size={14} aria-hidden="true" /> Preview environment: prices and the order book are reference data and nothing is sent on-chain.</p>
    </div>
  );
}

function BookRow({ level, side, dp, max, onPick }: { level: BookLevel; side: "ask" | "bid"; dp: number; max: number; onPick: () => void }) {
  return (
    <button type="button" role="row" className={`dgx-ob-row ${side}`} onClick={onPick} aria-label={`${side === "ask" ? "Sell" : "Buy"} order at ${fmtPrice(level.price)}`}>
      <i style={{ width: `${Math.min(100, (level.total / max) * 100)}%` }} aria-hidden="true" />
      <span role="cell" className="mono">{level.price.toFixed(dp)}</span>
      <span role="cell" className="mono">{compactQty(level.size)}</span>
      <span role="cell" className="mono">{compactQty(level.total)}</span>
    </button>
  );
}
