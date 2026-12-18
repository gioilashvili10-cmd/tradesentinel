import { toast } from "@/lib/island-toast";
import { countsInRR, tradeStrategy, type Trade } from "./trades";
import { fmtMoney } from "./format";

/** Build a privacy-safe, Discord-ready markdown block for a single trade. */
export function buildShareText(t: Trade): string {
  const rr = t.risked > 0 && countsInRR(t.status) ? t.returned / t.risked : 0;
  const resultEmoji = t.status === "Win" ? "🟢" : t.status === "Loss" ? "🔴" : "⚪";
  const dirLabel = t.direction === "Long" ? "BUY" : "SELL";
  const setup = tradeStrategy(t) || "Setup";
  const lines = [
    "⚡ TRADE EXECUTION · ESSENCE",
    "",
    `Ticker: ${t.ticker}`,
    `Direction: ${dirLabel} [${setup}]`,
    `Result: ${t.status.toUpperCase()} ${resultEmoji}`,
    t.session ? `Session: ${t.session}` : null,
    rr ? `R Multiple: ${rr > 0 ? "+" : ""}${rr.toFixed(2)}R` : null,
    `Net Return: ${fmtMoney(t.returned)}`,
  ].filter(Boolean);
  return lines.join("\n");
}

async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export async function shareTradeToDiscord(t: Trade) {
  const text = buildShareText(t);
  const ok = await copy("```\n" + text + "\n```");
  toast[ok ? "success" : "error"](
    ok ? "Copied setup — paste into Discord" : "Could not copy to clipboard",
    { description: ok ? "Opening Discord…" : undefined },
  );
  if (ok) window.open("https://discord.com/channels/@me", "_blank", "noopener");
}

export async function shareTradeToTwitter(t: Trade) {
  const text = buildShareText(t);
  await copy(text);
  const url = `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}`;
  window.open(url, "_blank", "noopener");
}
