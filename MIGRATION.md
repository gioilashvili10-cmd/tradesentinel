# Moving Velocity off Lovable (Supabase + Cloudflare + Paddle)

The code on this branch (`migrate-off-lovable`) no longer needs Lovable at runtime: Google sign-in goes straight through
Supabase, Paddle is called directly, and `wrangler.jsonc` + `.github/workflows/deploy-cloudflare.yml` deploy to Cloudflare Workers.
`main` is untouched, so the Lovable site keeps working until you switch the domain.

## 1. Supabase (new project, free plan)
1. Create the project at supabase.com. Note the project ref, URL, publishable key and service-role key.
2. Apply the 46 migrations: `npx supabase link --project-ref <ref>` then `npx supabase db push`
   (includes the `avatars` storage bucket).
3. Auth → Providers → Google: enable and paste a Google OAuth client id/secret (Google Cloud Console →
   Credentials; redirect URI is `https://<ref>.supabase.co/auth/v1/callback`).
4. Auth → URL configuration: Site URL `https://tradesentinel.co`; add `https://tradesentinel.co/**` and the
   workers.dev URL to Redirect URLs.
5. Auth → Email templates: paste your confirm-email template.

## 2. Data
Export from Lovable Cloud (Cloud → Database → export CSV/SQL per table) and import into the new project
(Table editor → Import, or `psql`). Users' passwords can't move between projects: existing users sign in with Google
or "forgot password" once. Do this before switching the domain.

## 3. Cloudflare
1. Create a free Cloudflare account; Workers & Pages → API token (template "Edit Cloudflare Workers").
2. GitHub repo → Settings → Secrets and variables → Actions: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`,
   `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_PAYMENTS_CLIENT_TOKEN`.
3. Worker secrets (`npx wrangler secret put NAME` or Dashboard → Worker → Settings → Variables):
   `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `PADDLE_LIVE_API_KEY`
   (`PADDLE_SANDBOX_API_KEY` for tests), `DATABENTO_API_KEY`, `FINNHUB_API_KEY`.
4. Push to this branch; the workflow builds and deploys. Then Worker → Triggers → Custom domain `tradesentinel.co`.

## 4. Paddle
Dashboard → Developer tools → Notifications: point the webhook at `https://tradesentinel.co/api/public/payments/webhook`
and add the domain to Approved domains.

Not verified in this environment (no package registry access): the build and the deploy workflow have not been run yet,
so expect to fix small config issues on the first run.
