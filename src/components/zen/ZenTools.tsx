import { useEffect, useMemo, useRef, useState } from "react";
import { syncedSet } from "@/lib/storage";
import { Button } from "@/components/ui/button";
import { CheckCircle2, Circle, Pause, Play, RotateCcw, ShieldCheck, Timer } from "lucide-react";
import { loadTrades } from "@/lib/trades";

const ITEMS = [
  "My higher-timeframe bias is clear",
  "This setup is in my plan (not a feeling)",
  "Stop loss and size are set — risk is fixed",
  "No news in the next 15 minutes (or I accept it)",
  "I'm calm: not chasing, not revenge trading",
];
const KEY = "zen-pretrade-v1";

/** A short ritual to run before every entry. Resets itself each day. */
export function PreTradeChecklist() {
  const nowD = new Date();
  const day = `${nowD.getFullYear()}-${String(nowD.getMonth() + 1).padStart(2, "0")}-${String(nowD.getDate()).padStart(2, "0")}`; // local day (UTC would reset the list at 04:00 in Tbilisi)
  const [done, setDone] = useState<boolean[]>(() => ITEMS.map(() => false));
  useEffect(() => {
    try {
      const v = JSON.parse(localStorage.getItem(KEY) || "null");
      if (v?.day === day && Array.isArray(v.done) && v.done.length === ITEMS.length) setDone(v.done);
    } catch { /* ignore */ }
  }, [day]);
  const set = (next: boolean[]) => {
    setDone(next);
    try { syncedSet(KEY, JSON.stringify({ day, done: next })); } catch { /* ignore */ }
  };
  const n = done.filter(Boolean).length;
  const ready = n === ITEMS.length;
  return (
    <div>
      <div className="mb-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-sm font-semibold uppercase tracking-widest text-muted-foreground">
          <ShieldCheck className="h-4 w-4 text-primary" /> Pre-trade check
        </div>
        <button type="button" onClick={() => set(ITEMS.map(() => false))} className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
          <RotateCcw className="h-3.5 w-3.5" /> Reset
        </button>
      </div>
      <div className="space-y-2">
        {ITEMS.map((label, i) => (
          <button
            key={label}
            type="button"
            onClick={() => set(done.map((d, j) => (j === i ? !d : d)))}
            className={`flex w-full items-center gap-3 rounded-xl border px-4 py-3 text-left text-sm transition-colors ${done[i] ? "border-primary/40 bg-primary/10 text-foreground" : "border-border/60 bg-background/40 text-foreground/80 hover:border-primary/30"}`}
          >
            {done[i] ? <CheckCircle2 className="h-5 w-5 shrink-0 text-primary" /> : <Circle className="h-5 w-5 shrink-0 text-muted-foreground/60" />}
            {label}
          </button>
        ))}
      </div>
      <div className={`mt-4 rounded-xl border px-4 py-3 text-sm font-medium ${ready ? "border-primary/40 bg-primary/10 text-primary" : "border-border/60 bg-background/40 text-muted-foreground"}`}>
        {ready ? "All clear — take the trade by the plan." : `${n} / ${ITEMS.length} checked — don't enter until all five are true.`}
      </div>
    </div>
  );
}

const PRESETS = [5, 10, 15, 30];

/** Cool-down timer; suggests a break after consecutive losses. */
export function CooldownTimer() {
  const [mins, setMins] = useState(10);
  const [left, setLeft] = useState(10 * 60);
  const [running, setRunning] = useState(false);
  const endRef = useRef(0);
  const [lossStreak, setLossStreak] = useState(0);
  useEffect(() => {
    const ts = loadTrades().slice().sort((a, b) => (a.datetime < b.datetime ? 1 : -1));
    let n = 0;
    for (const t of ts) { if (t.returned < 0) n++; else if (t.returned > 0) break; }
    setLossStreak(n);
  }, []);
  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      const l = Math.max(0, Math.round((endRef.current - Date.now()) / 1000));
      setLeft(l);
      if (l === 0) setRunning(false);
    }, 250);
    return () => window.clearInterval(id);
  }, [running]);
  const start = () => { endRef.current = Date.now() + (left > 0 ? left : mins * 60) * 1000; if (left === 0) setLeft(mins * 60); setRunning(true); };
  const pick = (m: number) => { setMins(m); setLeft(m * 60); setRunning(false); };
  const mm = String(Math.floor(left / 60)).padStart(2, "0"), ss = String(left % 60).padStart(2, "0");
  const pct = useMemo(() => 1 - left / (mins * 60), [left, mins]);
  return (
    <div>
      <div className="mb-4 flex items-center gap-2 text-sm font-semibold uppercase tracking-widest text-muted-foreground">
        <Timer className="h-4 w-4 text-primary" /> Cool-down
      </div>
      {lossStreak >= 2 && (
        <div className="mb-4 rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {lossStreak} losses in a row — step away before the next entry.
        </div>
      )}
      <div className="flex flex-col items-center gap-4 py-2">
        <div className="metric-num text-6xl font-bold tabular-nums tracking-tight">{mm}:{ss}</div>
        <div className="h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-foreground/10">
          <div className="h-full rounded-full bg-primary transition-[width] duration-300" style={{ width: `${Math.round(pct * 100)}%` }} />
        </div>
        <div className="flex flex-wrap justify-center gap-2">
          {PRESETS.map((m) => (
            <button key={m} type="button" onClick={() => pick(m)} className={`rounded-full border px-3.5 py-1 text-xs font-medium ${mins === m ? "border-primary/50 bg-primary/15 text-primary" : "border-border/60 text-muted-foreground hover:text-foreground"}`}>{m} min</button>
          ))}
        </div>
        <div className="flex gap-2">
          {running ? (
            <Button variant="outline" onClick={() => setRunning(false)}><Pause className="h-4 w-4" /> Pause</Button>
          ) : (
            <Button onClick={start}><Play className="h-4 w-4" /> {left === 0 ? "Restart" : "Start"}</Button>
          )}
          <Button variant="outline" onClick={() => pick(mins)}><RotateCcw className="h-4 w-4" /> Reset</Button>
        </div>
        <p className="text-center text-xs text-muted-foreground">Stand up, drink water, no charts. Then do one breathing round below.</p>
      </div>
    </div>
  );
}
