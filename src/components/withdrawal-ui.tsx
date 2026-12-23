"use client";
/**
 * Withdrawal requests UI:
 *  - LP: Standard / Instant choice on the withdraw pad, and request cards with cooldown progress
 *    (DTF position card and Positions › LP).
 *  - Manager: the request queue on Overview, with a confirm dialog to process one request, or
 *    several at once (select rows, then "Process selected": one payout transaction per DTF).
 * Everything here is preview data: no funds move.
 */
import Link from "next/link";
import { useEffect, useId, useMemo, useState, type ReactNode } from "react";
import { CheckCircle, Clock, Lightning, SpinnerGap, WarningCircle, XCircle } from "@phosphor-icons/react";
import { demoHash, dtfUtilization, type PublicDtf } from "@/domain/dtf";
import { formatCooldown, vaultFees } from "@/domain/fees";
import { formatDate, formatUsd } from "@/domain/format";
import {
  PENALTY_COPY,
  accruedFees,
  cooldownProgress,
  dueAtFor,
  feeSplit,
  formatTimeLeft,
  batchSummary,
  instantLiquidity,
  isClaimable,
  isOpenForLp,
  isProcessable,
  isProcessing,
  isUrgent,
  shortAddress,
  sortRequests,
  withdrawalQuote,
  type WithdrawalKind,
  type WithdrawalRequest,
} from "@/domain/withdrawals";
import { usdAsToken } from "./dtf-shared";
import { useApp } from "./provider";
import { LabelTip, Modal } from "./ui";
import { useDtfPortfolio } from "./use-dtf-portfolio";
import { useWithdrawals } from "./use-withdrawals";
import { restoreWithdrawal } from "@/domain/dtf-portfolio";

const DAY = 86_400_000;

/* ─────────────────────────────── LP: withdraw pad ─────────────────────────────── */

/** Standard vs Instant, shown under the amount on the withdraw pad. */
export function WithdrawOptions({
  kind,
  onChange,
  cooldownDays,
  instantFeePct,
  liquidity,
  amount,
  asset,
  disabled,
}: {
  kind: WithdrawalKind;
  onChange: (kind: WithdrawalKind) => void;
  cooldownDays: number | null;
  instantFeePct: number | null;
  liquidity: number;
  amount: number;
  asset: string;
  disabled?: boolean;
}) {
  const overLiquidity = Number.isFinite(amount) && amount > liquidity;
  const name = useId();
  const cooldown = cooldownDays === null ? null : formatCooldown(cooldownDays);
  const options: { value: WithdrawalKind; title: string; when: string; tip: ReactNode; cost: string; free: boolean }[] = [
    {
      value: "standard",
      title: "Standard",
      when: cooldown === null ? "After the cooldown" : `Within ${cooldown}`,
      tip: <>Cooldown period. Your funds arrive {cooldown === null ? "once it ends" : `within ${cooldown}`}, with no fee.</>,
      cost: "No fee",
      free: true,
    },
    {
      value: "instant",
      title: "Instant",
      when: "Now",
      tip: instantFeePct === null
        ? <>This DTF doesn&apos;t offer instant withdrawals.</>
        : <>Paid right away from the DTF&apos;s idle funds, minus the {instantFeePct}% instant fee.</>,
      cost: instantFeePct === null ? "Unavailable" : `${instantFeePct}% fee`,
      free: false,
    },
  ];
  return (
    <fieldset className="wd-options" disabled={disabled}>
      <legend>How do you want to receive your funds?</legend>
      <div className="wd-options-grid">
        {options.map((o) => {
          const on = kind === o.value;
          const unavailable = o.value === "instant" && instantFeePct === null;
          return (
            <label key={o.value} className={`wd-option ${on ? "selected" : ""} ${disabled || unavailable ? "disabled" : ""}`}>
              <input
                type="radio"
                className="sr-only"
                name={name}
                value={o.value}
                checked={on}
                disabled={disabled || unavailable}
                onChange={() => onChange(o.value)}
              />
              <span className="wd-option-top">
                <strong>{o.title}</strong>
                <span className={`wd-option-radio ${on ? "on" : ""}`} aria-hidden="true" />
              </span>
              <small className="wd-option-when">
                <LabelTip label={o.when}>{o.tip}</LabelTip>
              </small>
              <span className={`wd-option-fee ${o.free ? "free" : ""}`}>{o.cost}</span>
            </label>
          );
        })}
      </div>
      {kind === "instant" && (
        <p className={`wd-options-note ${overLiquidity ? "warn" : ""}`}>
          {overLiquidity
            ? <>Only {usdAsToken(liquidity, asset)} can be paid instantly right now. Lower the amount or choose Standard.</>
            : <>Paid now from the DTF&apos;s idle funds ({usdAsToken(liquidity, asset)} available).</>}
        </p>
      )}
    </fieldset>
  );
}

/* ─────────────────────────────── LP: request cards ─────────────────────────────── */

const kindLabel = (k: WithdrawalKind) => (k === "instant" ? "Instant" : "Standard");

function LpStatus({ request }: { request: WithdrawalRequest }) {
  if (isClaimable(request)) return <span className="wd-pill green"><CheckCircle size={11} aria-hidden="true" /> Ready to claim</span>;
  if (isProcessing(request)) return <span className="wd-pill green"><SpinnerGap size={11} aria-hidden="true" /> Processing</span>;
  if (request.status === "pending") return <span className="wd-pill amber"><Clock size={11} aria-hidden="true" /> In cooldown</span>;
  if (request.status === "cancelled") return <span className="wd-pill"><XCircle size={11} aria-hidden="true" /> Cancelled</span>;
  return <span className="wd-pill green"><CheckCircle size={11} aria-hidden="true" /> Claimed</span>;
}

