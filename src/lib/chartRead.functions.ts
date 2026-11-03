import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/**
 * Reads what a chart screenshot says in words: the price-axis labels, the clock labels, the candle size and every
 * buy / sell execution marker (position + price + size). The candles themselves are traced in the browser by pixel
 * analysis (chartVision.ts); this is only the "reading" part. Uses ANTHROPIC_API_KEY when set, otherwise the Lovable AI gateway (LOVABLE_API_KEY, provisioned by Lovable Cloud).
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

const MARKERS_PROMPT = (w: number, h: number) => `This is a ZOOMED-IN part of a trading chart, ${w}x${h} pixels (origin top-left). Find every buy / sell execution marker drawn on the candles: arrows, flags, small tags or labels such as "B", "S", "Buy", "Sell", "Buy 5 @ 29774.00", triangles, circles with letters. Look carefully at every candle, markers can be small.
Answer with ONE JSON object and nothing else:
{"executions": [{"side": "B" | "S", "x": number, "y": number, "price": number | null, "qty": number | null, "time": "HH:MM" | null}]}
x,y = pixel position of the marker's tip / anchor point in THIS image. side B = buy (usually green / up arrow), S = sell (usually red / down arrow). Use price / qty / time only when printed next to the marker, otherwise null. Return {"executions": []} when there is none. Never invent markers.`;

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
      task: z.enum(["full", "markers"]).default("full"),
    }),
  )
  .handler(async ({ data }): Promise<{ ok: true; read: ChartRead } | { ok: false; error: "no_key" | "source_error" | "unreadable"; detail?: string }> => {
    const anthropic = process.env.ANTHROPIC_API_KEY;
    const lovable = process.env.LOVABLE_API_KEY;
    if (!anthropic && !lovable) return { ok: false, error: "no_key" };
    const prompt = data.task === "markers" ? MARKERS_PROMPT(data.width, data.height) : PROMPT(data.width, data.height);
    let res: Response;
    try {
      res = anthropic
        ? await fetch("https://api.anthropic.com/v1/messages", {
            method: "POST",
            headers: { "x-api-key": anthropic, "anthropic-version": "2023-06-01", "content-type": "application/json" },
            body: JSON.stringify({
              model: "claude-sonnet-5-5",
              max_tokens: 1800,
              messages: [{ role: "user", content: [{ type: "image", source: { type: "base64", media_type: data.mime, data: data.image } }, { type: "text", text: prompt }] }],
            }),
          })
        : await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
            method: "POST",
            headers: { Authorization: `Bearer ${lovable}`, "content-type": "application/json" },
            body: JSON.stringify({
              model: "google/gemini-2.5-pro",
              messages: [{ role: "user", content: [{ type: "image_url", image_url: { url: `data:${data.mime};base64,${data.image}` } }, { type: "text", text: prompt }] }],
            }),
          });
    } catch (e) {
      return { ok: false, error: "source_error", detail: e instanceof Error ? e.message.slice(0, 120) : "network" };
    }
    if (!res.ok) return { ok: false, error: "source_error", detail: `HTTP ${res.status}: ${(await res.text().catch(() => "")).replace(/\s+/g, " ").slice(0, 140)}` };
    try {
      const j = (await res.json()) as { content?: { type: string; text?: string }[]; choices?: { message?: { content?: string } }[] };
      const text = anthropic
        ? (j.content ?? []).filter((c) => c.type === "text").map((c) => c.text ?? "").join("")
        : (j.choices?.[0]?.message?.content ?? "");
      const m = /\{[\s\S]*\}/.exec(text);
      if (!m) return { ok: false, error: "unreadable" };
      return { ok: true, read: Out.parse(JSON.parse(m[0])) };
    } catch {
      return { ok: false, error: "unreadable" };
    }
  });
