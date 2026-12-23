"use client";
import { STAKE_RULES } from "@/domain/manager-stake";
import {
  ArrowClockwise,
  ArrowRight,
  ArrowSquareOut,
  Check,
  CircleNotch,
  Copy,
  Info,
  ShareNetwork,
  Wallet,
  WarningCircle,
  X,
} from "@phosphor-icons/react";
import Link from "next/link";
import { useState } from "react";
import { explorerUrl, maskAddress, txExplorerUrl } from "@/domain/dtf";
import { farmDetailHref, strategyHref } from "@/domain/routes";
import type { Farm, StrategyTemplate } from "@/domain/strategy";
import { NetworkIcon, TemplateIcon } from "./ui";

export type DeployPhase = "wallet" | "submitting" | "confirming" | "success" | "failed";
export type DeployRun = {
  phase: DeployPhase;
  /** Deployment transaction, once it has been submitted. */
  tx?: string;
  /** The DTF's contract address, once deployed. */
  address?: string;
  /** Why it failed, and whether anything was spent. */
  error?: { title: string; body: string; spent: boolean };
};

const typeName = { INDEX: "Index", SPOT: "Spot", PERPETUAL: "Perpetual", DEGEN: "Degen", REBALANCED: "Rebalanced", SUPER: "Super" } as const;
const short = (value: string) => (value.length > 14 ? `${value.slice(0, 6)}…${value.slice(-4)}` : value);

/**
 * Deployment status for a new DTF: in progress, live, or failed. Replaces the builder once the
 * manager clicks Deploy, so the transaction state is always visible and never assumed.
 */
export function DeployStatus({
  run,
  farm,
  template,
  onRetry,
  onBack,
}: {
  run: DeployRun;
  farm: Farm;
  template: StrategyTemplate;
  onRetry: () => void;
  onBack: () => void;
}) {
  const name = String(farm.values.name || "").trim() || farm.name || "Your DTF";
  const pending = run.phase !== "success" && run.phase !== "failed";

  return (
    <div className="wizard deploy-screen">
      <header className="wizard-bar">
        <div className="wizard-bar-title">
          {pending ? (
            <span className="icon-button wizard-close is-disabled" aria-hidden="true">
              <X size={15} />
            </span>
          ) : (
            <Link href={run.phase === "success" ? farmDetailHref(farm.id) : "/app/farms/drafts/"} className="icon-button wizard-close" aria-label="Close">
              <X size={15} />
            </Link>
          )}
          <strong>{name}</strong>
        </div>
        <div className="wizard-bar-actions">
          {run.phase === "success" ? (
            <Link className="button small" href={farmDetailHref(farm.id)}>
              Done
            </Link>
          ) : run.phase === "failed" ? (
            <button className="button small" onClick={onBack}>
              Back to review
            </button>
          ) : (
            <span className="save-status">Deploying…</span>
          )}
        </div>
      </header>

      <div className="wizard-body deploy-body">
        {run.phase === "success" ? (
          <Success run={run} farm={farm} template={template} name={name} />
        ) : run.phase === "failed" ? (
          <Failed run={run} farm={farm} name={name} onRetry={onRetry} onBack={onBack} />
        ) : (
          <Pending run={run} farm={farm} name={name} />
        )}
        <p className="deploy-preview-note">
          <Info size={14} aria-hidden="true" />
          Preview environment: deployment is simulated. No transaction is sent and no funds move.
        </p>
      </div>
    </div>
  );
}

function StatusMark({ tone, children }: { tone: "success" | "pending" | "failed"; children: React.ReactNode }) {
  return (
    <span className={`deploy-mark ${tone}`} aria-hidden="true">
      <span>{children}</span>
    </span>
  );
}

function DtfIdentity({ farm, template, name, status }: { farm: Farm; template?: StrategyTemplate; name: string; status: React.ReactNode }) {
  return (
    <header className="deploy-identity">
      <span className={`dtf-logo ${farm.type.toLowerCase()} lg ${farm.icon ? "has-img" : ""}`}>
        {farm.icon ? <img src={farm.icon} alt="" /> : <TemplateIcon id={template?.id ?? farm.templateId} type={farm.type} size={22} />}
      </span>
      <div>
        <strong>{name}</strong>
        <p>
          <span className={`dtf-type ${farm.type.toLowerCase()}`}>{typeName[farm.type]}</span>
          {status}
        </p>
      </div>
    </header>
  );
}

