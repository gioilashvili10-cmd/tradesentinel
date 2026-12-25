import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { fetchBacktestBars } from "@/lib/backtest.functions";
import { supabase } from "@/integrations/supabase/client";
import { candleKey, loadTradeCandles, type CandleResult } from "@/lib/tradeCandles";
import type { Trade } from "@/lib/trades";

const token = async () => (await supabase.auth.getSession()).data.session?.access_token;

/** The candles of a trade: null while loading (or while `on` is false). */
export function useCandles(trade: Trade | null, on = true): CandleResult | null {
  const fetchRecent = useServerFn(fetchBacktestBars);
  const fetchRef = useRef(fetchRecent);
  fetchRef.current = fetchRecent;
  const key = trade ? candleKey(trade) : "";
  const [state, setState] = useState<{ key: string; result: CandleResult } | null>(null);
  useEffect(() => {
    if (!trade || !on) return;
    let alive = true;
    void loadTradeCandles(trade, token, async (symbol, range) => {
      const r = await fetchRef.current({ data: { symbol, range } });
      return r.ok ? r.bars : null;
    }).then((result) => {
      if (alive) setState({ key, result });
    });
    return () => {
      alive = false;
    };
    // the key holds everything about the trade that changes its candles
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, on]);
  return state && state.key === key ? state.result : null;
}
