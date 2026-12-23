import assert from "node:assert/strict";
import test from "node:test";
import { feeAccessOf, feeAccessRequestError, requestFeeAccess } from "../src/domain/fee-access";
import { kycLevelOf, kybKey, parseKyb } from "../src/domain/kyb";

const NOW = new Date("2026-12-24T09:00:00Z");
const REASON = "Covers swap costs when subscribers enter and leave thin markets.";

test("entry and exit fees start locked", () => {
  assert.equal(feeAccessOf({}), "locked");
  assert.equal(feeAccessOf({ feeAccess: "nonsense" }), "locked");
  assert.equal(feeAccessOf({}, true), "approved", "preview link shows the approved state");
});

test("a request needs a reason of 20–400 characters", () => {
  assert.match(feeAccessRequestError("too short")!, /at least 20/);
  assert.match(feeAccessRequestError("x".repeat(401))!, /under 400/);
  assert.equal(feeAccessRequestError(REASON), null);
  assert.throws(() => requestFeeAccess({}, "short"));
});

test("requesting access records the request and keeps fees at 0%", () => {
  const patch = requestFeeAccess({ entryFee: 1, exitFee: 1 }, `  ${REASON}  `, NOW);
  assert.deepEqual(patch, { feeAccess: "requested", feeAccessAt: NOW.toISOString(), feeAccessReason: REASON, entryFee: 0, exitFee: 0 });
  assert.equal(feeAccessOf(patch), "requested", "stays under review; nothing approves it automatically");
});

test("a request can't be sent twice or after approval, but can after rejection", () => {
  assert.throws(() => requestFeeAccess({ feeAccess: "requested" }, REASON), /already under review/);
  assert.throws(() => requestFeeAccess({ feeAccess: "approved" }, REASON), /already unlocked/);
  assert.equal(requestFeeAccess({ feeAccess: "rejected" }, REASON, NOW).feeAccess, "requested");
});

test("KYB records parse safely and default to unverified", () => {
  assert.deepEqual(parseKyb(null), { status: "none" });
  assert.deepEqual(parseKyb("{bad json"), { status: "none" });
  assert.equal(parseKyb(JSON.stringify({ status: "hacked" })).status, "none");
  assert.deepEqual(parseKyb(JSON.stringify({ status: "pending", submittedAt: "2026-12-24" })), { status: "pending", submittedAt: "2026-12-24" });
  assert.equal(kybKey("0xABC"), "fm:kyb:0xabc");
});

test("subscriber KYC level is null when off and defaults to Level 2", () => {
  assert.equal(kycLevelOf({ kyc: "Off", kycLevel: 3 }), null);
  assert.equal(kycLevelOf({ kyc: "On" }), 2);
  assert.equal(kycLevelOf({ kyc: "On", kycLevel: 1 }), 1);
  assert.equal(kycLevelOf({ kyc: "On", kycLevel: "3" }), 3);
  assert.equal(kycLevelOf({ kyc: "On", kycLevel: 9 }), 2);
});