/**
 * One withdrawal request as the LP sees it: amount, status, cooldown progress and the next step.
 * In cooldown it can be cancelled; once processed it's ready to claim; Claim stays disabled until then.
 */
export function LpWithdrawalItem({
  request: r,
  now,
  onCancel,
  onClaim,
  showDtf = false,
}: {
  request: WithdrawalRequest;
  now: number;
  onCancel?: (r: WithdrawalRequest) => void;
  onClaim?: (r: WithdrawalRequest[]) => void;
  showDtf?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const p = cooldownProgress(r, now);
  const processing = isProcessing(r);
  const ready = isClaimable(r);
  const run = (action: () => void) => {
    setBusy(true);
    try {
      action();
    } finally {
      setBusy(false);
    }
  };
  return (
    <li className={`wd-item ${ready ? "ready" : ""}`}>
      <div className="wd-item-head">
        <div>
          <strong>{usdAsToken(r.netUsd, r.asset)}</strong>
          {showDtf && <span className="wd-item-dtf">{r.dtfName}</span>}
        </div>
        <LpStatus request={r} />
      </div>
      <p className="wd-item-line">
        <span>Requested {formatDate(r.requestedAt)}</span>
        <span>{ready ? (r.kind === "instant" ? "Instant" : `Processed ${formatDate(r.settledAt ?? r.dueAt)}`) : `${formatTimeLeft(p.remainingMs)} left`}</span>
      </p>
      <div
        className="wd-progress"
        role="progressbar"
        aria-label="Cooldown progress"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={ready ? 100 : Math.round(p.pct)}
        aria-valuetext={ready ? "Ready to claim" : `Day ${p.day} of ${p.days}`}
      >
        <i style={{ width: `${ready ? 100 : Math.max(3, p.pct)}%` }} />
      </div>
      {!ready && (
        <p className="wd-item-line">
          <span>Day {p.day} of {p.days}</span>
          <span>Ready by {formatDate(r.dueAt)}</span>
        </p>
      )}
      <div className="wd-item-foot">
        <p className="wd-item-help">
          {ready ? "Your funds are ready to claim." : processing ? "Being processed. We'll notify you when it's ready to claim." : "We'll notify you when it's ready to claim."}
        </p>
        {ready || processing ? (
          onClaim && (
            <button type="button" className="button small primary wd-claim-btn" disabled={!ready || busy} onClick={() => run(() => onClaim([r]))}>
              Claim
            </button>
          )
        ) : (
          onCancel && (
            <button type="button" className="button small wd-cancel-btn" disabled={busy} onClick={() => run(() => onCancel(r))}>
              Cancel request
            </button>
          )
        )}
      </div>
    </li>
  );
}

/** Claims settled requests into the LP's wallet, with a success or error toast. */
export function useClaimWithdrawals(onDone?: () => void) {
  const app = useApp();
  const wd = useWithdrawals();
  return (requests: WithdrawalRequest[]) => {
    try {
      const paid = wd.claim(requests.map((r) => r.id));
      const total = paid.reduce((sum, r) => sum + r.netUsd, 0);
      onDone?.();
      app.notify({
        kind: "success",
        title: "Claimed",
        body: `${usdAsToken(total, paid[0].asset)} sent to your wallet · ${[...new Set(paid.map((r) => r.dtfName))].join(", ")}`,
      });
    } catch (error) {
      app.notify({ kind: "error", title: "Couldn't claim", body: error instanceof Error ? error.message : "Nothing was paid. Try again." });
    }
  };
}

/** Cancels a pending request and puts its shares back into the LP's position. */
export function useCancelWithdrawal(onDone?: () => void) {
  const app = useApp();
  const { portfolio, save } = useDtfPortfolio();
  const wd = useWithdrawals();
  return (request: WithdrawalRequest) => {
    try {
      save(restoreWithdrawal(portfolio, request));
      try {
        wd.cancel(request.id);
      } catch (error) {
        save(portfolio);
        throw error;
      }
      onDone?.();
      app.notify({ kind: "success", title: "Withdrawal request cancelled", body: `${formatUsd(request.grossUsd)} is back in your position · ${request.dtfName}` });
    } catch (error) {
      app.notify({ kind: "error", title: "Couldn't cancel the request", body: error instanceof Error ? error.message : "Nothing changed. Try again." });
    }
  };
}

/** Positions › LP: this wallet's withdrawals across every DTF (pending, plus the last 30 days). */
export function LpWithdrawalsPanel({ wallet, onChange }: { wallet: string; onChange?: () => void }) {
  const wd = useWithdrawals();
  const cancel = useCancelWithdrawal(onChange);
  const claim = useClaimWithdrawals(onChange);
  const mine = recentRequests(wd.requests.filter((r) => r.lp.toLowerCase() === wallet.toLowerCase()), wd.now, 30);
  return (
    <LpWithdrawalGroup requests={mine} now={wd.now} onCancel={cancel} onClaim={claim} showDtf limit={3} level="h2" className="wd-lp-panel" foot="Preview data · no funds move" />
  );
}

/**
 * An LP's withdrawal requests: a count badge and their total in the header, the first `limit`
 * as cards, and the full list in a dialog. Requests the LP cancelled are left out.
 */
export function LpWithdrawalGroup({
  requests,
  now,
  onCancel,
  onClaim,
  showDtf = false,
  limit,
  level = "h3",
  className = "",
  foot,
}: {
  requests: WithdrawalRequest[];
  now: number;
  onCancel?: (r: WithdrawalRequest) => void;
  onClaim?: (r: WithdrawalRequest[]) => void;
  showDtf?: boolean;
  limit: number;
  level?: "h2" | "h3";
  className?: string;
  foot?: string;
}) {
  const [all, setAll] = useState(false);
  const id = useId();
  // Requests that still need the LP: ready to claim first, then those in cooldown.
  // Claimed ones are in Transactions; cancelled ones went back into the position.
  const shown = [...requests.filter(isClaimable), ...requests.filter((r) => r.status === "pending")];
  if (!shown.length) return null;
  const readyCount = shown.filter(isClaimable).length;
  const waitingCount = shown.length - readyCount;
  const total = shown.reduce((sum, r) => sum + r.netUsd, 0);
  const Heading = level;
  return (
    <section className={`wd-lp-group ${className}`} aria-labelledby={id}>
      <div className="wd-lp-head">
        <Heading id={id}>
          Withdrawals <span className="muted">({shown.length})</span>
        </Heading>
        <span className="wd-lp-total">
          <small>Total</small> {formatUsd(total)}
        </span>
      </div>
      <ul className={`wd-list ${level === "h2" ? "wd-grid" : ""}`}>
        {shown.slice(0, limit).map((r) => (
          <LpWithdrawalItem key={r.id} request={r} now={now} onCancel={onCancel} onClaim={onClaim} showDtf={showDtf} />
        ))}
      </ul>
      {shown.length > limit && (
        <button type="button" className="text-link wd-lp-all" onClick={() => setAll(true)}>
          View all ({shown.length})
        </button>
      )}
      {foot && <p className="wd-foot">{foot}</p>}
      {all && (
        <Modal title={`Withdrawals (${shown.length})`} onClose={() => setAll(false)} className="wd-lp-dialog">
          <div className="wd-lp-dialog-total">
            <span>{[readyCount ? `${readyCount} ready to claim` : "", waitingCount ? `${waitingCount} in cooldown` : ""].filter(Boolean).join(" · ")}</span>
            <span className="wd-lp-dialog-sum">
              <small>Total</small>
              <strong>{formatUsd(total)}</strong>
            </span>
          </div>
          <ul className="wd-rows">
            {shown.map((r) => (
              <li key={r.id} className="wd-row">
                <span className="wd-row-main">
                  <strong>{usdAsToken(r.netUsd, r.asset)}</strong>
                  {showDtf && <span className="wd-item-dtf">{r.dtfName}</span>}
                  <small>Requested {formatDate(r.requestedAt)}</small>
                </span>
                <span className="wd-row-status">
                  <LpStatus request={r} />
                  <small>{isClaimable(r) ? "Ready now" : `Ready by ${formatDate(r.dueAt)}`}</small>
                </span>
                {isClaimable(r) || isProcessing(r) ? (
                  onClaim ? (
                    <button type="button" className="button small primary wd-claim-btn" disabled={!isClaimable(r)} onClick={() => onClaim([r])}>
                      Claim
                    </button>
                  ) : (
                    <span aria-hidden="true" />
                  )
                ) : onCancel ? (
                  <button type="button" className="button small wd-cancel-btn" onClick={() => onCancel(r)}>
                    Cancel
                  </button>
                ) : (
                  <span aria-hidden="true" />
                )}
              </li>
            ))}
          </ul>
        </Modal>
      )}
    </section>
  );
}

/** Pending requests plus recently settled ones, newest first. */
export function recentRequests(requests: WithdrawalRequest[], now: number, days: number) {
  return sortRequests(requests.filter((r) => isOpenForLp(r) || Date.parse(r.settledAt ?? r.requestedAt) > now - days * DAY));
}

/* ─────────────────────────────── Manager: Overview queue ─────────────────────────────── */

/** Preview requests on the manager's first live DTF, so the flow can be tried end to end. */
function sampleRequests(dtf: PublicDtf, now: number): WithdrawalRequest[] {
  const fees = vaultFees(dtf);
  const cooldown = fees.cooldownDays ?? 7;
  const make = (n: number, gross: number, kind: WithdrawalKind, requestedAgoDays: number, settled?: { by: "manager" | "protocol"; agoDays: number }, processingAgoMs?: number): WithdrawalRequest | null => {
    const quote = withdrawalQuote(gross, fees, kind);
    if (!quote) return null;
    const requestedAt = now - requestedAgoDays * DAY;
    return {
      id: `sample-${dtf.id}-${n}`,
      dtfId: dtf.id,
      dtfName: dtf.name,
      asset: dtf.baseAsset,
      lp: demoHash(`sample-lp-${dtf.id}-${n}`, 40),
      kind,
      status: settled ? "completed" : "pending",
      grossUsd: gross,
      feePct: quote.feePct,
      feeUsd: quote.feeUsd,
      netUsd: quote.netUsd,
      shares: null,
      nav: null,
      costOut: gross * 0.94,
      cooldownDays: cooldown,
      requestedAt: new Date(requestedAt).toISOString(),
      dueAt: kind === "instant" ? new Date(requestedAt).toISOString() : dueAtFor(requestedAt, cooldown),
      ...(settled ? { settledBy: settled.by, settledAt: new Date(now - settled.agoDays * DAY).toISOString(), credited: true } : {}),
      accrued: accruedFees(gross, gross * 0.94, 90, fees),
      ...(processingAgoMs !== undefined ? { processingAt: new Date(now - processingAgoMs).toISOString() } : {}),
      sample: true,
    };
  };
  return [
    make(1, 12_500, "standard", 2),
    make(2, 4_200, "standard", Math.max(0.2, cooldown - 0.6)),
    make(3, 8_000, "standard", cooldown + 3), // nobody processed it: completed by the protocol
    make(4, 2_000, "instant", 1, { by: "protocol", agoDays: 1 }),
    make(5, 6_300, "standard", 6, { by: "manager", agoDays: 4 }),
    make(6, 3_100, "standard", 3, undefined, 5_000), // payout submitted, confirming
    make(7, 1_850, "standard", 1),
    make(8, 9_400, "standard", 4),
  ].filter((r): r is WithdrawalRequest => r !== null);
}

function ManagerStatus({ request: r, now }: { request: WithdrawalRequest; now: number }) {
  if (isProcessing(r))
    return (
      <span className="wd-due">
        <span className="wd-pill green"><SpinnerGap size={11} className="spin" aria-hidden="true" /> Process in progress</span>
        <small>Payout submitted · awaiting confirmation</small>
      </span>
    );
  if (r.status === "pending") {
    const urgent = isUrgent(r, now);
    return (
      <span className={`wd-due ${urgent ? "urgent" : ""}`}>
        <strong>{urgent && <WarningCircle size={13} aria-hidden="true" />} Due in {formatTimeLeft(Date.parse(r.dueAt) - now)}</strong>
        <small>by {formatDate(r.dueAt)}</small>
      </span>
    );
  }
  if (r.status === "cancelled") return <span className="wd-pill">Cancelled by subscriber</span>;
  const split = feeSplit(r);
  const label = r.kind === "instant" ? "Instant · by Protocol" : r.settledBy === "protocol" ? "Liquidated by Protocol" : "Processed by you";
  const tone = r.kind === "instant" ? "" : r.settledBy === "protocol" ? "red" : "green";
  return (
    <span className="wd-due">
      <span className={`wd-pill ${tone}`}>{label}</span>
      <small>
        <LabelTip label={split.rule === "standard" ? "Usual fee terms" : `${formatUsd(split.protocolUsd)} to Dexponent`}>
          {split.rule === "penalty"
            ? `Penalty applied (estimated). Performance fee ${formatUsd(split.performanceUsd)} went to Dexponent. Management fee ${formatUsd(split.managementUsd)} was split 50/50: ${formatUsd(split.managerUsd)} to you, ${formatUsd(split.managementUsd - split.managerUsd)} to Dexponent.`
            : split.rule === "instant"
              ? `The subscriber chose Instant and paid a ${r.feePct}% total fee, so Dexponent settled it. Fees on this withdrawal (estimated: performance ${formatUsd(split.performanceUsd)}, management ${formatUsd(split.managementUsd)}) are split 50/50: ${formatUsd(split.managerUsd)} to you, ${formatUsd(split.protocolUsd)} to Dexponent.`
              : `You processed it on time, so your usual fees apply (estimated ${formatUsd(split.managerUsd)} on this withdrawal).`}
        </LabelTip>
      </small>
    </span>
  );
}

/** Confirm step for processing one request: what leaves the DTF, what the LP receives, liquidity and deadline. */
function ProcessDialog({ request: r, dtf, now, onClose, onProcess, onExpire }: { request: WithdrawalRequest; dtf?: PublicDtf; now: number; onClose: () => void; onProcess: () => Promise<void>; onExpire: () => void }) {
  const [busy, setBusy] = useState(false);
  const idle = dtf ? instantLiquidity(dtf.tvl, dtfUtilization(dtf)) : null;
  const toSell = idle === null ? null : Math.max(0, r.grossUsd - idle);
  const split = feeSplit({ ...r, settledBy: "protocol" });
  return (
    <Modal title="Process withdrawal" onClose={busy ? () => {} : onClose} className="wd-dialog">
      <p className="wd-dialog-lead">
        Send <strong>{usdAsToken(r.netUsd, r.asset)}</strong> to subscriber <span className="mono">{shortAddress(r.lp)}</span> from {r.dtfName}.
      </p>
      <dl className="wd-dialog-rows">
        <div><dt>Shares redeemed</dt><dd>{formatUsd(r.grossUsd)}</dd></div>
        <div><dt>Exit and protocol fees ({r.feePct}%)</dt><dd>−{formatUsd(r.feeUsd)}</dd></div>
        <div className="total"><dt>Subscriber receives</dt><dd>{usdAsToken(r.netUsd, r.asset)}</dd></div>
        <div>
          <dt>Liquidity</dt>
          <dd>
            {idle === null
              ? "—"
              : toSell === 0
                ? `Covered by idle funds (${formatUsd(idle)})`
                : `${formatUsd(toSell)} of holdings will be sold`}
          </dd>
        </div>
        <div><dt>Deadline</dt><dd>{formatDate(r.dueAt)} · {formatTimeLeft(Date.parse(r.dueAt) - now)} left</dd></div>
      </dl>
      <p className="wd-dialog-warn">
        <WarningCircle size={15} aria-hidden="true" />
        <span>
          If you miss the deadline, the protocol liquidates holdings to complete this request and you pay a penalty: about {formatUsd(split.protocolUsd)} (the performance fee on this
          withdrawal, plus half its management fee).
        </span>
      </p>
      <p className="wd-dialog-note">Preview: no funds move.{r.sample ? " This is a sample request." : ""}</p>
      <div className="modal-actions wd-dialog-actions">
        <button type="button" className="text-link" disabled={busy} onClick={onExpire} title="Preview only: shows what happens when the deadline passes">
          Preview a missed deadline
        </button>
        <span />
        <button type="button" className="button" disabled={busy} onClick={onClose}>Cancel</button>
        <button
          type="button"
          className="button primary"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await onProcess();
            } finally {
              setBusy(false);
            }
          }}
        >
          {busy ? <><SpinnerGap size={15} className="spin" /> Processing…</> : "Process withdrawal"}
        </button>
      </div>
    </Modal>
  );
}

