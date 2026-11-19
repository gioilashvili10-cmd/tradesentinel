import { Check, Palette, Sparkles, Frame, Hash, Grid3x3, Paintbrush, Type, TrendingDown, Save, Loader2, Cloud, Layers, ArrowUpNarrowWide, ArrowDownNarrowWide, Gauge, RotateCcw } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Switch } from "@/components/ui/switch";
import { Slider } from "@/components/ui/slider";
import { canvasPatch, useThemePreferences } from "@/lib/theme-preferences";
import { saveDisplayPrefs, useDisplayDirty, useDisplayPrefs } from "@/lib/display-prefs";
import { ThemeMockPreview } from "@/components/settings/ThemeMockPreview";
import { SavedThemes } from "@/components/settings/SavedThemes";
import { DisplaySection } from "@/components/settings/DisplaySection";
import { BackgroundMediaSection } from "@/components/settings/BackgroundMediaSection";
import { cn } from "@/lib/utils";

const ACCENT_PRESETS: { name: string; hex: string }[] = [
  { name: "Ivory", hex: "#f2f2ee" },
  { name: "Sage", hex: "#9be3b4" },
  { name: "Neon Green", hex: "#00ff88" },
  { name: "Cyan", hex: "#7ff2ff" },
  { name: "Sapphire", hex: "#38a5ff" },
  { name: "Amethyst", hex: "#b46eff" },
  { name: "Rose", hex: "#ff5a8a" },
  { name: "Amber", hex: "#ffb020" },
];

const BG_PRESETS: { name: string; hex: string }[] = [
  { name: "True Black", hex: "#000000" },
  { name: "Matrix", hex: "#08090b" },
  { name: "Obsidian", hex: "#141821" },
  { name: "Midnight Navy", hex: "#0b1220" },
  { name: "Deep Plum", hex: "#140b1c" },
  { name: "Bone White", hex: "#f5f4ef" },
];

const TEXT_PRESETS: { name: string; hex: string }[] = [
  { name: "Pure White", hex: "#ffffff" },
  { name: "Soft White", hex: "#f5f7fa" },
  { name: "Silver", hex: "#cbd5e1" },
  { name: "Warm Cream", hex: "#f5e9d0" },
  { name: "Ice Blue", hex: "#dbeafe" },
  { name: "Ink Black", hex: "#0a0a0a" },
];

const ASCENT_PRESETS: { name: string; hex: string }[] = [
  { name: "Obsidian", hex: "#141821" },
  { name: "Graphite", hex: "#1c1f26" },
  { name: "Deep Navy", hex: "#0b1220" },
  { name: "Plum", hex: "#1a0f24" },
  { name: "Forest", hex: "#0b1a14" },
  { name: "Bone White", hex: "#f5f4ef" },
];

const DESCENT_PRESETS: { name: string; hex: string }[] = [
  { name: "True Black", hex: "#000000" },
  { name: "Matrix", hex: "#08090b" },
  { name: "Ink", hex: "#0a0a0f" },
  { name: "Midnight", hex: "#050914" },
  { name: "Wine", hex: "#0d0409" },
  { name: "Soft Grey", hex: "#e7e5df" },
];


const NEG_PRESETS: { name: string; hex: string }[] = [
  { name: "Salmon", hex: "#ee8b8b" },
  { name: "Crimson", hex: "#ff4d6d" },
  { name: "Blood", hex: "#e11d48" },
  { name: "Ember", hex: "#ff7043" },
  { name: "Magenta", hex: "#ff2ea6" },
  { name: "Amber", hex: "#ffb020" },
  { name: "Slate", hex: "#94a3b8" },
];



function hexToRgbString(hex: string): string {
  const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex.trim());
  if (!m) return "0, 0, 0";
  return `${parseInt(m[1], 16)}, ${parseInt(m[2], 16)}, ${parseInt(m[3], 16)}`;
}

function ToggleRow({
  icon,
  title,
  description,
  checked,
  onChange,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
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
          {icon}
        </div>
        <div>
          <div className="text-sm font-semibold text-foreground">{title}</div>
          <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>
        </div>
      </div>
      <Switch checked={checked} onCheckedChange={onChange} aria-label={title} />
    </div>
  );
}

