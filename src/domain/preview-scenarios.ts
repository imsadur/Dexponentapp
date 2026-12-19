/**
 * Preview scenarios for reviewing every account state of Overview, My DTFs and Positions.
 * A scenario only changes this browser's preview data: who is signed in, which preview wallet is
 * connected, and a sample draft owned by the empty wallet. Nothing is sent anywhere.
 */

export type PreviewScenario = "first-time" | "wallet" | "lp" | "signed-in" | "no-dtf" | "draft" | "active";

export const PREVIEW_SCENARIOS: { id: PreviewScenario; label: string }[] = [
  { id: "first-time", label: "First-time visitor" },
  { id: "wallet", label: "Wallet only" },
  { id: "lp", label: "Subscriber with positions" },
  { id: "signed-in", label: "Signed in, no wallet" },
  { id: "no-dtf", label: "Signed in + wallet, no DTFs" },
  { id: "draft", label: "Draft only" },
  { id: "active", label: "Live DTFs" },
];

export const isPreviewScenario = (value: unknown): value is PreviewScenario =>
  PREVIEW_SCENARIOS.some((s) => s.id === value);

/** A second preview wallet that manages nothing and holds no positions. Never signs anything. */
export const EMPTY_PREVIEW_WALLET = "0x51e0C3b2A9d4F68E7c1B5a2D9e3F4c6B7a8D0e12";
/** Stored value of the preview-wallet key that selects the empty wallet ("1" is the main one). */
export const EMPTY_WALLET_FLAG = "empty";
/** Sample DTFs the "LP with positions" scenario deposits into, 30 days ago. */
export const PREVIEW_LP_DEPOSITS = [
  { dtfId: "demo-1", usd: 5_000 },
  { dtfId: "demo-2", usd: 2_500 },
];
/** Id of the sample draft the "Draft only" scenario adds for the empty wallet. */
export const PREVIEW_DRAFT_ID = "preview-scenario-draft";

/** Which scenario the current account state looks like. */
export function currentScenario(state: { signedIn: boolean; wallet: boolean; managed: number; drafts: number; positions: number }): PreviewScenario {
  if (!state.signedIn) return !state.wallet ? "first-time" : state.positions ? "lp" : "wallet";
  if (!state.wallet) return "signed-in";
  if (!state.managed) return "no-dtf";
  return state.drafts === state.managed ? "draft" : "active";
}

/** What a scenario sets: sign-in, which preview wallet, the sample draft, and sample LP deposits. */
export function scenarioSetup(id: PreviewScenario) {
  return {
    signedIn: id === "signed-in" || id === "no-dtf" || id === "draft" || id === "active",
    wallet: id === "first-time" || id === "signed-in" ? null : id === "active" ? "main" : "empty",
    draft: id === "draft",
    positions: id === "lp",
  } as const;
}
