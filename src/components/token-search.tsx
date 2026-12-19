"use client";
/**
 * Add asset: a full-width search that lists tokens with the pairs they trade in, by network and venue,
 * like a DEX screener's search results. Tick single pairs or "Add all" for a token.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { MagnifyingGlass } from "@phosphor-icons/react";
import { pairsOf, searchTokens, type CatalogueToken, type TokenPair } from "@/domain/token-pairs";
import { AssetIcon, NetworkIcon, VenueIcon } from "./ui";

const unique = (xs: string[]) => [...new Set(xs)];
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/**
 * Where an asset trades: its chains, then its venues, as small icons with a short summary.
 * `detail` names the venues (selected assets); otherwise it counts chains and venues (search results).
 */
export function AssetAvailability({ pairs, detail = false }: { pairs: TokenPair[]; detail?: boolean }) {
  if (!pairs.length) return null;
  const networks = unique(pairs.map((p) => p.network));
  const venues = unique(pairs.map((p) => p.venue));
  return (
    <span className="tav" aria-label={`Trades on ${networks.join(" and ")} via ${venues.join(", ")}`}>
      <span className="tav-icons" aria-hidden="true">
        {networks.map((n) => (
          <span key={n} className="tav-icon" title={`Chain: ${n}`}>
            <NetworkIcon network={n} size={14} />
          </span>
        ))}
        <span className="tav-sep" />
        {venues.map((v) => (
          <span key={v} className="tav-icon" title={`Venue: ${v}`}>
            <VenueIcon venue={v} size={14} />
          </span>
        ))}
      </span>
      <span className="tav-text" aria-hidden="true">
        {detail ? `${plural(pairs.length, "pair")} · ${venues.join(", ")}` : `${plural(networks.length, "chain")} · ${plural(venues.length, "venue")}`}
      </span>
    </span>
  );
}

type Props = {
  networks: string[];
  /** Assets already in the DTF. */
  assets: string[];
  /** Selected pair ids. */
  pairs: string[];
  max: number;
  onChange: (next: { assets: string[]; pairs: string[] }) => void;
};

export function TokenPairSearch({ networks, assets, pairs, max, onChange }: Props) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const results = useMemo(() => searchTokens(query, networks), [query, networks]);
  const full = assets.length >= max;

  // Bring the menu fully on screen when it opens (it can open under the wizard's sticky footer).
  useEffect(() => {
    if (open) requestAnimationFrame(() => menu.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }));
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => wrap.current && !wrap.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);

  /** Sets which of a token's pairs are picked; the token joins or leaves the DTF with its first or last pair. */
  const setTokenPairs = (token: CatalogueToken, picked: string[]) => {
    const others = pairs.filter((id) => !id.startsWith(`${token.symbol}:`));
    const has = assets.includes(token.symbol);
    const nextAssets = picked.length ? (has ? assets : [...assets, token.symbol]) : assets.filter((a) => a !== token.symbol);
    onChange({ assets: nextAssets, pairs: [...others, ...picked] });
  };

  return (
    <div className="tps" ref={wrap} onKeyDown={(e) => e.key === "Escape" && setOpen(false)}>
      <div className="ws-affix ws-affix-icon tps-input">
        <MagnifyingGlass size={15} aria-hidden="true" />
        <input
          type="search"
          aria-expanded={open}
          aria-controls="tps-list"
          aria-label="Add asset: search tokens"
          placeholder="Add asset: search a token, e.g. NVDA, ETH"
          value={query}
          onFocus={() => setOpen(true)}
          onClick={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
        />
      </div>
      {open && (
        <div className="tps-menu" ref={menu} id="tps-list" role="group" aria-label="Tokens and pairs">
          {results.length ? (
            results.map((token) => {
              const picked = pairsOf(pairs, token.symbol).filter((id) => token.pairs.some((p) => p.id === id));
              const inDtf = assets.includes(token.symbol);
              const all = picked.length === token.pairs.length;
              const blocked = !inDtf && full;
              return (
                <div className="tps-token" key={token.symbol}>
                  <label className={`tps-token-row ${blocked ? "disabled" : ""}`}>
                    <AssetIcon symbol={token.symbol} size={24} />
                    <span className="tps-token-copy">
                      <strong>{token.symbol}</strong>
                      <small>{token.name}</small>
                    </span>
                    <AssetAvailability pairs={token.pairs} />
                    <span className="tps-all">
                      Add all
                      <input
                        type="checkbox"
                        checked={all}
                        disabled={blocked}
                        ref={(el) => {
                          if (el) el.indeterminate = picked.length > 0 && !all;
                        }}
                        aria-label={`Add all ${token.symbol} pairs`}
                        onChange={() => setTokenPairs(token, all ? [] : token.pairs.map((p) => p.id))}
                      />
                    </span>
                  </label>
                  <ul className="tps-pairs">
                    {token.pairs.map((p) => {
                      const on = picked.includes(p.id);
                      return (
                        <li key={p.id}>
                          <label className={`tps-pair ${blocked ? "disabled" : ""}`}>
                            <input
                              type="checkbox"
                              checked={on}
                              disabled={blocked}
                              onChange={() => setTokenPairs(token, on ? picked.filter((id) => id !== p.id) : [...picked, p.id])}
                            />
                            <span className="tps-pair-name">
                              {p.base} <span className="tps-quote">/ {p.quote}</span>
                            </span>
                            <span className="tps-venue">
                              <span className="tps-venue-chain" title={`Chain: ${p.network}`}>
                                <NetworkIcon network={p.network} size={14} />
                                {p.network}
                              </span>
                              <span className="tps-venue-name" title={`Venue: ${p.venue}`}>
                                <VenueIcon venue={p.venue} size={14} />
                                {p.venue}
                              </span>
                            </span>
                          </label>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              );
            })
          ) : (
            <p className="tps-empty">No token matches “{query}” on {networks.join(" or ")}.</p>
          )}
          <p className="tps-foot">
            {full ? `Up to ${max} assets. Remove one to add another. · ` : ""}Preview data · pairs and venues are illustrative
          </p>
        </div>
      )}
    </div>
  );
}
