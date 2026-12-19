"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { recentDeposits } from "@/domain/community";
import { dtfDirectory } from "@/domain/dtf";
import { strategyHref } from "@/domain/routes";
import { usdAsToken } from "./dtf-shared";
import { useApp } from "./provider";

const ROTATE_MS = 4000;
const ago = (ms: number) => {
  const m = Math.max(0, Math.round(ms / 60_000));
  if (m < 60) return `${Math.max(1, m)}m`;
  const h = Math.round(m / 60);
  return h < 24 ? `${h}h` : `${Math.round(h / 24)}d`;
};

/**
 * Top-bar ticker of the 10 most recent deposits across public DTFs, one at a time.
 * Simulated activity in the preview, so it's labelled "Recent", never "Live". Pauses on hover and focus.
 */
export function RecentDepositsTicker() {
  const app = useApp();
  const [now, setNow] = useState(() => Date.now());
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const items = useMemo(
    () => recentDeposits(dtfDirectory(app.farms, app.profile.name).filter((d) => d.visibility !== "Private"), now),
    [app.farms, app.profile.name, now],
  );
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(t);
  }, []);
  useEffect(() => {
    if (paused || items.length < 2) return;
    const t = window.setInterval(() => setI((n) => (n + 1) % items.length), ROTATE_MS);
    return () => window.clearInterval(t);
  }, [paused, items.length]);
  if (!items.length) return null;
  const d = items[i % items.length];
  return (
    <div
      className="rd-ticker"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <span className="rd-pill" title="Simulated deposits in the preview">
        <span className="rd-dot" aria-hidden="true" /> Recent
      </span>
      <Link key={d.id} className="rd-item" href={strategyHref(d.dtfId)} aria-label={`${d.name} deposited ${usdAsToken(d.usd, d.asset)} into ${d.dtfName}, ${ago(now - d.at)} ago. Open ${d.dtfName}`}>
        <img src={d.avatar} alt="" width={22} height={22} />
        <span className="rd-text">
          <strong>{d.name}</strong> deposited {usdAsToken(d.usd, d.asset)} into <strong>{d.dtfName}</strong>
        </span>
        <time className="rd-ago">{ago(now - d.at)}</time>
      </Link>
    </div>
  );
}
