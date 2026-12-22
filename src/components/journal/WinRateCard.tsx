import { Percent } from "lucide-react";
import { StatTile } from "@/components/journal/StatTile";
import { useDisplayPrefs, type WinRateStyle } from "@/lib/display-prefs";

interface Props {
  rate: number; // 0–100
  wins: number;
  losses: number;
  className?: string;
  /** Force a style (used by the Settings preview). */
  styleOverride?: WinRateStyle;
  compact?: boolean;
}

/** Win Rate tile for the dashboard; its look follows Settings → Appearance → Win Rate style. */
export function WinRateCard({ rate, wins, losses, className, styleOverride, compact }: Props) {
  const { prefs } = useDisplayPrefs();
  return (
    <StatTile
      label="Win Rate"
      valueText={`${rate.toFixed(1)}%`}
      ringText={`${rate.toFixed(0)}%`}
      progress={rate}
      sub={`${wins} wins · ${losses} losses`}
      tone="accent"
      icon={<Percent className="h-[1.125rem] w-[1.125rem]" />}
      className={className}
      style={styleOverride ?? prefs.winRateStyle}
      compact={compact}
      fallback
    />
  );
}
