import { Loader2 } from "lucide-react";
import { useRef, useState, type KeyboardEvent, type PointerEvent as RPointerEvent, type ReactNode } from "react";
import { Switch } from "@/components/ui/switch";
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

const BTN_PRESETS: { name: string; hex: string }[] = [
  { name: "Emerald", hex: "#2fc25c" },
  { name: "Sapphire", hex: "#3b8bff" },
  { name: "Amethyst", hex: "#8b5cf6" },
  { name: "Rose", hex: "#f43f6e" },
  { name: "Amber", hex: "#f5a524" },
  { name: "Cyan", hex: "#22c7e6" },
  { name: "Ivory", hex: "#e9e9e4" },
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



/* ---------- building blocks: flat rows on hairlines, no boxes, no icon tiles ---------- */

function Section({ n, title, children }: { n: string; title: string; children: ReactNode }) {
  return (
    <section className="pt-10 first:pt-0">
      <div className="flex items-baseline gap-3 border-b border-border/50 pb-3">
        <span className="ap-mono text-[10px] opacity-50">{n}</span>
        <h3 className="lp-disp text-[26px] leading-none text-foreground">{title}</h3>
      </div>
      <div>{children}</div>
    </section>
  );
}


/**
 * The glow slider: a pill track with ticks and a grab handle. A round bubble floats above the handle and follows it a beat late,
 * glowing exactly as bright as the setting; at full the track fills and the bubble sinks into it. A level name sits under the handle.
 */
function GlowSlider({ value, onChange, disabled }: { value: number; onChange: (v: number) => void; disabled?: boolean }) {
  const track = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState(false);
  const clamp = (v: number) => Math.max(0, Math.min(100, Math.round(v)));
  const set = (clientX: number) => {
    const r = track.current?.getBoundingClientRect();
    if (!r) return;
    onChange(clamp(((clientX - r.left - 14) / (r.width - 28)) * 100));
  };
  const down = (e: RPointerEvent<HTMLDivElement>) => {
    if (disabled) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag(true);
    set(e.clientX);
  };
  const key = (e: KeyboardEvent<HTMLDivElement>) => {
    if (disabled) return;
    const step = e.shiftKey ? 10 : 1;
    if (e.key === "ArrowRight" || e.key === "ArrowUp") onChange(clamp(value + step));
    else if (e.key === "ArrowLeft" || e.key === "ArrowDown") onChange(clamp(value - step));
    else if (e.key === "Home") onChange(0);
    else if (e.key === "End") onChange(100);
    else return;
    e.preventDefault();
  };
  const full = value >= 99;
  const name = value < 15 ? "Faint" : value < 40 ? "Subtle" : value < 68 ? "Soft" : value < 92 ? "Vivid" : "Full";
  // the thumb travels the inner width so it never leaves the pill
  const pos = `calc(14px + (100% - 28px) * ${value / 100})`;
  return (
    <div className={cn("relative w-full select-none pb-7 pt-14 sm:w-[400px]", disabled && "pointer-events-none")}>
      <div
        className="pointer-events-none absolute top-1 z-10 flex h-11 w-11 -translate-x-1/2 items-center justify-center rounded-full border border-[rgba(var(--tint-rgb),0.16)] bg-[rgb(var(--bg-elev-rgb))] shadow-[0_8px_20px_-8px_rgba(0,0,0,0.8)] motion-reduce:transition-none"
        style={{
          left: pos,
          transform: `translate(-50%, ${full ? 26 : drag ? -4 : 0}px) scale(${full ? 0.55 : 1})`,
          opacity: full ? 0 : 1,
          transition: `left ${drag ? 220 : 420}ms cubic-bezier(.34,1.4,.64,1), transform 360ms cubic-bezier(.34,1.4,.64,1), opacity 260ms ease`,
        }}
        aria-hidden
      >
        <i
          className="block h-3.5 w-3.5 rounded-full"
          style={{
            background: "rgb(var(--theme-text-rgb))",
            opacity: 0.35 + value / 160,
            boxShadow: `0 0 ${2 + value * 0.28}px ${value * 0.07}px rgba(var(--tint-rgb), ${0.25 + value / 160})`,
            transition: "box-shadow 200ms ease, opacity 200ms ease",
          }}
        />
      </div>
      <div
        ref={track}
        role="slider"
        tabIndex={disabled ? -1 : 0}
        aria-label="Glow intensity"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={value}
        aria-valuetext={`${name}, ${value}`}
        aria-disabled={disabled}
        onPointerDown={down}
        onPointerMove={(e) => { if (drag) set(e.clientX); }}
        onPointerUp={() => setDrag(false)}
        onPointerCancel={() => setDrag(false)}
        onKeyDown={key}
        className="relative h-11 cursor-pointer touch-none overflow-hidden rounded-full border border-[rgba(var(--tint-rgb),0.1)] bg-[rgba(var(--tint-rgb),0.05)] shadow-[inset_0_2px_6px_rgba(0,0,0,0.4)] outline-none focus-visible:ring-2 focus-visible:ring-[rgba(var(--tint-rgb),0.5)]"
      >
        <div
          className="absolute inset-y-0 left-0 rounded-full"
          style={{
            width: `calc(14px + (100% - 28px) * ${value / 100} + 7px)`,
            background: full ? "rgb(var(--theme-text-rgb))" : `linear-gradient(90deg, rgba(var(--tint-rgb),0.06), rgba(var(--tint-rgb),${0.14 + value / 400}))`,
            transition: drag ? "background 200ms ease" : "width 260ms cubic-bezier(.34,1.2,.64,1), background 300ms ease",
          }}
        />
        {Array.from({ length: 11 }, (_, i) => (
          <i
            key={i}
            className="absolute top-1/2 h-3 w-px -translate-y-1/2"
            style={{ left: `calc(14px + (100% - 28px) * ${i / 10})`, background: full ? "rgb(var(--bg-rgb))" : "rgba(var(--tint-rgb),0.22)", opacity: full ? 0.35 : 1 }}
          />
        ))}
        <span
          className="absolute top-1/2 h-8 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full"
          style={{
            left: pos,
            background: "linear-gradient(180deg, rgb(var(--theme-text-rgb)), rgba(var(--tint-rgb),0.72))",
            boxShadow: "inset 0 1px 0 rgba(255,255,255,0.6), 0 2px 8px rgba(0,0,0,0.5)",
            transform: `translate(-50%, -50%) scale(${drag ? 1.12 : 1})`,
            transition: drag ? "transform 160ms ease" : "left 260ms cubic-bezier(.34,1.2,.64,1), transform 200ms ease",
          }}
        />
      </div>
      <div
        className="ap-mono pointer-events-none absolute bottom-0 -translate-x-1/2 text-[10.5px] uppercase tracking-[0.18em] opacity-60"
        style={{ left: pos, transition: drag ? "none" : "left 260ms cubic-bezier(.34,1.2,.64,1)" }}
      >
        {name}
      </div>
    </div>
  );
}

function Row({ title, desc, children, dim }: { title: string; desc?: string; children: ReactNode; dim?: boolean }) {
  return (
    <div className={cn("grid gap-3 border-b border-border/30 py-4 transition-opacity sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:gap-8", dim && "opacity-45")}>
      <div className="min-w-0">
        <div className="text-[13px] font-medium text-foreground">{title}</div>
        {desc && <p className="mt-0.5 max-w-[46ch] text-[11.5px] leading-snug opacity-55">{desc}</p>}
      </div>
      <div className="min-w-0 sm:justify-self-end">{children}</div>
    </div>
  );
}

function Toggle({ title, desc, checked, onChange }: { title: string; desc: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <Row title={title} desc={desc}>
      <Switch checked={checked} onCheckedChange={onChange} aria-label={title} />
    </Row>
  );
}

/** One token = one line: a row of swatches, a custom-colour dial at the end, the hex in mono. */
function Colour({ title, desc, value, onChange, presets, dim }: { title: string; desc?: string; value: string; onChange: (hex: string) => void; presets: { name: string; hex: string }[]; dim?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const custom = !presets.some((p) => p.hex.toLowerCase() === value.toLowerCase());
  return (
    <Row title={title} desc={desc} dim={dim}>
      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-2 sm:justify-end">
        {presets.map((p) => {
          const on = p.hex.toLowerCase() === value.toLowerCase();
          return (
            <button
              key={p.hex}
              type="button"
              title={p.name}
              aria-label={p.name}
              aria-pressed={on}
              onClick={() => onChange(p.hex)}
              className="relative grid h-[26px] w-[26px] place-items-center rounded-full outline-none transition-transform duration-200 hover:scale-110 focus-visible:ring-2 focus-visible:ring-foreground/50"
            >
              <span className="h-[18px] w-[18px] rounded-full ring-1 ring-inset ring-white/15" style={{ background: p.hex }} />
              <span className={cn("absolute inset-0 rounded-full border transition-opacity duration-200", on ? "border-foreground/90 opacity-100" : "opacity-0")} />
            </button>
          );
        })}
        <button
          type="button"
          title="Custom colour"
          aria-label={`${title}: custom colour`}
          onClick={() => input.current?.click()}
          className="relative grid h-[26px] w-[26px] place-items-center rounded-full outline-none transition-transform hover:scale-110 focus-visible:ring-2 focus-visible:ring-foreground/50"
        >
          <span
            className="h-[18px] w-[18px] rounded-full ring-1 ring-inset ring-white/15"
            style={{ background: custom ? value : "conic-gradient(from 200deg, #ff6b6b, #ffd93d, #6bff95, #4dd2ff, #b46eff, #ff6b6b)" }}
          />
          <span className={cn("absolute inset-0 rounded-full border transition-opacity", custom ? "border-foreground/90 opacity-100" : "opacity-0")} />
          <input ref={input} type="color" value={value} onChange={(e) => onChange(e.target.value)} className="pointer-events-none absolute h-0 w-0 opacity-0" tabIndex={-1} aria-hidden />
        </button>
        <span className="ap-mono ml-2 w-[58px] text-[10.5px] uppercase opacity-55 tabular-nums">{value}</span>
      </div>
    </Row>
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
    <section className="@container space-y-0">
      <header className="mb-10 max-w-xl">
        <h2 className="lp-disp text-[44px] leading-[0.95] text-foreground sm:text-5xl">Appearance</h2>
        <p className="mt-3 text-[13px] leading-relaxed text-muted-foreground">Colour, light and surfaces for the whole app. Every change previews live before you save it.</p>
      </header>

      <div className="grid gap-10 @[1040px]:grid-cols-[minmax(0,1fr)_440px] @[1040px]:gap-12">
        <div className="min-w-0 order-last @[1040px]:order-first">
          <Section n="01" title="Palette">
            <Colour title="Interface" desc="Outlines, chart frames, navigation." value={prefs.uiAccent} onChange={(hex) => setPrefs({ uiAccent: hex })} presets={ACCENT_PRESETS} />
            <Colour title="Buttons" desc="The one loud colour: main call-to-action buttons only." value={prefs.btnAccent} onChange={(hex) => setPrefs({ btnAccent: hex })} presets={BTN_PRESETS} />
            <Colour title="Numbers" desc="P&L, percentages and every stat readout." value={prefs.metricAccent} onChange={(hex) => setPrefs({ metricAccent: hex })} presets={ACCENT_PRESETS} />
            <Colour title="Losses" desc="Negative P&L, drawdown, losing trades." value={prefs.negColor} onChange={(hex) => setPrefs({ negColor: hex })} presets={NEG_PRESETS} />
            <Colour title="Text" value={prefs.textColor} onChange={(hex) => setPrefs({ textColor: hex })} presets={TEXT_PRESETS} />
            <Colour title="Canvas" desc="Cards and sidebar follow it." value={prefs.bgColor} onChange={(hex) => setPrefs(canvasPatch(prefs, hex))} presets={BG_PRESETS} />
          </Section>

          <Section n="02" title="Light">
            <Toggle title="Neon glow" desc="Halos on text, charts and highlights." checked={prefs.neonGlow} onChange={(v) => setPrefs({ neonGlow: v })} />
            <Row title="Intensity" dim={!prefs.neonGlow}>
              <div className="flex w-full items-center gap-4">
                <GlowSlider value={prefs.glowIntensity} disabled={!prefs.neonGlow} onChange={(v) => setPrefs({ glowIntensity: v })} />
                <span className="ap-mono w-9 text-right text-[11px] tabular-nums">{prefs.neonGlow ? `${prefs.glowIntensity}` : "—"}</span>
              </div>
            </Row>
            <Row title="Quick levels" dim={!prefs.neonGlow}>
              <div className="inline-flex gap-1 rounded-full border border-border/50 p-0.5 text-[11px] font-medium">
                {[{ l: "Subtle", v: 25 }, { l: "Soft", v: 55 }, { l: "Vivid", v: 80 }, { l: "Full", v: 100 }].map((o) => (
                  <button
                    key={o.l}
                    type="button"
                    disabled={!prefs.neonGlow}
                    onClick={() => setPrefs({ glowIntensity: o.v })}
                    className={cn("rounded-full px-3 py-1 transition-colors disabled:cursor-not-allowed", prefs.glowIntensity === o.v ? "ap-solid bg-foreground" : "opacity-60 hover:opacity-100")}
                  >
                    {o.l}
                  </button>
                ))}
              </div>
            </Row>
            <Toggle title="Performance mode" desc="Stills ambient motion and thins the glow. Saved on this device only." checked={prefs.perfMode} onChange={(v) => setPrefs({ perfMode: v })} />
          </Section>

          <Section n="03" title="Atmosphere">
            <Toggle title="Grid" desc="The faint ambient grid behind every page." checked={prefs.showGrid} onChange={(v) => setPrefs({ showGrid: v })} />
            <Toggle title="Depth gradient" desc="One fixed gradient behind all content." checked={prefs.appGradient} onChange={(v) => setPrefs({ appGradient: v })} />
            <Colour title="Gradient · top" value={prefs.bgAscent} onChange={(hex) => setPrefs({ bgAscent: hex })} presets={ASCENT_PRESETS} dim={!prefs.appGradient} />
            <Colour title="Gradient · bottom" value={prefs.bgDescent} onChange={(hex) => setPrefs({ bgDescent: hex })} presets={DESCENT_PRESETS} dim={!prefs.appGradient} />
            <div className="pt-6"><BackgroundMediaSection /></div>
          </Section>

          <Section n="04" title="Surfaces & type">
            <div className="pt-4"><DisplaySection /></div>
          </Section>

          <Section n="05" title="Saved looks">
            <div className="pt-4"><SavedThemes /></div>
          </Section>
        </div>

        <aside className="order-first @[1040px]:order-last">
          <div className="@[1040px]:sticky @[1040px]:top-20">
            <div className="mb-3 flex items-center justify-between">
              <span className="ap-mono text-[10px] uppercase opacity-55">Live preview</span>
              <span className="relative flex h-1.5 w-1.5"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-primary/60" /><span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-primary" /></span>
            </div>
            <ThemeMockPreview prefs={prefs} />
          </div>
        </aside>
      </div>

      <div className="sticky bottom-4 z-20 mt-12">
        <div className="mx-auto flex max-w-[640px] items-center gap-3 rounded-full border border-border/60 bg-background/80 py-2 pl-5 pr-2 shadow-[0_18px_50px_-18px_rgba(0,0,0,0.8)] backdrop-blur-xl">
          <span className="min-w-0 flex-1 truncate text-[12px]">
            {saveError ? (
              <span style={{ color: "var(--theme-neg-accent)" }}>{saveError}</span>
            ) : hasPendingChanges ? (
              <span className="text-foreground">Unsaved changes</span>
            ) : (saveState === "saved" || displaySavedAt > 0) ? (
              <span className="opacity-60">Saved to your account</span>
            ) : (
              <span className="opacity-60">Synced across your devices</span>
            )}
          </span>
          <button type="button" onClick={() => void resetAll()} disabled={isSaving} className="rounded-full px-3.5 py-2 text-[12px] font-medium opacity-60 transition-opacity hover:opacity-100 disabled:opacity-40">
            Reset<span className="hidden sm:inline">&nbsp;to default</span>
          </button>
          <button
            type="button"
            onClick={() => void saveAll()}
            disabled={isSaving || !hasPendingChanges}
            className="inline-flex min-w-[92px] items-center justify-center gap-2 ap-solid rounded-full bg-foreground px-5 py-2 text-[12.5px] font-semibold transition-opacity disabled:opacity-35"
          >
            {isSaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            {isSaving ? "Saving" : "Save"}
          </button>
        </div>
      </div>
    </section>
  );
}
