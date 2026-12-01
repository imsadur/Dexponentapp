import { test } from "node:test";
import assert from "node:assert/strict";
import { parseWallets, removeWallet, renameWallet, upsertWallet, WALLET_LABEL_MAX } from "../src/domain/wallets";

const A = "0x1111111111111111111111111111111111111111";
const B = "0x2222222222222222222222222222222222222222";
const t = (m: number) => new Date(Date.UTC(2026, 11, 1, 10, m));

test("upsert adds new wallets with default names, most recent first", () => {
  let list = upsertWallet([], A, "browser", t(0));
  list = upsertWallet(list, B, "browser", t(1));
  assert.deepEqual(list.map((w) => [w.address, w.label]), [[B, "Wallet 2"], [A, "Wallet 1"]]);
  assert.equal(upsertWallet([], B, "preview", t(0))[0].label, "Preview wallet");
});

test("re-using a wallet keeps its name and added date, matching any address case", () => {
  let list = upsertWallet([], A, "browser", t(0));
  list = renameWallet(list, A, "Treasury");
  list = upsertWallet(list, B, "browser", t(1));
  list = upsertWallet(list, A.toUpperCase().replace("0X", "0x"), "browser", t(5));
  assert.equal(list.length, 2);
  assert.equal(list[0].label, "Treasury");
  assert.equal(list[0].addedAt, t(0).toISOString());
  assert.equal(list[0].lastUsedAt, t(5).toISOString());
});

test("rename trims, caps length and falls back to a default when blank", () => {
  const list = upsertWallet([], A, "browser", t(0));
  assert.equal(renameWallet(list, A, "  Ops   desk ")[0].label, "Ops desk");
  assert.equal(renameWallet(list, A, "x".repeat(80))[0].label.length, WALLET_LABEL_MAX);
  assert.equal(renameWallet(list, A, "   ")[0].label, "Wallet 1");
});

test("remove and parse are safe", () => {
  const list = upsertWallet(upsertWallet([], A, "browser"), B, "browser");
  assert.deepEqual(removeWallet(list, A.toUpperCase().replace("0X", "0x")).map((w) => w.address), [B]);
  assert.deepEqual(parseWallets("{bad"), []);
  assert.deepEqual(parseWallets(JSON.stringify([{ address: "nope", label: "x", kind: "browser", addedAt: "", lastUsedAt: "" }])), []);
  assert.equal(upsertWallet([], "not-an-address", "browser").length, 0);
});
