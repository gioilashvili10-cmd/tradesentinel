import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { fetchWindowBars } from "@/lib/backtest.functions";
import { supabase } from "@/integrations/supabase/client";
import { candleKey, loadTradeCandles, suggestOwnTime, suggestSymbol, type CandleResult, type WindowBars } from "@/lib/tradeCandles";
import type { Trade } from "@/lib/trades";

const token = async () => (await supabase.auth.getSession()).data.session?.access_token;

/** The free live source, as the candle loader asks for it. */
function useWindowBars(): WindowBars {
  const fetchWindow = useServerFn(fetchWindowBars);
  const ref = useRef(fetchWindow);
  ref.current = fetchWindow;
  const [get] = useState<WindowBars>(() => async (symbol: string, interval: Parameters<WindowBars>[1], from: number, to: number) => {
    const r = await ref.current({ data: { symbol, interval, from, to } });
    return r.ok ? r.bars : null;
  });
  return get;
}

/** For a trade whose prices miss its symbol's market: the symbol they do fit, or null. Only asked while `on`. */
export function useSymbolHint(trade: Trade, on: boolean): string | null {
  const get = useWindowBars();
  const key = candleKey(trade);
  const [state, setState] = useState<{ key: string; symbol: string | null } | null>(null);
  useEffect(() => {
    if (!on) return;
    let alive = true;
    void suggestSymbol(trade, token, get).then((symbol) => {
      if (alive) setState({ key, symbol });
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, on]);
  return on && state?.key === key ? state.symbol : null;
}

/** For a trade whose times miss the candles: the trade with those digits read as the user's own time, or null. */
export function useTimeHint(trade: Trade, on: boolean): Trade | null {
  const get = useWindowBars();
  const key = candleKey(trade);
  const [state, setState] = useState<{ key: string; fixed: Trade | null } | null>(null);
  useEffect(() => {
    if (!on) return;
    let alive = true;
    void suggestOwnTime(trade, token, get).then((fixed) => {
      if (alive) setState({ key, fixed });
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, on]);
  // the rest of the trade is taken as it is now, not as it was when asked
  const fixed = on && state?.key === key ? state.fixed : null;
  return fixed && { ...trade, datetime: fixed.datetime, entryTime: fixed.entryTime, exitTime: fixed.exitTime, confluences: fixed.confluences };
}

/** The candles of a trade: null while loading (or while `on` is false). */
export function useCandles(trade: Trade | null, on = true): CandleResult | null {
  const get = useWindowBars();
  const key = trade ? candleKey(trade) : "";
  const [state, setState] = useState<{ key: string; result: CandleResult } | null>(null);
  useEffect(() => {
    if (!trade || !on) return;
    let alive = true;
    void loadTradeCandles(trade, token, get).then((result) => {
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
