import type { ReactNode } from "react";

/**
 * Minimal loading mark: one hairline track, one soft arc turning on it, a quiet label.
 * Keeps moving in performance mode (plain `animate-spin`).
 */
export function BrandLoader({ size = 40, label }: { size?: number; label?: string }) {
  const mask = "radial-gradient(farthest-side, transparent calc(100% - 1.5px), #000 calc(100% - 1px))";
  return (
    <div className="flex flex-col items-center gap-4" role="status" aria-live="polite" aria-label={label ?? "Loading"}>
      <div className="relative" style={{ width: size, height: size }}>
        <div className="absolute inset-0 rounded-full" style={{ WebkitMask: mask, mask, background: "rgba(255,255,255,0.10)" }} />
        <div
          className="absolute inset-0 animate-spin rounded-full"
          style={{
            WebkitMask: mask,
            mask,
            animationDuration: "0.95s",
            animationTimingFunction: "cubic-bezier(0.55, 0.15, 0.45, 0.85)",
            background: "conic-gradient(from 0deg, transparent 0%, transparent 62%, rgba(var(--theme-ui-rgb),0.9) 100%)",
          }}
        />
      </div>
      {label && (
        <div className="animate-pulse text-[0.625rem] font-medium uppercase tracking-[0.32em] text-foreground/45" style={{ animationDuration: "2.2s" }}>{label}</div>
      )}
    </div>
  );
}

/** Frosted backdrop (pass the positioning, e.g. "fixed inset-0" or "relative min-h-[60vh]") with two soft, theme-tinted glows — used behind the loader instead of flat black. */
export function BlurBackdrop({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div className={`flex items-center justify-center overflow-hidden ${className}`} aria-busy="true">
      <div className="pointer-events-none absolute -left-24 top-[18%] h-[22.5rem] w-[22.5rem] rounded-full opacity-60 blur-[5.625rem]" style={{ background: "rgba(var(--theme-ui-rgb),0.16)" }} />
      <div className="pointer-events-none absolute -right-20 bottom-[12%] h-[20rem] w-[20rem] rounded-full opacity-50 blur-[6.25rem]" style={{ background: "rgba(var(--theme-ui-rgb),0.10)" }} />
      <div className="absolute inset-0 backdrop-blur-2xl" style={{ background: "rgba(var(--bg-rgb, 0,0,0),0.35)" }} />
      <div className="relative">{children}</div>
    </div>
  );
}
