import { Loader2 } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent as RPointerEvent, type ReactNode } from "react";
import { Switch } from "@/components/ui/switch";
import { CLASSIC_DARK_LOOK, FROST_LOOK, canvasPatch, useThemePreferences } from "@/lib/theme-preferences";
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
        <span className="ap-mono text-[0.625rem] opacity-50">{n}</span>
        <h3 className="lp-disp text-[1.625rem] leading-none text-foreground">{title}</h3>
      </div>
      <div>{children}</div>
    </section>
  );
}


/**
 * Glow slider. A bubble rises out of the track above the handle. It is tied to the track by an elastic neck that is anchored under
 * the handle: drag fast and the bubble trails behind, stretching the neck thin until it snaps, then it recoils, squashes and settles.
 * The track itself is rubber too: drag past either end (or fast) and the whole pill stretches toward the pointer, then snaps back.
 * The bubble shows the real glow at the current level. Drawn as one small SVG path (no blur filters), so dragging stays smooth.
 */
const GS_LEVELS = ["Low", "Medium", "High", "Max"] as const;
const gsLevel = (v: number) => GS_LEVELS[v < 25 ? 0 : v < 55 ? 1 : v < 85 ? 2 : 3];
const GS_SOLID = "color-mix(in srgb, rgb(var(--theme-text-rgb)) 9%, rgb(var(--bg-elev-rgb)))";

