"use client";
import { LockSimple } from "@phosphor-icons/react";
import Link from "next/link";
import { useEffect, useRef } from "react";
import { signInHref } from "./sign-in-gate";

/**
 * "Log in first" popup for actions that need an account, like creating a DTF.
 * Login goes to the sign-in page and returns to `next` afterwards.
 */
export function SignInDialog({ message, next, onClose }: { message: string; next: string; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current;
    el?.showModal();
    return () => el?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="signin-dialog"
      aria-labelledby="signin-dialog-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <span className="signin-dialog-icon" aria-hidden="true">
        <LockSimple size={22} />
      </span>
      <h2 id="signin-dialog-title">{message}</h2>
      <div className="signin-dialog-actions">
        <button type="button" className="button" onClick={onClose}>
          Cancel
        </button>
        <Link className="button primary" href={signInHref(next)}>
          Login
        </Link>
      </div>
    </dialog>
  );
}

export type LoginPrompt = { message: string; next: string };
export const LOGIN_PROMPT_EVENT = "fm:login-prompt";

/**
 * Pages that need an account, and the message to show a signed-out user who tries to open them.
 * Trade, swap and bridge are gated only when acting for a DTF (`?farm=`); the wallet Swap page
 * and public pages stay open.
 */
export function loginMessageFor(pathname: string, params: URLSearchParams): string | null {
  const path = pathname.endsWith("/") ? pathname : `${pathname}/`;
  if (path.startsWith("/app/farms/new/")) return "You need to log in to deploy a DTF";
  if (path.startsWith("/app/trade/")) return "You need to log in to trade";
  if (path.startsWith("/app/swap/") && params.get("farm")) return "You need to log in to trade";
  if (path.startsWith("/app/bridge/") && params.get("farm")) return "You need to log in to move funds";
  return null;
}

/** Ask a signed-out user to log in before an action (opens the popup). */
export function requestLogin(message: string, next?: string) {
  const here = next ?? window.location.pathname + window.location.search;
  window.dispatchEvent(new CustomEvent<LoginPrompt>(LOGIN_PROMPT_EVENT, { detail: { message, next: here } }));
}
