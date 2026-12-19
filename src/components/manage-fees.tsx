"use client";
import { CheckCircle, ClockCounterClockwise, Info, PencilSimple, SealPercent, WarningCircle, X } from "@phosphor-icons/react";
import { useMemo, useState } from "react";
import { demoHex, lpTransactions } from "@/domain/dtf-workspace";
import { dtfFromFarm } from "@/domain/dtf";
import {
  FEE_POLICY,
  OFFER_STATUS_LABEL,
  approvalOf,
  dateShort,
  effectiveApprovedFee,
  money,
  offerError,
  offerStatus,
  parseHistory,
  pct2,
  pctQ,
  quarterStart,
  scheduleOf,
  standardRateFor,
  tierLabel,
  type ApprovalStatus,
  type FeeChange,
  type FeeOffer,
  type FeeSchedule,
} from "@/domain/fee-schedule";
import { recordFarmEvent } from "@/domain/farm-actions";
import { templates, type Farm, type Values } from "@/domain/strategy";
import { FeeSettings, feeErrors } from "./fee-settings";
import { useApp } from "./provider";
import { Badge, EmptyState, Modal } from "./ui";
import { useDtfPortfolio } from "./use-dtf-portfolio";
import { useFeeOffers } from "./use-fee-offers";

const short = (v: string) => (v.length > 12 ? `${v.slice(0, 6)}…${v.slice(-4)}` : v);
const FEE_KEYS: { key: string; label: string }[] = [
  { key: "managementFee", label: "Management fee" },
  { key: "performanceFee", label: "Performance fee" },
  { key: "feeTiers", label: "Fee tiers" },
  { key: "feeTiersOn", label: "Fee tiers" },
  { key: "hurdleOn", label: "Hurdle" },
  { key: "hurdleRate", label: "Hurdle rate" },
  { key: "catchUp", label: "Catch-up" },
  { key: "perfFrequency", label: "Performance fee frequency" },
  { key: "entryFee", label: "Entry fee" },
  { key: "exitFee", label: "Exit fee" },
  { key: "earlyWithdrawalFee", label: "Early withdrawal fee" },
  { key: "minHoldDays", label: "Minimum holding period" },
  { key: "earlyExitFee", label: "Instant withdrawal fee" },
  { key: "cooldownDays", label: "Cooldown" },
];
const nextQuarter = (now: number) => {
  const d = quarterStart(now);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 3, 1));
};
const isoDay = (d: Date | number) => new Date(d).toISOString().slice(0, 10);

/** The highest management rate any new LP can pay under a schedule (tiers or flat). */
const topRate = (s: FeeSchedule) => (s.tiers.length ? Math.max(...s.tiers.map((t) => t.rate)) : s.managementFee);