function GlowSlider({ value, onChange, disabled }: { value: number; onChange: (v: number) => void; disabled?: boolean }) {
  const wrap = useRef<HTMLDivElement>(null);
  const blob = useRef<SVGPathElement>(null);
  const face = useRef<HTMLDivElement>(null);
  const [local, setLocal] = useState(value);
  const [drag, setDrag] = useState(false);
  const [hover, setHover] = useState(false);
  const [focus, setFocus] = useState(false);
  const active = !disabled && (drag || hover || focus);
  const vf = drag ? local : value; // continuous while dragging, so motion is smooth
  const v = Math.round(vf);
  const thumbEl = useRef<HTMLSpanElement>(null);
  const fillEl = useRef<HTMLDivElement>(null);
  const level = gsLevel(v);
  const [prev, setPrev] = useState<string | null>(null);
  const lastLevel = useRef(level);
  const sim = useRef({ x: -1, vx: 0, r: 0, vr: 0, e: 0, ve: 0, lax: -1, p: -1 });
  const rubber = useRef<HTMLDivElement>(null);
  const ptr = useRef<number | null>(null);
  const aim = useRef({ v, active, drag });
  const raf = useRef(0);
  const sent = useRef({ t: 0, timer: 0 });
  const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)));
  const R = 16;
  const TOP = 48;

  // the page behind re-renders on every change, so push to it at most ~15x a second while dragging
  const push = (n: number, final = false) => {
    n = Math.round(n);
    const s = sent.current;
    window.clearTimeout(s.timer);
    const now = performance.now();
    if (final || now - s.t > 66) { s.t = now; onChange(n); }
    else s.timer = window.setTimeout(() => { s.t = performance.now(); onChange(n); }, 66);
  };

  useEffect(() => {
    if (lastLevel.current === level) return;
    setPrev(lastLevel.current);
    lastLevel.current = level;
    const t = window.setTimeout(() => setPrev(null), 260);
    return () => window.clearTimeout(t);
  }, [level]);

  const frame = () => {
    raf.current = 0;
    const el = wrap.current;
    if (!el) return;
    const w = el.clientWidth;
    const { v: val, active: on, drag: dragging } = aim.current;
    const s = sim.current;
    // the shown position glides after the pointer instead of jumping in steps
    if (s.p < 0) s.p = val;
    s.p += (val - s.p) * (1 - Math.exp(-(1 / 60) * 26));
    if (Math.abs(val - s.p) < 0.005) s.p = val;
    const tx = 12 + (w - 24) * (s.p / 100);
    if (thumbEl.current) thumbEl.current.style.left = `${tx}px`;
    if (fillEl.current) fillEl.current.style.width = `${tx + 12 * (s.p / 100)}px`;
    const ax = tx; // anchor: under the handle (before the rubber stretch)
    const tr = on ? 1 : 0;
    if (s.x < 0) { s.x = ax; s.r = tr; }
    const dt = 1 / 60;
    s.vr += ((tr - s.r) * 260 - s.vr * 17) * dt;
    s.r += s.vr * dt;
    // rubber track: stretch follows the pull past the ends and the handle's speed, springs back on release
    const va = s.lax < 0 ? 0 : (ax - s.lax) / dt;
    s.lax = ax;
    const p0 = ptr.current;
    const over = dragging && p0 !== null ? (p0 < 12 ? p0 - 12 : p0 > w - 12 ? p0 - (w - 12) : 0) : 0;
    const et = dragging ? Math.max(-0.06, Math.min(0.06, over / (w * 3) + Math.max(-0.02, Math.min(0.02, va * 0.00002)))) : 0;
    const ek = dragging ? 150 : 320, ec = dragging ? 12 : 17;
    s.ve += ((et - s.e) * ek - s.ve * ec) * dt;
    s.e += s.ve * dt;
    const sxT = 1 + Math.abs(s.e), syT = 1 - Math.abs(s.e) * 0.6;
    const fromLeft = s.e >= 0;
    if (rubber.current) {
      rubber.current.style.transformOrigin = fromLeft ? "0% 50%" : "100% 50%";
      rubber.current.style.transform = `scale(${sxT.toFixed(4)}, ${syT.toFixed(4)})`;
    }
    const ty = TOP + 16 * (1 - syT);
    const axs = fromLeft ? ax * sxT : w - (w - ax) * sxT;
    // loose and stretchy while held, quick and tight when let go
    const k = dragging ? 120 : 340, c = dragging ? 13 : 24;
    s.vx += ((axs - s.x) * k - s.vx * c) * dt;
    s.x += s.vx * dt;
    const rise = Math.max(0, s.r);
    const dx = s.x - axs;
    const stretch = Math.min(0.14, Math.abs(dx) / 240);
    const rx = R * (1 + stretch) * Math.min(1, 0.3 + rise);
    const ry = R * (1 - stretch * 0.7) * Math.min(1, 0.3 + rise);
    const bx = Math.max(rx, Math.min(w - rx, s.x));
    const by = ty + 16 - rise * 30 - Math.abs(s.vx) * 0.012;
    const gap = ty - (by + ry); // clear space between bubble bottom and track top
    const dist = Math.abs(bx - axs);
    const hw = 8 - dist * 0.14 - Math.max(0, gap) * 0.1; // neck half-width thins as it is pulled
    let d = `M ${bx - rx} ${by} A ${rx} ${ry} 0 1 1 ${bx + rx} ${by} A ${rx} ${ry} 0 1 1 ${bx - rx} ${by} Z`;
    if (gap > -2 && hw > 1.4 && rise > 0.05) {
      const nw = Math.min(rx * 0.7, hw);
      const ly = by + ry * Math.sqrt(Math.max(0, 1 - (nw / rx) ** 2));
      const g = Math.max(2, ty - ly);
      d += ` M ${Math.max(1, axs - hw - 7)} ${ty + 2} C ${axs - hw} ${ty}, ${bx - nw} ${ly + g * 0.6}, ${bx - nw} ${ly}` +
           ` L ${bx + nw} ${ly} C ${bx + nw} ${ly + g * 0.6}, ${axs + hw} ${ty}, ${Math.min(w - 1, axs + hw + 7)} ${ty + 2} L ${Math.min(w - 1, axs + hw + 7)} ${ty + 10} L ${Math.max(1, axs - hw - 7)} ${ty + 10} Z`;
    }
    blob.current?.setAttribute("d", d);
    if (face.current) {
      face.current.style.transform = `translate(${bx - R}px, ${by - R}px) scale(${(rx / R).toFixed(3)}, ${(ry / R).toFixed(3)})`;
      face.current.style.opacity = String(Math.max(0, Math.min(1, (rise - 0.4) * 2.2)));
    }
    const calm = !dragging && Math.abs(val - s.p) < 0.005 && Math.abs(s.e) < 0.0004 && Math.abs(s.ve) < 0.002 && Math.abs(dx) < 0.04 && Math.abs(s.vx) < 0.04 && Math.abs(tr - s.r) < 0.002 && Math.abs(s.vr) < 0.002;
    if (!calm) raf.current = requestAnimationFrame(frame);
  };
  const kick = () => { if (!raf.current) raf.current = requestAnimationFrame(frame); };
  useEffect(() => {
    aim.current = { v: vf, active, drag };
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) sim.current.x = -1;
    kick();
  });
  useEffect(() => () => { cancelAnimationFrame(raf.current); window.clearTimeout(sent.current.timer); }, []);

  const at = (clientX: number) => {
    const r = wrap.current?.getBoundingClientRect();
    if (!r) return 0;
    return Math.max(0, Math.min(100, ((clientX - r.left - 12) / (r.width - 24)) * 100));
  };
  const down = (e: RPointerEvent<HTMLDivElement>) => {
    if (disabled) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    ptr.current = e.clientX - (wrap.current?.getBoundingClientRect().left ?? 0);
    const n = at(e.clientX);
    setLocal(n);
    setDrag(true);
    push(n);
  };
  const move = (e: RPointerEvent<HTMLDivElement>) => {
    if (!drag) return;
    ptr.current = e.clientX - (wrap.current?.getBoundingClientRect().left ?? 0);
    const n = at(e.clientX);
    setLocal(n);
    push(n);
    kick();
  };
  const up = (e?: RPointerEvent<HTMLDivElement>) => {
    if (!drag) return;
    if (e) {
      const r = e.currentTarget.getBoundingClientRect();
      setHover(e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom);
    }
    ptr.current = null;
    setDrag(false);
    push(local, true);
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
  const lit = v / 100;

  return (
    <div ref={wrap} className={cn("relative h-[6.5rem] w-full select-none sm:w-[18.75rem]", disabled && "pointer-events-none opacity-50")}>
      {/* track body */}
      {/* bubble + elastic neck, same colour as the track so they read as one body */}
      <svg className="pointer-events-none absolute inset-0 h-full w-full overflow-visible" aria-hidden>
        <path ref={blob} fill={GS_SOLID} d="" />
      </svg>
      <div ref={face} className="pointer-events-none absolute left-0 top-0 flex h-[2rem] w-[2rem] items-center justify-center rounded-full" style={{ opacity: 0 }} aria-hidden>
        <i
          className="block h-2.5 w-2.5 rounded-full"
          style={{
            background: "rgb(var(--theme-text-rgb))",
            opacity: 0.4 + lit * 0.6,
            boxShadow: `0 0 ${2 + lit * 14}px ${lit * 3.5}px rgba(var(--tint-rgb), ${0.2 + lit * 0.7})`,
          }}
        />
      </div>

      {/* interactive track */}
      <div
        role="slider"
        tabIndex={disabled ? -1 : 0}
        aria-label="Glow intensity"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={v}
        aria-valuetext={`${level}, ${v}`}
        aria-disabled={disabled}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={() => { setHover(false); up(); }}
        onPointerEnter={() => setHover(true)}
        onPointerLeave={() => setHover(false)}
        onFocus={(e) => setFocus(e.currentTarget.matches(":focus-visible"))}
        onBlur={() => setFocus(false)}
        onKeyDown={key}
        ref={rubber}
        className="absolute inset-x-0 h-8 cursor-pointer touch-none rounded-full shadow-[inset_0_1px_0_rgba(var(--tint-rgb),0.06)] outline-none focus-visible:ring-2 focus-visible:ring-[rgba(var(--tint-rgb),0.45)]"
        style={{ top: TOP, background: GS_SOLID }}
      >
        <div className="absolute inset-0 overflow-hidden rounded-full">
          <div ref={fillEl} className="absolute inset-y-0 left-0" style={{ borderRadius: "0 62.4375rem 62.4375rem 0", background: `linear-gradient(90deg, rgba(var(--tint-rgb),0), rgba(var(--tint-rgb),${0.08 + lit * 0.26}))` }} />
        </div>
        {Array.from({ length: 10 }, (_, i) => (
          <i key={i} className="absolute top-1/2 h-2 w-px -translate-y-1/2 bg-[rgba(var(--tint-rgb),0.22)]" style={{ left: `calc(12px + (100% - 24px) * ${i / 9})` }} />
        ))}
        <span
          ref={thumbEl}
          className="absolute top-1/2 h-5 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full"
          style={{
            background: "rgb(var(--theme-text-rgb))",
            opacity: 0.94,
            boxShadow: "0 2px 0.5rem rgba(0,0,0,0.45)",
            transform: `scale(${drag ? 1.18 : 1}, ${drag ? 0.94 : 1})`,
            transition: "transform 180ms cubic-bezier(.34,1.5,.64,1)",
          }}
        />
      </div>

      {/* level name, blurs between values */}
      <div className="ap-mono pointer-events-none absolute inset-x-0 bottom-1 h-5 text-center text-[0.6875rem] uppercase tracking-[0.18em]">
        {prev && <span className="gs-out absolute inset-x-0" key={`o-${prev}`}>{prev}</span>}
        <span className={cn("absolute inset-x-0 opacity-70", prev && "gs-in")} key={level}>{level}</span>
      </div>
    </div>
  );
}

