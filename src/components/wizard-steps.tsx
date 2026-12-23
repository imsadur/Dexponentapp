"use client";
import { STAKE_RULES, stakeError } from "@/domain/manager-stake";
import { StakeSection, stakeOf } from "./stake-ui";
import {
  ArrowCounterClockwise,
  ArrowsClockwise,
  ArrowsLeftRight,
  CaretDown,
  ChartLineUp,
  Info,
  WarningCircle,
  Check,
  DiscordLogo,
  Globe,
  LinkSimple,
  LockSimple,
  MagnifyingGlass,
  Minus,
  Plus,
  TelegramLogo,
  UploadSimple,
  X,
  XLogo,
  Sparkle,
  VideoCamera,
} from "@phosphor-icons/react";
import { useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { cleanTicker, tickerFromName } from "@/domain/dtf";
import { setWeight } from "@/domain/allocation";
import { DEGEN_VENUES, FEATURE_LABELS, MANAGER_FEATURES, REBALANCED_MAX_ASSETS, REBALANCED_TOKENS, farmFeatures, protocolsOf, type Farm, type ManagerFeature, type Field, type StrategyTemplate, type Values } from "@/domain/strategy";
import { isStable, tokenChange, tokenPrice } from "@/domain/trading";
import { DEPOSIT_TOKENS } from "@/domain/dtf-portfolio";
import { DegenRiskAlert } from "./degen-risk";
import { feeErrors } from "./fee-settings";
import { FeeCard, FEE_ERROR_KEYS } from "./fee-card";
import { KycSettings } from "./kyb-ui";
import { kycLevelOf } from "@/domain/kyb";
import { RichTextEditor, type AttachResult, type VideoResult } from "./rich-text";
import { VideoForm } from "./dtf-videos";
import { MAX_VIDEOS, sourceLabel, videoFileKey, type DtfVideo } from "@/domain/videos";
import { THESIS_MAX, richTextPlain, thesisOf, thesisSummary } from "@/domain/thesis";
import {
  DTF_MAX_LEVERAGE,
  NETWORK_INFO,
  PERP_VENUES,
  PROTOCOL_NETWORKS,
  isValidLink,
  linkKind,
  linkLabel,
  parseLinks,
  parseMarkets,
  parseNetworks,
  serializeMarkets,
  venueByName,
  type LinkKind,
  type MarketPick,
} from "@/domain/venues";
import { DocIcon, docExt } from "./doc-icons";
import { deleteDocFile, docKey, saveDocFile } from "./doc-store";
import { AssetIcon, Modal, NetworkIcon } from "./ui";
import { AssetAvailability, TokenPairSearch } from "./token-search";
import { pairFromId, pairsOf, parsePairs, searchTokens } from "@/domain/token-pairs";

export const MAX_DOCS = 10;
const MAX_DOC_MB = 10;
const MAX_LOGO_MB = 2;
export const DOC_CATEGORIES = ["Strategy deck", "Factsheet", "Methodology", "Audit report", "Risk disclosure", "Terms", "Other"];

export type StepProps = {
  farm: Farm;
  t: StrategyTemplate;
  values: Values;
  allocations: Farm["allocations"];
  errors: Record<string, string>;
  change: (patch: Partial<Farm>) => void;
  setErrors: (errors: Record<string, string>) => void;
};

/** Keys the Identity and Details steps lay out themselves; the rest go to Advanced settings. */
export const IDENTITY_KEYS = new Set(["name", "description", "thesis", "tokenSymbol", "tokenName", "links", "artwork", "documents"]);
const LAID_OUT = new Set([
  "name",
  "description",
  "asset",
  "capacity",
  "visibility",
  "risk",
  "managementFee",
  "performanceFee",
  "entryFee",
  "exitFee",
  "earlyExitFee",
  "cooldownDays",
  "earlyWithdrawalFee",
  "minHoldDays",
  "protocol",
  "venue",
  "underlying",
  "leverage",
  "direction",
  "margin",
  "pool",
  "strategy",
  "allocation",
  "allocationMethod",
]);
/** Fields the creation flow doesn't ask for: they keep the template's defaults. */
export const NOT_ASKED = new Set(["direction", "margin", "capacity"]);
/** Keys the Details step doesn't show, so their template defaults apply as they are. */
export const hiddenDetailKeys = (t: StrategyTemplate) =>
  new Set(t.fields.filter((f) => !LAID_OUT.has(f.key) || NOT_ASKED.has(f.key)).map((f) => f.key));

/** Identity checks: what LPs see first must be filled in and readable. */
export function identityErrors(values: Values): Record<string, string> {
  const errors: Record<string, string> = {};
  const name = String(values.name ?? "").trim();
  if (!name) errors.name = "Give your DTF a name.";
  else if (name.length > 60) errors.name = "Use 60 characters or fewer.";
  const ticker = cleanTicker(values.tokenSymbol);
  if (String(values.tokenSymbol ?? "").trim() && (ticker.length < 3 || ticker.length > 6)) errors.tokenSymbol = "Use 3–6 letters or numbers.";
  if (String(values.tokenName ?? "").trim().length > 40) errors.tokenName = "Use 40 characters or fewer.";
  const thesis = thesisError(thesisOf(values));
  if (thesis) errors.thesis = thesis;
  return errors;
}

/** Details checks on top of the template's own validation. */
export function detailsErrors(farm: Farm, values: Values): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!parseNetworks(values.launchNetworks, farm.network).length) errors.network = "Pick at least one network.";
  const min = Number(values.minDeposit);
  const stable = isStable(String(values.asset || "USDC"));
  if (!Number.isFinite(min) || min < (stable ? 1 : 0.01))
    errors.minDeposit = stable ? "Set a minimum deposit of at least $1." : `Set a minimum deposit of at least 0.01 ${String(values.asset)}.`;
  const cooldown = values.cooldownDays;
  if (cooldown !== undefined && cooldown !== "" && !Number.isInteger(Number(cooldown))) errors.cooldownDays = "Use whole days.";
  const stakeProblem = stakeError(stakeOf(values), { initial: true });
  if (stakeProblem) errors.managerStake = stakeProblem;
  return { ...errors, ...feeErrors(values) };
}

/* ───────────────────────── shared bits ───────────────────────── */

/** An info icon whose details open on hover, focus or tap. Replaces help lines under fields. */
export function InfoTip({ children, label = "More info" }: { children: ReactNode; label?: string }) {
  const id = useId();
  return (
    <span className="label-tip info-tip">
      <button type="button" className="info-tip-btn" aria-label={label} aria-describedby={id}>
        <Info size={14} aria-hidden="true" />
      </button>
      <span role="tooltip" id={id} className="label-tip-body">{children}</span>
    </span>
  );
}

function Label({ htmlFor, children, aside, tip }: { htmlFor?: string; children: ReactNode; aside?: ReactNode; tip?: ReactNode }) {
  return (
    <div className="ws-label">
      <span className="ws-label-main">
        {htmlFor ? <label htmlFor={htmlFor}>{children}</label> : <span>{children}</span>}
        {tip && <InfoTip>{tip}</InfoTip>}
      </span>
      {aside && <span className="ws-label-aside">{aside}</span>}
    </div>
  );
}

