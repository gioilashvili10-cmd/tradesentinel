import { fetchMarketBars } from "./market.functions";
import { alignSeries, loadSeries, saveSeries, tradeTimesMs, yahooSymbol } from "./priceSeries";
import type { Trade } from "./trades";

/**
 * Right after a trade is logged, grab the market bars around it and keep them, so the share card's price line
 * still works months later (the free online source only keeps ~30 days of 1-minute data).
 * Only keeps data that really contains the trade's entry and exit prices. Never throws.
 */
export async function captureSeries(trade: Trade): Promise<void> {
  try {
    const sym = yahooSymbol(trade.ticker);
    const tm = tradeTimesMs(trade);
    if (!sym || !tm || !trade.entryPrice || !trade.exitPrice) return;
    if (await loadSeries(trade.id)) return;
    const r = await fetchMarketBars({ data: { symbol: sym, fromMs: tm.entry - 3 * 3_600_000, toMs: tm.exit + 2 * 3_600_000 } });
    if (!r.ok) return;
    const al = alignSeries(r.bars, r.interval, tm, trade.entryPrice, trade.exitPrice);
    if (!(al.covered && al.entryOk && al.exitOk)) return;
    await saveSeries(trade.id, { bars: r.bars, source: "online", interval: r.interval, savedAt: Date.now() });
  } catch {
    /* best effort */
  }
}
