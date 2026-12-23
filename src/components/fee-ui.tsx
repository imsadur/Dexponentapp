"use client";
import { ArrowDown, CaretDown, CheckCircle, Info, SealPercent, WarningCircle, WarningOctagon } from "@phosphor-icons/react";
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
import { LabelTip, Modal, Tip } from "./ui";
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

export function FeesAndCharges({ dtf, title = "Fees & charges" }: { dtf: PublicDtf; title?: string }) {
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
  return (
    <section className="dtfd-section" id="dtf-fees" aria-labelledby="dtf-fees-title">
      <div className="dtfd-section-head">
        <h2 id="dtf-fees-title">{title === "DTF fees" ? <LabelTip label="DTF fees">What this DTF charges every subscriber. Your own rate is on the left.</LabelTip> : title}</h2>
      </div>
      <div className="fx-card">
        <table className="fx-table">
          <thead>
            <tr>
              <th scope="col">Fee</th>
              <th scope="col">Rate</th>
              <th scope="col">Per quarter</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.name}>
                <th scope="row">{r.name}</th>
                <td>{r.rate}</td>
                <td>
                  {/* How it's charged lives in the tooltip on the per-quarter value. */}
                  <Tip className="fx-tip" tip={r.how}>
                    <span className="fx-quarter">{r.quarter}</span>
                  </Tip>
                </td>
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
  if (dtf.type === "DEGEN") return <DegenReview dtf={dtf} b={b} assetAmount={assetAmount} onConfirm={onConfirm} onClose={onClose} />;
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
          Confirm deposit
        </button>
      </div>
    </Modal>
  );
}

/**
 * Degen DTFs: a short, risk-first confirmation. The investor must acknowledge they can lose everything and
 * that fees are higher than other DTFs. Fees are listed compactly (rate only); amounts follow the position.
 */
function DegenReview({ dtf, b, assetAmount, onConfirm, onClose }: { dtf: PublicDtf; b: ReturnType<typeof investmentBreakdown>; assetAmount: string; onConfirm: () => void; onClose: () => void }) {
  const [ack, setAck] = useState(false);
  const ackId = useId();
  const now = b.rows.filter((r) => r.kind === "now");
  const fees: { label: string; value: string }[] = [
    ...(now.length ? [{ label: `Paid now (${now.map((r) => `${r.label.replace(" fee", "")} ${r.rate}`).join(" + ")})`, value: money(b.paidNow) }] : []),
    ...b.rows.filter((r) => r.kind === "accrued").map((r) => ({ label: r.label, value: r.rate })),
    ...b.rows.filter((r) => r.kind === "conditional").map((r) => ({ label: r.label, value: r.rate })),
    ...b.rows.filter((r) => r.kind === "withdrawal").map((r) => ({ label: `${r.label} on withdrawal`, value: r.rate })),
  ];
  return (
    <Modal title="High-risk deposit" onClose={onClose} className="fx-review fx-degen">
      <div className="fx-degen-alert" role="alert">
        <WarningOctagon size={22} weight="fill" aria-hidden="true" />
        <div>
          <strong>You can lose your entire deposit.</strong>
          <p>
            The manager of {dtf.name} can trade any token, including memecoins and brand-new tokens. Prices can fall 90% or more within hours. If the trades go well
            you can earn more than in other DTFs, but nothing protects you if they don&apos;t.
          </p>
        </div>
      </div>
      <dl className="fx-summary">
        <div><dt>You deposit</dt><dd>{assetAmount}</dd></div>
        <div className="fx-summary-total"><dt>Invested after fees</dt><dd>{money(b.invested)}</dd></div>
      </dl>
      <section className="fx-degen-fees" aria-labelledby="fx-degen-fees">
        <h3 id="fx-degen-fees">Higher fees than other DTFs</h3>
        <dl>
          {fees.map((f) => (
            <div key={f.label}>
              <dt>{f.label}</dt>
              <dd>{f.value}</dd>
            </div>
          ))}
        </dl>
      </section>
      <label className="fx-ack fx-degen-ack" htmlFor={ackId}>
        <input id={ackId} type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} />
        <span>I understand this DTF is very high risk, I can lose all of my deposit, and its fees are higher than other DTFs.</span>
      </label>
      <div className="modal-actions">
        <button type="button" className="button" onClick={onClose}>
          Cancel
        </button>
        <button type="button" className="button danger-fill" disabled={!ack} onClick={onConfirm}>
          Deposit anyway
        </button>
      </div>
    </Modal>
  );
}

