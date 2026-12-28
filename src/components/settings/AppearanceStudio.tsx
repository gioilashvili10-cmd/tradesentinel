import { useEffect, useRef, useState, type CSSProperties, type MutableRefObject, type ReactNode } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { CaseSensitive, Check, Image as ImageIcon, LayoutGrid, Layers, Loader2, Palette, Pipette, RotateCcw, X } from "lucide-react";
import { ProGate } from "@/components/ProGate";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { AppearancePreview } from "@/components/settings/AppearancePreview";
import { BackgroundMediaSection } from "@/components/settings/BackgroundMediaSection";
import { CardStyles, NumberFonts } from "@/components/settings/DisplaySection";
import { SavedThemes } from "@/components/settings/SavedThemes";
import { clearAppBg, setAppBgQuality, setAppBgTemplate, setAppBgUrl, updateAppBg, useAppBg } from "@/lib/app-background";
import { tuckIsland } from "@/lib/island-tuck";
import { createPortal } from "react-dom";
import { Toaster } from "@/components/ui/sonner";
import { CARD_RADIUS, applyDisplayPrefs, getDisplayPrefs, saveDisplayPrefs, useDisplayDirty, useDisplayPrefs, type DisplayPrefs } from "@/lib/display-prefs";
import { CLASSIC_DARK_LOOK, FROST_LOOK, canvasPatch, luminance, useThemePreferences, type ThemePrefs } from "@/lib/theme-preferences";
import { cn } from "@/lib/utils";
import "./appearance-studio.css";

/* ---------- curated palettes ---------- */

type Look = Omit<ThemePrefs, "perfMode">;
type Curated = { id: string; name: string; look: Look; ink: DisplayPrefs["pnlInk"]; dots: string[] };
const calm = { appGradient: true, neonGlow: false, glowIntensity: 12, showGrid: false };

const PALETTES: Curated[] = [
  { id: "classic", name: "Realm Classic (Default)", look: FROST_LOOK, ink: "green", dots: ["#1f7161", "#2a8c78", "#e9eef5", "#202a3a", "#0f1522"] },
  {
    id: "cobalt", name: "Cobalt", ink: "black", dots: ["#000000", "#0a0a0a", "#f3f3f3", "#1e5bff", "#ffffff", "#525252", "#003fa3"],
    look: { uiAccent: "#1e5bff", metricAccent: "#ffffff", btnAccent: "#1e5bff", negColor: "#f0707a", textColor: "#f3f3f3", bgColor: "#0a0a0a", bgAscent: "#0a0a0a", bgDescent: "#000000", ...calm },
  },
  {
    id: "obsidian", name: "Midnight Obsidian", ink: "violet", dots: ["#818cf8", "#4f46e5", "#22d3ee", "#1b1e2e", "#07080c"],
    look: { uiAccent: "#818cf8", metricAccent: "#e8eaf6", btnAccent: "#4f46e5", negColor: "#f0707a", textColor: "#dfe2f0", bgColor: "#07080c", bgAscent: "#121426", bgDescent: "#050609", ...calm },
  },
  {
    id: "nordic", name: "Nordic Frost", ink: "black", dots: ["#0369a1", "#38bdf8", "#64748b", "#dbeafe", "#f8fafc"],
    look: { uiAccent: "#4b7fa8", metricAccent: "#12324a", btnAccent: "#0369a1", negColor: "#d9434d", textColor: "#16293a", bgColor: "#e6f0f8", bgAscent: "#f4f9fd", bgDescent: "#d9e8f4", ...calm },
  },
  {
    id: "amber", name: "Cyber Amber", ink: "green", dots: ["#f59e0b", "#b45309", "#1e293b", "#fdefc3", "#d97706"],
    look: { uiAccent: "#d99a2b", metricAccent: "#fbe7b5", btnAccent: "#f59e0b", negColor: "#ef6b5b", textColor: "#efe3c4", bgColor: "#0d1119", bgAscent: "#171c29", bgDescent: "#090c12", ...calm },
  },
  {
    id: "mono", name: "Monochrome Minimal", ink: "black", dots: ["#475569", "#94a3b8", "#ffffff", "#0f172a", "#e2e8f0"],
    look: { uiAccent: "#6b7280", metricAccent: "#111827", btnAccent: "#111827", negColor: "#b4474d", textColor: "#111827", bgColor: "#f1f2f4", bgAscent: "#fafafa", bgDescent: "#e7e8eb", ...calm },
  },
  { id: "dark", name: "Classic Dark", look: CLASSIC_DARK_LOOK, ink: "green", dots: ["#2fc25c", "#808080", "#d6d6d6", "#1a1a1a", "#000000"] },
];

