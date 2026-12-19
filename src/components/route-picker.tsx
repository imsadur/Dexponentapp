"use client";
import { CaretDown, CaretRight, GasPump, Timer } from "@phosphor-icons/react";
import { useState, type ReactNode } from "react";
import { behindBest, formatEta, routeSummary, type RouteKind, type RouteQuote } from "@/domain/route-quotes";
import { AssetIcon, Modal } from "./ui";

/**
 * Route choice for a trade, like a DEX aggregator's quote list: every provider's quote with its fees, the best one
 * flagged and picked by default, and a details popup that shows how the order is split across venues.
 */

const SHOWN = 3;
export const KIND_LABEL: Record<RouteKind, string> = { aggregator: "Aggregator", dex: "DEX", bridge: "Bridge", twap: "TWAP" };
export type RouteSort = "return" | "speed";
/** Footnote for preview route quotes. */
export const ROUTE_NOTE = "Estimated from reference prices with each provider's typical fees and depth. Preview: no quote is requested from these providers and nothing is sent on-chain.";
const units = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: n === 0 ? 2 : n < 1 ? 6 : n < 100 ? 4 : 2 });
const usd = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: n < 0.1 ? 3 : 2 })}`;
const pct = (n: number) => `${n.toFixed(n < 0.1 ? 3 : 2)}%`;

/** Provider badge: initials on a colour picked from the name. Not a brand logo. */
export function ProviderMark({ name, size = 28 }: { name: string; size?: number }) {
  const hue = [...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
  const initials = name.replace(/[^A-Za-z0-9 ]/g, "").split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase() || name.slice(0, 2);
  return (
    <span className="rq-mark" aria-hidden="true" style={{ width: size, height: size, background: `hsl(${hue} 45% 32%)`, fontSize: size * 0.38 }}>
      {initials}
    </span>
  );
}

export function RouteList({
  quotes,
  selectedId,
  onSelect,
  to,
  label = "Estimated",
  onDetails,
  title = "Routes",
  limit = SHOWN,
  sortable = false,
  rich = false,
  from,
  amountIn,
}: {
  quotes: RouteQuote[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  to: string;
  /** Tag next to the heading, e.g. "Estimated" for preview quotes or "Live" for on-chain ones. */
  label?: string;
  onDetails: (q: RouteQuote) => void;
  title?: string;
  /** How many routes show before "Show all". */
  limit?: number;
  /** Offer Best return / Fastest sorting (quotes with time estimates). */
  sortable?: boolean;
  /** Full cards for a wide side panel: route path, rate, impact, fees, gas and time on each route. */
  rich?: boolean;
  /** Input token and amount, for the rate line in rich cards. */
  from?: string;
  amountIn?: number;
}) {
  const [all, setAll] = useState(false);
  const [sort, setSort] = useState<RouteSort>("return");
  if (!quotes.length) return null;
  const selected = quotes.find((q) => q.id === selectedId) ?? quotes[0];
  const fastest = quotes.reduce<RouteQuote | null>((f, q) => (q.etaSec !== undefined && (!f || q.etaSec < (f.etaSec ?? Infinity)) ? q : f), null);
  const ordered = sortable && sort === "speed" ? [...quotes].sort((a, b) => (a.etaSec ?? Infinity) - (b.etaSec ?? Infinity)) : quotes;
  // Always show the selected route, even when it's outside the first few.
  const shown = all ? ordered : ordered.slice(0, limit).concat(ordered.slice(limit).filter((q) => q.id === selected.id));
  return (
    <section className={`rq ${rich ? "rq-rich" : ""}`} aria-label={title}>
      <div className="rq-head">
        <h3>{title} <span>{quotes.length} quote{quotes.length === 1 ? "" : "s"}</span></h3>
        {sortable ? (
          <span className="rq-sort" role="group" aria-label="Sort routes">
            <button type="button" aria-pressed={sort === "return"} onClick={() => setSort("return")}>Best return</button>
            <button type="button" aria-pressed={sort === "speed"} onClick={() => setSort("speed")}>Fastest</button>
          </span>
        ) : null}
        <span className="rq-tag">{label}</span>
      </div>
      <div className="rq-list" role="radiogroup" aria-label="Choose a route">
        {shown.map((q) => {
          const behind = behindBest(quotes, q);
          const on = q.id === selected.id;
          if (rich)
            return (
              <RichRow
                key={q.id}
                q={q}
                on={on}
                behind={behind}
                fastest={sortable && fastest?.id === q.id}
                to={to}
                from={from}
                amountIn={amountIn}
                onSelect={() => onSelect(q.id)}
                onDetails={() => onDetails(q)}
              />
            );
          return (
            <div key={q.id} className={`rq-row ${on ? "on" : ""}`}>
              <button type="button" role="radio" aria-checked={on} className="rq-pick" onClick={() => onSelect(q.id)}>
                <ProviderMark name={q.name} />
                <span className="rq-main">
                  <span className="rq-name">
                    {q.name}
                    <em>{KIND_LABEL[q.kind]}</em>
                    {q.best && <b>Best</b>}
                    {sortable && fastest?.id === q.id && <b className="fast">Fastest</b>}
                  </span>
                  <small>
                    {q.etaSec !== undefined && <><Timer size={11} aria-hidden="true" /> {formatEta(q.etaSec)} · </>}
                    Fee {pct(q.feePct)}
                    {q.networkFeeUsd !== null && <> · <GasPump size={11} aria-hidden="true" /> {usd(q.networkFeeUsd)}</>}
                    {q.kind === "aggregator" && q.legs.length > 1 && <> · {new Set(q.legs.map((l) => l.venue)).size} venues</>}
                  </small>
                  {q.tags?.length ? <span className="rq-tags">{q.tags.map((t) => <i key={t}>{t}</i>)}</span> : null}
                </span>
                <span className="rq-out">
                  <strong className="mono">{units(q.amountOut)} {to}</strong>
                  <small className={behind > 0 ? "negative" : "positive"}>{behind > 0 ? `−${pct(behind)}` : q.usdOut !== null ? `≈ ${usd(q.usdOut)}` : "Best"}</small>
                </span>
              </button>
              <button type="button" className="rq-info" aria-label={`Route details for ${q.name}`} title="Route details" onClick={() => onDetails(q)}>
                <CaretRight size={14} />
              </button>
            </div>
          );
        })}
      </div>
      {quotes.length > limit && (
        <button type="button" className="rq-more" aria-expanded={all} onClick={() => setAll((v) => !v)}>
          {all ? "Show fewer" : `Show all ${quotes.length}`} <CaretDown size={12} className={all ? "up" : ""} aria-hidden="true" />
        </button>
      )}
    </section>
  );
}

/** How the order travels, in one line: the venue and pool, or the split across venues. */
function pathLine(q: RouteQuote) {
  if (!q.legs.length) return KIND_LABEL[q.kind];
  if (q.legs.length === 1) {
    const l = q.legs[0];
    // A bridge's "pool" is the chain hop, which the path already shows: name the bridge only.
    const hop = l.pool.includes("→");
    const where = !l.pool ? l.venue : hop ? (l.pool.startsWith("Bridge and swap") ? `${l.venue} · bridge and swap` : l.venue) : l.pool.includes(l.venue) ? l.pool : `${l.venue} · ${l.pool}`;
    return `${l.path.join(" → ")} via ${where}`;
  }
  return q.legs.map((l) => `${l.venue} ${l.pct}%`).join(" · ");
}

function RichRow({
  q,
  on,
  behind,
  fastest,
  to,
  from,
  amountIn,
  onSelect,
  onDetails,
}: {
  q: RouteQuote;
  on: boolean;
  behind: number;
  fastest: boolean;
  to: string;
  from?: string;
  amountIn?: number;
  onSelect: () => void;
  onDetails: () => void;
}) {
  const rate = from && amountIn && amountIn > 0 ? q.amountOut / amountIn : null;
  const venues = new Set(q.legs.map((l) => l.venue)).size;
  return (
    <div className={`rq-row rq-card ${on ? "on" : ""}`}>
      <button type="button" role="radio" aria-checked={on} className="rq-pick" onClick={onSelect}>
        <span className="rq-card-top">
          <ProviderMark name={q.name} size={36} />
          <span className="rq-main">
            <span className="rq-name">
              {q.name}
              <em>{KIND_LABEL[q.kind]}</em>
              {q.best && <b>Best</b>}
              {fastest && <b className="fast">Fastest</b>}
            </span>
            <small title={pathLine(q)}>{venues > 1 ? `Split across ${venues} venues · ` : ""}{pathLine(q)}</small>
          </span>
          <span className="rq-out">
            <strong className="mono">{units(q.amountOut)} {to}</strong>
            <small>
              {q.usdOut !== null && <>≈ {usd(q.usdOut)}</>}
              {behind > 0 && <span className="negative">{q.usdOut !== null ? " · " : ""}−{pct(behind)}</span>}
            </small>
          </span>
        </span>
        <dl className="rq-facts">
          {rate !== null && (
            <div className="rq-fact-rate">
              <dt>Rate</dt>
              {/* Quote the pricier token, so the rate reads "1 ETH = 3,826 USDC", not "1 USDC = 0.00026 ETH". */}
              <dd>{rate >= 1 || rate === 0 ? `1 ${from} = ${units(rate)} ${to}` : `1 ${to} = ${units(1 / rate)} ${from}`}</dd>
            </div>
          )}
          {q.priceImpact !== null && (
            <div>
              <dt>Price impact</dt>
              <dd className={q.priceImpact > 1 ? "negative" : ""}>{pct(q.priceImpact)}</dd>
            </div>
          )}
          <div>
            <dt>{q.kind === "dex" ? "Pool fee" : q.kind === "bridge" ? "Bridge fee" : "Fees"}</dt>
            <dd>{pct(q.feePct)}{q.feeUsd !== null ? ` · ${usd(q.feeUsd)}` : ""}</dd>
          </div>
          <div>
            <dt><GasPump size={12} aria-hidden="true" /> Network</dt>
            <dd>{q.networkFeeUsd !== null ? usd(q.networkFeeUsd) : "In wallet"}</dd>
          </div>
          {q.etaSec !== undefined && (
            <div>
              <dt><Timer size={12} aria-hidden="true" /> {q.kind === "twap" ? "Runs for" : "Time"}</dt>
              <dd>{formatEta(q.etaSec)}</dd>
            </div>
          )}
        </dl>
        {q.tags?.length ? <span className="rq-tags">{q.tags.map((t) => <i key={t}>{t}</i>)}</span> : null}
      </button>
      <button type="button" className="rq-info" aria-label={`Route details for ${q.name}`} title="Route details" onClick={onDetails}>
        <CaretRight size={16} />
      </button>
    </div>
  );
}

/** The "Route" value in a trade's details: opens the route popup. */
export function RouteButton({ quote, onOpen }: { quote: RouteQuote; onOpen: () => void }) {
  return (
    <button type="button" className="rq-link" onClick={onOpen} aria-label={`Route: ${routeSummary(quote)}. Show route details`}>
      {routeSummary(quote)} <CaretRight size={12} aria-hidden="true" />
    </button>
  );
}

const DETAIL_SUB: Record<RouteKind, (q: RouteQuote) => string> = {
  aggregator: (q) => (q.legs.length > 1 ? `Aggregator · splits across ${new Set(q.legs.map((l) => l.venue)).size} venues` : "Aggregator · finds a path across bridges and DEXs"),
  dex: () => "DEX · fills in one pool",
  bridge: (q) => `Bridge · ${q.legs[0]?.pool ?? ""}`,
  twap: (q) => `TWAP · ${q.legs[0]?.pool ?? ""}`,
};

export function RouteDetail({
  quote,
  quotes,
  from,
  to,
  amountIn,
  slippage,
  onClose,
  onSelect,
  selected,
  footnote,
}: {
  quote: RouteQuote;
  quotes: RouteQuote[];
  from: string;
  to: string;
  amountIn: number;
  /** Max slippage in percent; null when it doesn't apply (a wrap). */
  slippage: number | null;
  onClose: () => void;
  onSelect?: (id: string) => void;
  selected: boolean;
  footnote: ReactNode;
}) {
  const behind = behindBest(quotes, quote);
  const minOut = slippage === null ? quote.amountOut : quote.amountOut * (1 - slippage / 100);
  const total = (quote.feeUsd ?? 0) + (quote.networkFeeUsd ?? 0);
  return (
    <Modal title="Route details" onClose={onClose} className="rq-modal">
      <div className="rq-detail">
        <div className="rq-detail-head">
          <ProviderMark name={quote.name} size={36} />
          <div>
            <strong>{quote.name}</strong>
            <small>{DETAIL_SUB[quote.kind](quote)}</small>
          </div>
          {quote.best ? <b className="rq-best">Best price</b> : <span className="rq-behind negative">−{pct(behind)} vs best</span>}
        </div>

        <ol className="rq-flow" aria-label="How the order is routed">
          <li className="rq-end">
            <AssetIcon symbol={from} size={22} />
            <span><strong className="mono">{units(amountIn)}</strong> {from}</span>
          </li>
          {quote.legs.map((l, i) => (
            <li key={i} className="rq-leg">
              <span className="rq-pct mono">{l.pct}%</span>
              <span className="rq-bar" aria-hidden="true"><i style={{ width: `${l.pct}%` }} /></span>
              <span className="rq-venue">
                <strong>{l.venue}</strong>
                <small>{l.pool} · {l.path.join(" → ")}</small>
              </span>
            </li>
          ))}
          <li className="rq-end">
            <AssetIcon symbol={to} size={22} />
            <span><strong className="mono">{units(quote.amountOut)}</strong> {to} <small>estimated</small></span>
          </li>
        </ol>

        <dl className="swap-details rq-costs">
          <div><dt>You receive (est.)</dt><dd>{units(quote.amountOut)} {to}{quote.usdOut !== null ? ` · ${usd(quote.usdOut)}` : ""}</dd></div>
          {slippage !== null && <div><dt>Minimum received ({slippage}% slippage)</dt><dd>{units(minOut)} {to}</dd></div>}
          {quote.priceImpact !== null && <div><dt>Price impact</dt><dd className={quote.priceImpact > 1 ? "negative" : ""}>{pct(quote.priceImpact)}</dd></div>}
          {quote.etaSec !== undefined && <div><dt>{quote.kind === "twap" ? "Runs for" : "Estimated time"}</dt><dd>{formatEta(quote.etaSec)}</dd></div>}
          <div><dt>{quote.kind === "dex" ? "Pool fee" : quote.kind === "bridge" ? "Bridge fees" : "Provider and pool fees"}</dt><dd>{pct(quote.feePct)}{quote.feeUsd !== null ? ` · ${usd(quote.feeUsd)}` : ""}</dd></div>
          <div><dt>Network fee (est.)</dt><dd>{quote.networkFeeUsd !== null ? usd(quote.networkFeeUsd) : "Shown by your wallet"}</dd></div>
          {quote.feeUsd !== null && quote.networkFeeUsd !== null && <div className="rq-total"><dt>Total cost (est.)</dt><dd>{usd(total)}</dd></div>}
        </dl>
        <p className="rq-foot">{footnote}</p>
        <div className="modal-actions">
          <button type="button" className="button" onClick={onClose}>Close</button>
          {onSelect && (
            <button type="button" className="button primary" disabled={selected} onClick={() => { onSelect(quote.id); onClose(); }}>
              {selected ? "Selected route" : `Use ${quote.name}`}
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}
