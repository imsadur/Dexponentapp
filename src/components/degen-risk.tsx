"use client";
import { WarningOctagon } from "@phosphor-icons/react";
import { Tip } from "./ui";

const COPY = {
  manager: {
    title: "Very high risk: subscribers can lose their entire deposit",
    body: "Degen DTFs hold memecoins and new Solana tokens. Prices can fall 90% or more within hours, liquidity can disappear, and a token can go to zero. The DTF can buy and sell any Solana token through Jupiter; there's no leverage, lending or hedging.",
  },
  lp: {
    title: "Very high risk: you can lose your entire deposit",
    body: "This DTF holds memecoins and new Solana tokens. Prices can fall 90% or more within hours, liquidity can disappear, and a token can go to zero. Only deposit what you can afford to lose.",
  },
  trade: {
    title: "Very high risk tokens",
    body: "Memecoins move fast and liquidity is thin. Check price impact before you buy or sell; large orders can move the price.",
  },
} as const;

/** The red warning shown wherever a Degen DTF is created, traded or deposited into. Text and icon, never colour alone. */
export function DegenRiskAlert({ variant = "manager" }: { variant?: keyof typeof COPY }) {
  const copy = COPY[variant];
  return (
    <aside className="degen-alert" aria-label="High risk warning">
      <WarningOctagon size={20} weight="fill" aria-hidden="true" />
      <div>
        <strong>{copy.title}</strong>
        <p>{copy.body}</p>
      </div>
    </aside>
  );
}

/** Compact "High risk" tag for Degen DTFs in lists, with the reason in a tooltip (hover or keyboard focus). */
export function HighRiskTag() {
  return (
    <Tip
      className="degen-tag-tip"
      tip={
        <>
          <strong>Very high risk.</strong> This DTF holds memecoins and new Solana tokens. Prices can fall 90% or more within hours, liquidity can disappear and a token can go to zero. You can lose your entire deposit.
        </>
      }
    >
      <span className="degen-tag">
        <WarningOctagon size={11} weight="fill" aria-hidden="true" /> High risk
      </span>
    </Tip>
  );
}
