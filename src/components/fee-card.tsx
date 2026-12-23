"use client";
import { CaretRight, Clock, Info, LockSimple, WarningCircle } from "@phosphor-icons/react";
import { useId, useState, type ReactNode } from "react";
import { parseTiers, tiersOn } from "@/domain/fee-schedule";
import { FEE_ACCESS_REASON_MAX, feeAccessOf, feeAccessRequestError, previewFeeAccess, requestFeeAccess } from "@/domain/fee-access";
import type { StrategyTemplate, Values } from "@/domain/strategy";
import { FeeRows, PerformanceRules, TierSettings } from "./fee-settings";
import { Modal } from "./ui";

type SetValues = (patch: Values) => void;
type FeeKey = "management" | "performance" | "withdrawals" | "entryExit";

/** Which validation keys belong to which row, so a row can flag its own problems. */
export const FEE_ERROR_KEYS: Record<FeeKey, string[]> = {
  management: ["managementFee", "feeTiers"],
  performance: ["performanceFee", "hurdleRate"],
  withdrawals: ["earlyWithdrawalFee", "minHoldDays", "earlyExitFee", "cooldownDays"],
  entryExit: ["entryFee", "exitFee"],
};
const FEE_KEYS = Object.values(FEE_ERROR_KEYS).flat().concat(["feeTiersOn", "hurdleOn", "catchUp", "perfFrequency"]);

const num = (v: unknown) => (v === "" || v === undefined ? NaN : Number(v));
const pct = (v: unknown) => (Number.isFinite(num(v)) ? `${+num(v).toFixed(2)}%` : "—");

/**
 * Fees as one card: a row per fee with its current value; tapping a row edits it in a popup. Entry and exit fees
 * are locked until Dexponent approves a request.
 */
export function FeeCard({ values, set, errors, t }: { values: Values; set: SetValues; errors: Record<string, string>; t: StrategyTemplate }) {
  const [open, setOpen] = useState<FeeKey | null>(null);
  const access = feeAccessOf(values, previewFeeAccess());
  const tiers = parseTiers(values.feeTiers).map((x) => x.rate).filter(Number.isFinite);
  const hurdle = String(values.hurdleOn) === "true";
  const rows: { key: FeeKey; label: string; value: ReactNode }[] = [
    {
      key: "management",
      label: "Management fee",
      value: tiersOn(values) && tiers.length ? `${pct(Math.min(...tiers))}–${pct(Math.max(...tiers))} / yr · tiered` : `${pct(values.managementFee)} / yr`,
    },
    {
      key: "performance",
      label: "Performance fee",
      value: `${pct(values.performanceFee)} · ${String(values.perfFrequency || "Quarterly").toLowerCase()}${hurdle ? ` · ${pct(values.hurdleRate)} hurdle` : ""}`,
    },
    {
      key: "withdrawals",
      label: "Withdrawals",
      value: `${num(values.cooldownDays) || 0}-day cooldown · instant ${pct(values.earlyExitFee)}${num(values.earlyWithdrawalFee) > 0 ? ` · early ${pct(values.earlyWithdrawalFee)}` : ""}`,
    },
    {
      key: "entryExit",
      label: "Entry & exit fees",
      value:
        access === "approved" ? (
          `${pct(values.entryFee)} in · ${pct(values.exitFee)} out`
        ) : access === "requested" ? (
          <span className="fc-state"><Clock size={13} aria-hidden="true" /> Under review</span>
        ) : (
          <span className="fc-state"><LockSimple size={13} aria-hidden="true" /> {access === "rejected" ? "Not approved" : "Locked"}</span>
        ),
    },
  ];
  function reset() {
    const patch: Values = {};
    for (const k of FEE_KEYS) if (t.defaults[k] !== undefined) patch[k] = t.defaults[k];
    set({ ...patch, entryFee: 0, exitFee: 0 });
  }
  return (
    <div className="fc">
      <div className="fc-head">
        <span>Settings</span>
        <button type="button" className="text-link" onClick={reset}>Reset to defaults</button>
      </div>
      <ul className="fc-list">
        {rows.map((r) => {
          const bad = FEE_ERROR_KEYS[r.key].some((k) => errors[k]);
          return (
            <li key={r.key}>
              <button type="button" className={`fc-row ${bad ? "invalid" : ""}`} aria-haspopup="dialog" onClick={() => setOpen(r.key)}>
                <span className="fc-label">{r.label}</span>
                <span className="fc-value">
                  {bad && <WarningCircle size={14} weight="fill" aria-label="Needs a fix" />}
                  {r.value}
                </span>
                <CaretRight size={14} aria-hidden="true" />
              </button>
            </li>
          );
        })}
      </ul>
      {open === "management" && (
        <FeeDialog title="Management fee" onClose={() => setOpen(null)}>
          <FeeRows rows={[{ key: "managementFee", help: "Charged yearly on deposits, collected quarterly." }]} values={values} set={set} errors={errors} t={t} policy />
          <TierSettings values={values} set={set} error={errors.feeTiers} />
        </FeeDialog>
      )}
      {open === "performance" && (
        <FeeDialog title="Performance fee" onClose={() => setOpen(null)}>
          <FeeRows rows={[{ key: "performanceFee", help: "Your share of profits." }]} values={values} set={set} errors={errors} t={t} policy />
          <PerformanceRules values={values} set={set} errors={errors} />
        </FeeDialog>
      )}
      {open === "withdrawals" && (
        <FeeDialog title="Withdrawals" onClose={() => setOpen(null)}>
          <FeeRows
            rows={[
              { key: "cooldownDays", help: "Time to settle a Standard withdrawal." },
              { key: "earlyExitFee", help: "Charged only on Instant withdrawals." },
              { key: "earlyWithdrawalFee", help: "Charged when withdrawing before the holding period ends." },
              { key: "minHoldDays", help: "How long the early fee applies after each deposit." },
            ]}
            values={values}
            set={set}
            errors={errors}
            t={t}
          />
        </FeeDialog>
      )}
      {open === "entryExit" && <EntryExitDialog values={values} set={set} errors={errors} t={t} access={access} onClose={() => setOpen(null)} />}
    </div>
  );
}

