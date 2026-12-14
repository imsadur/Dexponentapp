"use client";
/**
 * Performance chart card: metric switch, range switch, headline value and an area chart with
 * an optional target line. Used by the LP DTF page (Return / NAV / APY), the manager DTF page
 * (NAV / PPS / Yield) and Overview (NAV / Yield across live DTFs). All series are simulated.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { DTF_RANGES, dtfSeries, type DtfHistoryPoint, type DtfMetric, type DtfRange, type SeriesPoint } from "@/domain/dtf";
import { formatUsdCompact } from "@/domain/format";
import { DtfChart } from "./dtf-chart";
import { signedPct } from "./dtf-shared";
import { LabelTip } from "./ui";

export type PerformanceMetric = { id: DtfMetric; label: string };

const rangeText: Record<DtfRange, string> = { "24H": "past 24 hours", "7D": "past 7 days", "30D": "past 30 days", ALL: "time since launch" };
/** Metrics read as a level (compare first and last) rather than as a signed change. */
const isLevel = (metric: DtfMetric) => metric === "tvl" || metric === "pps";

export function PerformanceCard({
  history,
  metrics,
  targetApr,
  defaultRange = "30D",
  footnote,
}: {
  history: DtfHistoryPoint[];
  metrics: PerformanceMetric[];
  /** Draws the target line on Return / Yield and APY. */
  targetApr?: number;
  defaultRange?: DtfRange;
  footnote?: string;
}) {
  const [metric, setMetric] = useState<DtfMetric>(metrics[0].id);
  const [range, setRange] = useState<DtfRange>(defaultRange);
  const [hover, setHover] = useState<SeriesPoint | null>(null);
  const label = metrics.find((m) => m.id === metric)?.label ?? "";
  const points = useMemo(() => dtfSeries(history, metric, range), [history, metric, range]);
  /** Ranges with at least two points for this metric; the rest show a flat placeholder. */
  const hasData = useMemo(() => new Map(DTF_RANGES.map((r) => [r, dtfSeries(history, metric, r).length > 1])), [history, metric]);
  const empty = !(points.length > 1);
  // A brand-new DTF opens on the longest range that already has history, not an empty one.
  const pickedRange = useRef(false);
  useEffect(() => {
    if (pickedRange.current) return;
    pickedRange.current = true;
    if (hasData.get(range)) return;
    const fallback = (["ALL", "30D", "7D", "24H"] as DtfRange[]).find((r) => hasData.get(r));
    if (fallback) setRange(fallback);
  }, [hasData, range]);
  // Flat line across the selected range so the chart keeps its shape while history builds up.
  const placeholder = useMemo(() => {
    const end = Date.now();
    const span = range === "24H" ? 86_400_000 : range === "7D" ? 7 * 86_400_000 : 30 * 86_400_000;
    return Array.from({ length: 24 }, (_, i) => ({ time: end - span + (span * i) / 23, value: 0 }));
  }, [range]);
  const last = points.at(-1);
  const first = points[0];
  const target = useMemo(() => {
    if (targetApr === undefined || points.length < 2 || isLevel(metric)) return undefined;
    const start = points[0];
    const end = points[points.length - 1];
    if (metric === "apy")
      return { points: [{ time: start.time, value: targetApr }, { time: end.time, value: targetApr }], label: `Target APR ${targetApr.toFixed(2)}%` };
    // Return earned growing exactly at the target APR over this range.
    const pace = (time: number) => (targetApr / 365) * ((time - start.time) / 86_400_000);
    return { points: points.map((p) => ({ time: p.time, value: pace(p.time) })), label: `Target pace ${signedPct(pace(end.time))}` };
  }, [points, metric, targetApr]);
  const shown = hover ?? last;
  // Hour labels for short ranges, and for young DTFs whose whole history is a few days.
  const intraday = range === "24H" || range === "7D" || (first && last ? last.time - first.time < 3 * 86_400_000 : false);
  const format = (value: number) =>
    metric === "tvl" ? formatUsdCompact(value) : metric === "pps" ? value.toFixed(4) : metric === "return" ? signedPct(value) : `${value.toFixed(2)}%`;
  const tone = isLevel(metric) ? (last && first && last.value < first.value ? "down" : "up") : (last?.value ?? 0) < 0 ? "down" : "up";
  const levelChange = isLevel(metric) && first && shown ? (shown.value / first.value - 1) * 100 : null;
  const when = hover
    ? new Date(hover.time).toLocaleString("en-US", { month: "short", day: "numeric", hour: intraday ? "numeric" : undefined, minute: range === "24H" ? "2-digit" : undefined })
    : metric === "apy" ? "trailing 7 days, annualised" : rangeText[range];

  return (
    <div className="dtfd-chart-card">
      <div className="dtfd-chart-top">
        <div className="segmented" role="group" aria-label="Chart metric">
          {metrics.map((tab) => (
            <button key={tab.id} className={metric === tab.id ? "active" : ""} aria-pressed={metric === tab.id} onClick={() => setMetric(tab.id)}>
              {tab.label}
            </button>
          ))}
        </div>
        <div className="segmented" role="group" aria-label="Time range">
          {DTF_RANGES.map((value) => (
            <button
              key={value}
              className={`${range === value ? "active" : ""} ${hasData.get(value) ? "" : "no-data"}`}
              aria-pressed={range === value}
              title={hasData.get(value) ? undefined : "Not enough history yet"}
              onClick={() => setRange(value)}
            >
              {value === "ALL" ? "All" : value}
            </button>
          ))}
        </div>
      </div>
      {!empty && shown ? (
        <>
          <div className="dtfd-chart-head" aria-live="polite">
            <span>{label}</span>
            <strong className={isLevel(metric) ? "" : shown.value < 0 ? "negative" : "positive"}>{format(shown.value)}</strong>
            <small>
              {levelChange !== null && <b className={levelChange < 0 ? "negative" : "positive"}>{signedPct(levelChange)} </b>}
              {when}
            </small>
          </div>
          <DtfChart
            points={points}
            tone={tone}
            format={format}
            intraday={intraday}
            label={`${label} over the ${rangeText[range]}`}
            target={target}
            targetTag={false}
            onHover={setHover}
          />
          {target && <TargetLegend metric={metric} tone={tone} shown={shown} target={target.points} format={format} />}
        </>
      ) : (
        <div className="dtfd-chart-placeholder">
          <DtfChart points={placeholder} tone="muted" format={format} intraday={false} label="No history for this range yet" onHover={setHover} />
          <div className="dtfd-chart-empty" role="status">
            <strong>Not enough history for {range === "ALL" ? "All" : range} yet</strong>
            {metric === "apy" && <span>APY needs 7 days of history.</span>}
          </div>
        </div>
      )}
      {footnote && <p className="dtfd-chart-note">{footnote}</p>}
    </div>
  );
}