const PALETTE_KEYS = ["uiAccent", "metricAccent", "btnAccent", "negColor", "textColor", "bgColor", "bgAscent", "bgDescent"] as const;

/* ---------- colour presets for fine-tuning ---------- */

const ACCENTS = ["#8592a5", "#f2f2ee", "#9be3b4", "#38a5ff", "#b46eff", "#ff5a8a", "#ffb020"];
const NUMBERS = ["#202a3a", "#f2f2ee", "#9be3b4", "#00ff88", "#38a5ff", "#b46eff", "#ffb020"];
const BUTTONS = ["#202a3a", "#2fc25c", "#3b8bff", "#8b5cf6", "#f43f6e", "#f5a524", "#e9e9e4"];
const LOSSES = ["#e5484d", "#ee8b8b", "#ff4d6d", "#ff7043", "#ff2ea6", "#ffb020", "#94a3b8"];
const TEXTS = ["#202a3a", "#0a0a0a", "#ffffff", "#f5f7fa", "#cbd5e1", "#f5e9d0", "#dbeafe"];
const CANVAS = ["#e9eef5", "#f5f4ef", "#000000", "#08090b", "#141821", "#0b1220", "#140b1c"];
const TOPS = ["#f0f4fa", "#f5f4ef", "#141821", "#1c1f26", "#0b1220", "#1a0f24", "#0b1a14"];
const BOTTOMS = ["#e1e7f0", "#e7e5df", "#000000", "#08090b", "#050914", "#0d0409", "#0a0a0f"];

/* ---------- building blocks ---------- */

/** A palette as a hand of stitched swatch cards, fanned out, each with its code. */
function PaletteFan({ colours }: { colours: string[] }) {
  const mid = (colours.length - 1) / 2;
  return (
    <span className="aps-fan" style={{ "--gaps": colours.length - 1 } as CSSProperties}>
      {colours.map((c, i) => (
        // --k: places from the middle; --t: the same as -1 … 1, for the tilt and the arc
        <i key={c} style={{ background: c, color: luminance(c) > 0.35 ? "#262a33" : "#fff", "--k": i - mid, "--t": (i - mid) / mid } as CSSProperties}>
          <span>#</span>
          <span>{c.slice(1).toUpperCase()}</span>
        </i>
      ))}
    </span>
  );
}

function Colour({ title, desc, value, presets, onChange, dim }: { title: string; desc?: string; value: string; presets: string[]; onChange: (hex: string) => void; dim?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const custom = !presets.some((p) => p.toLowerCase() === value.toLowerCase());
  return (
    <div className={cn("aps-colour", dim && "is-dim")}>
      <div className="flex items-baseline justify-between gap-3">
        <b>{title}</b>
        <code>{value}</code>
      </div>
      {desc && <small>{desc}</small>}
      <div className="aps-dots">
        {presets.map((hex) => (
          <button key={hex} type="button" className="aps-dot" aria-label={`${title} ${hex}`} aria-pressed={hex.toLowerCase() === value.toLowerCase()} onClick={() => onChange(hex)} style={{ "--c": hex } as CSSProperties} />
        ))}
        <button type="button" className="aps-dot aps-dot-pick" aria-label={`${title}: custom colour`} aria-pressed={custom} onClick={() => input.current?.click()} style={{ "--c": custom ? value : "transparent" } as CSSProperties}>
          {!custom && <Pipette />}
          <input ref={input} type="color" value={value} onChange={(e) => onChange(e.target.value)} tabIndex={-1} aria-hidden />
        </button>
      </div>
    </div>
  );
}

function Line({ title, desc, children }: { title: string; desc?: ReactNode; children: ReactNode }) {
  return (
    <div className="aps-line">
      <div className="min-w-0">
        <b>{title}</b>
        {desc && <small>{desc}</small>}
      </div>
      {children}
    </div>
  );
}

function Segments<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { id: T; name: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="aps-seg" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button key={o.id} type="button" role="radio" aria-checked={value === o.id} onClick={() => onChange(o.id)}>{o.name}</button>
      ))}
    </div>
  );
}

