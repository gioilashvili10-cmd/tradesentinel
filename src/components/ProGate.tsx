import type { ReactNode } from "react";
import { Lock, Loader2 } from "lucide-react";
import { useSubscription } from "@/hooks/useSubscription";
import { triggerRenewFlow } from "@/components/SubscriptionGate";
import { PRICES } from "@/lib/billing";
import { cn } from "@/lib/utils";

/**
 * The panel shown where a Pro feature is locked (the free plan, or after the welcome trial ends): a pale card floating over a soft,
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
  const cta = sub.welcomeTrialEnded ? "Continue with Pro" : "Unlock Pro";
  return (
    <div
      className={cn(
        "pg-field relative isolate flex items-center justify-center overflow-hidden",
        compact ? "min-h-[300px] rounded-2xl border border-border/50 px-4 py-8" : "mx-auto my-10 min-h-[62vh] w-full rounded-[28px] border border-white/[0.06] px-4 py-14",
        className,
      )}
    >
      <div aria-hidden className="pg-dots" />
      <div aria-hidden className="pg-streaks"><i /><i /><i /><i /><i /></div>
      <div className={cn("pg-card relative", compact ? "w-full max-w-[400px] p-6" : "w-full max-w-[440px] p-8")}>
        <span className="pg-chip"><Lock className="h-3 w-3" strokeWidth={2.2} />Pro</span>
        <h3 className={cn("pg-title mt-4 w-fit max-w-full font-semibold tracking-tight", compact ? "text-[21px]" : "text-[26px]")} style={{ ["--d" as string]: "120ms" }}>{title}</h3>
        <p className="pg-blurb mt-2 text-[14.5px] leading-relaxed" style={{ ["--d" as string]: "260ms" }}>{blurb}</p>
        {points && points.length > 0 && !compact && (
          <ul className="mt-5 space-y-2 text-[13.5px]">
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
