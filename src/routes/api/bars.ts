import { createFileRoute } from "@tanstack/react-router";
import { createClient } from "@supabase/supabase-js";
import { DATABENTO_DATASET, databentoSymbol, secondWindow, windowFor } from "@/lib/backtest/databento";

/**
 * Futures candles for the backtester, streamed.
 * A Worker has a tiny CPU budget, so this route never reads the provider's CSV: the response body is handed to the
 * browser as it arrives (moving bytes costs ~no CPU), and the browser parses it. Errors come back as JSON.
 * The Databento key lives only in the server environment and never reaches the browser.
 */
type ErrCode = "no_key" | "bad_key" | "unsupported" | "bad_range" | "no_data" | "source_error" | "unauthorized" | "forbidden";
const json = (error: ErrCode, detail = "", status = 200) =>
  new Response(JSON.stringify({ ok: false, error, detail }), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

/** Tokens already verified by this server instance (verifying a token costs CPU; a session reuses the same one for ~1 h). */
const verified = new Map<string, { exp: number; sub: string }>();
function tokenExp(token: string): number {
  try {
    const p = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    return typeof p.exp === "number" ? p.exp * 1000 : 0;
  } catch {
    return 0;
  }
}
async function authorized(token: string): Promise<string | null> {
  const hit = verified.get(token);
  if (hit && hit.exp > Date.now()) return hit.sub;
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return null;
  const sb = createClient(url, key, { auth: { storage: undefined, persistSession: false, autoRefreshToken: false } });
  const { data, error } = await sb.auth.getClaims(token);
  const sub = data?.claims?.sub;
  if (error || !sub) return null;
  const exp = Math.min(tokenExp(token), Date.now() + 10 * 60_000);
  if (exp > Date.now()) {
    if (verified.size > 500) verified.clear();
    verified.set(token, { exp, sub });
  }
  return sub;
}

export const Route = createFileRoute("/api/bars")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const auth = request.headers.get("authorization") ?? "";
        const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
        const userId = token ? await authorized(token) : null;
        if (!userId) return json("unauthorized", "sign in again", 401);
        // Market candles from the paid data provider are for the admin only
        const { isAdminUser } = await import("@/lib/admin-role.server");
        if (!(await isAdminUser(userId))) return json("forbidden", "not available", 403);

        let b: { symbol?: unknown; from?: unknown; days?: unknown; tier?: unknown; start?: unknown; end?: unknown };
        try {
          b = await request.json();
        } catch {
          return json("bad_range", "bad request", 400);
        }
        const symbol = typeof b.symbol === "string" && /^[A-Za-z0-9.=^_-]{1,20}$/.test(b.symbol) ? b.symbol : "";
        const from = typeof b.from === "string" && /^\d{4}-\d{2}-\d{2}$/.test(b.from) ? b.from : "";
        const days = typeof b.days === "number" && Number.isInteger(b.days) && b.days >= 3 && b.days <= 1700 ? b.days : 0;
        const hour = b.tier === "hour";
        // one-second candles: only ever a few hours around a trade, asked for by the exact stretch
        const sec = b.tier === "sec";
        if (!symbol || (!sec && (!from || !days))) return json("bad_range", "bad request", 400);
        if (!hour && !sec && days > 190) return json("bad_range", "minute data: at most 190 days per request");

        const key = process.env.DATABENTO_API_KEY;
        if (!key) return json("no_key");
        const sym = databentoSymbol(symbol);
        if (!sym) return json("unsupported");
        // Databento serves history up to ~yesterday on historical-only plans
        const win = sec ? secondWindow(Number(b.start), Number(b.end), Date.now() - 2 * 86_400_000) : windowFor(from, days, Date.now() - 2 * 86_400_000);
        if (!win) return json("bad_range");

        const body = new URLSearchParams({
          dataset: DATABENTO_DATASET,
          symbols: sym,
          schema: sec ? "ohlcv-1s" : hour ? "ohlcv-1h" : "ohlcv-1m",
          stype_in: "continuous",
          start: win.start,
          end: win.end,
          encoding: "csv",
          pretty_px: "true",
          pretty_ts: "true",
        });
        let res: Response | null = null;
        let netErr = "";
        for (let attempt = 0; attempt < 3; attempt++) {
          try {
            res = await fetch("https://hist.databento.com/v0/timeseries.get_range", {
              method: "POST",
              headers: { Authorization: "Basic " + btoa(`${key}:`), "Content-Type": "application/x-www-form-urlencoded" },
              body,
            });
            if (res.status !== 429 && res.status < 500) break; // rate limit / provider hiccup: try again
            await res.body?.cancel().catch(() => {});
          } catch (e) {
            netErr = `network: ${e instanceof Error ? e.message : String(e)}`.slice(0, 160);
            res = null;
          }
          await new Promise((r) => setTimeout(r, 500 * (attempt + 1)));
        }
        if (!res) return json("source_error", netErr || "no response");
        if (res.status === 401 || res.status === 403) return json("bad_key", `HTTP ${res.status}`);
        if (!res.ok) {
          const msg = (await res.text().catch(() => "")).slice(0, 300);
          console.error("databento error", res.status, msg);
          return json(res.status === 422 ? "bad_range" : "source_error", `Databento HTTP ${res.status}: ${msg.replace(/\s+/g, " ").slice(0, 140)}`);
        }
        if (!res.body) return json("no_data");
        return new Response(res.body, { headers: { "Content-Type": "text/csv; charset=utf-8", "Cache-Control": "no-store" } });
      },
    },
  },
});
