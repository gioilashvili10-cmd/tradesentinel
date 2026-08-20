import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Pause, Play, RotateCcw } from "lucide-react";
import { recordBreathingSession } from "@/lib/stats";

type Phase = "Inhale" | "Hold" | "Exhale";
const SEQUENCE: { phase: Phase; seconds: number; instruction: string }[] = [
  { phase: "Inhale", seconds: 4, instruction: "Breathe in quietly through your nose" },
  { phase: "Hold", seconds: 7, instruction: "Hold — let your system settle" },
  { phase: "Exhale", seconds: 8, instruction: "Exhale forcefully through your mouth (whoosh)" },
];

export function BreathingExercise() {
  const [running, setRunning] = useState(false);
  const [phaseIdx, setPhaseIdx] = useState(0);
  const [remaining, setRemaining] = useState(SEQUENCE[0].seconds);
  const [cycles, setCycles] = useState(0);
  const [recorded, setRecorded] = useState(false);

  const current = SEQUENCE[phaseIdx];

  // Tick every second while running
  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => {
      setRemaining((r) => {
        if (r > 1) return r - 1;
        // advance to the next phase, always starting at that phase's own duration
        const next = (phaseIdx + 1) % SEQUENCE.length;
        setPhaseIdx(next);
        if (next === 0) setCycles((c) => c + 1);
        return SEQUENCE[next].seconds;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [running, phaseIdx]);

  // Record a single "session used" on first Start of this mount
  useEffect(() => {
    if (running && !recorded) {
      recordBreathingSession();
      setRecorded(true);
    }
  }, [running, recorded]);

  function reset() {
    setRunning(false);
    setPhaseIdx(0);
    setRemaining(SEQUENCE[0].seconds);
    setCycles(0);
  }

  // Target scale per phase. Inhale ends large, Hold stays large, Exhale ends small.
  const targetScale =
    !running ? 0.6 : current.phase === "Exhale" ? 0.6 : 1;
  const transitionDuration = !running
    ? "0.6s"
    : current.phase === "Hold"
      ? "0.4s"
      : `${current.seconds}s`;
  // Forceful exhale: fast initial release, then a long settle.
  const transitionEasing =
    current.phase === "Exhale" ? "cubic-bezier(0.16, 1, 0.3, 1)" : "ease-in-out";

  return (
    <div className="flex flex-col items-center gap-8">
      <div className="relative flex h-[340px] w-[340px] items-center justify-center sm:h-[420px] sm:w-[420px]">
        <div className="pointer-events-none absolute inset-0 animate-pulse rounded-full bg-primary/5 blur-3xl" />
        <div
          className="pointer-events-none absolute inset-8 rounded-full border border-primary/10"
          style={{ animation: "spin 30s linear infinite" }}
        />
        <div
          className="pointer-events-none absolute inset-16 rounded-full border border-primary/5"
          style={{ animation: "spin 45s linear infinite reverse" }}
        />

        <div
          className="relative flex h-56 w-56 items-center justify-center rounded-full border border-primary/40 bg-gradient-to-br from-primary/25 to-primary/5 sm:h-72 sm:w-72"
          style={{
            transform: `scale(${targetScale})`,
            transition: `transform ${transitionDuration} ${transitionEasing}`,
            boxShadow: "0 0 80px rgba(var(--theme-ui-rgb), 0.35), inset 0 0 44px rgba(var(--theme-ui-rgb), 0.12)",
          }}
        >
          <div className="text-center">
            <div className="text-xs font-semibold uppercase tracking-[0.4em] text-primary/80">
              {running ? current.phase : "Ready"}
            </div>
            <div className="mt-2 font-mono text-6xl font-semibold tabular-nums text-foreground">
              {running ? remaining : "·"}
            </div>
            <div className="mt-1 text-[10px] uppercase tracking-widest text-muted-foreground">
              {running ? `${current.seconds}s` : "Press start"}
            </div>
          </div>
        </div>
      </div>

      <div className="min-h-[2.5rem] max-w-sm text-center text-sm text-muted-foreground transition-opacity">
        {running
          ? current.instruction
          : "4s in through the nose · 7s hold · 8s forceful exhale"}
      </div>

      <div className="flex items-center gap-3">
        <Button onClick={() => setRunning((r) => !r)} size="lg" className="gap-2 font-semibold">
          {running ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
          {running ? "Pause" : "Start"}
        </Button>
        <Button onClick={reset} size="lg" variant="outline" className="gap-2">
          <RotateCcw className="h-4 w-4" /> Reset
        </Button>
      </div>

      <div className="flex items-center gap-6 text-center">
        <div>
          <div className="text-[11px] uppercase tracking-widest text-muted-foreground">Cycles</div>
          <div className="mt-1 font-mono text-xl font-semibold tabular-nums">{cycles}</div>
        </div>
        <div className="h-8 w-px bg-border" />
        <div>
          <div className="text-[11px] uppercase tracking-widest text-muted-foreground">Pattern</div>
          <div className="mt-1 font-mono text-xl font-semibold tabular-nums">4 · 7 · 8</div>
        </div>
      </div>
    </div>
  );
}
