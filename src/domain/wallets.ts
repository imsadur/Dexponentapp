/**
 * Wallets a user has connected in this browser. Only public addresses and a nickname are kept;
 * keys and seed phrases are never requested or stored. One wallet is active at a time.
 */

export type WalletKind = "browser" | "preview";
export type SavedWallet = {
  address: string;
  label: string;
  kind: WalletKind;
  addedAt: string;
  lastUsedAt: string;
};

export const WALLETS_KEY = "fm:wallets";
export const WALLET_LABEL_MAX = 32;
const MAX_WALLETS = 10;

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
export const isAddress = (value: string) => /^0x[0-9a-fA-F]{40}$/.test(value);
export const shortAddress = (address: string) => (address.length > 12 ? `${address.slice(0, 6)}…${address.slice(-4)}` : address);

export function parseWallets(raw: string | null): SavedWallet[] {
  if (!raw) return [];
  try {
    const list = JSON.parse(raw);
    if (!Array.isArray(list)) return [];
    return list.filter(
      (w): w is SavedWallet =>
        w && isAddress(w.address) && typeof w.label === "string" && (w.kind === "browser" || w.kind === "preview") && typeof w.addedAt === "string" && typeof w.lastUsedAt === "string",
    );
  } catch {
    return [];
  }
}

function defaultLabel(list: SavedWallet[], kind: WalletKind) {
  if (kind === "preview") return "Preview wallet";
  const used = new Set(list.map((w) => w.label));
  for (let n = 1; ; n++) if (!used.has(`Wallet ${n}`)) return `Wallet ${n}`;
}

/** Adds a wallet, or marks an existing one as just used. Keeps its nickname. Most recent first. */
export function upsertWallet(list: SavedWallet[], address: string, kind: WalletKind, now = new Date()): SavedWallet[] {
  if (!isAddress(address)) return list;
  const at = now.toISOString();
  const existing = list.find((w) => same(w.address, address));
  const entry: SavedWallet = existing ? { ...existing, address, lastUsedAt: at } : { address, kind, label: defaultLabel(list, kind), addedAt: at, lastUsedAt: at };
  return [entry, ...list.filter((w) => !same(w.address, address))].slice(0, MAX_WALLETS);
}

export const removeWallet = (list: SavedWallet[], address: string) => list.filter((w) => !same(w.address, address));

/** Renames a wallet. Blank names fall back to the default; names are trimmed and capped. */
export function renameWallet(list: SavedWallet[], address: string, label: string): SavedWallet[] {
  const clean = label.replace(/\s+/g, " ").trim().slice(0, WALLET_LABEL_MAX);
  return list.map((w) => (same(w.address, address) ? { ...w, label: clean || defaultLabel(list.filter((x) => x !== w), w.kind) } : w));
}

export const findWallet = (list: SavedWallet[], address: string) => list.find((w) => same(w.address, address));
