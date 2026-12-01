/**
 * Team access for a DTF owner. The owner wallet decides who can act on its DTFs:
 * - Admin: every DTF the owner has, no trading limits.
 * - Manager: only the DTFs picked for them, trading within the limits set.
 * - Viewer: only the DTFs picked for them, read-only.
 * Only the owner changes access. Changes are signed with the owner wallet; nothing is sent on-chain.
 * Preview: teams are kept in this browser per owner wallet.
 */

export type TeamRole = "admin" | "manager" | "viewer";
export type ManagerLimits = {
  /** Total the manager can trade per window, in USD. Null = no cap. */
  tradeLimitUsd: number | null;
  /** Window the trade limit resets over, in hours. Null = lifetime. */
  windowHours: number | null;
  maxBuyUsd: number | null;
  maxSellUsd: number | null;
  /** May move collateral between the DTF's network and the perp venue. */
  bridge: boolean;
};
export type TeamMember = {
  wallet: string;
  name: string;
  email: string;
  role: TeamRole;
  /** DTF ids. Admins always get every DTF, so this is empty for them. */
  dtfIds: string[];
  limits: ManagerLimits | null;
  /** Trading used in the current window, USD (simulated in preview). */
  usedUsd: number;
  addedAt: string;
  updatedAt: string;
};
export type MemberInput = Omit<TeamMember, "usedUsd" | "addedAt" | "updatedAt">;

export const TEAM_KEY_PREFIX = "fm:team:";
export const teamKey = (owner: string) => `${TEAM_KEY_PREFIX}${owner.toLowerCase()}`;
export const NO_LIMITS: ManagerLimits = { tradeLimitUsd: null, windowHours: 24, maxBuyUsd: null, maxSellUsd: null, bridge: false };
export const WINDOW_PRESETS = [
  { hours: 24, label: "24 hours" },
  { hours: 168, label: "7 days" },
  { hours: 720, label: "30 days" },
  { hours: null, label: "Lifetime" },
] as const;

export const ROLE_INFO: Record<TeamRole, { label: string; summary: string; can: string[]; cannot: string[] }> = {
  admin: {
    label: "Admin",
    summary: "Runs every DTF you own, with no trading limits.",
    can: ["View and trade all your DTFs", "Rebalance, set targets and bridge", "Covers DTFs you launch later"],
    cannot: ["Change who is on the team"],
  },
  manager: {
    label: "Manager",
    summary: "Trades the DTFs you pick, within the limits you set.",
    can: ["View and trade the DTFs you pick", "Stays within your trading limits", "Bridge collateral if you allow it"],
    cannot: ["Touch other DTFs", "Change limits or the team"],
  },
  viewer: {
    label: "Viewer",
    summary: "Read-only on the DTFs you pick.",
    can: ["View positions, activity and performance"],
    cannot: ["Trade, rebalance or move funds"],
  },
};

const isAddress = (v: string) => /^0x[0-9a-fA-F]{40}$/.test(v.trim());
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function parseTeam(raw: string | null): TeamMember[] {
  if (!raw) return [];
  try {
    const list = JSON.parse(raw);
    if (!Array.isArray(list)) return [];
    return list.filter((m): m is TeamMember => m && isAddress(m.wallet) && ["admin", "manager", "viewer"].includes(m.role) && Array.isArray(m.dtfIds));
  } catch {
    return [];
  }
}