function Row({ title, desc, children, dim }: { title: string; desc?: string; children: ReactNode; dim?: boolean }) {
  return (
    <div className={cn("grid gap-3 border-b border-border/30 py-4 transition-opacity sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:gap-8", dim && "opacity-45")}>
      <div className="min-w-0">
        <div className="text-[0.8125rem] font-medium text-foreground">{title}</div>
        {desc && <p className="mt-0.5 max-w-[46ch] text-[0.71875rem] leading-snug opacity-55">{desc}</p>}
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
              className="relative grid h-[1.625rem] w-[1.625rem] place-items-center rounded-full outline-none transition-transform duration-200 hover:scale-110 focus-visible:ring-2 focus-visible:ring-foreground/50"
            >
              <span className="h-[1.125rem] w-[1.125rem] rounded-full ring-1 ring-inset ring-white/15" style={{ background: p.hex }} />
              <span className={cn("absolute inset-0 rounded-full border transition-opacity duration-200", on ? "border-foreground/90 opacity-100" : "opacity-0")} />
            </button>
          );
        })}
        <button
          type="button"
          title="Custom colour"
          aria-label={`${title}: custom colour`}
          onClick={() => input.current?.click()}
          className="relative grid h-[1.625rem] w-[1.625rem] place-items-center rounded-full outline-none transition-transform hover:scale-110 focus-visible:ring-2 focus-visible:ring-foreground/50"
        >
          <span
            className="h-[1.125rem] w-[1.125rem] rounded-full ring-1 ring-inset ring-white/15"
            style={{ background: custom ? value : "conic-gradient(from 200deg, #ff6b6b, #ffd93d, #6bff95, #4dd2ff, #b46eff, #ff6b6b)" }}
          />
          <span className={cn("absolute inset-0 rounded-full border transition-opacity", custom ? "border-foreground/90 opacity-100" : "opacity-0")} />
          <input ref={input} type="color" value={value} onChange={(e) => onChange(e.target.value)} className="pointer-events-none absolute h-0 w-0 opacity-0" tabIndex={-1} aria-hidden />
        </button>
        <span className="ap-mono ml-2 w-[3.625rem] text-[0.65625rem] uppercase opacity-55 tabular-nums">{value}</span>
      </div>
    </Row>
  );
}

