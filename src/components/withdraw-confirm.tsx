"use client";
import { ArrowLeft, Fingerprint, ShieldCheck } from "@phosphor-icons/react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { formatDate } from "@/domain/format";
import { formatCooldown, formatFeePct } from "@/domain/fees";
import { logEvent, verifyTotp } from "@/domain/security";
import type { WithdrawalKind, WithdrawalQuote } from "@/domain/withdrawals";
import { useApp } from "./provider";
import { assertPasskey, useSecurity } from "./security-settings";
import { Modal } from "./ui";
import { usdAsToken } from "./dtf-shared";

type Props = {
  dtfName: string;
  asset: string;
  network: string;
  kind: WithdrawalKind;
  amount: number;
  quote: WithdrawalQuote;
  cooldownDays: number;
  /** Runs once the LP has confirmed and verified. */
  onConfirm: () => void;
  onClose: () => void;
};

/** Amounts here are USD; they're shown in the deposit token (1:1 for stablecoins). */
const money = (usd: number, asset: string) => usdAsToken(usd, asset);

/** Preview stand-in for an emailed code: six random digits. */
const newEmailCode = () => String(crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000).padStart(6, "0");

const maskEmail = (email: string) => {
  const [name, domain] = email.split("@");
  return domain ? `${name.slice(0, 1)}${"•".repeat(Math.max(2, Math.min(6, name.length - 1)))}@${domain}` : email;
};

/**
 * Withdrawal confirmation: every charge listed separately with the approximate payout, then a
 * second step that verifies the LP (authenticator, passkey, or an emailed code) before anything is recorded.
 */
export function WithdrawConfirmDialog({ dtfName, asset, network, kind, amount, quote, cooldownDays, onConfirm, onClose }: Props) {
  const [step, setStep] = useState<"review" | "verify">("review");
  return (
    <Modal title={step === "review" ? "Confirm withdrawal" : "Verify it's you"} onClose={onClose} className="wd-confirm">
      {step === "review" ? (
        <Review {...{ dtfName, asset, network, kind, amount, quote, cooldownDays }} onNext={() => setStep("verify")} onClose={onClose} />
      ) : (
        <Verify asset={asset} net={quote.netUsd} onBack={() => setStep("review")} onVerified={onConfirm} />
      )}
    </Modal>
  );
}

function Review({
  dtfName,
  asset,
  network,
  kind,
  amount,
  quote,
  cooldownDays,
  onNext,
  onClose,
}: Omit<Props, "onConfirm"> & { onNext: () => void }) {
  const instant = kind === "instant";
  return (
    <>
      <p className="wd-confirm-lead">
        {instant ? "Instant withdrawal" : "Standard withdrawal"} from <strong>{dtfName}</strong> on {network}.
      </p>
      <dl className="wd-confirm-rows">
        <div>
          <dt>Withdrawal amount</dt>
          <dd>{money(amount, asset)}</dd>
        </div>
        {quote.parts.map((part) => (
          <div key={part.label}>
            <dt>
              {part.label} <small>{formatFeePct(part.pct)}</small>
            </dt>
            <dd>−{money((amount * part.pct) / 100, asset)}</dd>
          </div>
        ))}
        <div>
          <dt>
            Network fee <small>estimated</small>
          </dt>
          <dd>−{money(quote.gasUsd, asset)}</dd>
        </div>
        <div className="wd-confirm-total">
          <dt>Approx. you get</dt>
          <dd>≈ {money(quote.netUsd, asset)}</dd>
        </div>
      </dl>
      <p className="wd-confirm-note">
        {instant
          ? "Ready to claim right after you confirm. "
          : `Ready to claim by ${formatDate(Date.now() + cooldownDays * 86_400_000)} (${formatCooldown(cooldownDays)} cooldown). `}
        The final amount can differ slightly: it follows the share price when the withdrawal settles and the network fee at that time.
      </p>
      <div className="modal-actions">
        <button type="button" className="button" onClick={onClose}>
          Cancel
        </button>
        <button type="button" className="button primary" onClick={onNext} autoFocus>
          Confirm withdrawal
        </button>
      </div>
    </>
  );
}

function Verify({ asset, net, onBack, onVerified }: { asset: string; net: number; onBack: () => void; onVerified: () => void }) {
  const app = useApp();
  const [settings, update] = useSecurity();
  const useApp2fa = Boolean(settings.totp);
  const email = app.session?.method === "email" ? app.session.identifier : null;
  const [emailCode, setEmailCode] = useState(newEmailCode);
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [resent, setResent] = useState(false);

  useEffect(() => setError(""), [code]);

  function done() {
    update((s) => logEvent(s, "verify_ok", "Withdrawal"));
    onVerified();
  }
  async function check() {
    if (code.length !== 6 || busy) return;
    setBusy(true);
    const ok = useApp2fa && settings.totp ? await verifyTotp(settings.totp.secret, code) : code === emailCode;
    setBusy(false);
    if (ok) return done();
    update((s) => logEvent(s, "verify_failed", "Withdrawal"));
    setError(useApp2fa ? "That code didn't match. Use the current code from your authenticator app." : "That code didn't match. Check the code and try again.");
  }
  async function passkey() {
    setError("");
    try {
      const used = await assertPasskey(settings.passkeys.map((p) => p.id));
      if (!used || !settings.passkeys.some((p) => p.id === used)) throw new Error("unknown");
      done();
    } catch {
      setError("Passkey check was cancelled or didn't match. Try again or use a code.");
    }
  }

  return (
    <>
      <p className="sec-verify-reason">
        <ShieldCheck size={18} aria-hidden="true" /> Withdraw ≈ {money(net, asset)}
      </p>
      <form
        className="sec-code-form"
        onSubmit={(e) => {
          e.preventDefault();
          void check();
        }}
      >
        <label className="field">
          <span>
            {useApp2fa
              ? "6-digit code from your authenticator app"
              : email
                ? `6-digit code sent to ${maskEmail(email)}`
                : "6-digit verification code"}
          </span>
          <input
            className="sec-code-input"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            autoFocus
            value={code}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? "wd-verify-error" : undefined}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
          />
        </label>
      </form>
      {!useApp2fa && (
        <p className="wd-confirm-preview">
          Preview: no email is sent. Your code is <strong>{emailCode}</strong>.{" "}
          <button
            type="button"
            className="text-link"
            onClick={() => {
              setEmailCode(newEmailCode());
              setCode("");
              setResent(true);
            }}
          >
            {resent ? "Resent" : "Resend code"}
          </button>
        </p>
      )}
      {settings.passkeys.length > 0 && (
        <button type="button" className="button sec-passkey-btn" onClick={() => void passkey()}>
          <Fingerprint size={18} aria-hidden="true" /> Use a passkey
        </button>
      )}
      {error && (
        <p className="field-error" id="wd-verify-error" role="alert">
          {error}
        </p>
      )}
      {!useApp2fa && (
        <p className="sec-fine">
          Prefer an authenticator app? <Link href="/app/settings/security/">Set it up in Security</Link>.
        </p>
      )}
      <div className="modal-actions">
        <button type="button" className="button" onClick={onBack}>
          <ArrowLeft size={15} aria-hidden="true" /> Back
        </button>
        <button type="button" className="button primary" onClick={() => void check()} disabled={code.length !== 6 || busy}>
          {busy ? "Checking…" : "Verify and withdraw"}
        </button>
      </div>
    </>
  );
}
