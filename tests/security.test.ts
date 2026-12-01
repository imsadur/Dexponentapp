import { test } from "node:test";
import assert from "node:assert/strict";
import {
  base32Decode,
  base32Encode,
  checkAddress,
  emptySecurity,
  isOfficialHost,
  logEvent,
  otpauthUri,
  parseSecurity,
  phishingCodeError,
  securityChecks,
  securityScore,
  totpAt,
  verifyTotp,
} from "../src/domain/security";

// RFC 6238 appendix B, SHA-1, secret "12345678901234567890", 8 digits.
const RFC_SECRET = base32Encode(new TextEncoder().encode("12345678901234567890"));
test("TOTP matches the RFC 6238 test vectors", async () => {
  const cases: [number, string][] = [
    [59, "94287082"],
    [1111111109, "07081804"],
    [1111111111, "14050471"],
    [1234567890, "89005924"],
    [2000000000, "69279037"],
  ];
  for (const [t, code] of cases) assert.equal(await totpAt(RFC_SECRET, t * 1000, 8), code, `T=${t}`);
});

test("verifyTotp accepts the current step and one either side only", async () => {
  const now = 1_700_000_000_000;
  const code = await totpAt(RFC_SECRET, now);
  assert.equal(await verifyTotp(RFC_SECRET, code, now), true);
  assert.equal(await verifyTotp(RFC_SECRET, code, now + 30_000), true);
  assert.equal(await verifyTotp(RFC_SECRET, code, now + 95_000), false);
  assert.equal(await verifyTotp(RFC_SECRET, "12345", now), false);
});

test("base32 round-trips and builds an otpauth URI", () => {
  const bytes = new Uint8Array([0, 1, 2, 250, 255, 7, 9]);
  assert.deepEqual(Array.from(base32Decode(base32Encode(bytes))), Array.from(bytes));
  assert.match(otpauthUri("JBSWY3DPEHPK3PXP", "saad@example.com"), /^otpauth:\/\/totp\/Dexponent%3Asaad%40example\.com\?secret=JBSWY3DPEHPK3PXP&issuer=Dexponent/);
});

test("anti-phishing code rules", () => {
  assert.equal(phishingCodeError("Falcon-27"), null);
  assert.ok(phishingCodeError("abc"));
  assert.ok(phishingCodeError("has space"));
  assert.ok(phishingCodeError("dexponent1"));
});

test("score rewards the strongest protections", () => {
  const s = emptySecurity();
  assert.equal(securityScore(securityChecks(s, { emailOnProfile: false })).level, "Weak");
  const strong = { ...s, totp: { secret: RFC_SECRET, enabledAt: "" }, passkeys: [{ id: "a", name: "Mac", createdAt: "", lastUsedAt: null }], antiPhishingCode: "Falcon-27", protectActions: true, idleLockMinutes: 30 };
  const r = securityScore(securityChecks(strong, { emailOnProfile: true }));
  assert.deepEqual([r.score, r.level], [100, "Strong"]);
  // "Verify sensitive actions" only counts when there is something to verify with.
  assert.equal(securityChecks({ ...s, protectActions: true }, { emailOnProfile: false }).find((c) => c.id === "protect")!.done, false);
});

test("address check flags poisoning lookalikes", () => {
  const known = [{ address: "0x7a3F9c21B4e8D05a6C1f2E9b8D3c4A5e6F7b8C9d", label: "Treasury" }];
  assert.deepEqual(checkAddress("0x7a3f9c21b4e8d05a6c1f2e9b8d3c4a5e6f7b8c9d", known), { kind: "match", label: "Treasury" });
  assert.equal(checkAddress("0x7a3F000000000000000000000000000000008C9d", known).kind, "lookalike");
  assert.equal(checkAddress("0x1111111111111111111111111111111111111111", known).kind, "unknown");
  assert.equal(checkAddress("0x12", known).kind, "invalid");
});

test("parse is safe and events are capped", () => {
  assert.deepEqual(parseSecurity("{bad"), emptySecurity());
  let s = emptySecurity();
  for (let i = 0; i < 70; i++) s = logEvent(s, "verify_ok");
  assert.equal(s.events.length, 50);
  assert.equal(isOfficialHost("app.dexponent.com"), true);
  assert.equal(isOfficialHost("dexponent.com.evil.io"), false);
  assert.equal(isOfficialHost("dexp0nent.com"), false);
});
