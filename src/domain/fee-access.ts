import type { Values } from "./strategy";

/**
 * Entry and exit fees are locked by default. A manager requests access, Dexponent reviews it, and only an approved
 * DTF can set them. Stored on the DTF: feeAccess ("requested" | "approved" | "rejected"), feeAccessAt, feeAccessReason.
 * No review service is connected yet, so a request stays "requested"; `?feeAccess=approved` previews the approved state.
 */
export type FeeAccess = "locked" | "requested" | "approved" | "rejected";

export const FEE_ACCESS_REASON_MIN = 20;
export const FEE_ACCESS_REASON_MAX = 400;

export function feeAccessOf(values: Values, previewApproved = false): FeeAccess {
  if (previewApproved) return "approved";
  const s = values.feeAccess;
  return s === "requested" || s === "approved" || s === "rejected" ? s : "locked";
}

export function feeAccessRequestError(reason: string): string | null {
  const r = reason.trim();
  if (r.length < FEE_ACCESS_REASON_MIN) return `Tell us why in at least ${FEE_ACCESS_REASON_MIN} characters.`;
  if (r.length > FEE_ACCESS_REASON_MAX) return `Keep it under ${FEE_ACCESS_REASON_MAX} characters.`;
  return null;
}

/** The values patch that records a request. Fees stay at 0% until it's approved. */
export function requestFeeAccess(values: Values, reason: string, now = new Date()): Values {
  const error = feeAccessRequestError(reason);
  if (error) throw new Error(error);
  const status = feeAccessOf(values);
  if (status === "requested") throw new Error("Your request is already under review.");
  if (status === "approved") throw new Error("Entry and exit fees are already unlocked.");
  return { feeAccess: "requested", feeAccessAt: now.toISOString(), feeAccessReason: reason.trim(), entryFee: 0, exitFee: 0 };
}

/** True when a preview link asks to show the approved state (e.g. for design review). */
export const previewFeeAccess = () => typeof window !== "undefined" && new URLSearchParams(window.location.search).get("feeAccess") === "approved";
