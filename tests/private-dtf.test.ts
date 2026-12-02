import { test } from "node:test";
import assert from "node:assert/strict";
import { canViewDtf, dtfFromFarm, parseSharedWith } from "../src/domain/dtf";
import { seedFarms } from "../src/adapters/data";

const farm = seedFarms().find((f) => f.type === "INDEX")!;
const priv = dtfFromFarm({ ...farm, values: { ...farm.values, visibility: "Private", sharedWith: JSON.stringify(["Ann@Example.com", "bad", "ann@example.com"]) } }, "Manager");
const pub = dtfFromFarm(farm, "Manager");
const nobody = { ownedFarmIds: new Set<string>(), emails: [] };

test("invites are validated, lowercased and de-duplicated", () => {
  assert.deepEqual(parseSharedWith(JSON.stringify(["Ann@Example.com", "bad", "ann@example.com", 4])), ["ann@example.com"]);
  assert.deepEqual(parseSharedWith("{oops"), []);
  assert.deepEqual(priv.sharedWith, ["ann@example.com"]);
  assert.equal(pub.sharedWith, undefined);
});

test("public DTFs are open to everyone; private only to the manager and invited emails", () => {
  assert.equal(canViewDtf(pub, nobody), true);
  assert.equal(canViewDtf(priv, nobody), false);
  assert.equal(canViewDtf(priv, { ownedFarmIds: new Set([farm.id]), emails: [] }), true);
  assert.equal(canViewDtf(priv, { ownedFarmIds: new Set(), emails: ["ANN@example.com"] }), true);
  assert.equal(canViewDtf(priv, { ownedFarmIds: new Set(), emails: ["bob@example.com"] }), false);
});