/* ─────────────────────────── position: fee details ─────────────────────────── */

/**
 * The subscriber's own fee terms. `offer`: only a pending custom-fee offer, which needs an answer (shown on
 * the position card). `full`: their rate, estimated fees so far and history (the Fees tab).
 */
export function PositionFeeDetails({ dtf, position, wallet, value, deposited, pnl, firstDepositAt, variant }: {
  variant: "offer" | "full";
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

  if (variant === "offer") {
    if (!pending) return null;
    return (
      <div className="fx-pos">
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
      </div>
    );
  }

  const paidSoFar = mgmtSoFar + perfSoFar + otherSoFar;
  const changes = history.length > 1 ? history.slice(0, -1) : [];
  return (
    <section className="dtfd-section" aria-labelledby="dtf-your-fees-title">
      <div className="dtfd-section-head">
        <h2 id="dtf-your-fees-title"><LabelTip label="Your fees">What you pay on your own position in this DTF, at the rate you joined on.</LabelTip></h2>
      </div>
      <div className="fx-card">
        {reducedFrom !== null && (
          <p className="fx-reduced">
            <CheckCircle size={14} weight="fill" aria-hidden="true" />
            <span>Your management fee was reduced from {pct2(reducedFrom)} to {pct2(rate)} per year.</span>
          </p>
        )}
        <table className="fx-table">
          <thead>
            <tr>
              <th scope="col">Fee</th>
              <th scope="col">You pay</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">Management fee</th>
              <td>
                <Tip className="fx-tip" tip={`${pctQ(rate)} a quarter, about ${money(quarterlyFee(v, rate))} at your current value. Next collected ${dateShort(quarterEnd(now))}. You joined at ${pct2(original)} per year on ${dateShort(agreement.agreedAt)}.`}>
                  <span className="fx-quarter">{pct2(rate)} / yr</span>
                </Tip>
              </td>
            </tr>
            <tr>
              <th scope="row">Performance fee</th>
              <td>
                <Tip className="fx-tip" tip="Only on profits above your previous peak (high-water mark). Nothing is charged while you're below it.">
                  <span className="fx-quarter">{pct2(agreement.performanceFee)} of profits</span>
                </Tip>
              </td>
            </tr>
            {(active || pending) && (
              <tr>
                <th scope="row">Custom fee</th>
                <td>{active ? `Active · ${pct2(active.customRate)} / yr` : OFFER_STATUS_LABEL.sent}</td>
              </tr>
            )}
            <tr>
              <th scope="row">Paid so far</th>
              <td>
                <Tip className="fx-tip" tip={`Estimated. Management ${money(mgmtSoFar)} · performance ${money(perfSoFar)} · entry & protocol ${money(otherSoFar)}.`}>
                  <span className="fx-quarter">≈ {money(paidSoFar)}</span>
                </Tip>
              </td>
            </tr>
            {changes.length > 0 && (
              <tr>
                <th scope="row">Fee changes</th>
                <td>
                  <Tip className="fx-tip" tip={changes.map((h) => `${dateShort(h.at)}: ${h.text}`).join(" · ")}>
                    <span className="fx-quarter">{changes.length} change{changes.length === 1 ? "" : "s"}</span>
                  </Tip>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
