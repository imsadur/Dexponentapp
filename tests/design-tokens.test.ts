import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const css = readFileSync("src/app/globals.css", "utf8");
const tokens = JSON.parse(readFileSync("docs/design-system/tokens.json", "utf8"));
const download = readFileSync("public/design-tokens.json", "utf8");

function vars(selector: string) {
  const start = css.indexOf(`${selector} {`);
  const body = css.slice(start, css.indexOf("}", start));
  return Object.fromEntries([...body.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
}

test("tokens.json matches the CSS variables in globals.css (run `npm run tokens` after changing them)", () => {
  const dark = vars(":root");
  const light = { ...dark, ...vars(':root[data-theme="light"]') };
  const colorVars = Object.keys(dark).filter((k) => !k.startsWith("--font"));
  assert.deepEqual(Object.keys(tokens.color).sort(), colorVars.sort());
  for (const k of colorVars) {
    assert.equal(tokens.color[k].dark, dark[k], `${k} dark`);
    assert.equal(tokens.color[k].light, light[k], `${k} light`);
  }
  assert.equal(tokens.font.ui.value, dark["--font-ui"]);
  assert.equal(tokens.font.code.value, dark["--font-code"]);
});

test("allocation palette matches manage-dtf.tsx and the download copy is identical", () => {
  const src = readFileSync("src/components/manage-dtf.tsx", "utf8").match(/ALLOCATION_COLORS = (\[[^\]]+\])/)!;
  assert.deepEqual(tokens.chart.allocation.values, JSON.parse(src[1]));
  assert.equal(download, readFileSync("docs/design-system/tokens.json", "utf8"));
});