function ColorPicker({
  label,
  icon,
  description,
  value,
  onChange,
  glow,
  presets,
  preview,
}: {
  label: string;
  icon: ReactNode;
  description: string;
  value: string;
  onChange: (hex: string) => void;
  glow: boolean;
  presets: { name: string; hex: string }[];
  preview: "text" | "bg";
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
        <input
          type="color"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="h-10 w-14 cursor-pointer rounded-md border border-white/10 bg-transparent p-0"
          aria-label={`${label} color picker`}
        />
      </div>

      <div className="flex flex-wrap gap-2">
        {presets.map((p) => {
          const active = p.hex.toLowerCase() === value.toLowerCase();
          return (
            <button
              key={p.hex}
              type="button"
              onClick={() => onChange(p.hex)}
              className={cn(
                "relative h-8 w-8 rounded-full border-2 transition-transform hover:scale-110",
                active ? "border-white/90" : "border-white/20",
              )}
              style={{
                background: p.hex,
                boxShadow: glow && preview === "text" ? `0 0 14px ${p.hex}55` : undefined,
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

      {preview === "text" ? (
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
      ) : (
        <div
          className="h-16 w-full rounded-lg border border-white/10"
          style={{ background: value }}
        />
      )}
    </div>
  );
}

export function AppearanceSection() {
  const { prefs, setPrefs, savePrefs, resetToDefaults, hasPendingChanges: themePending, isSaving: themeSaving, saveState, saveError: themeError } = useThemePreferences();
  // Number fonts, card/stat/score styles live in a second store — fold them into the same Save button.
  const displayDirty = useDisplayDirty();
  const { reset: resetDisplay } = useDisplayPrefs();
  const [displaySaving, setDisplaySaving] = useState(false);
  const [displayError, setDisplayError] = useState<string | null>(null);
  const [displaySavedAt, setDisplaySavedAt] = useState(0);
  const hasPendingChanges = themePending || displayDirty;
  const isSaving = themeSaving || displaySaving;
  const saveError = themeError ?? displayError;
  const saveAll = async () => {
    setDisplayError(null);
    if (themePending) await savePrefs();
    if (displayDirty) {
      setDisplaySaving(true);
      try {
        await saveDisplayPrefs();
        setDisplaySavedAt(Date.now());
      } catch (e) {
        setDisplayError(e instanceof Error ? e.message : "Could not save display settings.");
      } finally {
        setDisplaySaving(false);
      }
    }
  };
  const resetAll = async () => {
    setDisplayError(null);
    resetDisplay();
    await resetToDefaults();
    try {
      await saveDisplayPrefs();
      setDisplaySavedAt(Date.now());
    } catch (e) {
      setDisplayError(e instanceof Error ? e.message : "Could not save display settings.");
    }
  };

  return (
    <section className="space-y-6 rounded-2xl border border-border/60 bg-card/60 p-6 backdrop-blur">
      <div className="flex items-center gap-2">
        <Palette className="h-4 w-4" style={{ color: "var(--theme-ui-accent)" }} />
        <h2 className="text-sm font-semibold uppercase tracking-widest text-muted-foreground">
          Appearance
        </h2>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <ToggleRow
          icon={<Sparkles className="h-4 w-4" />}
          title="Cyber Neon Glow"
          description="Master intensity for text shadows, chart auras, and pulsing halos everywhere."
          checked={prefs.neonGlow}
          onChange={(v) => setPrefs({ neonGlow: v })}
        />
        <ToggleRow
          icon={<Grid3x3 className="h-4 w-4" />}
          title="Background Grid Lines"
          description="Show or hide the ambient grid pattern behind every page."
          checked={prefs.showGrid}
          onChange={(v) => setPrefs({ showGrid: v })}
        />
        <ToggleRow
          icon={<Gauge className="h-4 w-4" />}
          title="Performance Mode"
          description="Stops ambient motion, drops backdrop blur, and thins neon glow down to a single soft layer. Kept per device on purpose, because it depends on how fast that device is."
          checked={prefs.perfMode}
          onChange={(v) => setPrefs({ perfMode: v })}
        />
      </div>

      <div
        className={cn(
          "rounded-xl border border-border/60 bg-background/40 p-4 transition-opacity",
          !prefs.neonGlow && "opacity-60",
        )}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-sm font-semibold text-foreground">Glow Intensity</div>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Controls how strongly everything glows across the whole app. Synced to your account.
            </p>
          </div>
          <div className="shrink-0 rounded-md border border-border/60 px-2 py-1 text-xs font-semibold tabular-nums text-foreground">
            {prefs.neonGlow ? `${prefs.glowIntensity}%` : "Off"}
          </div>
        </div>
        <Slider
          className="mt-4"
          min={0}
          max={100}
          step={1}
          value={[prefs.glowIntensity]}
          disabled={!prefs.neonGlow}
          aria-label="Glow intensity"
          onValueChange={(v) => setPrefs({ glowIntensity: v[0] ?? 0 })}
        />
        <div className="mt-3 flex flex-wrap gap-2">
          {[
            { label: "Subtle", value: 25 },
            { label: "Soft", value: 55 },
            { label: "Vivid", value: 80 },
            { label: "Full neon", value: 100 },
          ].map((o) => (
            <button
              key={o.label}
              type="button"
              disabled={!prefs.neonGlow}
              onClick={() => setPrefs({ glowIntensity: o.value })}
              className={cn(
                "rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors disabled:cursor-not-allowed",
                prefs.glowIntensity === o.value
                  ? "border-primary/60 bg-primary/15 text-foreground"
                  : "border-border/60 text-muted-foreground hover:text-foreground",
              )}
            >
              {o.label}
            </button>
          ))}
        </div>
      </div>


      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <ColorPicker
          label="UI & Borders Accent"
          icon={<Frame className="h-4 w-4" />}
          description="Card outlines, chart frames, nav icons, sidebar highlights, and grid tint."
          value={prefs.uiAccent}
          onChange={(hex) => setPrefs({ uiAccent: hex })}
          glow={prefs.neonGlow}
          presets={ACCENT_PRESETS}
          preview="text"
        />
        <ColorPicker
          label="Metrics & Typography Accent"
          icon={<Hash className="h-4 w-4" />}
          description="All numbers, percentages, P&L values, and stat readouts."
          value={prefs.metricAccent}
          onChange={(hex) => setPrefs({ metricAccent: hex })}
          glow={prefs.neonGlow}
          presets={ACCENT_PRESETS}
          preview="text"
        />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <ColorPicker
          label="Background Color"
          icon={<Paintbrush className="h-4 w-4" />}
          description="Root canvas color. The background gradient, sidebar and cards follow it automatically."
          value={prefs.bgColor}
          onChange={(hex) => setPrefs(canvasPatch(prefs, hex))}
          glow={false}
          presets={BG_PRESETS}
          preview="bg"
        />
        <ColorPicker
          label="Text Color"
          icon={<Type className="h-4 w-4" />}
          description="Global foreground for headings, labels, and body copy everywhere."
          value={prefs.textColor}
          onChange={(hex) => setPrefs({ textColor: hex })}
          glow={false}
          presets={TEXT_PRESETS}
          preview="text"
        />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <ColorPicker
          label="Losses & Negatives"
          icon={<TrendingDown className="h-4 w-4" />}
          description="Color for negative P&L, losing trades, drawdown, and negative R:R across the app."
          value={prefs.negColor}
          onChange={(hex) => setPrefs({ negColor: hex })}
          glow={prefs.neonGlow}
          presets={NEG_PRESETS}
          preview="text"
        />
      </div>

      <div className="relative overflow-hidden rounded-2xl border border-border/60 bg-black/30 p-5">
        {/* soft accent aura */}
        <div
          aria-hidden
          className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full blur-3xl transition-opacity duration-500"
          style={{
            background: "radial-gradient(circle, rgba(var(--theme-ui-rgb), 0.28), transparent 70%)",
            opacity: prefs.appGradient ? 1 : 0.25,
          }}
        />
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 h-px"
          style={{ background: "linear-gradient(90deg, transparent, rgba(var(--theme-ui-rgb), 0.6), transparent)" }}
        />

        <div className="relative space-y-4">
          <div className="flex items-center gap-2">
            <span
              className="flex h-7 w-7 items-center justify-center rounded-lg border"
              style={{
                borderColor: "rgba(var(--theme-ui-rgb), 0.4)",
                background: "rgba(var(--theme-ui-rgb), 0.12)",
                color: "var(--theme-ui-accent)",
              }}
            >
              <Layers className="h-4 w-4" />
            </span>
            <h3 className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
              Global Background Theme
            </h3>
          </div>

          <ToggleRow
            icon={<Layers className="h-4 w-4" />}
            title="Enable App-wide Background Gradient"
            description="Wrap every page in one fixed, cinematic depth gradient behind your content."
            checked={prefs.appGradient}
            onChange={(v) => setPrefs({ appGradient: v })}
          />

          <div className="grid gap-4 sm:grid-cols-2">
            <ColorPicker
              label="Ascent (Top)"
              icon={<ArrowUpNarrowWide className="h-4 w-4" />}
              description="Color at the top of the app-wide background gradient."
              value={prefs.bgAscent}
              onChange={(hex) => setPrefs({ bgAscent: hex })}
              glow={false}
              presets={ASCENT_PRESETS}
              preview="bg"
            />
            <ColorPicker
              label="Descent (Bottom)"
              icon={<ArrowDownNarrowWide className="h-4 w-4" />}
              description="Color at the bottom of the app-wide background gradient."
              value={prefs.bgDescent}
              onChange={(hex) => setPrefs({ bgDescent: hex })}
              glow={false}
              presets={DESCENT_PRESETS}
              preview="bg"
            />
          </div>

          <ThemeMockPreview prefs={prefs} />

        </div>
      </div>
      <BackgroundMediaSection />
      <SavedThemes />
      <DisplaySection />



      <div className="flex flex-col gap-3 border-t border-border/60 pt-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-2 text-[11px] text-muted-foreground">
          <Cloud className="mt-0.5 h-3.5 w-3.5 shrink-0" style={{ color: "var(--theme-ui-accent)" }} />
          <span>
            Changes preview instantly and are saved to your account automatically, so every device shows the same look.
          </span>
        </div>
        <div className="flex flex-col items-stretch gap-2 sm:items-end">
          <button
            type="button"
            onClick={() => void resetAll()}
            disabled={isSaving}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border/60 bg-black/30 px-5 text-sm font-semibold text-muted-foreground transition-all hover:border-white/25 hover:text-foreground disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <RotateCcw className="h-4 w-4" />}
            Set as Default
          </button>
          <button
            type="button"
            onClick={() => void saveAll()}
            disabled={isSaving || !hasPendingChanges}
            className="group relative inline-flex min-h-11 items-center justify-center gap-2 overflow-hidden rounded-xl border px-5 text-sm font-extrabold tracking-tight transition-all disabled:cursor-not-allowed disabled:opacity-60"
            style={{
              borderColor: "rgba(var(--theme-ui-rgb), 0.5)",
              background: hasPendingChanges
                ? "linear-gradient(135deg, rgba(var(--theme-ui-rgb), 0.28), rgba(var(--theme-ui-rgb), 0.12))"
                : "rgba(var(--theme-ui-rgb), 0.08)",
              boxShadow: hasPendingChanges && prefs.neonGlow ? "0 0 24px rgba(var(--theme-ui-rgb), calc(0.28 * var(--glow)))" : "none",
              color: "var(--theme-text-accent)",
            }}
          >
            <span className="pointer-events-none absolute inset-y-0 -left-1/2 w-1/2 skew-x-12 bg-gradient-to-r from-transparent via-white/25 to-transparent opacity-0 transition-opacity group-hover:animate-[goalShine_1.4s_ease-in-out] group-hover:opacity-100" />
            {isSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            {isSaving ? "Saving..." : hasPendingChanges ? "Save Appearance" : "Appearance Saved"}
          </button>
          {saveError ? (
            <span className="text-[11px] font-semibold" style={{ color: "var(--theme-neg-accent)" }}>
              {saveError}
            </span>
          ) : (saveState === "saved" || displaySavedAt > 0) && !hasPendingChanges ? (
            <span className="text-[11px] font-semibold" style={{ color: "var(--theme-metric-accent)" }}>
              Saved across devices.
            </span>
          ) : null}
        </div>
      </div>
    </section>
  );
}

