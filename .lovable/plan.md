
This is a large bundle. To ship it cleanly without breaking existing localStorage data, I'll group the work into 7 focused phases. Everything stays local (localStorage) — no backend wiring.

## Phase 1 — Foundation: theme, scrollbar, favicon, transitions

- `src/styles.css`: add `html,body { scrollbar-width: none } ::-webkit-scrollbar { display: none }`, refine `--primary` to neon `#00ff66` mapped via oklch, add `.page-fade` keyframes (fade-in + 6px slide-up, 220ms).
- `src/routes/__root.tsx`: replace favicon `<link rel="icon">` to a custom inline SVG logo (small neon shield mark). Wrap `<Outlet/>` so each route mount triggers `.page-fade`.
- Add `AnimatePresence`-free CSS-only transition via `key={pathname}` on a wrapper div.

## Phase 2 — Auth (localStorage only, no Supabase)

- `src/lib/auth.ts`: types `User { id, fullName, email, passwordHash }`, helpers `register/login/logout/getCurrentUser`, persisted under `ts-auth-v1` and `ts-session-v1`. Hash with simple SHA-256 via `crypto.subtle` (good enough for local-only — note in comment).
- `src/routes/auth.tsx`: single page with sliding toggle between Sign Up / Login. Deep black bg, neon-green focus rings, framer-style CSS fade/slide-up on mount. "Lifetime Free Access" glowing badge.
- `src/routes/__root.tsx`: gate — if no session and path !== `/auth`, redirect to `/auth`; else render layout.
- Per-user data scoping: prefix all existing localStorage keys with `u:<userId>:` via a thin wrapper in `src/lib/storage.ts`. Update `trades.ts`, `backtests.ts`, `stats.ts`, `tilt.ts` to use it. Existing single-user data migrates into the first registered user on first load.

## Phase 3 — Multi-account system

- `src/lib/accounts.ts`: `Account { id, name, balance, type: 'Live'|'Funded'|'Evaluation'|'Demo', icon }`, CRUD + `activeAccountId`. Scoped per user.
- Trades gain optional `accountId`; dashboard filters by active account; "All Accounts" shows consolidated.
- `src/components/AccountSwitcher.tsx`: dropdown in top header showing active name + balance + type badge; list of accounts with active indicator line, balance, type pill (neon-green Live/Funded, amber Evaluation, gray Demo); "+ Create New Account" opens a dialog with Name / Initial Balance / Type.

## Phase 4 — Sidebar restructure + Discord fix + Welcome header

- `src/components/AppSidebar.tsx`: even `space-y-6` between icons, active state = 2px left neon-green bar + soft `bg-primary/8`. Bottom Discord button: properly inset (`p-4 mb-2`), use real Discord SVG glyph (clean path, not lucide MessageSquare), `href="https://discord.gg/3YEssphnj"` opening in new tab. "Lifetime Free Access" badge above Discord.
- Remove `risk` route from sidebar… wait — the user later asks for "Risk Alert in Risk Desk", so KEEP Risk Desk. (Earlier removal request was overridden by later requests that reference Risk Desk.)
- Add new sidebar entries: `Log Trade`, `Accounts`, `Goals`.
- Dashboard top: greeting `Welcome back, <FullName>. Maintain strict discipline today.` — name in neon-green with subtle text-shadow glow.

## Phase 5 — Dedicated Log Trade page + Sessions/Confluences + Premium outcome icons + date picker

- Move `<AddTradeForm/>` off `src/routes/index.tsx` into new `src/routes/log.tsx`.
- `src/components/journal/OutcomeBadge.tsx`: shared circular neon badge — Win (green ✓), Loss (red ✕), BE (orange –) with `box-shadow` glow. Used in form selector, trades table, calendar, insights.
- `AddTradeForm`: session selector already exists; add confluence checklist tags `Order Block, FVG, Liquidity Sweep, Tape Reading, BOS, CHoCH` (multi-select pills). Persist as `confluences: string[]` on Trade.
- Replace native `datetime-local`/`date` inputs with a custom popover using shadcn `Calendar` + `Popover`. Style: deep `#0B0B0F` bg, sharp corners, neon-green selected day.

## Phase 6 — Advanced analytics

- Extend `src/lib/performance.ts`:
  - `avgHoldTime(trades, status)` — diff `entryTime`/`exitTime` (same-day), returns minutes; format `Xh Ym`.
  - `weekdayBreakdown(trades)` — Mon–Fri buckets with netPnL + winRate.
  - `rrRealizationScore(trades)` — `sum(actual win $) / sum(planned R × wins risk)` × 100, capped 0–200%.
- Dashboard new section "Institutional Analytics":
  - 2 metric cards: Avg Win Hold / Avg Loss Hold.
  - Weekday bar chart (Recharts `BarChart`) — bars colored green/red by netPnL sign, secondary line for winRate.
  - Two glowing side badges: Best Day (neon-green) / Worst Day (crimson) derived from weekday data.
  - RR Realization Score card.
- `src/routes/insights.tsx`: append a section parsing the new weekday + RR data into plain-English coaching lines.

## Phase 7 — Group P&L card, Trading Goals, Calendar P&L cells, Risk alert, Radar text fix

- `src/components/dashboard/GroupPnLCard.tsx`: top-of-dashboard "ASTRADES — Copy Trading Group" card matching reference image. Left: group name, masked balance toggle, today's group P&L huge neon-green w/ arrow. Right: list of accounts w/ today's P&L. Header controls: Detailed View, Show/Hide Balance, Show Username (toggle local UI state).
- `src/lib/goals.ts` + `src/components/dashboard/TradingGoalsCard.tsx` + `GoalsModal.tsx`: empty state, "Set Your First Goal" CTA, modal with Goal Type select (P&L Target, Win Rate, Trade Count, Profitable Days, Risk/Reward, Max Drawdown, Custom), Title, Target Value, Icon row (emoji picker subset), Auto-track toggle, Description, Timeframe (Daily/Weekly/Monthly/All-Time), Category. Persist; show progress bars when goals exist; auto-track computes from trades.
- `src/routes/calendar.tsx`: ensure each day cell prints `+$X` green / `-$X` red directly inside the cell with subtle bg tint.
- `src/routes/risk.tsx`: add Risk Alert — input "Daily DD Limit %", compute today's loss vs limit, show warning banner at ≥75% and danger at ≥100%.
- `PerformanceScore.tsx`: set Recharts `PolarAngleAxis tick={{ fill: '#e2e8f0' }}` and grid stroke to `rgba(0,255,102,0.25)`.

## Technical details

- Stack: TanStack Start + localStorage only. No Supabase / no server fns.
- All new data scoped per user via `storage.ts`: `key(userId, suffix)`.
- Per-account filtering happens at the `loadTrades()` boundary so existing computations don't change.
- Page transitions: CSS-only — wrap `<Outlet/>` in a div keyed on `useRouterState().location.pathname` with `animate-page-in` class re-mounting on key change. Zero new deps.
- Date picker uses existing shadcn `popover` + `calendar`.
- Discord SVG: inline `<svg viewBox="0 0 24 24">` with the real Discord wordmark glyph path.

## Out of scope (explicit)

- No Supabase / auth provider — fully client-side; clear note in `auth.ts` that this is a local prototype.
- Keeping Risk Desk (later instructions in the same message require it).
- No payment/subscription logic behind "Lifetime Free Access" — purely a marketing badge.

After approval I'll execute phases 1→7 in batched parallel edits.
