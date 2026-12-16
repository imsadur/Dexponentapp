"use client";
import { ArrowDown, CaretDown, CheckCircle, Info, Receipt, SealPercent, WarningCircle } from "@phosphor-icons/react";
import { useId, useMemo, useState } from "react";
import type { PublicDtf } from "@/domain/dtf";
import type { DtfPosition } from "@/domain/dtf-portfolio";
import {
  BREAKDOWN_LABEL,
  OFFER_STATUS_LABEL,
  dateShort,
  investmentBreakdown,
  lpCurrentRate,
  money,
  nextCheaperTier,
  offerStatus,
  pct2,
  pctQ,
  quarterEnd,
  quarterlyFee,
  rateForDeposit,
  scheduleForDtf,
  standardRateFor,
  tierLabel,
  type BreakdownKind,
  type FeeAgreement,
  type FeeOffer,
  type FeeSchedule,
} from "@/domain/fee-schedule";
import { PROTOCOL_CONFIG } from "@/domain/fees";
import { Modal } from "./ui";
import { useApp } from "./provider";
import { useFeeOffers } from "./use-fee-offers";

const protocolPct = () => PROTOCOL_CONFIG.protocolFeePct ?? 0;
const sameLp = (a?: string | null, b?: string | null) => !!a && !!b && a.toLowerCase() === b.toLowerCase();

/** An LP's agreement; positions from before agreements were stored get the standard rate for what they deposited. */
export function agreementOf(schedule: FeeSchedule, position: DtfPosition | undefined): FeeAgreement | undefined {
  if (!position) return undefined;
  if (position.fee) return position.fee;
  const std = standardRateFor(schedule, position.costBasis);
  return { managementFee: std.rate, performanceFee: schedule.performanceFee, tierIndex: std.tierIndex, agreedAt: position.valuedAt, history: [] };
}

/** Everything about the connected LP's fees on one DTF: agreement, offers and the rate in force now. */
export function useLpFees(dtf: PublicDtf, position: DtfPosition | undefined, wallet: string | null) {
  const { offers, now, update } = useFeeOffers();
  const schedule = useMemo(() => scheduleForDtf(dtf), [dtf]);
  const mine = useMemo(() => offers.filter((o) => o.dtfId === dtf.id && sameLp(o.lp, wallet)), [offers, dtf.id, wallet]);
  const agreement = agreementOf(schedule, position);
  const current = lpCurrentRate(agreement, mine, dtf.feeReduction ?? null, now);
  const pending = mine.find((o) => offerStatus(o, now) === "sent");
  return { schedule, agreement, current, offers: mine, pending, now, update };
}

/* ─────────────────────────── DTF page: Fees & charges ─────────────────────────── */

