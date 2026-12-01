/**
 * Account security for a non-custodial DTF platform. Patterns from Bybit, Binance and Coinbase
 * (authenticator 2FA, passkeys, anti-phishing code, device control, verification on sensitive
 * actions) and from wallet-first apps like Jupiter (official-domain checks, approval hygiene).
 *
 * Preview: settings and secrets live in this browser per account. In production the TOTP secret
 * and passkey public keys belong on the server, and verification happens there.
 */

export type SecurityEventKind =
  | "totp_on"
  | "totp_off"
  | "passkey_added"
  | "passkey_removed"
  | "phishing_code_set"
  | "phishing_code_removed"
  | "protect_on"
  | "protect_off"
  | "idle_lock_set"
  | "verify_ok"
  | "verify_failed"
  | "signed_out_idle"
  | "signed_out_device";

export type SecurityEvent = { id: string; at: string; kind: SecurityEventKind; detail?: string };
export type Passkey = { id: string; name: string; createdAt: string; lastUsedAt: string | null };
export type SecuritySettings = {
  totp: { secret: string; enabledAt: string } | null;
  passkeys: Passkey[];
  antiPhishingCode: string;
  /** Ask for an authenticator code or passkey before sensitive actions (team, wallets, security). */
  protectActions: boolean;
  /** Sign out after this many idle minutes. 0 = never. */
  idleLockMinutes: number;
  events: SecurityEvent[];
};

export const securityKey = (identifier: string) => `fm:security:${identifier.toLowerCase()}`;
export const SECURITY_CHANGE_EVENT = "fm:security-change";
export const IDLE_OPTIONS = [0, 15, 30, 60, 240] as const;
export const OFFICIAL_DOMAINS = ["dexponent.com", "app.dexponent.com", "dev.dexponent.com", "dexponent-fm.vercel.app"];
const MAX_EVENTS = 50;

export function emptySecurity(): SecuritySettings {
  return { totp: null, passkeys: [], antiPhishingCode: "", protectActions: false, idleLockMinutes: 0, events: [] };
}

export function parseSecurity(raw: string | null): SecuritySettings {
  if (!raw) return emptySecurity();
  try {
    const s = JSON.parse(raw) as Partial<SecuritySettings>;
    const base = emptySecurity();
    return {
      totp: s.totp && typeof s.totp.secret === "string" ? s.totp : null,
      passkeys: Array.isArray(s.passkeys) ? s.passkeys.filter((p) => p && typeof p.id === "string") : [],
      antiPhishingCode: typeof s.antiPhishingCode === "string" ? s.antiPhishingCode : "",
      protectActions: s.protectActions === true,
      idleLockMinutes: IDLE_OPTIONS.includes(s.idleLockMinutes as (typeof IDLE_OPTIONS)[number]) ? (s.idleLockMinutes as number) : base.idleLockMinutes,
      events: Array.isArray(s.events) ? s.events.slice(0, MAX_EVENTS) : [],
    };
  } catch {
    return emptySecurity();
  }
}

export function logEvent(s: SecuritySettings, kind: SecurityEventKind, detail?: string, now = new Date()): SecuritySettings {
  const event: SecurityEvent = { id: `${now.getTime()}-${Math.random().toString(36).slice(2, 6)}`, at: now.toISOString(), kind, detail };
  return { ...s, events: [event, ...s.events].slice(0, MAX_EVENTS) };
}

export const hasVerifier = (s: SecuritySettings) => Boolean(s.totp) || s.passkeys.length > 0;

/* --------------------------- anti-phishing code --------------------------- */

/** 4–20 letters, numbers or - _ . Spaces aren't allowed so the code reads the same everywhere. */
export function phishingCodeError(code: string): string | null {
  const c = code.trim();
  if (c.length < 4 || c.length > 20) return "Use 4 to 20 characters.";
  if (!/^[A-Za-z0-9_.-]+$/.test(c)) return "Use letters, numbers, dashes, dots or underscores.";
  if (/^(dexponent|password|1234|0000|abcd)/i.test(c)) return "Pick something only you would recognise.";
  return null;
}

/* ------------------------------ TOTP (RFC 6238) ------------------------------ */

