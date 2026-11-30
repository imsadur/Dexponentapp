"use client";
import { ArrowRight, Check, EnvelopeSimple, ShieldCheck, X } from "@phosphor-icons/react";
import Link from "next/link";
import { useEffect, useRef, type ReactNode } from "react";
import type { AccessStatus } from "@/domain/notifications";
import { ConnectWalletButton } from "./sign-in-gate";

export type LaunchReadiness = { signedIn: boolean; wallet: boolean; access: AccessStatus };

/** Everything a manager needs before a DTF can go live. */
export const readyToLaunch = (r: LaunchReadiness) => r.signedIn && r.wallet && r.access === "granted";

/** Where to request DTF access, returning to `next` afterwards. Signs in first when needed. */
export function accessRequestHref(next: string, signedIn: boolean) {
  const access = `/app/access/?next=${encodeURIComponent(next)}`;
  return signedIn ? access : `/login/?next=${encodeURIComponent(access)}`;
}

/** How long Dexponent's manager review usually takes. Shown in the timeline. */
const REVIEW_TIME = "Usually 2–3 business days";

type StepState = "done" | "current" | "todo";
type Step = { title: string; detail?: ReactNode; state: StepState };

/**
 * Shown when a manager tries to deploy before they're verified. The draft is already saved; this
 * lays out the path to launch as a timeline (sign in → wallet → request access → review → deploy)
 * and offers the one next action.
 */
export function LaunchGate({
  open,
  onClose,
  dtfName,
  draftHref,
  readiness,
  wallet,
  email,
}: {
  open: boolean;
  onClose: () => void;
  dtfName: string;
  /** Where to come back to after onboarding. */
  draftHref: string;
  readiness: LaunchReadiness;
  /** Connected wallet address, shown on the wallet step. */
  wallet?: string | null;
  /** Where approval is emailed, when the session has one. */
  email?: string;
}) {
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    close.current?.focus();
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open) return null;

  const name = dtfName.trim() || "your DTF";
  const requested = readiness.access === "requested";
  const granted = readiness.access === "granted";
  const rejected = readiness.access === "rejected";
  const done = [readiness.signedIn, readiness.wallet, requested || granted, granted, false];
  const current = done.findIndex((d) => !d);
  const state = (i: number): StepState => (done[i] ? "done" : i === current ? "current" : "todo");

  const steps: Step[] = [
    { title: readiness.signedIn ? "Signed in" : "Sign in", state: state(0) },
    {
      title: readiness.wallet ? "Wallet connected" : "Connect your wallet",
      detail: wallet ? <code>{`${wallet.slice(0, 6)}…${wallet.slice(-4)}`}</code> : "The wallet you'll manage the DTF from",
      state: state(1),
    },
    {
      title: rejected ? "Update your request" : requested || granted ? "Access requested" : "Request DTF access",
      detail: rejected ? "Not approved. See the reviewer's note" : requested || granted ? "Submitted" : "About 5 minutes",
      state: state(2),
    },
    { title: "Dexponent review", detail: granted ? "Approved" : REVIEW_TIME, state: state(3) },
    { title: `Deploy ${name}`, detail: "One click once approved", state: state(4) },
  ];

  const accessHref = accessRequestHref(draftHref, readiness.signedIn);
  const cta =
    current === 0 ? (
      <Link className="button primary" href={`/login/?next=${encodeURIComponent(draftHref)}`}>
        Sign in <ArrowRight size={15} />
      </Link>
    ) : current === 1 ? (
      <ConnectWalletButton />
    ) : current === 2 ? (
      <Link className="button primary" href={accessHref}>
        {rejected ? "Update request" : "Request access"} <ArrowRight size={15} />
      </Link>
    ) : (
      <Link className="button primary" href={accessHref}>
        View request <ArrowRight size={15} />
      </Link>
    );

  const title = requested ? `${name} is waiting on review` : rejected ? `Access needed to launch ${name}` : `Get verified to launch ${name}`;
  const body = rejected
    ? `Your last access request wasn't approved. Update it with the details the reviewer asked for and resubmit. ${name} stays saved.`
    : requested
    ? `Your access request is with Dexponent. Reviews usually take 2–3 business days, and ${name} is saved and ready to deploy once you're approved.`
    : `Dexponent verifies every fund manager before their first DTF goes live. The request takes about 5 minutes, and reviews usually take 2–3 business days. Your draft is saved.`;

  return (
    <div className="signin-modal-root">
      <button className="signin-modal-scrim" aria-label="Close" tabIndex={-1} onClick={onClose} />
      <div className="signin-modal launch-gate" role="dialog" aria-modal="true" aria-labelledby="launch-gate-title">
        <button ref={close} className="launch-gate-close" aria-label="Close" onClick={onClose}>
          <X size={16} />
        </button>
        <span className="launch-gate-icon" aria-hidden="true">
          <ShieldCheck size={24} />
        </span>
        <h2 id="launch-gate-title">{title}</h2>
        <p className="launch-gate-body">{body}</p>
        <ol className="launch-timeline" aria-label="Path to launch">
          {steps.map((step, i) => (
            <li key={i} className={step.state} aria-current={step.state === "current" ? "step" : undefined}>
              <span className="launch-timeline-mark" aria-hidden="true">
                {step.state === "done" ? <Check size={13} weight="bold" /> : i + 1}
              </span>
              <span className="launch-timeline-copy">
                <strong>{step.title}</strong>
                {step.detail && <small>{step.detail}</small>}
              </span>
              <span className="sr-only">{step.state === "done" ? "(done)" : step.state === "current" ? "(next step)" : "(to do)"}</span>
            </li>
          ))}
        </ol>
        <div className="launch-gate-actions">
          {cta}
          <button className="button" onClick={onClose}>
            Back to review
          </button>
        </div>
        <p className="launch-gate-foot">
          <EnvelopeSimple size={15} aria-hidden="true" />
          {email ? <>We&apos;ll email {email} when you&apos;re approved.</> : <>We&apos;ll email you when you&apos;re approved.</>}
        </p>
      </div>
    </div>
  );
}
