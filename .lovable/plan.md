# Fix live Paddle checkout “waiting for approval” error

## What the error actually means
Paddle go-live status is stuck at **Domain review** for `tradesentinel.co`. The account is verified, but Paddle rejected the site and emailed the details. Live checkout is blocked until the domain is resubmitted and approved. The current code catches any live checkout failure and shows a generic “waiting for approval” message, which hides the real cause.

## What I will change

1. Improve checkout error handling
   - Detect when the checkout fails because live is not approved versus a real load/network failure.
   - Replace the generic amber message with a clear explanation: live checkout is paused for domain review.
   - Add a direct link to the Payments tab so the user can resubmit domain review.

2. Add a test/sandbox fallback
   - When the app is configured for live but checkout cannot open, show a “Try test checkout” button.
   - This lets users verify the whole flow works without waiting for Paddle approval.
   - Display the current environment (test / live) as a badge.

3. Pre-flight go-live check
   - Before calling `Paddle.Checkout.open`, check the live go-live status.
   - If the domain is not approved, skip the iframe load and show the actionable error immediately.

4. Polish the error UI
   - Keep the same card style but make the error state cleaner.
   - “Try again” + “Open payments” + “Back to billing” actions.

## Outcome
Users hitting this screen will know exactly what to do (resubmit domain review), and you can still test checkout in sandbox mode while waiting for Paddle approval.