/** The photo backdrop, one switch. It never throws away a background the trader uploaded without asking first. */
function SnowSwitch() {
  const bg = useAppBg();
  const on = bg.kind !== "none" && bg.source === "template" && bg.template === "snow";
  const own = bg.kind !== "none" && bg.source === "file";
  const [asking, setAsking] = useState(false);
  const change = (next: boolean) => {
    if (!next) { setAsking(false); void clearAppBg(); return; }
    if (own && !asking) { setAsking(true); return; }
    setAsking(false);
    setAppBgTemplate("snow");
  };
  return (
    <Line title="Background" desc={asking ? <span className="aps-warn">This removes your uploaded background. Press again to confirm.</span> : "Snow panorama behind the app"}>
      <span className="flex shrink-0 items-center gap-2 text-[0.75rem] font-medium">
        {on ? "On" : "Off"}
        <Switch checked={on} onCheckedChange={change} aria-label="Snow panorama background" />
      </span>
    </Line>
  );
}

/** Roundness, frost, shadow and the backdrop: the controls that shape every card. */
function CardShape() {
  const { prefs: look, update } = useDisplayPrefs();
  const { prefs: theme } = useThemePreferences();
  // where the thumb rests while untouched: the light look rounds its cards far more than the dark one
  const own = luminance(theme.bgColor) > 0.45 ? 32 : 14;
  return (
    <>
      <Line title="Card corner roundness" desc={`${CARD_RADIUS.min}px to ${CARD_RADIUS.max}px`}>
        <div className="aps-slide">
          <Slider min={CARD_RADIUS.min} max={CARD_RADIUS.max} step={1} value={[look.cardRadius || own]} onValueChange={(v) => update({ cardRadius: v[0] })} aria-label="Card corner roundness" />
          <output>{look.cardRadius ? `${look.cardRadius}px` : "Auto"}</output>
        </div>
      </Line>
      <Line title="Glass & frost" desc="Solid, frosted or glass">
        <div className="aps-slide">
          <Slider min={0} max={100} step={5} value={[look.cardFrost]} onValueChange={(v) => update({ cardFrost: v[0] })} aria-label="Glass and frost" />
          <output>{look.cardFrost}%</output>
        </div>
      </Line>
      <Line title="Card shadow depth">
        <Segments label="Card shadow depth" value={look.cardDepth} onChange={(cardDepth) => update({ cardDepth })} options={[{ id: "flat", name: "Flat" }, { id: "subtle", name: "Subtle" }, { id: "elevated", name: "Elevated" }]} />
      </Line>
    </>
  );
}

/* ---------- sections ---------- */

