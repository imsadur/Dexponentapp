"use client";
import { ArrowsClockwise, Sparkle } from "@phosphor-icons/react";
import { useState } from "react";
import { PROFILE_LIMITS, profileFieldErrors } from "@/domain/profile";
import { walletIdentity } from "@/domain/wallet-account";
import { Avatar } from "./profile-settings";
import { useApp } from "./provider";
import { Modal } from "./ui";

/** Shown once, right after a wallet's first connect created its account: keep or change the random name and avatar. */
export function WalletWelcome() {
  const app = useApp();
  // Wait until the new account's profile has loaded, so the dialog opens with its name and avatar.
  if (!app.newAccount || app.session?.method !== "wallet" || !app.userProfile.displayName) return null;
  return <WelcomeDialog key={app.session.identifier} address={app.session.identifier} initialName={app.userProfile.displayName} initialAvatar={app.userProfile.avatar} />;
}

function WelcomeDialog({ address, initialName, initialAvatar }: { address: string; initialName: string; initialAvatar: string }) {
  const app = useApp();
  const [name, setName] = useState(initialName);
  const [avatar, setAvatar] = useState(initialAvatar);
  const [salt, setSalt] = useState(0);
  const [error, setError] = useState("");

  function shuffle() {
    const next = walletIdentity(address, String(salt + 1));
    setSalt((s) => s + 1);
    setName(next.name);
    setAvatar(next.avatar);
    setError("");
  }
  function save() {
    const next = { ...app.userProfile, displayName: name.trim(), avatar };
    const e = profileFieldErrors(next).displayName;
    if (e) return setError(e);
    app.saveUserProfile(next);
    app.signIn({ ...app.session!, name: next.displayName });
    app.dismissNewAccount();
    app.toast(`Welcome, ${next.displayName}.`);
  }

  return (
    <Modal title="Your account is ready" onClose={app.dismissNewAccount} className="ww">
      <p className="ww-lead">
        <Sparkle size={14} weight="fill" aria-hidden="true" /> We created an account for <span className="mono">{address.slice(0, 6)}…{address.slice(-4)}</span>. No signature needed.
      </p>
      <div className="ww-id">
        <Avatar name={name || "?"} src={avatar} size={72} />
        <button type="button" className="button small" onClick={shuffle}>
          <ArrowsClockwise size={14} /> Shuffle
        </button>
      </div>
      <label className="field">
        <span>Display name</span>
        <input value={name} maxLength={PROFILE_LIMITS.displayName} aria-invalid={!!error} onChange={(e) => { setName(e.target.value); setError(""); }} onKeyDown={(e) => e.key === "Enter" && save()} />
      </label>
      {error && <p className="field-error">{error}</p>}
      <p className="ww-note">Shown on your DTFs and activity. Change it, your avatar and your bio anytime in Settings → Profile.</p>
      <div className="modal-actions">
        <button type="button" className="button" onClick={app.dismissNewAccount}>Skip</button>
        <button type="button" className="button primary" onClick={save}>Continue</button>
      </div>
    </Modal>
  );
}