/** Confirm step for paying several requests at once: totals, liquidity per DTF and one transaction per DTF. */
function BatchProcessDialog({ requests, byId, now, onClose, onProcess }: { requests: WithdrawalRequest[]; byId: Map<string, PublicDtf>; now: number; onClose: () => void; onProcess: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const info = useMemo(
    () => new Map([...byId.values()].map((d) => [d.id, { network: d.network, idleUsd: instantLiquidity(d.tvl, dtfUtilization(d)) }])),
    [byId],
  );
  const sum = batchSummary(requests, info);
  const multi = sum.lines.length > 1;
  const penalty = requests.reduce((s, r) => s + feeSplit({ ...r, settledBy: "protocol" }).protocolUsd, 0);
  return (
    <Modal title={`Process ${sum.count} withdrawal${sum.count === 1 ? "" : "s"}`} onClose={busy ? () => {} : onClose} className="wd-dialog wd-batch">
      <p className="wd-dialog-lead">
        Pay <strong>{sum.count} subscriber{sum.count === 1 ? "" : "s"}</strong> in one go: {sum.transactions === 1 ? "a single payout transaction" : `one payout transaction per DTF (${sum.transactions})`}.
      </p>
      <div className="wd-batch-list" role="region" aria-label="Requests in this batch" tabIndex={0}>
        <table>
          <thead>
            <tr>
              <th scope="col">Subscriber</th>
              {multi && <th scope="col">DTF</th>}
              <th scope="col">Due</th>
              <th scope="col" className="numeric">Receives</th>
            </tr>
          </thead>
          <tbody>
            {sortRequests(requests).map((r) => (
              <tr key={r.id} className={isUrgent(r, now) ? "urgent" : ""}>
                <td><span className="mono">{shortAddress(r.lp)}</span></td>
                {multi && <td>{r.dtfName}</td>}
                <td>{formatTimeLeft(Date.parse(r.dueAt) - now)}</td>
                <td className="numeric">{usdAsToken(r.netUsd, r.asset)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <dl className="wd-dialog-rows">
        <div><dt>Shares redeemed</dt><dd>{formatUsd(sum.grossUsd)}</dd></div>
        <div><dt>Exit and protocol fees</dt><dd>−{formatUsd(sum.feeUsd)}</dd></div>
        <div className="total"><dt>Subscribers receive in total</dt><dd>{formatUsd(sum.netUsd)}</dd></div>
        {sum.lines.map((l) => (
          <div key={l.dtfId}>
            <dt>{multi ? `Liquidity · ${l.dtfName}` : "Liquidity"}</dt>
            <dd>
              {l.toSellUsd === null || l.idleUsd === null
                ? "—"
                : l.toSellUsd === 0
                  ? `Covered by idle funds (${formatUsd(l.idleUsd)})`
                  : `${formatUsd(l.toSellUsd)} of holdings will be sold`}
            </dd>
          </div>
        ))}
        <div>
          <dt><LabelTip label="Network fee (estimated)">One transaction per DTF pays every selected request on it, so batching costs less gas than paying one by one. The network quotes the real fee when you confirm.</LabelTip></dt>
          <dd>~${sum.gasUsd.toFixed(2)} · {sum.transactions} transaction{sum.transactions === 1 ? "" : "s"}</dd>
        </div>
        {sum.earliestDueAt && <div><dt>Earliest deadline</dt><dd>{formatDate(sum.earliestDueAt)} · {formatTimeLeft(Date.parse(sum.earliestDueAt) - now)} left</dd></div>}
      </dl>
      <p className="wd-dialog-warn">
        <WarningCircle size={15} aria-hidden="true" />
        <span>Any request you leave past its deadline is liquidated by the protocol, and you pay a penalty. Missing all of these would cost about {formatUsd(penalty)}.</span>
      </p>
      <p className="wd-dialog-note">Preview: no funds move.{requests.some((r) => r.sample) ? " Includes sample requests." : ""}</p>
      <div className="modal-actions">
        <button type="button" className="button" disabled={busy} onClick={onClose}>Cancel</button>
        <button
          type="button"
          className="button primary"
          disabled={busy || !sum.count}
          onClick={async () => {
            setBusy(true);
            try {
              await onProcess();
            } finally {
              setBusy(false);
            }
          }}
        >
          {busy ? <><SpinnerGap size={15} className="spin" /> Processing…</> : `Process ${sum.count} withdrawal${sum.count === 1 ? "" : "s"}`}
        </button>
      </div>
    </Modal>
  );
}

type QueueFilter = "all" | "pending" | "processing" | "cancelled";

const QUEUE_FILTERS: { id: QueueFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "pending", label: "Pending" },
  { id: "processing", label: "Process in progress" },
  { id: "cancelled", label: "Cancelled" },
];

/** Open requests only: settled ones (processed, liquidated, instant) are history, shown in Transactions. */
function matchesFilter(r: WithdrawalRequest, filter: QueueFilter) {
  switch (filter) {
    case "all": return r.status === "pending" || r.status === "cancelled";
    case "pending": return r.status === "pending" && !r.processingAt;
    case "processing": return isProcessing(r);
    case "cancelled": return r.status === "cancelled";
  }
}

const isLiquidated = (r: WithdrawalRequest) => r.status === "completed" && r.kind === "standard" && r.settledBy === "protocol";

/** Requests on the given DTFs (seeding preview samples on the first one), pending first, plus the Process flow. */
function useManagerQueue(dtfs: PublicDtf[]) {
  const app = useApp();
  const wd = useWithdrawals();
  const [open, setOpen] = useState<string | null>(null);
  const [batch, setBatch] = useState<string[] | null>(null);
  const byId = useMemo(() => new Map(dtfs.map((d) => [d.id, d])), [dtfs]);
  const first = dtfs[0];

  // Sample requests, added once per DTF, so the queue can be tried in the preview.
  useEffect(() => {
    if (wd.ready && first) wd.seed(sampleRequests(first, Date.now()));
  }, [wd.ready, first, wd.seed]); // eslint-disable-line react-hooks/exhaustive-deps

  const mine = wd.requests.filter((r) => byId.has(r.dtfId));
  const pending = sortRequests(mine.filter((r) => r.status === "pending"));
  const rows = [...pending, ...sortRequests(mine.filter((r) => r.status === "cancelled"))];
  const liquidated = mine.filter(isLiquidated);
  const active = open ? mine.find((r) => r.id === open) : undefined;

  const dialog = active && active.status === "pending" && (
    <ProcessDialog
      request={active}
      dtf={byId.get(active.dtfId)}
      now={wd.now}
      onClose={() => setOpen(null)}
      onExpire={() => {
        wd.expire(active.id);
        setOpen(null);
        app.notify({ kind: "success", title: "Deadline passed (preview)", body: `The protocol liquidated holdings to complete the ${formatUsd(active.netUsd)} withdrawal, and the penalty was applied.` });
      }}
      onProcess={async () => {
        await new Promise((resolve) => window.setTimeout(resolve, 900));
        try {
          wd.startProcessing(active.id);
          setOpen(null);
          app.notify({ kind: "success", title: "Payout submitted", body: `${usdAsToken(active.netUsd, active.asset)} to ${shortAddress(active.lp)} · ${active.dtfName}. It moves to Transactions once confirmed.` });
        } catch (error) {
          app.notify({ kind: "error", title: "Couldn't process withdrawal", body: error instanceof Error ? error.message : "Nothing changed. Try again." });
        }
      }}
    />
  );
  const batchRequests = batch ? mine.filter((r) => batch.includes(r.id) && isProcessable(r)) : [];
  const batchDialog = batch && batchRequests.length > 0 && (
    <BatchProcessDialog
      requests={batchRequests}
      byId={byId}
      now={wd.now}
      onClose={() => setBatch(null)}
      onProcess={async () => {
        await new Promise((resolve) => window.setTimeout(resolve, 900));
        try {
          const { started, skipped } = wd.startProcessingMany(batchRequests.map((r) => r.id));
          const paid = batchRequests.filter((r) => started.includes(r.id));
          const total = paid.reduce((s, r) => s + r.netUsd, 0);
          setBatch(null);
          app.notify({
            kind: "success",
            title: `${paid.length} payout${paid.length === 1 ? "" : "s"} submitted`,
            body: `${formatUsd(total)} to ${paid.length} subscriber${paid.length === 1 ? "" : "s"}. They move to Transactions once confirmed.${skipped.length ? ` ${skipped.length} skipped: already settled, cancelled or processing.` : ""}`,
          });
        } catch (error) {
          app.notify({ kind: "error", title: "Couldn't process withdrawals", body: error instanceof Error ? error.message : "Nothing changed. Try again." });
        }
      }}
    />
  );
  return { now: wd.now, rows, pending, liquidated, process: setOpen, processMany: setBatch, dialog: <>{dialog}{batchDialog}</> };
}

/** Filter chips and the requests table (same structure as the Transactions table). */
function RequestsTable({ rows, now, showDtf, limit, filters = true, onProcess, onProcessMany }: { rows: WithdrawalRequest[]; now: number; showDtf: boolean; limit?: number; filters?: boolean; onProcess: (id: string) => void; onProcessMany: (ids: string[]) => void }) {
  const [filter, setFilter] = useState<QueueFilter>("all");
  const [picked, setPicked] = useState<Set<string>>(() => new Set());
  const filtered = rows.filter((r) => matchesFilter(r, filter));
  const visible = limit ? filtered.slice(0, limit) : filtered;
  const count = (f: QueueFilter) => rows.filter((r) => matchesFilter(r, f)).length;
  // Selection only ever holds requests that can still be paid (others drop out as they change).
  const processable = visible.filter(isProcessable);
  const selected = processable.filter((r) => picked.has(r.id));
  const allOn = processable.length > 0 && selected.length === processable.length;
  const selectedUsd = selected.reduce((s, r) => s + r.netUsd, 0);
  const toggle = (id: string) => setPicked((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const toggleAll = () => setPicked(allOn ? new Set() : new Set(processable.map((r) => r.id)));
  // "Process all" covers every pending request in the list, including rows a shortened list (Overview) hides;
  // the confirm dialog lists each one.
  const allProcessable = filtered.filter(isProcessable);
  const batchable = allProcessable.length > 1;
  return (
    <>
      {filters && (
        <div className="dtfw-filter wd-filter" role="group" aria-label="Request status">
          {QUEUE_FILTERS.map((f) => (
            <button key={f.id} type="button" aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}>
              {f.label}
              {f.id !== "all" && count(f.id) > 0 && <span className="wd-filter-count">{count(f.id)}</span>}
            </button>
          ))}
        </div>
      )}
      {batchable && (
        <div className={`wd-batchbar ${selected.length ? "on" : ""}`} role="region" aria-label="Batch processing">
          {selected.length ? (
            <span>
              <strong>{selected.length} selected</strong> · {formatUsd(selectedUsd)} to pay out
            </span>
          ) : (
            <span className="muted">Select requests to pay several at once, in one transaction per DTF.</span>
          )}
          <span className="wd-batchbar-actions">
            {selected.length > 0 && (
              <button type="button" className="text-link" onClick={() => setPicked(new Set())}>Clear</button>
            )}
            <button
              type="button"
              className={`button small ${selected.length ? "primary" : ""}`}
              onClick={() => onProcessMany((selected.length ? selected : allProcessable).map((r) => r.id))}
            >
              {selected.length ? `Process ${selected.length} selected` : `Process all ${allProcessable.length} pending`}
            </button>
          </span>
        </div>
      )}
      <div className="panel dtfw-table-wrap">
        <table className="dtfw-table wd-table">
          <thead>
            <tr>
              {batchable && (
                <th className="wd-check">
                  {processable.length > 0 && <input type="checkbox" aria-label={allOn ? "Clear selection" : `Select all ${processable.length} pending requests`} checked={allOn} ref={(el) => { if (el) el.indeterminate = selected.length > 0 && !allOn; }} onChange={toggleAll} />}
                </th>
              )}
              <th>Subscriber wallet</th>
              {showDtf && <th>DTF</th>}
              <th>Amount</th>
              <th>Type</th>
              <th>Requested</th>
              <th>Status</th>
              <th><span className="sr-only">Action</span></th>
            </tr>
          </thead>
          <tbody>
            {visible.map((r) => (
              <tr key={r.id} className={`${isUrgent(r, now) ? "urgent" : ""} ${picked.has(r.id) && isProcessable(r) ? "picked" : ""}`}>
                {batchable && (
                  <td className="wd-check">
                    {isProcessable(r) && (
                      <input type="checkbox" aria-label={`Select ${formatUsd(r.netUsd)} request from ${shortAddress(r.lp)}`} checked={picked.has(r.id)} onChange={() => toggle(r.id)} />
                    )}
                  </td>
                )}
                <td>
                  <span className="mono">{shortAddress(r.lp)}</span>
                  {r.sample && <span className="wd-pill tiny">Sample</span>}
                </td>
                {showDtf && <td>{r.dtfName}</td>}
                <td>
                  <span className="wd-cell wd-amount">
                    <strong>{formatUsd(r.grossUsd)}</strong>
                    <small>Subscriber receives {formatUsd(r.netUsd)}</small>
                  </span>
                </td>
                <td>
                  <span className="wd-pill">{r.kind === "instant" ? <Lightning size={11} aria-hidden="true" /> : <Clock size={11} aria-hidden="true" />} {kindLabel(r.kind)}</span>
                </td>
                <td><time dateTime={r.requestedAt}>{formatDate(r.requestedAt)}</time></td>
                <td><ManagerStatus request={r} now={now} /></td>
                <td className="wd-action">
                  {r.status === "pending" && !r.processingAt && (
                    <button type="button" className="button small primary" onClick={() => onProcess(r.id)}>
                      Process
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!visible.length && (
          <div className="dtfw-empty">
            {rows.length ? "No requests match this filter." : "No open withdrawal requests. New subscriber requests show up here; settled ones move to Transactions."}
          </div>
        )}
      </div>
    </>
  );
}

function QueueTitle({ count, id, page = false }: { count: number; id: string; page?: boolean }) {
  const Heading = page ? "h1" : "h2";
  return (
    <Heading id={id} className="wd-title">
      Withdrawal requests
      {count > 0 && <span className="muted">({count})</span>}
    </Heading>
  );
}

const OVERVIEW_LIMIT = 3;
export const WITHDRAWALS_HREF = "/app/withdrawals/";

/** Red count badge next to the "Liquidated by Protocol" label. */
function LiquidatedBadge({ count }: { count: number }) {
  return (
    <span className="wd-label-count" aria-label={`${count} liquidated`}>
      {count}
    </span>
  );
}

/**
 * The four withdrawal stats: what to pay out, idle liquidity, capital deployed and protocol liquidations.
 * Shared by Overview, the all-requests page and a DTF's Withdrawals tab; figures sum across `dtfs`.
 */
function WithdrawalStats({ dtfs, q }: { dtfs: PublicDtf[]; q: ReturnType<typeof useManagerQueue> }) {
  const single = dtfs.length === 1 ? dtfs[0] : null;
  const networks = [...new Set(dtfs.map((d) => d.network))];
  const pendingUsd = q.pending.reduce((s, r) => s + r.netUsd, 0);
  let idle = 0;
  let deployed = 0;
  let short = 0;
  for (const d of dtfs) {
    const free = instantLiquidity(d.tvl, dtfUtilization(d));
    const owed = q.pending.filter((r) => r.dtfId === d.id).reduce((s, r) => s + r.netUsd, 0);
    idle += free;
    deployed += Math.max(0, d.tvl - free);
    short += Math.max(0, owed - free);
  }
  const liquidated = q.liquidated;
  const penaltyUsd = liquidated.reduce((sum, r) => sum + feeSplit(r).protocolUsd, 0);
  const liquidatedUsd = liquidated.reduce((sum, r) => sum + r.grossUsd, 0);
  const where = single ? "this DTF" : "your live DTFs";
  return (
    <dl className="wd-summary four">
      <div>
        <dt><LabelTip label="Total to pay out">What subscribers receive for all pending requests on {where}, after fees.</LabelTip></dt>
        <dd>{formatUsd(pendingUsd)}</dd>
        <small>{q.pending.length} pending request{q.pending.length === 1 ? "" : "s"}</small>
      </div>
      <div className={short > 0 ? "urgent" : ""}>
        <dt>
          <LabelTip label={networks.length === 1 ? `Available on ${networks[0]}` : "Available to pay out"}>
            {single
              ? `Idle ${single.baseAsset} in the DTF contract on ${single.network}. You can pay out from this straight away.`
              : "Idle base asset across your DTF contracts. You can pay out from this straight away."}
          </LabelTip>
        </dt>
        <dd>{formatUsd(idle)}</dd>
        <small>{short > 0 ? `${formatUsd(short)} short of pending payouts` : "Covers all pending payouts"}</small>
      </div>
      <div>
        <dt><LabelTip label="Trade on Hyperliquid">Capital deployed in positions and holdings on Hyperliquid. Close or sell, then bridge back, to pay out more than what&apos;s available.</LabelTip></dt>
        <dd>{formatUsd(deployed)}</dd>
        <small>Deployed in the strategy</small>
      </div>
      <div className={liquidated.length ? "missed" : ""}>
        <dt>
          <LabelTip label="Liquidated by Protocol">Requests the protocol completed by liquidating holdings because they weren&apos;t processed before the cooldown ended. Each one cost you a penalty. The amount is the value of holdings sold to pay them.</LabelTip>
          <LiquidatedBadge count={liquidated.length} />
        </dt>
        <dd>{formatUsd(liquidatedUsd)}</dd>
        <small>{liquidated.length ? `${formatUsd(penaltyUsd)} penalty to Dexponent` : "No missed deadlines"}</small>
      </div>
    </dl>
  );
}

/**
 * Withdrawal requests across the manager's live DTFs.
 * Overview shows the newest few with a link out; the full page (`/app/withdrawals/`) lists them all.
 */
export function ManagerWithdrawals({ dtfs, full = false }: { dtfs: PublicDtf[]; full?: boolean }) {
  const q = useManagerQueue(dtfs);
  if (!dtfs.length) return null;
  return (
    <section className={`wd-manager${full ? " wd-full" : ""}`} aria-labelledby="wd-manager-title">
      <div className="wd-head">
        <div>
          <QueueTitle count={q.pending.length} id="wd-manager-title" page={full} />
          <p>
            Process Standard requests before their cooldown ends.{" "}
            <LabelTip label="What if I miss one?">{PENALTY_COPY}</LabelTip>
          </p>
        </div>
        {!full && q.rows.length > 0 && (
          <Link className="text-link" href={WITHDRAWALS_HREF}>
            View all ({q.rows.length})
          </Link>
        )}
      </div>
      <WithdrawalStats dtfs={dtfs} q={q} />
      <RequestsTable rows={q.rows} now={q.now} showDtf limit={full ? undefined : OVERVIEW_LIMIT} onProcess={q.process} onProcessMany={q.processMany} />
      <p className="wd-foot">Preview data · balances are simulated · fee split figures are estimates</p>
      {q.dialog}
    </section>
  );
}

/** DTF workspace › Overview: the first few requests on this DTF, with a link to the Withdrawals tab. */
export function DtfWithdrawalsPreview({ dtf, onViewAll }: { dtf: PublicDtf; onViewAll: () => void }) {
  const dtfs = useMemo(() => [dtf], [dtf]);
  const q = useManagerQueue(dtfs);
  if (!q.rows.length) return null;
  return (
    <section className="wd-manager wd-preview" aria-labelledby="wd-preview-title">
      <div className="wd-head">
        <div>
          <QueueTitle count={q.pending.length} id="wd-preview-title" />
          <p>
            Process Standard requests before their cooldown ends.{" "}
            <LabelTip label="What if I miss one?">{PENALTY_COPY}</LabelTip>
          </p>
        </div>
        <button type="button" className="text-link" onClick={onViewAll}>
          View all ({q.rows.length})
        </button>
      </div>
      <RequestsTable rows={q.rows} now={q.now} showDtf={false} limit={OVERVIEW_LIMIT} filters={false} onProcess={q.process} onProcessMany={q.processMany} />
      {q.dialog}
    </section>
  );
}

/** DTF workspace › Withdrawals: every LP request on this DTF, with the liquidity to pay them. */
export function DtfWithdrawals({ dtf }: { dtf: PublicDtf }) {
  const dtfs = useMemo(() => [dtf], [dtf]);
  const q = useManagerQueue(dtfs);
  return (
    <section className="wd-manager wd-dtf" aria-labelledby="wd-dtf-title">
      <div className="wd-head">
        <div>
          <QueueTitle count={q.pending.length} id="wd-dtf-title" />
          <p>
            Process Standard requests before their cooldown ends.{" "}
            <LabelTip label="What if I miss one?">{PENALTY_COPY}</LabelTip>
          </p>
        </div>
      </div>
      <WithdrawalStats dtfs={dtfs} q={q} />
      <RequestsTable rows={q.rows} now={q.now} showDtf={false} onProcess={q.process} onProcessMany={q.processMany} />
      <p className="wd-foot">Preview data · balances are simulated · fee split figures are estimates</p>
      {q.dialog}
    </section>
  );
}
