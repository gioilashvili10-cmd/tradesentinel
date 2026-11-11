import { Compass, Type, Gauge, MousePointerClick, RotateCcw } from "lucide-react";
import type { ReactNode } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ScoreView } from "@/components/journal/PerformanceScore";
import { StatTile } from "@/components/journal/StatTile";
import { WinRateCard } from "@/components/journal/WinRateCard";
import { MetricCard } from "@/components/journal/MetricCard";
import {
  CARD_MOTIONS,
  CARD_STYLES,
  SCORE_STYLES,
  NUM_FONTS,
  PAGES,
  WIN_RATE_STYLES,
  useDisplayPrefs,
  type NumFontId,
  type PageKey,
} from "@/lib/display-prefs";
import { cn } from "@/lib/utils";

const PREVIEW_DIMS = [
  { label: "Win %", value: 64 },
  { label: "Profit Factor", value: 92 },
  { label: "Avg Win/Loss", value: 88 },
  { label: "Recovery", value: 100 },
  { label: "Max Drawdown", value: 97 },
  { label: "Consistency", value: 38 },
];

function FontSelect({
  value,
  onChange,
  inheritLabel,
}: {
  value: NumFontId | "inherit";
  onChange: (v: NumFontId | "inherit") => void;
  inheritLabel?: string;
}) {
  return (
    <Select value={value} onValueChange={(v) => onChange(v as NumFontId | "inherit")}>
      <SelectTrigger className="h-10 w-full rounded-xl border-border/60 bg-black/30 sm:w-[210px]">
        <SelectValue />
      </SelectTrigger>
      <SelectContent className="min-w-[300px]">
        {inheritLabel && <SelectItem value="inherit">{inheritLabel}</SelectItem>}
        {NUM_FONTS.map((f) => (
          <SelectItem key={f.id} value={f.id}>
            <span className="flex w-full items-center justify-between gap-5">
              <span>{f.name}</span>
              <span
                className="tabular-nums text-muted-foreground"
                style={{ fontFamily: f.stack ?? undefined, fontWeight: f.weight, fontVariantNumeric: "lining-nums tabular-nums" }}
              >
                $12,480.50 · 63.4%
              </span>
            </span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function Head({ icon, title, desc }: { icon: ReactNode; title: string; desc: string }) {
  return (
    <div className="flex items-start gap-3">
      <div
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border"
        style={{ borderColor: "rgba(var(--theme-ui-rgb), 0.35)", background: "rgba(var(--theme-ui-rgb), 0.08)", color: "var(--theme-ui-accent)" }}
      >
        {icon}
      </div>
      <div>
        <div className="text-sm font-semibold text-foreground">{title}</div>
        <p className="mt-0.5 text-xs text-muted-foreground">{desc}</p>
      </div>
    </div>
  );
}

/** Settings → Appearance extras: number fonts per page + Win Rate card style. Saved instantly on this device. */
export function DisplaySection() {
  const { prefs, update, setPageFont, reset } = useDisplayPrefs();

  return (
    <div className="space-y-4">
      <div className="space-y-4 rounded-xl border border-border/60 bg-black/30 p-4">
        <div className="flex items-start justify-between gap-3">
          <Head
            icon={<Type className="h-4 w-4" />}
            title="Number fonts"
            desc="Pick how figures look — everywhere, or differently on each page."
          />
          <button
            type="button"
            onClick={reset}
            className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-border/60 px-3 text-[11px] font-semibold text-muted-foreground transition-colors hover:border-white/25 hover:text-foreground"
          >
            <RotateCcw className="h-3 w-3" /> Reset
          </button>
        </div>

        <div className="flex flex-col gap-3 rounded-lg border border-border/50 bg-black/20 p-3 sm:flex-row sm:items-center">
          <div className="min-w-0 sm:w-[130px]">
            <div className="text-[13px] font-semibold text-foreground">Everywhere</div>
            <div className="text-[11px] text-muted-foreground">Default for all pages</div>
          </div>
          <div className="hidden flex-1 sm:block" />
          <FontSelect value={prefs.numFontAll} onChange={(v) => update({ numFontAll: (v === "inherit" ? "default" : v) as NumFontId })} />
        </div>

        <div className="space-y-2">
          {PAGES.map((p) => {
            const own = prefs.numFonts[p.key];
            return (
              <div key={p.key} className="flex flex-col gap-3 rounded-lg border border-border/40 px-3 py-2.5 sm:flex-row sm:items-center">
                <div className="min-w-0 sm:w-[130px]">
                  <div className="text-[13px] font-medium text-foreground">{p.label}</div>
                  <div className="text-[11px] text-muted-foreground">{own ? "Custom" : p.key === "trade" ? "Opens when you click a trade" : "Same as everywhere"}</div>
                </div>
                <div className="hidden flex-1 sm:block" />
                <FontSelect
                  value={own ?? "inherit"}
                  onChange={(v) => setPageFont(p.key as PageKey, v)}
                  inheritLabel="Same as everywhere"
                />
              </div>
            );
          })}
        </div>
      </div>

      <div className="space-y-4 rounded-xl border border-border/60 bg-black/30 p-4">
        <Head
          icon={<Gauge className="h-4 w-4" />}
          title="Card style"
          desc="Pick the surface of every card in the app."
        />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {CARD_STYLES.map((c) => {
            const on = prefs.cardStyle === c.id;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => update({ cardStyle: c.id })}
                aria-pressed={on}
                className={cn(
                  "rounded-2xl border p-2 text-left transition-all",
                  on ? "border-white/60 bg-white/[0.05]" : "border-border/50 hover:border-white/25",
                )}
              >
                <div className="cs-stage pointer-events-none" data-cards={c.id === "glass" ? undefined : c.id}>
                  <MetricCard label="Net P/L" value="$4,820" sub="All-time" tone="positive" />
                </div>
                <div className="mt-2 flex items-center justify-between px-1.5 pb-0.5">
                  <span className="text-[13px] font-semibold text-foreground">{c.name}</span>
                  <span className="text-[11px] text-muted-foreground">{on ? "Selected" : c.hint}</span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <div className="space-y-4 rounded-xl border border-border/60 bg-black/30 p-4">
        <Head
          icon={<MousePointerClick className="h-4 w-4" />}
          title="Card animation"
          desc="How cards move when you point at them. Hover the samples to feel each one. It only shows with a mouse or trackpad."
        />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {CARD_MOTIONS.map((m) => {
            const on = prefs.cardMotion === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => update({ cardMotion: m.id })}
                aria-pressed={on}
                className={cn(
                  "rounded-2xl border p-2 text-left transition-all",
                  on ? "border-white/60 bg-white/[0.05]" : "border-border/50 hover:border-white/25",
                )}
              >
                <div className="mo-stage px-1 py-2" data-motion={m.id}>
                  <MetricCard label="Net P/L" value="$4,820" sub="All-time" tone="positive" />
                </div>
                <div className="mt-2 flex items-center justify-between px-1.5 pb-0.5">
                  <span className="text-[13px] font-semibold text-foreground">{m.name}</span>
                  <span className="text-[11px] text-muted-foreground">{on ? "Selected" : m.hint}</span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <div className="space-y-4 rounded-xl border border-border/60 bg-black/30 p-4">
        <Head
          icon={<Gauge className="h-4 w-4" />}
          title="Win Rate style"
          desc="Choose how the Win Rate tile looks on your dashboard."
        />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {WIN_RATE_STYLES.map((s) => {
            const on = prefs.winRateStyle === s.id;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => update({ winRateStyle: s.id })}
                aria-pressed={on}
                className={cn(
                  "group relative rounded-2xl border p-2 text-left transition-all",
                  on ? "border-white/60 bg-white/[0.05]" : "border-border/50 hover:border-white/25",
                )}
              >
                <div className="pointer-events-none">
                  <WinRateCard styleOverride={s.id} compact rate={63.4} wins={19} losses={11} />
                </div>
                <div className="mt-2 flex items-center justify-between px-1.5 pb-0.5">
                  <span className="text-[13px] font-semibold text-foreground">{s.name}</span>
                  <span className="text-[11px] text-muted-foreground">{on ? "Selected" : s.hint}</span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <div className="space-y-4 rounded-xl border border-border/60 bg-black/30 p-4">
        <Head
          icon={<Gauge className="h-4 w-4" />}
          title="Narrative Success style"
          desc="Pick how the Narrative Success tile looks on your dashboard."
        />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {WIN_RATE_STYLES.map((s) => {
            const on = prefs.statStyle === s.id;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => update({ statStyle: s.id })}
                aria-pressed={on}
                className={cn(
                  "rounded-2xl border p-2 text-left transition-all",
                  on ? "border-white/60 bg-white/[0.05]" : "border-border/50 hover:border-white/25",
                )}
              >
                <div className="pointer-events-none">
                  <StatTile style={s.id} compact label="Narrative Success" valueText="68.0%" ringText="68%" progress={68} sub="Direction vs. execution" tone="accent" icon={<Compass className="h-4 w-4" />} />
                </div>
                <div className="mt-2 flex items-center justify-between px-1.5 pb-0.5">
                  <span className="text-[13px] font-semibold text-foreground">{s.name}</span>
                  <span className="text-[11px] text-muted-foreground">{on ? "Selected" : s.hint}</span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <div className="space-y-4 rounded-xl border border-border/60 bg-black/30 p-4">
        <Head
          icon={<Gauge className="h-4 w-4" />}
          title="Performance Score style"
          desc="Pick how your score and its six measures are drawn on the dashboard."
        />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {SCORE_STYLES.map((c) => {
            const on = prefs.scoreStyle === c.id;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => update({ scoreStyle: c.id })}
                aria-pressed={on}
                className={cn(
                  "rounded-2xl border p-2 text-left transition-all",
                  on ? "border-white/60 bg-white/[0.05]" : "border-border/50 hover:border-white/25",
                )}
              >
                <div className="pointer-events-none rounded-xl border border-white/[0.08] bg-black/30 p-4">
                  <ScoreView compact style={c.id} score={84.51} dims={PREVIEW_DIMS} />
                </div>
                <div className="mt-2 flex items-center justify-between px-1.5 pb-0.5">
                  <span className="text-[13px] font-semibold text-foreground">{c.name}</span>
                  <span className="text-[11px] text-muted-foreground">{on ? "Selected" : c.hint}</span>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
