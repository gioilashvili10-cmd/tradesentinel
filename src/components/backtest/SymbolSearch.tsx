import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Search, X } from "lucide-react";
import { INSTRUMENTS, INST_CATEGORIES, instrumentCategory, type InstCategory, type Instrument } from "@/lib/backtest/core";

type Mode = "multi" | "single";

/** TradingView-style symbol search. Typing filters live; the first letter that opened it is pre-filled. */
export function SymbolSearch({
  mode, selected, primary, max = 4, seed = "", customs, onPick, onClose,
}: {
  mode: Mode;
  selected: string[];
  /** The symbol you trade (shown with a badge). */
  primary?: string;
  max?: number;
  seed?: string;
  customs: Record<string, Instrument>;
  onPick: (i: Instrument) => void;
  onClose: () => void;
}) {
  const [q, setQ] = useState(seed);
  const [cat, setCat] = useState<InstCategory | "All">("All");
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const el = input.current;
    if (el) {
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
    }
  }, []);

  const all = useMemo(() => [...INSTRUMENTS, ...Object.values(customs).filter((c) => !INSTRUMENTS.some((i) => i.symbol === c.symbol))], [customs]);
  const query = q.trim().toLowerCase();
  const rows = useMemo(() => {
    const scored: { i: Instrument; score: number }[] = [];
    for (const i of all) {
      if (cat !== "All" && instrumentCategory(i.symbol) !== cat) continue;
      const sym = i.symbol.toLowerCase().replace(/=f$|=x$/, "");
      const name = i.name.toLowerCase();
      let score = 0;
      if (!query) score = 1;
      else if (sym === query) score = 100;
      else if (sym.startsWith(query)) score = 80;
      else if (name.startsWith(query)) score = 60;
      else if (sym.includes(query)) score = 40;
      else if (name.includes(query)) score = 30;
      if (score) scored.push({ i, score });
    }
    scored.sort((a, b) => b.score - a.score);
    return scored.map((x) => x.i);
  }, [all, query, cat]);

  // any Yahoo ticker can be used even when it isn't in the list (e.g. a stock)
  const adhoc = useMemo<Instrument | null>(() => {
    const t = q.trim().toUpperCase();
    if (!/^[A-Z0-9.^=-]{1,15}$/.test(t)) return null;
    if (all.some((i) => i.symbol.toUpperCase() === t)) return null;
    return { symbol: t, name: t, pointValue: 1, decimals: 2 };
  }, [q, all]);

  const full = mode === "multi" && selected.length >= max;
  const pick = (i: Instrument) => {
    if (mode === "multi" && !selected.includes(i.symbol) && full) return;
    onPick(i);
    if (mode === "single") onClose();
  };
  const mark = (text: string) => {
    if (!query) return text;
    const k = text.toLowerCase().indexOf(query);
    if (k < 0) return text;
    return <>{text.slice(0, k)}<span style={{ color: "#4f8dff" }}>{text.slice(k, k + query.length)}</span>{text.slice(k + query.length)}</>;
  };

  return (
    <div className="bt-modal-back" style={{ alignItems: "flex-start", paddingTop: "8vh" }} onPointerDown={onClose}>
      <div role="dialog" aria-label="Symbol search" className="bt-modal" style={{ width: 640 }} onPointerDown={(e) => e.stopPropagation()}>
        <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "16px 20px 10px" }}>
          <Search className="h-5 w-5" style={{ opacity: 0.7 }} />
          <input ref={input} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search symbol or company" aria-label="Search symbols"
            style={{ flex: 1, background: "transparent", outline: "none", fontSize: 18, color: "inherit", minWidth: 0 }}
            onKeyDown={(e) => {
              if (e.key === "Escape") onClose();
              else if (e.key === "Enter") {
                const first = rows[0] ?? adhoc;
                if (first) pick(first);
              }
            }} />
          {q && <button type="button" aria-label="Clear search" className="bt-tbtn" onClick={() => { setQ(""); input.current?.focus(); }}><X className="h-4 w-4" /></button>}
          <button type="button" aria-label="Close" className="bt-tbtn" onClick={onClose}><X className="h-5 w-5" /></button>
        </div>
        <div style={{ display: "flex", gap: 8, padding: "4px 20px 12px", flexWrap: "wrap" }}>
          {(["All", ...INST_CATEGORIES] as const).map((c) => (
            <button key={c} type="button" aria-pressed={cat === c} onClick={() => setCat(c)}
              style={{ height: 30, padding: "0 14px", borderRadius: 99, fontSize: 13, fontWeight: 500, background: cat === c ? "#fff" : "rgba(255,255,255,.09)", color: cat === c ? "#000" : "inherit" }}>
              {c}
            </button>
          ))}
        </div>
        <div style={{ overflowY: "auto", flex: 1, minHeight: 120, borderTop: "1px solid rgba(255,255,255,.07)" }}>
          {adhoc && cat === "All" && (
            <button type="button" className="bt-srow" onClick={() => pick(adhoc)}>
              <span className="bt-sico">{adhoc.symbol.slice(0, 1)}</span>
              <span style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 600 }}>{adhoc.symbol}</div>
                <div style={{ fontSize: 12, opacity: 0.6 }}>Use “{adhoc.symbol}” as a Yahoo Finance ticker (stocks, ETFs, anything)</div>
              </span>
              {selected.includes(adhoc.symbol) && <Check className="h-4 w-4" />}
            </button>
          )}
          {rows.length === 0 && !adhoc && <div style={{ padding: "28px 20px", textAlign: "center", opacity: 0.6, fontSize: 13.5 }}>Nothing matches “{q}”.</div>}
          {rows.map((i) => {
            const on = selected.includes(i.symbol);
            return (
              <button key={i.symbol} type="button" className="bt-srow" aria-pressed={on} onClick={() => pick(i)} style={{ opacity: !on && full ? 0.4 : 1 }}>
                <span className="bt-sico">{i.symbol.replace(/[^A-Za-z]/g, "").slice(0, 2)}</span>
                <span style={{ flex: 1, minWidth: 0, textAlign: "left" }}>
                  <div style={{ fontWeight: 600 }}>{mark(i.symbol.replace(/=F$|=X$/, ""))}</div>
                  <div style={{ fontSize: 12, opacity: 0.6, display: "flex", gap: 8, alignItems: "center" }}>
                    <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{mark(i.name)}</span>
                    <span className="bt-scat">{instrumentCategory(i.symbol)}</span>
                  </div>
                </span>
                {primary === i.symbol && <span className="bt-scat" style={{ background: "rgba(255,255,255,.16)" }}>Trading</span>}
                {on && <Check className="h-4 w-4" />}
              </button>
            );
          })}
        </div>
        {mode === "multi" && (
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "12px 20px", borderTop: "1px solid rgba(255,255,255,.08)" }}>
            <span style={{ fontSize: 12.5, opacity: 0.65 }}>{selected.length} selected{full ? ` (max ${max})` : ""} · first one is the instrument you trade</span>
            <button type="button" className="btn-primary" style={{ height: 36 }} onClick={onClose}>Done</button>
          </div>
        )}
      </div>
    </div>
  );
}
