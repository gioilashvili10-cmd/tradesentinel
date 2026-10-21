export function RoutePendingScreen() {
  return (
    <div
      className="flex min-h-[60vh] w-full items-center justify-center"
      aria-live="polite"
      aria-busy="true"
    >
      <div className="flex flex-col items-center gap-4">
        <div
          className="h-10 w-10 animate-spin rounded-full border-[3px] border-primary/20 border-t-primary"
          style={{ boxShadow: "0 0 24px rgba(var(--theme-ui-rgb),calc(0.35*var(--glow)))" }}
        />
        <div className="text-[10px] font-semibold uppercase tracking-[0.35em] text-primary/80">
          Loading
        </div>
      </div>
    </div>
  );
}