function ColoursSection() {
  const { prefs, setPrefs } = useThemePreferences();
  const { prefs: look, update } = useDisplayPrefs();
  return (
    <>
      <p className="aps-note">Curated palettes</p>
      <div className="grid gap-2.5">
        {PALETTES.map((p) => {
          const on = look.pnlInk === p.ink && PALETTE_KEYS.every((k) => prefs[k].toLowerCase() === p.look[k].toLowerCase()) && prefs.appGradient === p.look.appGradient;
          return (
            <button key={p.id} type="button" aria-pressed={on} className={cn("aps-tile aps-palette", on && "is-on")} onClick={() => { setPrefs({ ...p.look }); update({ pnlInk: p.ink }); }}>
              <span className="aps-palette-name">
                <span className="truncate">{p.name}</span>
                {on && <i><Check /></i>}
              </span>
              <PaletteFan colours={p.dots} />
            </button>
          );
        })}
      </div>

      <h4 className="aps-sub">Card style & design</h4>
      <CardShape />
      <SnowSwitch />

      <h4 className="aps-sub">Fine-tune colours</h4>
      <Colour title="Interface" desc="Outlines, chart frames, navigation" value={prefs.uiAccent} presets={ACCENTS} onChange={(uiAccent) => setPrefs({ uiAccent })} />
      <Colour title="Buttons" desc="Main action buttons" value={prefs.btnAccent} presets={BUTTONS} onChange={(btnAccent) => setPrefs({ btnAccent })} />
      <Colour title="Numbers" desc="Profit, percentages and stats" value={prefs.metricAccent} presets={NUMBERS} onChange={(metricAccent) => setPrefs({ metricAccent })} />
      <Colour title="Losses" desc="Negative P&L and losing trades" value={prefs.negColor} presets={LOSSES} onChange={(negColor) => setPrefs({ negColor })} />
      <Colour title="Text" value={prefs.textColor} presets={TEXTS} onChange={(textColor) => setPrefs({ textColor })} />
      <Colour title="Canvas" desc="The page colour; cards follow it" value={prefs.bgColor} presets={CANVAS} onChange={(hex) => setPrefs(canvasPatch(prefs, hex))} />

      <h4 className="aps-sub">Saved looks</h4>
      <div className="aps-saved"><SavedThemes /></div>
    </>
  );
}

function CardsSection() {
  return (
    <>
      <CardShape />
      <CardStyles />
    </>
  );
}

function LayoutSection() {
  const { prefs: look, update } = useDisplayPrefs();
  return (
    <>
      <Line title="Density" desc="Size of text, cards and spacing">
        <Segments label="Density" value={look.density} onChange={(density) => update({ density })} options={[{ id: "compact", name: "Compact" }, { id: "comfortable", name: "Default" }, { id: "spacious", name: "Spacious" }]} />
      </Line>
      <Line title="Dashboard side panels" desc="The two panels at the screen edges">
        <Switch checked={look.sideDocks} onCheckedChange={(sideDocks) => update({ sideDocks })} aria-label="Dashboard side panels" />
      </Line>
      <Line title="Keep the top bar open" desc="Show every page icon without hovering">
        <Switch checked={look.barOpen} onCheckedChange={(barOpen) => update({ barOpen })} aria-label="Keep the top bar open" />
      </Line>
    </>
  );
}

function TypeSection() {
  const { prefs: look, update } = useDisplayPrefs();
  return (
    <>
      <Line title="P&L figure" desc="Colour of the big profit number">
        <Segments label="P&L figure colour" value={look.pnlInk} onChange={(pnlInk) => update({ pnlInk })} options={[{ id: "green", name: "Green" }, { id: "violet", name: "Indigo" }, { id: "black", name: "Black" }]} />
      </Line>
      <h4 className="aps-sub">Number fonts</h4>
      <NumberFonts />
    </>
  );
}

function EffectsSection() {
  const { prefs, setPrefs } = useThemePreferences();
  return (
    <>
      <SnowSwitch />
      <Line title="Performance mode" desc="Stops ambient motion and blur. This device only.">
        <Switch checked={prefs.perfMode} onCheckedChange={(perfMode) => setPrefs({ perfMode })} aria-label="Performance mode" />
      </Line>
      <Line title="Grid" desc="Faint grid behind every page">
        <Switch checked={prefs.showGrid} onCheckedChange={(showGrid) => setPrefs({ showGrid })} aria-label="Grid" />
      </Line>
      <Line title="Depth gradient" desc="One soft gradient behind the content">
        <Switch checked={prefs.appGradient} onCheckedChange={(appGradient) => setPrefs({ appGradient })} aria-label="Depth gradient" />
      </Line>
      <Colour title="Gradient top" value={prefs.bgAscent} presets={TOPS} onChange={(bgAscent) => setPrefs({ bgAscent })} dim={!prefs.appGradient} />
      <Colour title="Gradient bottom" value={prefs.bgDescent} presets={BOTTOMS} onChange={(bgDescent) => setPrefs({ bgDescent })} dim={!prefs.appGradient} />
      <div className="pt-5"><BackgroundMediaSection /></div>
    </>
  );
}