function FeeDialog({ title, onClose, children, actions }: { title: string; onClose: () => void; children: ReactNode; actions?: ReactNode }) {
  return (
    <Modal title={title} onClose={onClose} className="fc-modal">
      <div className="fc-modal-body">{children}</div>
      <div className="modal-actions">
        {actions ?? (
          <button type="button" className="button primary" onClick={onClose}>Done</button>
        )}
      </div>
    </Modal>
  );
}

const dateText = (iso: unknown) => (typeof iso === "string" && !Number.isNaN(Date.parse(iso)) ? new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "");

function EntryExitDialog({ values, set, errors, t, access, onClose }: { values: Values; set: SetValues; errors: Record<string, string>; t: StrategyTemplate; access: ReturnType<typeof feeAccessOf>; onClose: () => void }) {
  const [reason, setReason] = useState("");
  const [touched, setTouched] = useState(false);
  const id = useId();
  const error = feeAccessRequestError(reason);
  if (access === "approved")
    return (
      <FeeDialog title="Entry & exit fees" onClose={onClose}>
        <FeeRows
          rows={[
            { key: "entryFee", help: "Taken from each deposit." },
            { key: "exitFee", help: "Taken from each withdrawal." },
          ]}
          values={values}
          set={set}
          errors={errors}
          t={t}
        />
        {previewFeeAccess() && <p className="fc-note"><Info size={14} aria-hidden="true" /> Preview: showing the approved state.</p>}
      </FeeDialog>
    );
  if (access === "requested")
    return (
      <FeeDialog title="Entry & exit fees" onClose={onClose} actions={<button type="button" className="button" onClick={onClose}>Close</button>}>
        <div className="fc-status">
          <Clock size={22} aria-hidden="true" />
          <div>
            <strong>Request under review</strong>
            <p>Sent {dateText(values.feeAccessAt)}. Dexponent usually replies within 2–3 business days. Subscribers pay 0% until it&apos;s approved.</p>
          </div>
        </div>
        {typeof values.feeAccessReason === "string" && <blockquote className="fc-quote">{values.feeAccessReason}</blockquote>}
      </FeeDialog>
    );
  function submit() {
    setTouched(true);
    if (error) return;
    set(requestFeeAccess(values, reason));
    onClose();
  }
  return (
    <FeeDialog
      title="Entry & exit fees"
      onClose={onClose}
      actions={
        <>
          <button type="button" className="button" onClick={onClose}>Cancel</button>
          <button type="button" className="button primary" onClick={submit}>Request access</button>
        </>
      }
    >
      <div className="fc-status">
        <LockSimple size={22} aria-hidden="true" />
        <div>
          <strong>{access === "rejected" ? "Your last request wasn't approved" : "Locked for now"}</strong>
          <p>Dexponent reviews these fees before a DTF can charge them. Request access and you can set them once approved.</p>
        </div>
      </div>
      <div className="ws-field">
        <div className="ws-label">
          <label htmlFor={id}>Why does this DTF need them?</label>
          <span className="ws-label-aside">{reason.trim().length}/{FEE_ACCESS_REASON_MAX}</span>
        </div>
        <textarea
          id={id}
          className="dp-note"
          rows={3}
          value={reason}
          aria-invalid={touched && Boolean(error)}
          placeholder="e.g. Covers swap costs when subscribers enter and leave a basket of illiquid tokens."
          onChange={(e) => setReason(e.target.value)}
        />
        {touched && error && <p className="field-error ws-error" role="alert">{error}</p>}
      </div>
    </FeeDialog>
  );
}