type SectionId = "markets" | "deposits" | "fees" | "access" | "stake";
const SECTION_KEYS: Record<Exclude<SectionId, "markets">, string[]> = {
  deposits: ["minDeposit", "asset"],
  fees: Object.values(FEE_ERROR_KEYS).flat(),
  access: ["visibility", "kyc", "kycLevel"],
  stake: ["managerStake"],
};
/** The Details section a validation key belongs to; anything else is about markets. */
const sectionOf = (key: string): SectionId =>
  (Object.keys(SECTION_KEYS) as (keyof typeof SECTION_KEYS)[]).find((id) => SECTION_KEYS[id].includes(key)) ?? "markets";
/** Details is an accordion: one section open at a time. The header shows a summary and flags errors inside. */
function Fold({ id, title, summary, open, invalid, onOpen, children }: { id: SectionId; title: string; summary?: ReactNode; open: boolean; invalid: boolean; onOpen: (id: SectionId) => void; children: ReactNode }) {
  const panel = `ws-fold-${id}`;
  return (
    <section className={`ws-fold ${open ? "open" : ""}`}>
      <h2 className="ws-fold-h">
        <button type="button" className="ws-fold-btn" aria-expanded={open} aria-controls={panel} onClick={() => onOpen(id)}>
          <span className="ws-fold-title">{title}</span>
          {!open && summary && <span className="ws-fold-summary">{summary}</span>}
          {invalid && <span className="ws-fold-flag"><WarningCircle size={14} weight="fill" aria-hidden="true" /> Needs a fix</span>}
          <CaretDown size={16} aria-hidden="true" className="ws-fold-caret" />
        </button>
      </h2>
      {open && (
        <div id={panel} className="ws-fold-body">
          {children}
        </div>
      )}
    </section>
  );
}

const Help = ({ children }: { children: ReactNode }) => <p className="ws-help">{children}</p>;
const ErrorText = ({ children }: { children?: string }) => (children ? <p className="field-error ws-error">{children}</p> : null);

/** A template field rendered from its schema. Used for Advanced settings. */
export function ParameterField({ field: f, value, error, onChange }: { field: Field; value: string | number; error?: string; onChange: (v: string | number) => void }) {
  return (
    <label className={`field ${f.key === "name" || f.key === "description" || f.kind === "range" ? "wide" : ""}`}>
      <span>
        {f.label}
        {f.kind === "range" && (
          <strong className="positive">
            {value}
            {f.unit}
          </strong>
        )}
      </span>
      {f.kind === "select" ? (
        <div className={f.key === "asset" ? "icon-select" : undefined}>
          {f.key === "asset" && <AssetIcon symbol={String(value)} size={22} />}
          <select aria-invalid={!!error} value={value ?? ""} onChange={(e) => onChange(e.target.value)}>
            {f.options?.map((o) => (
              <option key={o}>{o}</option>
            ))}
          </select>
        </div>
      ) : f.kind === "textarea" ? (
        <textarea aria-invalid={!!error} maxLength={220} rows={3} value={value ?? ""} onChange={(event) => onChange(event.target.value)} />
      ) : (
        <div className="input-wrap">
          <input
            aria-invalid={!!error}
            type={f.kind === "range" ? "range" : f.kind === "number" ? "number" : "text"}
            min={f.min}
            max={f.max}
            step={f.step}
            maxLength={f.kind === "text" ? 60 : undefined}
            value={value ?? ""}
            onChange={(e) => onChange(f.kind === "number" || f.kind === "range" ? (e.target.value === "" ? "" : Number(e.target.value)) : e.target.value)}
          />
          {f.unit && f.kind !== "range" && <small>{f.unit}</small>}
        </div>
      )}
      {f.help && <small className="field-help">{f.help}</small>}
      {error && <span className="field-error">{error}</span>}
    </label>
  );
}

/* ───────────────────────── Identity ───────────────────────── */

const LINK_ICON: Record<LinkKind, ReactNode> = {
  x: <XLogo size={13} weight="bold" />,
  telegram: <TelegramLogo size={13} />,
  discord: <DiscordLogo size={13} />,
  website: <Globe size={13} />,
};

const guessCategory = (name: string) => {
  const n = name.toLowerCase();
  if (/deck|pitch|presentation|\.pptx?$/.test(n)) return "Strategy deck";
  if (/fact/.test(n)) return "Factsheet";
  if (/method/.test(n)) return "Methodology";
  if (/audit/.test(n)) return "Audit report";
  if (/risk|disclos/.test(n)) return "Risk disclosure";
  if (/terms|tos|agreement/.test(n)) return "Terms";
  return "Other";
};
const fileSize = (bytes: number) => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

/**
 * DTF logo: the thumbnail is the upload control. After upload, the × at its top-left removes it. `children` sit
 * beside it (the name field in the builder). Also used to edit a live DTF's profile.
 */
export function LogoField({ farm, t, error, setErrors, change, children }: { farm: Farm; t: Pick<StrategyTemplate, "id">; error?: string; setErrors: (e: Record<string, string>) => void; change: (patch: Partial<Farm>) => void; children?: ReactNode }) {
  const hint = `Square PNG, JPG, WebP or SVG, up to ${MAX_LOGO_MB} MB.`;
  return (
    <div className="ws-logo-row">
      <div className="ws-logo-up">
        <label className={`ws-logo-tile ${farm.icon ? "has-img" : ""}`} title={hint} data-invalid={!!error}>
          {farm.icon ? (
            <img src={farm.icon} alt="DTF logo" />
          ) : (
            <span className="ws-logo-empty">
              <UploadSimple size={18} aria-hidden="true" />
              <span>Logo</span>
            </span>
          )}
          <input
            type="file"
            className="sr-only"
            aria-label={farm.icon ? "Replace logo" : "Upload logo"}
            accept="image/png,image/jpeg,image/webp,image/svg+xml"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (!file) return;
              if (file.size > MAX_LOGO_MB * 1024 * 1024) return setErrors({ artwork: `Choose an image smaller than ${MAX_LOGO_MB} MB.` });
              setErrors({});
              const reader = new FileReader();
              reader.onload = () => change({ icon: String(reader.result) });
              reader.readAsDataURL(file);
            }}
          />
        </label>
        {farm.icon && (
          <button type="button" className="ws-logo-remove" aria-label="Remove logo" onClick={() => change({ icon: undefined })}>
            <X size={12} weight="bold" />
          </button>
        )}
      </div>
      {children && <div className="ws-logo-side">{children}</div>}
      {error && <div className="ws-logo-error"><ErrorText>{error}</ErrorText></div>}
      {!children && <p className="ws-help ws-logo-hint">{hint}</p>}
    </div>
  );
}

/** Stored rich text is capped so images can't fill the browser's storage. */
const THESIS_MAX_BYTES = 1_500_000;
export function thesisError(html: string): string | null {
  if (!richTextPlain(html)) return "Add your DTF thesis: what it does and where returns come from.";
  if (richTextPlain(html).length > THESIS_MAX) return `Keep the thesis under ${THESIS_MAX.toLocaleString("en-US")} characters.`;
  if (html.length > THESIS_MAX_BYTES) return "The images are too large. Remove one or use smaller images.";
  return null;
}

