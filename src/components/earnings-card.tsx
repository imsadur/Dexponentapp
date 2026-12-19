"use client";
import { CaretRight } from "@phosphor-icons/react";
import Link from "next/link";
import { useMemo, useState } from "react";
import type { PublicDtf } from "@/domain/dtf";
import { feeEarnings, sumEarnings, withdrawalPenalties, type FeeEarnings } from "@/domain/fee-earnings";
import { formatUsd } from "@/domain/format";
import { LabelTip, Metric, Modal } from "./ui";
import { useWithdrawals } from "./use-withdrawals";

/** Where the card's title goes: the manager tab of My Positions. */
export const MANAGER_POSITIONS_HREF = "/app/positions/?view=manager";

export const EARNING_ROWS: { key: keyof Omit<FeeEarnings, "total" | "penalties">; label: string; tip: string }[] = [
  { key: "performance", label: "Performance", tip: "Your share of the performance fee on positive subscriber yield, after Dexponent's protocol split." },
  { key: "management", label: "Management", tip: "Annual fee on NAV, accrued every hour." },
  { key: "entry", label: "Entry", tip: "Charged on subscriber deposits." },
  { key: "exit", label: "Exit", tip: "Charged on subscriber withdrawals." },
];

/** Fee earnings for the given DTFs, less what went to Dexponent from settled withdrawal requests. */
export function useEarnings(dtfs: PublicDtf[], now: number) {
  const { requests } = useWithdrawals();
  return useMemo(() => {
    const penalties = withdrawalPenalties(requests, new Set(dtfs.map((d) => d.id)));
    return sumEarnings(dtfs.map((d) => feeEarnings(d, now)), penalties);
  }, [dtfs, now, requests]);
}

/**
 * Overview: compact green "Your earnings" card beside Key stats, styled like My Position on Explore.
 * Total fees earned, then each fee type. The title opens the manager tab of My Positions.
 */
export function EarningsSummaryCard({ earnings, scope }: { earnings: FeeEarnings; scope: string }) {
  const [open, setOpen] = useState(false);
  const usd = (n: number) => formatUsd(Math.round(n * 100) / 100);
  return (
    <section className="overview-metrics capital-metrics positions-metrics dtf-yours-card earnings-summary" aria-labelledby="earnings-summary-title">
      <h2 id="earnings-summary-title" className="dtf-card-heading">
        <Link className="dtf-yours-title-link" href={MANAGER_POSITIONS_HREF} aria-label="Your earnings. View manager positions">
          Your earnings
          <CaretRight size={14} weight="bold" aria-hidden="true" />
        </Link>
      </h2>
      <Metric
        label={
          <LabelTip label="Total fees">
            Performance, management, entry and exit fees {scope}, less anything paid to Dexponent on withdrawals. Estimated from simulated history; not yet claimed.
          </LabelTip>
        }
        value={usd(earnings.total)}
        caption={
          <>
            Since launch ·{" "}
            <button type="button" className="earnings-more" onClick={() => setOpen(true)} aria-haspopup="dialog">
              View more
            </button>
          </>
        }
      />
      {open && <EarningsDialog earnings={earnings} scope={scope} onClose={() => setOpen(false)} />}
    </section>
  );
}

/**
 * "Your earnings" breakdown: each fee type, anything paid to Dexponent, and the total. Opened from
 * "View more" on the Overview earnings card and on the Manager tab of My Positions.
 * `byDtfLink` adds a link to the per-DTF table (off when already on that page).
 */
export function EarningsDialog({ earnings, scope, onClose, byDtfLink = true }: { earnings: FeeEarnings; scope: string; onClose: () => void; byDtfLink?: boolean }) {
  const usd = (n: number) => formatUsd(Math.round(n * 100) / 100);
  return (
    <Modal title="Your earnings" onClose={onClose} className="earnings-modal">
      <p className="earnings-modal-lead">Fees {scope} since launch. Estimated from simulated history; not yet claimed.</p>
      <dl className="earnings-popup">
        {EARNING_ROWS.map((row) => (
          <div key={row.key}>
            <dt><LabelTip label={`${row.label} fee`}>{row.tip}</LabelTip></dt>
            <dd>{usd(earnings[row.key])}</dd>
          </div>
        ))}
        {earnings.penalties > 0 && (
          <div>
            <dt><LabelTip label="Paid to Dexponent">Your accrued fees that went to Dexponent: liquidated withdrawals and Instant withdrawals.</LabelTip></dt>
            <dd className="negative">−{usd(earnings.penalties)}</dd>
          </div>
        )}
        <div className="total">
          <dt>Total fees</dt>
          <dd>{usd(earnings.total)}</dd>
        </div>
      </dl>
      <div className="modal-actions">
        {byDtfLink && <Link className="button" href={MANAGER_POSITIONS_HREF}>View by DTF</Link>}
        <button type="button" className="button primary" onClick={onClose}>Done</button>
      </div>
    </Modal>
  );
}
