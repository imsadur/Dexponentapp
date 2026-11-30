"use client";
import { ArrowRight, Check, LockSimple, Plus, Stack, Wallet } from "@phosphor-icons/react";
import Link from "next/link";
import { type ReactNode } from "react";
import { useApp } from "./provider";

/** Sign-in link that returns the user to `path` (defaults to the current page). */
export function signInHref(path?: string) {
  const next = path ?? (typeof window === "undefined" ? "/app/dashboard/" : window.location.pathname + window.location.search);
  return `/login/?next=${encodeURIComponent(next)}`;
}

type Secondary = { label: string; href: string };

/**
 * Visitor state for pages that need an account. Explains what the page is for and offers one
 * clear next step, plus an optional way to keep exploring.
 */
export function SignInGate({
  title,
  body,
  secondary,
  next,
  children,
}: {
  title: string;
  body: string;
  secondary?: Secondary;
  /** Where to return after sign-in. Defaults to the current page. */
  next?: string;
  children?: ReactNode;
}) {
  return (
    <section className="signin-gate" aria-labelledby="signin-gate-title">
      <span className="signin-gate-icon" aria-hidden="true">
        <LockSimple size={18} />
      </span>
      <h2 id="signin-gate-title">{title}</h2>
      <p>{body}</p>
      <div className="signin-gate-actions">
        <Link className="button primary" href={signInHref(next)}>
          Sign in <ArrowRight size={15} />
        </Link>
        {secondary && (
          <Link className="button" href={secondary.href}>
            {secondary.label}
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}

/**
 * Connects a browser wallet. If none is installed, offers the preview wallet so the flow can
 * still be explored in this environment.
 */
export function ConnectWalletButton({ className = "button primary", label = "Connect wallet" }: { className?: string; label?: string }) {
  const app = useApp();
  return (
    <span className="connect-wallet">
      <button type="button" className={className} onClick={() => app.connect()} disabled={app.connecting}>
        {app.connecting ? "Check your wallet…" : label}
      </button>
      {app.walletError && (
        <small className="connect-wallet-error" role="alert">
          {app.walletError.startsWith("No browser wallet") ? "No wallet found." : app.walletError}{" "}
          <button type="button" className="text-link" onClick={app.connectDemo}>
            Use preview wallet
          </button>
        </small>
      )}
    </span>
  );
}

/**
 * Manager pages with nothing to list yet: one flat card with a clear next action on the left and
 * the path to a live DTF on the right, ticking off what's already done (wallet, draft, access).
 */
export function ManagerNudge({ connected }: { connected: boolean }) {
  const app = useApp();
  const drafts = connected ? app.myFarms.filter((f) => f.status === "DRAFT" || f.status === "SIMULATION").length : 0;
  const copy = !connected
    ? { title: "Your DTFs will show here", body: "Connect the wallet you manage DTFs from to see their TVL, flows and fees in one place." }
    : drafts
      ? { title: "Finish your first DTF", body: `You have ${drafts} draft${drafts === 1 ? "" : "s"} in progress. Pick up where you left off and go live.` }
      : { title: "Launch your first DTF", body: "Pick a strategy type, set your fees and terms, and go live. Most of the setup is done for you." };
  return (
    <div className="connect-empty" aria-label="Get started managing DTFs">
      <span className="connect-empty-icon" aria-hidden="true">
        <Stack size={20} />
      </span>
      <h3>{copy.title}</h3>
      <p>{copy.body}</p>
      <div className="connect-empty-actions">
        {!connected ? (
          <ConnectWalletButton />
        ) : drafts ? (
          <>
            <Link className="button primary" href="/app/farms/drafts/">
              Continue draft
            </Link>
            <Link className="button" href="/app/farms/new/">
              Start a new DTF
            </Link>
          </>
        ) : (
          <Link className="button primary" href="/app/farms/new/">
            <Plus size={15} /> Create DTF
          </Link>
        )}
      </div>
    </div>
  );
}

/** Full-page state for a manager page that needs a connected wallet. */
export function WalletGate({ title, body, secondary }: { title: string; body: string; secondary?: Secondary }) {
  return (
    <section className="signin-gate" aria-labelledby="wallet-gate-title">
      <span className="signin-gate-icon" aria-hidden="true">
        <Wallet size={18} />
      </span>
      <h2 id="wallet-gate-title">{title}</h2>
      <p>{body}</p>
      <div className="signin-gate-actions">
        <ConnectWalletButton />
        {secondary && (
          <Link className="button" href={secondary.href}>
            {secondary.label}
          </Link>
        )}
      </div>
    </section>
  );
}

/** Centered empty card: icon tile, title, one line, up to two actions and an optional footnote. */
export function EmptyPanel({ icon, title, body, children, note }: { icon: ReactNode; title: string; body: string; children?: ReactNode; note?: string }) {
  return (
    <section className="empty-panel" aria-label={title}>
      <span className="empty-panel-icon" aria-hidden="true">{icon}</span>
      <h2>{title}</h2>
      <p>{body}</p>
      {children && <div className="connect-empty-actions">{children}</div>}
      {note && <small>{note}</small>}
    </section>
  );
}
