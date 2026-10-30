# Fix bugs in the new Backtest feature

The Claude changes added a full Backtest workspace: candle replay, orders, multi-chart layouts, indicators, drawings, and futures history. The code check turned up 5 errors that need fixing.

## Bugs found
1. **Text drawings**: the chart reads a text label that its drawing type doesn't have, so text notes can break.
2. **Chart mouse handling**: a mouse event is passed where a pointer event is expected, so dragging on the chart can misbehave.
3. **History range picker**: the new "custom date range" option isn't accepted in one place. Picking from/to dates may fail.
4. **Admin panel**: listing users has a type mismatch that can break the admin user list.
5. **Screenshot restore**: the background image restore step returns the wrong kind of value. It needs a small cleanup so screenshots keep loading reliably.

## Also to check
- The drawing-tools module was added but isn't connected yet. Confirm nothing references it half-wired.
- Futures history (Databento) runs on the server only, with the key kept secret. Confirm the key never reaches the browser.

## Verify
- The code check passes with no errors.
- Open Backtest in the browser, load a chart, place and drag an order, and pick a custom date range.
- Some steps need the database. If it's still paused for credits, I'll test what works without it and list what I couldn't check.

## Technical details
- `ReplayChart.tsx:379` add an optional `text` to the drawing type. `:996` accept a `React.PointerEvent | React.MouseEvent` (or use an onPointer handler).
- `backtest.tsx:612` widen the prop type to `RangeId`, or narrow it before passing.
- `admin.functions.ts:43` type the users array as `User[]`.
- `analyses.ts:190` use a block body so the callback returns void.
