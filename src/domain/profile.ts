import { tradingBackgrounds, type AccessRecord, type AccessStatus } from "./access";

/**
 * The signed-in user's public profile: what LPs see on every DTF they manage, and what the app
 * shows for them (sidebar, team). Kept in this browser per account until a profile API exists.
 */

export type UserProfile = {
  displayName: string;
  /** Headline under the name once verified, e.g. "Portfolio manager". */
  title: string;
  bio: string;
  email: string;
  /** Small data URL, or empty for initials. */
  avatar: string;
  company: { name: string; about: string; industry: string; location: string };
  links: { website: string; x: string; telegram: string; linkedin: string };
};

export const profileKey = (identifier: string) => `fm:user-profile:${identifier.toLowerCase()}`;
export const PROFILE_LIMITS = { displayName: 40, title: 48, bio: 280, about: 400, field: 80, avatarBytes: 1_000_000 } as const;
export const TITLE_SUGGESTIONS = ["DTF Manager", "Portfolio manager", "Independent advisor", "Trader", "Quant researcher", "Fund manager"];
export const INDUSTRIES = ["Asset management", "Hedge fund", "Venture capital", "Proprietary trading", "DAO or protocol", "Family office", "Independent", "Other"];

export function emptyProfile(name = "", email = ""): UserProfile {
  return {
    displayName: name,
    title: "",
    bio: "",
    email,
    avatar: "",
    company: { name: "", about: "", industry: "", location: "" },
    links: { website: "", x: "", telegram: "", linkedin: "" },
  };
}

/** Sign-in names like "Google account" are placeholders, not a person's name. */
export const isPlaceholderName = (name: string) => /^(google|x) account$/i.test(name.trim());

export function parseProfile(raw: string | null): UserProfile | null {
  if (!raw) return null;
  try {
    const p = JSON.parse(raw) as Partial<UserProfile>;
    if (typeof p.displayName !== "string") return null;
    const base = emptyProfile();
    return {
      ...base,
      ...p,
      company: { ...base.company, ...(p.company ?? {}) },
      links: { ...base.links, ...(p.links ?? {}) },
    } as UserProfile;
  } catch {
    return null;
  }
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const HANDLE = /^@?[A-Za-z0-9_]{2,32}$/;

/** Accepts "dexponent.com" or a full URL; returns a full https URL, or null if invalid. */
export function normalizeUrl(raw: string): string | null {
  const v = raw.trim();
  if (!v) return "";
  try {
    const url = new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`);
    return url.hostname.includes(".") ? url.toString().replace(/\/$/, "") : null;
  } catch {
    return null;
  }
}

export type ProfileField = "displayName" | "email" | "website" | "x" | "telegram" | "linkedin" | "bio";
export function profileFieldErrors(p: UserProfile): Partial<Record<ProfileField, string>> {
  const e: Partial<Record<ProfileField, string>> = {};
  const name = p.displayName.trim();
  if (name.length < 2) e.displayName = "Enter at least 2 characters.";
  else if (isPlaceholderName(name)) e.displayName = "Use your own name or your desk's name.";
  if (p.email.trim() && !EMAIL.test(p.email.trim())) e.email = "Enter a valid email, or leave it empty.";
  if (p.bio.length > PROFILE_LIMITS.bio) e.bio = `Keep it under ${PROFILE_LIMITS.bio} characters.`;
  if (normalizeUrl(p.links.website) === null) e.website = "Enter a web address like dexponent.com.";
  if (p.links.linkedin.trim() && normalizeUrl(p.links.linkedin) === null) e.linkedin = "Enter a LinkedIn profile link.";
  if (p.links.x.trim() && !HANDLE.test(p.links.x.trim())) e.x = "Enter a handle like @dexponent.";
  if (p.links.telegram.trim() && !HANDLE.test(p.links.telegram.trim())) e.telegram = "Enter a handle like @dexponent.";
  return e;
}

/** Trims and normalises a profile for saving. Call after profileFieldErrors is empty. */
export function cleanProfile(p: UserProfile): UserProfile {
  const t = (v: string, max: number = PROFILE_LIMITS.field) => v.replace(/\s+/g, " ").trim().slice(0, max);
  const handle = (v: string) => (v.trim() ? `@${v.trim().replace(/^@/, "")}` : "");
  return {
    displayName: t(p.displayName, PROFILE_LIMITS.displayName),
    title: t(p.title, PROFILE_LIMITS.title),
    bio: p.bio.trim().slice(0, PROFILE_LIMITS.bio),
    email: p.email.trim(),
    avatar: p.avatar,
    company: { name: t(p.company.name), about: p.company.about.trim().slice(0, PROFILE_LIMITS.about), industry: t(p.company.industry), location: t(p.company.location) },
    links: { website: normalizeUrl(p.links.website) || "", x: handle(p.links.x), telegram: handle(p.links.telegram), linkedin: normalizeUrl(p.links.linkedin) || "" },
  };
}

export const initials = (name: string) =>
  name
    .trim()
    .split(/\s+/)
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase() || "?";

/**
 * The line under the user's name. Guests haven't asked for DTF access; while a request is open
 * or was declined it shows that; once verified it shows their role.
 */
export type IdentityLine = { label: string; state: "guest" | "review" | "rejected" | "verified" };
export function identityLine(status: AccessStatus, title: string, record: Pick<AccessRecord, "request"> | null): IdentityLine {
  if (status === "requested") return { label: "DTF Access · Under review", state: "review" };
  if (status === "rejected") return { label: "DTF Access · Rejected", state: "rejected" };
  if (status === "granted") {
    const background = record?.request ? tradingBackgrounds.find((b) => b.id === record.request?.background)?.label : undefined;
    return { label: title.trim() || background || "DTF Manager", state: "verified" };
  }
  return { label: "Guest", state: "guest" };
}