export function FeesTab({ farm }: { farm: Farm }) {
  const app = useApp();
  const [editing, setEditing] = useState(false);
  const [offering, setOffering] = useState<{ lp: string; deposited: number; offer?: FeeOffer } | null>(null);
  const schedule = useMemo(() => scheduleOf(farm.values), [farm.values]);
  const history = parseHistory(farm.values.feeHistory);
  if (farm.source === "local") return <EmptyState title="Fees are set in the DTF setup" description="Edit this draft to change its fees. After launch, fee changes, approvals and custom fees are managed here." />;

  function approve(key: "entryFee" | "exitFee", status: ApprovalStatus) {
    const label = key === "entryFee" ? "Entry fee" : "Exit fee";
    const values: Values = { ...farm.values, [`${key}Status`]: status, ...(status === "approved" ? { [`${key}Approved`]: Number(farm.values[key]) } : {}) };
    app.saveFarm(recordFarmEvent({ ...farm, values }, `${label} ${status === "approved" ? "approved" : "not approved"} by Dexponent (preview)`));
    app.toast(status === "approved" ? `${label} approved. Subscribers now pay ${pct2(Number(farm.values[key]))}.` : `${label} not approved. Subscribers keep paying ${pct2(effectiveApprovedFee(values, key))}.`);
  }

  return (
    <div className="mf">
      <section className="mf-section" aria-labelledby="mf-schedule">
        <div className="mf-head">
          <div>
            <h2 id="mf-schedule">Fee schedule</h2>
            <p>What new subscribers pay. Existing subscribers keep the fees they agreed to.</p>
          </div>
          <button type="button" className="button" onClick={() => setEditing(true)}>
            <PencilSimple size={15} /> Edit fees
          </button>
        </div>
        <div className="mf-card">
          <dl className="mf-grid">
            <div>
              <dt>Management fee</dt>
              <dd>
                {schedule.tiers.length ? (
                  <ul className="mf-tiers">
                    {schedule.tiers.map((t) => (
                      <li key={t.min}><span>{tierLabel(t)}</span> <strong>{pct2(t.rate)}</strong></li>
                    ))}
                  </ul>
                ) : (
                  <>{pct2(schedule.managementFee)} / yr <small>{pctQ(schedule.managementFee)} / quarter</small></>
                )}
              </dd>
            </div>
            <div>
              <dt>Performance fee</dt>
              <dd>
                {pct2(schedule.performanceFee)} of profits
                <small>High-water mark{schedule.hurdleRate !== null ? ` · ${pct2(schedule.hurdleRate)} hurdle${schedule.catchUp ? " · catch-up" : ""}` : ""} · {schedule.perfFrequency.toLowerCase()}</small>
              </dd>
            </div>
            {(["entryFee", "exitFee"] as const).map((key) => {
              const proposed = Number(farm.values[key]) || 0;
              const status = approvalOf(farm.values, key);
              return (
                <div key={key}>
                  <dt>{key === "entryFee" ? "Entry fee" : "Exit fee"}</dt>
                  <dd>
                    {pct2(proposed)}
                    {proposed > 0 && (
                      <small className={`mf-approval ${status}`}>
                        {status === "approved" ? "Approved by Dexponent" : status === "rejected" ? `Not approved · Subscribers pay ${pct2(effectiveApprovedFee(farm.values, key))}` : `Awaiting Dexponent approval · Subscribers pay ${pct2(effectiveApprovedFee(farm.values, key))}`}
                      </small>
                    )}
                    {proposed > 0 && status === "pending" && (
                      <span className="mf-preview-review">
                        <span className="fs-tag">Preview</span> Dexponent review:
                        <button type="button" className="text-link" onClick={() => approve(key, "approved")}>Approve</button>
                        <button type="button" className="text-link" onClick={() => approve(key, "rejected")}>Reject</button>
                      </span>
                    )}
                  </dd>
                </div>
              );
            })}
            <div>
              <dt>Early withdrawal fee</dt>
              <dd>{schedule.earlyWithdrawalFee > 0 ? <>{pct2(schedule.earlyWithdrawalFee)} <small>within {schedule.minHoldDays} days</small></> : "None"}</dd>
            </div>
            <div>
              <dt>Instant withdrawal fee</dt>
              <dd>{pct2(schedule.instantFee)} <small>cooldown {Number(farm.values.cooldownDays) || 7} days</small></dd>
            </div>
          </dl>
        </div>
      </section>

      <InvestorFees farm={farm} schedule={schedule} onOffer={setOffering} />

      <section className="mf-section" aria-labelledby="mf-history">
        <h2 id="mf-history">Change history</h2>
        <div className="mf-card">
          {history.length ? (
            <ol className="mf-history">
              {[...history].reverse().map((c, i) => (
                <li key={i}>
                  <ClockCounterClockwise size={15} aria-hidden="true" />
                  <div>
                    <strong>{c.changes.map((x) => `${x.label}: ${fmtChange(x.from)} → ${fmtChange(x.to)}`).join(" · ")}</strong>
                    <small>
                      Changed {dateShort(c.at)} · effective {dateShort(c.effectiveAt)} ·{" "}
                      {c.existing === "reduced" ? "lower fee applied to existing subscribers too" : "new subscribers only; existing subscribers keep their fees"}
                    </small>
                  </div>
                </li>
              ))}
            </ol>
          ) : (
            <p className="mf-empty">No fee changes since launch.</p>
          )}
        </div>
      </section>

      {editing && <EditFeesDialog farm={farm} onClose={() => setEditing(false)} />}
      {offering && <OfferDialog farm={farm} schedule={schedule} target={offering} onClose={() => setOffering(null)} />}
    </div>
  );
}

