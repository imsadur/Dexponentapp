"use client";
import { ArrowRight, X } from "@phosphor-icons/react";
import Link from "next/link";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { dtfStats, type PublicDtf } from "@/domain/dtf";
import { formatCount, formatPct, formatUsdCompact } from "@/domain/format";
import { isManagedFarm, lpRow } from "@/domain/positions";
import { strategyHref } from "@/domain/routes";
import { DegenRiskAlert, HighRiskTag } from "./degen-risk";
import { TradeCard } from "./dtf-detail";
import { DtfLogo, typeLabel } from "./dtf-shared";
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
      <button className="side-backdrop" aria-label="Close quick deposit" tabIndex={-1} onClick={onClose} />
      <aside className="side-panel qd-panel" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <header className="side-panel-head qd-head">
          <div className="qd-id">
            <DtfLogo dtf={dtf} />
            <div>
              <h2 id={titleId}>{dtf.name}</h2>
              <p>
                <span className="dtf-ticker">${dtf.symbol}</span>
                <span className={`dtf-type ${dtf.type.toLowerCase()}`}>{typeLabel[dtf.type]}</span>
                {dtf.type === "DEGEN" && <HighRiskTag />}
                <span className="qd-network" title={dtf.network}>
                  <NetworkIcon network={dtf.network} size={14} />
                  <span className="sr-only">{dtf.network}</span>
                </span>
              </p>
            </div>
          </div>
          <button ref={closeRef} className="icon-button" aria-label="Close quick deposit" onClick={onClose}>
            <X size={18} />
          </button>
        </header>
        <div className="side-panel-body qd-body">
          <dl className="qd-stats">
            <div>
              <dt>NAV</dt>
              <dd>{formatUsdCompact(dtf.tvl)}</dd>
            </div>
            <div>
              <dt>Target APR</dt>
              <dd>{formatPct(dtf.targetApr)}</dd>
            </div>
            <div>
              <dt title="People who have put money into this DTF.">Subscribers</dt>
              <dd>{formatCount(dtf.lps)}</dd>
            </div>
          </dl>
          {dtf.type === "DEGEN" && <DegenRiskAlert variant="lp" />}
          <TradeCard
            dtf={dtf}
            nav={stats.nav}
            held={lp.value}
            initialMode="deposit"
            connected={connected}
            loaded={loaded}
            portfolio={portfolio}
            save={save}
            onRecorded={() => setNow(Date.now())}
          />
          <p className="qd-note">Target APR is the manager&apos;s goal, not a promise. Returns can be negative and you can lose money.</p>
        </div>
        <footer className="qd-foot">
          <Link className="button qd-details" href={strategyHref(dtf.id)}>
            View full details <ArrowRight size={15} aria-hidden="true" />
          </Link>
        </footer>
      </aside>
    </div>
  );
}
