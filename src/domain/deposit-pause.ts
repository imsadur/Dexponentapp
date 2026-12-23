import { logActivity } from "./manager-activity";
import type { Farm, Values } from "./strategy";

/**
 * A manager can pause new deposits on a live DTF (e.g. it reached its target size) and reopen them later.
 * The strategy keeps running and subscribers can always withdraw: only new money is stopped.
 * Stored on the DTF's values: depositsPausedAt (ISO), depositsPausedReason, depositsPausedNote.
 */
export const DEPOSIT_PAUSE_REASONS = [
  "Target size reached",
  "Strategy at capacity",
  "Market conditions",
  "Maintenance",
  "Other",
] as const;
export type DepositPauseReason = (typeof DEPOSIT_PAUSE_REASONS)[number];
export const DEPOSIT_PAUSE_NOTE_MAX = 140;

export type DepositPause = { since: string; reason: string; note?: string };

/** The DTF's deposit pause, or null while deposits are open. */
export function depositPause(values: Values): DepositPause | null {
  const since = values.depositsPausedAt;
  if (typeof since !== "string" || Number.isNaN(Date.parse(since))) return null;
  const reason = String(values.depositsPausedReason || "Other");
  const note = typeof values.depositsPausedNote === "string" && values.depositsPausedNote.trim() ? values.depositsPausedNote.trim() : undefined;
  return { since, reason: (DEPOSIT_PAUSE_REASONS as readonly string[]).includes(reason) ? reason : "Other", note };
}

/** Only a deployed, active DTF takes deposits, so only it can pause or reopen them. */
export const canControlDeposits = (farm: Farm) => farm.source !== "local" && farm.status === "ACTIVE";

export function depositPauseError(reason: string, note: string): string | null {
  if (!(DEPOSIT_PAUSE_REASONS as readonly string[]).includes(reason)) return "Choose a reason";
  if (reason === "Other" && !note.trim()) return "Add a short note for subscribers";
  if (note.trim().length > DEPOSIT_PAUSE_NOTE_MAX) return `Keep the note under ${DEPOSIT_PAUSE_NOTE_MAX} characters`;
  return null;
}

export function pauseDeposits(farm: Farm, reason: string, note = "", now = new Date()): Farm {
  if (!canControlDeposits(farm)) throw new Error("Only a live DTF can pause deposits.");
  if (depositPause(farm.values)) throw new Error("Deposits are already paused.");
  const error = depositPauseError(reason, note);
  if (error) throw new Error(error);
  const values: Values = { ...farm.values, depositsPausedAt: now.toISOString(), depositsPausedReason: reason };
  if (note.trim()) values.depositsPausedNote = note.trim();
  else delete values.depositsPausedNote;
  return logActivity({ ...farm, values }, { kind: "deposits", title: "Deposits paused", detail: reason }, now);
}

export function resumeDeposits(farm: Farm, now = new Date()): Farm {
  if (!canControlDeposits(farm)) throw new Error("Only a live DTF can reopen deposits.");
  if (!depositPause(farm.values)) throw new Error("Deposits are already open.");
  const values: Values = { ...farm.values };
  delete values.depositsPausedAt;
  delete values.depositsPausedReason;
  delete values.depositsPausedNote;
  return logActivity({ ...farm, values }, { kind: "deposits", title: "Deposits reopened" }, now);
}
