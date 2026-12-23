"use client";
import { X } from "@phosphor-icons/react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { dtfStats, type PublicDtf } from "@/domain/dtf";
import { isManagedFarm, lpRow } from "@/domain/positions";
import { TradeCard } from "./dtf-detail";
import { useApp } from "./provider";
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
            <h2 id={titleId}>Deposit<span className="sr-only"> into {dtf.name}</span></h2>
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
        </div>
      </aside>
    </div>
  );
}
