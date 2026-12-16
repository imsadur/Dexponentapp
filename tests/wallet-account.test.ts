import assert from "node:assert/strict";
import test from "node:test";
import { generatedAvatar, randomUsername, walletIdentity } from "../src/domain/wallet-account";
import { emptyProfile, profileFieldErrors } from "../src/domain/profile";
import { richTextPlain } from "../src/components/rich-text";

test("a wallet always gets the same random name and avatar; shuffling changes them", () => {
  const a = walletIdentity("0xAbC0000000000000000000000000000000000001");
  const again = walletIdentity("0xabc0000000000000000000000000000000000001");
  assert.deepEqual(a, again);
  assert.notEqual(walletIdentity("0xabc0000000000000000000000000000000000001", "1").name, a.name);
  assert.match(a.name, /^[A-Z][a-z]+[A-Z][a-z]+\d{4}$/);
  assert.match(a.avatar, /^data:image\/svg\+xml;utf8,/);
  assert.ok(a.avatar.length < 4000);
});

test("generated names pass profile validation", () => {
  for (let i = 0; i < 50; i += 1) {
    const name = randomUsername(`seed-${i}`);
    assert.equal(profileFieldErrors({ ...emptyProfile(name) }).displayName, undefined, name);
  }
  assert.notEqual(generatedAvatar("a"), generatedAvatar("b"));
});

test("rich text counts visible characters, not markup", () => {
  assert.equal(richTextPlain("<h2>Thesis</h2><p>Earn <strong>funding</strong> &amp; fees</p>"), "Thesis\nEarn funding & fees");
  assert.equal(richTextPlain(""), "");
});