const fmtChange = (v: number | string) => (v === "true" ? "On" : v === "false" ? "Off" : v === "" ? "—" : String(v));

/* ─────────────────────────── edit fees ─────────────────────────── */

function EditFeesDialog({ farm, onClose }: { farm: Farm; onClose: () => void }) {
  const app = useApp();
  const t = templates.find((x) => x.id === farm.templateId) ?? templates[0];
  const [values, setValues] = useState<Values>(farm.values);
  const [applyExisting, setApplyExisting] = useState(true);
  const [effective, setEffective] = useState(() => isoDay(nextQuarter(Date.now())));
  const [tried, setTried] = useState(false);
  const before = scheduleOf(farm.values, { approvals: false });
  const after = scheduleOf(values, { approvals: false });
  const errors = { ...feeErrors(values), ...policyErrors(values) };
  const changes = FEE_KEYS.filter(({ key }) => String(farm.values[key] ?? "") !== String(values[key] ?? "")).map(({ key, label }) => ({
    key,
    label,
    from: farm.values[key] ?? "",
    to: values[key] ?? "",
  }));
  const cut = topRate(after) < topRate(before);
  const raised = topRate(after) > topRate(before) || after.performanceFee > before.performanceFee;
  const approvalNeeded = (["entryFee", "exitFee"] as const).filter((k) => Number(values[k]) !== Number(farm.values[k]) && Number(values[k]) > 0);

  function save() {
    setTried(true);
    if (Object.keys(errors).length || !changes.length) return;
    const now = new Date().toISOString();
    const effectiveAt = new Date(`${effective}T00:00:00Z`).toISOString();
    const change: FeeChange = {
      at: now,
      effectiveAt,
      // Tier edits are recorded as the change in the highest management rate a new LP can pay.
      changes: [
        ...changes.filter((c) => !c.key.startsWith("feeTiers") && c.key !== "managementFee"),
        ...(topRate(after) !== topRate(before) ? [{ key: "managementFee", label: "Management fee (% / yr)", from: topRate(before), to: topRate(after) }] : []),
      ],
      existing: cut && applyExisting ? "reduced" : "kept",
    };
    if (!change.changes.length) change.changes.push({ key: "feeTiers", label: "Fee tiers", from: "edited", to: "edited" });
    const next: Values = {
      ...values,
      feeHistory: JSON.stringify([...parseHistory(farm.values.feeHistory), change]),
      ...Object.fromEntries(
        approvalNeeded.map((k) => [
          `${k}Status`,
          "pending",
        ]),
      ),
      // Keep the last approved rate so it stays in force while the change is reviewed.
      ...Object.fromEntries(approvalNeeded.filter((k) => approvalOf(farm.values, k) === "approved").map((k) => [`${k}Approved`, effectiveApprovedFee(farm.values, k)])),
    };
    app.saveFarm(recordFarmEvent({ ...farm, values: next }, `Fees updated · ${change.existing === "reduced" ? "existing subscribers get the lower fee" : "new subscribers only"}`));
    app.notify({
      kind: "success",
      title: "Fees updated",
      body: change.existing === "reduced" ? `Existing subscribers are notified of the lower fee from ${dateShort(effectiveAt)}.` : `New subscribers pay the new schedule from ${dateShort(effectiveAt)}. Existing subscribers keep their fees.`,
    });
    onClose();
  }

  return (
    <Modal title="Edit fees" onClose={onClose} className="mf-edit">
      <FeeSettings values={values} set={(patch) => setValues((v) => ({ ...v, ...patch }))} errors={tried ? errors : policyErrors(values)} t={t} live />
      <section className="mf-impact" aria-label="Who the change applies to">
        <h3>Who gets the new fees</h3>
        {!changes.length ? (
          <p className="mf-muted">No changes yet.</p>
        ) : (
          <>
            <p><CheckCircle size={14} aria-hidden="true" /> New subscribers get the new schedule from the effective date.</p>
            {raised && (
              <p className="mf-warn">
                <WarningCircle size={14} aria-hidden="true" /> Increases never apply to existing subscribers. To change an existing subscriber&apos;s fee, send them an offer they can accept.
              </p>
            )}
            {cut && (
              <label className="mf-check">
                <input type="checkbox" checked={applyExisting} onChange={(e) => setApplyExisting(e.target.checked)} />
                <span>Apply the lower management fee to existing subscribers too. Subscribers already paying less keep their rate.</span>
              </label>
            )}
            {approvalNeeded.length > 0 && (
              <p><Info size={14} aria-hidden="true" /> {approvalNeeded.map((k) => (k === "entryFee" ? "Entry fee" : "Exit fee")).join(" and ")} change{approvalNeeded.length === 1 ? "s" : ""} need Dexponent approval. The current approved rate stays until then.</p>
            )}
            <label className="mf-date">
              <span>Effective date</span>
              <input type="date" value={effective} min={isoDay(Date.now())} onChange={(e) => setEffective(e.target.value)} />
            </label>
            <p className="mf-muted">Fees already charged are never recalculated. Affected subscribers are notified.</p>
          </>
        )}
      </section>
      {tried && Object.keys(errors).length > 0 && <p className="field-error">Fix the highlighted fees to save.</p>}
      <div className="modal-actions">
        <button type="button" className="button" onClick={onClose}>Cancel</button>
        <button type="button" className="button primary" onClick={save} disabled={!changes.length}>Save fees</button>
      </div>
    </Modal>
  );
}