/** Legend under the Return / APY chart: current vs target at the hovered (or latest) point. */
function TargetLegend({ metric, tone, shown, target, format }: { metric: DtfMetric; tone: "up" | "down"; shown: SeriesPoint; target: SeriesPoint[]; format: (value: number) => string }) {
  const goal = target.find((p) => p.time === shown.time)?.value ?? target.at(-1)?.value ?? 0;
  const diff = shown.value - goal;
  const name = metric === "apy" ? "Target APR" : "Target";
  return (
    <div className="dtfd-chart-legend" aria-label="Current compared with target">
      <span className={`dtfd-legend-item current ${tone}`}>
        <i aria-hidden="true" /> Current
      </span>
      <span className="dtfd-legend-item target">
        <i aria-hidden="true" />{" "}
        <LabelTip label={name}>
          {metric === "apy"
            ? "The manager's yearly target. Returns are not guaranteed."
            : "Return the DTF would have earned growing exactly at its target APR over this range. Returns are not guaranteed."}
        </LabelTip>
      </span>
      <span className={`dtfd-legend-diff ${diff < 0 ? "negative" : "positive"}`}>
        {Math.abs(diff) < 0.005 ? "On target" : `${diff > 0 ? "Ahead of" : "Behind"} target by ${Math.abs(diff).toFixed(2)} pts`}
      </span>
    </div>
  );
}
