# Thank You / Success Page for Google Ads

Create a new `/thank-you` route that acts as a post-conversion landing page for Google Ads, then redirect users there after sign-up and after a successful Paddle checkout.

## What we’ll build

1. New route `src/routes/thank-you.tsx`
   - Path: `/thank-you`
   - Head: unique title/description + `og:` tags for social sharing
   - Clean, centered confirmation card matching the dark neon brand style
   - Message: "Thank you for joining Tradesentinel! Your account is ready."
   - Primary CTA button: "Go to Dashboard" → `/dashboard`
   - Optional secondary link: "Back to home" → `/`

2. Update registration redirect
   - File: `src/routes/auth.tsx`
   - After successful sign-up (no pending checkout), navigate to `/thank-you` instead of `/dashboard`.
   - Keep existing checkout flow: if `ts:postAuthCheckout` is set, still go to `/checkout/$cycle` first.

3. Update post-purchase redirect
   - File: `src/routes/checkout.$cycle.tsx`
   - Change `successUrl` from `/dashboard?checkout=success` to `/thank-you`.
   - Update the `finishCheckout` success navigation from `/dashboard` to `/thank-you`.

## Why this works for Google Ads

A dedicated `/thank-you` page is the standard conversion target because:
- It is reached only after registration or payment, so it is a reliable conversion event.
- It can be used as the destination URL in Google Ads conversion tracking without mixing it with normal dashboard traffic.
- It preserves the premium brand feel (same card/glow/typography patterns already used on `/auth` and `/checkout`).

## No other files need to change

The existing dashboard remains the normal destination for returning users. Only the two success paths above are rerouted.