function policyErrors(values: Values): Record<string, string> {
  const e: Record<string, string> = {};
  const m = Number(values.managementFee);
  const p = Number(values.performanceFee);
  if (!(m >= 0 && m <= FEE_POLICY.managementFee.hardMax)) e.managementFee = `Use 0% to ${FEE_POLICY.managementFee.hardMax}% a year.`;
  if (!(p >= 0 && p <= FEE_POLICY.performanceFee.hardMax)) e.performanceFee = `Use 0% to ${FEE_POLICY.performanceFee.hardMax}%.`;
  return e;
}

/* ─────────────────────────── investor-specific fees ─────────────────────────── */

type LpRow = { lp: string; deposited: number; you?: boolean };

function useLpList(farm: Farm): LpRow[] {
  const app = useApp();
  const { portfolio } = useDtfPortfolio();
  return useMemo(() => {
    const totals = new Map<string, number>();
    for (const tx of lpTransactions(farm)) {
      if (tx.status !== "Confirmed") continue;
      totals.set(tx.wallet, (totals.get(tx.wallet) ?? 0) + (tx.type === "Deposit" ? tx.amount : -tx.amount));
    }
    const rows: LpRow[] = [...totals].filter(([, v]) => v > 0).map(([lp, deposited]) => ({ lp, deposited })).sort((a, b) => b.deposited - a.deposited);
    // The preview wallet, when it holds this DTF, so the offer → accept flow can be tried on one device.
    const own = portfolio.positions[farm.id];
    if (own && app.wallet) rows.unshift({ lp: app.wallet.toLowerCase(), deposited: own.costBasis, you: true });
    return rows;
  }, [farm, portfolio, app.wallet]);
}

