import assert from "node:assert/strict";
import test from "node:test";
import { seedFarms } from "../src/adapters/data";
import { canControlDeposits, depositPause, depositPauseError, pauseDeposits, resumeDeposits } from "../src/domain/deposit-pause";
import { dtfFromFarm } from "../src/domain/dtf";
import type { Farm } from "../src/domain/strategy";

const NOW = new Date("2026-12-23T12:00:00Z");
const live = seedFarms().find((f) => f.status === "ACTIVE")!;

test("a live DTF pauses deposits with a reason, and subscribers see it", () => {
  const paused = pauseDeposits(live, "Target size reached", "  Reopening next quarter  ", NOW);
  assert.deepEqual(depositPause(paused.values), { since: NOW.toISOString(), reason: "Target size reached", note: "Reopening next quarter" });
  assert.equal(dtfFromFarm(paused, "Alex").depositPause?.reason, "Target size reached");
  assert.equal(paused.status, "ACTIVE", "the strategy keeps running");
  assert.equal(paused.activity?.at(-1)?.title, "Deposits paused");
});

test("reopening clears the pause and logs it", () => {
  const reopened = resumeDeposits(pauseDeposits(live, "Maintenance", "", NOW), NOW);
  assert.equal(depositPause(reopened.values), null);
  assert.equal(dtfFromFarm(reopened, "Alex").depositPause, undefined);
  assert.equal(reopened.activity?.at(-1)?.title, "Deposits reopened");
});

test("pause input is validated", () => {
  assert.equal(depositPauseError("Because", ""), "Choose a reason");
  assert.equal(depositPauseError("Other", "  "), "Add a short note for subscribers");
  assert.match(depositPauseError("Maintenance", "x".repeat(141)) ?? "", /under 140/);
  assert.equal(depositPauseError("Market conditions", ""), null);
  assert.throws(() => pauseDeposits(live, "Other", ""), /note/);
});

test("only live, active DTFs can pause; no double pause or reopen", () => {
  const draft: Farm = { ...live, source: "local", status: "DRAFT" };
  assert.equal(canControlDeposits(draft), false);
  assert.throws(() => pauseDeposits(draft, "Maintenance"), /live DTF/);
  const paused = pauseDeposits(live, "Maintenance", "", NOW);
  assert.throws(() => pauseDeposits(paused, "Maintenance"), /already paused/);
  assert.throws(() => resumeDeposits(live), /already open/);
});

test("a malformed stored pause reads as open, an unknown reason as Other", () => {
  assert.equal(depositPause({ depositsPausedAt: "not a date" }), null);
  assert.equal(depositPause({ depositsPausedAt: NOW.toISOString(), depositsPausedReason: "???" })?.reason, "Other");
});
