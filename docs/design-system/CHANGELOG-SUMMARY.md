# Dashboard design changelog

What changed in the **dashboard** (`/app/*`) and why, from 59 commits (6 Sep – 2 Dec 2026) and the review feedback behind them. The marketing site, `/landingv3` and the `/dbv3` prototype are out of scope.

Values here are from the code (`src/app/globals.css`, `src/app/layout.tsx`, components). See [DESIGN-SYSTEM.md](./DESIGN-SYSTEM.md) for the rules that came out of these changes.

---

## Timeline (feedback → change)

| When | Feedback | Change |
|---|---|---|
| Sep 6–13 | Need a Farm/DTF workspace that feels institutional, not "crypto dashboard" | First app shell: sidebar, top bar, Inter, charcoal surfaces, mint accent; schema-driven create flow |
| Sep 11–13 | Perp DTFs need a real trading view | Perpetual trading workspace: chart, order book, order ticket |
| Sep 15–24 | Try a v3 direction | `/dbv3` prototype (Outfit, lavender accent). **Superseded**, see Reversed |
| Sep 28 | Order review modal slows trading | Replaced with lifecycle **order toasts** (sending → filled/rejected) |
| Sep 28–29 | Order entry too loose; sizing unclear | Synchronized size input + % slider, unit switch, persistent Long/Short buttons, 8+8 order-book levels |
| Nov 13–23 | Product needs brand and onboarding | Dexponent branding, passwordless login, help center, theme menu (dark/light/system) |
| Nov 24–27 | DTF pages cluttered | Minimal deposit pad, target-pace chart, "readable red" (`--danger` #ff5f4f, 5.9:1 on surface) |
| Nov 27–28 | Manager views should follow the wallet | Wallet-based ownership, empty states, renames (Farm → DTF) |
| Nov 29 | Cards feel heavy | **Borderless trading cards** (first no-border pass) |
| Nov 30 | Create flow too long; templates step unused | Skip template step; Details trimmed; allocation sliders |
| Nov 30 | Need full page states | Shimmer skeletons per layout, logo loader, 404, error, unable-to-load, offline (+ `?preview=` chips) |
| Nov 30 | Manage DTF page restructure | LP-style header, Yield stat, TVL 24h change, pairs table, Activity panel |
| Nov 30 | Empty states busy | Centred empty states, no timelines/suggestion cards |
| Dec 1 | Nav order wrong | Sidebar groups **Invest · Manage · Trade**; Analytics hidden; Bridge "Soon" tag |
| Dec 1 | Page titles too big | Page titles halved: 57.6px → 32px desktop, 20px mobile |
| Dec 1 | Settings need real flows | Wallet, Team, Profile, Security tabs (full width) |
| Dec 1 | "Don't use border stroke on cards" (repeated) | **All cards borderless**; rule written into DESIGN.md |
| Dec 1 | Perp chart crowds positions | Chart + order book 600 → 420px, then +15% → **483px** |
| Dec 1 | Order pad spacing | Balance/position on one line with tooltips; all pad inputs **54px**; 8px gaps |
| Dec 1 | Toasts appear mid-screen | All toasts in one stack **top-right**, below the top bar |
| Dec 1 | Font | **Geist** for UI, **Geist Mono** for data labels; Inter fallback |
| Dec 2 | Error pages noisy | One illustration + title + one line + one CTA; faint **hex lattice** background |
| Dec 2 | Small labels hard to read on big monitors | Uppercase labels 8–10px/400 → **11px/500**, brighter grey |
| Dec 2 | Sidebar items too light | Nav items 500 → **600** |
| Dec 2 | Private DTFs | Private tag next to type tag; email-based sharing; private gate |
| Dec 2 | Signed-out users could act | "You need to log in" popup (Login / Cancel) for create, trade, manage |
| Dec 2 | Loader | dexponent.com brand loader (glow, orbits, liquid fill), slightly smaller |

## Improvements by area

- **Layout:** fixed sidebar (Invest / Manage / Trade), top bar with network + wallet + notifications, full-width settings, left-aligned banners with actions right.
- **Spacing:** order pad and forms on an 8px rhythm; cards 18px apart; card padding 20–24px.
- **Colour:** single brand green (`--accent`); readable red (`--danger`); category colours for DTF types; no card borders (surface contrast instead).
- **Typography:** Geist/Geist Mono; tabular numbers everywhere; page titles 32px; labels 11px/500; nav 600.
- **Charts:** lightweight-charts themed from CSS variables at runtime; up/down = `--success`/`--danger`; allocation palette of 6 colours.
- **Tables:** uppercase 11px headers; numbers right-aligned; row actions on the right (Trade, Buy/Sell).
- **Responsiveness:** every screen checked at 390px with no horizontal scroll; tables scroll inside their card; grids stack under 760px.
- **Accessibility:** focus rings, `aria-label` on icon buttons, `role=status` on loaders, reduced-motion fallbacks, non-colour cues (icons, ±).
- **Dark mode:** dark default; light theme via `:root[data-theme="light"]`; brand loader and error art adapt.
- **UI performance:** shimmer skeletons shaped like each page; charts dispose cleanly (fixed a post-unmount chart error, Dec 2).

## Reversed or abandoned

| Decision | Outcome | Why |
|---|---|---|
| v3 dashboard (`/dbv3`, Outfit, lavender `#818CF8`) | Not used | `/app` direction (green, Inter → Geist) chosen |
| Order review modal | Replaced by toasts | Faster trading, fewer clicks |
| Template step in Create DTF; "Explore templates" CTAs | Removed | Users went straight to configuring |
| Anti-phishing code, Wallet safety, Security activity (Security tab) | Removed | Out of scope until a backend exists |
| Theme switch in Settings → General | Removed | Already in the top-right menu |
| "Log in to manage your DTF" bar | Removed | The header CTA ("Login to trade") is enough |
| Full sign-in form inside a dialog | Replaced by a Login / Cancel popup | Simpler |
| Coffee-spill error art; block-grid background | Replaced by cracked block; hex lattice | Clearer, more on-brand |
| Error-state chips always visible on Explore | Collapsed behind an "Error pages" link | Less noise |
| Analytics in the nav | Hidden (route still exists) | Not ready |
| Perp chart 420px | Raised to 483px | Too small |
| Bordered cards | Borderless everywhere | Repeated feedback |

## Known inconsistencies and tech debt

1. **One 9,969-line `globals.css`** with many later overrides (30 `!important`). New rules are appended at the end, so the last rule wins. Prefer editing the original rule.
2. **Only colours and fonts are tokens.** Spacing, radius, type size, z-index and breakpoints are raw px. In use: about 20 gaps, 15 radii, 25 font sizes, 23 z-indexes and 20 breakpoints. Target scales are in DESIGN-SYSTEM.md.
3. **DESIGN.md mismatch:** it says "no purples or pinks", but the code uses `--purple` (Index logos, fees, info) and `--pink` (Spot) as category colours, and the allocation palette includes indigo `#818cf8` and pink `#f472b6`. Code wins. Update DESIGN.md.
4. **Allocation palette is hard-coded** in `manage-dtf.tsx` (`ALLOCATION_COLORS`), not a CSS variable.
5. **`--success` equals `--accent`** in dark mode. Fine today, but they diverge in light mode (`#287048` vs `#1a7f55`).
6. **The destructive button is defined five times:** `.button.danger`, `.ghost-danger`, `.wset-danger-solid`, `.team-danger-solid`, `.sec-danger`. Consolidate to `.button.danger`.
7. **`.notice` is used both for the inline `<Notice>` component and for toast notices.** The toast styles override the component styles. Rename one.
8. **Non-standard weights** (650, 550, 520) remain in about 18 rules. Standardise to 400/500/600/700.
9. **Some older panels still have borders** (e.g. `.farm-detail-hero`, legacy v1 pages). The no-border rule applies; fix when touched.
10. **Legacy routes still ship:** v1 nav (`legacyNav`), `/dbv3`, `/landingv3`, `/preview/*`. They aren't part of the dashboard design system.
11. **DTF type colours are inconsistent:** type tags use `--accent` for Index (`.dtf-type.index`), but DTF logos use `--purple` (`.dtf-logo.index`). Pick one.
12. ~~**`--text-muted` contrast is 3.66:1** on dark `--surface`.~~ **Fixed in v1.0.0:** lightened to `#a8a8b2` (7.51:1), see "Brighter dark-theme text" below.
13. **Text below the 11px minimum** (measured 3 Dec): `.dtf-type` 9px, `Badge` 10px, `.tabs` count chip 9px, mobile bottom-bar labels 8px, perp trade stats 8–9px, dashboard "TYPES" 7px.
14. **Modal has a 1px border** (`.modal`), against the no-border rule. **Positions page title** goes to 52px (max is 32px). **Wallet button** is 12px/500, 40px instead of the secondary button spec.
15. **Preview-only data:** security secrets, teams, profiles and private-DTF invites live in localStorage. They need a backend before production.

## Brighter dark-theme text (v1.0.0, 16 Dec 2026)

**Feedback:** inactive text and empty inputs were hard to read in the dark theme. Make them brighter, about 70–80% white, not pure white.

Dark theme only. White headings and values (`--text-primary`, `#ffffff`) and the whole light theme are unchanged.

| Token | Previous | New | Contrast on `--surface` `#18181c` | Used for |
|---|---|---|---|---|
| `--text-secondary` | `#a1a1aa` | `#c9c9d1` (~80% white) | 6.91 → 10.76:1 | Body copy, descriptions |
| `--text-muted` | `#71717a` | `#a8a8b2` (~70% white) | 3.66 → 7.51:1 (now passes AA) | Labels, hints, captions, placeholders |
| `--border` | `#27272a` | `#34343b` | 1.19 → 1.43:1 | Dividers, input and select outlines |
| `--border-soft` | `#202024` | `#2c2c32` | 1.09 → 1.28:1 | Faint table dividers |

Components use the variables, so no component changes are needed. Canvas charts read them at runtime (fallbacks in `dtf-chart.tsx` updated to match).

