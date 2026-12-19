"use client";
import { ArrowsDownUp, CheckCircle, CircleNotch, Info } from "@phosphor-icons/react";
import { useEffect, useState, type ReactNode } from "react";
import { AssetIcon, NetworkIcon } from "./ui";

/**
 * Right-hand panel of the Swap / TWAP / Bridge page before an amount is entered: an animated explainer for the tab.
 * Motion is decorative and stops when the user prefers reduced motion.
 */

const ORBIT = ["ETH", "USDC", "WBTC", "LINK", "ARB", "USDT"];
const CHAIN_PAIRS: [string, string][] = [
  ["Ethereum", "Base"],
  ["Arbitrum", "Solana"],
  ["Base", "Optimism"],
  ["Polygon", "Arbitrum"],
  ["BNB Chain", "Ethereum"],
];

const COPY = {
  swap: {
    title: "Swap any token",
    body: "Live quotes from every Uniswap pool on Ethereum, Arbitrum and Base. You see every fee and sign every swap yourself.",
    points: ["Best pool picked for you", "Choose your own route", "Every fee shown before you sign"],
  },
  twap: {
    title: "Buy or sell over time",
    body: "Split a large order into smaller parts that fill on a schedule. Smaller parts move the price less than one big trade.",
    points: ["Lower price impact", "Runs while you're away", "Cancel the rest anytime"],
  },
  bridge: {
    title: "Bridge any token to any chain",
    body: "Move tokens between networks, or arrive as a different token. We compare bridges so you can pick the best return or the fastest.",
    points: ["Compare 6 bridges at once", "Best return or fastest", "Track every step"],
  },
} as const;

export type BannerKind = keyof typeof COPY;

export function SwapBanner({ kind, copy }: { kind: BannerKind; copy?: { title: string; body: string; points: string[] } }) {
  const c = copy ?? COPY[kind];
  return (
    <div className={`sx-banner sx-banner-${kind}`}>
      <div className="sx-art" aria-hidden="true">
        {kind === "swap" ? <OrbitArt /> : kind === "twap" ? <SliceArt /> : <BridgeArt />}
      </div>
      <h2>{c.title}</h2>
      <p>{c.body}</p>
      <ul className="sx-points">
        {c.points.map((p) => (
          <li key={p}><CheckCircle size={15} weight="fill" aria-hidden="true" /> {p}</li>
        ))}
      </ul>
      <small className="sx-start">Enter an amount to compare routes</small>
    </div>
  );
}

function OrbitArt() {
  return (
    <div className="sx-orbit">
      <span className="sx-orbit-core"><ArrowsDownUp size={26} weight="bold" /></span>
      <div className="sx-orbit-ring">
        {ORBIT.map((t, i) => (
          <span key={t} className="sx-orbit-token" style={{ ["--i" as string]: i, ["--n" as string]: ORBIT.length }}>
            <span><AssetIcon symbol={t} size={34} /></span>
          </span>
        ))}
      </div>
    </div>
  );
}

function SliceArt() {
  const bars = [62, 48, 70, 55, 66, 44, 58, 52];
  return (
    <div className="sx-slices">
      {bars.map((h, i) => (
        <span key={i} style={{ height: `${h}%`, ["--i" as string]: i }} />
      ))}
      <i className="sx-avg" />
    </div>
  );
}

function BridgeArt() {
  const [pair, setPair] = useState(0);
  useEffect(() => {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const t = window.setInterval(() => setPair((p) => (p + 1) % CHAIN_PAIRS.length), 2600);
    return () => window.clearInterval(t);
  }, []);
  const [a, b] = CHAIN_PAIRS[pair];
  return (
    <div className="sx-bridge" key={pair}>
      <span className="sx-chain"><NetworkIcon network={a} size={44} /><small>{a}</small></span>
      <svg className="sx-arc" viewBox="0 0 200 70" preserveAspectRatio="none">
        <path d="M6 60 C 60 0, 140 0, 194 60" />
        <circle r="5" className="sx-dot">
          <animateMotion dur="2.4s" repeatCount="indefinite" path="M6 60 C 60 0, 140 0, 194 60" />
        </circle>
      </svg>
      <span className="sx-chain"><NetworkIcon network={b} size={44} /><small>{b}</small></span>
    </div>
  );
}

/** Right panel while quotes load, or when there's nothing to compare. */
export function AsideState({ loading, title, children }: { loading?: boolean; title: string; children?: ReactNode }) {
  return (
    <div className="sx-aside-state" role={loading ? "status" : undefined}>
      {loading ? <CircleNotch size={22} className="spin" aria-hidden="true" /> : <Info size={22} aria-hidden="true" />}
      <strong>{title}</strong>
      {children && <small>{children}</small>}
    </div>
  );
}
