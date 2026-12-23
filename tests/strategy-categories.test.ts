import assert from "node:assert/strict";
import test from "node:test";
import { optionForFarm, optionType, STRATEGY_CATEGORIES } from "../src/domain/strategy-categories";
import { makeFarm, templateById, validateStrategy } from "../src/domain/strategy";

test("four strategy tabs, Trading first; Trading holds Index, Spot, Perp, Rebalancing, Degen", () => {
  assert.deepEqual(STRATEGY_CATEGORIES.map((c) => c.title), ["Trading", "Staking", "Lending", "Custom"]);
  const trading = STRATEGY_CATEGORIES.find((c) => c.id === "TRADING")!;
  assert.deepEqual(trading.options.map((o) => o.title), ["Index", "Spot", "Perp", "Rebalancing", "Degen"]);
  assert.deepEqual(trading.options.map(optionType), ["INDEX", "SPOT", "PERPETUAL", "REBALANCED", "DEGEN"]);
});

test("every template card resolves to a real template that starts valid", () => {
  for (const c of STRATEGY_CATEGORIES)
    for (const o of c.options) {
      const t = templateById(o.templateId);
      assert.ok(t && t.id === o.templateId, `${c.title} → ${o.title}: missing template ${o.templateId}`);
      const farm = makeFarm(t, "x");
      const errors = validateStrategy(t, farm.values, farm.allocations, farm.network);
      // Name is left for the manager to type; nothing else should be wrong out of the box.
      const { name: _name, tokenName: _token, ...rest } = errors as Record<string, string>;
      assert.deepEqual(rest, {}, `${o.title} starts with errors: ${JSON.stringify(rest)}`);
    }
});

test("every engine is reachable from a tab, and each template sits in one tab only", () => {
  const ids = STRATEGY_CATEGORIES.flatMap((c) => c.options.map((o) => o.templateId));
  assert.equal(new Set(ids).size, ids.length);
  const types = new Set(STRATEGY_CATEGORIES.flatMap((c) => c.options.map(optionType)));
  for (const t of ["INDEX", "SPOT", "PERPETUAL", "DEGEN", "REBALANCED", "SUPER"]) assert.ok(types.has(t as never), t);
});

test("saved drafts open on their tab: exact template, legacy id, or same engine", () => {
  assert.equal(optionForFarm({ templateId: "sol-liquid-staking", type: "SPOT" })?.category.id, "STAKING");
  assert.equal(optionForFarm({ templateId: "lending-optimizer", type: "SPOT" })?.category.id, "LENDING");
  assert.equal(optionForFarm({ templateId: "lp-farming", type: "SPOT" })?.option.title, "Spot");
  assert.equal(optionForFarm({ templateId: "large-cap-defi-index", type: "INDEX" })?.option.title, "Index");
  assert.equal(optionForFarm({ templateId: "solana-degen", type: "DEGEN" })?.category.id, "TRADING");
});
