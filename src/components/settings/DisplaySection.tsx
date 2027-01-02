import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { MetricCard } from "@/components/journal/MetricCard";
import { CARD_MOTIONS, CARD_STYLES, DEFAULT_CARD_STYLE, NUM_FONTS, PAGES, useDisplayPrefs, type NumFontId, type PageKey } from "@/lib/display-prefs";
import { cn } from "@/lib/utils";

/** Appearance window: number fonts, card styles and card animation. */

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
      <SelectTrigger className="h-9 w-[11.5rem] shrink-0 [&_.tabular-nums]:hidden rounded-lg border-border/50 bg-transparent text-[0.8125rem]">
        <SelectValue />
      </SelectTrigger>
      <SelectContent className="z-[80] min-w-[18.75rem]">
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

export function NumberFonts() {
  const { prefs, update, setPageFont } = useDisplayPrefs();
  return (
    <div>
      <div className="aps-line">
        <div className="min-w-0">
          <b>Everywhere</b>
          <small>Default for all pages</small>
        </div>
        <FontSelect value={prefs.numFontAll} onChange={(v) => update({ numFontAll: (v === "inherit" ? "default" : v) as NumFontId })} />
      </div>
      {PAGES.map((p) => {
        const own = prefs.numFonts[p.key];
        return (
          <div key={p.key} className="aps-line">
            <div className="min-w-0">
              <b>{p.label}</b>
              <small>{own ? "Custom" : p.key === "trade" ? "Opens when you click a trade" : "Same as everywhere"}</small>
            </div>
            <FontSelect value={own ?? "inherit"} onChange={(v) => setPageFont(p.key as PageKey, v)} inheritLabel="Same as everywhere" />
          </div>
        );
      })}
    </div>
  );
}

export function CardStyles() {
  const { prefs, update } = useDisplayPrefs();
  return (
    <>
      <h4 className="aps-sub">Card style</h4>
      <div className="grid grid-cols-2 gap-2.5">
        {CARD_STYLES.map((c) => {
          const on = prefs.cardStyle === c.id;
          return (
            <button key={c.id} type="button" onClick={() => update({ cardStyle: c.id })} aria-pressed={on} className={cn("aps-tile", on && "is-on")}>
              <div className="cs-stage pointer-events-none" data-cards={c.id}>
                <MetricCard label="Net P/L" value="$4,820" sub="All-time" tone="positive" />
              </div>
              <span className="aps-tile-name">
                {c.name}
                {c.id === DEFAULT_CARD_STYLE && <small className="ml-1.5 text-[0.6875rem] font-medium opacity-55">Default</small>}
              </span>
            </button>
          );
        })}
      </div>

      <h4 className="aps-sub">Card animation</h4>
      <p className="aps-note">How cards move under the pointer. Hover a sample to feel it.</p>
      <div className="grid grid-cols-3 gap-2.5">
        {CARD_MOTIONS.map((m) => {
          const on = prefs.cardMotion === m.id;
          return (
            <button key={m.id} type="button" onClick={() => update({ cardMotion: m.id })} aria-pressed={on} className={cn("aps-tile", on && "is-on")}>
              <div className="mo-stage px-1 py-2" data-motion={m.id}>
                <MetricCard label="Net P/L" value="$4.8K" tone="positive" />
              </div>
              <span className="aps-tile-name">{m.name}</span>
            </button>
          );
        })}
      </div>
    </>
  );
}