const SECTIONS = [
  { id: "colours", name: "Color Palettes", icon: Palette, body: ColoursSection },
  { id: "cards", name: "Card Styles & Depth", icon: Layers, body: CardsSection },
  { id: "layout", name: "Layout & Density", icon: LayoutGrid, body: LayoutSection },
  { id: "type", name: "Typography & Numbers", icon: CaseSensitive, body: TypeSection },
  { id: "effects", name: "Background & Effects", icon: ImageIcon, body: EffectsSection },
] as const;

/* ---------- the side island ---------- */

/** The section list as a dynamic island standing on its side: icons only, a pill sliding to the chosen one. */
function SideIsland({ active, onPick }: { active: number; onPick: (i: number) => void }) {
  return (
    <div className="aps-slot">
      <nav className="aps-isl" aria-label="Appearance sections" style={{ "--i": active } as CSSProperties}>
        <span className="aps-thumb" aria-hidden />
        {SECTIONS.map((s, i) => (
          <button key={s.id} type="button" aria-label={s.name} aria-current={i === active ? "true" : undefined} onClick={() => onPick(i)}>
            <s.icon />
          </button>
        ))}
      </nav>
    </div>
  );
}

/* ---------- the window ---------- */

/** How everything looked when the window was opened, so Cancel can put it back. */
function useSnapshot() {
  const { prefs, setPrefs } = useThemePreferences();
  const bg = useAppBg();
  const now = () => ({
    theme: prefs,
    look: getDisplayPrefs(),
    bg: { kind: bg.kind, source: bg.source, template: bg.template, url: bg.url, dim: bg.dim, blur: bg.blur, quality: bg.quality },
  });
  const [snap] = useState(now);
  const current = now();
  const changed = JSON.stringify(current) !== JSON.stringify(snap);
  const restore = () => {
    if (JSON.stringify(current.theme) !== JSON.stringify(snap.theme)) setPrefs(snap.theme);
    if (JSON.stringify(current.look) !== JSON.stringify(snap.look)) applyDisplayPrefs(snap.look);
    const a = current.bg, b = snap.bg;
    if (a.kind !== b.kind || a.source !== b.source || a.template !== b.template || a.url !== b.url) {
      if (b.kind === "none") void clearAppBg();
      else if (b.source === "template") setAppBgTemplate(b.template);
      else if (b.source === "url") setAppBgUrl(b.url);
    }
    if (a.dim !== b.dim || a.blur !== b.blur) updateAppBg({ dim: b.dim, blur: b.blur });
    if (a.quality !== b.quality) setAppBgQuality(b.quality);
  };
  return { changed, restore };
}

