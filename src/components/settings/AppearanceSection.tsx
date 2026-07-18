import { Check, Palette, Sparkles, Monitor, Frame, Hash } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { useThemePreferences, type CanvasStyle } from "@/lib/theme-preferences";
import { cn } from "@/lib/utils";

const PRESETS: { name: string; hex: string }[] = [
  { name: "Emerald", hex: "#00ff66" },
  { name: "Sapphire", hex: "#38a5ff" },
  { name: "Amethyst", hex: "#b46eff" },
  { name: "Rose", hex: "#ff5a8a" },
  { name: "Amber", hex: "#ffb020" },
  { name: "Ice", hex: "#7ff2ff" },
];

const CANVASES: { id: CanvasStyle; name: string; desc: string; preview: string }[] = [
  {
    id: "matrix",
    name: "Deep Matrix Black",
    desc: "Pitch-black grid canvas",
    preview:
      "bg-[radial-gradient(ellipse_at_top,rgba(var(--theme-ui-rgb),0.18),transparent_60%),linear-gradient(180deg,#07090c,#050608)]",
  },
  {
    id: "obsidian",
    name: "Obsidian Dark",
    desc: "Softer graphite slate",
    preview:
      "bg-[radial-gradient(ellipse_at_top,rgba(120,140,180,0.12),transparent_60%),linear-gradient(180deg,#1a1d24,#141821)]",
  },
];

function ColorPicker({
  label,
  icon,
  description,
  value,
  onChange,
  glow,
}: {
  label: string;
  icon: React.ReactNode;
  description: string;
  value: string;
  onChange: (hex: string) => void;
  glow: boolean;
}) {
  return (
    <div className="space-y-3 rounded-xl border border-border/60 bg-black/30 p-4">
      <div className="flex items-start gap-3">
        <div
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border"
          style={{
            borderColor: `rgba(var(--theme-ui-rgb), 0.35)`,
            background: `rgba(var(--theme-ui-rgb), 0.08)`,
            color: `var(--theme-ui-accent)`,
          }}
        >
          {icon}
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-sm font-semibold text-foreground">{label}</div>
          <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>
        </div>
        <div className="relative">
          <input
            type="color"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            className="h-10 w-14 cursor-pointer rounded-md border border-white/10 bg-transparent p-0"
            aria-label={`${label} color picker`}
          />
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {PRESETS.map((p) => {
          const active = p.hex.toLowerCase() === value.toLowerCase();
          return (
            <button
              key={p.hex}
              type="button"
              onClick={() => onChange(p.hex)}
              className={cn(
                "group relative h-8 w-8 rounded-full border-2 transition-transform hover:scale-110",
                active ? "border-white/90" : "border-white/20",
              )}
              style={{
                background: p.hex,
                boxShadow: glow ? `0 0 14px ${p.hex}88` : undefined,
              }}
              title={p.name}
              aria-label={p.name}
            >
              {active && (
                <Check className="absolute inset-0 m-auto h-4 w-4 text-black" strokeWidth={3} />
              )}
            </button>
          );
        })}
      </div>

      <div
        className="rounded-lg border p-3 text-center"
        style={{
          borderColor: `rgba(${hexToRgbString(value)}, 0.35)`,
          background: `rgba(${hexToRgbString(value)}, 0.05)`,
        }}
      >
        <div
          className="text-2xl font-extrabold tracking-tight"
          style={{
            color: value,
            textShadow: glow
              ? `0 0 12px rgba(${hexToRgbString(value)},0.6), 0 0 24px rgba(${hexToRgbString(value)},0.3)`
              : "none",
          }}
        >
          +$1,248.50 · 75%
        </div>
        <div className="mt-1 text-[10px] uppercase tracking-widest text-muted-foreground">
          Live preview
        </div>
      </div>
    </div>
  );
}

function hexToRgbString(hex: string): string {
  const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex.trim());
  if (!m) return "0, 255, 102";
  return `${parseInt(m[1], 16)}, ${parseInt(m[2], 16)}, ${parseInt(m[3], 16)}`;
}

export function AppearanceSection() {
  const { prefs, setPrefs } = useThemePreferences();

  return (
    <section className="space-y-6 rounded-2xl border border-border/60 bg-card/60 p-6 backdrop-blur">
      <div className="flex items-center gap-2">
        <Palette className="h-4 w-4" style={{ color: "var(--theme-ui-accent)" }} />
        <h2 className="text-sm font-semibold uppercase tracking-widest text-muted-foreground">
          Appearance
        </h2>
      </div>

      {/* Neon Glow toggle */}
      <div className="flex items-start justify-between gap-4 rounded-xl border border-border/60 bg-black/30 p-4">
        <div className="flex items-start gap-3">
          <div
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border"
            style={{
              borderColor: `rgba(var(--theme-ui-rgb), 0.35)`,
              background: `rgba(var(--theme-ui-rgb), 0.08)`,
              color: `var(--theme-ui-accent)`,
            }}
          >
            <Sparkles className="h-4 w-4" />
          </div>
          <div>
            <div className="text-sm font-semibold text-foreground">Cyber Neon Glow</div>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Master intensity for text shadows, chart auras, and pulsing halos on both accents.
            </p>
          </div>
        </div>
        <Switch
          checked={prefs.neonGlow}
          onCheckedChange={(v) => setPrefs({ neonGlow: v })}
          aria-label="Toggle neon glow"
        />
      </div>

      {/* Dual color pickers */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <ColorPicker
          label="UI & Borders Accent"
          icon={<Frame className="h-4 w-4" />}
          description="Card outlines, chart frames, nav icons, sidebar highlights, and background grids."
          value={prefs.uiAccent}
          onChange={(hex) => setPrefs({ uiAccent: hex })}
          glow={prefs.neonGlow}
        />
        <ColorPicker
          label="Metrics & Typography Accent"
          icon={<Hash className="h-4 w-4" />}
          description="All numbers, percentages, P&L values, and stat readouts across the dashboard."
          value={prefs.metricAccent}
          onChange={(hex) => setPrefs({ metricAccent: hex })}
          glow={prefs.neonGlow}
        />
      </div>

      {/* Canvas style */}
      <div className="space-y-3">
        <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Dashboard canvas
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
                  active ? "border-white/40" : "border-border/60 hover:border-border",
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
                  <Monitor className="h-4 w-4" style={{ color: "var(--theme-ui-accent)" }} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-semibold text-foreground">{c.name}</div>
                    <div className="truncate text-[11px] text-muted-foreground">{c.desc}</div>
                  </div>
                  {active && (
                    <div
                      className="flex h-5 w-5 items-center justify-center rounded-full"
                      style={{ background: "var(--theme-ui-accent)", color: "#000" }}
                    >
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
        Preferences save to this browser and apply live across the whole app.
      </p>
    </section>
  );
}
