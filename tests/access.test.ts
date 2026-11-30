import assert from "node:assert/strict";
import test from "node:test";
import {
  addBusinessDays,
  emptyRecord,
  previewRecord,
  formatInviteCode,
  isInviteFormat,
  parseAccessStatus,
  profileComplete,
  redeemInvite,
  requestErrors,
  safeReturnPath,
} from "../src/domain/access";

test("email sign-in prefills a verified contact email; mobile does not", () => {
  const email = emptyRecord("ava@example.com", "email", "Ava Chen");
  assert.equal(email.profile.firstName, "Ava");
  assert.equal(email.profile.lastName, "Chen");
  assert.equal(email.profile.emailVerified, true);
  assert.ok(profileComplete(email.profile));
  const mobile = emptyRecord("+447700900000", "mobile", "Ava");
  assert.equal(mobile.profile.contactEmail, "");
  assert.equal(profileComplete(mobile.profile), false);
});

test("invite codes format as people type and validate", () => {
  assert.equal(formatInviteCode("dtf demo 2026"), "DTF-DEMO-2026");
  assert.equal(formatInviteCode("dtf-de"), "DTF-DE");
  assert.ok(isInviteFormat("DTF-DEMO-2026"));
  assert.equal(isInviteFormat("DTF-DEMO"), false);
  assert.deepEqual(redeemInvite("DTF-DEMO-2026"), { ok: true });
  assert.equal(redeemInvite("DTF-AAAA-BBBB").ok, false);
});

test("request validation covers each contact method", () => {
  const base = { name: "Ava", country: "UK", background: "independent" as const, contactMethod: "email" as const, contact: "ava@example.com", plan: "A weekly rebalanced BTC/ETH index." };
  assert.deepEqual(requestErrors(base), {});
  assert.ok(requestErrors({ ...base, plan: "too short" }).plan);
  assert.ok(requestErrors({ ...base, contact: "nope" }).contact);
  assert.deepEqual(requestErrors({ ...base, contactMethod: "telegram", contact: "@ava_trades" }), {});
  assert.ok(requestErrors({ ...base, contactMethod: "telegram", contact: "@ab" }).contact);
  assert.deepEqual(requestErrors({ ...base, contactMethod: "x", contact: "@ava" }), {});
});

test("return paths stay inside the app", () => {
  assert.equal(safeReturnPath("/app/access/"), "/app/access/");
  assert.equal(safeReturnPath("https://evil.example"), null);
  assert.equal(safeReturnPath("//evil.example/app/"), null);
  assert.equal(safeReturnPath("/app//evil"), null);
  assert.equal(safeReturnPath("/login"), null);
  assert.equal(safeReturnPath(null), null);
});

test("access status reads granted and requested records and ignores anything else", () => {
  assert.equal(parseAccessStatus(JSON.stringify({ status: "granted" })), "granted");
  assert.equal(parseAccessStatus(JSON.stringify({ status: "requested" })), "requested");
  assert.equal(parseAccessStatus(JSON.stringify({ status: "rejected" })), "rejected");
  assert.equal(parseAccessStatus(JSON.stringify({ status: "approved" })), "none");
  assert.equal(parseAccessStatus("{not json"), "none");
  assert.equal(parseAccessStatus(null), "none");
  assert.deepEqual(redeemInvite("DTF-BETA-2026"), { ok: true });
});

test("review deadline skips weekends", () => {
  // Thu 26 Nov 2026 + 3 business days = Tue 1 Dec.
  assert.equal(addBusinessDays("2026-11-26T10:00:00Z", 3).toISOString().slice(0, 10), "2026-12-01");
  assert.equal(addBusinessDays("2026-11-23T10:00:00Z", 3).toISOString().slice(0, 10), "2026-11-26");
});

test("preview states keep the profile and request, and set the decision", () => {
  const base = emptyRecord("ava@example.com", "email", "Ava Chen");
  assert.equal(previewRecord(base, "new").status, "none");
  const review = previewRecord(base, "review");
  assert.equal(review.status, "requested");
  assert.equal(review.request?.contact, "ava@example.com");
  const approved = previewRecord(review, "approved");
  assert.equal(approved.status, "granted");
  assert.equal(approved.grantedVia, "review");
  assert.equal(approved.request, review.request);
  const rejected = previewRecord(review, "rejected");
  assert.equal(rejected.status, "rejected");
  assert.ok(rejected.decision?.reason);
  assert.deepEqual(rejected.profile, base.profile);
});
