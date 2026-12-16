/**
 * Wallet-first accounts: the first time a wallet connects, it gets an account with a random display name and a
 * generated avatar, like most onchain apps. Both can be changed at any time. Nothing is signed to create it.
 */

const ADJECTIVES = [
  "Cosmic", "Lucky", "Quiet", "Swift", "Brave", "Sunny", "Clever", "Golden", "Silver", "Mellow", "Bold", "Calm", "Lunar", "Solar",
  "Velvet", "Crimson", "Misty", "Witty", "Nimble", "Frosty", "Stellar", "Breezy", "Rapid", "Gentle", "Neon", "Shiny", "Wild", "Zen",
];
const ANIMALS = [
  "Otter", "Falcon", "Panda", "Fox", "Koala", "Lynx", "Heron", "Orca", "Badger", "Gecko", "Raven", "Tiger", "Whale", "Bison",
  "Ibex", "Puffin", "Marten", "Shark", "Owl", "Hawk", "Yak", "Moose", "Crane", "Seal", "Wolf", "Mantis", "Dolphin", "Lemur",
];

/** Small deterministic PRNG (mulberry32), so the same seed always gives the same name and avatar. */
function rng(seed: string) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i += 1) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** "CosmicOtter4821". Letters and digits only, 2–40 characters, so it passes profile validation. */
export function randomUsername(seed: string): string {
  const r = rng(`name:${seed}`);
  const pick = <T,>(list: T[]) => list[Math.floor(r() * list.length)];
  return `${pick(ADJECTIVES)}${pick(ANIMALS)}${1000 + Math.floor(r() * 9000)}`;
}

const PALETTES: [string, string][] = [
  ["#3ddc97", "#1b6f8a"], ["#ff8a5b", "#8e2de2"], ["#ffd166", "#ef476f"], ["#4cc9f0", "#4361ee"], ["#c77dff", "#3c096c"],
  ["#80ed99", "#22577a"], ["#f72585", "#7209b7"], ["#90e0ef", "#0077b6"], ["#f4a261", "#2a9d8f"], ["#e9c46a", "#264653"],
];

/** A 5×5 mirrored pattern on a two-tone gradient, as an SVG data URL (under 2 KB). */
export function generatedAvatar(seed: string): string {
  const r = rng(`avatar:${seed}`);
  const [from, to] = PALETTES[Math.floor(r() * PALETTES.length)];
  const cells: string[] = [];
  for (let y = 0; y < 5; y += 1)
    for (let x = 0; x < 3; x += 1) {
      if (r() < 0.5) continue;
      for (const cx of x === 2 ? [2] : [x, 4 - x]) cells.push(`<rect x="${12 + cx * 15}" y="${12 + y * 15}" width="15" height="15" rx="3"/>`);
    }
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 99 99"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">` +
    `<stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient></defs>` +
    `<rect width="99" height="99" fill="url(#g)"/><g fill="#fff" fill-opacity=".82">${cells.join("")}</g></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

/** A fresh identity for a wallet. `salt` changes it when the user asks for another one. */
export function walletIdentity(address: string, salt = "") {
  const seed = `${address.toLowerCase()}:${salt}`;
  return { name: randomUsername(seed), avatar: generatedAvatar(seed) };
}
