/**
 * Subscriber KYC needs a verified manager: before a DTF can require KYC, its manager passes KYB (business
 * verification). Then the manager picks how deep subscriber checks go (levels 1–3).
 * No verification service is connected yet: a submission stays "pending", and `?kyb=verified` previews the verified state.
 */
export type KybStatus = "none" | "pending" | "verified" | "rejected";

export const kybKey = (identifier: string) => `fm:kyb:${identifier.toLowerCase()}`;
export const KYB_CHANGE_EVENT = "fm:kyb-change";

export type KybRecord = { status: KybStatus; submittedAt?: string };

export function parseKyb(raw: string | null): KybRecord {
  if (!raw) return { status: "none" };
  try {
    const r = JSON.parse(raw) as Partial<KybRecord>;
    const status = r.status === "pending" || r.status === "verified" || r.status === "rejected" ? r.status : "none";
    return { status, submittedAt: typeof r.submittedAt === "string" ? r.submittedAt : undefined };
  } catch {
    return { status: "none" };
  }
}

export const KYC_LEVELS = [
  { level: 1, title: "Level 1 · Basic", detail: "Name, date of birth and country, screened against sanctions lists." },
  { level: 2, title: "Level 2 · Standard", detail: "Level 1 plus a government ID and a selfie check." },
  { level: 3, title: "Level 3 · Enhanced", detail: "Level 2 plus proof of address and source of funds." },
] as const;
export type KycLevel = (typeof KYC_LEVELS)[number]["level"];

/** The DTF's subscriber KYC level, or null when KYC is off. Older DTFs with KYC on default to Level 2. */
export function kycLevelOf(values: Record<string, unknown>): KycLevel | null {
  if (values.kyc !== "On") return null;
  const n = Number(values.kycLevel);
  return n === 1 || n === 2 || n === 3 ? n : 2;
}

export const previewKybVerified = () => typeof window !== "undefined" && new URLSearchParams(window.location.search).get("kyb") === "verified";
