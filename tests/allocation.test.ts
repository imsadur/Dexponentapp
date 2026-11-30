import { test } from "node:test";
import assert from "node:assert/strict";
import { setWeight } from "../src/domain/allocation";

const total = (list: { weight: number }[]) => Math.round(list.reduce((s, a) => s + a.weight, 0) * 10) / 10;

test("moving one weight rebalances the others proportionally to 100%", () => {
  const next = setWeight([{ asset: "WBTC", weight: 40 }, { asset: "ETH", weight: 40 }, { asset: "SOL", weight: 20 }], 0, 60);
  assert.deepEqual(next.map((a) => a.weight), [60, 26.7, 13.3]);
  assert.equal(total(next), 100);
});

test("others at zero share the remainder equally", () => {
  const next = setWeight([{ asset: "A", weight: 100 }, { asset: "B", weight: 0 }, { asset: "C", weight: 0 }], 0, 40);
  assert.deepEqual(next.map((a) => a.weight), [40, 30, 30]);
});

test("weights are clamped to 0–100 and a single asset is always 100%", () => {
  assert.equal(setWeight([{ asset: "A", weight: 50 }, { asset: "B", weight: 50 }], 1, 140)[1].weight, 100);
  assert.equal(setWeight([{ asset: "A", weight: 50 }], 0, 20)[0].weight, 100);
  assert.equal(total(setWeight([{ asset: "A", weight: 33.3 }, { asset: "B", weight: 33.3 }, { asset: "C", weight: 33.4 }], 2, 10)), 100);
});
