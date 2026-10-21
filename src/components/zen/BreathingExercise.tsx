import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Pause, Play, RotateCcw } from "lucide-react";
import { recordBreathingSession } from "@/lib/stats";

type Phase = "Inhale" | "Hold" | "Exhale";
const SEQUENCE: { phase: Phase; seconds: number; instruction: string }[] = [
  { phase: "Inhale", seconds: 4, instruction: "Breathe in quietly through your nose" },
  { phase: "Hold", seconds: 7, instruction: "Hold — let your system settle" },
  { phase: "Exhale", seconds: 8, instruction: "Exhale forcefully through your mouth (whoosh)" },
];
const TOTAL_SECONDS = SEQUENCE.reduce((s, p) => s + p.seconds, 0);

const RING = 2 * Math.PI * 132;

/** Eased scale for the orb: 0 = fully contracted, 1 = fully expanded. */
function orbProgress(phase: Phase, t: number) {
  if (phase === "Inhale") return 1 - Math.pow(1 - t, 3); // ease-out swell
  if (phase === "Hold") return 1;
  return Math.pow(1 - t, 1.6); // forceful release, long settle
}

export function BreathingExercise() {
  const [running, setRunning] = useState(false);
  const [phaseIdx, setPhaseIdx] = useState(0);
  const [progress, setProgress] = useState(0); // 0..1 within the current phase
  const [cycles, setCycles] = useState(0);
  const [recorded, setRecorded] = useState(false);

  const phaseIdxRef = useRef(0);
  const startedAtRef = useRef(0);
  const elapsedRef = useRef(0);

  const current = SEQUENCE[phaseIdx];
  const remaining = Math.max(0, Math.ceil(current.seconds * (1 - progress)));

  // rAF loop: buttery-smooth 60fps progress instead of a 1s tick.
  useEffect(() => {
    if (!running) return;
    let raf = 0;
    startedAtRef.current = performance.now() - elapsedRef.current * 1000;

    const loop = (now: number) => {
      const elapsed = (now - startedAtRef.current) / 1000;
      const dur = SEQUENCE[phaseIdxRef.current].seconds;
      if (elapsed >= dur) {
        const next = (phaseIdxRef.current + 1) % SEQUENCE.length;
        phaseIdxRef.current = next;
        setPhaseIdx(next);
        if (next === 0) setCycles((c) => c + 1);
        startedAtRef.current = now;
        elapsedRef.current = 0;
        setProgress(0);
      } else {
        elapsedRef.current = elapsed;
        setProgress(elapsed / dur);
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [running]);

  useEffect(() => {
    if (running && !recorded) {
      recordBreathingSession();
      setRecorded(true);
    }
  }, [running, recorded]);

  function reset() {
    setRunning(false);
    phaseIdxRef.current = 0;
    elapsedRef.current = 0;
    setPhaseIdx(0);
    setProgress(0);
    setCycles(0);
  }

  const swell = running ? orbProgress(current.phase, progress) : 0;
  const scale = 0.58 + swell * 0.42;
  const glow = 0.18 + swell * 0.45;

  // Cycle-wide ring progress so the whole 19s breath reads at a glance.
  const cycleProgress = useMemo(() => {
    const before = SEQUENCE.slice(0, phaseIdx).reduce((s, p) => s + p.seconds, 0);
    return (before + current.seconds * progress) / TOTAL_SECONDS;
  }, [phaseIdx, progress, current.seconds]);

  return (
    <div className="flex flex-col items-center gap-8">
      <div className="relative flex h-[340px] w-[340px] items-center justify-center sm:h-[420px] sm:w-[420px]">
        {/* ambient aurora */}
        <div
          className="pointer-events-none absolute inset-0 rounded-full blur-3xl"
          style={{
            background:
              "radial-gradient(circle at 50% 50%, rgba(var(--theme-ui-rgb),0.20), transparent 68%)",
            opacity: 0.35 + swell * 0.5,
            animation: "zen-aurora 14s ease-in-out infinite",
            transition: "opacity 0.4s linear",
          }}
        />

        {/* slow orbital rings */}
        <div
          className="pointer-events-none absolute inset-6 rounded-full border border-primary/10"
          style={{ animation: "spin 34s linear infinite" }}
        />
        <div
          className="pointer-events-none absolute inset-14 rounded-full border border-primary/[0.07]"
          style={{ animation: "spin 52s linear infinite reverse" }}
        />
        <div
          className="pointer-events-none absolute inset-2 rounded-full"
          style={{
            background:
              "conic-gradient(from 0deg, transparent 0deg, rgba(var(--theme-ui-rgb),0.10) 40deg, transparent 90deg)",
            animation: "spin 8s linear infinite",
            opacity: running ? 1 : 0.35,
          }}
        />

        {/* expanding pulse rings on each exhale */}
        {running && current.phase === "Exhale" && (
          <>
            <span className="zen-ripple pointer-events-none absolute inset-10 rounded-full border border-primary/30" />
            <span
              className="zen-ripple pointer-events-none absolute inset-10 rounded-full border border-primary/20"
              style={{ animationDelay: "0.9s" }}
            />
          </>
        )}

        {/* cycle progress ring */}
        <svg
          viewBox="0 0 300 300"
          className="pointer-events-none absolute inset-0 h-full w-full -rotate-90"
          aria-hidden
        >
          <circle
            cx="150"
            cy="150"
            r="132"
            fill="none"
            stroke="rgba(var(--theme-ui-rgb),0.10)"
            strokeWidth="2"
          />
          <circle
            cx="150"
            cy="150"
            r="132"
            fill="none"
            stroke="rgb(var(--theme-ui-rgb))"
            strokeWidth="3"
            strokeLinecap="round"
            strokeDasharray={RING}
            strokeDashoffset={RING * (1 - (running ? cycleProgress : 0))}
            style={{
              filter: "drop-shadow(0 0 6px rgba(var(--theme-ui-rgb),calc(0.55*var(--glow))))",
              opacity: running ? 1 : 0.25,
              transition: running ? "none" : "stroke-dashoffset 0.5s ease-out",
            }}
          />
        </svg>

        {/* the orb */}
        <div
          className="relative flex h-56 w-56 items-center justify-center rounded-full border border-primary/40 bg-gradient-to-br from-primary/25 to-primary/5 sm:h-72 sm:w-72"
          style={{
            transform: `scale(${scale})`,
            boxShadow: `0 0 ${60 + swell * 70}px rgba(var(--theme-ui-rgb), calc(${glow}*var(--glow))), inset 0 0 ${
              36 + swell * 40
            }px rgba(var(--theme-ui-rgb), calc(${0.10 + swell * 0.14}*var(--glow)))`,
            animation: running ? "none" : "zen-idle-breathe 6s ease-in-out infinite",
          }}
        >
          <div
            className="pointer-events-none absolute inset-0 rounded-full opacity-60"
            style={{
              background:
                "radial-gradient(circle at 32% 26%, rgba(255,255,255,0.16), transparent 55%)",
            }}
          />
          <div key={phaseIdx} className="zen-phase-in text-center">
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

      {/* phase timeline */}
      <div className="flex w-full max-w-sm items-center gap-2">
        {SEQUENCE.map((p, i) => {
          const active = running && i === phaseIdx;
          const done = running && i < phaseIdx;
          return (
            <div key={p.phase} className="flex-1" style={{ flexGrow: p.seconds }}>
              <div className="h-1.5 overflow-hidden rounded-full bg-primary/10">
                <div
                  className="h-full rounded-full bg-primary"
                  style={{
                    width: done ? "100%" : active ? `${progress * 100}%` : "0%",
                    boxShadow: active
                      ? "0 0 12px rgba(var(--theme-ui-rgb),calc(0.7*var(--glow)))"
                      : "none",
                  }}
                />
              </div>
              <div
                className="mt-2 text-center text-[10px] uppercase tracking-widest transition-colors"
                style={{ color: active ? "rgb(var(--theme-ui-rgb))" : undefined }}
              >
                <span className={active ? "font-semibold" : "text-muted-foreground"}>
                  {p.phase} {p.seconds}s
                </span>
              </div>
            </div>
          );
        })}
      </div>

      <div
        key={`copy-${running ? phaseIdx : "idle"}`}
        className="zen-phase-in min-h-[2.5rem] max-w-sm text-center text-sm text-muted-foreground"
      >
        {running
          ? current.instruction
          : "4s in through the nose · 7s hold · 8s forceful exhale"}
      </div>

      <div className="flex items-center gap-3">
        <Button
          onClick={() => setRunning((r) => !r)}
          size="lg"
          className="group gap-2 font-semibold transition-transform hover:scale-[1.03] active:scale-95"
        >
          {running ? (
            <Pause className="h-4 w-4" />
          ) : (
            <Play className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
          )}
          {running ? "Pause" : "Start"}
        </Button>
        <Button
          onClick={reset}
          size="lg"
          variant="outline"
          className="group gap-2 transition-transform hover:scale-[1.03] active:scale-95"
        >
          <RotateCcw className="h-4 w-4 transition-transform duration-500 group-hover:-rotate-180" />{" "}
          Reset
        </Button>
      </div>

      <div className="flex items-center gap-6 text-center">
        <div>
          <div className="text-[11px] uppercase tracking-widest text-muted-foreground">Cycles</div>
          <div
            key={cycles}
            className="zen-num-pop mt-1 font-mono text-xl font-semibold tabular-nums"
          >
            {cycles}
          </div>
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
