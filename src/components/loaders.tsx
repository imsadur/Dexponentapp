"use client";
import { ArrowClockwise, WifiSlash } from "@phosphor-icons/react";
import Link from "next/link";
import { NotFoundView } from "./not-found-view";
import { ErrorReceipt, PipelineScene, errorReference } from "./status-scenes";
import { useEffect, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";

/* ------------------------------- Shimmer -------------------------------- */

/** A grey block with a moving highlight, standing in for content that is loading. */
export function Shimmer({ w = "100%", h = 12, r = 6, className = "" }: { w?: number | string; h?: number | string; r?: number; className?: string }) {
  const style: CSSProperties = { width: w, height: h, borderRadius: r };
  return <span className={`shimmer ${className}`} style={style} aria-hidden="true" />;
}

function SkeletonCard({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`sk-card ${className}`}>{children}</div>;
}

function SkeletonHeading({ action = true }: { action?: boolean }) {
  return (
    <div className="sk-heading">
      <div className="sk-stack">
        <Shimmer w={220} h={34} r={8} />
        <Shimmer w={320} h={13} />
      </div>
      {action && <Shimmer w={128} h={40} r={10} />}
    </div>
  );
}

function SkeletonMetrics({ count = 4 }: { count?: number }) {
  return (
    <SkeletonCard className="sk-metrics">
      {Array.from({ length: count }, (_, i) => (
        <div className="sk-stack" key={i}>
          <Shimmer w={84} h={10} />
          <Shimmer w={128} h={26} r={7} />
          <Shimmer w={150} h={10} />
        </div>
      ))}
    </SkeletonCard>
  );
}

function SkeletonTable({ rows = 5, columns = 6 }: { rows?: number; columns?: number }) {
  return (
    <SkeletonCard className="sk-table">
      <div className="sk-row sk-row-head">
        {Array.from({ length: columns }, (_, i) => (
          <Shimmer key={i} w={i === 0 ? 70 : 54} h={9} />
        ))}
      </div>
      {Array.from({ length: rows }, (_, r) => (
        <div className="sk-row" key={r}>
          <span className="sk-cell-main">
            <Shimmer w={36} h={36} r={10} />
            <span className="sk-stack">
              <Shimmer w={140} h={12} />
              <Shimmer w={90} h={10} />
            </span>
          </span>
          {Array.from({ length: columns - 1 }, (_, c) => (
            <Shimmer key={c} w={c % 2 ? 56 : 72} h={12} />
          ))}
        </div>
      ))}
    </SkeletonCard>
  );
}

function SkeletonChart() {
  return (
    <SkeletonCard className="sk-chart">
      <div className="sk-row-between">
        <div className="sk-stack">
          <Shimmer w={90} h={14} />
          <Shimmer w={150} h={28} r={7} />
        </div>
        <Shimmer w={120} h={30} r={8} />
      </div>
      <Shimmer h={220} r={10} />
    </SkeletonCard>
  );
}

/** Explore grid: cards shaped like DTF cards (logo, name, return, target, rows). */
export function DtfGridSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div className="dtf-grid sk-dtf-grid" aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <div className="sk-card sk-dtf-card" key={i}>
          <div className="sk-cell-main">
            <Shimmer w={40} h={40} r={12} />
            <span className="sk-stack sk-grow">
              <Shimmer w="70%" h={14} />
              <span className="sk-chips">
                <Shimmer w={52} h={18} r={6} />
                <Shimmer w={64} h={18} r={6} />
              </span>
            </span>
          </div>
          <div className="sk-row-between">
            <span className="sk-stack">
              <Shimmer w={50} h={10} />
              <Shimmer w={96} h={26} r={7} />
            </span>
            <span className="sk-stack">
              <Shimmer w={64} h={10} />
              <Shimmer w={70} h={26} r={7} />
            </span>
          </div>
          {[0, 1, 2].map((r) => (
            <div className="sk-row-between" key={r}>
              <Shimmer w={44} h={11} />
              <Shimmer w={60} h={11} />
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

/** Explore list: a table of DTF rows. */
export function DtfListSkeleton({ rows = 6 }: { rows?: number }) {
  return <SkeletonTable rows={rows} columns={7} />;
}

export type SkeletonVariant = "dashboard" | "table" | "cards" | "detail" | "form" | "trade" | "swap";

/** A page-shaped loading state: blank cards with shimmer, laid out like the page that's coming. */
export function PageSkeleton({ variant = "table", label = "Loading" }: { variant?: SkeletonVariant; label?: string }) {
  return (
    <div className={`page-skeleton sk-${variant}`} role="status" aria-busy="true" aria-label={label}>
      {variant === "dashboard" && (
        <>
          <SkeletonHeading />
          <SkeletonMetrics />
          <div className="sk-split">
            <SkeletonChart />
            <SkeletonCard className="sk-side">
              <Shimmer w={140} h={16} />
              <Shimmer w={150} h={150} r={999} className="sk-donut" />
              {[0, 1, 2].map((i) => (
                <div className="sk-row-between" key={i}>
                  <Shimmer w={80} h={11} />
                  <Shimmer w={40} h={11} />
                </div>
              ))}
            </SkeletonCard>
          </div>
          <SkeletonTable rows={3} columns={7} />
        </>
      )}
      {variant === "table" && (
        <>
          <SkeletonHeading />
          <div className="sk-toolbar">
            <Shimmer w={260} h={40} r={10} />
            <span className="sk-chips">
              {[64, 72, 58, 88].map((w, i) => (
                <Shimmer key={i} w={w} h={32} r={999} />
              ))}
            </span>
          </div>
          <SkeletonTable />
        </>
      )}
      {variant === "cards" && (
        <>
          <SkeletonHeading action={false} />
          <div className="sk-toolbar">
            <span className="sk-chips">
              {[48, 64, 56, 84].map((w, i) => (
                <Shimmer key={i} w={w} h={32} r={999} />
              ))}
            </span>
            <Shimmer w={300} h={40} r={10} />
          </div>
          <DtfGridSkeleton />
        </>
      )}
      {variant === "detail" && (
        <>
          <SkeletonCard className="sk-hero">
            <Shimmer w={64} h={64} r={16} />
            <div className="sk-stack sk-grow">
              <Shimmer w={260} h={28} r={8} />
              <Shimmer w={180} h={12} />
            </div>
            <Shimmer w={120} h={42} r={10} />
          </SkeletonCard>
          <div className="sk-tabs">
            {[70, 64, 90, 70, 84].map((w, i) => (
              <Shimmer key={i} w={w} h={14} />
            ))}
          </div>
          <SkeletonMetrics />
          <SkeletonChart />
        </>
      )}
      {variant === "form" && (
        <div className="sk-form">
          <div className="sk-stack sk-grow">
            <Shimmer w={90} h={11} />
            <Shimmer w={240} h={38} r={8} />
            <Shimmer w={340} h={13} />
            {[0, 1, 2].map((i) => (
              <SkeletonCard key={i} className="sk-field">
                <Shimmer w={120} h={13} />
                <Shimmer h={46} r={10} />
              </SkeletonCard>
            ))}
          </div>
          <SkeletonCard className="sk-side sk-preview">
            <Shimmer w={160} h={18} />
            <Shimmer w="90%" h={12} />
            <Shimmer w="70%" h={12} />
            <Shimmer h={90} r={10} />
          </SkeletonCard>
        </div>
      )}
      {variant === "trade" && (
        <div className="sk-trade">
          <SkeletonCard className="sk-trade-head">
            <Shimmer w={180} h={28} r={8} />
            {[0, 1, 2, 3].map((i) => (
              <span className="sk-stack" key={i}>
                <Shimmer w={60} h={9} />
                <Shimmer w={80} h={16} />
              </span>
            ))}
          </SkeletonCard>
          <SkeletonCard className="sk-trade-chart">
            <Shimmer h="100%" r={10} />
          </SkeletonCard>
          <SkeletonCard className="sk-trade-pad">
            <Shimmer h={34} r={8} />
            <Shimmer w="50%" h={14} />
            <Shimmer h={52} r={10} />
            <Shimmer h={8} r={999} />
            <span className="sk-row-between">
              <Shimmer w="48%" h={44} r={10} />
              <Shimmer w="48%" h={44} r={10} />
            </span>
            {[0, 1, 2, 3, 4].map((i) => (
              <span className="sk-row-between" key={i}>
                <Shimmer w={90} h={10} />
                <Shimmer w={60} h={10} />
              </span>
            ))}
          </SkeletonCard>
        </div>
      )}
      {variant === "swap" && (
        <div className="sk-swap">
          <Shimmer w={140} h={30} r={8} />
          <SkeletonCard className="sk-swap-card">
            <Shimmer w={180} h={34} r={999} />
            <Shimmer h={110} r={16} />
            <Shimmer h={110} r={16} />
            <Shimmer h={56} r={16} />
          </SkeletonCard>
        </div>
      )}
      <span className="sr-only">{label}…</span>
    </div>
  );
}

/* ----------------------------- Brand loader ----------------------------- */

/** Full-screen Dexponent loader for the first load of the app. */
export function BrandLoader({ label = "Loading Dexponent" }: { label?: string }) {
  return (
    <div className="brand-loader" role="status" aria-busy="true" aria-label={label}>
      <img src="/brand/dex-logo.svg" alt="" width={72} height={72} />
      <strong>Dexponent</strong>
      <span className="brand-loader-bar" aria-hidden="true">
        <i />
      </span>
      <span className="sr-only">{label}…</span>
    </div>
  );
}

/* ----------------------------- Status pages ----------------------------- */

export type StatusKind = "not-found" | "load-failed" | "error" | "offline";

const STATUS: Record<Exclude<StatusKind, "not-found">, { icon?: ReactNode; eyebrow: string; title: string; body: string; hint: string }> = {
  "load-failed": {
    eyebrow: "Data unavailable",
    title: "This page couldn't load its data",
    body: "Dexponent read the chain, but the data didn't make it to your screen. Your saved drafts and positions are safe in this browser.",
    hint: "This is usually brief. Try again in a moment, or reload the page.",
  },
  error: {
    eyebrow: "Unexpected error",
    title: "Something went wrong",
    body: "This page stopped before it could finish. It was a display problem only: nothing was signed, sent or saved.",
    hint: "Try again. If it keeps happening, send the error ID to support so we can trace it.",
  },
  offline: {
    icon: <WifiSlash size={26} />,
    eyebrow: "No connection",
    title: "You're offline",
    body: "There's no internet connection, so prices and DTF data can't update.",
    hint: "Check your Wi-Fi or network. We'll reconnect automatically when you're back online.",
  },
};

/** A full-page state for 404, failed loads, unexpected errors and no connection. */
export function StatusPage({
  kind,
  onRetry,
  homeHref = "/app/dashboard/",
  simulated = false,
  errorDigest,
}: {
  kind: StatusKind;
  onRetry?: () => void;
  homeHref?: string;
  simulated?: boolean;
  errorDigest?: string;
}) {
  // A simulated offline page (preview) shows the waiting state even when the browser is online.
  const online = useOnline() && !simulated;
  const [retrying, setRetrying] = useState(false);
  const [attempts, setAttempts] = useState(1);
  const [reference, setReference] = useState("");
  useEffect(() => setReference(errorReference(errorDigest)), [errorDigest]);
  if (kind === "not-found") return <NotFoundView inApp path={simulated ? "/this-page-does-not-exist/" : undefined} />;
  const s = STATUS[kind];
  const retry = onRetry ?? (() => window.location.reload());
  // Show the retry in progress briefly so a quick failure doesn't look like a dead button.
  const retryWithState = () => {
    setRetrying(true);
    setTimeout(() => {
      setRetrying(false);
      setAttempts((n) => n + 1);
      retry();
    }, 1200);
  };
  const scene = kind === "load-failed" || kind === "error";
  return (
    <section className={`status-page status-${kind} ${scene ? "has-scene" : ""}`} aria-labelledby="status-title">
      <img className="status-logo" src="/brand/dex-logo.svg" alt="Dexponent" width={40} height={40} />
      {kind === "load-failed" ? (
        <PipelineScene retrying={retrying} />
      ) : kind === "error" ? null : (
        <span className="status-icon" aria-hidden="true">
          {s.icon}
        </span>
      )}
      <span className="status-eyebrow">{s.eyebrow}</span>
      <h1 id="status-title">{s.title}</h1>
      <p>{s.body}</p>
      {kind === "error" && reference && <ErrorReceipt reference={reference} />}
      <p className="status-hint">{s.hint}</p>
      {kind === "offline" && (
        <span className={`status-pill ${online ? "on" : ""}`} role="status">
          <i aria-hidden="true" /> {online ? "Back online" : "Waiting for connection…"}
        </span>
      )}
      <div className="status-actions">
        <button type="button" className="button primary" onClick={kind === "load-failed" ? retryWithState : retry} disabled={retrying} aria-busy={retrying}>
          <ArrowClockwise size={15} className={retrying ? "status-spin" : ""} /> {retrying ? "Retrying…" : "Try again"}
        </button>
        <Link className="button" href={homeHref}>
          Go to Overview
        </Link>
        {kind === "error" && (
          <Link className="button ghost" href="/app/resources/">
            Contact support
          </Link>
        )}
      </div>
      {kind === "load-failed" && (
        <small className="status-meta" role="status">
          {retrying ? "Reconnecting to Dexponent…" : `Attempt ${attempts} · your drafts and positions are safe in this browser`}
        </small>
      )}
    </section>
  );
}

/* ------------------------------- Network -------------------------------- */

function subscribe(callback: () => void) {
  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);
  return () => {
    window.removeEventListener("online", callback);
    window.removeEventListener("offline", callback);
  };
}

/** Whether the browser reports a network connection. Assumes online during server rendering. */
export function useOnline() {
  return useSyncExternalStore(subscribe, () => navigator.onLine, () => true);
}

/** A thin banner while the connection is down, and a short "back online" note when it returns. */
export function OfflineBanner() {
  const online = useOnline();
  const [wasOffline, setWasOffline] = useState(false);
  const [showBack, setShowBack] = useState(false);
  useEffect(() => {
    if (!online) setWasOffline(true);
    else if (wasOffline) {
      setShowBack(true);
      const t = setTimeout(() => {
        setShowBack(false);
        setWasOffline(false);
      }, 3000);
      return () => clearTimeout(t);
    }
  }, [online, wasOffline]);
  if (online && !showBack) return null;
  return (
    <div className={`offline-banner ${online ? "back" : ""}`} role="status">
      {online ? (
        <>Back online. Data is updating again.</>
      ) : (
        <>
          <WifiSlash size={15} aria-hidden="true" /> You&apos;re offline. Showing what was last loaded; prices and DTF data won&apos;t update until you reconnect.
        </>
      )}
    </div>
  );
}

/* ---------------------------- Preview chips ----------------------------- */

export type PagePreview = "loading" | "brand" | StatusKind;
export const PAGE_PREVIEWS: { id: PagePreview | "live"; label: string }[] = [
  { id: "live", label: "Live page" },
  { id: "loading", label: "Loading (shimmer)" },
  { id: "brand", label: "Logo loader" },
  { id: "not-found", label: "404" },
  { id: "load-failed", label: "Unable to load" },
  { id: "error", label: "Something went wrong" },
  { id: "offline", label: "Offline" },
];
export const isPagePreview = (v: unknown): v is PagePreview => PAGE_PREVIEWS.some((p) => p.id === v && p.id !== "live");

/** Preview-only chips to see this page's loading, error and offline states. Shown with `?preview=`. */
export function PagePreviewBar({ current }: { current: PagePreview | "live" }) {
  // Keep the page's other parameters (like ?farm=) when switching states.
  const [base, setBase] = useState("");
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    params.delete("preview");
    setBase(params.toString());
  }, [current]);
  const hrefFor = (id: string) => {
    const params = new URLSearchParams(base);
    if (id !== "live") params.set("preview", id);
    const q = params.toString();
    return q ? `?${q}` : "?";
  };
  return (
    <nav className="access-preview-bar page-preview-bar" aria-label="Preview page states">
      <span className="access-preview-tag">Preview</span>
      <span className="access-preview-label">Simulate page state:</span>
      {PAGE_PREVIEWS.map((p) => (
        <a key={p.id} href={hrefFor(p.id)} aria-current={current === p.id ? "true" : undefined}>
          {p.label}
        </a>
      ))}
    </nav>
  );
}
