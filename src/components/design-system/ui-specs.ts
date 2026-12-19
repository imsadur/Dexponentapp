/**
 * UI specs for the /design page. Values were measured from the running app (Chrome, 1440px and 390px)
 * on 3 Dec 2026. "Rule" is what new work must follow; "today" notes where the app still differs
 * (tracked in docs/design-system/CHANGELOG-SUMMARY.md). Keep in sync with DESIGN-SYSTEM.md §4.
 */
export type SpecRow = { role: string; spec: string; use: string; source?: string; today?: string };
export type SpecGroup = { id: string; title: string; rows: SpecRow[] };

export const FONT_LIMITS = {
  min: "11px",
  max: "32px page title · 34px display number",
  note: "Nothing below 11px. Only page titles and big numbers go above 24px.",
};

export const UI_SPECS: SpecGroup[] = [
  {
    id: "text",
    title: "Text",
    rows: [
      { role: "Page title", spec: "clamp(20px, 2vw, 32px) / 600 · line-height 1.15 · letter-spacing −.03em · --text-primary", use: "One per page, in PageHeading. 28.8px at 1440px, 32px at ≥1600px, 20px at ≤700px.", source: ".page-heading h1" },
      { role: "Page subtitle", spec: "16px / 400 · line-height 1.7 · --text-secondary (14px at ≤700px)", use: "One sentence under the title: what this page is for. Optional.", source: ".page-heading p" },
      { role: "Section title", spec: "19–20px / 600 · letter-spacing −.01em", use: "Heading of a major block on a page (Performance, My DTFs).", source: "section h2" },
      { role: "Card title", spec: "14px / 600 · --text-primary", use: "Heading inside a card or panel (Managed by, Your Position).", source: ".dtfd-card-title" },
      { role: "Body", spec: "14px / 400 · line-height 1.6 · --text-secondary", use: "Paragraphs, descriptions, dialog copy." },
      { role: "Secondary / helper", spec: "12–13px / 400 · --text-secondary or --text-muted", use: "Captions, helper text under inputs, table sub-lines.", today: "Dialog body is 12px; prefer 13px." },
      { role: "Label (uppercase)", spec: "11px / 500 · Geist Mono · uppercase · letter-spacing .07em · --text-muted", use: "Metric labels, table headers, nav group labels.", source: ".metric span, th, .nav-group-label" },
      { role: "Big number", spec: "24–34px / 500–600 · tabular-nums · letter-spacing −.045em", use: "KPI values (NAV $5.41M), deposit amount input.", source: "Metric" },
      { role: "Table cell", spec: "15px / 400 · line-height 22px · tabular-nums for numbers", use: "Rows in data tables. Numbers right-aligned.", source: ".dtf-table td" },
      { role: "Minimum size", spec: "11px", use: "Smallest text anywhere, including tags, badges and tab-bar labels.", today: "Still below 11px: DTF type tag 9px, Badge 10px, mobile bottom-bar labels 8px, perp trade stats 8–9px, dashboard \"TYPES\" 7px." },
      { role: "Maximum size", spec: "32px (page title) · 34px (display number)", use: "Nothing larger in the dashboard. Marketing pages are separate.", today: "Positions page title uses clamp(34px, 3.4vw, 52px)." },
      { role: "Weights", spec: "400 · 500 · 600 · 700 only", use: "400 body, 500 labels, 600 titles/buttons/nav, 700 rare emphasis.", today: "Badge and some card headings use 650." },
    ],
  },
  {
    id: "buttons",
    title: "Buttons (CTAs)",
    rows: [
      { role: "Primary", spec: ".button.primary · 13px / 600 · height 41px · padding 9px 14px · radius 8px · --accent bg, #0e0e10 text", use: "The one main action of a page, card, pad or dialog (Create DTF, Deposit, Login). Never two in the same area." },
      { role: "Secondary", spec: ".button · same size as primary · --surface-elevated bg · --text-primary text", use: "Every other action next to a primary (Cancel, Share, Export).", today: "Wallet button uses 12px / 500, 40px." },
      { role: "Destructive", spec: ".button.danger · same size · --danger text on transparent; solid --danger only inside a confirm dialog", use: "Remove, Disconnect, Delete draft. Always confirmed in a dialog.", today: "5 variants exist; use .button.danger only." },
      { role: "Small", spec: ".button.small · 12px / 600 · height 34px · padding 6px 11px · gap 6px · icon 15px", use: "Table rows (Trade, Buy/Sell), toolbars, dense headers." },
      { role: "Large", spec: ".button.large · 14px / 600 · height 52px · padding 14px 21px · full width in pads", use: "Submit in deposit / trade / swap pads only." },
      { role: "Order pad (Long/Short)", spec: "height 54px · 13px / 600 · --accent / --danger fill", use: "Perp order ticket only." },
      { role: "With icon", spec: "Icon leading (left) · 16px (15px small) · gap 8px (6px small) · regular weight · inherits text colour", use: "When the icon makes the action faster to recognise: Create (+), Deposit/Withdraw (arrows), Download, Share, Copy." },
      { role: "Without icon", spec: "Text only, same sizes", use: "Dialog answers (Cancel, Confirm, Login), Trade/Buy/Sell in tables, any label that is already clear." },
      { role: "Icon-only", spec: "Square, same height as its group · icon 16–18px · aria-label required · tooltip", use: "Close, Copy, Settings, History. Never for a primary action." },
      { role: "Label text", spec: "Verb first, 1–3 words, sentence case", use: "Create DTF, Deposit, Login to trade. Not Submit/OK/Click here." },
      { role: "States", spec: "hover = --accent-hover (primary) or lighter fill · focus-visible = 2px --accent outline · disabled = opacity .5 + not-allowed + say why · loading = spinner + verb-ing (Depositing…)", use: "All buttons." },
    ],
  },
  {
    id: "navigation",
    title: "Navigation",
    rows: [
      { role: "Sidebar item", spec: "13px / 600 · height 43px · padding 10px 12px · radius 8px · gap 11px · icon 18px · --text-secondary", use: "Desktop left nav. Groups: Invest · Manage · Trade.", source: "workspace.tsx" },
      { role: "Sidebar active", spec: "--accent text + icon on --accent-dim (8%) fill · aria-current=page", use: "Current route only." },
      { role: "Sidebar group label", spec: "11px / 500 Geist Mono uppercase · --text-muted", use: "INVEST, MANAGE, TRADE." },
      { role: "Soon tag", spec: "Badge next to the label; item stays clickable to a Coming soon page", use: "Unreleased routes (Bridge)." },
      { role: "Top bar", spec: "Height 69px (60px ≤760px) · padding 0 35px (18px mobile) · gap 15px", use: "Page name left; network, wallet, notifications, menu right." },
      { role: "Mobile bottom bar", spec: "4 items · icon 19–20px · label 11px · active = --accent", use: "≤760px only; sidebar becomes a drawer.", today: "Labels render at 8px; raise to 11px." },
    ],
  },
  {
    id: "tabs",
    title: "Tabs & segmented controls",
    rows: [
      { role: "Tabs (underline)", spec: ".tabs · 12px / 400 · height 47px · gap 24px · inactive --text-muted · active = --accent text + 2px --accent underline · 1px --border line under the row", use: "Switch views of the same object (Overview / Activity / Settings). role=tab + aria-selected.", today: "Count chip inside a tab is 9px; raise to 11px." },
      { role: "Segmented (pill group)", spec: ".dtf-segment · 12px / 400 · height 34px · padding 0 11px · radius 6px · active = --surface-elevated fill", use: "Filter or sort a list (All / Index / Spot, Trending / Top 24H). aria-pressed." },
      { role: "Rule", spec: "Tabs change what you see; they never perform an action", use: "Max 6 tabs; overflow scrolls on mobile." },
    ],
  },
  {
    id: "status",
    title: "Status & tags",
    rows: [
      { role: "Status badge", spec: "Badge · dot + text · height 24px · padding 6px 8px · radius 4px · 11px / 500 · tinted bg, no outline", use: "Lifecycle and state: Active, Pending, Paused, On target.", today: "Renders 10px / 650." },
      { role: "Tones", spec: "mint = --accent (active, success) · amber = --warning (pending, review) · blue = --purple (info) · neutral = --text-secondary (draft, retired) · danger for failed", use: "Always text + colour, never colour alone." },
      { role: "DTF type tag", spec: ".dtf-type · Geist Mono uppercase · height 20px · radius 999px · Index/Perpetual --accent, Spot --pink", use: "Next to DTF names. Private tag sits right after it.", today: "Text is 9px; raise to 11px." },
      { role: "Preview / Simulated label", spec: "Badge neutral or amber", use: "Any number that isn't live on-chain data." },
    ],
  },
  {
    id: "timeline",
    title: "Timeline / stepper",
    rows: [
      { role: "Container", spec: ".launch-timeline · --surface-elevated · padding 10px · radius 14px", use: "Multi-step progress (DTF launch, deploy steps).", source: "launch-gate.tsx" },
      { role: "Step mark", spec: "26px circle · 12px / 600 number · done = --accent fill + #0e0e10 text · current = --accent ring + --accent text · upcoming = --border ring, --text-muted", use: "One per step; connector line 1px (--accent when done)." },
      { role: "Step text", spec: "Title 14px / 500 (600 when current) · sub-line 12px --text-muted", use: "Title says the step, sub-line says what happens." },
      { role: "Current row", spec: "--accent-dim fill + inset 1px accent ring", use: "Exactly one current step." },
      { role: "Activity feed", spec: "Newest first · time in --text-muted 12px · one line per event", use: "DTF activity, notifications. Not a timeline of steps." },
    ],
  },
  {
    id: "popups",
    title: "Popups, toasts & inputs",
    rows: [
      { role: "Modal", spec: "Modal · width 470px (max 100% − 32px) · padding 26px · radius 12px · --surface · title 22px / 600 · body 13px · buttons 41px", use: "Confirmations only (Remove wallet?, Share DTF?). Title = the question; actions right: Cancel then action.", today: "Has a 1px --border outline; the no-border rule says remove it." },
      { role: "Login popup", spec: "SignInDialog · icon 48px · title 18px / 600 · one line · Cancel + Login (primary)", use: "When a signed-out user tries a gated action (deploy, trade, manage)." },
      { role: "Deploy dialog", spec: "DeployStatus · full screen, replaces the builder · 4-step stepper (wallet, submit, confirm, go live) · Close disabled while in flight", use: "Deploying a DTF. Success shows Live, contract, transaction, network, share link, Manage DTF (primary) + Share. Failed says what happened, whether gas was spent, Try again.", source: "deploy-status.tsx" },
      { role: "Popup rules", spec: "Esc and backdrop close · focus trapped · one primary · no forms longer than 2 fields", use: "Otherwise use a page or a side panel." },
      { role: "Toast", spec: "Width 380px · top-right, 94px from top, 20px from right · padding 12px 14px · radius 10px · title 13px / 600 · body 12px", use: "Result of an action. Success auto-dismisses; errors stay until closed. Stack, newest on top." },
      { role: "Text input", spec: "Height 48px · 14px · padding 12px 14px · radius 8px · --background fill · label above (11px label style)", use: "Forms and settings. Error text under the field in --danger." },
      { role: "Pad input", spec: "Height 54px · amount 24px / 600 tabular-nums · token pill right", use: "Deposit, swap and order pads." },
      { role: "Search / filter input", spec: "Height 40px · 13px · padding 0 14px · radius 8px", use: "Above lists and tables." },
    ],
  },
  {
    id: "tables",
    title: "Tables & metrics",
    rows: [
      { role: "Header cell", spec: "11px / 500 Geist Mono uppercase · padding 12px 16px · --text-muted on --accent-dim", use: "Column names; tooltips via LabelTip." },
      { role: "Body cell", spec: "15px / 400 · padding 18px 16px · numbers right-aligned, tabular-nums", use: "Row action (Trade, Buy/Sell) is the last column, .button.small." },
      { role: "Metric tile", spec: "Label 11px uppercase · value 26px / 500 · change 12px ± with --success/--danger", use: "KPI rows (AUM, NAV, subscribers)." },
    ],
  },
];
