"use client";
import {
  ArrowSquareOut,
  CheckCircle,
  Copy,
  Desktop,
  DeviceMobile,
  Fingerprint,
  Globe,
  Key,
  LockKey,
  MagnifyingGlass,
  Password,
  ShieldCheck,
  ShieldWarning,
  SignOut,
  Timer,
  Trash,
  Warning,
  WarningCircle,
  XCircle,
} from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  EVENT_LABEL,
  IDLE_OPTIONS,
  OFFICIAL_DOMAINS,
  SECURITY_CHANGE_EVENT,
  checkAddress,
  emptySecurity,
  groupSecret,
  hasVerifier,
  isOfficialHost,
  logEvent,
  newTotpSecret,
  otpauthUri,
  parseSecurity,
  phishingCodeError,
  securityChecks,
  securityKey,
  securityScore,
  verifyTotp,
  type SecurityEventKind,
  type SecuritySettings as Settings,
} from "@/domain/security";
import { relativeTime } from "@/domain/notifications";
import { shortAddress } from "@/domain/wallets";
import { isPreviewWallet, useApp } from "./provider";
import { SignInGate } from "./sign-in-gate";
import { Modal } from "./ui";

/* ------------------------------- store ------------------------------- */

function read(identifier: string): Settings {
  try {
    return parseSecurity(localStorage.getItem(securityKey(identifier)));
  } catch {
    return emptySecurity();
  }
}
function write(identifier: string, next: Settings) {
  try {
    localStorage.setItem(securityKey(identifier), JSON.stringify(next));
  } catch {
    /* this visit only */
  }
  window.dispatchEvent(new Event(SECURITY_CHANGE_EVENT));
}

