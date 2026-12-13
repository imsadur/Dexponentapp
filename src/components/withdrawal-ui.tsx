"use client";
/**
 * Withdrawal requests UI:
 *  - LP: Standard / Instant choice on the withdraw pad, and request cards with cooldown progress
 *    (DTF position card and Positions › LP).
 *  - Manager: the request queue on Overview, with a confirm dialog to process a request.
 * Everything here is preview data: no funds move.
 */
import { useEffect, useMemo, useState, type ReactNode } from "react";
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
  instantLiquidity,
  isUrgent,
  shortAddress,
  sortRequests,
  withdrawalQuote,
  type WithdrawalKind,
  type WithdrawalRequest,
} from "@/domain/withdrawals";
import { tokenAmount } from "./dtf-shared";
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
  const options: { value: WithdrawalKind; title: string; when: string; cost: string; icon: ReactNode }[] = [
    {
      value: "standard",
      title: "Standard",
      when: cooldownDays === null ? "After the cooldown" : `Within ${formatCooldown(cooldownDays)}`,
      cost: "No instant fee",
      icon: <Clock size={16} aria-hidden="true" />,
    },
    {
      value: "instant",
      title: "Instant",
      when: "Now",
      cost: instantFeePct === null ? "Instant fee unavailable" : `${instantFeePct}% instant fee`,
      icon: <Lightning size={16} aria-hidden="true" />,
    },
  ];
  return (
    <fieldset className="wd-options" disabled={disabled}>
      <legend>
        <LabelTip label="Withdrawal type">
          Standard is completed within the cooldown at no extra cost. Instant pays you now from the DTF&apos;s idle funds, for the instant withdrawal fee.
        </LabelTip>
      </legend>
      <div className="wd-options-grid" role="radiogroup" aria-label="Withdrawal type">
        {options.map((o) => {
          const on = kind === o.value;
          const unavailable = o.value === "instant" && instantFeePct === null;
          return (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={on}
              disabled={disabled || unavailable}
              className={`wd-option ${on ? "selected" : ""}`}
              onClick={() => onChange(o.value)}
            >
              <span className="wd-option-title">{o.icon} {o.title}</span>
              <strong>{o.when}</strong>
              <small>{o.cost}</small>
            </button>
          );
        })}
      </div>
      {kind === "instant" && (
        <p className={`wd-options-note ${overLiquidity ? "warn" : ""}`}>
          {overLiquidity
            ? <>Only {tokenAmount(liquidity, asset)} can be paid instantly right now. Lower the amount or choose Standard.</>
            : <>Paid now from the DTF&apos;s idle funds ({tokenAmount(liquidity, asset)} available).</>}
        </p>
      )}
    </fieldset>
  );
}

/* ─────────────────────────────── LP: request cards ─────────────────────────────── */

const kindLabel = (k: WithdrawalKind) => (k === "instant" ? "Instant" : "Standard");

function LpStatus({ request }: { request: WithdrawalRequest }) {
  if (request.status === "pending") return <span className="wd-pill amber"><Clock size={11} aria-hidden="true" /> In cooldown</span>;
  if (request.status === "cancelled") return <span className="wd-pill"><XCircle size={11} aria-hidden="true" /> Cancelled</span>;
  return <span className="wd-pill green"><CheckCircle size={11} aria-hidden="true" /> Completed</span>;
}

function settledLine(r: WithdrawalRequest) {
  const on = formatDate(r.settledAt ?? r.requestedAt);
  if (r.status === "cancelled") return `Cancelled on ${on}. The shares went back into your position.`;
  if (r.kind === "instant") return `Sent to your wallet on ${on}.`;
  if (r.settledBy === "protocol") return `The manager didn't process it in time, so Dexponent completed it on ${on}. Sent to your wallet.`;
  return `Processed by the manager and sent to your wallet on ${on}.`;
}

