import { test } from "node:test";
import assert from "node:assert/strict";
import { accessSentence, memberErrors, NO_LIMITS, removeMember, saveMember, teamsJoined, teamKey, type MemberInput } from "../src/domain/team";

const OWNER = "0x7a3F9c21B4e8D05a6C1f2E9b8D3c4A5e6F7b8C9d";
const M = "0x1111111111111111111111111111111111111111";
const base: MemberInput = { wallet: M, name: "Priya", email: "", role: "manager", dtfIds: ["demo-0"], limits: { ...NO_LIMITS, tradeLimitUsd: 50000, maxBuyUsd: 10000 } };
const name = (id: string) => ({ "demo-0": "ETH Delta Neutral", "demo-1": "Blue Chip Index", "demo-2": "Stablecoin Yield" })[id] ?? id;

test("member validation covers wallet, duplicates, DTF picks and limits", () => {
  assert.deepEqual(memberErrors(base, { owner: OWNER, members: [] }), {});
  assert.ok(memberErrors({ ...base, wallet: "0x12" }, { owner: OWNER, members: [] }).wallet);
  assert.match(memberErrors({ ...base, wallet: OWNER.toLowerCase() }, { owner: OWNER, members: [] }).wallet!, /your own wallet/);
  const team = saveMember([], base);
  assert.match(memberErrors(base, { owner: OWNER, members: team }).wallet!, /already on your team/);
  assert.deepEqual(memberErrors(base, { owner: OWNER, members: team, editing: M }), {});
  assert.match(memberErrors({ ...base, dtfIds: [] }, { owner: OWNER, members: [] }).dtfs!, /at least one DTF/);
  assert.equal(memberErrors({ ...base, role: "admin", dtfIds: [] }, { owner: OWNER, members: [] }).dtfs, undefined);
  assert.match(memberErrors({ ...base, limits: { ...base.limits!, maxBuyUsd: 60000 } }, { owner: OWNER, members: [] }).limits!, /can't be larger/);
  assert.ok(memberErrors({ ...base, limits: { ...base.limits!, tradeLimitUsd: -1 } }, { owner: OWNER, members: [] }).limits);
  assert.ok(memberErrors({ ...base, email: "nope" }, { owner: OWNER, members: [] }).email);
});

test("saving normalises by role and keeps the added date on edit", () => {
  const t0 = new Date("2026-12-01T10:00:00Z"), t1 = new Date("2026-12-02T10:00:00Z");
  let team = saveMember([], { ...base, role: "admin" }, t0);
  assert.deepEqual([team[0].dtfIds, team[0].limits], [[], null]);
  team = saveMember(team, { ...base, role: "viewer" }, t1);
  assert.equal(team.length, 1);
  assert.equal(team[0].limits, null);
  assert.equal(team[0].addedAt, t0.toISOString());
  assert.equal(removeMember(team, M.toUpperCase().replace("0X", "0x")).length, 0);
});

test("access sentence reads plainly", () => {
  assert.equal(accessSentence({ role: "manager", dtfIds: ["demo-0"], limits: base.limits }, name), "Can trade ETH Delta Neutral up to $50,000 per 24 hours, buys up to $10,000 per trade.");
  assert.equal(accessSentence({ role: "viewer", dtfIds: ["demo-0", "demo-1", "demo-2"], limits: null }, name), "Can view ETH Delta Neutral, Blue Chip Index and 1 more. Can't trade or move funds.");
  assert.match(accessSentence({ role: "manager", dtfIds: ["demo-0"], limits: { ...NO_LIMITS, bridge: true } }, name), /no total cap\. Can bridge collateral\./);
});

test("teamsJoined finds other owners' teams that include a wallet", () => {
  const store = new Map([[teamKey("0x2222222222222222222222222222222222222222"), JSON.stringify(saveMember([], base))], ["other", "x"]]);
  const storage = { length: store.size, key: (i: number) => [...store.keys()][i] ?? null, getItem: (k: string) => store.get(k) ?? null };
  const joined = teamsJoined(storage, M);
  assert.equal(joined.length, 1);
  assert.equal(joined[0].member.role, "manager");
  assert.equal(teamsJoined(storage, OWNER).length, 0);
});
