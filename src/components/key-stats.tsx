"use client";
import type { ReactNode } from "react";
import type { PublicDtf } from "@/domain/dtf";
import { formatSignedPct, formatSignedUsd, formatUsdCompact, MISSING, toneOf } from "@/domain/format";
import { keyStats } from "@/domain/key-stats";
import { EarningsSummaryCard, useEarnings } from "./earnings-card";
import { LabelTip, Metric } from "./ui";

const period = (pct: number | null, fallback?: ReactNode) =>
  pct === null ? fallback ?? null : <><span className={toneOf(pct) ?? ""}>{formatSignedPct(pct)}</span> 30D</>;

/**
 * Key stats (NAV, Volume, Total yield generated) in a dark card, with the green "Your earnings" card on the
 * same row. Used on the manager Overview (all live DTFs) and on each DTF workspace (that DTF only).
 * `dtfs` empty: no data yet, so values show as missing and the earnings card is hidden.
 */
export function KeyStatsRow({ dtfs, now, scope, emptyCaption }: { dtfs: PublicDtf[]; now: number; scope: "overview" | "dtf"; emptyCaption?: string }) {
  const has = dtfs.length > 0;
  const s = keyStats(dtfs, now);
  const whose = scope === "overview" ? "your live DTFs" : "this DTF";
  return (
    <div className={`dtf-overview overview-key-stats ${has ? "with-yours" : ""}`}>
      <section className="overview-metrics capital-metrics positions-metrics dtf-stats-card" aria-labelledby={`key-stats-${scope}`}>
        <h2 id={`key-stats-${scope}`} className="dtf-card-heading">Key stats</h2>
        <Metric
          label={<LabelTip label="NAV">Net asset value of {whose}, to date. Withdrawal amounts are not counted in NAV.</LabelTip>}
          value={has ? formatUsdCompact(s.nav) : MISSING}
          caption={has ? period(s.navPct, "Since launch") : emptyCaption}
        />
        <Metric
          label={<LabelTip label="Volume">Subscriber deposits minus withdrawals over the last 30 days. The % is relative to NAV 30 days ago.</LabelTip>}
          value={has ? formatSignedUsd(s.volume, true) : MISSING}
          tone={has ? toneOf(s.volume) : undefined}
          caption={has ? period(s.volumePct, "Since launch") : "Deposits minus withdrawals"}
        />
        <Metric
          label={<LabelTip label="Total yield generated">Yield {whose} earned for subscribers since launch, before fees. The 30D figure is how much it grew over the last 30 days. Can be negative. Simulated history.</LabelTip>}
          value={has ? formatSignedUsd(s.yieldTotal, true) : MISSING}
          tone={has ? toneOf(s.yieldTotal) : undefined}
          caption={has ? period(s.yieldPct, <><span className={toneOf(s.yield30d) ?? ""}>{formatSignedUsd(s.yield30d, true)}</span> 30D</>) : "Since launch"}
        />
      </section>
      {has && <Earnings dtfs={dtfs} now={now} scope={scope} />}
    </div>
  );
}

function Earnings({ dtfs, now, scope }: { dtfs: PublicDtf[]; now: number; scope: "overview" | "dtf" }) {
  const earnings = useEarnings(dtfs, now);
  return <EarningsSummaryCard earnings={earnings} scope={scope === "overview" ? "across your live DTFs" : "on this DTF"} />;
}