const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function base32Encode(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let out = "";
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += B32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(text: string): Uint8Array {
  const clean = text.toUpperCase().replace(/[\s=-]/g, "");
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    const i = B32.indexOf(ch);
    if (i < 0) throw new Error("Invalid base32");
    value = (value << 5) | i;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return new Uint8Array(out);
}

/** A new 160-bit secret, base32-encoded (what authenticator apps expect). */
export function newTotpSecret(): string {
  const bytes = new Uint8Array(20);
  crypto.getRandomValues(bytes);
  return base32Encode(bytes);
}

/** Secret shown in groups of four for typing into an authenticator app. */
export const groupSecret = (secret: string) => secret.replace(/(.{4})/g, "$1 ").trim();

export function otpauthUri(secret: string, account: string, issuer = "Dexponent") {
  const label = encodeURIComponent(`${issuer}:${account}`);
  return `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
}

/** HOTP value for a counter (RFC 4226), `digits` long. */
export async function hotp(secret: Uint8Array, counter: number, digits = 6): Promise<string> {
  const msg = new ArrayBuffer(8);
  const view = new DataView(msg);
  view.setUint32(0, Math.floor(counter / 2 ** 32));
  view.setUint32(4, counter >>> 0);
  const key = await crypto.subtle.importKey("raw", secret as BufferSource, { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, msg));
  const offset = mac[mac.length - 1] & 0xf;
  const bin = ((mac[offset] & 0x7f) << 24) | (mac[offset + 1] << 16) | (mac[offset + 2] << 8) | mac[offset + 3];
  return String(bin % 10 ** digits).padStart(digits, "0");
}

export const totpAt = (secret: string, timeMs: number, digits = 6) => hotp(base32Decode(secret), Math.floor(timeMs / 1000 / 30), digits);

/** Accepts the current code or one step either side (clock drift). */
export async function verifyTotp(secret: string, code: string, nowMs = Date.now()): Promise<boolean> {
  const c = code.replace(/\s/g, "");
  if (!/^\d{6}$/.test(c)) return false;
  for (const step of [0, -1, 1]) if ((await totpAt(secret, nowMs + step * 30_000)) === c) return true;
  return false;
}

/* ------------------------------ score ------------------------------ */

export type SecurityCheck = { id: string; label: string; done: boolean; weight: number; hint: string };
export function securityChecks(s: SecuritySettings, ctx: { emailOnProfile: boolean }): SecurityCheck[] {
  return [
    { id: "totp", label: "Authenticator app", done: Boolean(s.totp), weight: 25, hint: "Codes from an app on your phone." },
    { id: "passkey", label: "Passkey", done: s.passkeys.length > 0, weight: 25, hint: "Phishing-resistant sign-in with Face ID, Touch ID or a security key." },
    { id: "phishing", label: "Anti-phishing code", done: Boolean(s.antiPhishingCode), weight: 15, hint: "Shown in every real Dexponent message." },
    { id: "protect", label: "Verify sensitive actions", done: s.protectActions && hasVerifier(s), weight: 20, hint: "Team, wallet and security changes need a code." },
    { id: "idle", label: "Auto sign-out", done: s.idleLockMinutes > 0, weight: 10, hint: "Signs out an unattended browser." },
    { id: "email", label: "Contact email", done: ctx.emailOnProfile, weight: 5, hint: "So we can reach you about account activity." },
  ];
}
export function securityScore(checks: SecurityCheck[]) {
  const total = checks.reduce((n, c) => n + c.weight, 0);
  const got = checks.filter((c) => c.done).reduce((n, c) => n + c.weight, 0);
  const score = Math.round((got / total) * 100);
  return { score, level: score >= 80 ? "Strong" : score >= 50 ? "Good" : score >= 25 ? "Fair" : "Weak" } as const;
}

/* --------------------------- address check --------------------------- */

/**
 * Address-poisoning check: scammers send dust from an address that shares the first and last
 * characters of one you use, hoping you copy it from history. Compare a pasted address with
 * addresses you trust.
 */
export type AddressVerdict = { kind: "invalid" } | { kind: "match"; label: string } | { kind: "lookalike"; label: string; real: string } | { kind: "unknown" };
export function checkAddress(input: string, known: { address: string; label: string }[]): AddressVerdict {
  const a = input.trim();
  if (!/^0x[0-9a-fA-F]{40}$/.test(a)) return { kind: "invalid" };
  const lower = a.toLowerCase();
  const exact = known.find((k) => k.address.toLowerCase() === lower);
  if (exact) return { kind: "match", label: exact.label };
  const twin = known.find((k) => {
    const b = k.address.toLowerCase();
    return b.slice(2, 6) === lower.slice(2, 6) && b.slice(-4) === lower.slice(-4);
  });
  return twin ? { kind: "lookalike", label: twin.label, real: twin.address } : { kind: "unknown" };
}

/** True when a hostname is an official Dexponent domain or one of its subdomains. */
export function isOfficialHost(hostname: string) {
  const h = hostname.toLowerCase();
  return h === "localhost" || h === "127.0.0.1" || OFFICIAL_DOMAINS.some((d) => h === d || h.endsWith(`.${d}`));
}

export const EVENT_LABEL: Record<SecurityEventKind, string> = {
  totp_on: "Authenticator app turned on",
  totp_off: "Authenticator app turned off",
  passkey_added: "Passkey added",
  passkey_removed: "Passkey removed",
  phishing_code_set: "Anti-phishing code set",
  phishing_code_removed: "Anti-phishing code removed",
  protect_on: "Verification for sensitive actions turned on",
  protect_off: "Verification for sensitive actions turned off",
  idle_lock_set: "Auto sign-out changed",
  verify_ok: "Sensitive action verified",
  verify_failed: "Verification failed",
  signed_out_idle: "Signed out after inactivity",
  signed_out_device: "Signed out of this device",
};
