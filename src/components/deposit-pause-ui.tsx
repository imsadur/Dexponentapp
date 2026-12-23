"use client";
import { Info, PauseCircle } from "@phosphor-icons/react";
import { useId, useState } from "react";
import {
  DEPOSIT_PAUSE_NOTE_MAX,
  DEPOSIT_PAUSE_REASONS,
  depositPause,
  depositPauseError,
  pauseDeposits,
  resumeDeposits,
  type DepositPause,
} from "@/domain/deposit-pause";
import type { Farm } from "@/domain/strategy";
import { useApp } from "./provider";
import { Modal } from "./ui";

const sinceText = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

/** Manager: pick why deposits pause. Subscribers see the reason (and note) on the DTF page. */
export function PauseDepositsDialog({ farm, onClose }: { farm: Farm; onClose: () => void }) {
  const app = useApp();
  const [reason, setReason] = useState<string>("Target size reached");
  const [note, setNote] = useState("");
  const [touched, setTouched] = useState(false);
  const noteId = useId();
  const error = depositPauseError(reason, note);
  function confirm() {
    setTouched(true);
    if (error) return;
    try {
      app.saveFarm(pauseDeposits(farm, reason, note));
      app.toast("Deposits paused (preview). Subscribers can still withdraw. No transaction was sent.");
      onClose();
    } catch (e) {
      app.toast(e instanceof Error ? e.message : "Couldn't pause deposits. Try again.");
    }
  }
  return (
    <Modal title="Pause deposits" onClose={onClose} className="dp-modal">
      <p className="dp-lead">New deposits stop until you reopen them. Your strategy keeps running and subscribers can still withdraw.</p>
      <fieldset className="dp-reasons">
        <legend>Reason</legend>
        <div className="dp-chips">
          {DEPOSIT_PAUSE_REASONS.map((r) => (
            <button key={r} type="button" aria-pressed={reason === r} className={reason === r ? "active" : ""} onClick={() => setReason(r)}>
              {r}
            </button>
          ))}
        </div>
      </fieldset>
      <div className="ws-field">
        <div className="ws-label">
          <label htmlFor={noteId}>Note for subscribers{reason === "Other" ? "" : " (optional)"}</label>
          <span className="ws-label-aside">{note.trim().length}/{DEPOSIT_PAUSE_NOTE_MAX}</span>
        </div>
        <textarea
          id={noteId}
          className="dp-note"
          rows={2}
          maxLength={DEPOSIT_PAUSE_NOTE_MAX + 20}
          value={note}
          placeholder="e.g. We reached our target size. Deposits may reopen next quarter."
          aria-invalid={touched && Boolean(error)}
          onChange={(e) => setNote(e.target.value)}
        />
        {touched && error && <p className="field-error ws-error" role="alert">{error}</p>}
      </div>
      <p className="dp-preview-note"><Info size={14} aria-hidden="true" /> Preview: saved in this browser. A live DTF would pause deposits in its vault contract.</p>
      <div className="modal-actions">
        <button type="button" className="button" onClick={onClose}>Cancel</button>
        <button type="button" className="button primary" onClick={confirm}>Pause deposits</button>
      </div>
    </Modal>
  );
}

/** Manager overview: shown while deposits are paused, with the one action that undoes it. */
export function DepositsPausedBanner({ farm }: { farm: Farm }) {
  const app = useApp();
  const pause = depositPause(farm.values);
  if (!pause) return null;
  function reopen() {
    try {
      app.saveFarm(resumeDeposits(farm));
      app.toast("Deposits reopened (preview). No transaction was sent.");
    } catch (e) {
      app.toast(e instanceof Error ? e.message : "Couldn't reopen deposits. Try again.");
    }
  }
  return (
    <div className="dp-banner" role="status">
      <PauseCircle size={22} weight="fill" aria-hidden="true" />
      <div>
        <strong>Deposits paused since {sinceText(pause.since)}</strong>
        <p>{pause.reason}{pause.note ? ` · ${pause.note.replace(/[.!\s]+$/, "")}` : ""}. Subscribers can still withdraw.</p>
      </div>
      <button type="button" className="button" onClick={reopen}>Reopen deposits</button>
    </div>
  );
}

/** Subscriber order pad: replaces the deposit form while the manager has paused deposits. */
export function DepositsPausedNotice({ pause, onWithdraw }: { pause: DepositPause; onWithdraw?: () => void }) {
  return (
    <div className="dp-notice" role="status">
      <PauseCircle size={28} weight="fill" aria-hidden="true" />
      <strong>Deposits are paused</strong>
      <p>
        The manager paused new deposits on {sinceText(pause.since)}: {pause.reason.toLowerCase()}.
        {pause.note ? <span className="dp-notice-note">“{pause.note}”</span> : null}
      </p>
      <p className="dp-notice-sub">Existing deposits keep running. You can withdraw at any time.</p>
      {onWithdraw && (
        <button type="button" className="button full" onClick={onWithdraw}>Withdraw instead</button>
      )}
    </div>
  );
}
