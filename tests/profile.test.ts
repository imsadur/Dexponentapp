import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanProfile, emptyProfile, identityLine, isPlaceholderName, normalizeUrl, profileFieldErrors } from "../src/domain/profile";

test("identity line: guest, under review, rejected, then role once verified", () => {
  assert.deepEqual(identityLine("none", "Trader", null), { label: "Guest", state: "guest" });
  assert.deepEqual(identityLine("requested", "", null), { label: "DTF Access · Under review", state: "review" });
  assert.deepEqual(identityLine("rejected", "", null), { label: "DTF Access · Rejected", state: "rejected" });
  assert.equal(identityLine("granted", "Portfolio manager", null).label, "Portfolio manager");
  const request = { name: "", country: "", background: "independent" as const, contactMethod: "email" as const, contact: "", plan: "", submittedAt: "" };
  assert.equal(identityLine("granted", "", { request }).label, "Independent trader");
  assert.equal(identityLine("granted", "", null).label, "DTF Manager");
});

test("profile validation and cleaning", () => {
  const p = emptyProfile("Google account");
  assert.ok(isPlaceholderName(p.displayName));
  assert.match(profileFieldErrors(p).displayName!, /own name/);
  const ok = { ...emptyProfile("  Saad   Rahman "), links: { website: "dexponent.com", x: "dexponent", telegram: "@rahmansaad", linkedin: "" } };
  assert.deepEqual(profileFieldErrors(ok), {});
  const clean = cleanProfile(ok);
  assert.equal(clean.displayName, "Saad Rahman");
  assert.equal(clean.links.website, "https://dexponent.com");
  assert.equal(clean.links.x, "@dexponent");
  assert.ok(profileFieldErrors({ ...ok, email: "nope" }).email);
  assert.ok(profileFieldErrors({ ...ok, links: { ...ok.links, x: "bad handle!" } }).x);
  assert.equal(normalizeUrl("not a url"), null);
  assert.equal(normalizeUrl(""), "");
});
