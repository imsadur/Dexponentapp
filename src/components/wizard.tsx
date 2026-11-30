"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle as CheckCircle2,
  Clock,
  FileDoc as FileCheck2,
  Plus,
  FloppyDisk as Save,
  Info,
  X,
} from "@phosphor-icons/react";
import {
  families,
  makeFarm,
  riskFor,
  simulate,
  templateById,
  templates,
  validateStrategy,
  type Farm,
  type StrategyType,
  type Values,
} from "@/domain/strategy";
import { deploymentAdapter } from "@/adapters/deployment";
import { deployDemoFarm } from "@/domain/farm-actions";
import { farmDetailHref } from "@/domain/routes";
import { useApp } from "./provider";
import { accessRequestHref, LaunchGate, readyToLaunch } from "./launch-gate";
import { cleanTicker, demoAddress, demoTxId, tickerFromName } from "@/domain/dtf";
import { DeployStatus, type DeployRun } from "./deploy-status";
import { linkLabel, parseLinks, parseMarkets, parseNetworks } from "@/domain/venues";
import { advancedFields, detailsErrors, DetailsStep, IDENTITY_KEYS, identityErrors, IdentityStep } from "./wizard-steps";
import { accessKey, type AccessRecord } from "@/domain/access";
import { useAccessStatus } from "./notifications-panel";

import {
  Badge,
  AssetIcon,
  AssetList,
  EmptyState,
  money,
  NetworkIcon,
  Notice,
  StrategyIcon,
  TemplateIcon,
} from "./ui";