/** Security settings for the signed-in account, kept in sync across components. */
export function useSecurity() {
  const app = useApp();
  const id = app.session?.identifier ?? "";
  const [settings, setSettings] = useState<Settings>(emptySecurity);
  useEffect(() => {
    if (!id) return setSettings(emptySecurity());
    const sync = () => setSettings(read(id));
    sync();
    window.addEventListener(SECURITY_CHANGE_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(SECURITY_CHANGE_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, [id]);
  const update = useCallback(
    (fn: (s: Settings) => Settings) => {
      if (!id) return;
      write(id, fn(read(id)));
    },
    [id],
  );
  return [settings, update, id] as const;
}

/* ------------------------ verification for sensitive actions ------------------------ */

type Pending = { reason: string; force: boolean; resolve: (ok: boolean) => void };
let openVerify: ((p: Pending) => void) | null = null;

/**
 * Asks for an authenticator code or passkey before a sensitive action. Resolves true straight
 * away when the user hasn't turned verification on (or has nothing to verify with).
 * `force` verifies even when the toggle is off (used to turn protections off).
 */
export function verifySensitive(reason: string, opts: { force?: boolean } = {}): Promise<boolean> {
  return new Promise((resolve) => {
    if (!openVerify) return resolve(true);
    openVerify({ reason, force: Boolean(opts.force), resolve });
  });
}

const b64url = (buf: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const fromB64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
const randomBytes = (n: number) => crypto.getRandomValues(new Uint8Array(n));
const passkeysSupported = () => typeof window !== "undefined" && "PublicKeyCredential" in window && Boolean(navigator.credentials);

async function assertPasskey(ids: string[]): Promise<string | null> {
  const cred = (await navigator.credentials.get({
    publicKey: { challenge: randomBytes(32), allowCredentials: ids.map((id) => ({ type: "public-key" as const, id: fromB64url(id) })), userVerification: "preferred", timeout: 60_000 },
  })) as PublicKeyCredential | null;
  return cred ? b64url(cred.rawId) : null;
}

/** Mount once. Shows the verification dialog when verifySensitive() asks for it. */
export function VerifyHost() {
  const [settings, update, id] = useSecurity();
  const [pending, setPending] = useState<Pending | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  useEffect(() => {
    openVerify = (p) => {
      const s = settingsRef.current;
      if (!id || !hasVerifier(s) || (!s.protectActions && !p.force)) return p.resolve(true);
      setCode("");
      setError("");
      setPending(p);
    };
    return () => {
      openVerify = null;
    };
  }, [id]);

  if (!pending) return null;
  const finish = (ok: boolean, kind?: SecurityEventKind) => {
    if (kind) update((s) => logEvent(s, kind, pending.reason));
    pending.resolve(ok);
    setPending(null);
  };
  async function checkCode() {
    if (!settings.totp) return;
    setBusy(true);
    const ok = await verifyTotp(settings.totp.secret, code);
    setBusy(false);
    if (ok) finish(true, "verify_ok");
    else {
      update((s) => logEvent(s, "verify_failed", pending?.reason));
      setError("That code didn't match. Check your authenticator app and try the current code.");
    }
  }
  async function usePasskey() {
    setError("");
    try {
      const used = await assertPasskey(settings.passkeys.map((p) => p.id));
      if (!used || !settings.passkeys.some((p) => p.id === used)) throw new Error("unknown");
      update((s) => ({ ...s, passkeys: s.passkeys.map((p) => (p.id === used ? { ...p, lastUsedAt: new Date().toISOString() } : p)) }));
      finish(true, "verify_ok");
    } catch {
      setError("Passkey check was cancelled or didn't match. Try again or use your authenticator code.");
    }
  }
  return (
    <Modal title="Confirm it's you" onClose={() => finish(false)} className="sec-verify">
      <p className="sec-verify-reason">
        <ShieldCheck size={18} aria-hidden="true" /> {pending.reason}
      </p>
      {settings.totp && (
        <form
          className="sec-code-form"
          onSubmit={(e) => {
            e.preventDefault();
            void checkCode();
          }}
        >
          <label className="field">
            <span>6-digit code from your authenticator app</span>
            <input
              className="sec-code-input"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              autoFocus
              value={code}
              aria-invalid={Boolean(error)}
              onChange={(e) => {
                setCode(e.target.value.replace(/\D/g, "").slice(0, 6));
                setError("");
              }}
            />
          </label>
          <button type="submit" className="button primary" disabled={code.length !== 6 || busy}>
            {busy ? "Checking…" : "Verify"}
          </button>
        </form>
      )}
      {settings.passkeys.length > 0 && (
        <button type="button" className="button sec-passkey-btn" onClick={() => void usePasskey()}>
          <Fingerprint size={18} /> Use a passkey
        </button>
      )}
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
      <p className="sec-fine">Nothing changes until you confirm.</p>
    </Modal>
  );
}

/** Mount once. Signs the user out after the idle time they chose. */
export function IdleGuard() {
  const app = useApp();
  const router = useRouter();
  const [settings, update] = useSecurity();
  const minutes = app.session ? settings.idleLockMinutes : 0;
  useEffect(() => {
    if (!minutes) return;
    let timer = setTimeout(expire, minutes * 60_000);
    function expire() {
      update((s) => logEvent(s, "signed_out_idle", `${minutes} minutes idle`));
      app.signOut();
      app.toast("Signed out after inactivity. Sign in again to continue.");
      router.push("/login/");
    }
    const reset = () => {
      clearTimeout(timer);
      timer = setTimeout(expire, minutes * 60_000);
    };
    const events = ["pointerdown", "keydown", "scroll", "visibilitychange"] as const;
    events.forEach((e) => window.addEventListener(e, reset, { passive: true }));
    return () => {
      clearTimeout(timer);
      events.forEach((e) => window.removeEventListener(e, reset));
    };
  }, [minutes, app, router, update]);
  return null;
}

/* ------------------------------- page ------------------------------- */

function deviceSummary() {
  if (typeof navigator === "undefined") return { name: "This browser", mobile: false };
  const ua = navigator.userAgent;
  const browser = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "Browser";
  const os = /iPhone|iPad/.test(ua) ? "iOS" : /Android/.test(ua) ? "Android" : /Mac OS X/.test(ua) ? "macOS" : /Windows/.test(ua) ? "Windows" : /Linux/.test(ua) ? "Linux" : "Unknown OS";
  return { name: `${browser} on ${os}`, mobile: /iPhone|Android|iPad/.test(ua) };
}

export function SecurityPanel({ onExport }: { onExport: () => void }) {
  const app = useApp();
  const router = useRouter();
  const [s, update] = useSecurity();
  const [now, setNow] = useState(() => Date.now());
  const [modal, setModal] = useState<"totp" | "phishing" | null>(null);
  const [device, setDevice] = useState({ name: "This browser", mobile: false });
  const [host, setHost] = useState("");
  useEffect(() => {
    setDevice(deviceSummary());
    setHost(window.location.hostname);
    setNow(Date.now());
  }, []);

  if (!app.session)
    return <SignInGate title="Sign in to manage security" body="Set up two-step verification, passkeys and an anti-phishing code for your account." />;

  const checks = securityChecks(s, { emailOnProfile: Boolean(app.userProfile.email) });
  const { score, level } = securityScore(checks);
  const official = host ? isOfficialHost(host) : true;

  async function guarded(reason: string, fn: () => void, force = false) {
    if (await verifySensitive(reason, { force })) fn();
  }
  async function addPasskey() {
    if (!passkeysSupported()) return app.notify({ kind: "error", title: "Passkeys aren't supported here", body: "Use a current browser on a device with Face ID, Touch ID, Windows Hello or a security key." });
    // Browsers only allow passkeys on a domain name (not a raw IP address like 127.0.0.1).
    if (/^[\d.]+$|^\[?[0-9a-f:]+\]?$/i.test(window.location.hostname))
      return app.notify({ kind: "error", title: "Passkeys need a domain name", body: `Open Dexponent at ${OFFICIAL_DOMAINS[0]} (or localhost) to add one.` });
    if (!(await verifySensitive("Add a passkey to your account"))) return;
    try {
      const cred = (await navigator.credentials.create({
        publicKey: {
          challenge: randomBytes(32),
          rp: { name: "Dexponent", id: window.location.hostname },
          user: { id: randomBytes(16), name: app.session!.identifier, displayName: app.userProfile.displayName || app.session!.name },
          pubKeyCredParams: [
            { type: "public-key", alg: -7 },
            { type: "public-key", alg: -257 },
          ],
          authenticatorSelection: { residentKey: "preferred", userVerification: "preferred" },
          excludeCredentials: s.passkeys.map((p) => ({ type: "public-key" as const, id: fromB64url(p.id) })),
          timeout: 60_000,
        },
      })) as PublicKeyCredential | null;
      if (!cred) return;
      const at = new Date().toISOString();
      const name = `${deviceSummary().name} passkey`;
      update((x) => logEvent({ ...x, passkeys: [...x.passkeys, { id: b64url(cred.rawId), name, createdAt: at, lastUsedAt: null }] }, "passkey_added", name));
      app.notify({ kind: "success", title: "Passkey added", body: name });
    } catch (e) {
      const n = (e as Error)?.name;
      app.notify({ kind: "error", title: "Passkey not added", body: n === "NotAllowedError" ? "It was cancelled or timed out. Nothing changed." : n === "InvalidStateError" ? "This device already has a passkey for your account." : "Your device couldn't create a passkey." });
    }
  }

  return (
    <div className="sec">
      {!official && (
        <div className="sec-alert" role="alert">
          <ShieldWarning size={20} aria-hidden="true" />
          <span>
            <strong>This isn&apos;t an official Dexponent address</strong>
            <small>You&apos;re on {host}. Close this tab and open {OFFICIAL_DOMAINS[0]} from your bookmarks. Never sign or enter codes here.</small>
          </span>
        </div>
      )}

      <section className="sec-overview" aria-label="Security overview">
        <div className="sec-score" style={{ ["--score" as string]: `${score}` }} data-level={level}>
          <svg viewBox="0 0 36 36" aria-hidden="true">
            <circle cx="18" cy="18" r="15.9" className="track" />
            <circle cx="18" cy="18" r="15.9" className="bar" pathLength={100} strokeDasharray={`${score} 100`} />
          </svg>
          <span>
            <strong>{score}</strong>
            <small>{level}</small>
          </span>
        </div>
        <div className="sec-overview-copy">
          <h3>Account protection</h3>
          <p>{score >= 80 ? "Your account has strong protection. Keep your authenticator and passkeys safe." : "Turn on the protections below. Two-step verification and a passkey stop most account takeovers."}</p>
          <ul className="sec-checks">
            {checks.map((c) => (
              <li key={c.id} className={c.done ? "done" : ""} title={c.hint}>
                {c.done ? <CheckCircle size={15} weight="fill" aria-hidden="true" /> : <span className="sec-dot" aria-hidden="true" />}
                {c.label}
                <span className="sr-only">{c.done ? " on" : " off"}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <div className="sec-grid">
        <section className="sec-card" aria-labelledby="sec-2fa">
          <header>
            <h3 id="sec-2fa">Two-step verification</h3>
            <p>A second check after sign-in and before sensitive actions.</p>
          </header>
          <div className="sec-row">
            <span className="sec-row-icon" aria-hidden="true">
              <Password size={20} />
            </span>
            <span className="sec-row-copy">
              <strong>
                Authenticator app {s.totp ? <span className="sec-on">On</span> : <span className="sec-off">Off</span>}
              </strong>
              <small>{s.totp ? `Turned on ${relativeTime(Date.parse(s.totp.enabledAt), now).toLowerCase()}. Google Authenticator, Authy, 1Password and others.` : "Time-based codes from Google Authenticator, Authy, 1Password and others."}</small>
            </span>
            {s.totp ? (
              <button
                type="button"
                className="button small sec-danger"
                onClick={() =>
                  void guarded(
                    "Turn off your authenticator app",
                    () => update((x) => logEvent({ ...x, totp: null, protectActions: x.passkeys.length ? x.protectActions : false }, "totp_off")),
                    true,
                  )
                }
              >
                Turn off
              </button>
            ) : (
              <button type="button" className="button small primary" onClick={() => setModal("totp")}>
                Set up
              </button>
            )}
          </div>
          <div className="sec-row">
            <span className="sec-row-icon" aria-hidden="true">
              <Fingerprint size={20} />
            </span>
            <span className="sec-row-copy">
              <strong>
                Passkeys {s.passkeys.length ? <span className="sec-on">{s.passkeys.length} added</span> : <span className="sec-off">None</span>}
              </strong>
              <small>Face ID, Touch ID, Windows Hello or a security key. Passkeys can&apos;t be phished: they only work on Dexponent.</small>
            </span>
            <button type="button" className="button small" onClick={() => void addPasskey()}>
              Add passkey
            </button>
          </div>
          {s.passkeys.length > 0 && (
            <ul className="sec-sublist">
              {s.passkeys.map((p) => (
                <li key={p.id}>
                  <Key size={15} aria-hidden="true" />
                  <span>
                    <strong>{p.name}</strong>
                    <small>
                      Added {relativeTime(Date.parse(p.createdAt), now).toLowerCase()}
                      {p.lastUsedAt ? ` · used ${relativeTime(Date.parse(p.lastUsedAt), now).toLowerCase()}` : " · not used yet"}
                    </small>
                  </span>
                  <button
                    type="button"
                    className="sec-icon"
                    aria-label={`Remove ${p.name}`}
                    onClick={() =>
                      void guarded(
                        `Remove the passkey “${p.name}”`,
                        () => update((x) => logEvent({ ...x, passkeys: x.passkeys.filter((k) => k.id !== p.id), protectActions: x.totp || x.passkeys.length > 1 ? x.protectActions : false }, "passkey_removed", p.name)),
                        true,
                      )
                    }
                  >
                    <Trash size={15} />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <label className={`sec-toggle ${hasVerifier(s) ? "" : "disabled"}`}>
            <input
              type="checkbox"
              checked={s.protectActions && hasVerifier(s)}
              disabled={!hasVerifier(s)}
              onChange={(e) => {
                const on = e.target.checked;
                void guarded(on ? "Turn on verification for sensitive actions" : "Turn off verification for sensitive actions", () => update((x) => logEvent({ ...x, protectActions: on }, on ? "protect_on" : "protect_off")), true);
              }}
            />
            <span>
              <strong>Verify sensitive actions</strong>
              <small>{hasVerifier(s) ? "Ask for a code or passkey before team changes, adding or removing wallets, and changing security settings." : "Set up an authenticator app or passkey first."}</small>
            </span>
          </label>
        </section>

        <section className="sec-card" aria-labelledby="sec-phish">
          <header>
            <h3 id="sec-phish">Anti-phishing code</h3>
            <p>A word only you know. Real Dexponent emails and in-app notices always show it.</p>
          </header>
          {s.antiPhishingCode ? (
            <div className="sec-code-show">
              <span className="sec-code-chip">{s.antiPhishingCode}</span>
              <span className="sec-row-actions">
                <button type="button" className="button small" onClick={() => void guarded("Change your anti-phishing code", () => setModal("phishing"))}>
                  Change
                </button>
                <button type="button" className="button small sec-danger" onClick={() => void guarded("Remove your anti-phishing code", () => update((x) => logEvent({ ...x, antiPhishingCode: "" }, "phishing_code_removed")))}>
                  Remove
                </button>
              </span>
            </div>
          ) : (
            <button type="button" className="button primary sec-wide" onClick={() => setModal("phishing")}>
              <LockKey size={15} /> Set anti-phishing code
            </button>
          )}
          <ul className="sec-tips">
            <li>
              <Warning size={14} aria-hidden="true" /> No code, or the wrong one? It isn&apos;t us. Don&apos;t click links or sign anything.
            </li>
            <li>
              <Warning size={14} aria-hidden="true" /> Dexponent never asks for your seed phrase, private key or authenticator code by message.
            </li>
          </ul>
        </section>

        <section className="sec-card" aria-labelledby="sec-sessions">
          <header>
            <h3 id="sec-sessions">Sessions</h3>
            <p>Where your account is signed in, and when it signs out on its own.</p>
          </header>
          <div className="sec-row">
            <span className="sec-row-icon" aria-hidden="true">
              {device.mobile ? <DeviceMobile size={20} /> : <Desktop size={20} />}
            </span>
            <span className="sec-row-copy">
              <strong>
                {device.name} <span className="sec-on">This device</span>
              </strong>
              <small>
                Signed in with {app.session.method === "email" ? "email" : app.session.method === "mobile" ? "mobile" : app.session.method === "google" ? "Google" : "X"}
                {app.wallet ? ` · wallet ${shortAddress(app.wallet)}${isPreviewWallet(app.wallet) ? " (preview)" : ""}` : ""}
              </small>
            </span>
            <button
              type="button"
              className="button small"
              onClick={() => {
                update((x) => logEvent(x, "signed_out_device", device.name));
                app.signOut();
                app.toast("Signed out of this device.");
                router.push("/login/");
              }}
            >
              <SignOut size={14} /> Sign out
            </button>
          </div>
          <label className="sec-select">
            <span>
              <Timer size={16} aria-hidden="true" /> Auto sign-out when idle
            </span>
            <select
              value={s.idleLockMinutes}
              onChange={(e) => {
                const m = Number(e.target.value);
                update((x) => logEvent({ ...x, idleLockMinutes: m }, "idle_lock_set", m ? `${m} minutes` : "Never"));
              }}
            >
              {IDLE_OPTIONS.map((m) => (
                <option key={m} value={m}>
                  {m === 0 ? "Never" : m < 60 ? `After ${m} minutes` : `After ${m / 60} hour${m === 60 ? "" : "s"}`}
                </option>
              ))}
            </select>
          </label>
          <p className="sec-fine">Other devices appear here once sign-in runs on Dexponent&apos;s servers. Today each browser holds its own session.</p>
        </section>

        <section className="sec-card" aria-labelledby="sec-wallet">
          <header>
            <h3 id="sec-wallet">Wallet safety</h3>
            <p>Your funds stay in your wallet. These checks stop the common ways people lose them.</p>
          </header>
          <AddressChecker />
          <div className="sec-row">
            <span className="sec-row-icon" aria-hidden="true">
              <ShieldCheck size={20} />
            </span>
            <span className="sec-row-copy">
              <strong>Review token approvals</strong>
              <small>Apps you approved can keep spending your tokens until you revoke them, even after you disconnect.</small>
            </span>
            {app.wallet && !isPreviewWallet(app.wallet) ? (
              <a className="button small" href={`https://revoke.cash/address/${app.wallet}`} target="_blank" rel="noreferrer">
                Check <ArrowSquareOut size={13} />
              </a>
            ) : (
              <span className="sec-fine">Connect a browser wallet</span>
            )}
          </div>
          <div className="sec-row">
            <span className="sec-row-icon" aria-hidden="true">
              <Globe size={20} />
            </span>
            <span className="sec-row-copy">
              <strong>
                Official domains {official ? <span className="sec-on">You&apos;re on one</span> : <span className="sec-bad">Not official</span>}
              </strong>
              <small>{OFFICIAL_DOMAINS.join(" · ")}. Check the part after the first dot; lookalikes such as dexponent-app.com aren&apos;t ours.</small>
            </span>
          </div>
        </section>
      </div>

      <section className="sec-card" aria-labelledby="sec-log">
        <header className="sec-log-head">
          <div>
            <h3 id="sec-log">Security activity</h3>
            <p>Changes to your protections and every verification. Something you don&apos;t recognise? Turn on two-step verification and sign out.</p>
          </div>
          <button type="button" className="button small" onClick={onExport}>
            Export DTF configs
          </button>
        </header>
        {s.events.length ? (
          <ul className="sec-log">
            {s.events.slice(0, 12).map((e) => (
              <li key={e.id} className={e.kind === "verify_failed" ? "bad" : ""}>
                {e.kind === "verify_failed" ? <XCircle size={15} weight="fill" aria-hidden="true" /> : <CheckCircle size={15} weight="fill" aria-hidden="true" />}
                <span>
                  <strong>{EVENT_LABEL[e.kind]}</strong>
                  {e.detail && <small>{e.detail}</small>}
                </span>
                <time dateTime={e.at}>{relativeTime(Date.parse(e.at), now)}</time>
              </li>
            ))}
          </ul>
        ) : (
          <p className="sec-fine">No security activity yet.</p>
        )}
        <p className="sec-fine">Preview: settings and the authenticator secret are kept in this browser. In production they live on Dexponent&apos;s servers and codes are checked there.</p>
      </section>

      {modal === "totp" && <TotpSetup onClose={() => setModal(null)} />}
      {modal === "phishing" && <PhishingCodeModal current={s.antiPhishingCode} onClose={() => setModal(null)} />}
    </div>
  );
}

function TotpSetup({ onClose }: { onClose: () => void }) {
  const app = useApp();
  const [, update] = useSecurity();
  const [secret] = useState(newTotpSecret);
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const account = app.userProfile.email || app.session?.identifier || "account";
  const uri = otpauthUri(secret, account);
  async function confirm() {
    if (!(await verifyTotp(secret, code))) return setError("That code didn't match. Make sure your phone's time is set automatically, then enter the current code.");
    update((s) => logEvent({ ...s, totp: { secret, enabledAt: new Date().toISOString() } }, "totp_on"));
    app.notify({ kind: "success", title: "Authenticator app on", body: "You'll enter a code for sensitive actions once you turn that on." });
    onClose();
  }
  return (
    <Modal title="Set up authenticator app" onClose={onClose} className="sec-modal">
      <ol className="sec-steps">
        <li>
          <strong>Add Dexponent to your authenticator app</strong>
          <small>On your phone, open the app, choose “Enter a setup key” and type this key. On this device you can open it directly.</small>
          <div className="sec-secret">
            <code aria-label="Setup key">{groupSecret(secret)}</code>
            <button
              type="button"
              className="sec-icon"
              aria-label={copied ? "Key copied" : "Copy setup key"}
              onClick={() =>
                navigator.clipboard?.writeText(secret).then(() => {
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1500);
                })
              }
            >
              {copied ? <CheckCircle size={16} /> : <Copy size={16} />}
            </button>
          </div>
          <a className="text-link" href={uri}>
            Open in authenticator app
          </a>
          <small className="sec-fine">Account: {account} · Type: time-based · 6 digits</small>
        </li>
        <li>
          <strong>Enter the 6-digit code it shows</strong>
          <form
            className="sec-code-form"
            onSubmit={(e) => {
              e.preventDefault();
              void confirm();
            }}
          >
            <input
              className="sec-code-input"
              inputMode="numeric"
              autoComplete="one-time-code"
              aria-label="6-digit code"
              maxLength={6}
              value={code}
              aria-invalid={Boolean(error)}
              onChange={(e) => {
                setCode(e.target.value.replace(/\D/g, "").slice(0, 6));
                setError("");
              }}
            />
            <button type="submit" className="button primary" disabled={code.length !== 6}>
              Turn on
            </button>
          </form>
          {error && <small className="field-error">{error}</small>}
        </li>
      </ol>
      <p className="sec-fine">
        <WarningCircle size={13} aria-hidden="true" /> Save the setup key somewhere safe offline. If you lose your phone, it&apos;s how you restore codes.
      </p>
    </Modal>
  );
}

function PhishingCodeModal({ current, onClose }: { current: string; onClose: () => void }) {
  const app = useApp();
  const [, update] = useSecurity();
  const [code, setCode] = useState(current);
  const [touched, setTouched] = useState(false);
  const err = phishingCodeError(code);
  return (
    <Modal title={current ? "Change anti-phishing code" : "Set anti-phishing code"} onClose={onClose} className="sec-modal">
      <form
        className="sec-phish-form"
        onSubmit={(e) => {
          e.preventDefault();
          setTouched(true);
          if (err) return;
          update((s) => logEvent({ ...s, antiPhishingCode: code.trim() }, "phishing_code_set"));
          app.notify({ kind: "success", title: "Anti-phishing code saved", body: `Look for “${code.trim()}” in every Dexponent message.` });
          onClose();
        }}
      >
        <label className="field">
          <span>Your code</span>
          <input value={code} maxLength={20} autoFocus placeholder="e.g. Falcon-27" aria-invalid={touched && Boolean(err)} onChange={(e) => setCode(e.target.value)} />
          {touched && err ? <small className="field-error">{err}</small> : <small className="muted">4–20 letters or numbers. Don&apos;t reuse a password.</small>}
        </label>
        <div className="sec-phish-preview" aria-hidden="true">
          <small>How it appears</small>
          <span>
            <ShieldCheck size={14} /> Dexponent · Your code: <b>{code.trim() || "…"}</b>
          </span>
        </div>
        <div className="modal-actions">
          <button type="button" className="button" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="button primary">
            Save code
          </button>
        </div>
      </form>
    </Modal>
  );
}

/** Paste an address before sending; flags lookalikes of wallets you use (address poisoning). */
function AddressChecker() {
  const app = useApp();
  const [value, setValue] = useState("");
  const known = app.wallets.map((w) => ({ address: w.address, label: w.label }));
  const verdict = value.trim() ? checkAddress(value, known) : null;
  return (
    <div className="sec-addr">
      <label className="sec-addr-input">
        <MagnifyingGlass size={15} aria-hidden="true" />
        <input aria-label="Address to check" placeholder="Paste an address before you send to it" value={value} spellCheck={false} onChange={(e) => setValue(e.target.value.trim())} />
      </label>
      {verdict && (
        <p className={`sec-addr-result ${verdict.kind}`} role="status">
          {verdict.kind === "invalid" && "That isn't a full wallet address (0x followed by 40 characters)."}
          {verdict.kind === "match" && (
            <>
              <CheckCircle size={14} weight="fill" aria-hidden="true" /> Exact match: your wallet “{verdict.label}”.
            </>
          )}
          {verdict.kind === "lookalike" && (
            <>
              <WarningCircle size={14} weight="fill" aria-hidden="true" /> Lookalike of “{verdict.label}”. The start and end match but the middle doesn&apos;t. This is a common scam; don&apos;t send to it. Yours: <span className="mono sec-addr-full">{verdict.real}</span>
            </>
          )}
          {verdict.kind === "unknown" && "Not one of your wallets. Check every character with the recipient before sending."}
        </p>
      )}
    </div>
  );
}
