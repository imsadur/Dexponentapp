"use client";
import { ArrowLeft, Briefcase, Compass, Plus, Stack } from "@phosphor-icons/react";
import Link from "next/link";
import { useEffect, useRef, useState, type PointerEvent } from "react";

/**
 * 404 for Dexponent: the "0" is a DTF allocation ring with a slice missing, and a price line runs
 * off the edge of the chart behind it. Works full-screen (real 404) and inside the app (preview).
 */

const RING_R = 80;
const RING_C = 2 * Math.PI * RING_R;
// Index, Spot and Perpetual slices, then the missing slice where this page should have been.
const SLICES = [
  { share: 0.38, className: "nf-slice index" },
  { share: 0.27, className: "nf-slice spot" },
  { share: 0.23, className: "nf-slice perp" },
];
const GAP = 0.012;

/** Dashes (4 on, 6 off) that cover only `length` of the ring, then a gap for the rest of it. */
function missingDashes(length: number) {
  const dashes = Math.max(1, Math.floor(length / 10));
  return `${Array(dashes).fill("4 6").join(" ")} 0 ${RING_C}`;
}

/** A deterministic, gently rising price line that breaks off near the right edge. */
function chartPath(width = 1200, height = 320) {
  const points: [number, number][] = [];
  const steps = 46;
  for (let i = 0; i <= steps; i++) {
    const x = (i / steps) * width * 0.8;
    const trend = height * 0.78 - (i / steps) * height * 0.42;
    const wave = Math.sin(i * 0.9) * 16 + Math.sin(i * 0.37 + 1) * 22 + Math.cos(i * 1.7) * 7;
    points.push([x, trend + wave]);
  }
  const line = points.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
  const [lx, ly] = points[points.length - 1];
  return { line, end: { x: lx, y: ly }, off: `M${lx.toFixed(1)} ${ly.toFixed(1)} L${(width * 0.92).toFixed(1)} ${(ly - 70).toFixed(1)} L${width + 40} ${-40}` };
}
const CHART = chartPath();

export function NotFoundView({ inApp = false, path: forcedPath }: { inApp?: boolean; path?: string }) {
  const [path, setPath] = useState(forcedPath ?? "");
  const root = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!forcedPath) setPath(window.location.pathname);
  }, [forcedPath]);

  // Subtle parallax: the ring and chips lean toward the pointer.
  function onPointerMove(e: PointerEvent<HTMLElement>) {
    const el = root.current;
    if (!el || e.pointerType !== "mouse") return;
    const rect = el.getBoundingClientRect();
    el.style.setProperty("--px", ((e.clientX - rect.left) / rect.width - 0.5).toFixed(3));
    el.style.setProperty("--py", ((e.clientY - rect.top) / rect.height - 0.5).toFixed(3));
  }

  let offset = 0;
  return (
    <section ref={root} className={`nf ${inApp ? "nf-in-app" : "nf-full"}`} aria-labelledby="nf-title" onPointerMove={onPointerMove}>
      {!inApp && (
        <Link href="/" className="nf-brand" aria-label="Dexponent home">
          <img src="/brand/dex-logo.svg" alt="" width={28} height={28} />
          <span>Dexponent</span>
        </Link>
      )}

      <svg className="nf-chart" viewBox="0 0 1200 320" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <linearGradient id="nf-area" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--accent)" stopOpacity=".16" />
            <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path className="nf-chart-area" d={`${CHART.line} L${CHART.end.x} 320 L0 320 Z`} fill="url(#nf-area)" />
        <path className="nf-chart-line" d={CHART.line} pathLength={1} />
        <path className="nf-chart-off" d={CHART.off} />
        <circle className="nf-chart-dot" cx={CHART.end.x} cy={CHART.end.y} r="5" />
      </svg>

      <div className="nf-digits" aria-hidden="true">
        <span className="nf-four">4</span>
        <span className="nf-zero">
          <svg viewBox="0 0 200 200">
            <circle className="nf-track" cx="100" cy="100" r={RING_R} />
            <g className="nf-ring">
              {SLICES.map((s) => {
                const len = (s.share - GAP) * RING_C;
                const el = <circle key={s.className} className={s.className} cx="100" cy="100" r={RING_R} strokeDasharray={`${len} ${RING_C}`} strokeDashoffset={-offset * RING_C} />;
                offset += s.share;
                return el;
              })}
              <circle className="nf-slice missing" cx="100" cy="100" r={RING_R} strokeDasharray={missingDashes((1 - offset - GAP) * RING_C)} strokeDashoffset={-offset * RING_C} />
            </g>
          </svg>
          <img className="nf-mark" src="/brand/dexponent-mark.svg" alt="" />
        </span>
        <span className="nf-four">4</span>
        <span className="nf-chip nf-chip-a">
          <i>route</i> {path || "/"}
        </span>
        <span className="nf-chip nf-chip-b">
          <i>allocation</i> 12% unaccounted
        </span>
        <span className="nf-chip nf-chip-c">
          <i>status</i> 404 · not found
        </span>
      </div>

      <div className="nf-copy">
        <span className="nf-eyebrow">Error 404 · Route not found</span>
        <h1 id="nf-title">This page is off the chart</h1>
        <p>
          Nothing lives at <code>{path || "this address"}</code> on Dexponent. The link may be out of date, or the page has moved.
        </p>
        <div className="nf-actions">
          <Link className="button primary" href="/app/dashboard/">
            <ArrowLeft size={15} /> Back to Overview
          </Link>
          <Link className="button" href="/app/strategies/">
            <Compass size={15} /> Explore DTFs
          </Link>
        </div>
        <nav className="nf-links" aria-label="Popular pages">
          <Link href="/app/positions/">
            <Briefcase size={14} /> Positions
          </Link>
          <Link href="/app/farms/">
            <Stack size={14} /> My DTFs
          </Link>
          <Link href="/app/farms/new/">
            <Plus size={14} /> Create DTF
          </Link>
        </nav>
      </div>
    </section>
  );
}
