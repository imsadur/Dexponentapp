# Dexponent dashboard design system

For engineers building the dashboard (`/app/*`). Live style guide: **[/design](https://dexponent-fm.vercel.app/design)**. Machine-readable tokens: [`tokens.json`](./tokens.json) (regenerate with `npm run tokens`; a test fails if it drifts from the CSS).

- **Source of truth:** `src/app/globals.css` (tokens + styles), `src/app/layout.tsx` (fonts), `src/components/*` (components), `src/domain/format.ts` (number formatting).
- **History and tech debt:** [CHANGELOG-SUMMARY.md](./CHANGELOG-SUMMARY.md).
- **Stack:** Next.js 16 (App Router, static export), React 19, plain CSS with CSS variables (no Tailwind), Phosphor icons, lightweight-charts.

---

## 1. Principles

1. **Clarity over decoration.** Every element helps someone decide or act. No ornament on data screens.
2. **Surfaces, not strokes.** Cards never get a border. Separate layers by shade: background → surface → elevated.
3. **One primary action per area.** It's the only accent-filled button in that card, pad or dialog.
4. **Honest numbers.** Tabular figures, consistent formats, and a Preview / Simulated / Estimated label on anything that isn't live.
5. **Works everywhere.** 390px to 1920px, dark and light, keyboard and screen reader, Chrome/Safari/Firefox.

---

## 2. Tokens

### Colour (CSS variables, `src/app/globals.css`)

Dark is the default (`:root`); light overrides live in `:root[data-theme="light"]`. Never hard-code hex in components.

| Token | Dark | Light | Use |
|---|---|---|---|
| `--background` | `#0e0e10` | `#f4f8f9` | Page background |
| `--sidebar` | `#111114` | `#fff` | Left navigation |
| `--surface` | `#18181c` | `#fff` | Cards, panels, dialogs |
| `--surface-elevated` | `#202024` | `#edf1eb` | Card in a card, inputs, chips, hovers |
| `--border` | `#34343b` | `#d7dfd6` | Dividers + control outlines only (inputs stand out when empty) |
| `--border-soft` | `#2c2c32` | `#e4e9e2` | Faint table dividers |
| `--text-primary` | `#ffffff` | `#15272d` | Headings, values |
| `--text-secondary` | `#c9c9d1` (~80% white) | `#4b6269` | Body copy |
| `--text-muted` | `#a8a8b2` (~70% white) | `#687e84` | Labels, hints, placeholders |
| `--accent` | `#3dc486` | `#1a7f55` | **Brand.** Primary action, active, links, Long/Buy |
| `--accent-hover` | `#5fd49d` | `#1f9463` | Hover on accent |
| `--accent-dim` | `#3dc48614` | `#1a7f5508` | Accent tint backgrounds |
| `--success` | `#3dc486` | `#287048` | Positive values, success |
| `--warning` | `#d9be82` | `#886317` | Pending, review, caution |
| `--danger` | `#ff5f4f` | `#c71b00` | Errors, negative, Short/Sell, destructive |
| `--purple` | `#b4b9e2` | `#63699e` | Index DTF **logos**; fee rows; info |
| `--pink` | `#f472b6` | (same) | Spot DTF tags + logos |
| `--shadow` | `0 15px 45px #0002` | `0 15px 45px #16352308` | Floating layers only |

**Info** uses `--purple` (e.g. `.badge.blue`). Tints: `color-mix(in srgb, var(--danger) 10%, transparent)` (same pattern for any semantic colour).

### Chart / data-viz

| Role | Value |
|---|---|
| Up / down series, candles | `--success` / `--danger` |
| Axis + labels | `--text-muted`; crosshair text `--text-secondary` |
| Grid | `--border` |
| DTF type tag (`.dtf-type`) | Index `--accent`, Spot `--pink`, Perpetual `--accent` |
| DTF logo (`.dtf-logo`) | Index `--purple`, Spot `--pink`, Perpetual `--accent` (differs from tags; see debt #11) |
| Allocation (in order) | `#f5a524` `#818cf8` `#f472b6` `#5fd0ae` `#61a5fa` `#f97362` (`ALLOCATION_COLORS`, `manage-dtf.tsx`) |

Charts read CSS variables at runtime (`getComputedStyle`) so they follow the theme; canvas fonts use `uiFontFamily()` (`src/components/fonts.ts`).

### Typography

| Variable | Stack | Use |
|---|---|---|
| `--font-ui` | Geist → Inter → system | All UI text |
| `--font-code` | Geist Mono → ui-monospace → SF Mono | Addresses, hashes, tickers, uppercase labels (`.mono`) |
| `--font-brand` | Anuphan | Wordmark only |

Loaded with `next/font` (self-hosted, `display: swap`) in `src/app/layout.tsx`. Never set a literal font name.

| Role | Size | Weight | Notes |
|---|---|---|---|
| Page title `.page-heading h1` | clamp(20px, 2vw, 32px) | 600 | One per page; full spec in §4 |
| Section / card title | 16–20px | 600 | |
| Body | 14px | 400 | line-height 1.6 |
| Secondary | 12–13px | 400 | |
| Label (uppercase) | 11px | 500 | `--font-code`, letter-spacing .07em |
| Nav item | 13px | 600 | |
| Big number | 24–34px | 600 | |

**Numbers always use `font-variant-numeric: tabular-nums`.** Weights: 400 / 500 / 600 / 700 only.

### Scales (conventions; raw px in code, no variables yet)

| Scale | Values |
|---|---|
| Spacing | 2 · 4 · 6 · **8** · 10 · 12 · 16 · **18** · 20 · **24** · 32 |
| Radius | chips 999px · controls 8–10px · inputs 10–12px · cards 16–18px · dialogs 18–20px · avatars 50% |
| Shadow | none on cards · `--shadow` floating · dialog `0 30px 80px #0008` · focus `0 0 0 3px var(--accent-dim)` · selected `0 0 0 2px var(--accent)` |
| Breakpoints (max-width) | 1180 wide · 1050 tablet · **760 mobile** · 520 small |
| z-index | tooltip 40 · menu 50 · side layer 90 · trade settings 240 · notices 280 · **toasts 300** |
| Motion | .15–.2s ease-out (hover/tabs) · .22–.35s `cubic-bezier(.2,.8,.2,1)` (dialogs/toasts) · respect `prefers-reduced-motion` |

---

## 3. Layout

| Part | Rules | Source |
|---|---|---|
| App shell | Sidebar + main column; `Workspace` renders every `/app/*` route | `src/components/workspace.tsx` |
| Sidebar | Groups **Invest · Manage · Trade**; items 13px/600 with 18px icons; active = `--accent` text on tint; "Soon" tag for unreleased | `workspace.tsx` (`investNav`, `manageNav`, `tradeNav`) |
| Top bar | 69px; page title left; network, wallet, notifications, menu right | `workspace.tsx` |
| Page header | `PageHeading` title + optional description + action right | `src/components/ui.tsx` |
| Content | Cards stack with 18px gaps; settings and tables use the full width | `globals.css` |
| Responsive | ≤760px: sidebar → drawer + bottom tab bar (4 items), grids → 1 column, 16px gutters, **no horizontal scroll** | |

---

## 4. UI specs

Measured from the running app (Chrome, 1440px and 390px, 3 Dec 2026). **Rule** = what new work follows. *Today* = where the app still differs (fix when you touch it). Live version with samples: [/design#specs](https://dexponent-fm.vercel.app/design#specs); data in `src/components/design-system/ui-specs.ts`.

**Font size limits: minimum 11px, maximum 32px** (34px only for a display number). Weights 400 / 500 / 600 / 700 only.

### Text

| Element | Rule | Use |
|---|---|---|
| Page title | `clamp(20px, 2vw, 32px)` / 600, lh 1.15, ls −.03em, `--text-primary` | One per page (`PageHeading`). 28.8px at 1440, 32px ≥1600, 20px ≤700 |
| Page subtitle | 16px / 400, lh 1.7, `--text-secondary` (14px ≤700) | One sentence under the title; optional |
| Section title | 19–20px / 600 | Major block (Performance, My DTFs) |
| Card title | 14px / 600 | Heading inside a card (Your Position) |
| Body | 14px / 400, lh 1.6, `--text-secondary` | Paragraphs, dialog copy |
| Helper | 12–13px / 400, `--text-secondary` or `--text-muted` | Captions, helper text |
| Label | 11px / 500, Geist Mono, uppercase, ls .07em, `--text-muted` | Metric labels, table headers, nav group labels |
| Big number | 24–34px / 500–600, tabular-nums | KPIs, pad amounts |
| Table cell | 15px / 400, lh 22px | Numbers right-aligned |

### Buttons (CTAs)

| Type | Rule | Use |
|---|---|---|
| Primary `.button.primary` | 13px / 600, h 41px, pad 9px 14px, radius 8px, `--accent` fill, #0e0e10 text | One per area: Create DTF, Deposit, Login |
| Secondary `.button` | Same size, `--surface-elevated` fill | Cancel, Share, Export (*Today:* wallet button 12px/500, 40px) |
| Destructive `.button.danger` | Same size, `--danger` text; solid only in a confirm dialog | Remove, Disconnect (*Today:* 5 variants) |
| Small `.button.small` | 12px / 600, h 34px, pad 6px 11px, icon 15px, gap 6px | Table rows, toolbars |
| Large `.button.large` | 14px / 600, h 52px, pad 14px 21px, full width | Pad submit (Deposit, Swap) |
| Long / Short | h 54px, `--accent` / `--danger` fill | Perp order ticket only |
| With icon | Icon left, 16px (15px small), gap 8px (6px), Phosphor regular, inherits colour | When it speeds recognition: Create (+), Deposit/Withdraw, Download, Share, Copy |
| Without icon | Text only | Dialog answers (Cancel, Confirm, Login), table actions (Trade, Buy, Sell) |
| Icon-only | Square, row height, icon 16–18px, `aria-label` + tooltip | Close, Copy, Settings, History; never primary |
| Label | Verb first, 1–3 words, sentence case | Not Submit / OK / Click here |
| States | hover `--accent-hover` or lighter fill · focus-visible 2px `--accent` · disabled .5 + say why · loading spinner + "Depositing…" | All buttons |

### Navigation, tabs, status, timeline

| Element | Rule | Use |
|---|---|---|
| Sidebar item | 13px / 600, h 43px, pad 10px 12px, radius 8px, icon 18px, gap 11px, `--text-secondary` | Groups Invest · Manage · Trade |
| Sidebar active | `--accent` text + icon on `--accent-dim`, `aria-current="page"` | Current route |
| Group label | 11px / 500 Geist Mono uppercase, `--text-muted` | INVEST, MANAGE, TRADE |
| Top bar | h 69px (60px ≤760), pad 0 35px (18px mobile) | Page name left; network, wallet, notifications, menu right |
| Mobile bottom bar | 4 items, icon 19–20px, label 11px | ≤760px (*Today:* labels 8px) |
| Tabs `.tabs` | 12px / 400, h 47px, gap 24px, inactive `--text-muted`, active `--accent` + 2px underline | Views of one object; never actions (*Today:* count chip 9px) |
| Segmented `.dtf-segment` | 12px / 400, h 34px, radius 6px, active `--surface-elevated` | Filter / sort a list, `aria-pressed` |
| Status `Badge` | dot + text, h 24px, radius 4px, 11px / 500, tinted fill; mint / amber / blue / neutral | Active, Pending, Info, Draft (*Today:* 10px / 650) |
| DTF type `.dtf-type` | Geist Mono uppercase, h 20px, pill | Index/Perp `--accent`, Spot `--pink` (*Today:* 9px) |
| Timeline `.launch-timeline` | 26px circle per step; done accent fill, current accent ring + tinted row, upcoming grey; title 14px / 500, sub 12px muted | One current step; 1px connector |
| Activity feed | Newest first, one line, time 12px muted | Events, not steps |

### Popups, toasts, inputs, tables

| Element | Rule | Use |
|---|---|---|
| Modal `Modal` | w 470px, pad 26px, radius 12px, title 22px / 600, body 13px, buttons 41px | Confirmations only; Cancel then action, right (*Today:* 1px border, remove) |
| Login popup `SignInDialog` | icon 48px, title 18px / 600, Cancel + Login | Gated actions when signed out |
| Deploy dialog `DeployStatus` | Full screen, replaces the builder; 4-step stepper (wallet → submit → confirm → go live); Close disabled while in flight | Deploying a DTF. Success: Live + contract, tx, network, share link, Manage DTF (primary) + Share. Failed: what happened, gas spent or not, Try again |
| Toast | w 380px, top-right (94px / 20px), pad 12px 14px, radius 10px, title 13px / 600 | Success auto-dismisses; errors stay |
| Text input | h 48px, 14px, pad 12px 14px, radius 8px, label above | Error under field in `--danger` |
| Pad input | h 54px, amount 24px / 600 tabular-nums | Deposit, swap, order pads |
| Search input | h 40px, 13px, pad 0 14px | Above lists |
| Table header | 11px / 500 Geist Mono uppercase, pad 12px 16px, `--accent-dim` | |
| Table cell | 15px, pad 18px 16px | Row action last, `.button.small` |
| Metric | label 11px, value 26px / 500, change 12px ± | KPI rows |

---

## 5. Components

States for all interactive elements: **hover** (lighter fill or `--accent-hover`), **focus-visible** (2px `--accent` outline), **active/selected** (tint + ring), **disabled** (opacity ~.5, `cursor: not-allowed`, and say why).

| Component | Variants | Do | Don't | Source |
|---|---|---|---|---|
| Button | `.button` (secondary), `.primary`, `.danger`, `.small`, `.large`, `.full`, `.text-link` | One primary per area; icon + label; trading pads 54px tall | Add new danger classes (see debt #6) | `globals.css` `.button` |
| Input / field | `.field` > label + `.input-wrap`; `.ws-affix` with unit | Label above; inline error under field in `--danger`; `inputMode="decimal"` for amounts | Number spinners, placeholder-only labels | `globals.css`, `wizard-steps.tsx` |
| Select | native `<select>` styled; pill selects with an overlaid transparent `<select>` (token / network pickers) | Keep native for a11y | Custom JS listboxes | `swap-pages.tsx` `TokenSelect` |
| Segmented / tabs | `.tabs` (underline), `.dtf-segment` (pill group) | `role="tab"` + `aria-selected`; or `aria-pressed` for toggles | Use tabs to trigger actions | `globals.css` |
| Card / panel | `.panel`, section cards | `--surface`, radius 16–18px, padding 20–24px, **no border** | Borders, shadows on cards | `globals.css` `.panel` |
| KPI / stat tile | `Metric` (label, value, change, caption, tone) | Label 11px uppercase; value tabular; ± colour via `tone` | Colour without ± sign | `ui.tsx` `Metric` |
| Table | `.dtf-table`, `.dtfw-table`, `.team-table` | Headers 11px uppercase; numbers right-aligned; actions in the last column; scroll inside the card on mobile | Truncate numbers | `dtf-strategies.tsx`, `manage-dtf.tsx` |
| Sorting / paging | Segmented sort (Trending / Top 24H); "Showing X of Y · View all" | Keep sort above the table | Sort only by clicking headers (not supported) | `dtf-strategies.tsx` |
| Row states | hover tint, clickable row → detail, selected/position row | Whole row clickable with a real link inside | | |
| DTF card | `DtfCard` (`.dtf-card`, `.held` when the wallet holds it) | Return + target APR, TVL/LPs/Age; "My position" line when held | Make APY the only metric | `dtf-strategies.tsx` |
| My Position card | `MyPositionCard` (`.dtf-yours-card`, green) | Top of Explore only when the wallet holds DTFs; links to Positions | Show it with zero positions | `dtf-strategies.tsx` |
| Deposit pad | `TradeCard` (Deposit / Withdraw), `PositionCard` (Your Position) | Balance line, MAX/50%, terms line under the CTA | Hide fees or lock-ups | `dtf-detail.tsx` |
| Perp order pad | `.order-ticket` inside `TradingDashboard` | Long/Short always visible; size + % slider; 54px inputs | Order review modal (replaced by toasts) | `workspace.tsx` |
| Swap widget | `WalletSwap` (Uniswap v3) | Wallet signature always required; show "estimated" on receive | Fake fills | `wallet-swap.tsx` |
| Chart | `TradingViewPerformanceChart`, `DtfChart`, `PerpTradingChart` | Theme from tokens; label simulated data | Hard-coded colours | `src/components/*chart*.tsx` |
| Badge / pill | `Badge` tones `neutral`, `mint`, `amber`, `blue`; `.dtf-type`; `PrivateTag` | Tinted bg, no outline; pair colour with text | Colour-only status | `ui.tsx`, `private-share.tsx` |
| Modal | `Modal` (title, close, Esc, backdrop click); `.signin-dialog` popup | Title = action; Cancel left, action right | Modals for simple confirmations in flow | `ui.tsx` `Modal`, `sign-in-dialog.tsx` |
| Drawer | `.side-layer` (help), `.trade-settings-layer` | Right side, focus trapped | | `support-center.tsx`, `workspace.tsx` |
| Toast | `app.notify()` notices, `app.orderToast` lifecycle, `app.toast()` message | All stack **top-right** under the top bar; errors stay until dismissed | Bottom/centre placement | `provider.tsx` |
| Tooltip | `Tip`, `LabelTip`, `InfoTip` | One short line; anchor inward near edges | Hide required info in tooltips | `ui.tsx` |
| Dropdown menu | Account menu, `ShareMenu` | `role="menu"`; Esc + outside click close | | `workspace.tsx`, `dtf-detail.tsx` |
| Empty | `EmptyPanel`, `EmptyState`, `ManagerNudge` | Centred: icon, title, one line, one action | Timelines, multiple suggestion cards | `sign-in-gate.tsx`, `ui.tsx` |
| Loading | `Shimmer`, `PageSkeleton` (dashboard, table, cards, detail, form, trade, swap), `BrandLoader` | Skeleton shaped like the page | Spinners for page loads | `loaders.tsx` |
| Error | `StatusPage` (error, load-failed, offline, not-found), `NotFoundView` | Art + title + one line + one CTA | Several CTAs, receipts, timelines | `loaders.tsx`, `status-art.tsx`, `not-found-view.tsx` |

Preview any page state with `?preview=loading|brand|not-found|load-failed|error|offline`.

**Branding.** Current logo: **2.1**. Each logo version keeps its full file set in `public/brand/dexpo_logo_<version>/` under the same names: `dex-logo.svg` (primary, gradient #098C60 → #42FBA6, slow shimmer), `dex-icon-white.svg` (on green or photos), `dexponent-mark.svg` (static gradient mark; favicon, small sizes), `logo-mark.svg` (cropped to the mark; auth panel). App icon: `dex-app-icon.svg` + PNG 1024/512/192/180 (mark at 62% on `--background` #0E0E10, full-bleed square; the platform masks the corners). Code never hard-codes these paths: use `BRAND` from `src/brand.ts`; the inline brand loader reads `MARK` from the same file. `LOGO_VERSION` in `src/brand.ts` switches every logo at once (`"2.0"` = previous mark, kept for revert); dexponent.com uses the same switch in `web-v3/src/lib/brand.ts`. New logos get a new folder (`dexpo_logo_2.2`, ...). Wordmark = mark + "Dexponent" in Anuphan (`Brand` in `ui.tsx`). Minimum 16px; clear space = half the mark height; never recolour, stretch or add effects. The gradient is for the mark only; UI uses flat `--accent`.

All of the above render live on `/design` (Branding and Components). Product widgets there run sandboxed (`AppSandbox` in `provider.tsx`, local portfolio state): demo deposits and orders are never saved.

---

## 6. Data display

Use `src/domain/format.ts`. Never format by hand.

| Function | Example |
|---|---|
| `formatUsd(1234.5)` | `$1,234.50` |
| `formatUsdCompact(2840000)` | `$2.84M` |
| `formatSignedUsd(-184200, true)` | `−$184.2K` |
| `formatPct(14.8)` / `formatSignedPct(2.84)` | `14.80%` / `+2.84%` |
| `formatCount(1842)` | `1,842` |
| `formatDate(…)` | `24 Sep 2026` |
| `toneOf(value)` | `"positive"` / `"negative"` / `undefined` (dead zone ±0.005) |
| `MISSING` | `—` for any missing value |

- Positive `--success` with `+`; negative `--danger` with `−`. Zero stays neutral.
- Never show `NaN`, `undefined`, `null`, or a fake `0`.
- Truncate **names** with an ellipsis; never truncate **numbers**. Use a compact format or wrap instead.
- Addresses: `0x7a3F…8C9d` (6 + 4) in `--font-code`.
- Label non-live data **Preview**, **Simulated** or **Estimated**.

---

## 7. Accessibility

- Contrast: body text ≥ 4.5:1 on its surface; icons and large text ≥ 3:1. On dark `--surface`: primary 17.7, secondary 6.9, accent 8.0, danger 5.9, warning 9.8 (pass). **`--text-muted` is 3.66:1**: use it only for large text, icons or non-essential hints, not small body text (debt #12). Live table on [/design#a11y](https://dexponent-fm.vercel.app/design#a11y).
- Focus: every interactive element shows `outline: 2px solid var(--accent)` on `:focus-visible`.
- Keyboard: all actions reachable by Tab; dialogs trap focus and close on Esc; tabs use arrow-friendly native buttons.
- Semantics: real `button` / `a` / `label` / `table`; icon-only buttons get `aria-label`; loaders use `role="status"`.
- Never use colour alone: pair it with an icon, a sign (±) or a word.
- Motion: `prefers-reduced-motion: reduce` stops or slows decorative animation.

---

## 8. Adding a component or token

**New token**
1. Add the variable to `:root` **and** `:root[data-theme="light"]` in `globals.css`.
2. Add its role to `COLOR_ROLES` in `scripts/build-design-tokens.mjs`.
3. Run `npm run tokens` and commit `tokens.json` (`npm test` fails otherwise).
4. It appears on `/design` automatically.

**New component**
1. Check `ui.tsx`, `sign-in-gate.tsx` and `loaders.tsx` first. Extend before adding.
2. Use tokens only (no hex), no card borders, tabular numbers, and the spacing scale.
3. Cover hover / focus-visible / disabled, plus empty / loading / error states.
4. Test at 390px and 1440px, in dark and light mode.
5. Add a live example to `src/components/design-system/design-system-page.tsx`. If it changes a size, update `ui-specs.ts` and §4.
