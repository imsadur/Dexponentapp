# Dexponent design guidelines

The rules every Dexponent screen follows. Read this before building or changing UI, and check your work against the [review checklist](#review-checklist) before opening a pull request.

- **Source of truth for values:** `src/app/globals.css` (`:root` for dark, `:root[data-theme="light"]` for light).
- **Product rules** (what to build, data honesty, security): `AGENTS.md`.
- If a rule here and the code disagree, the code is wrong. Fix it or raise it.

---

## 1. Principles

1. **Clarity over decoration.** A manager or LP should understand a screen in seconds. Remove anything that doesn't help them decide or act.
2. **One primary action per area.** It's the only accent-filled button in that card, pad or dialog.
3. **Honest data.** Label anything that isn't live as Preview, Simulated or Estimated. Never fake a transaction success.
4. **Dense, not cramped.** Financial screens show a lot; use alignment, spacing and contrast to keep it scannable.
5. **Consistent everywhere.** Reuse existing components and tokens. Don't invent a new style for one screen.

---

## 2. Colour

Always use CSS variables. Never hard-code hex values in components (charts that draw on canvas read them with `getComputedStyle`).

| Token | Dark | Light | Use for |
|---|---|---|---|
| `--background` | `#0E0E10` | `#F4F8F9` | Page background |
| `--sidebar` | `#111114` | `#FFFFFF` | Left navigation |
| `--surface` | `#18181C` | `#FFFFFF` | Cards, panels, dialogs |
| `--surface-elevated` | `#202024` | `#EDF1EB` | Card inside a card, inputs, chips, hover fills |
| `--border` | `#34343B` | `#D7DFD6` | Divider lines and form-control outlines only |
| `--text-primary` | `#FFFFFF` | `#15272D` | Headings, values, button text |
| `--text-secondary` | `#C9C9D1` (~80% white) | `#4B6269` | Body copy |
| `--text-muted` | `#A8A8B2` (~70% white) | `#687E84` | Labels, hints, captions, placeholders |
| `--accent` | `#3DC486` | `#1A7F55` | Primary actions, active states, links, positive values, Long/Buy |
| `--accent-hover` | `#5FD49D` | `#1F9463` | Hover on accent elements |
| `--accent-dim` | accent 8% | accent 3% | Tinted backgrounds: selected chips, success notes, active badges |
| `--danger` | `#FF5F4F` | `#C71B00` | Errors, negative values, Short/Sell, destructive actions |
| `--warning` | `#D9BE82` | `#886317` | Pending, under review, cautions |

**Do**
- Use green only for positive / go and red only for negative / stop.
- Tint status boxes: `color-mix(in srgb, var(--danger) 10%, transparent)` (same for warning and accent).
- Pair colour with an icon, sign (+/−) or word so meaning never depends on colour alone.

**Don't**
- Add new brand colours (no purples, pinks, blues as accents).
- Use gradients except a faint accent glow on hero and banner cards.
- Colour a whole label to show status. Colour the icon; keep the word neutral.

---

## 3. Typography

**Geist is the only product font.** Inter is the fallback if Geist can't load, then the system UI font.

| Variable | Stack | Use for |
|---|---|---|
| `--font-ui` | Geist → Inter → system-ui | All UI text: headings, body, buttons, numbers |
| `--font-code` | Geist Mono → ui-monospace → SF Mono → Consolas | Wallet addresses, hashes, tickers, small uppercase labels (class `.mono`) |
| `--font-brand` | Anuphan | The Dexponent wordmark logo only |

Fonts are loaded in `src/app/layout.tsx` with `next/font` (self-hosted, `display: swap`). Never link fonts from a CDN and never set `font-family` to a literal name. Use the variables.

| Role | Size | Weight | Notes |
|---|---|---|---|
| Page title (`.page-heading h1`) | 32px desktop / 20px mobile | 600 | One per page, no subtitle below it |
| Card / section title | 16–20px | 600 | |
| Body | 14px | 400 | Line height 1.5–1.6 |
| Secondary / help | 12–13px | 400 | `--text-secondary` or `--text-muted` |
| Uppercase label | 11px | 600 | Letter-spacing .06em, `--text-muted` |
| Big numbers (stats, amounts) | 24–34px | 600 | `tabular-nums` |

- All numbers use `font-variant-numeric: tabular-nums`.
- Sentence case for headings and buttons ("Add member", not "Add Member").
- Don't use weights below 400 or above 700.

---

## 4. Surfaces and cards

**No border strokes on cards.** Cards, panels, stat tiles, list and table containers, empty states, banners and option tiles have no `border` (solid or dashed).

- Separate layers by surface contrast: `--background` → `--surface` → `--surface-elevated`.
- Selected tile: tint plus ring `box-shadow: 0 0 0 2px var(--accent)`. Never a border.
- Divider lines between rows inside a card are fine (`1px solid var(--border)`).
- Inputs, selects and secondary buttons keep their outline.

**Radius:** cards and dialogs 16–18px · inputs and buttons 8–12px · chips, pills and badges 999px.

**Shadow:** only for floating layers (dialogs, menus, toasts, tooltips). Cards on the page don't need a shadow.

---

## 5. Spacing and layout

- **Scale:** 4, 6, 8, 10, 12, 16, 18, 24, 32px. Don't use values outside it.
- **Card padding:** 20–24px (18px on phones). **Gap between cards:** 18px.
- **Inside a form:** 8px between stacked inputs; label 6px above its input; 16px between groups.
- **Page width:** content fills the main area; settings tabs use the full width.
- **Breakpoints:** ≤ 760px is mobile (stack to one column, 16px side gutters); ≤ 1050px is tablet.
- **Never** allow horizontal scrolling at any width. Long values truncate with an ellipsis or wrap.

---

## 6. Components

Reuse what exists before building new: `Modal`, `Tip`, `LabelTip`, `Badge`, `AssetIcon`, `NetworkIcon`, `EmptyPanel`, `PageHeading`, `SignInGate` (`src/components/ui.tsx`, `sign-in-gate.tsx`).

### Buttons
| Type | Look | When |
|---|---|---|
| Primary | `--accent` fill, dark text | The one main action in an area |
| Secondary | `--surface-elevated` fill, outline | Other actions |
| Destructive | `--danger` text, or fill in a confirm dialog | Remove, revoke, sign out |
| Text link | `--accent` text | Inline actions ("Add company", "View all") |

- Height 36px (small 30px); trading pads 54px.
- Disabled buttons explain why (button label or tooltip: "Enter an amount", "Set targets first").
- Icon + label where it helps; icon-only buttons need `aria-label`.

### Inputs
- Order, swap and deposit pads: **54px tall**, value right-aligned, unit/token on the right.
- Settings forms: 44px tall, label above.
- Validate inline with a short message under the field in `--danger`. Don't use alerts.
- Use `inputMode="decimal"` for amounts; no number spinners.

### Icons
- **Phosphor** (`@phosphor-icons/react`) only. Regular weight; `fill` only for status icons.
- 14–16px inline, 18–20px in buttons and nav. Keep sizes consistent within a group.
- Don't replace token or network logos with generic icons.

### Tooltips
- One short line where possible ("Margin free to trade on Hyperliquid").
- Must stay inside the viewport and its container: anchor left or right near edges.
- Never hide information a user needs to act. Tooltips are for definitions.

### Toasts
- All toasts stack **top-right, just below the top bar** (78px from top on desktop, 66px on mobile, 20px from the right).
- Success toasts auto-dismiss (about 7s); errors stay until dismissed.
- Trading and swaps use the order toast ("Swap complete · Swapped 10 USDC for 0.0026 ETH").

### Dialogs
- Title states the action ("Remove Wallet 1?"). Body says the consequence. Buttons: Cancel (left), action (right).
- Destructive dialogs use a red action button and say what is and isn't affected.

### Badges and status
- Tinted background, no outline.
- Account status under the name: **Guest**, or **Manager** with an icon (clock = under review, cross = rejected, seal = verified).

### Tables and lists
- Header row: 11px uppercase, `--text-muted`. Numbers right-aligned, `tabular-nums`.
- Row actions on the right (Trade, Buy/Sell, Edit, Remove).
- On mobile, tables either scroll inside their container or collapse to stacked rows.

### Trading screens
- Green = Long/Buy, red = Short/Sell, always.
- Order pad: balance (wallet icon) and position (briefcase icon) on one line; primary Long/Short buttons above the details.
- Show estimates as estimates ("Est.", "≈"); show fees, slippage and minimum received before submit.

---

## 7. States

Every screen and async action needs all of these:

| State | Pattern |
|---|---|
| Loading | Shimmer skeleton shaped like the content (`PageSkeleton`), not a spinner |
| Empty | Centered: icon, one-line title, one sentence, one action |
| Error | What happened, why, what to do next, plus Retry where possible |
| Success | Toast; the UI updates in place |
| Disabled | Explain why |

- Missing values show `—`. Never `NaN`, `undefined`, `null` or a fake `0`.
- Long operations show progress steps (Confirm in wallet → Pending → Confirmed / Failed).

---

## 8. Content

- Plain, short, active sentences. Say what the user can do.
- Product words: **DTF** (not "strategy object"), **Deposit** (not "invest"), **Manager**, **LP**.
- Label data honestly: **Preview**, **Simulated**, **Estimated**, **Historical**, **Actual**.
- Never ask for, or mention storing, seed phrases or private keys.
- Numbers: `$1.28M` for large values, `3,826.40` with separators, signed changes `+2.84%` / `−0.21%`.

---

## 9. Accessibility

- Visible focus ring on every interactive element (`outline: 2px solid var(--accent)`).
- Text contrast at least 4.5:1 against its surface (3:1 for large text and icons).
- Semantic HTML: real `button`, `a`, `label`, `table`. Icon-only controls get `aria-label`.
- Keyboard: everything reachable with Tab; dialogs trap focus and close on Escape.
- Respect `prefers-reduced-motion` for non-essential animation.

---

## 10. Motion

- 150–250ms ease-out for hovers, tabs and toggles; 300–350ms for panels and dialogs.
- Animate opacity and transform only. Don't animate layout properties.
- No looping or decorative motion on data screens.

---

## 11. Browser support

The dashboard must work in the current and previous major versions of:

| Browser | Engine |
|---|---|
| Chrome, Edge, Brave, Arc | Chromium |
| Safari (macOS and iOS) | WebKit |
| Firefox | Gecko |
| Chrome / Samsung Internet on Android | Chromium |

- Test new screens in at least Chrome, Safari (or WebKit) and Firefox, desktop and phone widths.
- Modern CSS used here (`color-mix`, `:has`, `dvh`, `<dialog>`) is supported in all of the above. Don't add features newer than these without a fallback.
- Fonts are self-hosted, so they load in every browser. If Geist fails, Inter takes over automatically.

---

## Review checklist

Before opening a pull request, confirm:

- [ ] Only CSS variables for colour; no new colours
- [ ] Fonts via `--font-ui` / `--font-code`; no literal font names
- [ ] No border on any card, panel, tile or container
- [ ] One primary (accent) button per area
- [ ] Spacing from the scale; inputs 54px in trading pads
- [ ] Phosphor icons; icon-only controls have `aria-label`
- [ ] Loading, empty, error and success states exist
- [ ] Non-live data labelled Preview / Simulated / Estimated
- [ ] No `NaN`, `undefined` or fake `0` anywhere
- [ ] No horizontal scroll at 390px; layout works at 1440px
- [ ] Checked in Chrome, Safari/WebKit and Firefox
- [ ] Toasts appear top-right below the top bar
