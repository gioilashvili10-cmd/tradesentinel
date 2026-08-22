# Journal Speed + Mobile Polish + Social Recap

Three bundles of work, all on top of the existing journal, discipline and share systems.

## 1. Journal workflow speed

- **Duplicate trade**: a copy icon on each row/card clones the trade with today's date and a fresh id, opening the edit modal pre-filled so you can tweak and save in seconds.
- **Bulk select + delete**: checkbox column with a select-all header checkbox. When anything is selected, a floating action bar appears ("3 selected · Duplicate · Delete") with a confirm step for delete.
- **Inline editing**: double-click (or click a small pencil) on Ticker, Risked, P/L, Status, Session and Notes cells to edit in place. Enter saves, Escape cancels, Tab moves to the next editable cell in the row and wraps to the next row.
- **Keyboard navigation**: arrow keys move the focused row, `e` opens inline edit, `d` duplicates, `Delete` removes with confirm, `Enter` opens trade details. In the Add Trade form, Tab order is fixed field-to-field and Cmd/Ctrl+Enter submits.

## 2. Mobile polish

- Journal table auto-swaps to a compact card list below `sm` (ticker + side + status on the first line, P&L big on the right, risked/R:R/session as a small meta row, chart thumbnail as a leading tile). Bulk select and duplicate work in card mode too.
- All modals (trade details, edit trade, share, day modal) become full-height sheets on mobile with scrollable bodies and a fixed footer so action buttons are always reachable.
- Header rows across the journal/dashboard get the responsive grid treatment so long tickers truncate instead of pushing widgets off screen.
- **Sticky bottom action bar** on mobile: a thumb-reachable bar with a primary "Log trade" button that opens the add-trade sheet directly, plus quick access to the discipline checklist when the last trade is unreviewed. Hidden on desktop, respects safe-area insets.

## 3. Growth & social share

- **Weekly / Monthly P&L Recap Card**: new share card (1080x1350) with period toggle (This week / Last week / This month). Shows net P&L headline, win rate, trade count, best day, avg R:R, a small day-by-day bar strip, current discipline streak, and `tradesentinel.co` footer. Same neon/theme-token styling as the existing share cards, exported as PNG for Twitter/Discord plus copy-to-clipboard and a markdown snippet fallback. Entry point: a "Recap" button on the dashboard next to the existing share action.
- **Day-based discipline streaks**: today's streak logic counts consecutive compliant *trades*. Add a parallel "days following rules" streak — a day counts as clean when every reviewed trade that day is compliant and no critical rule was broken. Surfaced as "5 days following risk rules" on the discipline streak card, on the dashboard streak tile, and inside the recap card. Best day-streak is tracked too.

## Technical notes

- `TradesTable.tsx` gains selection state, an inline-edit cell component and a keyboard handler; a new `TradesMobileList.tsx` renders the card layout and both share one `useJournalRows` hook so behaviour can't drift. `TradesGrid.tsx` reuses the same selection API.
- Duplicate uses the existing `addTrade`/`onUpdate` paths in `src/lib/trades.ts`; no schema change. Inline edits call the same update path so cloud sync, metrics and discipline reviews stay consistent.
- Bulk delete loops the existing delete path and clears the matching `trade_reviews` entries via `deleteReviewForTrade`.
- New `computeDayStreak` in `src/lib/discipline.ts` next to `computeStreak`, pure and unit-testable.
- New `src/components/dashboard/RecapCard.tsx` + `RecapShareDialog.tsx` following the existing `ShareableTradeCard` / `TradeShareDialog` html-to-image export pattern.
- Sticky bar as `src/components/journal/MobileActionBar.tsx`, mounted from the journal and dashboard routes, gated on `useIsMobile()`.
- No hardcoded colors — existing tokens (`metric-num`, `neon-pos`/`neon-neg`, `premium-card`) only. Perf Mode rules respected.

## Validation

Typecheck, a unit test for `computeDayStreak`, and a Playwright pass at 390px and 1280px: duplicate a trade, bulk-delete two, inline-edit a P&L, tab through cells, open the recap card and confirm the PNG renders.
