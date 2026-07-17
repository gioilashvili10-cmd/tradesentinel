export function RoutePendingScreen() {
  return (
    <div
      className="flex min-h-[60vh] w-full items-center justify-center"
      aria-live="polite"
      aria-busy="true"
    >
      <div className="flex flex-col items-center gap-4">
        <div
          className="h-10 w-10 animate-spin rounded-full border-[3px] border-emerald-500/20 border-t-emerald-400"
          style={{ boxShadow: "0 0 24px rgba(16,185,129,0.35)" }}
        />
        <div className="text-[10px] font-semibold uppercase tracking-[0.35em] text-emerald-400/80">
          Loading
        </div>
      </div>
    </div>
  );
}
