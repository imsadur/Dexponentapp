/**
 * Subscriber community on a DTF: short formatted posts with inline images and an optional
 * document, and the platform's recent-deposits ticker. Stored in this browser until a backend
 * exists; sample posts and deposits are simulated and flagged as such.
 */
import { demoAddress, dtfActivity, type PublicDtf } from "./dtf";
import type { UserProfile } from "./profile";
import { randomUsername, generatedAvatar } from "./wallet-account";

export const POSTS_KEY = "fm:dtf-posts";
export const POST_KINDS = ["comment", "feedback", "suggestion", "thesis"] as const;
export type PostKind = (typeof POST_KINDS)[number];
export const POST_KIND_LABEL: Record<PostKind, string> = { comment: "Comment", feedback: "Feedback", suggestion: "Suggestion", thesis: "Thesis" };

export type PostAttachment =
  | { kind: "image"; name: string; dataUrl: string }
  /** Stored in the browser's file store under `key`. */
  | { kind: "doc"; name: string; type: string; size: number; key: string };

export type DtfPost = {
  id: string;
  dtfId: string;
  /** Lower-case wallet address of the author. */
  author: string;
  name: string;
  avatar: string;
  kind: PostKind;
  /** Plain text, or sanitised HTML when `format` is "html" (posts written with the editor). */
  text: string;
  format?: "html";
  attachment?: PostAttachment;
  at: string;
  /** Simulated example, not written by a real person. */
  sample?: boolean;
};

/* ───────────── Post length grows as the profile is completed ───────────── */

export const BASE_POST_LIMIT = 180;
export type ProfileStep = { id: "email" | "social" | "kyc"; label: string; bonus: number; done: boolean; href: string; note?: string };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/**
 * Each completed step raises the post limit. Identity verification only counts once it's confirmed;
 * the preview can't confirm Sumsub checks yet, so callers pass `kycVerified` from a real status only.
 */
export function profileSteps(profile: Pick<UserProfile, "email" | "links">, kycVerified = false): ProfileStep[] {
  const social = Object.values(profile.links ?? {}).some((v) => String(v ?? "").trim().length > 0);
  return [
    { id: "email", label: "Add your email", bonus: 120, done: EMAIL.test((profile.email ?? "").trim()), href: "/app/settings" },
    { id: "social", label: "Add a social link (X, Telegram, LinkedIn or website)", bonus: 200, done: social, href: "/app/settings" },
    { id: "kyc", label: "Verify your identity (KYC)", bonus: 500, done: kycVerified, href: "/app/settings", note: "Verification status can't be confirmed in the preview yet." },
  ];
}

export const postLimit = (steps: ProfileStep[]) => BASE_POST_LIMIT + steps.filter((s) => s.done).reduce((sum, s) => sum + s.bonus, 0);
export const maxPostLimit = (steps: ProfileStep[]) => BASE_POST_LIMIT + steps.reduce((sum, s) => sum + s.bonus, 0);

export function postError(text: string, limit: number, hasAttachment = false): string | null {
  const t = text.trim();
  if (!t && !hasAttachment) return "Write something or attach a file.";
  if (t.length > limit) return `Keep it to ${limit} characters, or complete your profile to write more.`;
  return null;
}

/* ───────────── Storage ───────────── */

export function parsePosts(raw: string | null): DtfPost[] {
  if (!raw) return [];
  try {
    const list = JSON.parse(raw);
    if (!Array.isArray(list)) return [];
    return list.filter(
      (p): p is DtfPost =>
        p && typeof p.id === "string" && typeof p.dtfId === "string" && typeof p.author === "string" && typeof p.text === "string" &&
        POST_KINDS.includes(p.kind) && !Number.isNaN(Date.parse(p.at)),
    );
  } catch {
    return [];
  }
}

/* ───────────── Simulated content ───────────── */

function rng(seed: string) {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

const SAMPLE_TEXT: Record<PostKind, string[]> = {
  comment: ["Deposited last week. Withdrawal cooldown was clear before I confirmed.", "Good to see the allocation caps on the page.", "First DTF for me. The fee breakdown helped."],
  feedback: ["Would like a monthly note from the manager on what changed.", "Performance chart is easy to read. Please add a max drawdown figure.", "Fees are clear, thanks for showing the quarterly amount."],
  suggestion: ["Could you add a lower minimum deposit for new subscribers?", "A weekly rebalance summary would be useful.", "Please publish the risk methodology as a document."],
  thesis: ["Holding this as my low-volatility sleeve. Funding has been positive most weeks.", "I see this as a long-term core position; I add a little each month.", "Using it to park stablecoins between trades."],
};

/** A few deterministic example posts per DTF, flagged `sample`. */
export function samplePosts(dtf: Pick<PublicDtf, "id" | "network" | "launchedAt">, now = Date.now()): DtfPost[] {
  const next = rng(`${dtf.id}:posts`);
  const count = 3 + Math.floor(next() * 3);
  const launch = Date.parse(`${dtf.launchedAt}T00:00:00Z`);
  const out: DtfPost[] = [];
  let at = now - (2 + next() * 20) * 3_600_000;
  for (let i = 0; i < count && at > launch; i += 1) {
    const kind = POST_KINDS[Math.floor(next() * POST_KINDS.length)];
    const author = demoAddress(dtf.network, `${dtf.id}:post:${i}`).toLowerCase();
    const texts = SAMPLE_TEXT[kind];
    out.push({
      id: `sample-${dtf.id}-${i}`,
      dtfId: dtf.id,
      author,
      name: randomUsername(author),
      avatar: generatedAvatar(author),
      kind,
      text: texts[Math.floor(next() * texts.length)],
      at: new Date(at).toISOString(),
      sample: true,
    });
    at -= (6 + next() * 60) * 3_600_000;
  }
  return out;
}

/** Newest first: the user's posts plus samples. */
export function postsFor(dtf: Pick<PublicDtf, "id" | "network" | "launchedAt">, stored: DtfPost[], now = Date.now()): DtfPost[] {
  return [...stored.filter((p) => p.dtfId === dtf.id), ...samplePosts(dtf, now)].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

/* ───────────── Recent deposits across the platform (ticker) ───────────── */

export type RecentDeposit = { id: string; dtfId: string; dtfName: string; asset: string; usd: number; at: number; name: string; avatar: string };

/** The `limit` most recent deposits across every DTF, newest first. Simulated activity. */
export function recentDeposits(dtfs: PublicDtf[], now = Date.now(), limit = 10): RecentDeposit[] {
  return dtfs
    .flatMap((dtf) =>
      dtfActivity(dtf, now, 8)
        .filter((a) => a.type === "Deposit")
        .map((a) => ({ id: a.id, dtfId: dtf.id, dtfName: dtf.name, asset: dtf.baseAsset, usd: a.amount, at: a.time, name: randomUsername(a.wallet), avatar: generatedAvatar(a.wallet) })),
    )
    .sort((a, b) => b.at - a.at)
    .slice(0, limit);
}
