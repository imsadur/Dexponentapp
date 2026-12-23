"use client";
import { lockDaysFor, lockLabel, raiseCap, STAKE_RULES } from "@/domain/manager-stake";
import { stakeOf } from "./stake-ui";
import { parseTiers, quarterlyRate, tierLabel, tiersOn } from "@/domain/fee-schedule";
import { richTextPlain, thesisOf, thesisSummary } from "@/domain/thesis";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle as CheckCircle2,
  Clock,
  FloppyDisk as Save,
  Info,
  WarningOctagon,
  X,
  Plant,
  ChartLineUp,
  HandCoins,
  SlidersHorizontal,
} from "@phosphor-icons/react";
import {
  FEATURE_LABELS,
  degenVenues,
  farmFeatures,
  isBasketType,
  makeFarm,
  riskFor,
  simulate,
  templateById,
  validateStrategy,
  type Farm,
  type StrategyType,
  type Values,
  protocolsOf,
} from "@/domain/strategy";
import { deploymentAdapter } from "@/adapters/deployment";
import { deployDemoFarm } from "@/domain/farm-actions";
import { isStable } from "@/domain/trading";
import { farmDetailHref } from "@/domain/routes";
import { useApp } from "./provider";
import { accessRequestHref, LaunchGate, readyToLaunch } from "./launch-gate";
import { cleanTicker, demoAddress, demoTxId, tickerFromName } from "@/domain/dtf";
import { DeployStatus, type DeployRun } from "./deploy-status";
import { feeAccessOf, previewFeeAccess } from "@/domain/fee-access";
import { KYC_LEVELS, kycLevelOf } from "@/domain/kyb";
import { DEFAULT_CATEGORY, optionForFarm, optionType, STRATEGY_CATEGORIES, type StrategyCategoryId } from "@/domain/strategy-categories";
import { DTF_MAX_LEVERAGE, linkLabel, parseLinks, parseMarkets, parseNetworks } from "@/domain/venues";
import { detailsErrors, DetailsStep, hiddenDetailKeys, NOT_ASKED, IDENTITY_KEYS, identityErrors, IdentityStep } from "./wizard-steps";
import { accessKey, type AccessRecord } from "@/domain/access";
import { useAccessStatus } from "./notifications-panel";
import { PageSkeleton } from "./loaders";
import { DegenRiskAlert } from "./degen-risk";
import { StrategyGraphic } from "./strategy-graphics";

import {
  Badge,
  AssetIcon,
  AssetList,
  EmptyState,
  money,
  NetworkIcon,
  Notice,
  TemplateIcon,
} from "./ui";

/**
 * Three visible stages. Internal step indices (persisted on drafts as `farm.step`) keep the
 * original 0–5 numbering so older drafts resume correctly: 2 folds into 1, 4 and 5 into 3.
 */
