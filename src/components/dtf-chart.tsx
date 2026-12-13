"use client";
import { useEffect, useRef } from "react";
import {
  AreaSeries,
  ColorType,
  CrosshairMode,
  LineSeries,
  LineStyle,
  createChart,
  createSeriesMarkers,
  type UTCTimestamp,
} from "lightweight-charts";
import type { SeriesPoint } from "@/domain/dtf";
import { useApp } from "./provider";
import { uiFontFamily } from "./fonts";

function alpha(color: string, amount: number) {
  const hex = color.match(/^#([0-9a-f]{6})$/i)?.[1];
  if (!hex) return color;
  const n = parseInt(hex, 16);
  return `rgba(${n >> 16}, ${(n >> 8) & 255}, ${n & 255}, ${amount})`;
}

/** Area chart for DTF history. Reports the hovered point so the page headline can follow it. */
export function DtfChart({
  points,
  tone,
  format,
  intraday,
  label,
  target,
  targetTag = true,
  onHover,
}: {
  points: SeriesPoint[];
  /** "muted": placeholder line shown when a range has no history yet; no axis or hover. */
  tone: "up" | "down" | "muted";
  format: (value: number) => string;
  intraday: boolean;
  label: string;
  /** Dashed reference line (e.g. target pace), labelled at its right end. */
  target?: { points: SeriesPoint[]; label: string };
  /** Label the target line at its right end. Off when a legend under the chart names it. */
  targetTag?: boolean;
  onHover: (point: SeriesPoint | null) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const tag = useRef<HTMLSpanElement>(null);
  const { theme } = useApp();
  const hover = useRef(onHover);
  const formatter = useRef(format);
  useEffect(() => {
    hover.current = onHover;
    formatter.current = format;
  });

  useEffect(() => {
    const el = container.current;
    if (!el || !points.length) return;
    const css = getComputedStyle(document.documentElement);
    const token = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;
    const muted = token("--text-muted", "#71717a");
    const placeholder = tone === "muted";
    const line = placeholder ? muted : tone === "up" ? token("--success", "#3dc486") : token("--danger", "#ff5f4f");
    const secondary = token("--text-secondary", "#a1a1aa");
    const border = token("--border", "#27272a");
    const chart = createChart(el, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: "transparent" },
        textColor: muted,
        fontFamily: uiFontFamily(),
        fontSize: 11,
        attributionLogo: false,
      },
      grid: { vertLines: { visible: false }, horzLines: { visible: false } },
      crosshair: {
        mode: placeholder ? CrosshairMode.Hidden : CrosshairMode.Magnet,
        vertLine: { color: muted, labelVisible: false, style: LineStyle.Dashed },
        horzLine: { visible: false, labelVisible: false },
      },
      rightPriceScale: { visible: !placeholder, borderVisible: false, scaleMargins: placeholder ? { top: 0.62, bottom: 0.2 } : { top: 0.14, bottom: 0.1 } },
      timeScale: { visible: !placeholder, borderVisible: true, borderColor: border, timeVisible: intraday, secondsVisible: false, fixLeftEdge: true, fixRightEdge: true },
      localization: { priceFormatter: (value: number) => formatter.current(value) },
      handleScroll: false,
      handleScale: false,
    });
    const series = chart.addSeries(AreaSeries, {
      lineColor: line,
      topColor: alpha(line, placeholder ? 0.05 : 0.26),
      bottomColor: alpha(line, placeholder ? 0 : 0.02),
      lineWidth: 2,
      priceLineVisible: false,
      lastValueVisible: false,
      crosshairMarkerRadius: 4,
      crosshairMarkerBorderColor: line,
      crosshairMarkerBackgroundColor: line,
    });
    const toData = (list: SeriesPoint[]) => list.map((p) => ({ time: Math.floor(p.time / 1000) as UTCTimestamp, value: p.value }));
    const data = toData(points);
    series.setData(data);
    const last = data[data.length - 1];
    if (!placeholder) createSeriesMarkers(series, [{ time: last.time, position: "atPriceMiddle", price: last.value, shape: "circle", color: line, size: 1 }]);

    // The solid baseline is the time axis border; the only other line is the dashed target.
    let reference: ReturnType<typeof chart.addSeries> | null = null;
    if (target?.points.length) {
      reference = chart.addSeries(LineSeries, {
        color: alpha(secondary, 0.75),
        lineWidth: 2,
        lineStyle: LineStyle.Dashed,
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerVisible: false,
      });
      reference.setData(toData(target.points));
    }
    chart.timeScale().fitContent();

    // Resizes schedule a frame; after cleanup the chart is gone, so ignore any frame still queued.
    let disposed = false;
    let pending = 0;
    const placeTag = () => {
      const node = tag.current;
      if (disposed || !node) return;
      const end = target?.points.at(-1);
      const y = end && reference ? reference.priceToCoordinate(end.value) : null;
      if (y === null || y === undefined) {
        node.style.display = "none";
        return;
      }
      node.style.display = "";
      node.style.top = `${y}px`;
      node.style.right = `${chart.priceScale("right").width() + 6}px`;
    };
    pending = requestAnimationFrame(placeTag);
    const resize = new ResizeObserver(() => {
      cancelAnimationFrame(pending);
      pending = requestAnimationFrame(placeTag);
    });
    resize.observe(el);
    chart.subscribeCrosshairMove((param) => {
      if (placeholder) return;
      const data = param.seriesData.get(series);
      hover.current(data && "value" in data && param.time ? { time: Number(param.time) * 1000, value: data.value } : null);
    });
    return () => {
      disposed = true;
      cancelAnimationFrame(pending);
      resize.disconnect();
      chart.remove();
    };
  }, [points, tone, intraday, theme, target]);

  return (
    <div className="dtfd-chart-wrap">
      <div ref={container} className="dtfd-chart-canvas" role="img" aria-label={target ? `${label}. ${target.label}` : label} />
      {target && targetTag && <span ref={tag} className="dtfd-chart-tag" aria-hidden="true">{target.label}</span>}
    </div>
  );
}
