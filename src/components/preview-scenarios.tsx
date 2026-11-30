"use client";
import { useEffect } from "react";
import { SESSION_KEY } from "@/adapters/auth";
import { localDataAdapter } from "@/adapters/data";
import { applyDeposit, emptyPortfolio, portfolioKey } from "@/domain/dtf-portfolio";
import {
  EMPTY_PREVIEW_WALLET,
  EMPTY_WALLET_FLAG,
  PREVIEW_DRAFT_ID,
  PREVIEW_LP_DEPOSITS,
  PREVIEW_SCENARIOS,
  currentScenario,
  isPreviewScenario,
  scenarioSetup,
  type PreviewScenario,
} from "@/domain/preview-scenarios";
import { makeFarm, templates } from "@/domain/strategy";
import { BROWSER_WALLET_KEY, DEMO_WALLET_KEY, useApp } from "./provider";
import { useDtfPortfolio } from "./use-dtf-portfolio";

const PREVIEW_SESSION = { name: "Preview Manager", identifier: "preview-manager@dexponent.app", method: "email" };

/** Writes a scenario's preview data to this browser, then reloads the page without `?state=`. */
function applyScenario(id: PreviewScenario) {
  const setup = scenarioSetup(id);
  try {
    if (setup.signedIn) {
      // Keep an existing sign-in; otherwise use a preview account.
      if (!localStorage.getItem(SESSION_KEY)) localStorage.setItem(SESSION_KEY, JSON.stringify(PREVIEW_SESSION));
    } else localStorage.removeItem(SESSION_KEY);
    localStorage.removeItem(BROWSER_WALLET_KEY);
    if (setup.wallet === "main") localStorage.setItem(DEMO_WALLET_KEY, "1");
    else if (setup.wallet === "empty") localStorage.setItem(DEMO_WALLET_KEY, EMPTY_WALLET_FLAG);
    else localStorage.removeItem(DEMO_WALLET_KEY);
    // The empty wallet holds sample deposits only in "LP with positions", and the sample draft only in "Draft only".
    const farms = localDataAdapter.read().filter((f) => f.owner !== EMPTY_PREVIEW_WALLET);
    const positionsKey = portfolioKey(`wallet:${EMPTY_PREVIEW_WALLET}`);
    localStorage.removeItem(positionsKey);
    if (setup.positions) {
      const at = Date.now() - 30 * 86_400_000;
      const portfolio = PREVIEW_LP_DEPOSITS.reduce((acc, d) => {
        const farm = farms.find((f) => f.id === d.dtfId);
        if (!farm) return acc;
        return applyDeposit(acc, { id: farm.id, baseAsset: String(farm.values.asset || "USDC"), apy7d: farm.apy }, d.usd, at, { ref: "preview" });
      }, emptyPortfolio());
      localStorage.setItem(positionsKey, JSON.stringify(portfolio));
    }
    if (setup.draft) {
      const draft = makeFarm(templates[0], PREVIEW_DRAFT_ID);
      draft.name = "My first DTF";
      draft.values.name = "My first DTF";
      draft.owner = EMPTY_PREVIEW_WALLET;
      farms.push(draft);
    }
    localDataAdapter.write(farms);
  } catch {
    /* storage blocked: the page stays as it is */
  }
  const url = new URL(window.location.href);
  url.searchParams.delete("state");
  window.location.replace(url.toString());
}

/**
 * Preview-only chips to switch between account states (first visit, wallet only, LP with positions,
 * signed in, no DTFs, draft only, live DTFs) on Overview, My DTFs and Positions. Also reads `?state=<id>` from the URL.
 */
export function PreviewScenarioBar() {
  const app = useApp();
  const { portfolio } = useDtfPortfolio();
  useEffect(() => {
    const state = new URLSearchParams(window.location.search).get("state");
    if (isPreviewScenario(state)) applyScenario(state);
  }, []);
  if (!app.ready) return null;
  const drafts = app.myFarms.filter((f) => f.status === "DRAFT" || f.status === "SIMULATION").length;
  const current = currentScenario({
    signedIn: Boolean(app.session),
    wallet: Boolean(app.wallet),
    managed: app.myFarms.length,
    drafts,
    positions: Object.keys(portfolio.positions).length,
  });
  return (
    <nav className="access-preview-bar" aria-label="Preview account states">
      <span className="access-preview-tag">Preview</span>
      <span className="access-preview-label">View as:</span>
      {PREVIEW_SCENARIOS.map((s) => (
        <a
          key={s.id}
          href={`?state=${s.id}`}
          aria-current={current === s.id ? "true" : undefined}
          onClick={(e) => {
            e.preventDefault();
            applyScenario(s.id);
          }}
        >
          {s.label}
        </a>
      ))}
    </nav>
  );
}
