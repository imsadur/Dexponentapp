"use client";
import { ArrowRight, X } from "@phosphor-icons/react";
import Link from "next/link";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { dtfStats, type PublicDtf } from "@/domain/dtf";
import { isManagedFarm, lpRow } from "@/domain/positions";
import { strategyHref } from "@/domain/routes";
import { HighRiskTag } from "./degen-risk";
import { TradeCard } from "./dtf-detail";
import { DtfLogo } from "./dtf-shared";
import { useApp } from "./provider";
import { NetworkIcon } from "./ui";
import { useDtfPortfolio } from "./use-dtf-portfolio";

/**
 * Explore → Deposit: a right-side panel with the same order pad as the DTF page, so a subscriber can
 * deposit without leaving the list. Every check (balance, minimum, KYC, fees, review) is the DTF page's.
 */
export function QuickDeposit({ dtf, onClose }: { dtf: PublicDtf; onClose: () => void }) {
  const app = useApp();
  const titleId = useId();
  const closeRef = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  const { portfolio, save, connected, loaded } = useDtfPortfolio();
  const [now, setNow] = useState(() => Date.now());
  const stats = useMemo(() => dtfStats(dtf, now), [dtf, now]);
  const managedIds = useMemo(() => new Set(app.myFarms.filter(isManagedFarm).map((f) => f.id)), [app.myFarms]);
  const lp = useMemo(() => lpRow(dtf, portfolio, now, managedIds), [dtf, portfolio, now, managedIds]);

  useEffect(() => {
    returnFocus.current = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      // A confirmation dialog inside the pad handles its own Escape first.
      if (event.key === "Escape" && !document.querySelector("dialog[open], [role='alertdialog']")) onClose();
    };
    window.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
      returnFocus.current?.focus?.();
    };
  }, [onClose]);

  return (
    <div className="side-layer qd-layer">
      <button className="side-backdrop" aria-label="Close deposit" tabIndex={-1} onClick={onClose} />
      <aside className="side-panel qd-panel" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <header className="side-panel-head qd-head">
          <div className="qd-title">
            <h2 id={titleId}>Deposit</h2>
            <p className="qd-into">
              <DtfLogo dtf={dtf} size="sm" />
              <span>into <strong>{dtf.name}</strong></span>
              <span className="dtf-ticker">${dtf.symbol}</span>
              <span className="qd-network" title={dtf.network}>
                <NetworkIcon network={dtf.network} size={14} />
                <span className="sr-only">on {dtf.network}</span>
              </span>
              {dtf.type === "DEGEN" && <HighRiskTag />}
            </p>
          </div>
          <button ref={closeRef} className="icon-button" aria-label="Close deposit" onClick={onClose}>
            <X size={18} />
          </button>
        </header>
        <div className="side-panel-body qd-body">
          <TradeCard
            dtf={dtf}
            nav={stats.nav}
            held={lp.value}
            initialMode="deposit"
            depositOnly
            connected={connected}
            loaded={loaded}
            portfolio={portfolio}
            save={save}
            onRecorded={() => setNow(Date.now())}
          />
          <Link className="qd-details" href={strategyHref(dtf.id)}>
            View DTF details <ArrowRight size={14} aria-hidden="true" />
          </Link>
        </div>
      </aside>
    </div>
  );
}
