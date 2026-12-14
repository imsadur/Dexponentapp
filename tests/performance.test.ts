import test from "node:test";
import assert from "node:assert/strict";
import { combinedHistory, dtfSeries, type DtfHistoryPoint } from "../src/domain/dtf";

const point = (time: number, price: number, tvl: number, live = true): DtfHistoryPoint => ({ time, price, tvl, apy: 10, live });

test("PPS series starts at 1.0000 at launch", () => {
  const history = [point(0, 2, 100, false), point(1, 4, 100), point(2, 5, 100)];
  const pps = dtfSeries(history, "pps", "24H");
  assert.equal(pps[0].value, 1);
  assert.equal(pps.at(-1)!.value, 1.25);
});

test("combined history sums NAV and chains the NAV-weighted return", () => {
  const a = [point(0, 1, 300), point(1, 1.1, 330)]; // +10%
  const b = [point(0, 1, 100), point(1, 1, 100)]; // flat
  const out = combinedHistory([a, b]);
  assert.equal(out[1].tvl, 430);
  assert.ok(Math.abs(out[1].price - 1.075) < 1e-9); // 75% weight × 10%
  // A DTF not yet live adds nothing.
  const late = combinedHistory([a, [point(0, 1, 500, false), point(1, 2, 500, false)]]);
  assert.equal(late[1].tvl, 330);
  assert.ok(Math.abs(late[1].price - 1.1) < 1e-9);
});
