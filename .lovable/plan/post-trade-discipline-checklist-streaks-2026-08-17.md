# Post-Trade Discipline Checklist + Streaks

Add a rule-compliance system: after logging a trade, you tick off your own psychological/process rules. Complete all of them and your discipline streak grows.

## 1. Your own checklist (fully custom)

New "Discipline" section in Settings (and a quick "Edit rules" link from the checklist itself):

- Create, rename, reorder, and delete your own rules — e.g. "Waited for confirmation", "Risked max 1%", "No revenge entry", "Followed my plan exit".
- Each rule can be marked **Critical**. Breaking a critical rule breaks the streak even if the rest are ticked.
- A starter set of 6 sensible rules is seeded on first use so the screen is never empty; you can delete or replace all of them.
- Rules are stored in the cloud, so they follow you across devices.

## 2. The after-trade checklist

- Right after a trade is saved (dashboard and Log page), the checklist appears in the trade confirmation flow.
- Clean neon toggle rows, an "All followed" one-tap button, and an optional short reflection note.
- If you skip it, the trade is flagged "Unreviewed" and you can complete the checklist later from the trade details panel.
- Trade details modal shows a compliance badge: score (e.g. 5/6), which rules were broken, and your reflection note.

## 3. Streaks

- A trade is **compliant** when every rule is ticked (or at minimum every Critical rule, configurable by the "strict mode" switch).
- Current streak = consecutive compliant trades. Best streak is stored too.
- Streak card on the dashboard: big animated number, flame/shield visual, current vs best, and a mini strip of your last 20 trades (green = compliant, red = broken, grey = unreviewed).
- Breaking the streak shows a calm "streak reset" state with which rule broke it most often.

## 4. Discipline analytics

- Compliance rate % over Daily / Weekly / Monthly / All-time.
- Per-rule breakdown: how often each rule is broken, and average P&L of trades where it was broken vs followed. This is the payoff — it shows in dollars which broken rule costs you most.
- New goal type "Discipline Streak" wired into the existing auto-tracked goals so you can target e.g. a 15-trade clean streak.
- Compliance surfaced in the calendar day modal (compliant vs broken count for that day).

## Technical notes

- Migration adds two public tables with GRANTs and RLS scoped to `auth.uid()`:
  - `discipline_rules` (id, user_id, label, is_critical, sort_order, active, created_at)
  - `trade_reviews` (id, user_id, trade_id, followed_rule_ids[], broken_rule_ids[], reflection, compliant bool, created_at) with a unique index on (user_id, trade_id)
- New `src/lib/discipline.ts` following the existing `goals.ts` pattern: local namespaced cache + cloud pull/push, `ts-discipline-change` event, and pure helpers `computeStreak`, `computeComplianceStats`, `perRuleBreakdown`.
- Cloud pull hooked into the existing `__root.tsx` hydration alongside `pullFromCloud` / `pullGoalsFromCloud`.
- New components: `PostTradeChecklist.tsx` (modal), `DisciplineStreakCard.tsx` (dashboard), `RuleBreakdown.tsx` (analytics), `DisciplineSection.tsx` (Settings tab content).
- `TradeDetailsModal.tsx` gets a compliance block; `goals.ts` gains the "Discipline Streak" auto-trackable type.
- Styling reuses existing tokens: `metric-num`, `neon-pos` / `neon-neg`, `premium-card`, `cal-pop` animations. No hardcoded colors.

## Validation

- Typecheck plus a Playwright pass: create rules, log a trade, complete the checklist, confirm the streak increments, break a critical rule, confirm the streak resets, then reload to confirm cloud persistence.