/**
 * The DTF thesis: the one place the manager describes the DTF, with formatting, colour, emoji, images and attached files. LPs see it on the
 * DTF page as written. Attached files also join the DTF's documents. Also used to edit a live DTF's profile.
 */
export function ThesisField({ farm, value, error, onChange, change, keepFiles = false }: { farm: Farm; value: string; error?: string; onChange: (html: string) => void; change: (patch: Partial<Farm>) => void; keepFiles?: boolean }) {
  const docs = useRef(farm.documents ?? []);
  docs.current = farm.documents ?? [];
  const vids = useRef(farm.videos ?? []);
  vids.current = farm.videos ?? [];
  const [askVideo, setAskVideo] = useState<((v: VideoResult) => void) | null>(null);
  async function onAttach(file: File): Promise<AttachResult> {
    if (docs.current.length >= MAX_DOCS) return { error: `Only ${MAX_DOCS} documents per DTF. Remove one to attach ${file.name}.` };
    if (file.size > MAX_DOC_MB * 1024 * 1024) return { error: `${file.name} is larger than ${MAX_DOC_MB} MB.` };
    const id = crypto.randomUUID();
    try {
      await saveDocFile(docKey(farm.id, id), file);
    } catch {
      return { error: `Couldn't save ${file.name} in this browser. Try again or use a smaller file.` };
    }
    docs.current = [...docs.current, { id, name: file.name, size: file.size, type: file.type, category: guessCategory(file.name) }];
    change({ documents: docs.current });
    return { id, name: file.name };
  }
  function onAddVideo(): Promise<VideoResult> {
    if (vids.current.length >= MAX_VIDEOS) return Promise.resolve(null);
    return new Promise((resolve) => setAskVideo(() => resolve));
  }
  function finishVideo(v: DtfVideo | null) {
    if (v) {
      vids.current = [...vids.current, v];
      change({ videos: vids.current });
    }
    askVideo?.(v ? { id: v.id, title: v.title } : null);
    setAskVideo(null);
  }
  /** Removes an attachment and its link in the text. Live DTFs delete stored files only when changes are saved. */
  function removeDoc(id: string | undefined, name: string) {
    if (id && !keepFiles) deleteDocFile(docKey(farm.id, id)).catch(() => undefined);
    change({ documents: docs.current.filter((d) => (d.id ?? d.name) !== (id ?? name)) });
    if (id) onChange(stripLink(value, `#doc-${id}`));
  }
  function removeVideo(v: DtfVideo) {
    if (v.file && !keepFiles) deleteDocFile(videoFileKey(farm.id, v.id)).catch(() => undefined);
    change({ videos: vids.current.filter((x) => x.id !== v.id) });
    onChange(stripLink(value, `#video-${v.id}`));
  }
  const documents = farm.documents ?? [];
  const videos = farm.videos ?? [];
  return (
    <div className="ws-field ws-thesis">
      <Label tip="What it does, where returns come from and the main risks. Add files (PDFs, decks, sheets) and videos from the toolbar; subscribers also find them in the Documents and Videos tabs.">
        <span id="ws-thesis-label">Add thesis</span>
      </Label>
      <RichTextEditor
        id="ws-thesis"
        labelledBy="ws-thesis-label"
        value={value}
        onChange={onChange}
        onAttach={onAttach}
        onAddVideo={onAddVideo}
        maxChars={THESIS_MAX}
        error={error}
        placeholder="What this DTF does, where returns come from, what can go wrong, and how you manage risk."
        hint=""
      />
      {(documents.length > 0 || videos.length > 0) && (
        <ul className="ws-attached" aria-label="Attached to this DTF">
          {documents.map((d, i) => (
            <li key={`${d.id ?? d.name}-${i}`}>
              <DocIcon type={docExt(d.name, d.type)} size={16} />
              <span>{d.name}</span>
              <small>{fileSize(d.size)}</small>
              <button type="button" aria-label={`Remove ${d.name}`} onClick={() => removeDoc(d.id, d.name)}>
                <X size={12} />
              </button>
            </li>
          ))}
          {videos.map((v) => (
            <li key={v.id}>
              <VideoCamera size={16} aria-hidden="true" />
              <span>{v.title}</span>
              <small>{v.file ? "Upload" : sourceLabel(v)}</small>
              <button type="button" aria-label={`Remove video ${v.title}`} onClick={() => removeVideo(v)}>
                <X size={12} />
              </button>
            </li>
          ))}
        </ul>
      )}
      {error && <ErrorText>{error}</ErrorText>}
      {askVideo && (
        <Modal title="Add video" onClose={() => finishVideo(null)} className="vid-modal">
          <VideoForm farmId={farm.id} onAdd={finishVideo} onCancel={() => finishVideo(null)} />
        </Modal>
      )}
    </div>
  );
}

/** Drops links to an attachment from thesis HTML (the text stays readable without them). */
function stripLink(html: string, href: string) {
  const esc = href.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return html.replace(new RegExp(`<a[^>]*href="${esc}"[^>]*>[\\s\\S]*?</a>(&nbsp;)?`, "g"), "");
}