const stages = [
  { label: "Strategy", step: 0 },
  { label: "Identity", step: 1 },
  { label: "Details", step: 2 },
  { label: "Review & deploy", step: 3 },
];
const stageOf = (step: number) => (step >= 3 ? 3 : step >= 2 ? 2 : step >= 1 ? 1 : 0);
/** "Step 2 of 3" for a saved draft, in the same stages the builder shows. */
export const draftProgress = (step: number) => ({ stage: stageOf(step) + 1, of: stages.length });
const normalizeStep = (step: number) => stages[stageOf(step)].step;
/** Strategy chips: one illustrative icon per strategy (duotone, tinted per strategy in CSS). */
const CATEGORY_ICONS: Record<StrategyCategoryId, React.ReactNode> = {
  STAKING: <Plant size={22} weight="duotone" />,
  TRADING: <ChartLineUp size={22} weight="duotone" />,
  LENDING: <HandCoins size={22} weight="duotone" />,
  CUSTOM: <SlidersHorizontal size={22} weight="duotone" />,
};
export function Wizard({ farmId }: { farmId?: string }) {
  const app = useApp(),
    router = useRouter();
  const editingExisting = Boolean(farmId);
  const [farm, setFarm] = useState<Farm | null>(null);
  const [type, setType] = useState<StrategyType | null>(null);
  const [category, setCategory] = useState<StrategyCategoryId>(DEFAULT_CATEGORY);
  const [step, setStep] = useState(0);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [accepted, setAccepted] = useState(false);
  const [success, setSuccess] = useState(false);
  const [initialized, setInitialized] = useState(false);
  const [saveLabel, setSaveLabel] = useState("Not saved yet");
  const heading = useRef<HTMLHeadingElement>(null);
  const saveRef = useRef(app.saveFarm);
  saveRef.current = app.saveFarm;
  // Anyone can build a DTF. Sign-in, a wallet and DTF access are checked only at launch.
  const access = useAccessStatus(app.session?.identifier);
  const readiness = { signedIn: Boolean(app.session), wallet: Boolean(app.wallet), access };
  const [launchGate, setLaunchGate] = useState(false);
  const [deploy, setDeploy] = useState<DeployRun | null>(null);
  const deployTimers = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => () => deployTimers.current.forEach(clearTimeout), []);
  // When the access request went in, for the "under review" row on the last step.
  const [requestedOn, setRequestedOn] = useState("");
  useEffect(() => {
    const id = app.session?.identifier;
    if (access !== "requested" || !id) return setRequestedOn("");
    try {
      const at = (JSON.parse(localStorage.getItem(accessKey(id)) || "{}") as Partial<AccessRecord>).request?.submittedAt;
      setRequestedOn(at ? new Date(at).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : "");
    } catch {
      setRequestedOn("");
    }
  }, [access, app.session?.identifier]);
  useEffect(() => {
    if (!app.ready || initialized) return;
    const params = new URLSearchParams(window.location.search);
    const id = farmId || params.get("draft");
    const existing = id ? app.farms.find((f) => f.id === id) : null;
    if (existing) {
      const copy = structuredClone(existing);
      if (existing.source === "demo" && !editingExisting) {
        copy.id = crypto.randomUUID();
        copy.source = "local";
        copy.status = "DRAFT";
        copy.tvl = 0;
        copy.apy = 0;
        copy.performance = 0;
        copy.events = [];
      }
      setFarm(copy);
      setType(copy.type);
      setCategory(optionForFarm(copy)?.category.id ?? DEFAULT_CATEGORY);
      setStep(editingExisting ? 1 : normalizeStep(Math.min(copy.step, 5)));
    } else {
      const t = templateById(params.get("template") || "");

      if (t) {
        setType(t.type);
        setCategory(optionForFarm({ templateId: t.id, type: t.type })?.category.id ?? DEFAULT_CATEGORY);
        setFarm(makeFarm(t, crypto.randomUUID()));
        setStep(1);
      }
    }
    setInitialized(true);
  }, [app.ready, app.farms, editingExisting, farmId, initialized]);
  useEffect(() => {
    if (!farm || success) return;
    setSaveLabel("Saving…");
    const timer = setTimeout(() => {
      saveRef.current(farm);
      setSaveLabel("All changes saved");
    }, 350);
    return () => clearTimeout(timer);
  }, [farm, success]);
  const currentFarm = useRef(farm);
  currentFarm.current = farm;
  const successRef = useRef(success);
  successRef.current = success;
  useEffect(
    () => () => {
      if (currentFarm.current && !successRef.current)
        saveRef.current(currentFarm.current);
    },
    [],
  );
  const t = farm ? templateById(farm.templateId, farm.type) : null;
  const values = farm?.values || {};
  const allocations = farm?.allocations || [];
  const risk = t ? riskFor(t, values) : "MEDIUM";
  function change(patch: Partial<Farm>) {
    setFarm((f) =>
      f
        ? {
            ...f,
            ...patch,
            status: editingExisting ? f.status : "DRAFT",
            updatedAt: new Date().toISOString(),
          }
        : f,
    );
    setAccepted(false);
    setErrors({});
  }
  function value(key: string, v: string | number) {
    let next = { ...values, [key]: v };
    if (key === "strategy" && v === "Liquidity Provision")
      next = { ...next, protocol: "Aerodrome", pool: "ETH / USDC" };
    if (key === "strategy" && v === "Lending")
      next = { ...next, protocol: "Aave" };
    change({
      values: next,
      name: String(next.name),
    });
    if (key === "allocationMethod" && v === "Equal Weight" && farm) {
      const n = farm.allocations.length;
      change({
        values: next,
        allocations: farm.allocations.map((a, i) => ({
          ...a,
          weight:
            i === n - 1
              ? 100 - (Math.round((100 / n) * 100) / 100) * (n - 1)
              : Math.round((100 / n) * 100) / 100,
        })),
      });
    }
  }
  function go(n: number) {
    setStep(n);
    setErrors({});
    if (farm)
      setFarm({ ...farm, step: n, updatedAt: new Date().toISOString() });
    requestAnimationFrame(() => heading.current?.focus());
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  function next() {
    if (farm && t && (step === 1 || step === 2)) {
      const all = validateStrategy(t, values, allocations, farm.network);
      const e =
        step === 1
          ? identityErrors(values)
          : {
              // Fields not asked for in the flow keep template defaults, so they can't block it here.
              ...Object.fromEntries(Object.entries(all).filter(([key]) => !IDENTITY_KEYS.has(key) && !hiddenDetailKeys(t).has(key))),
              ...detailsErrors(farm, values),
            };
      setErrors(e);
      if (Object.keys(e).length) {
        requestAnimationFrame(() =>
          document.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(),
        );
        return;
      }
    }
    go(stages[Math.min(stageOf(step) + 1, stages.length - 1)].step);
  }
  /** Picks a template and goes straight to Identity, starting from its defaults. Re-picking keeps the work. */
  function chooseTemplate(templateId: string) {
    const template = templateById(templateId)!;
    const next = template.type;
    let base = farm && farm.templateId === template.id ? farm : null;
    if (!base) {
      base = makeFarm(template, farm?.id || crypto.randomUUID());
      base.name = "";
      base.values.name = "";
      base.values.tokenName = "";
    }
    setType(next);
    setAccepted(false);
    setErrors({});
    setFarm({ ...base, step: 1, updatedAt: new Date().toISOString() });
    setStep(1);
    requestAnimationFrame(() => heading.current?.focus());
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  /**
   * Walks the deployment through wallet → submit → confirm, then marks the DTF live. Preview only:
   * nothing is sent. `?deploy=pending` holds it in progress, `?deploy=reject` simulates a wallet
   * rejection and `?deploy=fail` a failed on-chain transaction, so every state can be reviewed.
   */
  function runDeploy(projectedApy: number) {
    if (!farm || !t) return;
    deployTimers.current.forEach(clearTimeout);
    deployTimers.current = [];
    const mode = new URLSearchParams(window.location.search).get("deploy");
    const attempt = `${farm.id}:${Date.now()}`;
    const tx = demoTxId(farm.network, `${attempt}:tx`);
    const later = (ms: number, fn: () => void) => deployTimers.current.push(setTimeout(fn, ms));
    window.scrollTo({ top: 0 });
    setDeploy({ phase: "wallet" });
    if (mode === "reject") {
      later(1600, () =>
        setDeploy({
          phase: "failed",
          error: {
            title: "The transaction was rejected in your wallet.",
            body: "The deployment request was declined in your wallet, so no transaction was sent.",
            spent: false,
          },
        }),
      );
      return;
    }
    later(1500, () => setDeploy({ phase: "submitting", tx }));
    later(2900, () => setDeploy({ phase: "confirming", tx }));
    if (mode === "pending") return;
    if (mode === "fail") {
      later(4600, () =>
        setDeploy({
          phase: "failed",
          tx,
          error: {
            title: `The deployment transaction failed on ${farm.network}.`,
            body: "The network reverted the deployment transaction, so no DTF contract was created.",
            spent: true,
          },
        }),
      );
      return;
    }
    later(4600, () => {
      const finished = deployDemoFarm({ ...farm, name: String(values.name) }, risk, projectedApy);
      app.saveFarm(finished);
      setFarm(finished);
      setSuccess(true);
      setDeploy({ phase: "success", tx, address: demoAddress(finished.network, `${finished.id}:contract`) });
    });
  }
  function finish() {
    if (!farm || !t || !accepted) return;
    if (!editingExisting && !readyToLaunch(readiness)) {
      // Keep the work, then explain the one missing onboarding step.
      app.saveFarm(farm);
      setLaunchGate(true);
      return;
    }
    try {
      deploymentAdapter.prepare(farm, t);
      const projected = simulate(values, farm.type, "Base", 90);
      if (editingExisting) {
        const updated = {
          ...farm,
          name: String(values.name),
          risk,
          apy: Math.max(0, Number(projected.apy.toFixed(2))),
          updatedAt: new Date().toISOString(),
          events: [...farm.events, "DTF configuration updated"],
        };
        app.saveFarm(updated);
        setFarm(updated);
        setSuccess(true);
        app.toast(`${updated.name} updated.`);
        router.push(farmDetailHref(updated.id));
        return;
      }
      runDeploy(projected.apy);
    } catch (e) {
      setErrors({
        deployment:
          e instanceof Error ? e.message : "Unable to prepare deployment.",
      });
    }
  }
  if (!app.ready || !initialized)
    return <PageSkeleton variant="form" label="Loading DTF builder" />;
  if (farmId && !app.farms.some((f) => f.id === farmId))
    return (
      <EmptyState
        title="DTF not found"
        description="Check the link or open My DTFs."
        href="/app/farms"
        label="View DTFs"
      />
    );
  if (deploy && farm && t)
    return (
      <DeployStatus
        run={deploy}
        farm={farm}
        template={t}
        onRetry={() => runDeploy(simulate(values, farm.type, "Base", 90).apy)}
        onBack={() => {
          setDeploy(null);
          window.scrollTo({ top: 0 });
        }}
      />
    );
  if (success && farm)
    return (
      <div className="success-page">
        <span className="success-icon">
          <CheckCircle2 size={38} />
        </span>
        <Badge tone="mint">ACTIVE</Badge>
        <h1>DTF created</h1>
        <p>
          <strong>{farm.name}</strong> now appears in My DTFs.
        </p>
        {app.storageError && <Notice tone="warning">{app.storageError}</Notice>}
        <div className="hero-actions">
          <Link className="button primary" href={farmDetailHref(farm.id)}>
            Manage DTF <ArrowRight size={16} />
          </Link>
          <button
            className="button"
            onClick={() => {
              const blob = new Blob([JSON.stringify(farm, null, 2)], {
                type: "application/json",
              });
              const url = URL.createObjectURL(blob);
              const a = document.createElement("a");
              a.href = url;
              a.download = "farm-strategy.json";
              a.click();
              URL.revokeObjectURL(url);
            }}
          >
            Export configuration
          </button>
        </div>
      </div>
    );
  const stage = stageOf(step);
  const titles = [
    "Choose a strategy",
    "Name and brand your DTF",
    "Set up your DTF",
    editingExisting ? "Review & save" : "Review & deploy",
  ];
  const descriptions = [
    "Pick a strategy, then a template.",
    "",
    "Everything starts from sensible defaults. Change only what you need.",
    editingExisting
      ? "Check everything once, then save your changes."
      : "Check everything once. You can edit any section before deploying.",
  ];
  const plan =
    farm &&
    t &&
    !Object.keys(validateStrategy(t, values, allocations, farm.network)).length
      ? deploymentAdapter.prepare(farm, t)
      : null;
  const launchNets = farm ? parseNetworks(values.launchNetworks, farm.network) : [];
  const draftHref = farm ? `/app/farms/new/?draft=${farm.id}` : "/app/farms/new/";
  const ticker = cleanTicker(values.tokenSymbol) || tickerFromName(String(values.name || "").trim() || t?.name || "DTF");
  // Without approved access, the last step asks for access instead of deploying.
  const underReview = !editingExisting && readiness.signedIn && access === "requested";
  // Access already requested: nothing to ask for again, deploy unlocks on approval.
  const needsAccess = !editingExisting && !underReview && !(readiness.signedIn && access === "granted");
  const openAccessGate = () => {
    if (farm) app.saveFarm(farm);
    setLaunchGate(true);
  };
  const exitHref = editingExisting && farm ? farmDetailHref(farm.id) : "/app/farms";
  return (
    <div className="wizard">
      <header className="wizard-bar">
        <div className="wizard-bar-title">
          <Link href={exitHref} className="icon-button wizard-close" aria-label={editingExisting ? "Close and return to the DTF" : "Close and return to My DTFs"}>
            <X size={15} />
          </Link>
          <strong>{editingExisting ? "Edit DTF" : "New DTF"}</strong>
          {farm && (() => {
            // Strategy tab and template, e.g. "Staking · SOL Liquid Staking"; the engine name for anything unmapped.
            const at = optionForFarm(farm);
            return <span>· {at ? `${at.category.title} · ${at.option.title}` : typeName[farm.type]}</span>;
          })()}
        </div>
        <div className="wizard-bar-actions">
          <span className="save-status">
            <Save size={13} />
            {app.storageError ? "Save unavailable" : saveLabel}
          </span>
          <button
            className="button small"
            onClick={() => {
              if (farm) app.saveFarm(farm);
              router.push(editingExisting && farm ? farmDetailHref(farm.id) : "/app/farms/drafts");
            }}
          >
            {editingExisting ? "Save & return" : "Save & exit"}
          </button>
        </div>
      </header>
      <LaunchGate
        open={launchGate}
        onClose={() => setLaunchGate(false)}
        dtfName={String(values.name || "")}
        draftHref={draftHref}
        readiness={readiness}
        wallet={app.wallet}
        email={app.session?.identifier?.includes("@") ? app.session.identifier : undefined}
      />
      <div className={`wizard-body ${stage === 3 ? "is-review" : ""}`}>
      <div className="wizard-heading">
        <h1 ref={heading} tabIndex={-1}>
          {titles[stage]}
        </h1>
        {descriptions[stage] && <p>{descriptions[stage]}</p>}
      </div>
      {step === 0 && (
        <div className={`strategy-selection-stage ${type ? "has-selection" : ""}`}>
          {/* Strategies as tabs; each tab lists its templates as cards. */}
          <div className="strategy-chips" role="tablist" aria-label="Strategies">
            {STRATEGY_CATEGORIES.map((c) => (
              <button
                key={c.id}
                type="button"
                role="tab"
                id={`strategy-tab-${c.id}`}
                aria-selected={category === c.id}
                aria-controls="strategy-panel"
                tabIndex={category === c.id ? 0 : -1}
                className={`strategy-chip ${c.id.toLowerCase()} ${category === c.id ? "active" : ""}`}
                onClick={() => setCategory(c.id)}
                onKeyDown={(event) => {
                  const i = STRATEGY_CATEGORIES.findIndex((x) => x.id === category);
                  const n = STRATEGY_CATEGORIES.length;
                  const to = event.key === "ArrowRight" ? (i + 1) % n : event.key === "ArrowLeft" ? (i - 1 + n) % n : event.key === "Home" ? 0 : event.key === "End" ? n - 1 : -1;
                  if (to < 0) return;
                  event.preventDefault();
                  const id = STRATEGY_CATEGORIES[to].id;
                  setCategory(id);
                  document.getElementById(`strategy-tab-${id}`)?.focus();
                }}
              >
                <span className="strategy-chip-icon" aria-hidden="true">{CATEGORY_ICONS[c.id]}</span>
                <span className="strategy-chip-label">{c.title}</span>
                <span className="strategy-tab-count" aria-label={`${c.options.length} templates`}>{c.options.length}</span>
              </button>
            ))}
          </div>
          {(() => {
            const active = STRATEGY_CATEGORIES.find((c) => c.id === category)!;
            const picked = farm ? optionForFarm(farm)?.option.templateId : undefined;
            return (
              <div role="tabpanel" id="strategy-panel" aria-labelledby={`strategy-tab-${active.id}`}>
                <p className="strategy-tab-intro">{active.description}</p>
                <div className="family-grid creation-families">
                  {active.options.map((o) => {
                    const oType = optionType(o);
                    const selected = picked === o.templateId;
                    return (
                      <button
                        key={o.templateId}
                        type="button"
                        aria-pressed={selected}
                        className={`family-card ${oType.toLowerCase()} ${selected ? "selected" : ""}`}
                        onClick={() => chooseTemplate(o.templateId)}
                      >
                        <div className="card-top">
                          <span className="family-meta">
                            <span className="family-network">
                              <NetworkIcon network={o.network} size={16} />
                              {o.network}
                            </span>
                            {oType === "SUPER" && <span className="family-network">+ Hyperliquid</span>}
                            {o.highRisk && (
                              <span className="family-risk">
                                <WarningOctagon size={12} weight="fill" aria-hidden="true" /> High risk
                              </span>
                            )}
                          </span>
                          <span className="selection-dot" aria-hidden="true">
                            {selected && <Check size={13} />}
                          </span>
                        </div>
                        <div className="family-illustration strategy-card-detail">
                          <StrategyGraphic type={oType} flow={o.flow} />
                        </div>
                        <h2>{o.title}</h2>
                        <p className="strategy-card-detail">{o.description}</p>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })()}
          {type === "DEGEN" && <DegenRiskAlert />}
        </div>
      )}
      {stage === 3 && farm && t && (
        <div className="review-deploy">
          {farm.type === "DEGEN" && <DegenRiskAlert />}
          {underReview && (
            <div className="review-pending" role="status">
              <Clock size={22} aria-hidden="true" />
              <div>
                <strong>Your access request is under review</strong>
                <p>We&apos;ll email you when you&apos;re approved, usually within 2–3 business days. Your draft is saved, so you can deploy in one click once approved.</p>
              </div>
            </div>
          )}
          <section className="review-card" aria-labelledby="review-card-title">
            <header className="review-card-head">
              <span className={`dtf-logo ${farm.type.toLowerCase()} lg ${farm.icon ? "has-img" : ""}`}>
                {farm.icon ? <img src={farm.icon} alt="" /> : <span className="dtf-monogram" aria-hidden="true">{ticker.slice(0, ticker.length > 3 ? 2 : 3)}</span>}
              </span>
              <div className="review-card-title">
                <h2 id="review-card-title">{String(values.name || "").trim() || "Untitled DTF"}</h2>
                <p>
                  <span className="dtf-ticker">${ticker}</span>
                  <span className={`dtf-type ${farm.type.toLowerCase()}`}>{typeName[farm.type]}</span>
                  <span className="dtf-card-network" title={farm.network}>
                    <NetworkIcon network={farm.network} size={18} />
                    <span className="sr-only">{farm.network}</span>
                  </span>
                </p>
              </div>
            </header>
            {reviewSections(farm, t, values, allocations).map((section) => (
              <section className="review-group" key={section.title} aria-label={section.title}>
                <div className="review-group-head">
                  <h3>{section.title}</h3>
                  <button type="button" className="text-link" onClick={() => go(section.step)} aria-label={`Edit ${section.title.toLowerCase()}`}>
                    Edit
                  </button>
                </div>
                <dl>
                  {section.rows.map(([label, val]) => (
                    <div key={label}>
                      <dt>{label}</dt>
                      <dd>{val}</dd>
                    </div>
                  ))}
                </dl>
              </section>
            ))}
          </section>
          <section className="review-card ready-card" aria-labelledby="ready-title">
            <h3 id="ready-title" className={`ready-title ${!editingExisting && !readyToLaunch(readiness) ? "pending" : ""}`}>
              {editingExisting ? "Ready to save" : readyToLaunch(readiness) ? "Ready to deploy" : "Before you deploy"}
            </h3>
            {!editingExisting && (
              <ul className="ready-list">
                <ReadyItem done={readiness.wallet}>
                  {app.wallet ? <>Wallet <code>{`${app.wallet.slice(0, 6)}…${app.wallet.slice(-4)}`}</code> connected</> : "Wallet not connected"}
                </ReadyItem>
                <ReadyItem done>{`${launchNets.length > 1 ? "Networks" : "Network"}: ${launchNets.join(", ")}`}</ReadyItem>
                <ReadyItem
                  done={readiness.signedIn && access === "granted"}
                  action={
                    access === "granted" && readiness.signedIn ? undefined : access === "requested" || access === "rejected" ? (
                      <Link className="text-link ready-action" href={accessRequestHref(draftHref, readiness.signedIn)}>
                        {access === "rejected" ? "View details" : "View request"}
                      </Link>
                    ) : (
                      <Link className="text-link ready-action" href={accessRequestHref(draftHref, readiness.signedIn)}>
                        Request access
                      </Link>
                    )
                  }
                >
                  {access === "granted" && readiness.signedIn ? "DTF access approved" : underReview ? `DTF access under review${requestedOn ? ` · submitted ${requestedOn}` : ""}` : readiness.signedIn && access === "rejected" ? "DTF access not approved" : "DTF access needed"}
                </ReadyItem>
              </ul>
            )}
            <div className="ready-fee">
              <span>Estimated network fee</span>
              <strong>{editingExisting ? "None" : formatDeployFee(launchNets)}</strong>
            </div>
            <label className="check-label ready-check">
              <input type="checkbox" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} />
              {editingExisting
                ? "I've reviewed the updated configuration."
                : "I've reviewed the strategy, fees and settings. Some settings can't be changed after deployment."}
            </label>
            {errors.deployment && (
              <p className="field-error" role="alert">
                {errors.deployment}
              </p>
            )}
          </section>
        </div>
      )}
      {(stage === 1 || stage === 2) && farm && t && (
        <div className="builder-grid no-builder-visual">
          <div className="configuration">
            {stage === 1 && (
              <IdentityStep farm={farm} t={t} values={values} allocations={allocations} errors={errors} change={change} setErrors={setErrors} />
            )}
            {stage === 2 && (
              <DetailsStep
                farm={farm}
                t={t}
                values={values}
                allocations={allocations}
                errors={errors}
                change={change}
                setErrors={setErrors}
              />
            )}
          </div>
          <aside className="strategy-summary wizard-preview" aria-labelledby="wizard-preview-title">
            <div className="wizard-preview-head">
              <span id="wizard-preview-title">Preview</span>
              <small>How subscribers will see it</small>
            </div>
            <article className="dtf-card wizard-preview-card">
              <header className="dtf-card-head">
                <span className={`dtf-logo ${farm.type.toLowerCase()} md ${farm.icon ? "has-img" : ""}`}>
                  {farm.icon ? <img src={farm.icon} alt="" /> : <TemplateIcon id={t.id} type={farm.type} size={22} />}
                </span>
                <div className="dtf-card-title">
                  <h2 className={String(values.name || "").trim() ? undefined : "is-placeholder"}>
                    {String(values.name || "").trim() || "Untitled DTF"}
                  </h2>
                  <p>
                    <span className={`dtf-type ${farm.type.toLowerCase()}`}>{farm.type === "PERPETUAL" ? "Perp" : typeName[farm.type]}</span>
                    <span className="dtf-card-network" title={farm.network}>
                      <NetworkIcon network={farm.network} size={14} />
                      <span className="sr-only">{farm.network}</span>
                    </span>
                  </p>
                </div>
              </header>
              <p className={`wizard-preview-desc ${thesisSummary(thesisOf(values), 160) ? "" : "is-placeholder"}`}>
                {thesisSummary(thesisOf(values), 160) || "The opening lines of your DTF thesis show here."}
              </p>
              <div className="dtf-card-apy">
                <div>
                  <span>Return</span>
                  <strong className="is-placeholder">—</strong>
                  <small>Shows after launch</small>
                </div>
                <div className="dtf-card-target">
                  <span>Target APR</span>
                  <strong>{values.assumedApr === "" || values.assumedApr === undefined ? "—" : `${values.assumedApr}%`}</strong>
                  <small>Estimated</small>
                </div>
              </div>
              <dl className="dtf-card-rows">
                <div><dt>{parseNetworks(values.launchNetworks, farm.network).length > 1 ? "Networks" : "Network"}</dt><dd className="token-line">{parseNetworks(values.launchNetworks, farm.network).map((n) => <NetworkIcon key={n} network={n} size={16} />)}{parseNetworks(values.launchNetworks, farm.network).join(", ")}</dd></div>
                {farm.type === "PERPETUAL" ? (
                  <>
                    <div><dt>Markets</dt><dd>{parseMarkets(values.markets, values).map((m) => `${m.symbol}-USD`).join(", ") || `Any ${String(values.venue || "venue")} market`}</dd></div>
                    <div><dt>{protocolsOf(values, true).length > 1 ? "Venues" : "Venue"}</dt><dd>{protocolsOf(values, true).join(", ")}</dd></div>
                    <div><dt>Max leverage</dt><dd>{values.leverage}×</dd></div>
                  </>
                ) : (
                  <>
                    <div><dt>{protocolsOf(values).length > 1 ? "Protocols" : "Protocol"}</dt><dd>{protocolsOf(values).join(", ")}</dd></div>
                    <div><dt>Base token</dt><dd className="token-line"><AssetIcon symbol={String(values.asset)} size={16} />{String(values.asset)}</dd></div>
                  </>
                )}
                {isBasketType(farm.type) && (
                  <div><dt>Assets</dt><dd><AssetList symbols={allocations.map((a) => a.asset)} size={16} /></dd></div>
                )}
                <div><dt>Performance fee</dt><dd>{`${values.performanceFee}%`}</dd></div>
                <div><dt>Visibility</dt><dd>{values.visibility === "Private" ? "Private" : "Public"}</dd></div>
              </dl>
            </article>
            <p className="wizard-preview-note">
              <Info size={14} aria-hidden="true" />
              Updates as you type. Empty fields show as placeholders.
            </p>
          </aside>
        </div>
      )}
      {Object.keys(errors).length > 0 && (stage === 1 || stage === 2) && (
        <p className="field-error wizard-error" role="alert">
          Resolve the highlighted fields to continue.
        </p>
      )}
      </div>
      <footer className="wizard-footer">
        {stage === 0 ? (
          <Link className="button" href={exitHref}>
            <ArrowLeft size={15} />
            {editingExisting ? "Back to DTF" : "My DTFs"}
          </Link>
        ) : (
          <button className="button" onClick={() => go(stages[stage - 1].step)}>
            <ArrowLeft size={15} />
            Back
          </button>
        )}
        <nav aria-label="Creation steps" className="stepper">
          {stages.map((s, i) => (
            <button
              key={s.label}
              type="button"
              aria-current={i === stage ? "step" : undefined}
              aria-label={`Step ${i + 1} of ${stages.length}: ${s.label}${i < stage ? " (done)" : ""}`}
              disabled={i > stage}
              onClick={() => go(s.step)}
              className={`${i === stage ? "active" : ""} ${i < stage ? "done" : ""}`}
            >
              <span>{i < stage ? <Check size={11} weight="bold" /> : i + 1}</span>
              <em>{s.label}</em>
            </button>
          ))}
        </nav>
        <button
          className="button primary"
          disabled={(stage === 0 && !farm) || (stage === 3 && (underReview || (!needsAccess && !accepted)))}
          onClick={stage === 3 ? (needsAccess ? openAccessGate : finish) : next}
        >
          {stage < 2
            ? "Next"
            : stage === 2
              ? "Review"
              : editingExisting ? "Save changes" : needsAccess ? (<><span className="cta-long">Request access to deploy</span><span className="cta-short">Request access</span></>) : "Deploy DTF"}
          {(stage < 3 || needsAccess) && <ArrowRight size={15} />}
        </button>
      </footer>
    </div>
  );
}
const typeName: Record<StrategyType, string> = { INDEX: "Index", SPOT: "Spot", PERPETUAL: "Perpetual", DEGEN: "Degen", REBALANCED: "Rebalanced", SUPER: "Super" };

function ReadyItem({ done, action, children }: { done: boolean; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <li className={done ? "done" : "todo"}>
      <span className="ready-mark" aria-hidden="true">{done ? <Check size={11} weight="bold" /> : <Clock size={11} />}</span>
      <span className="ready-label">{children}</span>
      <span className="sr-only">{done ? "(done)" : "(to do)"}</span>
      {action}
    </li>
  );
}

/**
 * Estimated cost of the deployment transactions, by network. A preview figure for planning; the
 * wallet shows the exact fee before anything is signed.
 */
const DEPLOY_FEE_ESTIMATE: Record<string, string> = { Base: "$0.42", Solana: "$0.03", Arbitrum: "$0.38", Ethereum: "$18.60" };
const estimatedDeployFee = (network: string) => DEPLOY_FEE_ESTIMATE[network] ?? "$0.50";
/** Total estimate across every network the DTF deploys to. */
function formatDeployFee(networks: string[]) {
  const total = networks.reduce((sum, n) => sum + Number(estimatedDeployFee(n).replace("$", "")), 0);
  const amount = "≈ $" + total.toFixed(2);
  return networks.length > 1 ? amount + " · " + networks.length + " networks" : amount;
}

const chips = (items: string[]) => (
  <span className="review-chips">
    {items.map((item) => (
      <span className="review-chip" key={item}>{item}</span>
    ))}
  </span>
);

type ReviewSection = { title: string; step: number; rows: [string, React.ReactNode][] };

/** Review groups for the final step: what the DTF trades, how big it can get, and what it charges. */
function reviewSections(farm: Farm, t: NonNullable<ReturnType<typeof templateById>>, v: Values, allocations: Farm["allocations"]): ReviewSection[] {
  const field = (key: string) => t.fields.find((f) => f.key === key);
  const fmt = (key: string) => {
    const f = field(key);
    const raw = v[key];
    if (raw === undefined || raw === "") return "—";
    if (key === "capacity") return money(Number(raw));
    const n = typeof raw === "number" ? raw.toLocaleString("en-US", { maximumFractionDigits: 2 }) : raw;
    if (f?.unit === "% / year") return `${n}% / yr`;
    if (f?.unit === "% of gains" || f?.unit === "%") return `${n}%`;
    if (f?.unit === "×") return `${n}×`;
    return f?.unit ? `${n} ${f.unit}` : String(n);
  };
  const has = (key: string) => Boolean(field(key)) && v[key] !== undefined;
  // Values the flow doesn't ask for come from the template; label them so the manager knows.
  // Only what the manager actually set: fields the flow no longer asks for (direction, margin,
  // management fee, TVL capacity) stay out of the review.
  const pick = (pairs: [string, string][]) =>
    pairs.filter(([, key]) => has(key) && !NOT_ASKED.has(key)).map(([label, key]) => [label, fmt(key)] as [string, React.ReactNode]);
  const docs = farm.documents?.length ?? 0;
  const links = parseLinks(v.links);
  const networks = parseNetworks(v.launchNetworks, farm.network);
  const R = (label: string, value: React.ReactNode) => [label, value] as [string, React.ReactNode];
  const networkRow = R(networks.length > 1 ? "Networks" : "Network", networks.length > 1 ? chips(networks) : networks[0]);

  const market: ReviewSection =
    farm.type === "PERPETUAL"
      ? {
          title: "Markets",
          step: 2,
          rows: [
            networkRow,
            R("Venue", String(v.venue)),
            R("Markets", parseMarkets(v.markets, v).length ? chips(parseMarkets(v.markets, v).map((m) => `${m.symbol}-USD · ${m.max}×`)) : `Any ${String(v.venue || "venue")} market · up to ${DTF_MAX_LEVERAGE}×`),
            ...pick([["Direction", "direction"]]),
          ],
        }
      : farm.type === "SPOT"
        ? { title: "Markets", step: 2, rows: [networkRow, ...pick([["Protocol", "protocol"], ["Strategy", "strategy"]]), ...(v.pool ? [R("Pool", chips([String(v.pool)]))] : [])] }
        : {
            title: "Markets",
            step: 2,
            rows: [
              networkRow,
              R(allocations.length === 1 ? "Pair" : "Pairs", chips(allocations.map((a) => `${a.asset} / ${v.asset}`))),
              ...pick([["Protocol", "protocol"]]),
            ],
          };
  const sections: ReviewSection[] = [market];
  if (isBasketType(farm.type)) {
    if (farm.type === "SUPER")
      sections.push({
        title: "Manager features",
        step: 2,
        rows: [
          R("Turned on", farmFeatures(farm).map((f) => FEATURE_LABELS[f].title).join(" · ") || "None"),
          ...(farmFeatures(farm).includes("perps") ? [R("Max perp leverage", `${Number(farm.values.leverage) || 1}× on Hyperliquid`)] : []),
        ],
      });
    sections.push(
      farm.type === "DEGEN"
        ? { title: "Tokens", step: 2, rows: [R("Can trade", `Every token on ${degenVenues(v).map((x) => x.name).join(", ")} · via Jupiter`)] }
        : { title: "Indicative allocation", step: 2, rows: allocations.map((a) => R(a.asset, farm.type === "REBALANCED" || farm.type === "SUPER" ? `Target ${a.weight}%` : `Up to ${a.weight}%`)) },
    );
  }
  const sizing: ReviewSection = {
    title: farm.type === "PERPETUAL" ? "Leverage" : "Capital",
    step: 2,
    rows: pick(
      farm.type === "PERPETUAL"
        ? [["Max leverage", "leverage"], ["Margin", "margin"]]
        : farm.type === "SPOT"
          ? [["Capital allocated", "allocation"]]
          : [],
    ),
  };
  if (sizing.rows.length) sections.push(sizing);
  sections.push({
    title: "Identity",
    step: 1,
    rows: [
      R("Ticker", `$${cleanTicker(v.tokenSymbol) || tickerFromName(String(v.name || "").trim() || "DTF")}`),
      R("Token name", String(v.tokenName || v.name || "").trim() || "—"),
      R("DTF thesis", (() => {
        const thesis = thesisOf(v);
        const words = richTextPlain(thesis).split(/\s+/).filter(Boolean).length;
        return words ? `${thesisSummary(thesis, 120)} · ${words.toLocaleString("en-US")} word${words === 1 ? "" : "s"}` : "—";
      })()),
      R("Documents", docs ? `${docs} file${docs === 1 ? "" : "s"}` : "None added"),
      R("Links", links.length ? chips(links.map(linkLabel)) : "None added"),
    ],
  });
  sections.push({
    title: "Deposits & fees",
    step: 2,
    rows: [
      R("Deposit token", String(v.asset)),
      R("Minimum deposit", v.minDeposit === undefined || v.minDeposit === "" ? "—" : isStable(String(v.asset || "USDC")) ? `$${Number(v.minDeposit).toLocaleString("en-US")}` : `${Number(v.minDeposit).toLocaleString("en-US")} ${String(v.asset)}`),
      ...pick([["Performance fee", "performanceFee"]]),
      R(
        "Performance rules",
        ["High-water mark", String(v.hurdleOn) === "true" ? `${Number(v.hurdleRate)}% hurdle${String(v.catchUp) === "true" ? " with catch-up" : ""}` : null, `calculated ${String(v.perfFrequency || "Quarterly").toLowerCase()}`]
          .filter(Boolean)
          .join(" · "),
      ),
      tiersOn(v)
        ? R("Management fee", parseTiers(v.feeTiers).map((tier) => `${tierLabel(tier)}: ${tier.rate}% / yr`).join(" · "))
        : R("Management fee", `${Number(v.managementFee)}% / yr · ${quarterlyRate(Number(v.managementFee))}% / quarter`),
      ...(feeAccessOf(v, previewFeeAccess()) === "approved"
        ? pick([
            ["Entry fee", "entryFee"],
            ["Exit fee", "exitFee"],
          ])
        : [R("Entry & exit fees", feeAccessOf(v) === "requested" ? "0% · access requested, under review" : "0% · locked")]),
      ...(Number(v.earlyWithdrawalFee) > 0 ? [R("Early withdrawal fee", `${Number(v.earlyWithdrawalFee)}% within ${Number(v.minHoldDays)} days`)] : []),
      ...pick([
        ["Instant withdrawal fee", "earlyExitFee"],
        ["Cooldown", "cooldownDays"],
      ]),
    ],
  });
  const stake = stakeOf(v);
  sections.push({
    title: "Your stake",
    step: 2,
    rows: [
      R("Your stake", Number.isFinite(stake) ? `$${stake.toLocaleString("en-US")} · deposited when you deploy` : "—"),
      R("Subscribers can deposit up to", Number.isFinite(stake) ? `$${raiseCap(stake).toLocaleString("en-US")} (${STAKE_RULES.capMultiple}× your stake)` : "—"),
      R("Lock", `${lockLabel(lockDaysFor(farm.type))} from launch · set by Dexponent`),
      R("Withdrawing", `Up to ${STAKE_RULES.maxWithdrawPct}% at a time, every ${STAKE_RULES.withdrawEveryDays} days, after the lock`),
    ],
  });
  sections.push({ title: "Visibility", step: 2, rows: [R("Visibility", v.visibility === "Private" ? "Private · hidden from Explore" : "Public · listed in Explore"), R("Subscriber verification", kycLevelOf(v) ? `${KYC_LEVELS[kycLevelOf(v)! - 1].title} KYC required to deposit` : "Not required")] });
  return sections;
}

