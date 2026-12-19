import assert from "node:assert/strict";
import test from "node:test";
import { BASE_POST_LIMIT, maxPostLimit, parsePosts, postError, postLimit, postsFor, profileSteps, recentDeposits, samplePosts } from "../src/domain/community";
import { dtfDirectory } from "../src/domain/dtf";
import { emptyProfile } from "../src/domain/profile";

test("post limit starts at 180 and grows with each completed profile step", () => {
  const blank = profileSteps(emptyProfile());
  assert.equal(postLimit(blank), BASE_POST_LIMIT);
  const p = emptyProfile("Sam", "sam@example.com");
  assert.equal(postLimit(profileSteps(p)), 300);
  p.links.x = "@sam";
  assert.equal(postLimit(profileSteps(p)), 500);
  // KYC only counts when confirmed.
  assert.equal(postLimit(profileSteps(p, true)), 1000);
  assert.equal(maxPostLimit(blank), 1000);
});

test("post validation: empty, over the limit, attachment-only", () => {
  assert.match(postError("  ", 180)!, /Write something/);
  assert.equal(postError("", 180, true), null);
  assert.match(postError("x".repeat(181), 180)!, /complete your profile/);
  assert.equal(postError("x".repeat(180), 180), null);
});

test("stored posts are read defensively", () => {
  assert.deepEqual(parsePosts("not json"), []);
  assert.deepEqual(parsePosts(JSON.stringify([{ id: 1 }])), []);
  const ok = { id: "a", dtfId: "d", author: "0x1", name: "N", avatar: "", kind: "thesis", text: "hi", at: new Date().toISOString() };
  assert.equal(parsePosts(JSON.stringify([ok, { ...ok, kind: "spam" }])).length, 1);
});

test("sample posts are deterministic, flagged, and merged newest first", () => {
  const now = Date.parse("2026-12-18T12:00:00Z");
  const dtf = { id: "demo-x", network: "Base", launchedAt: "2026-01-01" };
  assert.deepEqual(samplePosts(dtf, now), samplePosts(dtf, now));
  assert.ok(samplePosts(dtf, now).every((p) => p.sample));
  const mine = { id: "m", dtfId: "demo-x", author: "0xme", name: "Me", avatar: "", kind: "comment" as const, text: "mine", at: new Date(now).toISOString() };
  const list = postsFor(dtf, [mine], now);
  assert.equal(list[0].id, "m");
});

test("ticker: the 10 most recent deposits across DTFs, newest first", () => {
  const now = Date.parse("2026-12-18T12:00:00Z");
  const rows = recentDeposits(dtfDirectory([], "Demo"), now);
  assert.equal(rows.length, 10);
  assert.ok(rows.every((r, i) => !i || rows[i - 1].at >= r.at));
  assert.ok(rows.every((r) => r.usd > 0 && r.name && r.dtfName));
});
