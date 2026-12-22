import type { TradeStatus } from "@/lib/trades";
import { Check, Minus, PieChart, X } from "lucide-react";

interface Props {
  status: TradeStatus;
  size?: "sm" | "md" | "lg";
  withLabel?: boolean;
  className?: string;
}

const SIZE = {
  sm: "h-6 w-6",
  md: "h-8 w-8",
  lg: "h-10 w-10",
};
const ICON = { sm: "h-3 w-3", md: "h-4 w-4", lg: "h-5 w-5" };

export function OutcomeBadge({ status, size = "md", withLabel, className = "" }: Props) {
  const conf = getConf(status);
  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <span
        className={`inline-flex items-center justify-center rounded-full border-2 text-white ${SIZE[size]} ${conf.cls}`}
        style={{ boxShadow: conf.glow }}
        aria-label={status}
      >
        {conf.icon === "check" && <Check className={`${ICON[size]} stroke-[3]`} />}
        {conf.icon === "x" && <X className={`${ICON[size]} stroke-[3]`} />}
        {conf.icon === "minus" && <Minus className={`${ICON[size]} stroke-[3]`} />}
      {conf.icon === "pie" && <PieChart className={`${ICON[size]} stroke-[3]`} />}
      </span>
      {withLabel && (
        <span className={`text-xs font-semibold uppercase tracking-wider ${conf.text}`}>
          {status}
        </span>
      )}
    </span>
  );
}

function getConf(status: TradeStatus) {
  if (status === "Win")
    return {
      icon: "check" as const,
      cls: "bg-[var(--theme-ui-accent)] border-[var(--theme-ui-accent)]",
      glow: "0 0 12px rgba(var(--theme-ui-rgb),calc(0.65*var(--glow))), 0 0 24px rgba(var(--theme-ui-rgb),calc(0.35*var(--glow)))",
      text: "text-[var(--theme-ui-accent)]",
    };
  if (status === "Loss")
    return {
      icon: "x" as const,
      cls: "bg-[var(--theme-neg-accent)] border-[var(--theme-neg-accent)]",
      glow: "0 0 12px rgba(var(--theme-neg-rgb),calc(0.7*var(--glow))), 0 0 24px rgba(var(--theme-neg-rgb),calc(0.35*var(--glow)))",
      text: "text-[var(--theme-neg-accent)]",
    };
  if (status === "Partials")
    return {
      icon: "pie" as const,
      cls: "bg-[#8b5cf6] border-[#8b5cf6]",
      glow: "0 0 12px rgba(139,92,246,calc(0.65*var(--glow))), 0 0 22px rgba(139,92,246,calc(0.3*var(--glow)))",
      text: "text-[#a78bfa]",
    };
  return {
    icon: "minus" as const,
    cls: "bg-[#ffa033] border-[#ffa033]",
    glow: "0 0 12px rgba(255,160,51,calc(0.65*var(--glow))), 0 0 22px rgba(255,160,51,calc(0.3*var(--glow)))",
    text: "text-[#ffb35a]",
  };
}

interface SelectorProps {
  value: TradeStatus;
  onChange: (s: TradeStatus) => void;
}

export function OutcomeSelector({ value, onChange }: SelectorProps) {
  const opts: TradeStatus[] = ["Win", "Loss", "Break-Even", "Partials"];
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {opts.map((s) => {
        const active = value === s;
        return (
          <button
            type="button"
            key={s}
            onClick={() => onChange(s)}
            className={`flex flex-col items-center gap-2 rounded-lg border px-3 py-3 text-xs font-semibold transition-all ${
              active
                ? "border-primary bg-primary/10 text-primary shadow-[0_0_1.125rem_rgba(var(--theme-ui-rgb),calc(0.15*var(--glow)))]"
                : "border-border/60 bg-background/40 text-foreground/70 hover:border-foreground/30"
            }`}
          >
            <OutcomeBadge status={s} size="md" />
            <span className="uppercase tracking-wider">{s}</span>
          </button>
        );
      })}
    </div>
  );
}
