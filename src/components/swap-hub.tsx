"use client";
import { ArrowsDownUp, Bridge, ClockCountdown } from "@phosphor-icons/react";
import { useState, type KeyboardEvent } from "react";
import { BridgeCard } from "./bridge-card";
import { isPreviewWallet, useApp } from "./provider";
import { TwapCard } from "./twap-card";
import { WalletSwap } from "./wallet-swap";

/** Swap, TWAP and Bridge from the user's own wallet: one page, three tabs, providers on the right. */

export type HubTab = "swap" | "twap" | "bridge";
const TABS: { id: HubTab; label: string; icon: typeof ArrowsDownUp; hint: string }[] = [
  { id: "swap", label: "Swap", icon: ArrowsDownUp, hint: "Trade now at the best price" },
  { id: "twap", label: "TWAP", icon: ClockCountdown, hint: "Buy or sell over time" },
  { id: "bridge", label: "Bridge", icon: Bridge, hint: "Move tokens between networks" },
];

export const isHubTab = (v: string | null): v is HubTab => v === "swap" || v === "twap" || v === "bridge";

export function SwapHub({ initialTab = "swap" }: { initialTab?: HubTab }) {
  const app = useApp();
  const [tab, setTab] = useState<HubTab>(initialTab);
  const preview = Boolean(app.wallet) && isPreviewWallet(app.wallet);

  function select(next: HubTab) {
    setTab(next);
    // Keep the tab in the address, so a refresh or a shared link opens the same tab.
    const url = new URL(window.location.href);
    if (next === "swap") url.searchParams.delete("tab");
    else url.searchParams.set("tab", next);
    window.history.replaceState(null, "", url);
  }
  function onKey(e: KeyboardEvent<HTMLDivElement>) {
    const i = TABS.findIndex((t) => t.id === tab);
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = TABS[(i + step + TABS.length) % TABS.length].id;
    select(next);
    document.getElementById(`sx-tab-${next}`)?.focus();
  }

  return (
    <div className="sx-page">
      <header className="sx-head">
        <div>
          <h1>{TABS.find((t) => t.id === tab)!.label}</h1>
          <p>{TABS.find((t) => t.id === tab)!.hint}</p>
        </div>
        {(preview || !app.wallet) && <span className="swap-preview-tag">{preview ? "Preview wallet" : "Preview"}</span>}
      </header>
      <div className="sx-tabs" role="tablist" aria-label="Trade type" onKeyDown={onKey}>
        {TABS.map((t) => (
          <button
            key={t.id}
            id={`sx-tab-${t.id}`}
            role="tab"
            aria-selected={tab === t.id}
            aria-controls={`sx-panel-${t.id}`}
            tabIndex={tab === t.id ? 0 : -1}
            onClick={() => select(t.id)}
          >
            <t.icon size={16} weight={tab === t.id ? "bold" : "regular"} aria-hidden="true" /> {t.label}
          </button>
        ))}
      </div>
      <div id={`sx-panel-${tab}`} role="tabpanel" aria-labelledby={`sx-tab-${tab}`}>
        {tab === "swap" ? <WalletSwap /> : tab === "twap" ? <TwapCard /> : <BridgeCard />}
      </div>
    </div>
  );
}