export function AppearanceSection() {
  const { prefs, setPrefs, savePrefs, resetToDefaults, hasPendingChanges: themePending, isSaving: themeSaving, saveState, saveError: themeError } = useThemePreferences();
  // Number fonts, card/stat/score styles live in a second store — fold them into the same Save button.
  const displayDirty = useDisplayDirty();
  const { prefs: look, update: updateLook, reset: resetDisplay } = useDisplayPrefs();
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
        <h2 className="lp-disp text-[2.75rem] leading-[0.95] text-foreground sm:text-5xl">Appearance</h2>
        <p className="mt-3 text-[0.8125rem] leading-relaxed text-muted-foreground">Colour, light and surfaces for the whole app. Every change previews live before you save it.</p>
      </header>

      <div className="grid gap-10 @[1040px]:grid-cols-[minmax(0,1fr)_27.5rem] @[1040px]:gap-12">
        <div className="min-w-0 order-last @[1040px]:order-first">
          <Section n="01" title="Palette">
            <Row title="Look" desc="One tap sets the whole palette. Fine-tune below.">
              <div className="flex flex-wrap gap-2">
                {[
                  { name: "Frost", look: FROST_LOOK, swatch: "linear-gradient(135deg,#f6f9ff,#cfdcf6)" },
                  { name: "Classic dark", look: CLASSIC_DARK_LOOK, swatch: "linear-gradient(135deg,#1a1a1a,#000)" },
                ].map((l) => (
                  <button
                    key={l.name}
                    type="button"
                    onClick={() => setPrefs({ ...l.look })}
                    className="inline-flex h-9 items-center gap-2 rounded-full border border-foreground/15 px-3.5 text-[0.78125rem] font-semibold outline-none transition-transform hover:scale-[1.03] focus-visible:ring-2 focus-visible:ring-foreground/50"
                  >
                    <span className="h-4 w-4 rounded-full ring-1 ring-inset ring-black/10" style={{ background: l.swatch }} />
                    {l.name}
                  </button>
                ))}
              </div>
            </Row>
            <Colour title="Interface" desc="Outlines, chart frames, navigation." value={prefs.uiAccent} onChange={(hex) => setPrefs({ uiAccent: hex })} presets={ACCENT_PRESETS} />
            <Colour title="Buttons" desc="The one loud colour: main call-to-action buttons only." value={prefs.btnAccent} onChange={(hex) => setPrefs({ btnAccent: hex })} presets={BTN_PRESETS} />
            <Colour title="Numbers" desc="P&L, percentages and every stat readout." value={prefs.metricAccent} onChange={(hex) => setPrefs({ metricAccent: hex })} presets={ACCENT_PRESETS} />
            <Colour title="Losses" desc="Negative P&L, drawdown, losing trades." value={prefs.negColor} onChange={(hex) => setPrefs({ negColor: hex })} presets={NEG_PRESETS} />
            <Row title="P&L figure" desc="The big profit number. Black turns white on a dark canvas; losses keep the loss colour.">
              <div className="flex gap-2" role="group" aria-label="P&L figure colour">
                {([
                  { id: "green", name: "Green", swatch: "linear-gradient(180deg,#2a8c78,#14524a)" },
                  { id: "violet", name: "Indigo", swatch: "linear-gradient(180deg,#4b39c9,#1d0f6e)" },
                  { id: "black", name: "Black", swatch: "linear-gradient(180deg,#2a2e3c,#030304)" },
                ] as const).map((o) => (
                  <button
                    key={o.id}
                    type="button"
                    aria-pressed={look.pnlInk === o.id}
                    onClick={() => updateLook({ pnlInk: o.id })}
                    className={cn(
                      "inline-flex h-9 items-center gap-2 rounded-full border px-3.5 text-[0.78125rem] font-semibold outline-none transition-transform hover:scale-[1.03] focus-visible:ring-2 focus-visible:ring-foreground/50",
                      look.pnlInk === o.id ? "border-foreground/80" : "border-foreground/15",
                    )}
                  >
                    <span className="h-4 w-4 rounded-full ring-1 ring-inset ring-white/20" style={{ background: o.swatch }} />
                    {o.name}
                  </button>
                ))}
              </div>
            </Row>
            <Colour title="Text" value={prefs.textColor} onChange={(hex) => setPrefs({ textColor: hex })} presets={TEXT_PRESETS} />
            <Colour title="Canvas" desc="Cards and sidebar follow it." value={prefs.bgColor} onChange={(hex) => setPrefs(canvasPatch(prefs, hex))} presets={BG_PRESETS} />
          </Section>

          <Section n="02" title="Light">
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
              <span className="ap-mono text-[0.625rem] uppercase opacity-55">Live preview</span>
              <span className="relative flex h-1.5 w-1.5"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-primary/60" /><span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-primary" /></span>
            </div>
            <ThemeMockPreview prefs={prefs} />
          </div>
        </aside>
      </div>

      <div className="sticky bottom-4 z-20 mt-12">
        <div className="mx-auto flex max-w-[40rem] items-center gap-3 rounded-full border border-border/60 bg-background/80 py-2 pl-5 pr-2 shadow-[0_1.125rem_3.125rem_-1.125rem_rgba(0,0,0,0.8)] backdrop-blur-xl">
          <span className="min-w-0 flex-1 truncate text-[0.75rem]">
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
          <button type="button" onClick={() => void resetAll()} disabled={isSaving} className="rounded-full px-3.5 py-2 text-[0.75rem] font-medium opacity-60 transition-opacity hover:opacity-100 disabled:opacity-40">
            Reset<span className="hidden sm:inline">&nbsp;to default</span>
          </button>
          <button
            type="button"
            onClick={() => void saveAll()}
            disabled={isSaving || !hasPendingChanges}
            className="inline-flex min-w-[5.75rem] items-center justify-center gap-2 ap-solid rounded-full bg-foreground px-5 py-2 text-[0.78125rem] font-semibold transition-opacity disabled:opacity-35"
          >
            {isSaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            {isSaving ? "Saving" : "Save"}
          </button>
        </div>
      </div>
    </section>
  );
}
