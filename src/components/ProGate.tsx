import { useEffect, useRef, type ReactNode } from "react";
import { Gem, Lock, Loader2 } from "lucide-react";
import { useSubscription } from "@/hooks/useSubscription";
import { triggerRenewFlow } from "@/components/SubscriptionGate";
import { PRICES } from "@/lib/billing";
import { cn } from "@/lib/utils";

/**
 * The panel shown where a Realm+ feature is locked (the free plan, or after the welcome trial ends): a pale card floating over a soft,
 * blurred field, with a raised black key to unlock. `compact` fits inside a dashboard card; the default fills a page.
 */
export function ProLock({
  title,
  blurb,
  points,
  compact = false,
  className,
}: {
  title: string;
  blurb: string;
  points?: string[];
  compact?: boolean;
  className?: string;
}) {
  const sub = useSubscription();
  const cta = sub.welcomeTrialEnded ? "Continue with Realm+" : "Unlock Realm+";
  const fieldRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const tiltRef = useRef<HTMLDivElement>(null);

  // The card is a real slab in 3D: it leans towards the pointer, the light on its face follows the pointer, and the chip, words and
  // key sit at different depths so they shift against each other. Only CSS variables change (no React re-render); touch and
  // reduced-motion get the still, slowly swaying card.
  useEffect(() => {
    const field = fieldRef.current, stage = stageRef.current, tilt = tiltRef.current;
    if (!field || !stage || !tilt) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0, nx = 0, ny = 0, live = false;
    const clamp = (v: number) => Math.max(-1, Math.min(1, v));
    const apply = () => {
      raf = 0;
      tilt.style.setProperty("--ry", `${(nx * 12).toFixed(2)}deg`);
      tilt.style.setProperty("--rx", `${(-ny * 9).toFixed(2)}deg`);
      tilt.style.setProperty("--gx", `${((nx * 0.5 + 0.5) * 100).toFixed(1)}%`);
      tilt.style.setProperty("--gy", `${((ny * 0.5 + 0.5) * 100).toFixed(1)}%`);
      tilt.style.setProperty("--sx", `${(-nx * 9).toFixed(1)}px`);
      tilt.style.setProperty("--sy", `${(7 - ny * 7).toFixed(1)}px`);
      field.classList.toggle("is-live", live);
    };
    const onMove = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      const r = stage.getBoundingClientRect();
      nx = clamp((e.clientX - (r.left + r.width / 2)) / (r.width * 0.8));
      ny = clamp((e.clientY - (r.top + r.height / 2)) / (r.height * 0.8));
      live = true;
      if (!raf) raf = requestAnimationFrame(apply);
    };
    const onLeave = () => { nx = 0; ny = 0; live = false; if (!raf) raf = requestAnimationFrame(apply); };
    field.addEventListener("pointermove", onMove);
    field.addEventListener("pointerleave", onLeave);
    return () => {
      field.removeEventListener("pointermove", onMove);
      field.removeEventListener("pointerleave", onLeave);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <div
      ref={fieldRef}
      className={cn(
        "pg-field relative isolate flex items-center justify-center overflow-hidden",
        compact ? "min-h-[18.75rem] rounded-2xl border border-border/50 px-4 py-8" : "mx-auto my-10 min-h-[62vh] w-full rounded-[1.75rem] border border-white/[0.06] px-4 py-14",
        className,
      )}
    >
      <div aria-hidden className="pg-dots" />
      <div aria-hidden className="pg-streaks"><i /><i /><i /><i /><i /></div>
      <div ref={stageRef} className={cn("pg-stage relative w-full", compact ? "max-w-[25rem]" : "max-w-[27.5rem]")}>
        <div aria-hidden className="pg-halo" />
        <div className="pg-float">
          <div ref={tiltRef} className="pg-tilt">
            <div aria-hidden className="pg-edge"><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /></div>
            <div className={cn("pg-card relative", compact ? "p-6" : "p-8")}>
              <div aria-hidden className="pg-glare" />
              <div aria-hidden className="pg-medal-shadow" />
              <div aria-hidden className="pg-medal"><Lock className="h-[1.0625rem] w-[1.0625rem]" strokeWidth={2.3} /></div>
              <span className="pg-chip"><Gem className="h-3 w-3" strokeWidth={2.2} />Realm+</span>
              <h3 className={cn("pg-title mt-4 w-fit max-w-full font-semibold tracking-tight", compact ? "text-[1.3125rem]" : "text-[1.625rem]")} style={{ ["--d" as string]: "120ms" }}>{title}</h3>
              <p className="pg-blurb mt-2 text-[0.90625rem] leading-relaxed" style={{ ["--d" as string]: "260ms" }}>{blurb}</p>
              {points && points.length > 0 && !compact && (
                <ul className="mt-5 space-y-2 text-[0.84375rem]">
                  {points.map((p, i) => (
                    <li key={p} className="pg-pt flex items-center gap-2.5" style={{ ["--d" as string]: `${400 + i * 110}ms` }}>
                      <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-[#0b0b0c]/70" />
                      {p}
                    </li>
                  ))}
                </ul>
              )}
              <button type="button" onClick={triggerRenewFlow} className="pg-key mt-6">
                <span className="relative z-10">{cta} · ${PRICES.monthly}/mo</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Wraps a Realm+ feature: Realm+, lifetime, admin and the card-less welcome trial see the content;
 * everyone else sees the lock. While the plan is still loading nothing flashes either way.
 */
export function ProGate({
  children,
  title,
  blurb,
  points,
  compact,
  className,
}: {
  children: ReactNode;
  title: string;
  blurb: string;
  points?: string[];
  compact?: boolean;
  className?: string;
}) {
  const sub = useSubscription();
  if (sub.loading) {
    return compact ? (
      <div className={cn("late-in flex min-h-[16.25rem] items-center justify-center rounded-2xl border border-border/40", className)}>
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      </div>
    ) : (
      <div className="late-in flex min-h-[60vh] items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }
  if (!sub.hasProFeatures) return <ProLock title={title} blurb={blurb} points={points} compact={compact} className={className} />;
  return <>{children}</>;
}
