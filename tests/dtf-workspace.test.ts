import { test } from "node:test";
import assert from "node:assert/strict";
import { seedFarms } from "../src/adapters/data";
import { activityFeed, attentionItems, capitalSplit, dayLabel, dtfHeadline, dtfLedger, perpPosition, timeAgo } from "../src/domain/dtf-workspace";

const NOW = Date.parse("2026-11-30T12:00:00Z");
const farms = seedFarms();
const perp = farms.find((f) => f.type === "PERPETUAL")!;
const index = farms.find((f) => f.type === "INDEX")!;

test("ledger is newest first and only perpetuals have funding rows", () => {
  const rows = dtfLedger(perp, NOW);
  assert.ok(rows.length > 40);
  for (let i = 1; i < rows.length; i++) assert.ok(Date.parse(rows[i - 1].at) >= Date.parse(rows[i].at));
  assert.ok(rows.some((r) => r.kind === "funding"));
  assert.ok(!dtfLedger(index, NOW).some((r) => r.kind === "funding"));
});

test("capital rows never add up to more than TVL", () => {
  for (const farm of farms) {
    const c = capitalSplit(farm, NOW);
    const sum = c.rows.reduce((s, r) => s + r.value, 0);
    assert.ok(sum <= farm.tvl + 0.01, `${farm.name}: ${sum} > ${farm.tvl}`);
  }
});

test("a pending LP withdrawal shows up as something to look at", () => {
  assert.ok(attentionItems(index, NOW).some((i) => i.id === "withdrawals"));
});

test("a position at its leverage cap is flagged first", () => {
  const atCap = { ...perp, values: { ...perp.values, demoTradeSize: 5000, demoTradePair: "ETH/USDC", demoTradeSide: "Long", demoTradeLeverage: 2, markets: "ETH:2" } };
  assert.equal(perpPosition(atCap)?.leverage, 2);
  assert.equal(attentionItems(atCap, NOW)[0].id, "leverage");
});

test("headline flows match the 7-day LP ledger", () => {
  const h = dtfHeadline(index, "Preview", NOW);
  const week = dtfLedger(index, NOW).filter((r) => (r.kind === "deposit" || r.kind === "withdrawal") && r.status === "Confirmed" && Date.parse(r.at) >= NOW - 7 * 86_400_000);
  assert.equal(Math.round(h.netFlows7d), Math.round(week.reduce((s, r) => s + (r.amount ?? 0), 0)));
});

test("activity feed is newest first and labels days", () => {
  const feed = activityFeed(perp, NOW);
  for (let i = 1; i < feed.length; i++) assert.ok(Date.parse(feed[i - 1].at) >= Date.parse(feed[i].at));
  assert.equal(dayLabel(NOW - 60_000, NOW), "Today");
  assert.equal(timeAgo(NOW - 3 * 3_600_000, NOW), "3h ago");
});
