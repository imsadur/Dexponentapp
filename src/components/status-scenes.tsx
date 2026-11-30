"use client";
import { Check, Copy, Cube, Database, Monitor, X } from "@phosphor-icons/react";
import { useEffect, useState } from "react";

/**
 * Illustrations for the "Unable to load" and "Something went wrong" pages, in Dexponent's language:
 * a data pipeline that breaks before your screen, and a reverted-transaction style error receipt.
 */

/* --------------------------- Unable to load ---------------------------- */

const STATIONS = [
  { id: "chain", label: "Chain", sub: "On-chain state", icon: <Cube size={20} /> },
  { id: "indexer", label: "Indexer", sub: "Reads DTF data", icon: <Database size={20} /> },
  { id: "dexponent", label: "Dexponent", sub: "Prepares the page", icon: <img src="/brand/dexponent-mark.svg" alt="" width={20} height={20} /> },
  { id: "screen", label: "Your screen", sub: "Waiting for data", icon: <Monitor size={20} /> },
];

/** Data flows Chain → Indexer → Dexponent, then stops before it reaches your screen. */
export function PipelineScene({ retrying }: { retrying: boolean }) {
  return (
    <div className={`pipe ${retrying ? "retrying" : ""}`} aria-hidden="true">
      {STATIONS.map((s, i) => (
        <div className="pipe-step" key={s.id}>
          {i > 0 && (
            <span className={`pipe-link ${i === STATIONS.length - 1 ? "broken" : ""}`}>
              <i />
              <i />
              <i />
              {i === STATIONS.length - 1 && (
                <b className="pipe-break">
                  <X size={11} weight="bold" />
                </b>
              )}
            </span>
          )}
          <span className={`pipe-node ${s.id}`}>
            {s.icon}
            {i < STATIONS.length - 1 ? (
              <em className="pipe-ok">
                <Check size={9} weight="bold" />
              </em>
            ) : (
              <em className="pipe-wait" />
            )}
          </span>
          <strong>{s.label}</strong>
          <small>{s.sub}</small>
        </div>
      ))}
    </div>
  );
}

/* ------------------------- Something went wrong ------------------------ */

const TRACE = ["Open page", "Load data", "Build view", "Show page"];
const FAILED_AT = 2;

/** A short reference to quote to support. Uses the framework's digest when there is one. */
export function errorReference(digest?: string) {
  const raw = (digest || `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`).replace(/[^a-z0-9]/gi, "").toUpperCase();
  return `DX-${raw.slice(-8).padStart(8, "0").replace(/(.{4})(.{4})/, "$1-$2")}`;
}

/** A transaction-receipt style card: what failed, where, when, and that nothing changed. */
export function ErrorReceipt({ reference }: { reference: string }) {
  const [path, setPath] = useState("");
  const [time, setTime] = useState("");
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    setPath(window.location.pathname);
    setTime(new Date().toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", second: "2-digit" }));
  }, []);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(reference);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* clipboard blocked: the reference stays visible to copy by hand */
    }
  };
  return (
    <div className="receipt">
      <div className="receipt-head">
        <span className="receipt-badge">
          <X size={12} weight="bold" /> Reverted
        </span>
        <span className="receipt-title">Page render</span>
      </div>
      <ol className="receipt-trace" aria-label="What happened">
        {TRACE.map((step, i) => (
          <li key={step} className={i < FAILED_AT ? "ok" : i === FAILED_AT ? "fail" : "skip"} style={{ animationDelay: `${0.25 + i * 0.35}s` }}>
            <span className="receipt-dot" aria-hidden="true">
              {i < FAILED_AT ? <Check size={10} weight="bold" /> : i === FAILED_AT ? <X size={10} weight="bold" /> : null}
            </span>
            <span>{step}</span>
            <small>{i < FAILED_AT ? "Done" : i === FAILED_AT ? "Failed" : "Skipped"}</small>
          </li>
        ))}
      </ol>
      <dl className="receipt-rows">
        <div>
          <dt>Error ID</dt>
          <dd>
            <code>{reference}</code>
            <button type="button" className="receipt-copy" onClick={copy} aria-label="Copy error ID">
              {copied ? <Check size={13} /> : <Copy size={13} />}
              {copied ? "Copied" : "Copy"}
            </button>
          </dd>
        </div>
        <div>
          <dt>Page</dt>
          <dd>
            <code>{path || "—"}</code>
          </dd>
        </div>
        <div>
          <dt>Time</dt>
          <dd>{time || "—"}</dd>
        </div>
        <div>
          <dt>Changes</dt>
          <dd className="receipt-safe">None. Nothing was sent or saved.</dd>
        </div>
      </dl>
    </div>
  );
}
