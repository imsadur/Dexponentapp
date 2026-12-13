"use client";
import { CaretRight } from "@phosphor-icons/react";
import Link from "next/link";
import { useMemo } from "react";
import type { PublicDtf } from "@/domain/dtf";
import { feeEarnings, sumEarnings, withdrawalPenalties, type FeeEarnings } from "@/domain/fee-earnings";
import { formatUsd } from "@/domain/format";
import { LabelTip } from "./ui";
import { useWithdrawals } from "./use-withdrawals";

/** Where the card's title goes: the manager tab of My Positions. */
export const MANAGER_POSITIONS_HREF = "/app/positions/?view=manager";

const ROWS: { key: keyof Omit<FeeEarnings, "total" | "penalties">; label: string; tip: string }[] = [
  { key: "performance", label: "Performance fee", tip: "Your share of the performance fee on positive LP yield, after Dexponent's protocol split." },
  { key: "management", label: "Management fee", tip: "Annual fee on NAV, accrued every hour." },
  { key: "entry", label: "Entry fee", tip: "Charged on LP deposits." },
  { key: "exit", label: "Exit fee", tip: "Charged on LP withdrawals." },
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
 * The green "Your earnings" card: total fees earned, then each fee type. Estimated from simulated history.
 * The title opens the manager tab of My Positions.
 */
export function EarningsCard({ earnings, scope }: { earnings: FeeEarnings; scope: string }) {
  const usd = (n: number) => formatUsd(Math.round(n * 100) / 100);
  return (
    <section className="earnings-card" aria-labelledby="earnings-title">
      <h2 id="earnings-title" className="earnings-heading">
        <Link className="dtf-yours-title-link" href={MANAGER_POSITIONS_HREF} aria-label="Your earnings. View manager positions">
          Your earnings
          <CaretRight size={14} weight="bold" aria-hidden="true" />
        </Link>
      </h2>
      <div className="earnings-total">
        <span>
          <LabelTip label="Total value">
            All fees you&apos;ve earned {scope}, less anything paid to Dexponent on withdrawals. Estimated from simulated history; not yet claimed.
          </LabelTip>
        </span>
        <strong>{usd(earnings.total)}</strong>
        <small>Estimated · since launch</small>
      </div>
      <dl className="earnings-breakdown">
        {ROWS.map((row) => (
          <div key={row.key}>
            <dt><LabelTip label={row.label}>{row.tip}</LabelTip></dt>
            <dd>{usd(earnings[row.key])}</dd>
          </div>
        ))}
        {earnings.penalties > 0 && (
          <div>
            <dt><LabelTip label="Paid to Dexponent">Your accrued fees that went to Dexponent: missed withdrawal deadlines and Instant withdrawals.</LabelTip></dt>
            <dd>−{usd(earnings.penalties)}</dd>
          </div>
        )}
      </dl>
    </section>
  );
}