function AppearanceWindow({ onClose, cancelRef }: { onClose: () => void; cancelRef: MutableRefObject<(() => void) | null> }) {
  const { prefs, setPrefs, savePrefs, isSaving, saveError, hasPendingChanges } = useThemePreferences();
  const { reset: resetDisplay } = useDisplayPrefs();
  const displayDirty = useDisplayDirty();
  const [preview, setPreview] = useState(false);
  useEffect(() => {
    const t = window.setTimeout(() => setPreview(true), 460);
    return () => window.clearTimeout(t);
  }, []);
  const bg = useAppBg();
  const { changed, restore } = useSnapshot();
  const [active, setActive] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const main = useRef<HTMLDivElement>(null);
  const section = SECTIONS[active];
  const Body = section.body;

  const cancel = () => {
    restore();
    onClose();
  };
  useEffect(() => {
    cancelRef.current = cancel;
  });

  const apply = async () => {
    setBusy(true);
    setError(null);
    try {
      if (hasPendingChanges && !(await savePrefs())) throw new Error("Theme save failed. Try again.");
      if (displayDirty) await saveDisplayPrefs();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const reset = () => {
    setPrefs({ ...FROST_LOOK, perfMode: prefs.perfMode });
    resetDisplay();
    if (bg.kind !== "none" && bg.source !== "file") void clearAppBg();
  };

  const problem = error ?? saveError;

  return (
    <>
      <SideIsland active={active} onPick={(i) => { setActive(i); main.current?.scrollTo({ top: 0 }); }} />
      <div className="aps-panel">
        <header className="aps-head">
          <Palette className="h-6 w-6 shrink-0" strokeWidth={1.7} />
          <div className="min-w-0 flex-1">
            <DialogPrimitive.Title className="aps-title">Appearance Settings</DialogPrimitive.Title>
            <DialogPrimitive.Description className="aps-lead">Personalize your trading workspace, colors, and layout</DialogPrimitive.Description>
          </div>
          <button type="button" className="aps-btn" onClick={cancel}>
            <X /> Close
          </button>
        </header>

        <div className="aps-body">
          <div ref={main} className="aps-main">
            <h3 className="aps-h"><section.icon /> {section.name}</h3>
            <Body />
          </div>
          <aside className="aps-side">
            <div className="flex items-center justify-between gap-3">
              <h3 className="aps-h !mb-0 uppercase">Live preview</h3>
              <span className="aps-live"><i /> Real-time preview</span>
            </div>
            {/* the heaviest part: it follows once the window has arrived */}
            {preview ? <AppearancePreview /> : <div className="aps-fit" />}
          </aside>
        </div>

        <footer className="aps-foot">
          <button type="button" className="aps-btn" onClick={reset}>
            <RotateCcw /> <span>Reset to Default</span>
          </button>
          <span className="aps-status" role="status">
            {problem ? <span className="aps-warn">{problem}</span> : changed ? "Previewing changes" : ""}
          </span>
          <button type="button" className="aps-btn" onClick={cancel}>Cancel</button>
          <button type="button" className="aps-btn aps-btn-main" onClick={() => void apply()} disabled={busy || isSaving}>
            {(busy || isSaving) && <Loader2 className="animate-spin" />}
            <span className="aps-wide">Apply & Save Appearance</span>
            <span className="aps-narrow">Save</span>
          </button>
        </footer>
      </div>
    </>
  );
}

/** Opened from the account menu, over whatever page you are on. */
export function AppearanceDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const cancelRef = useRef<(() => void) | null>(null);
  const close = () => onOpenChange(false);
  // The top bar makes way for as long as the window is open. The window is only built once the bar has drawn in:
  // building both at once is what stuttered on slower machines.
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!open) { setShown(false); return; }
    const bringBack = tuckIsland();
    // the page behind is covered: let its endless animations rest too
    const resting = document.getAnimations().filter((x) => x.playState === "running" && x.effect?.getComputedTiming().iterations === Infinity);
    resting.forEach((x) => x.pause());
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const t = window.setTimeout(() => setShown(true), calm ? 0 : 420);
    return () => { window.clearTimeout(t); resting.forEach((x) => x.play()); bringBack(); };
  }, [open]);
  return (
    <>
    {/* the bar normally writes the messages; while it is away they need somewhere to appear */}
    {open && createPortal(<Toaster />, document.body)}
    <DialogPrimitive.Root open={open && shown} onOpenChange={(next) => { if (!next) close(); }}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="aps-overlay" />
        <DialogPrimitive.Content
          className="aps aps-float"
          // a stray click outside must not throw away what was being tried on
          onInteractOutside={(e) => e.preventDefault()}
          onEscapeKeyDown={(e) => {
            e.preventDefault();
            (cancelRef.current ?? close)();
          }}
          onOpenAutoFocus={(e) => e.preventDefault()}
        >
          <ProGate
            title="Appearance studio"
            blurb="Colours, backgrounds, fonts, card styles and saved looks. Included in Pro."
            className="aps-locked"
          >
            <AppearanceWindow onClose={close} cancelRef={cancelRef} />
          </ProGate>
          <button type="button" className="aps-x" onClick={() => (cancelRef.current ?? close)()} aria-label="Close">
            <X />
          </button>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
    </>
  );
}
