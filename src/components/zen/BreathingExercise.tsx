import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Pause, Play, RotateCcw } from "lucide-react";

type Phase = "Inhale" | "Hold" | "Exhale";
const SEQUENCE: { phase: Phase; seconds: number }[] = [
  { phase: "Inhale", seconds: 4 },
  { phase: "Hold", seconds: 8 },
  { phase: "Exhale", seconds: 4 },
];

export function BreathingExercise() {
  const [running, setRunning] = useState(false);
  const [phaseIdx, setPhaseIdx] = useState(0);
  const [remaining, setRemaining] = useState(SEQUENCE[0].seconds);
  const [cycles, setCycles] = useState(0);
  const startRef = useRef<number | null>(null);

  const current = SEQUENCE[phaseIdx];

  useEffect(() => {
    if (!running) return;
    startRef.current = Date.now();
    const tick = setInterval(() => {
      setRemaining((r) => {
        if (r > 1) return r - 1;
        // advance phase
        setPhaseIdx((p) => {
          const next = (p + 1) % SEQUENCE.length;
          if (next === 0) setCycles((c) => c + 1);
          return next;
        });
        return 0;
      });
    }, 1000);
    return () => clearInterval(tick);
  }, [running]);

  useEffect(() => {
    setRemaining(SEQUENCE[phaseIdx].seconds);
  }, [phaseIdx]);

  function reset() {
    setRunning(false);
    setPhaseIdx(0);
    setRemaining(SEQUENCE[0].seconds);
    setCycles(0);
  }

  // Scale & color per phase
  const scale =
    current.phase === "Inhale"
      ? 1.0
      : current.phase === "Hold"
        ? 1.0
        : 0.55;
  const initialScale = current.phase === "Inhale" ? 0.55 : current.phase === "Exhale" ? 1.0 : 1.0;
  const duration = current.seconds;

  return (
    <div className="flex flex-col items-center gap-8">
      <div className="relative flex h-[340px] w-[340px] items-center justify-center sm:h-[420px] sm:w-[420px]">
        {/* Ambient pulse rings */}
        <div className="pointer-events-none absolute inset-0 animate-pulse rounded-full bg-primary/5 blur-3xl" />
        <div
          className="pointer-events-none absolute inset-8 rounded-full border border-primary/10"
          style={{ animation: "spin 30s linear infinite" }}
        />
        <div
          className="pointer-events-none absolute inset-16 rounded-full border border-primary/5"
          style={{ animation: "spin 45s linear infinite reverse" }}
        />

        {/* Breathing circle */}
        <div
          key={`${phaseIdx}-${running}`}
          className="relative flex h-56 w-56 items-center justify-center rounded-full border border-primary/40 bg-gradient-to-br from-primary/25 to-primary/5 shadow-[0_0_80px_oklch(0.85_0.22_145/0.35)] sm:h-72 sm:w-72"
          style={
            running
              ? {
                  animation: `breath-${phaseIdx} ${duration}s ease-in-out forwards`,
                  transform: `scale(${initialScale})`,
                }
              : { transform: "scale(0.78)" }
          }
        >
          <div className="text-center">
            <div className="text-xs font-semibold uppercase tracking-[0.4em] text-primary/80">
              {running ? current.phase : "Ready"}
            </div>
            <div className="mt-2 font-mono text-6xl font-semibold tabular-nums text-foreground">
              {running ? remaining : "·"}
            </div>
          </div>
        </div>

        <style>{`
          @keyframes breath-0 { from { transform: scale(0.55); } to { transform: scale(1); } }
          @keyframes breath-1 { from { transform: scale(1); } to { transform: scale(1); } }
          @keyframes breath-2 { from { transform: scale(1); } to { transform: scale(0.55); } }
        `}</style>
      </div>

      <div className="flex items-center gap-3">
        <Button
          onClick={() => setRunning((r) => !r)}
          size="lg"
          className="gap-2 font-semibold"
        >
          {running ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
          {running ? "Pause" : "Start"}
        </Button>
        <Button onClick={reset} size="lg" variant="outline" className="gap-2">
          <RotateCcw className="h-4 w-4" /> Reset
        </Button>
      </div>

      <div className="flex items-center gap-6 text-center">
        <div>
          <div className="text-[11px] uppercase tracking-widest text-muted-foreground">
            Cycles
          </div>
          <div className="mt-1 font-mono text-xl font-semibold tabular-nums">{cycles}</div>
        </div>
        <div className="h-8 w-px bg-border" />
        <div>
          <div className="text-[11px] uppercase tracking-widest text-muted-foreground">
            Pattern
          </div>
          <div className="mt-1 font-mono text-xl font-semibold tabular-nums">4 · 8 · 4</div>
        </div>
      </div>
    </div>
  );
}
