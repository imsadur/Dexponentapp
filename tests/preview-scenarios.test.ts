import { test } from "node:test";
import assert from "node:assert/strict";
import { PREVIEW_SCENARIOS, currentScenario, isPreviewScenario, scenarioSetup } from "../src/domain/preview-scenarios";

test("each scenario's setup is recognised as that scenario", () => {
  for (const { id } of PREVIEW_SCENARIOS) {
    const s = scenarioSetup(id);
    const managed = id === "active" ? 3 : s.draft ? 1 : 0;
    const detected = currentScenario({
      signedIn: s.signedIn,
      wallet: s.wallet !== null,
      managed,
      drafts: s.draft ? 1 : 0,
      positions: s.positions ? 2 : 0,
    });
    assert.equal(detected, id);
  }
});

test("only known scenario ids are accepted from the URL", () => {
  assert.equal(isPreviewScenario("draft"), true);
  assert.equal(isPreviewScenario("admin"), false);
  assert.equal(isPreviewScenario(null), false);
});
