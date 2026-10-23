/**
 * Brand loading indicator: a glowing comet ring, a slower counter-rotating dashed ring and a
 * pulsing core. Uses `animate-spin` / `animate-pulse` so it keeps moving even in performance mode.
 */
export function BrandLoader({ size = 56, label }: { size?: number; label?: string }) {
  const ring = {
    WebkitMask: "radial-gradient(farthest-side, transparent calc(100% - 3px), #000 calc(100% - 2.5px))",
    mask: "radial-gradient(farthest-side, transparent calc(100% - 3px), #000 calc(100% - 2.5px))",
  } as const;
  return (
    <div className="flex flex-col items-center gap-5" role="status" aria-live="polite">
      <div className="relative" style={{ width: size, height: size }}>
        {/* soft halo */}
        <div
          className="absolute -inset-3 rounded-full"
          style={{ background: "radial-gradient(closest-side, rgba(var(--theme-ui-rgb),calc(0.28*var(--glow))), transparent 70%)" }}
        />
        {/* comet ring */}
        <div
          className="absolute inset-0 animate-spin rounded-full"
          style={{
            ...ring,
            animationDuration: "1.1s",
            background: "conic-gradient(from 0deg, transparent 0%, transparent 40%, rgba(var(--theme-ui-rgb),0.15) 55%, rgba(var(--theme-ui-rgb),1) 100%)",
            filter: "drop-shadow(0 0 6px rgba(var(--theme-ui-rgb),calc(0.8*var(--glow))))",
          }}
        />
        {/* inner dashed ring, reverse */}
        <div
          className="absolute inset-[22%] animate-spin rounded-full border border-dashed border-primary/40"
          style={{ animationDuration: "3.2s", animationDirection: "reverse" }}
        />
        {/* core */}
        <div
          className="absolute left-1/2 top-1/2 h-2 w-2 -translate-x-1/2 -translate-y-1/2 animate-pulse rounded-full bg-primary"
          style={{ boxShadow: "0 0 12px rgba(var(--theme-ui-rgb),calc(0.9*var(--glow)))" }}
        />
      </div>
      <div className="text-[11px] font-semibold uppercase tracking-[0.4em] text-foreground/70">{label ?? "Trade Sentinel"}</div>
    </div>
  );
}
