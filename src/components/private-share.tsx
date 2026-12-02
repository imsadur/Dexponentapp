"use client";
import { Check, Copy, EnvelopeSimple, LockSimple, ShareNetwork, Trash } from "@phosphor-icons/react";
import Link from "next/link";
import { useState } from "react";
import { isValidInviteEmail, parseSharedWith } from "@/domain/dtf";
import { strategyHref } from "@/domain/routes";
import type { Farm } from "@/domain/strategy";
import { useApp } from "./provider";
import { signInHref } from "./sign-in-gate";
import { Modal } from "./ui";

/**
 * Sharing a private DTF: the manager invites people by email. The link only opens for the
 * manager and for invited people signed in with that email; anyone else sees a private notice.
 * Preview: the invite list is saved on the DTF in this browser; no email is sent.
 */
export function PrivateShareButton({ farm }: { farm: Farm }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="button small dtfd-share-btn" aria-label="Share this private DTF" title="Share privately" onClick={() => setOpen(true)}>
        <ShareNetwork size={16} />
      </button>
      {open && <PrivateShareDialog farm={farm} onClose={() => setOpen(false)} />}
    </>
  );
}

function PrivateShareDialog({ farm, onClose }: { farm: Farm; onClose: () => void }) {
  const app = useApp();
  const current = app.farms.find((f) => f.id === farm.id) ?? farm;
  const invited = parseSharedWith(current.values.sharedWith);
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const link = typeof window === "undefined" ? strategyHref(farm.id) : new URL(strategyHref(farm.id), window.location.origin).toString();

  function save(next: string[]) {
    app.saveFarm({ ...current, values: { ...current.values, sharedWith: JSON.stringify(next) } });
  }
  function invite() {
    const e = email.trim().toLowerCase();
    if (!isValidInviteEmail(e)) return setError("Enter a valid email address.");
    if (invited.includes(e)) return setError("This person already has access.");
    save([...invited, e]);
    setEmail("");
    setError("");
    app.notify({ kind: "success", title: "Access shared", body: `${e} can now open ${farm.name || "this DTF"} after signing in.` });
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      app.toast("Couldn't copy the link. Select it and copy manually.");
    }
  }

  return (
    <Modal title="Share private DTF" onClose={onClose} className="pshare-modal">
      <p className="pshare-intro">
        <LockSimple size={15} aria-hidden="true" /> Only people you invite can open this DTF. They must sign in with the email you add here.
      </p>
      <form
        className="pshare-add"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          invite();
        }}
      >
        <label className="pshare-input">
          <EnvelopeSimple size={16} aria-hidden="true" />
          <input
            type="email"
            aria-label="Email to invite"
            placeholder="name@example.com"
            value={email}
            autoFocus
            aria-invalid={Boolean(error)}
            onChange={(e) => {
              setEmail(e.target.value);
              setError("");
            }}
          />
        </label>
        <button type="submit" className="button primary" disabled={!email.trim()}>
          Share
        </button>
      </form>
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}

      <div className="pshare-list">
        <span className="pshare-label">People with access</span>
        <ul>
          <li className="owner">
            <span className="pshare-avatar" aria-hidden="true">
              {(app.profile.name || "You").slice(0, 1).toUpperCase()}
            </span>
            <span>
              <strong>You</strong>
              <small>Manager</small>
            </span>
          </li>
          {invited.map((e) => (
            <li key={e}>
              <span className="pshare-avatar" aria-hidden="true">
                {e.slice(0, 1).toUpperCase()}
              </span>
              <span>
                <strong>{e}</strong>
                <small>Can view and deposit</small>
              </span>
              <button type="button" className="pshare-remove" aria-label={`Remove access for ${e}`} title="Remove access" onClick={() => save(invited.filter((x) => x !== e))}>
                <Trash size={15} />
              </button>
            </li>
          ))}
        </ul>
        {invited.length === 0 && <small className="pshare-empty">No one invited yet.</small>}
      </div>

      <div className="pshare-link">
        <span className="mono">{link.replace(/^https?:\/\//, "")}</span>
        <button type="button" className="button small" onClick={copy}>
          {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? "Copied" : "Copy link"}
        </button>
      </div>
      <p className="pshare-fine">The link only works for the people above. Preview: invites are saved in this browser and no email is sent.</p>
    </Modal>
  );
}

/** Marks a private DTF (visible only to its manager and invited people). */
export function PrivateTag() {
  return (
    <span className="dtf-private" title="Private: only the manager and invited people can see this DTF">
      <LockSimple size={11} weight="bold" aria-hidden="true" /> Private
    </span>
  );
}

/** Shown when someone opens a private DTF they weren't invited to. */
export function PrivateDtfGate({ signedIn }: { signedIn: boolean }) {
  return (
    <section className="err-page in-app pshare-gate" aria-labelledby="private-title">
      <span className="pshare-gate-icon" aria-hidden="true">
        <LockSimple size={26} />
      </span>
      <h1 id="private-title">This DTF is private</h1>
      <p>{signedIn ? "Your account hasn't been invited. Ask the manager to share it with the email you signed in with." : "Only invited people can open it. Sign in with the email the manager invited."}</p>
      {signedIn ? (
        <Link className="button primary" href="/app/strategies/">
          Explore DTFs
        </Link>
      ) : (
        <Link className="button primary" href={signInHref()}>
          Sign in
        </Link>
      )}
    </section>
  );
}

