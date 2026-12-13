"use client";
import { ArrowDown, ArrowsDownUp, Check, Copy, DownloadSimple, Moon, Plus, Stack, Sun, Trash, Wallet, X } from "@phosphor-icons/react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import tokens from "../../../docs/design-system/tokens.json";
import { MISSING, formatCount, formatDate, formatPct, formatSignedPct, formatSignedUsd, formatUsd, formatUsdCompact, formatUsdPrecise, toneOf } from "@/domain/format";
import { demoAddress, demoDtfCatalogue, demoTxId, dtfReturn24h, dtfStats } from "@/domain/dtf";
import { emptyPortfolio, type DtfPortfolio } from "@/domain/dtf-portfolio";
import { dtfReturn, lpRow } from "@/domain/positions";
import { templateById } from "@/domain/strategy";
import { DeployStatus, type DeployRun } from "../deploy-status";
import { PositionCard, TradeCard } from "../dtf-detail";
import { DtfCard, MyPositionCard } from "../dtf-strategies";
import { BrandLoader, PageSkeleton, Shimmer, StatusPage } from "../loaders";
import { PrivateTag } from "../private-share";
import { AppSandbox, useApp } from "../provider";
import { EmptyPanel } from "../sign-in-gate";
import { SignInDialog } from "../sign-in-dialog";
import { TokenSelect } from "../swap-pages";
import { TradingViewPerformanceChart } from "../tradingview-performance-chart";
import { WalletSwap } from "../wallet-swap";
import { TradingDashboard } from "../workspace";
import { AssetIcon, Badge, LabelTip, Metric, Modal, NetworkIcon, PageHeading, Tip } from "../ui";
import "./design-system.css";
import { FONT_LIMITS, UI_SPECS } from "./ui-specs";
import { BRAND, LOGO_VERSION, LOGO_VERSIONS, brandDir } from "@/brand";

/**
 * /design: live style guide for the dashboard. Everything here renders the real CSS variables and
 * the real components; token names and roles come from docs/design-system/tokens.json, which is
 * generated from globals.css (npm run tokens) and checked by tests.
 */

const SECTIONS = [
  ["overview", "Overview"],
  ["changelog", "Changelog"],
  ["colors", "Colors"],
  ["charts", "Chart palette"],
  ["typography", "Typography"],
  ["spacing", "Spacing"],
  ["radius", "Radius & shadows"],
  ["layout", "Layout"],
  ["specs", "UI specs"],
  ["branding", "Branding"],
  ["components", "Components"],
  ["data", "Data formatting"],
  ["states", "States"],
  ["a11y", "Accessibility"],
  ["download", "Download tokens"],
] as const;

type ColorToken = { cssVar: string; dark: string; light: string; role: string };
const COLORS = Object.values(tokens.color) as ColorToken[];
const COLOR_VARS = COLORS.map((c) => c.cssVar);

function useCopy() {
  const [copied, setCopied] = useState("");
  const copy = (text: string) =>
    navigator.clipboard?.writeText(text).then(() => {
      setCopied(text);
      setTimeout(() => setCopied(""), 1200);
    });
  return { copied, copy };
}

/** Reads the live value of each CSS variable (re-read when the theme changes). */
function useLiveVars(names: string[], theme: string) {
  const [values, setValues] = useState<Record<string, string>>({});
  useEffect(() => {
    // Read after the theme attribute is applied (the page sets it in a later effect).
    const frame = requestAnimationFrame(() => {
      const cs = getComputedStyle(document.documentElement);
      setValues(Object.fromEntries(names.map((n) => [n, cs.getPropertyValue(n).trim()])));
    });
    return () => cancelAnimationFrame(frame);
  }, [theme, names]);
  return values;
}

