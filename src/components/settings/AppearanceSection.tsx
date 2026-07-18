import { Check, Palette, Sparkles, Monitor } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { useThemePreferences, type AccentColor, type CanvasStyle } from "@/lib/theme-preferences";
import { cn } from "@/lib/utils";

const ACCENTS: {
  id: AccentColor;
  name: string;
  tagline: string;
  ring: string;
  swatch: string;
  glow: string;
}[] = [
  {
    id: "emerald",
    name: "Emerald Cyber",
    tagline: "Signature neon green",
    ring: "ring-emerald-400/70",
    swatch: "bg-gradient-to-br from-emerald-300 via-emerald-400 to-emerald-600",
    glow: "shadow-[0_0_28px_rgba(0,255,102,0.55)]",
  },
  {
    id: "sapphire",
    name: "Electric Sapphire",
    tagline: "Neon cyber blue",
    ring: "ring-sky-400/70",
    swatch: "bg-gradient-to-br from-sky-300 via-blue-500 to-indigo-600",
    glow: "shadow-[0_0_28px_rgba(56,165,255,0.55)]",
  },
  {
    id: "amethyst",
    name: "Royal Amethyst",
    tagline: "Neon violet dusk",
    ring: "ring-purple-400/70",
    swatch: "bg-gradient-to-br from-fuchsia-300 via-purple-500 to-violet-700",
    glow: "shadow-[0_0_28px_rgba(180,110,255,0.55)]",
  },
];

const CANVASES: {
  id: CanvasStyle;
  name: string;
  desc: string;
  preview: string;
}[] = [
  {
    id: "matrix",
    name: "Deep Matrix Black",
    desc: "Pitch-black grid canvas",
    preview:
      "bg-[radial-gradient(ellipse_at_top,rgba(0,255,102,0.15),transparent_60%),linear-gradient(180deg,#07090c,#050608)]",
  },
  {
    id: "obsidian",
    name: "Obsidian Dark",
    desc: "Softer graphite slate",
    preview:
      "bg-[radial-gradient(ellipse_at_top,rgba(120,140,180,0.12),transparent_60%),linear-gradient(180deg,#1a1d24,#141821)]",
  },
];

export function AppearanceSection() {
  const { prefs, setPrefs } = useThemePreferences();

  return (
    <section className="space-y-6 rounded-2xl border border-border/60 bg-card/60 p-6 shadow-[0_0_0_1px_rgba(255,255,255,0.02)] backdrop-blur">
      <div className="flex items-center gap-2">
        <Palette className="h-4 w-4 text-primary" />
        <h2 className="text-sm font-semibold uppercase tracking-widest text-muted-foreground">
          Appearance
        </h2>
      </div>

      {/* Neon Glow toggle */}
      <div className="flex items-start justify-between gap-4 rounded-xl border border-border/60 bg-black/30 p-4">
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-primary/30 bg-primary/10 text-primary">
            <Sparkles className="h-4 w-4" />
          </div>
          <div>
            <div className="text-sm font-semibold text-foreground">Neon Glow Effect</div>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Text shadows, box glows, and pulsing halos on charts, numbers, and status badges.
              Turn off for a flat, minimal render.
            </p>
          </div>
        </div>
        <Switch
          checked={prefs.neonGlow}
          onCheckedChange={(v) => setPrefs({ neonGlow: v })}
          aria-label="Toggle neon glow"
        />
      </div>

      {/* Accent color */}
      <div className="space-y-3">
        <div className="flex items-baseline justify-between">
          <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Primary accent color
          </div>
          <div className="text-[10px] text-muted-foreground">Applies instantly</div>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {ACCENTS.map((a) => {
            const active = prefs.accent === a.id;
            return (
              <button
                key={a.id}
                type="button"
                onClick={() => setPrefs({ accent: a.id })}
                className={cn(
                  "group relative flex flex-col items-start gap-2 overflow-hidden rounded-xl border p-3 text-left transition-all",
                  active
                    ? "border-primary/60 bg-primary/5 shadow-[0_0_20px_-6px_rgba(255,255,255,0.15)]"
                    : "border-border/60 bg-black/30 hover:border-border hover:bg-black/40",
                )}
              >
                <div className="flex items-center gap-3">
                  <div
                    className={cn(
                      "h-10 w-10 rounded-full ring-2 ring-offset-2 ring-offset-[#0a0b0d] transition-transform group-hover:scale-105",
                      a.swatch,
                      a.ring,
                      prefs.neonGlow && a.glow,
                    )}
                  />
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-foreground">{a.name}</div>
                    <div className="truncate text-[11px] text-muted-foreground">{a.tagline}</div>
                  </div>
                </div>
                {active && (
                  <div className="absolute right-2 top-2 flex h-5 w-5 items-center justify-center rounded-full bg-primary text-primary-foreground">
                    <Check className="h-3 w-3" />
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Canvas style */}
      <div className="space-y-3">
        <div className="flex items-baseline justify-between">
          <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Dashboard canvas
          </div>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {CANVASES.map((c) => {
            const active = prefs.canvas === c.id;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => setPrefs({ canvas: c.id })}
                className={cn(
                  "group relative overflow-hidden rounded-xl border text-left transition-all",
                  active
                    ? "border-primary/60 shadow-[0_0_20px_-6px_rgba(255,255,255,0.15)]"
                    : "border-border/60 hover:border-border",
                )}
              >
                <div className={cn("h-24 w-full", c.preview)}>
                  <div
                    className="h-full w-full"
                    style={{
                      backgroundImage:
                        "linear-gradient(rgba(255,255,255,0.04) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.04) 1px, transparent 1px)",
                      backgroundSize: "16px 16px",
                    }}
                  />
                </div>
                <div className="flex items-center gap-2 bg-black/50 p-3">
                  <Monitor className="h-4 w-4 text-primary" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-semibold text-foreground">{c.name}</div>
                    <div className="truncate text-[11px] text-muted-foreground">{c.desc}</div>
                  </div>
                  {active && (
                    <div className="flex h-5 w-5 items-center justify-center rounded-full bg-primary text-primary-foreground">
                      <Check className="h-3 w-3" />
                    </div>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <p className="text-[11px] text-muted-foreground">
        Preferences are saved to this browser and applied across the whole app.
      </p>
    </section>
  );
}