function CopyButton({ value, label, compact = false }: { value: string; label: string; compact?: boolean }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  };
  return compact ? (
    <button type="button" className="icon-button deploy-copy" aria-label={copied ? "Copied" : label} onClick={copy}>
      {copied ? <Check size={14} /> : <Copy size={14} />}
    </button>
  ) : (
    <button type="button" className="button" onClick={copy}>
      {copied ? <Check size={15} /> : <Copy size={15} />} {copied ? "Copied" : label}
    </button>
  );
}

function TxLink({ network, tx }: { network: string; tx: string }) {
  const href = txExplorerUrl(network, tx);
  return (
    <span className="deploy-tx">
      <code>{short(tx)}</code>
      {href && (
        <a className="text-link" href={href} target="_blank" rel="noreferrer">
          View on explorer <ArrowSquareOut size={13} aria-hidden="true" />
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      )}
    </span>
  );
}

function Success({ run, farm, template, name }: { run: DeployRun; farm: Farm; template: StrategyTemplate; name: string }) {
  const isPublic = farm.values.visibility !== "Private";
  const path = strategyHref(farm.id);
  const url = typeof window === "undefined" ? path : `${window.location.origin}${path}`;
  const display = url.replace(/^https?:\/\//, "");
  const addressHref = run.address ? explorerUrl(farm.network, run.address) : null;
  const [shared, setShared] = useState("");

  const share = async () => {
    try {
      if (navigator.share) await navigator.share({ title: name, text: `${name} is live on Dexponent.`, url });
      else {
        await navigator.clipboard.writeText(url);
        setShared("Link copied. Paste it wherever you share with subscribers.");
      }
    } catch {
      /* share sheet dismissed */
    }
  };

  return (
    <section className="deploy-panel" aria-labelledby="deploy-title">
      <StatusMark tone="success">
        <Check size={26} weight="bold" />
      </StatusMark>
      <span className="deploy-eyebrow success">Deployed on {farm.network}</span>
      <h1 id="deploy-title">{name} is live</h1>
      <p className="deploy-lede">
        {isPublic ? "Subscribers can now find it in Explore and start depositing." : "It's private, so only subscribers you share the link with can find it and deposit."}
      </p>

      <div className="deploy-card">
        <DtfIdentity
          farm={farm}
          template={template}
          name={name}
          status={
            <>
              <span className="deploy-live">Live</span>
              <span className="deploy-muted">· {isPublic ? "Public" : "Private"}</span>
            </>
          }
        />
        <dl className="deploy-rows">
          {run.address && (
            <div>
              <dt>DTF address</dt>
              <dd>
                {addressHref ? (
                  <a className="deploy-code-link" href={addressHref} target="_blank" rel="noreferrer" title={run.address}>
                    <code>{maskAddress(run.address)}</code>
                  </a>
                ) : (
                  <code>{maskAddress(run.address)}</code>
                )}
                <CopyButton value={run.address} label="Copy DTF address" compact />
              </dd>
            </div>
          )}
          {run.tx && (
            <div>
              <dt>Transaction</dt>
              <dd>
                <TxLink network={farm.network} tx={run.tx} />
              </dd>
            </div>
          )}
          <div>
            <dt>Network</dt>
            <dd className="deploy-network">
              <NetworkIcon network={farm.network} size={16} />
              {farm.network}
            </dd>
          </div>
        </dl>
      </div>

      <div className="deploy-card deploy-share">
        <span className="deploy-section-label">Share with subscribers</span>
        <div className="deploy-share-row">
          <input readOnly value={display} aria-label="DTF link" onFocus={(e) => e.currentTarget.select()} />
          <CopyButton value={url} label="Copy link" />
        </div>
      </div>

      <div className="deploy-actions">
        <Link className="button primary" href={farmDetailHref(farm.id)}>
          Manage DTF <ArrowRight size={15} />
        </Link>
        <button type="button" className="button" onClick={share}>
          <ShareNetwork size={15} /> Share with subscribers
        </button>
      </div>
      {shared && (
        <p className="deploy-feedback" role="status">
          {shared}
        </p>
      )}
    </section>
  );
}

const PENDING_STEPS: { phase: DeployPhase; title: string; detail: (network: string, stake: string | null) => string }[] = [
  { phase: "wallet", title: "Confirm in your wallet", detail: (_, stake) => (stake ? `Approve the deployment and your ${stake} stake` : "Approve the deployment transaction") },
  { phase: "submitting", title: "Submit transaction", detail: (n) => `Sending to ${n}` },
  { phase: "confirming", title: "Confirm on-chain", detail: (n) => `Waiting for ${n} to confirm` },
  { phase: "success", title: "Go live", detail: () => "Listed in Explore once confirmed" },
];

function Pending({ run, farm, name }: { run: DeployRun; farm: Farm; name: string }) {
  const at = PENDING_STEPS.findIndex((s) => s.phase === run.phase);
  const stakeUsd = Number(farm.values.managerStake ?? STAKE_RULES.defaultStakeUsd);
  const stake = stakeUsd > 0 ? `$${stakeUsd.toLocaleString("en-US")}` : null;
  const headline = run.phase === "wallet" ? "Confirm in your wallet" : `Deploying ${name}`;
  const lede =
    run.phase === "wallet"
      ? `Check your wallet and approve the deployment${stake ? ` and your ${stake} stake` : ""}. Nothing is sent until you confirm.`
      : "Keep this page open. Deployment usually takes under a minute.";
  return (
    <section className="deploy-panel" aria-labelledby="deploy-title" aria-busy="true">
      <StatusMark tone="pending">{run.phase === "wallet" ? <Wallet size={24} /> : <CircleNotch size={26} className="spin" />}</StatusMark>
      <span className="deploy-eyebrow pending">Deploying on {farm.network}</span>
      <h1 id="deploy-title">{headline}</h1>
      <p className="deploy-lede">{lede}</p>

      <div className="deploy-card">
        <ol className="deploy-steps" aria-label="Deployment progress">
          {PENDING_STEPS.map((step, i) => {
            const state = i < at ? "done" : i === at ? "current" : "todo";
            return (
              <li key={step.phase} className={state} aria-current={state === "current" ? "step" : undefined}>
                <span className="deploy-step-mark" aria-hidden="true">
                  {state === "done" ? <Check size={12} weight="bold" /> : state === "current" ? <CircleNotch size={14} className="spin" /> : i + 1}
                </span>
                <span>
                  <strong>{step.title}</strong>
                  <small>{step.detail(farm.network, stake)}</small>
                </span>
                <span className="sr-only">{state === "done" ? "(done)" : state === "current" ? "(in progress)" : "(waiting)"}</span>
              </li>
            );
          })}
        </ol>
        {run.tx && (
          <dl className="deploy-rows deploy-rows-top">
            <div>
              <dt>Transaction</dt>
              <dd>
                <TxLink network={farm.network} tx={run.tx} />
              </dd>
            </div>
          </dl>
        )}
      </div>
      <p className="deploy-status-line" role="status">
        {PENDING_STEPS[at]?.title ?? "Deploying"}…
      </p>
    </section>
  );
}

function Failed({ run, farm, name, onRetry, onBack }: { run: DeployRun; farm: Farm; name: string; onRetry: () => void; onBack: () => void }) {
  const error = run.error ?? { title: "Deployment failed", body: "Something went wrong while deploying.", spent: false };
  return (
    <section className="deploy-panel" aria-labelledby="deploy-title">
      <StatusMark tone="failed">
        <WarningCircle size={28} />
      </StatusMark>
      <span className="deploy-eyebrow failed">Deployment failed</span>
      <h1 id="deploy-title">{name} wasn&apos;t deployed</h1>
      <p className="deploy-lede">{error.title}</p>

      <div className="deploy-card" role="alert">
        <dl className="deploy-explain">
          <div>
            <dt>What happened</dt>
            <dd>{error.body}</dd>
          </div>
          <div>
            <dt>Fees</dt>
            <dd>{error.spent ? `The network fee for the failed attempt was spent and isn't refunded.` : "Nothing was charged."}</dd>
          </div>
          <div>
            <dt>What you can do</dt>
            <dd>Your draft is saved. Try again, or go back to review and check the settings first.</dd>
          </div>
        </dl>
        {run.tx && (
          <dl className="deploy-rows deploy-rows-top">
            <div>
              <dt>Transaction</dt>
              <dd>
                <TxLink network={farm.network} tx={run.tx} />
              </dd>
            </div>
          </dl>
        )}
      </div>

      <div className="deploy-actions">
        <button type="button" className="button primary" onClick={onRetry}>
          <ArrowClockwise size={15} /> Try again
        </button>
        <button type="button" className="button" onClick={onBack}>
          Back to review
        </button>
      </div>
    </section>
  );
}