export function FeesAndCharges({ dtf }: { dtf: PublicDtf }) {
  const s = scheduleForDtf(dtf);
  const protocol = protocolPct();
  const tiered = s.tiers.length > 0;
  const rates = s.tiers.map((t) => t.rate);
  const perfRule = [
    "Only on profits above your previous peak (high-water mark)",
    s.hurdleRate !== null ? `and above a ${pct2(s.hurdleRate)} yearly hurdle${s.catchUp ? ", with catch-up" : ""}` : null,
  ]
    .filter(Boolean)
    .join(" ");
  const rows: { name: string; rate: string; how: string; quarter: string }[] = [
    {
      name: "Management fee",
      rate: tiered ? `${pct2(Math.min(...rates))} – ${pct2(Math.max(...rates))} per year` : `${pct2(s.managementFee)} per year`,
      how: tiered ? "Set by your deposit size (see tiers). Accrues daily, collected each quarter." : "Accrues daily on your position, collected each quarter.",
      quarter: tiered ? `${pctQ(Math.min(...rates))} – ${pctQ(Math.max(...rates))} / quarter` : `${pctQ(s.managementFee)} / quarter`,
    },
    { name: "Performance fee", rate: `${pct2(s.performanceFee)} of profits`, how: `${perfRule}. Calculated ${s.perfFrequency === "On withdrawal" ? "when you withdraw" : s.perfFrequency.toLowerCase()}.`, quarter: "Only on profits" },
    ...(s.entryFee > 0 ? [{ name: "Entry fee", rate: pct2(s.entryFee), how: "Taken from each deposit.", quarter: "One-time" }] : []),
    ...(s.exitFee > 0 ? [{ name: "Exit fee", rate: pct2(s.exitFee), how: "Taken from each withdrawal.", quarter: "One-time" }] : []),
    ...(s.earlyWithdrawalFee > 0 && s.minHoldDays > 0
      ? [{ name: "Early withdrawal fee", rate: pct2(s.earlyWithdrawalFee), how: `Only if you withdraw within ${s.minHoldDays} days of depositing.`, quarter: "Conditional" }]
      : []),
    ...(s.instantFee > 0 ? [{ name: "Instant withdrawal fee", rate: pct2(s.instantFee), how: "Only if you choose an Instant withdrawal.", quarter: "Conditional" }] : []),
    ...(protocol > 0 ? [{ name: "Protocol fee", rate: pct2(protocol), how: "Dexponent's fee on each deposit and withdrawal.", quarter: "One-time" }] : []),
  ];
  const example = 25_000;
  const exampleRate = standardRateFor(s, example).rate;
  return (
    <section className="dtfd-section" id="dtf-fees" aria-labelledby="dtf-fees-title">
      <div className="dtfd-section-head"><h2 id="dtf-fees-title">Fees &amp; charges</h2></div>
      <div className="fx-card">
        <table className="fx-table">
          <thead>
            <tr>
              <th scope="col">Fee</th>
              <th scope="col">Rate</th>
              <th scope="col" className="fx-how">How it&apos;s charged</th>
              <th scope="col">Per quarter</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.name}>
                <th scope="row">{r.name}</th>
                <td>{r.rate}</td>
                <td className="fx-how">{r.how}</td>
                <td>{r.quarter}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {tiered && (
          <div className="fx-tiers">
            <h3>Management fee by deposit</h3>
            <ul>
              {s.tiers.map((t) => (
                <li key={t.min}>
                  <span>{tierLabel(t)}</span>
                  <strong>{pct2(t.rate)} / yr</strong>
                  <small>{pctQ(t.rate)} / quarter</small>
                </li>
              ))}
            </ul>
          </div>
        )}
        {!(s.entryFee > 0 || s.exitFee > 0) && <p className="fx-foot">No entry or exit fee.</p>}
        <details className="fx-how-calc">
          <summary>
            How are these fees calculated? <CaretDown size={13} aria-hidden="true" />
          </summary>
          <div>
            <p>
              <strong>Management fee.</strong> Set as a yearly rate and collected every quarter (31 Mar, 30 Jun, 30 Sep, 31 Dec). Each quarter&apos;s fee is your position&apos;s
              value × yearly rate ÷ 4. For example, {money(example).replace(".00", "")} at {pct2(exampleRate)} a year is about {money(quarterlyFee(example, exampleRate))} a quarter.
              If you join or leave mid-quarter, you pay only for the days you were invested.
            </p>
            <p>
              <strong>Performance fee.</strong> A share of profits, charged only when your position is above its previous peak, so you never pay twice on the same gains
              {s.hurdleRate !== null ? `, and only on returns above ${pct2(s.hurdleRate)} a year` : ""}.
            </p>
            <p>
              <strong>Your rate is kept.</strong> The fee you agree to when you deposit stays yours. If the manager raises fees later, it applies only to new investors unless you accept it.
              Fees already charged are never recalculated.
            </p>
            <p className="fx-muted">Amounts shown are estimates. The real fee depends on your position&apos;s value when it&apos;s collected.</p>
          </div>
        </details>
      </div>
    </section>
  );
}