function Section({ id, title, intro, children }: { id: string; title: string; intro?: ReactNode; children: ReactNode }) {
  return (
    <section id={id} className="ds-section" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`}>{title}</h2>
      {intro && <p className="ds-intro">{intro}</p>}
      {children}
    </section>
  );
}

function Example({ title, code, children, note }: { title: string; code: string; children: ReactNode; note?: string }) {
  const { copied, copy } = useCopy();
  return (
    <div className="ds-example">
      <div className="ds-example-head">
        <h3>{title}</h3>
        <button type="button" className="ds-copy" onClick={() => copy(code)} aria-label={`Copy ${title} code`}>
          {copied === code ? <Check size={13} /> : <Copy size={13} />} {copied === code ? "Copied" : "Copy code"}
        </button>
      </div>
      <div className="ds-example-live">{children}</div>
      {note && <p className="ds-note">{note}</p>}
      <pre className="ds-code">
        <code>{code}</code>
      </pre>
    </div>
  );
}

/** WCAG contrast ratio between two hex colours. */
function contrast(a: string, b: string) {
  const lum = (hex: string) => {
    const h = hex.replace("#", "").slice(0, 6);
    const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
    const [r, g, bl] = [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

const SAMPLE_POINTS = Array.from({ length: 31 }, (_, i) => 1 + i * 0.004 + Math.sin(i / 3) * 0.012);

export function DesignSystemPage() {
  const app = useApp();
  const { copied, copy } = useCopy();
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [active, setActive] = useState<string>("overview");
  const [modal, setModal] = useState<"" | "modal" | "info" | "login" | "login-trade">("");
  const [tab, setTab] = useState("Overview");
  const [segment, setSegment] = useState("All");
  const [token, setToken] = useState("ETH");
  const [amount, setAmount] = useState("");
  const live = useLiveVars(COLOR_VARS, theme);

  // Start from the theme the app is in; restore it when leaving the page.
  useEffect(() => {
    const initial = document.documentElement.dataset.theme === "light" ? "light" : "dark";
    setTheme(initial);
    return () => {
      document.documentElement.dataset.theme = initial;
    };
  }, []);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  // Highlight the section in view.
  useEffect(() => {
    const obs = new IntersectionObserver(
      (entries) => {
        const top = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (top) setActive(top.target.id);
      },
      { rootMargin: "-20% 0px -70% 0px" },
    );
    SECTIONS.forEach(([id]) => {
      const el = document.getElementById(id);
      if (el) obs.observe(el);
    });
    return () => obs.disconnect();
  }, []);

  const contrastRows = useMemo(() => {
    const surface = live["--surface"];
    if (!surface) return [];
    return (["--text-primary", "--text-secondary", "--text-muted", "--accent", "--danger", "--warning"] as const).map((k) => ({
      token: k,
      ratio: live[k] ? contrast(live[k], surface) : 0,
    }));
  }, [live]);

  const amountValid = amount === "" || /^\d*\.?\d*$/.test(amount);

  // Product widgets run on demo data in a sandbox: nothing here is saved to the app.
  const [now] = useState(() => Date.now());
  const [cardDtfs] = useState(() => [demoDtfCatalogue.find((d) => d.type === "INDEX") ?? demoDtfCatalogue[0], demoDtfCatalogue.find((d) => d.type === "PERPETUAL") ?? demoDtfCatalogue[1]]);
  const [portfolio, setPortfolio] = useState<DtfPortfolio>(emptyPortfolio);
  const padDtf = cardDtfs[0];
  const padStats = useMemo(() => dtfStats(padDtf, now), [padDtf, now]);
  const padRow = useMemo(() => lpRow(padDtf, portfolio, now, new Set()), [padDtf, portfolio, now]);
  const perpFarm = app.farms.find((f) => f.type === "PERPETUAL");

  // Deploy dialogs: the real DeployStatus screen, driven on the wizard's timings. Nothing is sent or saved.
  const deployFarm = app.farms.find((f) => f.type === "INDEX") ?? app.farms[0];
  const deployTemplate = deployFarm ? templateById(deployFarm.templateId, deployFarm.type) : null;
  const [deploy, setDeploy] = useState<DeployRun | null>(null);
  const deployTimers = useRef<number[]>([]);
  const stopDeploy = () => {
    deployTimers.current.forEach(clearTimeout);
    deployTimers.current = [];
  };
  const closeDeploy = () => {
    stopDeploy();
    setDeploy(null);
  };
  const startDeploy = (end: "success" | "pending" | "failed") => {
    if (!deployFarm) return;
    stopDeploy();
    const tx = demoTxId(deployFarm.network, `design:${Date.now()}`);
    const later = (ms: number, fn: () => void) => deployTimers.current.push(window.setTimeout(fn, ms));
    setDeploy({ phase: "wallet" });
    later(1500, () => setDeploy({ phase: "submitting", tx }));
    later(2900, () => setDeploy({ phase: "confirming", tx }));
    if (end === "pending") return;
    later(4600, () =>
      setDeploy(
        end === "success"
          ? { phase: "success", tx, address: demoAddress(deployFarm.network, `${deployFarm.id}:contract`) }
          : { phase: "failed", tx, error: { title: `The deployment transaction failed on ${deployFarm.network}.`, body: "The network reverted the deployment transaction, so no DTF contract was created.", spent: true } },
      ),
    );
  };
  const showDeployed = () => {
    if (!deployFarm) return;
    stopDeploy();
    setDeploy({ phase: "success", tx: demoTxId(deployFarm.network, "design:done"), address: demoAddress(deployFarm.network, `${deployFarm.id}:contract`) });
  };
  useEffect(() => {
    if (!deploy) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && closeDeploy();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [deploy]);
  useEffect(() => stopDeploy, []);

  return (
    <div className="ds">
      <header className="ds-top">
        <Link href="/app/dashboard/" className="ds-brand">
          <img src={BRAND.logo} alt="" width={22} height={22} />
          <span>Dexponent</span>
          <small>Dashboard design system</small>
        </Link>
        <div className="ds-top-actions">
          <button type="button" className="button small" onClick={() => setTheme((t) => (t === "dark" ? "light" : "dark"))} aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}>
            {theme === "dark" ? <Sun size={15} /> : <Moon size={15} />} {theme === "dark" ? "Light" : "Dark"} mode
          </button>
          <a className="button small primary" href="/design-tokens.json" download="dexponent-tokens.json">
            <DownloadSimple size={15} /> tokens.json
          </a>
        </div>
      </header>

      <div className="ds-body">
        <nav className="ds-nav" aria-label="Design system sections">
          {SECTIONS.map(([id, label]) => (
            <a key={id} href={`#${id}`} className={active === id ? "active" : ""} aria-current={active === id ? "true" : undefined}>
              {label}
            </a>
          ))}
        </nav>

        <main className="ds-main">
          <Section id="overview" title="Dashboard design system" intro="The rules, tokens and components behind the Dexponent dashboard (/app). Everything below is rendered live from the real CSS variables and components, so it always matches production.">
            <ol className="ds-principles">
              <li><strong>Clarity over decoration.</strong> Every element helps someone decide or act.</li>
              <li><strong>Surfaces, not strokes.</strong> Cards never get a border; separate by shade.</li>
              <li><strong>One primary action per area.</strong> The only accent-filled button in a card, pad or dialog.</li>
              <li><strong>Honest numbers.</strong> Tabular figures, consistent formats, Preview/Simulated labels.</li>
              <li><strong>Works everywhere.</strong> 390–1920px, dark and light, keyboard and screen reader.</li>
            </ol>
            <p className="ds-note">
              Docs in the repo: <code>docs/design-system/DESIGN-SYSTEM.md</code>, <code>CHANGELOG-SUMMARY.md</code>, <code>tokens.json</code> (regenerate with <code>npm run tokens</code>).
            </p>
          </Section>

          <Section id="changelog" title="Changelog summary" intro="Key design decisions from 59 commits (Sep–Dec 2026). Full list with reasons in CHANGELOG-SUMMARY.md.">
            <ul className="ds-timeline">
              {[
                ["Sep", "App shell, schema-driven Create DTF, perpetual trading workspace; order review modal replaced by lifecycle toasts."],
                ["Nov", "Branding and passwordless login; minimal deposit pad; readable red (#ff5f4f); borderless trading cards; page states with ?preview= chips."],
                ["Dec 1", "Sidebar Invest · Manage · Trade; page titles halved to 32px; Settings (Wallet, Team, Profile, Security); all cards borderless; toasts top-right; Geist + Geist Mono."],
                ["Dec 2", "Minimal error pages on a hex lattice; labels 11px/500; nav 600; private DTFs; login popups; dexponent.com brand loader."],
              ].map(([when, what]) => (
                <li key={when}>
                  <span>{when}</span>
                  <p>{what}</p>
                </li>
              ))}
            </ul>
            <div className="ds-two">
              <div className="ds-card">
                <h3>Reversed</h3>
                <p>v3 lavender prototype · order review modal · template step · anti-phishing & wallet-safety (out of scope) · login note bar · bordered cards.</p>
              </div>
              <div className="ds-card">
                <h3>Tech debt to know</h3>
                <p>One 10k-line globals.css · spacing/radius/type/z-index are raw px · 5 danger-button variants · `.notice` class collision · allocation palette hard-coded · Index tag vs logo colours differ · --text-muted below AA for small text.</p>
              </div>
            </div>
          </Section>

          <Section id="colors" title="Colors" intro={`CSS variables in src/app/globals.css. Values shown live for ${theme} mode. Click a swatch to copy its variable.`}>
            <div className="ds-swatches">
              {COLORS.filter((c) => c.cssVar !== "--shadow").map((c) => {
                const value = live[c.cssVar] || (theme === "dark" ? c.dark : c.light);
                const ref = `var(${c.cssVar})`;
                return (
                  <button type="button" key={c.cssVar} className="ds-swatch" onClick={() => copy(ref)} aria-label={`Copy ${ref}`}>
                    <span className="ds-swatch-chip" style={{ background: `var(${c.cssVar})` }} />
                    <span className="ds-swatch-meta">
                      <strong>{c.cssVar}</strong>
                      <code>{value}</code>
                      <small>{copied === ref ? "Copied" : c.role}</small>
                      <small className="ds-pair">
                        dark {c.dark} · light {c.light}
                      </small>
                    </span>
                  </button>
                );
              })}
            </div>
          </Section>

          <Section id="charts" title="Chart palette" intro="Charts read CSS variables at runtime so they follow the theme. Up/down use --success/--danger.">
            <div className="ds-row">
              {tokens.chart.allocation.values.map((hex, i) => (
                <button type="button" key={hex} className="ds-chip-swatch" onClick={() => copy(hex)} aria-label={`Copy ${hex}`}>
                  <i style={{ background: hex }} /> {i + 1}. {copied === hex ? "Copied" : hex}
                </button>
              ))}
            </div>
            <p className="ds-note">Allocation series order (ALLOCATION_COLORS, manage-dtf.tsx). Type tags: <span className="dtf-type index">INDEX</span> <span className="dtf-type spot">SPOT</span> <span className="dtf-type perpetual">PERPETUAL</span>. Logos use --purple for Index, so tags and logos differ (tech debt).</p>
            <div className="ds-chart">
              <TradingViewPerformanceChart points={SAMPLE_POINTS} days={30} label="PPS" />
            </div>
          </Section>

          <Section id="typography" title="Typography" intro="Geist for UI (fallback Inter, then system), Geist Mono for data labels. Numbers always use tabular-nums.">
            <div className="ds-type">
              <div><PageHeading title="Page title 32 / 600" /></div>
              <div className="ds-type-row" style={{ fontSize: 20, fontWeight: 600 }}>Section title 20 / 600</div>
              <div className="ds-type-row" style={{ fontSize: 14 }}>Body 14 / 400. Clear, short sentences that say what someone can do.</div>
              <div className="ds-type-row" style={{ fontSize: 13, color: "var(--text-secondary)" }}>Secondary 13 / 400, --text-secondary</div>
              <div className="ds-type-row">
                <Metric label="Label 11 / 500 uppercase mono" value="$2,840,512" />
              </div>
              <div className="ds-type-row mono" style={{ fontSize: 13 }}>--font-code: 0x7a3F…8C9d · $EDN</div>
              <div className="ds-type-row ds-nums">
                <span>tabular-nums</span>
                <span>1,111.11</span>
                <span>8,888.88</span>
              </div>
            </div>
          </Section>

          <Section id="spacing" title="Spacing" intro="Convention (raw px in code). Most-used: 8 between fields, 18 between cards, 20–24 card padding.">
            <div className="ds-spacing">
              {tokens.spacing.scale.map((n) => (
                <div key={n}>
                  <code>{n}px</code>
                  <i style={{ width: n * 4 }} />
                </div>
              ))}
            </div>
          </Section>

          <Section id="radius" title="Radius & shadows">
            <div className="ds-row ds-radius">
              {Object.entries(tokens.radius)
                .filter(([k]) => k !== "kind")
                .map(([k, v]) => (
                  <div key={k} style={{ borderRadius: String(v).split("–")[0].replace(/px.*/, "px") }}>
                    <strong>{k}</strong>
                    <small>{v}</small>
                  </div>
                ))}
            </div>
            <div className="ds-row ds-shadows">
              <div style={{ boxShadow: "var(--shadow)" }}>--shadow<small>floating</small></div>
              <div style={{ boxShadow: tokens.shadow.dialog }}>dialog<small>{tokens.shadow.dialog}</small></div>
              <div style={{ boxShadow: tokens.shadow.selectedRing }}>selected<small>{tokens.shadow.selectedRing}</small></div>
              <div>cards<small>no shadow, no border</small></div>
            </div>
          </Section>

          <Section id="layout" title="Layout / app shell" intro="Workspace (src/components/workspace.tsx) renders every /app route.">
            <div className="ds-shell" aria-hidden="true">
              <div className="ds-shell-side">
                <b>Sidebar</b>
                <small>INVEST · MANAGE · TRADE</small>
                <i /><i /><i /><i /><i />
              </div>
              <div className="ds-shell-main">
                <div className="ds-shell-top">Top bar 69px · title · network · wallet · notifications</div>
                <div className="ds-shell-head">Page heading 32px</div>
                <div className="ds-shell-grid"><span /><span /><span /></div>
                <div className="ds-shell-card" />
              </div>
            </div>
            <ul className="ds-list">
              <li>Breakpoints (max-width): 1180 wide · 1050 tablet · <strong>760 mobile</strong> (sidebar becomes a drawer + 4-item bottom bar) · 520 small.</li>
              <li>Cards stack 18px apart; no horizontal scroll at 390px; tables scroll inside their card.</li>
              <li>z-index: tooltip 40 · menu 50 · side layer 90 · trade settings 240 · notices 280 · toasts 300.</li>
            </ul>
          </Section>

          <Section id="specs" title="UI specs" intro="Exact sizes for every common element, measured from the running app (Chrome, 1440px and 390px). “Rule” is what new work follows; “Today” marks where the app still differs and needs fixing.">
            <div className="ds-limits">
              <div><span className="ds-label">Minimum font size</span><strong>{FONT_LIMITS.min}</strong></div>
              <div><span className="ds-label">Maximum font size</span><strong>{FONT_LIMITS.max}</strong></div>
              <p className="ds-note">{FONT_LIMITS.note}</p>
            </div>

            <Example title="Page header" code={`<PageHeading title="Explore DTFs" description="Find a DTF that matches your strategy and risk." action={<button className="button primary"><Plus size={16} /> Create DTF</button>} />`} note="Title clamp(20px, 2vw, 32px)/600 · subtitle 16px/400 --text-secondary · one primary action on the right.">
              <div className="ds-spec-header">
                <div className="page-heading ds-ph">
                  <h1>Explore DTFs</h1>
                  <p>Find a DTF that matches your strategy and risk.</p>
                </div>
                <button className="button primary"><Plus size={16} /> Create DTF</button>
              </div>
            </Example>

            <Example title="Type ramp" code={`/* sizes / weights */\npage title clamp(20px,2vw,32px)/600 · section 20/600 · card 14/600\nbody 14/400 · helper 12–13/400 · label 11/500 mono uppercase · number 26/500`}>
              <div className="ds-ramp">
                <div><code>Page title · 32/600</code><span style={{ fontSize: 32, fontWeight: 600, letterSpacing: "-.03em" }}>Explore DTFs</span></div>
                <div><code>Section title · 20/600</code><span style={{ fontSize: 20, fontWeight: 600 }}>Performance</span></div>
                <div><code>Page subtitle · 16/400</code><span style={{ fontSize: 16, color: "var(--text-secondary)" }}>Monitor managed liquidity and capital.</span></div>
                <div><code>Card title · 14/600</code><span style={{ fontSize: 14, fontWeight: 600 }}>Your Position</span></div>
                <div><code>Body · 14/400</code><span style={{ fontSize: 14, color: "var(--text-secondary)", lineHeight: 1.6 }}>Deposits are converted to DTF shares at the current PPS.</span></div>
                <div><code>Helper · 12/400</code><span style={{ fontSize: 12, color: "var(--text-muted)" }}>Withdrawals settle within one block.</span></div>
                <div><code>Label · 11/500 mono</code><span className="ds-label">Net value</span></div>
                <div><code>Number · 26/500</code><span style={{ fontSize: 26, fontWeight: 500, letterSpacing: "-.045em", fontVariantNumeric: "tabular-nums" }}>$5,410,200.00</span></div>
              </div>
            </Example>

            <Example title="CTAs: with and without icon" code={`<button className="button primary"><Plus size={16} /> Create DTF</button>   // with icon
<button className="button primary">Login</button>                         // without icon
<button className="button">Cancel</button>                                // secondary
<button className="button danger">Remove</button>                         // destructive
<button className="button small">Trade</button>                           // table row
<button className="button" aria-label="Copy address"><Copy size={16} /></button> // icon-only`} note="One primary per area. Icon leading, 16px (15px small). Labels: verb first, 1–3 words.">
              <div className="ds-row">
                <button className="button primary"><Plus size={16} /> Create DTF</button>
                <button className="button primary">Login</button>
                <button className="button"><DownloadSimple size={16} /> Export</button>
                <button className="button">Cancel</button>
                <button className="button danger"><Trash size={16} /> Remove</button>
                <button className="button small">Trade</button>
                <button className="button" aria-label="Copy address"><Copy size={16} /></button>
              </div>
            </Example>

            {UI_SPECS.map((group) => (
              <div key={group.id} className="ds-spec">
                <h3>{group.title}</h3>
                <div className="dtf-table-wrap">
                  <table className="dtf-table ds-spec-table">
                    <thead>
                      <tr><th scope="col">Element</th><th scope="col">Rule</th><th scope="col">Use</th></tr>
                    </thead>
                    <tbody>
                      {group.rows.map((row) => (
                        <tr key={row.role}>
                          <td><strong>{row.role}</strong>{row.source && <small>{row.source}</small>}</td>
                          <td className="ds-spec-rule">{row.spec}</td>
                          <td>{row.use}{row.today && <span className="ds-today">Today: {row.today}</span>}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
          </Section>

          <Section id="branding" title="Branding" intro={`The Dexponent mark, wordmark and loader. Current logo: ${LOGO_VERSION}. Use the files in public${brandDir()}/ as they are: don't redraw, recolour or stretch them.`}>
            <div className="ds-logos">
              {[
                ["dex-logo.svg", "Primary mark", "Green gradient with a slow shimmer. Sidebar, top bar, loaders.", "dark"],
                ["dex-logo.svg", "Primary mark on light", "Same file; the gradient holds on white.", "light"],
                ["dex-icon-white.svg", "White mark", "On green, photos or busy backgrounds.", "accent"],
                ["dexponent-mark.svg", "Static mark", "Green gradient, no animation. Favicon, small sizes, print, embeds.", "dark"],
              ].map(([file, name, use, tile]) => (
                <figure key={name} className="ds-logo">
                  <div className={`ds-logo-tile ${tile}`}>
                    <img src={`${brandDir()}/${file}`} alt={`Dexponent ${name.toLowerCase()}`} width={64} height={64} />
                  </div>
                  <figcaption>
                    <strong>{name}</strong>
                    <span>{use}</span>
                    <a href={`${brandDir()}/${file}`} download>
                      <DownloadSimple size={13} /> {file}
                    </a>
                  </figcaption>
                </figure>
              ))}
            </div>

            <Example
              title="App icon"
              note="Primary mark at 62% on --background (#0E0E10). Files are full-bleed squares: iOS, Android and PWAs apply their own corner mask, so never pre-round them. No animation, no wordmark."
              code={`import { BRAND } from "@/brand";
<link rel="apple-touch-icon" href={BRAND.appIcon180} /> // ${BRAND.appIcon180}
// manifest: { "src": BRAND.appIcon512, "sizes": "512x512", "type": "image/png" }`}
            >
              <div className="ds-appicons">
                {[
                  ["ios", 120, "iOS (rounded)"],
                  ["android", 120, "Android (circle)"],
                  ["square", 120, "Source (square)"],
                  ["ios", 64, "64px"],
                  ["ios", 40, "40px"],
                  ["ios", 29, "29px"],
                ].map(([shape, size, label]) => (
                  <span key={String(label)} className="ds-appicon">
                    <img className={String(shape)} src={BRAND.appIcon} alt={`Dexponent app icon, ${label}`} width={Number(size)} height={Number(size)} />
                    <small>{label}</small>
                  </span>
                ))}
              </div>
              <div className="ds-row ds-appicon-files">
                {["dex-app-icon.svg", "dex-app-icon-1024.png", "dex-app-icon-512.png", "dex-app-icon-192.png", "dex-app-icon-180.png"].map((file) => (
                  <a key={file} href={`${brandDir()}/${file}`} download>
                    <DownloadSimple size={13} /> {file}
                  </a>
                ))}
              </div>
            </Example>

            <Example
              title="Logo versions"
              note="Every logo in the app (sidebar, top bar, loader, auth, favicon, app icons) and on this page reads from src/brand.ts. Each version keeps its full file set in public/brand/dexpo_logo_<version>/ under the same names, so reverting is one line. New versions get a new folder (dexpo_logo_2.2, ...)."
              code={`// src/brand.ts\nexport const LOGO_VERSION: LogoVersion = "${LOGO_VERSION}"; // "2.0" to revert`}
            >
              <div className="ds-logos ds-versions">
                {LOGO_VERSIONS.slice().reverse().map((v) => (
                  <figure key={v} className="ds-logo">
                    <div className="ds-logo-tile dark ds-version-tile">
                      <img src={`${brandDir(v)}/dex-logo.svg`} alt={`Dexponent logo ${v}`} width={56} height={56} />
                      <img src={`${brandDir(v)}/dex-icon-white.svg`} alt="" width={56} height={56} />
                      <img src={`${brandDir(v)}/dex-app-icon.svg`} alt="" width={44} height={44} className="ds-version-app" />
                    </div>
                    <figcaption>
                      <strong>dexpo_logo_{v}{v === LOGO_VERSION ? " · current" : " · previous"}</strong>
                      <span>{v === LOGO_VERSION ? "In use across the app and dexponent.com." : "Kept for revert. Not in use."}</span>
                      <a href={`${brandDir(v)}/dex-logo.svg`} download>
                        <DownloadSimple size={13} /> public{brandDir(v)}/
                      </a>
                    </figcaption>
                  </figure>
                ))}
              </div>
            </Example>

            <Example
              title="Wordmark (Brand)"
              note="Mark + “Dexponent” in Anuphan (--font-brand). Wordmark only; never use Anuphan for UI text."
              code={`import { Brand } from "@/components/ui";\n<Brand /> // links to /`}
            >
              <div className="ds-wordmarks">
                <div className="ds-wordmark dark"><img src={BRAND.logo} alt="" width={32} height={32} /><span>Dexponent</span></div>
                <div className="ds-wordmark light"><img src={BRAND.logo} alt="" width={32} height={32} /><span>Dexponent</span></div>
              </div>
            </Example>

            <div className="ds-two">
              <div className="ds-card">
                <h3>Logo gradient</h3>
                <div className="ds-gradient" aria-hidden="true" />
                <p className="ds-pair">#098C60 → #42FBA6 (top-left to bottom-right)</p>
                <p>Only on the mark itself. UI uses flat <code>--accent</code>, never this gradient.</p>
              </div>
              <div className="ds-card">
                <h3>Sizes & clear space</h3>
                <div className="ds-sizes">
                  {[16, 24, 32, 48].map((size) => (
                    <span key={size}><img src={BRAND.logo} alt="" width={size} height={size} /><small>{size}px</small></span>
                  ))}
                </div>
                <p>Minimum 16px. Keep clear space of half the mark&apos;s height on every side. Sidebar 32px, top bar 22px.</p>
              </div>
            </div>

            <div className="ds-two">
              <div className="ds-card ds-do">
                <h3><Check size={14} /> Do</h3>
                <p>Use the SVG files as supplied · place on <code>--background</code>, <code>--surface</code> or white · pair with the wordmark in Anuphan · use the white mark on green.</p>
              </div>
              <div className="ds-card ds-dont">
                <h3><X size={14} /> Don&apos;t</h3>
                <p>Recolour, rotate, stretch or outline the mark · add shadows or glows (except the loader) · put the gradient mark on green · use network or token logos as the brand.</p>
              </div>
            </div>

            <Example title="Brand loader" note="Full-page loading only (first load, route changes). Sections use shimmer skeletons." code={`<BrandLoader label="Loading Dexponent" />`}>
              <div className="ds-frame short"><BrandLoader /></div>
            </Example>
          </Section>

          <Section id="components" title="Components" intro="Live, real components. Tab through them to see focus rings; hover for hover states.">
            <Example
              title="Buttons"
              note="One primary per area. Disabled buttons say why (label or tooltip)."
              code={`<button className="button primary">Create DTF</button>
<button className="button">Cancel</button>
<button className="button danger">Remove</button>
<button className="button small">Small</button>
<button className="button primary" disabled>Enter an amount</button>
<button className="text-link">Text link</button>`}
            >
              <div className="ds-row">
                <button className="button primary"><Plus size={15} /> Create DTF</button>
                <button className="button">Cancel</button>
                <button className="button danger"><Trash size={15} /> Remove</button>
                <button className="button small">Small</button>
                <button className="button primary" disabled>Enter an amount</button>
                <button className="text-link" type="button">Text link</button>
              </div>
            </Example>

            <Example
              title="Inputs & select"
              note="Label above; inline error in --danger; amounts use inputMode=decimal (no spinners). Token pills overlay a native <select>."
              code={`<label className="field">
  <span>Amount</span>
  <div className="input-wrap"><input inputMode="decimal" /></div>
</label>
<TokenSelect label="Token" value={token} options={["ETH","USDC"]} onChange={setToken} />`}
            >
              <div className="ds-form">
                <label className="field">
                  <span>Amount (USDC)</span>
                  <div className="input-wrap">
                    <input inputMode="decimal" placeholder="0.00" value={amount} aria-invalid={!amountValid} onChange={(e) => setAmount(e.target.value)} />
                  </div>
                  {!amountValid && <small className="field-error">Enter a number.</small>}
                </label>
                <label className="field">
                  <span>Disabled</span>
                  <div className="input-wrap">
                    <input disabled placeholder="Not editable" />
                  </div>
                </label>
                <label className="field">
                  <span>Native select</span>
                  <select defaultValue="Base">
                    <option>Base</option>
                    <option>Arbitrum</option>
                    <option>Ethereum</option>
                  </select>
                </label>
                <div className="swap-box ds-swapbox">
                  <TokenSelect label="Token" value={token} options={["ETH", "USDC", "WBTC", "LINK"]} onChange={setToken} />
                </div>
              </div>
            </Example>

            <Example
              title="Tabs & segmented"
              code={`<div className="tabs"><button className="active">Overview</button>…</div>
<div className="dtf-segment"><button aria-pressed="true">All</button>…</div>`}
            >
              <div className="tabs" role="tablist">
                {["Overview", "Details", "Assets", "Activity"].map((t) => (
                  <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? "active" : ""} onClick={() => setTab(t)}>
                    {t}
                  </button>
                ))}
              </div>
              <div className="dtf-segment" role="group" aria-label="Filter">
                {["All", "Index", "Spot", "Perpetual"].map((s) => (
                  <button key={s} aria-pressed={segment === s} onClick={() => setSegment(s)}>
                    {s}
                  </button>
                ))}
              </div>
            </Example>

            <Example
              title="Badges, tags & icons"
              code={`<Badge tone="mint">ON TARGET</Badge>
<span className="dtf-type index">INDEX</span>
<PrivateTag />
<AssetIcon symbol="ETH" /> <NetworkIcon network="Base" />`}
            >
              <div className="ds-row">
                <Badge tone="mint">ON TARGET</Badge>
                <Badge tone="amber">PENDING</Badge>
                <Badge tone="blue">INFO</Badge>
                <Badge>NEUTRAL</Badge>
                <span className="dtf-type index">INDEX</span>
                <span className="dtf-type spot">SPOT</span>
                <span className="dtf-type perpetual">PERPETUAL</span>
                <PrivateTag />
                <AssetIcon symbol="ETH" />
                <AssetIcon symbol="USDC" />
                <NetworkIcon network="Base" size={22} />
                <NetworkIcon network="Arbitrum" size={22} />
              </div>
            </Example>

            <Example
              title="KPI / stat tiles"
              note="Label 11px uppercase; value tabular; ± change coloured by tone."
              code={`<Metric label="NAV" value="$2.84M" change="−0.38%" tone="negative" caption="24h" />`}
            >
              <div className="ds-metrics">
                <Metric label="NAV" value={formatUsdCompact(2840000)} change={formatSignedPct(-0.38)} tone="negative" caption="24h" />
                <Metric label="30D return" value={formatSignedPct(0.67)} tone="positive" caption="After fees · simulated" />
                <Metric label="LPs" value={formatCount(184)} caption="+11 this week" />
              </div>
            </Example>

            <Example
              title="Table"
              note="Headers 11px uppercase; numbers right-aligned; row actions last; scrolls inside its card on mobile."
              code={`<div className="dtf-table-wrap"><table className="dtf-table">…</table></div>`}
            >
              <div className="dtf-table-wrap">
                <table className="dtf-table">
                  <thead>
                    <tr>
                      <th scope="col">DTF</th>
                      <th scope="col">Type</th>
                      <th scope="col" className="numeric">NAV</th>
                      <th scope="col" className="numeric">Return</th>
                      <th scope="col"><span className="sr-only">Action</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {[
                      ["ETH Delta Neutral", "perpetual", 2840000, 14.8],
                      ["Blue Chip Index", "index", 1650000, -0.21],
                      ["Stablecoin Yield", "spot", 920000, 7.2],
                    ].map(([name, type, tvl, ret]) => (
                      <tr key={String(name)}>
                        <td>{name}</td>
                        <td><span className={`dtf-type ${type}`}>{String(type).toUpperCase()}</span></td>
                        <td className="numeric">{formatUsdCompact(Number(tvl))}</td>
                        <td className={`numeric ${toneOf(Number(ret)) ?? ""}`}>{formatSignedPct(Number(ret))}</td>
                        <td><button className="button small">Trade</button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Example>

            <Example
              title="Chart"
              code={`<TradingViewPerformanceChart points={points} days={30} label="PPS" />`}
              note="Theme comes from CSS variables at runtime; label simulated data."
            >
              <div className="ds-chart small">
                <TradingViewPerformanceChart points={SAMPLE_POINTS} days={30} label="PPS" />
              </div>
            </Example>

            <Example
              title="Tooltips"
              code={`<LabelTip label="PPS">Value of one share in USD.</LabelTip>
<Tip tip="Margin free to trade">…</Tip>`}
            >
              <div className="ds-row">
                <LabelTip label="PPS">Price per share: the value of one share in USD. Started at $1.00 at launch.</LabelTip>
                <Tip tip="Margin free to trade on Hyperliquid">
                  <span className="ds-inline"><Wallet size={15} /> 19,986.01 USDC</span>
                </Tip>
              </div>
            </Example>

            <Example
              title="Explore DTF card"
              note="Explore grid card. Held DTFs get the green tint and a “My position” line. Values are demo data."
              code={`import { DtfCard } from "@/components/dtf-strategies";
<DtfCard dtf={dtf} perf={{ ret: dtfReturn(dtf, now), change24h: dtfReturn24h(dtf, now) }} now={now} />
<DtfCard … holding={{ value: 1250, earned: 48.2 }} />`}
            >
              <div className="ds-dtf-cards dtf-grid">
                {cardDtfs.map((dtf, i) => (
                  <DtfCard key={dtf.id} dtf={dtf} perf={{ ret: dtfReturn(dtf, now), change24h: dtfReturn24h(dtf, now) }} now={now} holding={i === 1 ? { value: 1250, earned: 48.2 } : undefined} />
                ))}
              </div>
            </Example>

            <Example
              title="My Position card (green)"
              note="Top of Explore when the wallet holds DTFs. Links to /app/positions/."
              code={`import { MyPositionCard } from "@/components/dtf-strategies";
<MyPositionCard count={3} value={12480.4} change24hPct={1.24} pnl={842.1} pnlPct={7.24} />`}
            >
              <div className="ds-position">
                <MyPositionCard count={3} value={12480.4} change24hPct={1.24} pnl={842.1} pnlPct={7.24} />
              </div>
            </Example>

            <Example
              title="Deposit / withdraw pad + Your Position"
              note="The LP pad from the DTF page. Sandboxed: deposits here use a demo balance on this page only and update the position card below. Nothing is saved."
              code={`import { PositionCard, TradeCard } from "@/components/dtf-detail";
<TradeCard dtf={dtf} nav={stats.nav} held={row.value} initialMode="deposit"
  connected loaded portfolio={portfolio} save={save} onRecorded={refresh} />
{isLP && <PositionCard dtf={dtf} row={row} />}`}
            >
              <div className="ds-pad">
                <TradeCard dtf={padDtf} nav={padStats.nav} held={padRow.value} initialMode="deposit" connected loaded portfolio={portfolio} save={setPortfolio} onRecorded={() => undefined} />
                {padRow.entries.length > 0 ? (
                  <PositionCard dtf={padDtf} row={padRow} />
                ) : (
                  <p className="ds-note">Deposit any amount above to see the Your Position card.</p>
                )}
              </div>
            </Example>

            <Example
              title="Perp order pad"
              note="The order ticket from the Perpetual trading page (Long/Short, Market/Limit, size + % slider, TP/SL). Sandboxed: orders here show the real toasts but are not saved to any DTF."
              code={`import { TradingDashboard } from "@/components/workspace";
// Order pad = <aside className="trade-panel order-ticket"> inside the trading page
<TradingDashboard farmId={perpDtf.id} />`}
            >
              {perpFarm ? (
                <div className="ds-orderpad">
                  <AppSandbox>
                    <TradingDashboard farmId={perpFarm.id} />
                  </AppSandbox>
                </div>
              ) : (
                <p className="ds-note">No Perpetual DTF in this browser&apos;s preview data.</p>
              )}
            </Example>

            <Example
              title="Swap widget"
              note="Wallet swap (Trade → Swap). Live Uniswap v3 quotes; a wallet signature is always required to swap, so nothing happens without one."
              code={`import { WalletSwap } from "@/components/wallet-swap";
<WalletSwap />`}
            >
              <div className="ds-swap">
                <WalletSwap />
              </div>
            </Example>

            <Example
              title="Modal & login popup"
              code={`<Modal title="Remove wallet?" onClose={close}>…</Modal>
<SignInDialog message="You need to log in to deploy a DTF" next="/app/farms/new/" onClose={close} />
// Deploy: full-screen status that replaces the builder (wallet → submit → confirm → live)
<DeployStatus run={{ phase: "confirming", tx }} farm={farm} template={template} onRetry={retry} onBack={back} />
<DeployStatus run={{ phase: "success", tx, address }} … />`}
              note="Popups are for confirmations and sign-in only. One primary action; Cancel always available; Esc closes. Deploying is a full-screen dialog: it can't be closed while a transaction is in flight, then shows Live with the contract, transaction and share link. Preview only: nothing is sent."
            >
              <div className="ds-row">
                <button className="button" onClick={() => setModal("modal")}>Confirm (destructive)</button>
                <button className="button" onClick={() => setModal("info")}>Confirm (neutral)</button>
                <button className="button" onClick={() => setModal("login")}>Login: deploy DTF</button>
                <button className="button" onClick={() => setModal("login-trade")}>Login: trade</button>
              </div>
              <div className="ds-row">
                <button className="button" disabled={!deployTemplate} onClick={() => startDeploy("success")}>Deploying DTF (full flow)</button>
                <button className="button" disabled={!deployTemplate} onClick={() => startDeploy("pending")}>Deploying (hold)</button>
                <button className="button" disabled={!deployTemplate} onClick={showDeployed}>DTF deployed</button>
                <button className="button" disabled={!deployTemplate} onClick={() => startDeploy("failed")}>Deploy failed</button>
              </div>
            </Example>

            <Example
              title="Toasts"
              note="All toasts stack top-right below the top bar. Success auto-dismisses; errors stay."
              code={`app.notify({ kind: "success", title: "Profile updated" });
app.orderToast.start(order, "sending"); // then .update(id, { status: "filled" })
app.toast("Copied.");`}
            >
              <div className="ds-row">
                <button className="button" onClick={() => app.notify({ kind: "success", title: "Profile updated", body: "LPs see these details on your DTFs." })}>Notice (success)</button>
                <button className="button" onClick={() => app.notify({ kind: "error", title: "Couldn't save", body: "Try again." })}>Notice (error)</button>
                <button
                  className="button"
                  onClick={() => {
                    const id = app.orderToast.start({ orderType: "Spot", side: "Swap", asset: "USDC", quote: "ETH", size: 10 }, "sending");
                    setTimeout(() => app.orderToast.update(id, { status: "filled", amountQuote: 0.002611 }), 900);
                  }}
                >
                  Order toast
                </button>
                <button className="button" onClick={() => app.toast("Address copied.")}>Message</button>
              </div>
            </Example>

            <Example title="Icons" note="Phosphor only, regular weight; fill only for status. Icon-only buttons need aria-label." code={`import { Wallet } from "@phosphor-icons/react";\n<Wallet size={16} />`}>
              <div className="ds-row ds-icons">
                <Wallet size={20} /> <Stack size={20} /> <ArrowsDownUp size={20} /> <ArrowDown size={20} /> <Plus size={20} /> <Trash size={20} />
              </div>
            </Example>
          </Section>

          <Section id="data" title="Data formatting" intro="Always use src/domain/format.ts. Live output below.">
            <div className="dtf-table-wrap">
              <table className="dtf-table ds-fmt">
                <thead>
                  <tr><th scope="col">Call</th><th scope="col" className="numeric">Output</th></tr>
                </thead>
                <tbody>
                  {[
                    ["formatUsd(1234.5)", formatUsd(1234.5)],
                    ["formatUsdCompact(2840000)", formatUsdCompact(2840000)],
                    ["formatUsdPrecise(0.9247)", formatUsdPrecise(0.9247)],
                    ["formatSignedUsd(-184200, true)", formatSignedUsd(-184200, true)],
                    ["formatPct(14.8)", formatPct(14.8)],
                    ["formatSignedPct(2.84)", formatSignedPct(2.84)],
                    ["formatSignedPct(-0.21)", formatSignedPct(-0.21)],
                    ["formatCount(1842)", formatCount(1842)],
                    ["formatDate(\"2026-09-24\")", formatDate("2026-09-24T00:00:00Z")],
                    ["formatUsd(null) / MISSING", formatUsd(null) + " / " + MISSING],
                  ].map(([call, out]) => (
                    <tr key={call}>
                      <td className="mono">{call}</td>
                      <td className={`numeric ${/^[+−]/.test(out) ? (out.startsWith("+") ? "positive" : "negative") : ""}`}>{out}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="ds-list">
              <li>Positive = --success with +, negative = --danger with −, zero neutral (toneOf has a ±0.005 dead zone).</li>
              <li>Truncate names with an ellipsis; never truncate numbers. Addresses 6 + 4: 0x7a3F…8C9d.</li>
              <li>Never show NaN / undefined / null; label non-live data Preview, Simulated or Estimated.</li>
            </ul>
          </Section>

          <Section id="states" title="States" intro="Every screen needs loading, empty, error and success. Preview any page with ?preview=loading|brand|not-found|load-failed|error|offline.">
            <div className="ds-states">
              <Example title="Empty" code={`<EmptyPanel icon={<Stack />} title="No DTFs yet" body="…">…</EmptyPanel>`}>
                <EmptyPanel icon={<Stack size={20} />} title="No DTFs yet" body="Create your first DTF to see it here.">
                  <button className="button primary"><Plus size={15} /> Create DTF</button>
                </EmptyPanel>
              </Example>
              <Example title="Shimmer" code={`<Shimmer w="70%" h={14} />`}>
                <div className="ds-stack">
                  <Shimmer w="70%" h={14} />
                  <Shimmer w="40%" h={28} r={8} />
                  <Shimmer w="90%" h={12} />
                </div>
              </Example>
            </div>
            <Example title="Page skeleton (cards)" code={`<PageSkeleton variant="cards" />`}>
              <div className="ds-frame">
                <PageSkeleton variant="cards" label="Loading example" />
              </div>
            </Example>
            <Example title="Brand loader" code={`<BrandLoader />`}>
              <div className="ds-frame short">
                <BrandLoader label="Loading example" />
              </div>
            </Example>
            <div className="ds-two">
              <Example title="Error" code={`<StatusPage kind="error" simulated />`}>
                <div className="ds-frame">
                  <StatusPage kind="error" simulated onRetry={() => app.toast("Retry (example)")} />
                </div>
              </Example>
              <Example title="Offline" code={`<StatusPage kind="offline" simulated />`}>
                <div className="ds-frame">
                  <StatusPage kind="offline" simulated onRetry={() => app.toast("Retry (example)")} />
                </div>
              </Example>
            </div>
            <p className="ds-note">
              Full pages: <a href="/app/anything/">404</a> · <a href="/app/dashboard/?preview=load-failed">Unable to load</a> · <a href="/app/dashboard/?preview=loading">Loading</a>
            </p>
          </Section>

          <Section id="a11y" title="Accessibility" intro="Contrast computed live against --surface for the current theme.">
            <div className="dtf-table-wrap">
              <table className="dtf-table">
                <thead>
                  <tr><th scope="col">Token on --surface</th><th scope="col">Sample</th><th scope="col" className="numeric">Ratio</th><th scope="col">AA body (4.5)</th></tr>
                </thead>
                <tbody>
                  {contrastRows.map((r) => (
                    <tr key={r.token}>
                      <td className="mono">{r.token}</td>
                      <td style={{ color: `var(${r.token})` }}>Aa 1,234.56</td>
                      <td className="numeric">{r.ratio.toFixed(2)}:1</td>
                      <td>{r.ratio >= 4.5 ? "Pass" : r.ratio >= 3 ? "Large text / UI only" : "Fail"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="ds-list">
              <li>Focus: <code>outline: 2px solid var(--accent)</code> on :focus-visible. Tab through this page to see it.</li>
              <li>Keyboard: everything reachable with Tab; dialogs trap focus and close on Esc.</li>
              <li>Semantics: real button/a/label/table; aria-label on icon-only buttons; role=status on loaders.</li>
              <li>Never colour alone: pair with an icon, ± or a word. Respect prefers-reduced-motion.</li>
            </ul>
          </Section>

          <Section id="download" title="Download tokens" intro="Generated from globals.css by npm run tokens; a test fails if it drifts.">
            <div className="ds-row">
              <a className="button primary" href="/design-tokens.json" download="dexponent-tokens.json">
                <DownloadSimple size={15} /> Download tokens.json
              </a>
              <span className="ds-note">{COLORS.length} colour tokens · fonts · chart · scales</span>
            </div>
          </Section>
        </main>
      </div>

      {modal === "modal" && (
        <Modal title="Remove Wallet 1?" onClose={() => setModal("")}>
          <p className="ds-note">0x7a3F…8C9d is removed from this browser. Funds and DTFs on-chain are not affected.</p>
          <div className="modal-actions">
            <button className="button" onClick={() => setModal("")}>Cancel</button>
            <button className="button danger" onClick={() => setModal("")}>Remove wallet</button>
          </div>
        </Modal>
      )}
      {modal === "info" && (
        <Modal title="Share this DTF?" onClose={() => setModal("")}>
          <p className="ds-note">Invited people can view this private DTF and deposit. You can remove access at any time.</p>
          <div className="modal-actions">
            <button className="button" onClick={() => setModal("")}>Cancel</button>
            <button className="button primary" onClick={() => setModal("")}>Send invite</button>
          </div>
        </Modal>
      )}
      {modal === "login" && <SignInDialog message="You need to log in to deploy a DTF" next="/app/farms/new/" onClose={() => setModal("")} />}
      {modal === "login-trade" && <SignInDialog message="You need to log in to trade" next="/app/dashboard/" onClose={() => setModal("")} />}
      {deploy && deployFarm && deployTemplate && (
        <div
          className="ds-deploy-layer"
          role="dialog"
          aria-modal="true"
          aria-label="Deploy DTF preview"
          onClickCapture={(e) => {
            // Links in the deploy screen go to the DTF; here they just close the preview.
            if ((e.target as HTMLElement).closest("a[href^='/']")) {
              e.preventDefault();
              closeDeploy();
            }
          }}
        >
          <button type="button" className="button small ds-deploy-close" onClick={closeDeploy}>
            <X size={14} /> Close preview
          </button>
          <DeployStatus run={deploy} farm={deployFarm} template={deployTemplate} onRetry={() => startDeploy("success")} onBack={closeDeploy} />
        </div>
      )}
    </div>
  );
}
