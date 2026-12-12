import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { createRequire } from "node:module";

const read = (path) => readFile(new URL(`../../${path}`, import.meta.url), "utf8");
const require = createRequire(import.meta.url);
const { classifyNavigation, classifyWindowOpen } = require("../../electron/navigation-policy.cjs");

test("desktop external windows reject dangerous schemes and preserve safe links", () => {
  assert.deepEqual(classifyWindowOpen("https://tradesentinel.co/legal", "https://tradesentinel.co"), { action: "allow" });
  assert.deepEqual(classifyWindowOpen("https://example.com/help", "https://tradesentinel.co"), {
    action: "external",
    url: "https://example.com/help",
  });
  assert.deepEqual(classifyWindowOpen("mailto:support@example.com", "https://tradesentinel.co"), {
    action: "external",
    url: "mailto:support@example.com",
  });
  for (const url of ["javascript:alert(1)", "data:text/html,hi", "file:///etc/passwd", "https://user:pass@example.com"]) {
    assert.deepEqual(classifyWindowOpen(url, "https://tradesentinel.co"), { action: "deny" }, url);
  }
});

test("desktop navigation permits web auth redirects and blocks local executable schemes", () => {
  assert.deepEqual(classifyNavigation("https://auth.example.com/callback"), { action: "allow" });
  assert.deepEqual(classifyNavigation("mailto:support@example.com"), {
    action: "external",
    url: "mailto:support@example.com",
  });
  for (const url of ["javascript:alert(1)", "data:text/html,hi", "file:///etc/passwd"]) {
    assert.deepEqual(classifyNavigation(url), { action: "deny" }, url);
  }
});

test("desktop main process uses the safe external window policy", async () => {
  const source = await read("electron/main.cjs");
  assert.match(source, /classifyWindowOpen\(url, isDev \? DEV_URL : APP_URL\)/);
  assert.match(source, /classifyNavigation\(url\)/);
  assert.match(source, /shell\.openExternal\(decision\.url\)/);
});

test("environment files are ignored while the example stays trackable", async () => {
  const ignore = await read(".gitignore");
  assert.match(ignore, /^\.env\.\*$/m);
  assert.match(ignore, /^!\.env\.example$/m);
  const example = await read(".env.example");
  assert.match(example, /SUPABASE_SERVICE_ROLE_KEY=replace-with-server-only-secret/);
  assert.match(example, /^PADDLE_LIVE_API_KEY=replace-with-live-api-secret$/m);
  assert.doesNotMatch(example, /^(?:SUPABASE_SERVICE_ROLE_KEY|PADDLE_LIVE_API_KEY)=(?!replace-with-).+$/m);
});

test("trade-account relationship has a database owner invariant", async () => {
  const migration = await read("supabase/migrations/20261212000000_trade_account_ownership_guard.sql");
  assert.match(migration, /a\.id\s*=\s*NEW\.account_id/i);
  assert.match(migration, /a\.user_id\s*=\s*NEW\.user_id/i);
  assert.match(migration, /BEFORE INSERT OR UPDATE OF account_id, user_id/i);
});

test("private avatar URLs have a bounded lifetime", async () => {
  for (const path of ["src/components/AvatarUploader.tsx", "src/components/UserMenu.tsx", "src/routes/settings.tsx"]) {
    const source = await read(path);
    assert.match(source, /SIGNED_URL_TTL\s*=\s*60\s*\*\s*60\s*;/, path);
    assert.doesNotMatch(source, /60\s*\*\s*60\s*\*\s*24\s*\*\s*365/, path);
  }
});

test("account deletion detaches trades before deleting the account and only advances its sync snapshot on success", async () => {
  const source = await read("src/lib/cloudSync.ts");
  const block = source.slice(source.indexOf("export async function pushAccounts"), source.indexOf("export async function pushTrades"));
  const detachIndex = block.indexOf('.from("trades")');
  const deleteIndex = block.indexOf(".delete()");
  assert.ok(detachIndex >= 0 && detachIndex < deleteIndex);
  assert.ok(block.indexOf("if (detachErr) throw") < deleteIndex);
  assert.ok(block.indexOf("prevAccountIds = nextIds") > deleteIndex);
});

test("large cloud reads are paged and failed reads do not replace the local cache", async () => {
  const source = await read("src/lib/cloudSync.ts");
  assert.match(source, /\.range\(from, to\)/);
  assert.match(source, /Never replace a valid local cache with an incomplete result/);
  assert.match(source, /if \(accRes\.error \|\| trRes\.error\)\s*\{/);
});

test("server errors still receive baseline security headers", async () => {
  const source = await read("src/server.ts");
  assert.match(source, /return withSecurityHeaders\(new Response\(renderErrorPage\(\)/);
  assert.match(source, /"X-Content-Type-Options": "nosniff"/);
  assert.match(source, /"Referrer-Policy": "strict-origin-when-cross-origin"/);
});

test("public payment webhooks limit request size and report persistence failures for retry", async () => {
  const paddle = await read("src/lib/paddle.server.ts");
  const route = await read("src/routes/api/public/payments/webhook.ts");
  assert.match(paddle, /const maxBytes = 1024 \* 1024/);
  assert.match(paddle, /size > maxBytes/);
  assert.match(route, /WebhookPersistenceError/);
  assert.match(route, /if \(e instanceof WebhookPersistenceError\)[\s\S]{0,120}status: 500/);
  assert.match(route, /paddle-signature|verifyWebhook/);
});

test("server functions verify bearer claims and admin handlers check the stored role", async () => {
  const auth = await read("src/integrations/supabase/auth-middleware.ts");
  const admins = await read("src/lib/admin.functions.ts");
  assert.match(auth, /authorization/);
  assert.match(auth, /supabase\.auth\.getClaims\(token\)/);
  assert.match(admins, /\.eq\("role", "admin"\)/);
  assert.match(admins, /\.middleware\(\[requireSupabaseAuth\]\)/);
});
