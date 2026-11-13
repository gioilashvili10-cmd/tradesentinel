import type { ReactNode } from "react";
import { Lock, Loader2 } from "lucide-react";
import { useSubscription } from "@/hooks/useSubscription";
import { triggerRenewFlow } from "@/components/SubscriptionGate";
import { cn } from "@/lib/utils";

/** The panel shown where a Pro feature is locked. `compact` fits inside a dashboard card; the default fills a page. */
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
  const cta = sub.welcomeTrialEnded ? "Continue with Pro" : "See Pro plans";
  return (
    <div
      className={cn(
        "relative flex flex-col items-center justify-center overflow-hidden text-center",
        compact
          ? "min-h-[260px] rounded-2xl border border-border/50 bg-card/40 px-6 py-10"
          : "mx-auto my-16 w-full max-w-[460px] rounded-[28px] border border-white/[0.08] bg-[#0a0a0c] px-8 py-12 shadow-[0_50px_140px_-40px_rgba(0,0,0,0.98)] sm:px-10",
        className,
      )}
    >
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-px" style={{ background: "linear-gradient(90deg, transparent, rgba(255,255,255,0.3), transparent)" }} />
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-40" style={{ background: "radial-gradient(60% 100% at 50% 0%, rgba(255,255,255,0.06), transparent 78%)" }} />
      <span className="relative flex h-12 w-12 items-center justify-center rounded-full border border-white/15 bg-white/[0.04] text-white/80">
        <Lock className="h-5 w-5" strokeWidth={1.75} />
      </span>
      <div className="relative mt-5 text-[10.5px] font-medium uppercase tracking-[0.28em] text-muted-foreground">Pro feature</div>
      <h3 className={cn("relative mt-2 font-semibold tracking-tight", compact ? "text-lg" : "text-2xl")}>{title}</h3>
      <p className="relative mt-2 max-w-[320px] text-[13px] leading-relaxed text-muted-foreground">{blurb}</p>
      {points && points.length > 0 && !compact && (
        <ul className="relative mt-6 space-y-2 text-left text-[13px] text-foreground/80">
          {points.map((p) => (
            <li key={p} className="flex items-center gap-2.5">
              <span aria-hidden className="h-1 w-1 rounded-full bg-foreground/50" />
              {p}
            </li>
          ))}
        </ul>
      )}
      <button
        type="button"
        onClick={triggerRenewFlow}
        className="relative mt-7 inline-flex h-11 items-center justify-center rounded-full bg-white px-7 text-[13.5px] font-semibold text-black transition-[background-color,transform] duration-200 hover:bg-white/90 active:scale-[0.985]"
      >
        {cta}
      </button>
    </div>
  );
}

/**
 * Wraps a Pro feature: Pro, lifetime, admin and the card-less welcome trial see the content;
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
      <div className={cn("flex min-h-[260px] items-center justify-center rounded-2xl border border-border/40", className)}>
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      </div>
    ) : (
      <div className="flex min-h-[60vh] items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }
  if (!sub.hasProFeatures) return <ProLock title={title} blurb={blurb} points={points} compact={compact} className={className} />;
  return <>{children}</>;
}