/** One withdrawal request as the LP sees it: amount, status, cooldown progress and what happens next. */
export function LpWithdrawalItem({ request: r, now, onCancel, showDtf = false }: { request: WithdrawalRequest; now: number; onCancel?: (r: WithdrawalRequest) => void; showDtf?: boolean }) {
  const [busy, setBusy] = useState(false);
  const p = cooldownProgress(r, now);
  return (
    <li className="wd-item">
      <div className="wd-item-head">
        <div>
          <strong>{tokenAmount(r.netUsd, r.asset)}</strong>
          <small>{showDtf ? `${r.dtfName} · ` : ""}{kindLabel(r.kind)} · requested {formatDate(r.requestedAt)}</small>
        </div>
        <LpStatus request={r} />
      </div>
      {r.status === "pending" ? (
        <>
          <div
            className="wd-progress"
            role="progressbar"
            aria-label="Cooldown progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(p.pct)}
            aria-valuetext={`Day ${p.day} of ${p.days}`}
          >
            <i style={{ width: `${Math.max(3, p.pct)}%` }} />
          </div>
          <p className="wd-item-line">
            <span>Day {p.day} of {p.days}</span>
            <span>Arrives by {formatDate(r.dueAt)} · {formatTimeLeft(p.remainingMs)} left</span>
          </p>
          <p className="wd-item-help">
            The manager processes your request during the cooldown. If they don&apos;t, Dexponent completes it automatically by {formatDate(r.dueAt)}.
          </p>
          {onCancel && (
            <button
              type="button"
              className="text-link wd-cancel"
              disabled={busy}
              onClick={() => {
                setBusy(true);
                try {
                  onCancel(r);
                } finally {
                  setBusy(false);
                }
              }}
            >
              Cancel request
            </button>
          )}
        </>
      ) : (
        <p className="wd-item-help">{settledLine(r)}</p>
      )}
    </li>
  );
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
  const mine = recentRequests(wd.requests.filter((r) => r.lp.toLowerCase() === wallet.toLowerCase()), wd.now, 30);
  if (!mine.length) return null;
  const pending = mine.filter((r) => r.status === "pending");
  return (
    <section className="wd-lp-panel" aria-labelledby="wd-lp-title">
      <div className="positions-table-head">
        <h2 id="wd-lp-title">
          Withdrawals <span className="muted">({pending.length} in cooldown)</span>
        </h2>
      </div>
      <ul className="wd-list wd-grid">
        {mine.map((r) => (
          <LpWithdrawalItem key={r.id} request={r} now={wd.now} onCancel={cancel} showDtf />
        ))}
      </ul>
      <p className="wd-foot">Preview data · no funds move</p>
    </section>
  );
}

/** Pending requests plus recently settled ones, newest first. */
export function recentRequests(requests: WithdrawalRequest[], now: number, days: number) {
  return sortRequests(requests.filter((r) => r.status === "pending" || Date.parse(r.settledAt ?? r.requestedAt) > now - days * DAY));
}

/* ─────────────────────────────── Manager: Overview queue ─────────────────────────────── */

/** Preview requests on the manager's first live DTF, so the flow can be tried end to end. */
function sampleRequests(dtf: PublicDtf, now: number): WithdrawalRequest[] {
  const fees = vaultFees(dtf);
  const cooldown = fees.cooldownDays ?? 7;
  const make = (n: number, gross: number, kind: WithdrawalKind, requestedAgoDays: number, settled?: { by: "manager" | "protocol"; agoDays: number }): WithdrawalRequest | null => {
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
      sample: true,
    };
  };
  return [
    make(1, 12_500, "standard", 2),
    make(2, 4_200, "standard", Math.max(0.2, cooldown - 0.6)),
    make(3, 8_000, "standard", cooldown + 3), // nobody processed it: completed by the protocol
    make(4, 2_000, "instant", 1, { by: "protocol", agoDays: 1 }),
    make(5, 6_300, "standard", 6, { by: "manager", agoDays: 4 }),
  ].filter((r): r is WithdrawalRequest => r !== null);
}