/* ─────────────────────────── deposit pad ─────────────────────────── */

/** "Your applicable management fee" under the deposit amount, with the next cheaper tier when there is one. */
export function ApplicableFeeRows({ dtf, amount, position, currentRate }: { dtf: PublicDtf; amount: number; position?: DtfPosition; currentRate: number | null }) {
  const s = scheduleForDtf(dtf);
  const total = (position?.costBasis ?? 0) + Math.max(0, amount);
  const applicable = rateForDeposit(s, total, currentRate);
  const next = s.tiers.length ? nextCheaperTier(s.tiers, total) : null;
  const show = amount > 0;
  const lowerTier = applicable.source === "tier" && applicable.tierIndex > 0 && s.tiers[0] && applicable.rate < s.tiers[0].rate;
  return (
    <>
      <div className="fx-pad-row">
        <dt>Your management fee</dt>
        <dd aria-live="polite">{pct2(applicable.rate)} per year</dd>
      </div>
      <div className="fx-pad-row">
        <dt>Estimated quarterly fee</dt>
        <dd>{show ? money(quarterlyFee(total, applicable.rate)) : "—"}</dd>
      </div>
      {show && (lowerTier || applicable.source === "custom" || next) && (
        <div className="fx-pad-hint">
          {applicable.source === "custom" ? (
            <><SealPercent size={13} aria-hidden="true" /> Your agreed rate applies to this deposit.</>
          ) : lowerTier ? (
            <><CheckCircle size={13} weight="fill" aria-hidden="true" /> Your deposit qualifies for a lower management fee.</>
          ) : next ? (
            <><Info size={13} aria-hidden="true" /> Deposit {money(next.needed).replace(".00", "")} more to pay {pct2(next.tier.rate)} a year.</>
          ) : null}
        </div>
      )}
    </>
  );
}

/* ─────────────────────────── order preview ─────────────────────────── */

const ORDER: BreakdownKind[] = ["now", "accrued", "withdrawal", "conditional"];

export function InvestmentReviewDialog({
  dtf,
  amount,
  rate,
  assetAmount,
  onConfirm,
  onClose,
}: {
  dtf: PublicDtf;
  /** USD. */
  amount: number;
  rate: number;
  /** The amount in the deposit token, as typed. */
  assetAmount: string;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const [ack, setAck] = useState(false);
  const ackId = useId();
  const s = scheduleForDtf(dtf);
  const b = investmentBreakdown(s, amount, protocolPct(), rate);
  return (
    <Modal title="Review your investment" onClose={onClose} className="fx-review">
      <p className="fx-review-sub">Here&apos;s what you&apos;ll pay for this investment in <strong>{dtf.name}</strong>.</p>
      <section aria-labelledby="fx-summary">
        <h3 id="fx-summary" className="fx-review-h">Investment breakdown</h3>
        <dl className="fx-summary">
          <div><dt>You deposit</dt><dd>{assetAmount}</dd></div>
          <div><dt>Paid now</dt><dd>−{money(b.paidNow)}</dd></div>
          <div className="fx-summary-total"><dt>Invested in the DTF</dt><dd>{money(b.invested)}</dd></div>
          <div><dt>Your management fee</dt><dd>{pct2(rate)} per year · {pctQ(rate)} per quarter</dd></div>
          <div><dt>Estimated quarterly fee</dt><dd>{money(b.fullQuarter)}</dd></div>
          <div><dt>First collection</dt><dd>{dateShort(b.collectAt)} · ≈ {money(b.firstQuarter)} for {b.days} days</dd></div>
        </dl>
        <p className="fx-note"><ArrowDown size={12} aria-hidden="true" /> The quarterly fee isn&apos;t taken from your deposit. It accrues on your position and is collected at quarter end.</p>
      </section>
      <div className="fx-groups">
        {ORDER.map((kind) => {
          const rows = b.rows.filter((r) => r.kind === kind);
          if (!rows.length) return null;
          return (
            <section key={kind} className="fx-group" aria-label={BREAKDOWN_LABEL[kind]}>
              <h4>{BREAKDOWN_LABEL[kind]}</h4>
              {rows.map((r) => (
                <div key={r.label} className="fx-line">
                  <span className="fx-line-name">
                    {r.label} <small>{r.rate}</small>
                  </span>
                  <span className="fx-line-amt">{r.amount}</span>
                  <small className="fx-line-note">{r.note}</small>
                </div>
              ))}
            </section>
          );
        })}
      </div>
      <details className="fx-how-calc">
        <summary>
          How fees work <CaretDown size={13} aria-hidden="true" />
        </summary>
        <div>
          <p>Paid now comes out of this deposit. The management fee is a yearly rate, collected quarterly from your position: value × yearly rate ÷ 4, prorated for part quarters.</p>
          <p>The performance fee applies only to profits above your previous peak. Withdrawal fees apply when you withdraw. Estimates use today&apos;s value; real amounts follow your position.</p>
          <p>Your rate is locked in for this deposit. A later fee increase only applies to you if you accept it.</p>
        </div>
      </details>
      <label className="fx-ack" htmlFor={ackId}>
        <input id={ackId} type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} />
        <span>I&apos;ve reviewed the fees and understand how they are charged.</span>
      </label>
      <div className="modal-actions">
        <button type="button" className="button" onClick={onClose}>
          Back to strategy
        </button>
        <button type="button" className="button primary" disabled={!ack} onClick={onConfirm}>
          Confirm and subscribe
        </button>
      </div>
    </Modal>
  );
}

