import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/**
 * Reads what a chart screenshot says in words: the price-axis labels, the clock labels, the candle size and every
 * buy / sell execution marker (position + price + size). The candles themselves are traced in the browser by pixel
 * analysis (chartVision.ts); this is only the "reading" part. Needs the ANTHROPIC_API_KEY secret on the server.
 */
const PROMPT = (w: number, h: number) => `This is a trading chart screenshot, ${w}x${h} pixels (origin top-left). Look at the main chart only.
Answer with ONE JSON object and nothing else, using pixel coordinates of THIS image:
{
 "symbol": string | null,
 "candleMinutes": number | null,          // candle size in minutes if the chart header/legend says it (1m, 5m, 15m, 1h = 60 ...)
 "priceAxis": [{"y": number, "price": number}],   // 4-8 labels of the vertical price axis: y = pixel row of the label centre, price = its number
 "timeAxis": [{"x": number, "time": "HH:MM"}],    // labels of the horizontal axis that show a clock time (24h), x = pixel column of the label centre
 "executions": [{"side": "B" | "S", "x": number, "y": number, "price": number | null, "qty": number | null, "time": "HH:MM" | null}]
}
"executions" are the buy / sell markers drawn on the chart (arrows, flags, tags, labels such as "Buy 5 @ 29774.00"). x,y = the tip/anchor point of the marker on the candles. Use price/qty/time only when printed next to the marker, otherwise null. Return [] for a list you cannot see. Never guess numbers that are not visible.`;

const Out = z.object({
  symbol: z.string().nullable().optional(),
  candleMinutes: z.number().nullable().optional(),
  priceAxis: z.array(z.object({ y: z.number(), price: z.number() })).default([]),
  timeAxis: z.array(z.object({ x: z.number(), time: z.string() })).default([]),
  executions: z
    .array(z.object({ side: z.enum(["B", "S"]), x: z.number(), y: z.number(), price: z.number().nullable().optional(), qty: z.number().nullable().optional(), time: z.string().nullable().optional() }))
    .default([]),
});
export type ChartRead = z.infer<typeof Out>;

export const readChartScreenshot = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({
      /** base64 (no data: prefix) of a JPEG or PNG */
      image: z.string().min(100).max(6_000_000),
      mime: z.enum(["image/jpeg", "image/png", "image/webp"]),
      width: z.number().int().min(100).max(4000),
      height: z.number().int().min(100).max(4000),
    }),
  )
  .handler(async ({ data }): Promise<{ ok: true; read: ChartRead } | { ok: false; error: "no_key" | "source_error" | "unreadable"; detail?: string }> => {
    const key = process.env.ANTHROPIC_API_KEY;
    if (!key) return { ok: false, error: "no_key" };
    let res: Response;
    try {
      res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
        body: JSON.stringify({
          model: "claude-sonnet-5-5",
          max_tokens: 1800,
          messages: [{ role: "user", content: [{ type: "image", source: { type: "base64", media_type: data.mime, data: data.image } }, { type: "text", text: PROMPT(data.width, data.height) }] }],
        }),
      });
    } catch (e) {
      return { ok: false, error: "source_error", detail: e instanceof Error ? e.message.slice(0, 120) : "network" };
    }
    if (!res.ok) return { ok: false, error: "source_error", detail: `HTTP ${res.status}: ${(await res.text().catch(() => "")).replace(/\s+/g, " ").slice(0, 140)}` };
    try {
      const j = (await res.json()) as { content?: { type: string; text?: string }[] };
      const text = (j.content ?? []).filter((c) => c.type === "text").map((c) => c.text ?? "").join("");
      const m = /\{[\s\S]*\}/.exec(text);
      if (!m) return { ok: false, error: "unreadable" };
      return { ok: true, read: Out.parse(JSON.parse(m[0])) };
    } catch {
      return { ok: false, error: "unreadable" };
    }
  });