function ManagerStatus({ request: r, now }: { request: WithdrawalRequest; now: number }) {
  if (r.status === "pending") {
    const urgent = isUrgent(r, now);
    return (
      <span className={`wd-due ${urgent ? "urgent" : ""}`}>
        <strong>{urgent && <WarningCircle size={13} aria-hidden="true" />} Due in {formatTimeLeft(Date.parse(r.dueAt) - now)}</strong>
        <small>by {formatDate(r.dueAt)}</small>
      </span>
    );
  }
  if (r.status === "cancelled") return <span className="wd-pill">Cancelled by LP</span>;
  const split = feeSplit(r);
  const label = r.kind === "instant" ? "Instant · by Dexponent" : r.settledBy === "protocol" ? "Missed · by Dexponent" : "Processed by you";
  const tone = r.kind === "instant" ? "" : r.settledBy === "protocol" ? "red" : "green";
  return (
    <span className="wd-due">
      <span className={`wd-pill ${tone}`}>{label}</span>
      <small>
        <LabelTip label={split.rule === "standard" ? "Usual fee terms" : `${formatUsd(split.protocolUsd)} to Dexponent`}>
          {split.rule === "penalty"
            ? `Penalty applied (estimated). Performance fee ${formatUsd(split.performanceUsd)} went to Dexponent. Management fee ${formatUsd(split.managementUsd)} was split 50/50: ${formatUsd(split.managerUsd)} to you, ${formatUsd(split.managementUsd - split.managerUsd)} to Dexponent.`
            : split.rule === "instant"
              ? `The LP chose Instant and paid a ${r.feePct}% total fee, so Dexponent settled it. Fees on this withdrawal (estimated: performance ${formatUsd(split.performanceUsd)}, management ${formatUsd(split.managementUsd)}) are split 50/50: ${formatUsd(split.managerUsd)} to you, ${formatUsd(split.protocolUsd)} to Dexponent.`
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
        Send <strong>{tokenAmount(r.netUsd, r.asset)}</strong> to LP <span className="mono">{shortAddress(r.lp)}</span> from {r.dtfName}.
      </p>
      <dl className="wd-dialog-rows">
        <div><dt>Shares redeemed</dt><dd>{formatUsd(r.grossUsd)}</dd></div>
        <div><dt>Exit and protocol fees ({r.feePct}%)</dt><dd>−{formatUsd(r.feeUsd)}</dd></div>
        <div className="total"><dt>LP receives</dt><dd>{tokenAmount(r.netUsd, r.asset)}</dd></div>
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
          If you miss the deadline, Dexponent completes this request automatically and you pay a penalty: about {formatUsd(split.protocolUsd)} (the performance fee on this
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

/** Overview › Withdrawal requests: the manager's queue of LP withdrawals across their live DTFs. */
export function ManagerWithdrawals({ dtfs }: { dtfs: PublicDtf[] }) {
  const app = useApp();
  const wd = useWithdrawals();
  const [tab, setTab] = useState<"pending" | "history">("pending");
  const [open, setOpen] = useState<string | null>(null);
  const byId = useMemo(() => new Map(dtfs.map((d) => [d.id, d])), [dtfs]);
  const first = dtfs[0];

  // Sample requests on the first live DTF, added once, so the queue can be tried in the preview.
  useEffect(() => {
    if (wd.ready && first) wd.seed(sampleRequests(first, Date.now()));
  }, [wd.ready, first, wd.seed]); // eslint-disable-line react-hooks/exhaustive-deps

  const mine = wd.requests.filter((r) => byId.has(r.dtfId));
  const pending = sortRequests(mine.filter((r) => r.status === "pending"));
  const history = sortRequests(mine.filter((r) => r.status !== "pending"));
  const urgent = pending.filter((r) => isUrgent(r, wd.now)).length;
  const pendingUsd = pending.reduce((s, r) => s + r.netUsd, 0);
  const missed = history.filter((r) => r.kind === "standard" && r.settledBy === "protocol").length;
  const shown = tab === "pending" ? pending : history;
  const active = open ? mine.find((r) => r.id === open) : undefined;

  if (!dtfs.length) return null;
  return (
    <section className="panel wd-manager" aria-labelledby="wd-manager-title">
      <div className="panel-heading">
        <div>
          <h3 id="wd-manager-title">
            Withdrawal requests {pending.length > 0 && <span className="count-pill">{pending.length}</span>}
          </h3>
          <p>
            Process Standard requests before their cooldown ends.{" "}
            <LabelTip label="What if I miss one?">{PENALTY_COPY}</LabelTip>
          </p>
        </div>
        <div className="segmented" role="group" aria-label="Requests">
          <button className={tab === "pending" ? "active" : ""} aria-pressed={tab === "pending"} onClick={() => setTab("pending")}>
            Pending {pending.length > 0 && `(${pending.length})`}
          </button>
          <button className={tab === "history" ? "active" : ""} aria-pressed={tab === "history"} onClick={() => setTab("history")}>
            History
          </button>
        </div>
      </div>

      <dl className="wd-summary">
        <div><dt>To pay out</dt><dd>{formatUsd(pendingUsd)}</dd></div>
        <div className={urgent ? "urgent" : ""}><dt>Due within 24h</dt><dd>{urgent}</dd></div>
        <div className={missed ? "missed" : ""}>
          <dt><LabelTip label="Missed deadlines">Requests Dexponent completed because they weren&apos;t processed in time. Each one cost you a penalty.</LabelTip></dt>
          <dd>{missed}</dd>
        </div>
      </dl>

      {shown.length === 0 ? (
        <p className="wd-empty">
          {tab === "pending" ? "No pending requests. New LP withdrawal requests show up here." : "Processed, instant and cancelled requests show up here."}
        </p>
      ) : (
        <ul className="wd-rows" aria-label={tab === "pending" ? "Pending withdrawal requests" : "Withdrawal history"}>
          {shown.map((r) => (
            <li key={r.id} className={`wd-row ${isUrgent(r, wd.now) ? "urgent" : ""}`}>
              <div className="wd-cell wd-lp">
                <span className="mono">{shortAddress(r.lp)}</span>
                <small>{r.dtfName}{r.sample && <span className="wd-pill tiny">Sample</span>}</small>
              </div>
              <div className="wd-cell wd-amount">
                <strong>{formatUsd(r.grossUsd)}</strong>
                <small>LP receives {formatUsd(r.netUsd)}</small>
              </div>
              <div className="wd-cell wd-kind">
                <span className="wd-pill">{r.kind === "instant" ? <Lightning size={11} aria-hidden="true" /> : <Clock size={11} aria-hidden="true" />} {kindLabel(r.kind)}</span>
                <small>Requested {formatDate(r.requestedAt)}</small>
              </div>
              <div className="wd-cell wd-status">
                <ManagerStatus request={r} now={wd.now} />
              </div>
              <div className="wd-cell wd-action">
                {r.status === "pending" && (
                  <button type="button" className="button small primary" onClick={() => setOpen(r.id)}>
                    Process
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      <p className="wd-foot">Preview data · fee split figures are estimates</p>

      {active && active.status === "pending" && (
        <ProcessDialog
          request={active}
          dtf={byId.get(active.dtfId)}
          now={wd.now}
          onClose={() => setOpen(null)}
          onExpire={() => {
            wd.expire(active.id);
            setOpen(null);
            setTab("history");
            app.notify({ kind: "success", title: "Deadline passed (preview)", body: `Dexponent completed the ${formatUsd(active.netUsd)} withdrawal and the penalty was applied.` });
          }}
          onProcess={async () => {
            await new Promise((resolve) => window.setTimeout(resolve, 900));
            try {
              wd.complete(active.id, "manager");
              setOpen(null);
              app.notify({ kind: "success", title: "Withdrawal processed", body: `${tokenAmount(active.netUsd, active.asset)} sent to ${shortAddress(active.lp)} · ${active.dtfName}` });
            } catch (error) {
              app.notify({ kind: "error", title: "Couldn't process withdrawal", body: error instanceof Error ? error.message : "Nothing changed. Try again." });
            }
          }}
        />
      )}
    </section>
  );
}
