"use client";
import { Buildings, Check, Clock, IdentificationCard, Info, LockSimple } from "@phosphor-icons/react";
import { useEffect, useState } from "react";
import { KYB_CHANGE_EVENT, KYC_LEVELS, kybKey, kycLevelOf, parseKyb, previewKybVerified, type KybRecord } from "@/domain/kyb";
import type { Values } from "@/domain/strategy";
import { useApp } from "./provider";
import { Modal } from "./ui";

/** The signed-in manager's business verification (KYB), read from this browser. */
export function useKyb(): { record: KybRecord; submit: () => void } {
  const app = useApp();
  const id = app.session?.identifier ?? app.wallet ?? "";
  const [record, setRecord] = useState<KybRecord>({ status: "none" });
  useEffect(() => {
    const read = () => setRecord(previewKybVerified() ? { status: "verified" } : id ? parseKyb(localStorage.getItem(kybKey(id))) : { status: "none" });
    read();
    window.addEventListener(KYB_CHANGE_EVENT, read);
    return () => window.removeEventListener(KYB_CHANGE_EVENT, read);
  }, [id]);
  function submit() {
    if (!id) return;
    const next: KybRecord = { status: "pending", submittedAt: new Date().toISOString() };
    localStorage.setItem(kybKey(id), JSON.stringify(next));
    window.dispatchEvent(new Event(KYB_CHANGE_EVENT));
  }
  return { record, submit };
}

/**
 * Subscriber verification for a DTF. Turning KYC on needs a verified manager (KYB) first; then the manager picks
 * the level subscribers must pass.
 */
export function KycSettings({ values, set }: { values: Values; set: (patch: Values) => void }) {
  const { record, submit } = useKyb();
  const [kybOpen, setKybOpen] = useState(false);
  const level = kycLevelOf(values);
  const verified = record.status === "verified";
  const on = level !== null;
  function toggle() {
    if (on) return set({ kyc: "Off" });
    if (!verified) return setKybOpen(true);
    set({ kyc: "On", kycLevel: values.kycLevel ?? 2 });
  }
  return (
    <div className="ws-field ws-kyc">
      <button type="button" role="switch" aria-checked={on} className={`ws-card ws-toggle ${on ? "selected" : ""}`} onClick={toggle}>
        <span className="ws-code" aria-hidden="true"><IdentificationCard size={20} /></span>
        <span className="ws-card-copy">
          <strong>Require KYC to deposit</strong>
          <small>
            {verified ? "Subscribers verify their identity before depositing." : record.status === "pending" ? "Your business verification is under review." : "Verify your business (KYB) first."}
          </small>
        </span>
        {verified ? <span className="ws-switch" aria-hidden="true"><i /></span> : <LockSimple size={16} aria-hidden="true" className="ws-kyc-lock" />}
      </button>
      {on && (
        <div className="ws-kyc-levels" role="radiogroup" aria-label="Subscriber KYC level">
          {KYC_LEVELS.map((l) => {
            const picked = level === l.level;
            return (
              <button key={l.level} type="button" role="radio" aria-checked={picked} className={`ws-card ${picked ? "selected" : ""}`} onClick={() => set({ kycLevel: l.level })}>
                <span className={`ws-radio ${picked ? "on" : ""}`} aria-hidden="true">{picked && <Check size={12} weight="bold" />}</span>
                <span className="ws-card-copy">
                  <strong>{l.title}</strong>
                  <small>{l.detail}</small>
                </span>
              </button>
            );
          })}
        </div>
      )}
      {kybOpen && <KybDialog status={record.status} onSubmit={submit} onClose={() => setKybOpen(false)} />}
    </div>
  );
}

function KybDialog({ status, onSubmit, onClose }: { status: KybRecord["status"]; onSubmit: () => void; onClose: () => void }) {
  const pending = status === "pending";
  return (
    <Modal title="Verify your business first" onClose={onClose} className="kyb-modal">
      <div className="fc-status">
        {pending ? <Clock size={22} aria-hidden="true" /> : <Buildings size={22} aria-hidden="true" />}
        <div>
          <strong>{pending ? "Verification under review" : "KYB comes before subscriber KYC"}</strong>
          <p>
            {pending
              ? "We'll let you know when it's done, usually within 2–3 business days. You can turn on subscriber KYC once you're verified."
              : "Only verified managers can ask subscribers for identity documents. It takes about 10 minutes: company details, registration documents and the people who own or control it."}
          </p>
        </div>
      </div>
      {!pending && (
        <p className="fc-note"><Info size={14} aria-hidden="true" /> Preview: no verification service is connected, so your request stays under review.</p>
      )}
      <div className="modal-actions">
        <button type="button" className="button" onClick={onClose}>{pending ? "Close" : "Not now"}</button>
        {!pending && (
          <button type="button" className="button primary" onClick={() => { onSubmit(); onClose(); }}>Start verification</button>
        )}
      </div>
    </Modal>
  );
}