gsap.registerPlugin(useGSAP);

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
export function Wizard({ farmId }: { farmId?: string }) {
  const app = useApp(),
    router = useRouter();
  const editingExisting = Boolean(farmId);
  const [farm, setFarm] = useState<Farm | null>(null);
  const [type, setType] = useState<StrategyType | null>(null);
  const [step, setStep] = useState(0);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [success, setSuccess] = useState(false);
  const [initialized, setInitialized] = useState(false);
  const [saveLabel, setSaveLabel] = useState("Not saved yet");
  const heading = useRef<HTMLHeadingElement>(null);
  const selectionStage = useRef<HTMLDivElement>(null);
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
      setStep(editingExisting ? 1 : normalizeStep(Math.min(copy.step, 5)));
    } else {
      const t = templateById(params.get("template") || "");

      if (t) {
        setType(t.type);
        setFarm(makeFarm(t, crypto.randomUUID()));
        setStep(1);
      }
    }
    setInitialized(true);
  }, [app.ready, app.farms, editingExisting, farmId, initialized]);
  useGSAP(
    () => {
      if (!type || step !== 0) return;
      const reduceMotion = window.matchMedia(
        "(prefers-reduced-motion: reduce)",
      ).matches;
      if (reduceMotion) return;
      gsap.fromTo(
        ".template-reveal",
        { autoAlpha: 0, y: 46 },
        { autoAlpha: 1, y: 0, duration: 0.72, ease: "power3.out" },
      );
      gsap.fromTo(
        ".template-reveal .template-card",
        { autoAlpha: 0, y: 24 },
        {
          autoAlpha: 1,
          y: 0,
          duration: 0.48,
          stagger: 0.045,
          ease: "power2.out",
          delay: 0.12,
        },
      );
    },
    {
      dependencies: [type, step],
      scope: selectionStage,
      revertOnUpdate: true,
    },
  );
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
              ...Object.fromEntries(Object.entries(all).filter(([key]) => !IDENTITY_KEYS.has(key))),
              ...detailsErrors(farm, values),
            };
      setErrors(e);
      if (Object.keys(e).length) {
        if (step === 2 && advancedFields(t).some((f) => e[f.key])) setShowAdvanced(true);
        requestAnimationFrame(() =>
          document.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(),
        );
        return;
      }
    }
    go(stages[Math.min(stageOf(step) + 1, stages.length - 1)].step);
  }
  function selectTemplate(id: string) {
    const selected = templateById(id)!;
    const created = makeFarm(selected, farm?.id || crypto.randomUUID());
    setFarm(created);
    setType(selected.type);
    setAccepted(false);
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
    return (
      <div className="loading-shell">
        <div className="skeleton" />
        <div className="skeleton" />
      </div>
    );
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
    "Identity",
    "Details",
    editingExisting ? "Review & save" : "Review & deploy",
  ];
  const descriptions = [
    "Pick a strategy type, then start from a template. You can change the details next.",
    "Name and brand it. This is what LPs see first.",
    "Pick its markets and set your fees. Everything else comes from the template.",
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
          {t && farm && <span>· {t.name}</span>}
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
        <span className="wizard-eyebrow">Step {stage + 1} of {stages.length}</span>
        <h1 ref={heading} tabIndex={-1}>
          {titles[stage]}
        </h1>
        <p>{descriptions[stage]}</p>
      </div>
      {step === 0 && (
        <div
          ref={selectionStage}
          className={`strategy-selection-stage ${type ? "has-selection" : ""}`}
        >
          <div className="selection-section-heading">
            <div>
              <span>Strategy</span>
              <strong>
                {type ? "Strategy selected" : "Choose a strategy"}
              </strong>
            </div>
            {type && <small>Switch strategy to compare templates.</small>}
          </div>
          <div className="family-grid creation-families compactable-families">
            {families.map((f) => (
              <button
                key={f.type}
                aria-pressed={type === f.type}
                className={`family-card ${f.type.toLowerCase()} ${type === f.type ? "selected" : ""}`}
                onClick={() => {
                  if (type !== f.type) {
                    setFarm(null);
                    setAccepted(false);
                  }
                  setType(f.type);
                }}
              >
                <div className="card-top">
                  <span className="icon-tile">
                    <StrategyIcon type={f.type} size={27} />
                  </span>
                  <span className="selection-dot">
                    {type === f.type && <Check size={13} />}
                  </span>
                </div>
                <div className="family-illustration strategy-card-detail">
                  <StrategyMini type={f.type} />
                </div>
                <h2>{f.title}</h2>
                <p className="strategy-card-detail">{f.description}</p>
                <div className="family-use strategy-card-detail">{f.use}</div>
              </button>
            ))}
          </div>
          {type && (
            <section className="template-reveal" aria-live="polite">
              <div className="selection-section-heading template-heading">
                <div>
                  <span>Template</span>
                  <strong>Choose a template</strong>
                </div>
                <small>
                  {templates.filter((item) => item.type === type).length} templates
                </small>
              </div>
              <div className="template-grid creation-template-grid">
                {templates
                  .filter((item) => item.type === type)
                  .map((item, index) => {
                    const picked = farm?.templateId === item.id && Boolean(farm?.values.name);
                    return (
                    <button
                      key={item.id}
                      className={`template-card ${picked ? "selected" : ""}`}
                      aria-pressed={picked}
                      onClick={() => selectTemplate(item.id)}
                    >
                      <div className="card-top">
                        <span className={`icon-tile ${item.type.toLowerCase()}`}>
                          <TemplateIcon id={item.id} type={item.type} />
                        </span>
                        {picked ? (
                          <span className="selection-dot"><Check size={13} /></span>
                        ) : index === 0 ? (
                          <span className="tag">RECOMMENDED</span>
                        ) : null}
                      </div>
                      <h3>{item.name}</h3>
                      <p>{item.description}</p>
                      <div className="template-meta">
                        <span>{item.complexity}</span>
                      </div>
                      <div className="template-bottom">
                        <span className="template-assets">
                          <AssetList symbols={item.assets} size={17} />
                          <span>/ {item.protocols[0]}</span>
                        </span>
                      </div>
                    </button>
                    );
                  })}
                <button
                  className="template-card scratch-card"
                  onClick={() => {
                    const selected = templates.find((item) => item.type === type)!;
                    const created = makeFarm(selected, crypto.randomUUID());
                    created.name = "";
                    created.values.name = "";
                    setFarm({ ...created, step: 1 });
                    setStep(1);
                    window.scrollTo({ top: 0 });
                  }}
                >
                  <div className="card-top">
                    <span className="icon-tile scratch">
                      <Plus size={22} />
                    </span>
                  </div>
                  <h3>Start from scratch</h3>
                  <p>Begin with the required fields only and set everything yourself.</p>
                  <div className="template-meta">
                    <span>Custom</span>
                  </div>
                  <div className="template-bottom">
                    <span className="template-assets">Required fields only</span>
                    <ArrowRight size={17} />
                  </div>
                </button>
              </div>
            </section>
          )}
        </div>
      )}
      {stage === 3 && farm && t && (
        <div className="review-deploy">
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
                showAdvanced={showAdvanced}
                setShowAdvanced={setShowAdvanced}
              />
            )}
          </div>
          <aside className="strategy-summary wizard-preview" aria-labelledby="wizard-preview-title">
            <div className="wizard-preview-head">
              <span id="wizard-preview-title">Preview</span>
              <small>How LPs will see it</small>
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
                    <span className={`dtf-type ${farm.type.toLowerCase()}`}>{farm.type === "PERPETUAL" ? "Perp" : farm.type === "INDEX" ? "Index" : "Spot"}</span>
                    <span className="dtf-card-network" title={farm.network}>
                      <NetworkIcon network={farm.network} size={14} />
                      <span className="sr-only">{farm.network}</span>
                    </span>
                  </p>
                </div>
              </header>
              <p className={`wizard-preview-desc ${String(values.description || "").trim() ? "" : "is-placeholder"}`}>
                {String(values.description || "").trim() || "A one-line description of the strategy."}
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
                    <div><dt>Markets</dt><dd>{parseMarkets(values.markets, values).map((m) => `${m.symbol}-USD`).join(", ") || "—"}</dd></div>
                    <div><dt>Venue</dt><dd>{String(values.venue)}</dd></div>
                    <div><dt>Max leverage</dt><dd>{values.leverage}×</dd></div>
                  </>
                ) : (
                  <>
                    <div><dt>Protocol</dt><dd>{String(values.protocol)}</dd></div>
                    <div><dt>Base token</dt><dd className="token-line"><AssetIcon symbol={String(values.asset)} size={16} />{String(values.asset)}</dd></div>
                  </>
                )}
                {farm.type === "INDEX" && (
                  <div><dt>Assets</dt><dd><AssetList symbols={allocations.map((a) => a.asset)} size={16} /></dd></div>
                )}
                <div><dt>TVL capacity</dt><dd>{money(Number(values.capacity), true)}</dd></div>
                <div><dt>Fees</dt><dd>{`${values.managementFee}% · ${values.performanceFee}%`}</dd></div>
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
const typeName: Record<StrategyType, string> = { INDEX: "Index", SPOT: "Spot", PERPETUAL: "Perpetual" };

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
  const pick = (pairs: [string, string][]) => pairs.filter(([, key]) => has(key)).map(([label, key]) => [label, fmt(key)] as [string, React.ReactNode]);
  const description = String(v.description || "").trim();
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
            R("Markets", chips(parseMarkets(v.markets, v).map((m) => `${m.symbol}-USD · ${m.max}×`))),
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
              ...pick([["Protocol", "protocol"], ["Rebalance", "rebalance"]]),
            ],
          };
  const sections: ReviewSection[] = [market];
  if (farm.type === "INDEX")
    sections.push({ title: "Allocation", step: 2, rows: allocations.map((a) => R(a.asset, `${a.weight}%`)) });
  sections.push({
    title: farm.type === "PERPETUAL" ? "Size & leverage" : "Capacity",
    step: 2,
    rows: pick(
      farm.type === "PERPETUAL"
        ? [["Max leverage", "leverage"], ["Margin", "margin"], ["TVL capacity", "capacity"]]
        : farm.type === "SPOT"
          ? [["Capital allocated", "allocation"], ["TVL capacity", "capacity"]]
          : [["TVL capacity", "capacity"]],
    ),
  });
  sections.push({
    title: "Identity",
    step: 1,
    rows: [
      R("Ticker", `$${cleanTicker(v.tokenSymbol) || tickerFromName(String(v.name || "").trim() || "DTF")}`),
      R("Token name", String(v.tokenName || v.name || "").trim() || "—"),
      R("Description", description || "—"),
      R("Documents", docs ? `${docs} file${docs === 1 ? "" : "s"}` : "None added"),
      R("Links", links.length ? chips(links.map(linkLabel)) : "None added"),
    ],
  });
  sections.push({
    title: "Deposits & fees",
    step: 2,
    rows: [
      R("Base token", String(v.asset)),
      R("Minimum deposit", v.minDeposit === undefined || v.minDeposit === "" ? "—" : `$${Number(v.minDeposit).toLocaleString("en-US")}`),
      ...pick([["Performance fee", "performanceFee"], ["Management fee", "managementFee"]]),
    ],
  });
  sections.push({ title: "Visibility", step: 2, rows: [R("Visibility", v.visibility === "Private" ? "Private · hidden from Explore" : "Public · listed in Explore")] });
  return sections;
}

function StrategyMini({ type }: { type: StrategyType }) {
  return type === "INDEX" ? (
    <div className="mini-index">
      <AssetIcon symbol="WBTC" size={34} />
      <AssetIcon symbol="ETH" size={34} />
      <AssetIcon symbol="USDC" size={34} />
      <div />
      <span className="mini-base">
        <LayersIcon />
      </span>
    </div>
  ) : type === "SPOT" ? (
    <div className="mini-spot">
      {[25, 42, 37, 65, 59, 85, 100].map((h, i) => (
        <span key={i} style={{ height: h }} />
      ))}
    </div>
  ) : (
    <div className="mini-perp">
      <svg viewBox="0 0 220 110" aria-hidden="true">
        <path d="M0 75L35 65L65 80L100 40L135 52L165 20L210 30" />
        <path d="M0 35L35 45L65 30L100 70L135 58L165 90L210 80" />
      </svg>
    </div>
  );
}
function LayersIcon() {
  return <FileCheck2 size={18} />;
}
