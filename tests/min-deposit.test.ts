import { test } from "node:test";
import assert from "node:assert/strict";
import { depositError, minDepositFor, MIN_DEPOSIT } from "../src/domain/dtf-portfolio";
import { makeFarm, templates } from "../src/domain/strategy";

test("deposits respect the DTF's own minimum, never below the platform floor", () => {
  assert.equal(minDepositFor(undefined), MIN_DEPOSIT);
  assert.equal(minDepositFor(100), 100);
  assert.equal(minDepositFor(1), MIN_DEPOSIT);
  assert.equal(depositError(50, { balance: 1000, asset: "USDC", min: 100 }), "Minimum 100 USDC");
  assert.equal(depositError(100, { balance: 1000, asset: "USDC", min: 100 }), null);
  assert.equal(depositError(20, { balance: 1000, asset: "USDC" }), null);
});

test("new DTFs don't charge a management fee the flow never asked for", () => {
  for (const t of templates) assert.equal(makeFarm(t, "x").values.managementFee, 0, t.id);
});
