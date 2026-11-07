// Chart templates (TradingView-style): a named snapshot of the chart look (colours, grid, candles,
// execution marks...) plus the indicators of the chart it was saved from.
import type { ChartStyle } from "@/components/backtest/ReplayChart";
import type { IndConfig } from "./indicators";
import { readJSON, writeJSON } from "./persist";

export interface ChartTemplate { id: string; name: string; style: ChartStyle; inds: IndConfig[] }
const KEY = "ts-backtest-chart-tpl-v1";

export function loadChartTemplates(): ChartTemplate[] {
  const v = readJSON<unknown>(KEY, []);
  if (!Array.isArray(v)) return [];
  return v.filter((t): t is ChartTemplate => !!t && typeof t.id === "string" && typeof t.name === "string" && !!t.style && typeof t.style === "object")
    .map((t) => ({ ...t, inds: Array.isArray(t.inds) ? t.inds : [] }));
}
export function saveChartTemplates(list: ChartTemplate[]) { writeJSON(KEY, list); }
