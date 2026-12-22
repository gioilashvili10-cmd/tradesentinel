import { formatRemaining, useTiltLock } from "@/lib/tilt";
import { ShieldAlert } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

const AFFIRMATIONS = [
  "Step away from the screen. One bad trade does not define your edge.",
  "Capital preserved today is capital deployed on A+ setups tomorrow.",
  "Revenge trading is the most expensive emotion in markets. Breathe.",
  "Your plan exists for moments like this. Trust the process, not the impulse.",
  "The next great setup will come. You do not have to catch this one.",
];

export function TiltLockOverlay() {
  const { locked, remainingMs } = useTiltLock();
  const [idx, setIdx] = useState(0);
  const affirmation = useMemo(() => AFFIRMATIONS[idx % AFFIRMATIONS.length], [idx]);

  useEffect(() => {
    if (!locked) return;
    const id = setInterval(() => setIdx((i) => i + 1), 7000);
    return () => clearInterval(id);
  }, [locked]);

  if (!locked) return null;

  return (
    <div className="fixed inset-0 z-[100] flex justify-center overflow-y-auto py-3 bg-background/95 backdrop-blur-xl">
      <div
        className="pointer-events-none absolute inset-0 opacity-60"
        style={{
          background:
            "radial-gradient(ellipse 50% 50% at 50% 50%, rgba(var(--theme-ui-rgb),0.10), transparent 70%)",
        }}
      />
      <div
        className="relative mx-4 my-auto h-fit w-full max-w-xl rounded-2xl border border-primary/30 bg-card/80 p-8 text-center"
        style={{ boxShadow: "0 0 3.75rem rgba(var(--theme-ui-rgb),calc(0.15*var(--glow)))" }}
      >
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full border border-primary/40 bg-primary/10 text-primary">
          <ShieldAlert className="h-8 w-8 animate-pulse" />
        </div>
        <div className="mt-4 text-xs font-semibold uppercase tracking-[0.3em] text-primary">
          Circuit Breaker Active
        </div>
        <h2 className="mt-3 text-2xl font-semibold tracking-tight">
          Take a breath. The market will wait.
        </h2>
        <p className="mx-auto mt-4 max-w-md text-sm leading-relaxed text-muted-foreground transition-opacity duration-700">
          {affirmation}
        </p>
        <div className="mt-8">
          <div className="text-[0.6875rem] uppercase tracking-widest text-muted-foreground">
            Access restored in
          </div>
          <div className="mt-2 font-mono text-6xl font-semibold tabular-nums text-primary tracking-tight">
            {formatRemaining(remainingMs)}
          </div>
        </div>
        <div className="mt-8 text-[0.6875rem] text-muted-foreground/70">
          Trading is blocked while this timer runs. Walk. Stretch. Hydrate.
        </div>
      </div>
    </div>
  );
}