function InvestorFees({ farm, schedule, onOffer }: { farm: Farm; schedule: FeeSchedule; onOffer: (t: { lp: string; deposited: number; offer?: FeeOffer }) => void }) {
  const app = useApp();
  const rows = useLpList(farm);
  const { offers, now, update } = useFeeOffers();
  const mine = offers.filter((o) => o.dtfId === farm.id);
  const latest = (lp: string) => mine.filter((o) => o.lp === lp && o.status !== "superseded").sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))[0];
  function revoke(o: FeeOffer) {
    try {
      update(o.id, { status: "revoked" }, "Offer withdrawn by the manager");
      app.toast(`Offer to ${short(o.lp)} withdrawn.`);
    } catch {
      app.toast("Couldn't withdraw the offer. Allow site storage and try again.");
    }
  }
  return (
    <section className="mf-section" aria-labelledby="mf-investors">
      <div className="mf-head">
        <div>
          <h2 id="mf-investors">Investor-specific fees</h2>
          <p>Offer a subscriber a custom management fee. It applies only after they accept, from the effective date.</p>
        </div>
      </div>
      <div className="mf-card mf-table-wrap">
        <table className="mf-table">
          <thead>
            <tr>
              <th scope="col">Subscriber</th>
              <th scope="col">Deposited</th>
              <th scope="col">Standard fee</th>
              <th scope="col">Custom fee</th>
              <th scope="col">Status</th>
              <th scope="col">Effective</th>
              <th scope="col"><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const std = standardRateFor(schedule, r.deposited).rate;
              const o = latest(r.lp);
              const status = o ? offerStatus(o, now) : null;
              const open = status === "sent" || status === "draft";
              const revocable = open || status === "accepted";
              return (
                <tr key={r.lp}>
                  <th scope="row" className="mono">
                    {short(r.lp)} {r.you && <Badge tone="blue">You · preview</Badge>}
                  </th>
                  <td>{money(r.deposited)}</td>
                  <td>{pct2(std)}</td>
                  <td>{o ? pct2(o.customRate) : "—"}</td>
                  <td>{status ? <span className={`mf-status ${status}`}>{OFFER_STATUS_LABEL[status]}</span> : <span className="mf-muted">Standard</span>}</td>
                  <td>{o ? dateShort(o.effectiveAt) : "—"}</td>
                  <td className="mf-actions">
                    {open ? (
                      <button type="button" className="button small" onClick={() => onOffer({ lp: r.lp, deposited: r.deposited, offer: o })}>Edit offer</button>
                    ) : (
                      <button type="button" className="button small" onClick={() => onOffer({ lp: r.lp, deposited: r.deposited })}>
                        <SealPercent size={14} /> Offer custom fee
                      </button>
                    )}
                    {revocable && o && (
                      <button type="button" className="icon-button" aria-label={`Withdraw offer to ${short(r.lp)}`} title="Withdraw offer" onClick={() => revoke(o)}>
                        <X size={14} />
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="mf-muted mf-foot">Subscriber list and deposits are preview data. Custom fees never change fees already charged.</p>
    </section>
  );
}

function OfferDialog({ farm, schedule, target, onClose }: { farm: Farm; schedule: FeeSchedule; target: { lp: string; deposited: number; offer?: FeeOffer }; onClose: () => void }) {
  const app = useApp();
  const { upsert } = useFeeOffers();
  const dtf = useMemo(() => dtfFromFarm(farm, app.profile.name), [farm, app.profile.name]);
  const standard = standardRateFor(schedule, target.deposited).rate;
  const [rate, setRate] = useState<string>(target.offer ? String(target.offer.customRate) : String(Math.max(0, standard - 0.5)));
  const [effective, setEffective] = useState(target.offer ? isoDay(Date.parse(target.offer.effectiveAt)) : isoDay(Date.now()));
  const [ends, setEnds] = useState(target.offer?.endsAt ? isoDay(Date.parse(target.offer.endsAt)) : "");
  const [reason, setReason] = useState(target.offer?.reason ?? "");
  const [tried, setTried] = useState(false);
  const customRate = rate === "" ? NaN : Number(rate);
  const effectiveAt = effective ? new Date(`${effective}T00:00:00Z`).toISOString() : "";
  const endsAt = ends ? new Date(`${ends}T00:00:00Z`).toISOString() : undefined;
  const error = offerError({ customRate, standardRate: standard, effectiveAt, endsAt });

  function submit(send: boolean) {
    setTried(true);
    if (error) return;
    const at = new Date().toISOString();
    const base: FeeOffer = target.offer ?? {
      id: `offer-${demoHex(`${farm.id}:${target.lp}:${at}`, 12)}`,
      dtfId: farm.id,
      dtfName: dtf.name,
      lp: target.lp,
      depositedUsd: target.deposited,
      standardRate: standard,
      customRate,
      effectiveAt,
      reason: "",
      status: "draft",
      createdAt: at,
      events: [],
    };
    const offer: FeeOffer = {
      ...base,
      customRate,
      effectiveAt,
      endsAt,
      reason: reason.trim(),
      status: send ? "sent" : "draft",
      ...(send ? { sentAt: at } : {}),
      events: [...base.events, { at, label: send ? (target.offer?.status === "sent" ? "Offer updated and re-sent" : "Offer sent") : "Draft saved" }],
    };
    try {
      upsert(offer);
      app.notify(
        send
          ? { kind: "success", title: "Custom fee offer sent", body: `${pct2(customRate)} per year to ${short(target.lp)}. It applies once they accept.` }
          : { kind: "success", title: "Draft saved", body: `Offer to ${short(target.lp)} isn't sent yet.` },
      );
      onClose();
    } catch {
      app.notify({ kind: "error", title: "Couldn't save the offer", body: "Nothing was sent. Allow site storage and try again." });
    }
  }

  return (
    <Modal title="Offer a custom fee" onClose={onClose} className="mf-offer">
      <dl className="mf-offer-facts">
        <div><dt>Investor</dt><dd className="mono">{short(target.lp)}</dd></div>
        <div><dt>Deposited</dt><dd>{money(target.deposited)}</dd></div>
        <div><dt>Standard fee</dt><dd>{pct2(standard)} per year</dd></div>
      </dl>
      <div className="mf-form">
        <label className="field">
          <span>Custom annual management fee</span>
          <span className="ws-affix" data-invalid={tried && !!error}>
            <input type="number" inputMode="decimal" min={0} max={FEE_POLICY.managementFee.hardMax} step={0.05} value={rate} onChange={(e) => setRate(e.target.value)} />
            <span>% / yr</span>
          </span>
          {Number.isFinite(customRate) && <small className="mf-muted">{pctQ(customRate)} per quarter</small>}
        </label>
        <label className="field">
          <span>Effective date</span>
          <input type="date" value={effective} onChange={(e) => setEffective(e.target.value)} />
        </label>
        <label className="field">
          <span>Ends <small className="mf-muted">optional</small></span>
          <input type="date" value={ends} onChange={(e) => setEnds(e.target.value)} />
        </label>
        <label className="field wide">
          <span>Reason <small className="mf-muted">shown to the investor</small></span>
          <textarea rows={2} maxLength={200} value={reason} placeholder="e.g. Early supporter rate" onChange={(e) => setReason(e.target.value)} />
        </label>
      </div>
      {customRate > standard && (
        <p className="mf-warn"><WarningCircle size={14} aria-hidden="true" /> This is higher than the standard fee. It applies only if the investor accepts.</p>
      )}
      <p className="mf-muted">The investor must accept before it applies. Fees already charged aren&apos;t recalculated.</p>
      {tried && error && <p className="field-error">{error}</p>}
      <div className="modal-actions">
        <button type="button" className="button" onClick={() => submit(false)}>Save draft</button>
        <button type="button" className="button primary" onClick={() => submit(true)}>Send offer</button>
      </div>
    </Modal>
  );
}