/** Field errors for a member, keyed by field. Empty when the member can be saved. */
export function memberErrors(input: MemberInput, ctx: { owner: string; members: TeamMember[]; editing?: string }): Partial<Record<"wallet" | "email" | "dtfs" | "limits", string>> {
  const errors: Partial<Record<"wallet" | "email" | "dtfs" | "limits", string>> = {};
  const wallet = input.wallet.trim();
  if (!isAddress(wallet)) errors.wallet = "Enter a valid wallet address (0x followed by 40 characters).";
  else if (same(wallet, ctx.owner)) errors.wallet = "That's your own wallet. You already own this team.";
  else if (ctx.members.some((m) => same(m.wallet, wallet) && !(ctx.editing && same(ctx.editing, wallet)))) errors.wallet = "This wallet is already on your team. Edit it instead.";
  if (input.email.trim() && !EMAIL.test(input.email.trim())) errors.email = "Enter a valid email, or leave it empty.";
  if (input.role !== "admin" && input.dtfIds.length === 0) errors.dtfs = "Pick at least one DTF for this member.";
  if (input.role === "manager" && input.limits) {
    const { tradeLimitUsd: cap, maxBuyUsd: buy, maxSellUsd: sell, windowHours } = input.limits;
    const bad = [cap, buy, sell, windowHours].some((v) => v !== null && (!Number.isFinite(v) || v <= 0));
    if (bad) errors.limits = "Limits must be positive numbers, or empty for no cap.";
    else if (cap !== null && ((buy !== null && buy > cap) || (sell !== null && sell > cap))) errors.limits = "A single trade can't be larger than the total trading limit.";
  }
  return errors;
}

/** Adds or updates a member. Admins drop DTF picks and limits; viewers drop limits. */
export function saveMember(members: TeamMember[], input: MemberInput, now = new Date()): TeamMember[] {
  const at = now.toISOString();
  const existing = members.find((m) => same(m.wallet, input.wallet));
  const member: TeamMember = {
    wallet: input.wallet.trim(),
    name: input.name.replace(/\s+/g, " ").trim().slice(0, 40),
    email: input.email.trim().slice(0, 254),
    role: input.role,
    dtfIds: input.role === "admin" ? [] : Array.from(new Set(input.dtfIds)),
    limits: input.role === "manager" ? { ...NO_LIMITS, ...input.limits } : null,
    usedUsd: existing?.usedUsd ?? 0,
    addedAt: existing?.addedAt ?? at,
    updatedAt: at,
  };
  return existing ? members.map((m) => (m === existing ? member : m)) : [...members, member];
}

export const removeMember = (members: TeamMember[], wallet: string) => members.filter((m) => !same(m.wallet, wallet));

/** Plain-English summary of what a member can do, for the review line and member rows. */
export function accessSentence(input: Pick<TeamMember, "role" | "dtfIds" | "limits">, dtfName: (id: string) => string): string {
  if (input.role === "admin") return "Can run every DTF you own, with no trading limits.";
  const names = input.dtfIds.map(dtfName);
  const dtfs = names.length === 0 ? "no DTFs yet" : names.length <= 2 ? names.join(" and ") : `${names.slice(0, 2).join(", ")} and ${names.length - 2} more`;
  if (input.role === "viewer") return `Can view ${dtfs}. Can't trade or move funds.`;
  const l = input.limits ?? NO_LIMITS;
  const usd = (n: number) => `$${n.toLocaleString("en-US")}`;
  const parts = [`Can trade ${dtfs}`];
  parts.push(l.tradeLimitUsd !== null ? `up to ${usd(l.tradeLimitUsd)} ${l.windowHours ? `per ${windowLabel(l.windowHours)}` : "in total"}` : "with no total cap");
  const per = [l.maxBuyUsd !== null ? `buys up to ${usd(l.maxBuyUsd)}` : "", l.maxSellUsd !== null ? `sells up to ${usd(l.maxSellUsd)}` : ""].filter(Boolean);
  return `${parts.join(" ")}${per.length ? `, ${per.join(" and ")} per trade` : ""}${l.bridge ? ". Can bridge collateral." : "."}`;
}

export function windowLabel(hours: number) {
  if (hours % 24 === 0) {
    const days = hours / 24;
    return days === 1 ? "24 hours" : `${days} days`;
  }
  return `${hours} hours`;
}

/** Teams other owners in this browser added `wallet` to. */
export function teamsJoined(storage: { key: (i: number) => string | null; getItem: (k: string) => string | null; length: number }, wallet: string) {
  const out: { owner: string; member: TeamMember }[] = [];
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (!key?.startsWith(TEAM_KEY_PREFIX)) continue;
    const owner = key.slice(TEAM_KEY_PREFIX.length);
    if (same(owner, wallet)) continue;
    const member = parseTeam(storage.getItem(key)).find((m) => same(m.wallet, wallet));
    if (member) out.push({ owner, member });
  }
  return out;
}
