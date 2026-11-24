import { Loader2 } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import { Switch } from "@/components/ui/switch";
import { Slider } from "@/components/ui/slider";
import { canvasPatch, useThemePreferences, type ThemePrefs } from "@/lib/theme-preferences";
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



/* ---------- curated looks: finished palettes, one tap ---------- */
type Look = { id: string; name: string; note: string; prefs: Pick<ThemePrefs, "uiAccent" | "metricAccent" | "negColor" | "textColor" | "bgColor" | "bgAscent" | "bgDescent" | "appGradient" | "neonGlow" | "glowIntensity"> };
const mk = (id: string, name: string, note: string, uiAccent: string, metricAccent: string, negColor: string, textColor: string, bgColor: string, bgAscent: string, bgDescent: string, glow = 0): Look => ({
  id, name, note, prefs: { uiAccent, metricAccent, negColor, textColor, bgColor, bgAscent, bgDescent, appGradient: true, neonGlow: glow > 0, glowIntensity: glow || 30 },
});
const LOOKS: Look[] = [
  mk("obsidian", "Obsidian", "The default", "#f2f2ee", "#9be3b4", "#ee8b8b", "#f1f1ee", "#000000", "#0c0c0c", "#030303"),
  mk("graphite", "Graphite", "Cool grey", "#d4d4d8", "#a7f3d0", "#fca5a5", "#f4f4f5", "#09090b", "#18181b", "#050506"),
  mk("midnight", "Midnight", "Deep blue", "#9cc7ff", "#7ff2ff", "#ff8fa3", "#e8f0ff", "#050914", "#0f1a33", "#02040a"),
  mk("amethyst", "Amethyst", "Violet night", "#c9b6ff", "#e0c3ff", "#ff8fb1", "#f3eeff", "#0a0612", "#1a0f2b", "#05030a"),
  mk("terminal", "Terminal", "Green phosphor", "#00ff88", "#00ff88", "#ff4d6d", "#d9ffe9", "#030806", "#0a1a12", "#010403", 55),
  mk("ember", "Ember", "Warm amber", "#ffb020", "#ffd48a", "#ff7043", "#fff3e0", "#0a0603", "#1c1209", "#030201"),
  mk("rose", "Rosé", "Soft pink", "#ff9db8", "#ffc2d4", "#ff5a8a", "#fff0f4", "#0d0509", "#1f0b14", "#040102"),
  mk("bone", "Bone", "Light paper", "#141414", "#1f7a4d", "#b91c1c", "#0a0a0a", "#f5f4ef", "#f5f4ef", "#e7e5df"),
];
const sameLook = (a: Look["prefs"], p: ThemePrefs) =>
  (["uiAccent", "metricAccent", "negColor", "textColor", "bgColor", "bgAscent", "bgDescent"] as const).every((k) => a[k].toLowerCase() === p[k].toLowerCase());

function LookCard({ look, active, onPick }: { look: Look; active: boolean; onPick: () => void }) {
  const q = look.prefs;
  return (
    <button
      type="button"
      onClick={onPick}
      aria-pressed={active}
      className="group relative text-left outline-none"
    >
      <span
        className={cn(
          "relative block aspect-[4/3] overflow-hidden rounded-xl border transition-all duration-300 group-hover:-translate-y-0.5",
          active ? "border-foreground/80 shadow-[0_10px_30px_-12px_rgba(0,0,0,0.9)]" : "border-white/10 group-hover:border-white/30",
        )}
        style={{ background: `linear-gradient(180deg, ${q.bgAscent}, ${q.bgDescent})` }}
      >
        <span className="absolute inset-x-0 top-0 h-px" style={{ background: `linear-gradient(90deg, transparent, ${q.uiAccent}88, transparent)` }} />
        <span className="absolute left-3 top-3 h-1.5 w-1.5 rounded-full" style={{ background: q.uiAccent }} />
        <span className="absolute left-6 top-[11px] h-[3px] w-8 rounded-full" style={{ background: q.textColor, opacity: 0.35 }} />
        <span className="absolute bottom-6 left-3 text-[17px] font-semibold leading-none" style={{ fontVariantNumeric: "tabular-nums", color: q.metricAccent, textShadow: q.neonGlow ? `0 0 12px ${q.metricAccent}77` : "none" }}>+$1,248</span>
        <span className="absolute bottom-3 left-3 text-[9px] font-medium leading-none" style={{ fontVariantNumeric: "tabular-nums", color: q.negColor }}>−$212</span>
        <span className="absolute bottom-3 right-3 flex items-end gap-[3px]">
          {[10, 16, 12, 22, 18, 28].map((h, i) => (
            <i key={i} className="block w-[3px] rounded-sm" style={{ height: h, background: i % 4 === 2 ? q.negColor : q.uiAccent, opacity: i === 5 ? 1 : 0.55 }} />
          ))}
        </span>
        {active && <span className="absolute right-2.5 top-2.5 h-1.5 w-1.5 rounded-full bg-foreground shadow-[0_0_8px_currentColor]" />}
      </span>
      <span className="mt-2 flex items-baseline justify-between gap-2 px-0.5">
        <span className={cn("text-[12.5px] font-medium transition-opacity", active ? "opacity-100" : "opacity-80 group-hover:opacity-100")}>{look.name}</span>
        <span className="truncate text-[10.5px] opacity-45">{look.note}</span>
      </span>
    </button>
  );
}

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
          <Section n="00" title="Looks">
            <p className="py-4 text-[11.5px] leading-snug opacity-55">Start from a finished look, then fine-tune anything below.</p>
            <div className="grid grid-cols-2 gap-x-4 gap-y-5 pb-2 sm:grid-cols-4">
              {LOOKS.map((l) => (
                <LookCard key={l.id} look={l} active={sameLook(l.prefs, prefs)} onPick={() => setPrefs(l.prefs)} />
              ))}
            </div>
          </Section>

          <Section n="01" title="Palette">
            <Colour title="Interface" desc="Outlines, chart frames, navigation." value={prefs.uiAccent} onChange={(hex) => setPrefs({ uiAccent: hex })} presets={ACCENT_PRESETS} />
            <Colour title="Numbers" desc="P&L, percentages and every stat readout." value={prefs.metricAccent} onChange={(hex) => setPrefs({ metricAccent: hex })} presets={ACCENT_PRESETS} />
            <Colour title="Losses" desc="Negative P&L, drawdown, losing trades." value={prefs.negColor} onChange={(hex) => setPrefs({ negColor: hex })} presets={NEG_PRESETS} />
            <Colour title="Text" value={prefs.textColor} onChange={(hex) => setPrefs({ textColor: hex })} presets={TEXT_PRESETS} />
            <Colour title="Canvas" desc="Cards and sidebar follow it." value={prefs.bgColor} onChange={(hex) => setPrefs(canvasPatch(prefs, hex))} presets={BG_PRESETS} />
          </Section>

          <Section n="02" title="Light">
            <Toggle title="Neon glow" desc="Halos on text, charts and highlights." checked={prefs.neonGlow} onChange={(v) => setPrefs({ neonGlow: v })} />
            <Row title="Intensity" dim={!prefs.neonGlow}>
              <div className="flex w-full items-center gap-4 sm:w-[340px]">
                <Slider className="flex-1" min={0} max={100} step={1} value={[prefs.glowIntensity]} disabled={!prefs.neonGlow} aria-label="Glow intensity" onValueChange={(v) => setPrefs({ glowIntensity: v[0] ?? 0 })} />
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
