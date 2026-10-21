import { Plus, ShieldAlert } from "lucide-react";
import { useIsMobile } from "@/hooks/use-mobile";

interface Props {
  onLogTrade: () => void;
  /** Number of trades with no discipline review yet. */
  unreviewed?: number;
  onReview?: () => void;
}

/**
 * Thumb-reachable sticky bar on mobile only. Desktop keeps the header button.
 */
export function MobileActionBar({ onLogTrade, unreviewed = 0, onReview }: Props) {
  const isMobile = useIsMobile();
  if (!isMobile) return null;

  return (
    <div
      className="fixed inset-x-0 bottom-0 z-40 border-t border-border/60 bg-background/90 px-3 pt-2.5 backdrop-blur-xl md:hidden"
      style={{ paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 0.625rem)" }}
    >
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
        <button
          type="button"
          onClick={onLogTrade}
          className="inline-flex h-11 min-w-0 items-center justify-center gap-2 rounded-xl bg-primary text-sm font-bold text-primary-foreground shadow-[0_0_24px_-6px_rgba(var(--theme-ui-rgb),calc(0.7*var(--glow)))] active:scale-[0.99]"
        >
          <Plus className="h-4 w-4 shrink-0" /> Log trade
        </button>
        {unreviewed > 0 && onReview && (
          <button
            type="button"
            onClick={onReview}
            className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-xl border border-destructive/40 bg-destructive/10 px-3 text-xs font-semibold text-destructive"
          >
            <ShieldAlert className="h-4 w-4" />
            <span className="metric-num tabular-nums">{unreviewed}</span>
            <span className="hidden xs:inline">to review</span>
          </button>
        )}
      </div>
    </div>
  );
}