/* ─────────────────────────── position: fee details ─────────────────────────── */

export function PositionFeeDetails({ dtf, position, wallet, value, deposited, pnl, firstDepositAt }: {
  dtf: PublicDtf;
  position: DtfPosition | undefined;
  wallet: string | null;
  value: number | null;
  deposited: number;
  pnl: number;
  firstDepositAt: string | null;
}) {
  const app = useApp();
  const { schedule, agreement, current, offers, pending, now, update } = useLpFees(dtf, position, wallet);
  const [open, setOpen] = useState(false);
  if (!agreement || current.rate === null) return null;
  const original = agreement.history?.[0]?.from ?? agreement.managementFee;
  const rate = current.rate;
  const v = value ?? position?.costBasis ?? 0;
  const days = firstDepositAt ? Math.max(0, (now - Date.parse(firstDepositAt)) / 86_400_000) : 0;
  const mgmtSoFar = (v * rate * days) / 100 / 365;
  const perfSoFar = Math.max(0, pnl) * (agreement.performanceFee / 100);
  const otherSoFar = deposited * ((schedule.entryFee + protocolPct()) / 100);
  const active = offers.find((o) => offerStatus(o, now) === "active");
  const reducedFrom = rate < original ? original : null;
  const history = [
    { at: agreement.agreedAt, text: `Joined at ${pct2(original)} per year` },
    ...(agreement.history ?? []).map((h) => ({ at: h.at, text: `${pct2(h.from)} → ${pct2(h.to)}: ${h.reason}` })),
    ...offers.flatMap((o) => o.events.map((e) => ({ at: e.at, text: `${e.label} (${pct2(o.customRate)} per year)` }))),
    ...(dtf.feeReduction && current.source === "reduced" ? [{ at: dtf.feeReduction.effectiveAt, text: `Manager reduced the fee to ${pct2(dtf.feeReduction.rate)} for existing investors` }] : []),
  ].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));

  function respond(offer: FeeOffer, accept: boolean) {
    try {
      const at = new Date().toISOString();
      update(offer.id, { status: accept ? "accepted" : "rejected", respondedAt: at }, accept ? "You accepted the offer" : "You declined the offer");
      app.notify(
        accept
          ? { kind: "success", title: "Custom fee accepted", body: `${pct2(offer.customRate)} per year from ${dateShort(offer.effectiveAt)} · ${dtf.name}` }
          : { kind: "success", title: "Offer declined", body: `You keep ${pct2(rate)} per year · ${dtf.name}` },
      );
    } catch {
      app.notify({ kind: "error", title: "Couldn't save your answer", body: "Nothing changed. Allow site storage and try again." });
    }
  }

  return (
    <div className="fx-pos">
      {pending && (
        <div className="fx-offer" role="region" aria-label="Custom fee offer">
          <strong><SealPercent size={15} aria-hidden="true" /> {dtf.manager} offered you a custom fee</strong>
          <p>
            {pct2(pending.customRate)} per year instead of {pct2(rate)}, from {dateShort(pending.effectiveAt)}
            {pending.endsAt ? ` until ${dateShort(pending.endsAt)}` : ""}. That&apos;s {pctQ(pending.customRate)} a quarter, about {money(quarterlyFee(v, pending.customRate))} on your position.
          </p>
          {pending.reason && <p className="fx-muted">“{pending.reason}”</p>}
          {pending.customRate > rate && (
            <p className="fx-offer-warn"><WarningCircle size={13} aria-hidden="true" /> This is higher than your current fee. It only applies if you accept.</p>
          )}
          <div className="fx-offer-actions">
            <button type="button" className="button small" onClick={() => respond(pending, false)}>Decline</button>
            <button type="button" className="button primary small" onClick={() => respond(pending, true)}>Accept</button>
          </div>
        </div>
      )}
      {reducedFrom !== null && (
        <p className="fx-reduced">
          <CheckCircle size={14} weight="fill" aria-hidden="true" />
          <span>
            Your management fee has been reduced from {pct2(reducedFrom)} to {pct2(rate)} per year.
            <small> Effective {dateShort(active?.effectiveAt ?? (current.source === "reduced" ? dtf.feeReduction?.effectiveAt ?? agreement.agreedAt : agreement.history?.at(-1)?.at ?? agreement.agreedAt))}.</small>
          </span>
        </p>
      )}
      <button type="button" className="fx-pos-toggle" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <Receipt size={15} aria-hidden="true" /> Fee details <span>{pct2(rate)} / yr</span> <CaretDown size={13} aria-hidden="true" />
      </button>
      {open && (
        <div className="fx-pos-body">
          <dl>
            <div><dt>Original management fee</dt><dd>{pct2(original)} per year</dd></div>
            <div><dt>Current management fee</dt><dd>{pct2(rate)} per year</dd></div>
            <div><dt>Quarterly equivalent</dt><dd>{pctQ(rate)} · ≈ {money(quarterlyFee(v, rate))}</dd></div>
            <div><dt>Custom fee</dt><dd>{active ? `Active · ${pct2(active.customRate)}` : pending ? OFFER_STATUS_LABEL.sent : "None · standard schedule"}</dd></div>
            <div><dt>Next collection</dt><dd>{dateShort(quarterEnd(now))}</dd></div>
            <div><dt>Performance fee</dt><dd>{pct2(agreement.performanceFee)} of profits</dd></div>
          </dl>
          <h4>Fees so far <span className="fs-tag">Estimated</span></h4>
          <dl>
            <div><dt>Management fees</dt><dd>{money(mgmtSoFar)}</dd></div>
            <div><dt>Performance fees</dt><dd>{money(perfSoFar)}</dd></div>
            <div><dt>Entry &amp; protocol fees</dt><dd>{money(otherSoFar)}</dd></div>
          </dl>
          <h4>History</h4>
          <ul className="fx-history">
            {history.map((h, i) => (
              <li key={i}>
                <span>{dateShort(h.at)}</span> {h.text}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
