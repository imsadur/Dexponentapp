import { test } from "node:test";
import assert from "node:assert/strict";
import { thesisOf, thesisSummary, richTextPlain } from "../src/domain/thesis";

test("thesis: rich text wins, legacy description seeds an empty thesis", () => {
  assert.equal(thesisOf({ thesis: "<p>Carry <b>trade</b></p>", description: "old" }), "<p>Carry <b>trade</b></p>");
  assert.equal(thesisOf({ thesis: "<p></p>", description: "Yield from <Aave>" }), "<p>Yield from &lt;Aave&gt;</p>");
  assert.equal(thesisOf({}), "");
});

test("thesis summary: plain text, cut on a whole word", () => {
  assert.equal(thesisSummary("<h2>Why</h2><p>Earn &amp; hold.</p>"), "Why Earn & hold.");
  assert.equal(richTextPlain("<p>a</p><p>b</p>"), "a\nb");
  const long = `<p>${"alpha ".repeat(80)}</p>`;
  const s = thesisSummary(long, 40);
  assert.ok(s.length <= 41 && s.endsWith("…") && !/alph…$/.test(s), s);
  assert.equal(thesisSummary(""), "");
});