export function IdentityStep({ farm, t, values, errors, change, setErrors }: StepProps) {
  const [link, setLink] = useState("");
  const [linkError, setLinkError] = useState("");
  const name = String(values.name ?? "");
  const tokenName = String(values.tokenName ?? "");
  const links = parseLinks(values.links);
  const derivedTicker = tickerFromName(name.trim() || t.name);

  const set = (patch: Values) => change({ values: { ...values, ...patch }, ...(patch.name !== undefined ? { name: String(patch.name) } : {}) });

  const addLink = () => {
    const next = link.trim();
    if (!next) return;
    if (!isValidLink(next)) return setLinkError("Paste a full link, e.g. x.com/yourfund or yourfund.xyz.");
    if (links.includes(next)) return setLinkError("That link is already added.");
    if (links.length >= 6) return setLinkError("Up to 6 links.");
    set({ links: [...links, next].join("\n") });
    setLink("");
    setLinkError("");
  };

  return (
    <div className="ws-plain">
      <LogoField farm={farm} t={t} error={errors.artwork} setErrors={setErrors} change={change}>
      <div className="ws-field">
        <Label htmlFor="ws-name" tip="Tap the logo to upload a square PNG, JPG, WebP or SVG, up to 2 MB. It's also your token icon.">DTF name</Label>
        <input
          id="ws-name"
          className="ws-input"
          aria-invalid={!!errors.name}
          maxLength={60}
          placeholder="e.g. ETH Funding Harvest"
          value={name}
          onChange={(e) => {
            const v = e.target.value;
            const follows = !tokenName.trim() || tokenName === name;
            set({ name: v, ...(follows ? { tokenName: v } : {}) });
          }}
        />
        <ErrorText>{errors.name}</ErrorText>
      </div>
      </LogoField>

      <div className="ws-grid-2">
        <div className="ws-field">
          <Label htmlFor="ws-ticker" tip="3–6 letters or numbers. Shows in subscriber wallets.">Ticker</Label>
          <div className="ws-affix" data-invalid={!!errors.tokenSymbol}>
            <span>$</span>
            <input
              id="ws-ticker"
              aria-invalid={!!errors.tokenSymbol}
              maxLength={6}
              placeholder={derivedTicker}
              value={String(values.tokenSymbol ?? "")}
              onChange={(e) => set({ tokenSymbol: cleanTicker(e.target.value).slice(0, 6) })}
            />
          </div>
          <ErrorText>{errors.tokenSymbol}</ErrorText>
        </div>
        <div className="ws-field">
          <Label
            htmlFor="ws-token-name"
            tip="The on-chain name. Matches your DTF name unless you change it."
            aside={
              tokenName !== name ? (
                <button type="button" className="text-link ws-reset" onClick={() => set({ tokenName: name })}>
                  Reset
                </button>
              ) : undefined
            }
          >
            Token name
          </Label>
          <input id="ws-token-name" className="ws-input" aria-invalid={!!errors.tokenName} maxLength={40} placeholder={name || "Token name"} value={tokenName} onChange={(e) => set({ tokenName: e.target.value })} />
          <ErrorText>{errors.tokenName}</ErrorText>
        </div>
      </div>

      <ThesisField farm={farm} value={thesisOf(values)} error={errors.thesis} onChange={(html) => set({ thesis: html, description: thesisSummary(html) })} change={change} />


      <div className="ws-field">
        <Label htmlFor="ws-link" aside="Optional" tip="X, Telegram, Discord or your website. Up to 6.">
          Links
        </Label>
        <div className="ws-link-row">
          <div className="ws-affix ws-affix-icon">
            <LinkSimple size={15} aria-hidden="true" />
            <input
              id="ws-link"
              placeholder="Paste a link"
              value={link}
              onChange={(e) => {
                setLink(e.target.value);
                setLinkError("");
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  addLink();
                }
              }}
            />
          </div>
          <button type="button" className="button" onClick={addLink} disabled={!link.trim()}>
            Add
          </button>
        </div>
        <ErrorText>{linkError}</ErrorText>
        {links.length > 0 && (
          <ul className="ws-chips" aria-label="Links">
            {links.map((l) => (
              <li key={l} className="ws-chip">
                {LINK_ICON[linkKind(l)]}
                <span title={l}>{linkLabel(l)}</span>
                <button type="button" aria-label={`Remove ${linkLabel(l)}`} onClick={() => set({ links: links.filter((x) => x !== l).join("\n") })}>
                  <X size={11} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

/* ───────────────────────── Details ───────────────────────── */

type Option = { name: string; code: string; chain: string; networks: string[]; count?: number; pools?: string };

export function DetailsStep({
  farm,
  t,
  values,
  allocations,
  errors,
  change,
}: StepProps) {
  const isPerp = farm.type === "PERPETUAL";
  const networks = parseNetworks(values.launchNetworks, farm.network);
  const set = (patch: Values, extra: Partial<Farm> = {}) => change({ values: { ...values, ...patch }, ...extra });

  const options: Option[] = isPerp
    ? PERP_VENUES.map((v) => ({ name: v.name, code: v.code, chain: v.chain, networks: v.networks, count: v.markets.length }))
    : (t.fields.find((f) => f.key === "protocol")?.options ?? []).map((name) => ({
        name,
        code: name.slice(0, 2).toUpperCase(),
        chain: PROTOCOL_NETWORKS[name]?.chain ?? "",
        networks: PROTOCOL_NETWORKS[name]?.networks ?? t.networks,
        pools: DEGEN_VENUES.find((v) => v.name === name)?.pools.join(", "),
      }));
  const isDegen = farm.type === "DEGEN";
  const selected = protocolsOf(values, isPerp);
  const available = (o: Option) => o.networks.some((n) => networks.includes(n));

  /** Saves the picked protocols or venues. Perps keep only markets some picked venue lists. */
  const savePicks = (names: string[], base: Values = values) => {
    const primary = names[0];
    if (!isPerp) return change({ values: { ...base, protocols: names.join(","), protocol: primary } });
    const venues = names.map((n) => venueByName(n)).filter((v): v is NonNullable<typeof v> => !!v);
    const listed = new Set(venues.flatMap((v) => v.markets.map((m) => m.symbol)));
    // Pairs are optional: keep the ones the picked venues still list, and never add one on the manager's behalf.
    const markets = parseMarkets(base.markets, base).filter((m) => listed.has(m.symbol));
    change({
      values: {
        ...base,
        protocols: names.join(","),
        venue: primary,
        protocol: primary,
        markets: serializeMarkets(markets),
        ...(markets.length ? { underlying: markets[0].symbol, leverage: Math.max(...markets.map((m) => m.max)) } : {}),
      },
    });
  };
  const toggle = (o: Option) => {
    const on = selected.includes(o.name);
    if (on && selected.length === 1) return;
    const next = on ? selected.filter((n) => n !== o.name) : [...selected, o.name];
    savePicks(options.map((x) => x.name).filter((n) => next.includes(n)));
  };

  const toggleNetwork = (n: string) => {
    const on = networks.includes(n);
    if (on && networks.length === 1) return;
    const next = on ? networks.filter((x) => x !== n) : [...networks, n];
    const ordered = t.networks.filter((x) => next.includes(x));
    const base = { ...values, launchNetworks: ordered.join(",") };
    const stillOk = selected.filter((name) => options.find((o) => o.name === name)?.networks.some((x) => ordered.includes(x)));
    if (stillOk.length !== selected.length) {
      const fallback = stillOk.length ? stillOk : options.filter((o) => o.networks.some((x) => ordered.includes(x))).slice(0, 1).map((o) => o.name);
      change({ network: ordered[0] });
      return savePicks(fallback, base);
    }
    change({ values: base, network: ordered[0] });
  };

  // One section open at a time. When Next finds problems, the first section with one opens.
  const bad = new Set(Object.keys(errors).filter((k) => errors[k]).map(sectionOf));
  const [openId, setOpenId] = useState<SectionId | null>("markets");
  const firstBad = (["markets", "deposits", "fees", "access", "stake"] as SectionId[]).find((id) => bad.has(id));
  const errorSig = Object.keys(errors).filter((k) => errors[k]).join(",");
  useLayoutEffect(() => {
    if (firstBad && (!openId || !bad.has(openId))) setOpenId(firstBad);
    // Only when the set of errors changes, not on every open/close.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [errorSig]);
  const toggleFold = (id: SectionId) => setOpenId((cur) => (cur === id ? null : id));

  return (
    <div className="ws-folds">
      {farm.type === "DEGEN" && <DegenRiskAlert />}
      <Fold id="markets" title="Markets" summary={`${networks.join(" + ")} · ${selected.join(", ")}`} open={openId === "markets"} invalid={bad.has("markets")} onOpen={toggleFold}>
        <div className="ws-field">
          <Label aside={`${networks.length} of ${t.networks.length} selected`} tip="Each network is deployed separately, so you'll confirm a network fee for each.">Launch on</Label>
          <div className="ws-cards">
            {t.networks.map((n) => {
              const on = networks.includes(n);
              return (
                <button key={n} type="button" className={`ws-card ${on ? "selected" : ""}`} aria-pressed={on} onClick={() => toggleNetwork(n)} disabled={on && networks.length === 1} title={on && networks.length === 1 ? "A DTF needs at least one network" : undefined}>
                  <NetworkIcon network={n} size={30} />
                  <span className="ws-card-copy">
                    <strong>{n}</strong>
                    <small>
                      {NETWORK_INFO[n]?.sub ?? n} · {String(values.asset)}
                    </small>
                  </span>
                  <span className={`ws-check ${on ? "on" : ""}`} aria-hidden="true">
                    {on && <Check size={12} weight="bold" />}
                  </span>
                </button>
              );
            })}
          </div>
          <ErrorText>{errors.network}</ErrorText>
        </div>

        <div className="ws-field">
          <Label
            aside={`${selected.length} of ${options.filter(available).length} selected`}
            tip={
              isPerp
                ? "Markets come from the venues you pick."
                : isDegen
                  ? "Jupiter sends each order to the best price across these venues' pools, and your DTF can trade every Solana token they list."
                  : "Options depend on your networks."
            }
          >
            {isPerp || isDegen ? "Trading venues" : "Protocols"}
          </Label>
          <div className="ws-cards" role="group" aria-label={isPerp || isDegen ? "Trading venues" : "Protocols"}>
            {options.map((o) => {
              const on = selected.includes(o.name);
              const ok = available(o);
              const last = on && selected.length === 1;
              return (
                <button key={o.name} type="button" aria-pressed={on} className={`ws-card ${on ? "selected" : ""}`} disabled={!ok || last} title={last ? "Pick at least one" : undefined} onClick={() => toggle(o)}>
                  <span className="ws-code" aria-hidden="true">
                    {o.code}
                  </span>
                  <span className="ws-card-copy">
                    <strong>{o.name}</strong>
                    <small>
                      <i className="ws-dot" aria-hidden="true" />
                      {o.pools ?? o.chain}
                      {o.count ? ` · ${o.count} markets` : ""}
                      {!ok ? ` · not on ${networks.join(" or ")}` : ""}
                    </small>
                  </span>
                  <span className={`ws-check ${on ? "on" : ""}`} aria-hidden="true">
                    {on && <Check size={12} weight="bold" />}
                  </span>
                </button>
              );
            })}
          </div>
          <ErrorText>{errors.protocol || errors.venue}</ErrorText>
        </div>

        {isPerp ? (
          <PerpMarkets values={values} set={set} errors={errors} />
        ) : farm.type === "INDEX" ? (
          <IndexAssets values={values} allocations={allocations} change={change} set={set} errors={errors} t={t} />
        ) : farm.type === "DEGEN" ? (
          <DegenAnyToken />
        ) : farm.type === "REBALANCED" || farm.type === "SUPER" ? (
          <>
            {farm.type === "SUPER" && <SuperFeatures farm={farm} set={set} errors={errors} />}
            <TokenBasket kind={farm.type} allocations={allocations} change={change} errors={errors} />
          </>
        ) : (
          <SpotPosition values={values} set={set} errors={errors} t={t} />
        )}
      </Fold>

      <Fold id="deposits" title="Deposits" summary={`${String(values.asset)} · min ${isStable(String(values.asset)) ? `$${Number(values.minDeposit || 0).toLocaleString("en-US")}` : `${values.minDeposit} ${String(values.asset)}`}`} open={openId === "deposits"} invalid={bad.has("deposits")} onOpen={toggleFold}>
        <div className="ws-deposit-rows">
          <div className="ws-field">
            <Label tip={farm.type === "DEGEN" ? "Subscribers deposit and withdraw this token, and your DTF trades from it. With SOL, its value in dollars moves with the SOL price." : "Same token on every network."}>Deposit token</Label>
            {farm.type === "DEGEN" ? (
              <>
                <div className="ws-cards ws-deposit-tokens" role="radiogroup" aria-label="Deposit token">
                  {DEPOSIT_TOKENS.map((token) => {
                    const on = String(values.asset) === token;
                    return (
                      <button
                        key={token}
                        type="button"
                        role="radio"
                        aria-checked={on}
                        className={`ws-card ${on ? "selected" : ""}`}
                        // Switching token resets the minimum to a sensible amount in that token.
                        onClick={() => !on && set({ asset: token, minDeposit: token === "SOL" ? 0.1 : 10 })}
                      >
                        <AssetIcon symbol={token} size={30} />
                        <span className="ws-card-copy">
                          <strong>{token}</strong>
                          <small>{TOKEN_NAMES[token]}</small>
                        </span>
                        <span className={`ws-check ${on ? "on" : ""}`} aria-hidden="true">{on && <Check size={12} weight="bold" />}</span>
                      </button>
                    );
                  })}
                </div>
              </>
            ) : (
            <>
            <div className="ws-card ws-static">
              <AssetIcon symbol={String(values.asset)} size={30} />
              <span className="ws-card-copy">
                <strong>{String(values.asset)}</strong>
                <small>{TOKEN_NAMES[String(values.asset)] ?? String(values.asset)}</small>
              </span>
              <span className="ws-lock">
                <LockSimple size={12} aria-hidden="true" /> Fixed
              </span>
            </div>
            </>
            )}
          </div>

          <div className="ws-field ws-min-deposit">
            <Label htmlFor="ws-min-deposit">Minimum deposit</Label>
            <div className="ws-affix" data-invalid={!!errors.minDeposit}>
              {isStable(String(values.asset)) && <span>$</span>}
              <input id="ws-min-deposit" type="number" min={isStable(String(values.asset)) ? 1 : 0.01} step="any" aria-invalid={!!errors.minDeposit} value={values.minDeposit ?? ""} onChange={(e) => set({ minDeposit: e.target.value === "" ? "" : Number(e.target.value) })} />
              <span>{String(values.asset)}</span>
            </div>
            <div className="ws-quick" role="group" aria-label="Quick amounts">
              {(isStable(String(values.asset)) ? [10, 100, 1000] : [0.1, 1, 5]).map((n) => (
                <button key={n} type="button" className={Number(values.minDeposit) === n ? "active" : ""} aria-pressed={Number(values.minDeposit) === n} onClick={() => set({ minDeposit: n })}>
                  {isStable(String(values.asset)) ? `$${n.toLocaleString("en-US")}` : `${n} ${String(values.asset)}`}
                </button>
              ))}
            </div>
            <ErrorText>{errors.minDeposit}</ErrorText>
          </div>
        </div>
      </Fold>

      <Fold id="fees" title="Fees" summary={`${values.managementFee}% management · ${values.performanceFee}% performance`} open={openId === "fees"} invalid={bad.has("fees")} onOpen={toggleFold}>
        <FeeCard values={values} set={set} errors={errors} t={t} />
      </Fold>

      <Fold id="access" title="Access" summary={`${values.visibility === "Private" ? "Private" : "Public"}${kycLevelOf(values) ? ` · KYC level ${kycLevelOf(values)}` : ""}`} open={openId === "access"} invalid={bad.has("access")} onOpen={toggleFold}>
        <Label>Visibility</Label>
        <div className="ws-cards" role="radiogroup" aria-label="Visibility">
          {[
            { v: "Public", body: "Listed in Explore DTFs for every subscriber." },
            { v: "Private", body: "Hidden from Explore. Share the link to invite subscribers." },
          ].map(({ v, body }) => {
            const on = (values.visibility === "Private" ? "Private" : "Public") === v;
            return (
              <button key={v} type="button" role="radio" aria-checked={on} className={`ws-card ${on ? "selected" : ""}`} onClick={() => set({ visibility: v })}>
                <span className={`ws-radio ${on ? "on" : ""}`} aria-hidden="true">
                  {on && <Check size={12} weight="bold" />}
                </span>
                <span className="ws-card-copy">
                  <strong>{v}</strong>
                  <small>{body}</small>
                </span>
              </button>
            );
          })}
        </div>
        <Label>Subscriber verification</Label>
        <KycSettings values={values} set={set} />
      </Fold>

      {/* Last: the manager's own money, which sets how much subscribers can deposit. */}
      <Fold id="stake" title="Your stake" summary={`$${stakeOf(values).toLocaleString("en-US")} · subscribers up to ${STAKE_RULES.capMultiple}×`} open={openId === "stake"} invalid={bad.has("stake")} onOpen={toggleFold}>
        <StakeSection type={farm.type} values={values} asset={String(values.asset || "USDC")} error={errors.managerStake} onChange={(v) => set({ managerStake: v })} />
      </Fold>
    </div>
  );
}

const TOKEN_NAMES: Record<string, string> = { SOL: "Solana", USDC: "USD Coin", USDT: "Tether USD", ETH: "Ether", WBTC: "Wrapped Bitcoin" };

function PerpMarkets({ values, set, errors }: { values: Values; set: (p: Values) => void; errors: Record<string, string> }) {
  // Markets across every picked venue; each market's venue max is the highest any picked venue allows.
  const venue = useMemo(() => {
    const venues = protocolsOf(values, true).map((n) => venueByName(n)).filter((v): v is NonNullable<typeof v> => !!v);
    const list = venues.length ? venues : [PERP_VENUES[0]];
    const markets = new Map<string, number>();
    for (const v of list) for (const m of v.markets) markets.set(m.symbol, Math.max(markets.get(m.symbol) ?? 0, m.venueMax));
    return { name: list.map((v) => v.name).join(" + "), markets: [...markets].map(([symbol, venueMax]) => ({ symbol, venueMax })) };
  }, [values]);
  const picks = parseMarkets(values.markets, values).filter((m) => venue.markets.some((vm) => vm.symbol === m.symbol));
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const capFor = (symbol: string) => Math.min(venue.markets.find((m) => m.symbol === symbol)?.venueMax ?? 1, DTF_MAX_LEVERAGE);
  const matches = useMemo(
    () => venue.markets.filter((m) => !picks.some((p) => p.symbol === m.symbol) && m.symbol.includes(query.trim().toUpperCase())).slice(0, 8),
    [venue, picks, query],
  );
  const save = (next: MarketPick[]) =>
    set({
      markets: serializeMarkets(next),
      ...(next.length ? { underlying: next[0].symbol, leverage: Math.max(...next.map((m) => m.max)) } : {}),
    });
  const add = (symbol: string) => {
    save([...picks, { symbol, max: Math.min(3, capFor(symbol)) }]);
    setQuery("");
    setOpen(false);
  };

  return (
    <div className="ws-field">
      <Label aside={picks.length ? `${picks.length} of ${venue.markets.length} selected` : "Optional"}>Perp markets</Label>
      <div className="ws-search" onBlur={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setOpen(false)}>
        <div className="ws-affix ws-affix-icon">
          <MagnifyingGlass size={15} aria-hidden="true" />
          <input
            aria-label={`Search ${venue.name} markets`}
            placeholder={`Search ${venue.name} markets, e.g. ETH, SOL`}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setOpen(true);
            }}
            onClick={() => setOpen(true)}
            onKeyDown={(e) => {
              if (e.key === "Escape") setOpen(false);
              if (e.key === "Enter" && matches[0]) {
                e.preventDefault();
                add(matches[0].symbol);
              }
            }}
          />
        </div>
        {open && matches.length > 0 && (
          <ul className="ws-suggest" role="listbox" aria-label="Markets you can add">
            {matches.map((m) => (
              <li key={m.symbol}>
                <button type="button" role="option" aria-selected={false} onClick={() => add(m.symbol)}>
                  <AssetIcon symbol={m.symbol} size={20} />
                  <strong>{m.symbol}-USD</strong>
                  <small>up to {m.venueMax}×</small>
                  <Plus size={13} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {picks.length > 0 ? (
        <div className="ws-table-wrap">
          <table className="ws-table">
            <thead>
              <tr>
                <th scope="col">Market</th>
                <th scope="col">Venue max</th>
                <th scope="col">Your max</th>
                <th scope="col">
                  <span className="sr-only">Remove</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {picks.map((m) => {
                const cap = capFor(m.symbol);
                const update = (max: number) => save(picks.map((p) => (p.symbol === m.symbol ? { ...p, max: Math.min(cap, Math.max(1, max)) } : p)));
                return (
                  <tr key={m.symbol}>
                    <td>
                      <span className="ws-market">
                        <AssetIcon symbol={m.symbol} size={22} />
                        <strong>{m.symbol}-USD</strong>
                      </span>
                    </td>
                    <td className="ws-muted">{venue.markets.find((vm) => vm.symbol === m.symbol)?.venueMax}×</td>
                    <td>
                      <span className="ws-stepper">
                        <button type="button" aria-label={`Lower ${m.symbol} max leverage`} disabled={m.max <= 1} onClick={() => update(m.max - 1)}>
                          <Minus size={12} />
                        </button>
                        <output aria-label={`${m.symbol} max leverage`}>{m.max}×</output>
                        <button type="button" aria-label={`Raise ${m.symbol} max leverage`} disabled={m.max >= cap} onClick={() => update(m.max + 1)}>
                          <Plus size={12} />
                        </button>
                      </span>
                    </td>
                    <td>
                      <button type="button" className="icon-button ws-icon-btn" aria-label={`Remove ${m.symbol}`} onClick={() => save(picks.filter((p) => p.symbol !== m.symbol))}>
                        <X size={13} />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="ws-empty">Optional. Skip this and your DTF can trade any {venue.name} market after launch, up to {DTF_MAX_LEVERAGE}× leverage.</p>
      )}
      {picks.length > 0 && (
        <div className="ws-row-between">
          <Help>Max leverage per pair, up to {DTF_MAX_LEVERAGE}×. Your DTF trades only these pairs. Lower leverage is safer for subscribers.</Help>
          {picks.length > 1 && (
            <button type="button" className="text-link ws-reset" onClick={() => save(picks.map((p) => ({ ...p, max: Math.min(3, capFor(p.symbol)) })))}>
              Set all to 3×
            </button>
          )}
        </div>
      )}
      <ErrorText>{errors.markets || errors.underlying || errors.leverage}</ErrorText>
    </div>
  );
}

function IndexAssets({
  values,
  allocations,
  change,
  set,
  errors,
  t,
}: {
  values: Values;
  allocations: Farm["allocations"];
  change: (patch: Partial<Farm>) => void;
  set: (p: Values) => void;
  errors: Record<string, string>;
  t: StrategyTemplate;
}) {
  const total = allocations.reduce((s, a) => s + a.weight, 0);
  const balanced = Math.abs(total - 100) < 0.01;
  const pairs = parsePairs(values.pairs);
  const networks = parseNetworks(values.launchNetworks, t.networks[0]);
  /** Adds or removes assets (new ones start at 0%) and keeps the picked pairs with them. */
  const update = (assets: string[], nextPairs: string[]) =>
    change({
      allocations: assets.map((asset) => allocations.find((a) => a.asset === asset) ?? { asset, weight: 0 }),
      values: { ...values, pairs: nextPairs.filter((id) => assets.some((a) => id.startsWith(`${a}:`))).join(",") },
    });
  const remove = (asset: string) => update(allocations.map((a) => a.asset).filter((a) => a !== asset), pairs);
  return (
    <>
      <div className="ws-field">
        <Label aside={<span className={balanced ? "positive" : "warning-text"}>{total.toFixed(1)}% / 100%</span>}>Indicative allocation</Label>
        <p className="ws-help">The most of the DTF each asset can hold. After launch you can hold less of an asset, but you can&apos;t buy above its cap. Subscribers see these caps.</p>
        <TokenPairSearch networks={networks} assets={allocations.map((a) => a.asset)} pairs={pairs} max={INDEX_MAX_ASSETS} onChange={(next) => update(next.assets, next.pairs)} />
        <div className="ws-table-wrap">
          <table className="ws-table">
            <thead>
              <tr>
                <th scope="col">Asset</th>
                <th scope="col">Maximum weight <span className="ws-muted">· slide to set, others adjust to 100%</span></th>
                <th scope="col">
                  <span className="sr-only">Remove</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {allocations.map((a, i) => (
                <tr key={a.asset}>
                  <td>
                    <span className="ws-market">
                      <AssetIcon symbol={a.asset} size={22} />
                      <span className="ws-market-copy">
                        <strong>{a.asset}</strong>
                        <PairSummary ids={pairsOf(pairs, a.asset)} asset={a.asset} networks={networks} />
                      </span>
                    </span>
                  </td>
                  <td>
                    <WeightSlider label={a.asset} value={a.weight} onChange={(w) => change({ allocations: setWeight(allocations, i, w) })} />
                  </td>
                  <td>
                    <button type="button" className="icon-button ws-icon-btn" aria-label={`Remove ${a.asset}`} disabled={allocations.length <= 1} onClick={() => remove(a.asset)}>
                      <X size={13} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="ws-add-asset">
          <button
            type="button"
            className="text-link ws-reset"
            onClick={() => {
              const n = allocations.length;
              const each = Math.round((100 / n) * 100) / 100;
              change({ allocations: allocations.map((a, i) => ({ ...a, weight: i === n - 1 ? Math.round((100 - each * (n - 1)) * 100) / 100 : each })) });
            }}
          >
            <ArrowCounterClockwise size={12} /> Split equally
          </button>
        </div>
        <ErrorText>{errors.allocations}</ErrorText>
      </div>
    </>
  );
}

const INDEX_MAX_ASSETS = 6;

/** "2 pairs · Backpack, Raydium" under an asset, when pairs were picked for it. */
/** Where an asset in the DTF trades: the pairs picked for it, or (none picked yet) every pair it has on the DTF's chains. */
function PairSummary({ ids, asset, networks }: { ids: string[]; asset: string; networks: string[] }) {
  const picked = ids.map(pairFromId).filter((p): p is NonNullable<typeof p> => p !== null);
  const available = picked.length ? [] : searchTokens(asset, networks).find((t) => t.symbol === asset)?.pairs ?? [];
  if (!picked.length && !available.length) return null;
  return (
    <small className="ws-pair-summary">
      <AssetAvailability pairs={picked.length ? picked : available} detail={picked.length > 0} />
    </small>
  );
}

/**
 * Degen DTFs pick no tokens up front: after launch the manager can buy and sell any token on Solana.
 * A short, beginner-friendly note replaces the token picker.
 */
function DegenAnyToken() {
  return (
    <div className="ws-field">
      <Label>Tokens</Label>
      <div className="degen-any">
        <span className="degen-any-icon" aria-hidden="true"><Sparkle size={20} /></span>
        <div>
          <strong>No need to pick tokens</strong>
          <p>
            Once it&apos;s live, your DTF can buy and sell every Solana token listed on the venues you picked above,
            from SOL to the newest memecoins. Just launch it, then trade from your DTF dashboard whenever you spot an
            opportunity.
          </p>
        </div>
      </div>
      <Help>Subscribers see which venues this DTF trades on. Prices of these tokens can swing a lot in minutes.</Help>
    </div>
  );
}

/** Copy and token list per basket kind. Rebalanced and Super treat weights as targets. */
const BASKET = {
  REBALANCED: {
    tokens: REBALANCED_TOKENS,
    max: REBALANCED_MAX_ASSETS,
    pickerHelp: "Supported Base tokens for the target mix. After launch you can also swap into any of them.",
    weightHelp: "The target weight for each token. Prices move holdings away from it; Rebalance brings the DTF back. Subscribers see these targets.",
    weightLabel: "Target weight",
  },
  SUPER: {
    tokens: REBALANCED_TOKENS,
    max: REBALANCED_MAX_ASSETS,
    pickerHelp: "Supported Base tokens for the target mix. With swaps on, you can trade into any of them after launch.",
    weightHelp: "The target weight for each token. With Rebalance on, you can trade the DTF back to these weights. Subscribers see these targets.",
    weightLabel: "Target weight",
  },
} as const;

const FEATURE_ICONS: Record<ManagerFeature, ReactNode> = {
  swap: <ArrowsLeftRight size={22} />,
  rebalance: <ArrowsClockwise size={22} />,
  perps: <ChartLineUp size={22} />,
};
const LEVERAGE_STEPS = [1, 2, 3, 5, 10];

/** Super DTFs: the manager switches on the actions they want. Everything is on by default. */
function SuperFeatures({ farm, set, errors }: { farm: Farm; set: (p: Values) => void; errors: Record<string, string> }) {
  const on = farmFeatures(farm);
  const toggle = (f: ManagerFeature) => {
    const next = on.includes(f) ? on.filter((x) => x !== f) : [...on, f];
    set({ features: MANAGER_FEATURES.filter((x) => next.includes(x)).join(",") });
  };
  const leverage = Number(farm.values.leverage) || 1;
  return (
    <div className="ws-field">
      <Label aside={`${on.length} of ${MANAGER_FEATURES.length} on`}>Manager features</Label>
      <p className="ws-help">Super DTFs give you full access. Turn on what you&apos;ll use; subscribers see which features are on.</p>
      <div className="ws-cards super-features" role="group" aria-label="Manager features">
        {MANAGER_FEATURES.map((f) => {
          const enabled = on.includes(f);
          return (
            <button key={f} type="button" className={`ws-card ${enabled ? "selected" : ""}`} aria-pressed={enabled} onClick={() => toggle(f)}>
              <span className="ws-code super-feature-icon" aria-hidden="true">{FEATURE_ICONS[f]}</span>
              <span className="ws-card-copy">
                <strong>{FEATURE_LABELS[f].title}</strong>
                <small>{FEATURE_LABELS[f].detail}</small>
              </span>
              <span className={`ws-check ${enabled ? "on" : ""}`} aria-hidden="true">{enabled && <Check size={12} weight="bold" />}</span>
            </button>
          );
        })}
      </div>
      {on.includes("perps") && (
        <div className="super-leverage">
          <Label>Max perp leverage</Label>
          <div className="ws-quick" role="group" aria-label="Max perp leverage">
            {LEVERAGE_STEPS.map((n) => (
              <button key={n} type="button" className={leverage === n ? "active" : ""} aria-pressed={leverage === n} onClick={() => set({ leverage: n })}>
                {n}×
              </button>
            ))}
          </div>
          <Help>Perps trade on Hyperliquid. Leverage magnifies gains and losses; subscribers see this cap.</Help>
        </div>
      )}
      <ErrorText>{errors.features}</ErrorText>
    </div>
  );
}

function TokenBasket({ kind, allocations, change, errors }: { kind: keyof typeof BASKET; allocations: Farm["allocations"]; change: (patch: Partial<Farm>) => void; errors: Record<string, string> }) {
  const { tokens, max, pickerHelp, weightHelp, weightLabel } = BASKET[kind];
  const [query, setQuery] = useState("");
  const total = allocations.reduce((s, a) => s + a.weight, 0);
  const balanced = Math.abs(total - 100) < 0.01;
  const full = allocations.length >= max;
  const q = query.trim().replace(/^\$/, "").toUpperCase();
  const shown = tokens.filter((t) => !q || t.toUpperCase().includes(q));
  const has = (t: string) => allocations.some((a) => a.asset === t);
  const toggle = (t: string) =>
    change({ allocations: has(t) ? allocations.filter((a) => a.asset !== t) : [...allocations, { asset: t, weight: 0 }] });
  const price = (t: string) => {
    const p = tokenPrice(t);
    if (p === null) return "—";
    return p >= 1 ? `$${p.toLocaleString("en-US", { maximumFractionDigits: 2 })}` : `$${p.toPrecision(3)}`;
  };
  return (
    <>
      <div className="ws-field">
        <Label aside={`${allocations.length} of ${max} picked · ${tokens.length} available`}>Tokens you can add</Label>
        <p className="ws-help">{pickerHelp} Up to {max} tokens.</p>
        <div className="ws-search degen-search">
          <MagnifyingGlass size={14} aria-hidden="true" />
          <input type="search" placeholder="Search tokens" aria-label="Search tokens" value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        <div className="degen-tokens" role="group" aria-label="Base tokens">
          {shown.map((t) => {
            const on = has(t);
            const change24 = tokenChange(t);
            return (
              <button key={t} type="button" className={`degen-token ${on ? "selected" : ""}`} aria-pressed={on} disabled={!on && full} title={!on && full ? `Up to ${max} tokens` : undefined} onClick={() => toggle(t)}>
                <AssetIcon symbol={t} size={26} />
                <span className="degen-token-copy">
                  <strong>{t}</strong>
                  <small>
                    {price(t)} <em className={change24 >= 0 ? "positive" : "negative"}>{change24 >= 0 ? "+" : "−"}{Math.abs(change24).toFixed(1)}%</em>
                  </small>
                </span>
                <span className={`ws-check ${on ? "on" : ""}`} aria-hidden="true">{on ? <Check size={12} weight="bold" /> : <Plus size={12} />}</span>
              </button>
            );
          })}
          {!shown.length && <p className="ws-help">No token matches “{query}”.</p>}
        </div>
        <p className="ws-help">Reference prices, 24h change. Preview data.</p>
      </div>
      <div className="ws-field">
        <Label aside={<span className={balanced ? "positive" : "warning-text"}>{total.toFixed(1)}% / 100%</span>}>Indicative allocation</Label>
        <p className="ws-help">{weightHelp}</p>
        {allocations.length ? (
          <div className="ws-table-wrap">
            <table className="ws-table">
              <thead>
                <tr>
                  <th scope="col">Token</th>
                  <th scope="col">{weightLabel} <span className="ws-muted">· slide to set, others adjust to 100%</span></th>
                  <th scope="col"><span className="sr-only">Remove</span></th>
                </tr>
              </thead>
              <tbody>
                {allocations.map((a, i) => (
                  <tr key={a.asset}>
                    <td><span className="ws-market"><AssetIcon symbol={a.asset} size={22} /><strong>{a.asset}</strong></span></td>
                    <td><WeightSlider label={a.asset} value={a.weight} onChange={(w) => change({ allocations: setWeight(allocations, i, w) })} /></td>
                    <td>
                      <button type="button" className="icon-button ws-icon-btn" aria-label={`Remove ${a.asset}`} disabled={allocations.length <= 1} onClick={() => change({ allocations: allocations.filter((_, j) => j !== i) })}>
                        <X size={13} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="ws-help">Add at least one token above.</p>
        )}
        <div className="ws-add-asset">
          <button
            type="button"
            className="text-link ws-reset"
            disabled={!allocations.length}
            onClick={() => {
              const n = allocations.length;
              const each = Math.round((100 / n) * 100) / 100;
              change({ allocations: allocations.map((a, i) => ({ ...a, weight: i === n - 1 ? Math.round((100 - each * (n - 1)) * 100) / 100 : each })) });
            }}
          >
            <ArrowCounterClockwise size={12} /> Split equally
          </button>
        </div>
        <ErrorText>{errors.allocations}</ErrorText>
      </div>
    </>
  );
}

function SpotPosition({ values, set, errors, t }: { values: Values; set: (p: Values) => void; errors: Record<string, string>; t: StrategyTemplate }) {
  const allocation = t.fields.find((x) => x.key === "allocation");
  return (
    <>
    <div className="ws-grid-2">
      {["pool", "strategy"].map((key) => {
        const f = t.fields.find((x) => x.key === key);
        return f ? (
          <ParameterField
            key={key}
            field={f}
            value={values[key]}
            error={errors[key]}
            onChange={(v) => {
              let patch: Values = { [key]: v };
              if (key === "strategy" && v === "Liquidity Provision") patch = { ...patch, protocol: "Aerodrome", pool: "ETH / USDC" };
              if (key === "strategy" && v === "Lending") patch = { ...patch, protocol: "Aave" };
              set(patch);
            }}
          />
        ) : null;
      })}
    </div>
    {allocation && (
      <div className="ws-field">
        <Label aside={`${Number(values.allocation) || 0}% of deposits`}>{allocation.label}</Label>
        <WeightSlider label={allocation.label} value={Number(values.allocation) || 0} min={allocation.min ?? 1} onChange={(v) => set({ allocation: v })} />
        {errors.allocation ? <ErrorText>{errors.allocation}</ErrorText> : <Help>Share of deposits put to work in this position. The rest stays in {String(values.asset || "USDC")} for withdrawals.</Help>}
      </div>
    )}
    </>
  );
}

/** A percent slider with a matching number box. */
export function WeightSlider({ label, value, onChange, min = 0, max = 100 }: { label: string; value: number; onChange: (v: number) => void; min?: number; max?: number }) {
  const pct = ((value - min) / (max - min)) * 100;
  return (
    <span className="ws-weight">
      <input
        className="ws-range"
        type="range"
        min={min}
        max={max}
        step={0.5}
        value={value}
        aria-label={`${label} weight slider`}
        style={{ ["--fill" as string]: `${Math.min(100, Math.max(0, pct))}%` }}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      <span className="ws-affix ws-affix-sm">
        <input aria-label={`${label} weight`} type="number" min={min} max={max} step={0.1} value={value} onChange={(e) => onChange(e.target.value === "" ? 0 : Number(e.target.value))} />
        <span>%</span>
      </span>
    </span>
  );
}



