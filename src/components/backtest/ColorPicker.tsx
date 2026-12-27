/**
 * The colour window of the chart, laid out like TradingView's: a grid of swatches, the colours you saved, and opacity.
 * Every colour the chart takes goes through it. A colour with less than full opacity is kept as #rrggbbaa.
 */
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { syncedSet } from "@/lib/storage";

const GRAYS = ["#ffffff", "#dbdbdb", "#b8b8b8", "#9c9c9c", "#808080", "#636363", "#4a4a4a", "#222222", "#0f0f0f", "#000000"];
const HUES = ["#f23645", "#ff9800", "#ffeb3b", "#4caf50", "#089981", "#00bcd4", "#2962ff", "#673ab7", "#9c27b0", "#e91e63"];
const mix = (h: string, to: number, t: number) => {
  const n = parseInt(h.slice(1), 16);
  return "#" + [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => hex2(v + (to - v) * t)).join("");
};
const hex2 = (v: number) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0");
const SHADES = [
  ...[0.75, 0.55, 0.38, 0.18].map((t) => HUES.map((h) => mix(h, 255, t))),
  ...[0.25, 0.48].map((t) => HUES.map((h) => mix(h, 0, t))),
].flat();

/** Saved colours: the same list the "Edit chart" window has always kept. */
const SAVED_KEY = "ts.customColors";
const MAX_SAVED = 29;
function loadSaved(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(SAVED_KEY) || "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x === "string" && /^#[0-9a-f]{6}$/i.test(x)).slice(0, MAX_SAVED) : [];
  } catch {
    return [];
  }
}
function storeSaved(list: string[]) {
  try {
    syncedSet(SAVED_KEY, JSON.stringify(list));
  } catch {
    /* storage full or blocked: the colours stay for this visit */
  }
}

/** Any colour the chart uses -> its #rrggbb and its opacity (0..1). */
export function splitColor(css: string): { hex: string; a: number } {
  const t = (css || "").trim().toLowerCase();
  let m = /^#([0-9a-f]{3,8})$/.exec(t);
  if (m) {
    let h = m[1];
    if (h.length === 3 || h.length === 4) h = h.split("").map((x) => x + x).join("");
    if (h.length === 6 || h.length === 8) return { hex: `#${h.slice(0, 6)}`, a: h.length === 8 ? parseInt(h.slice(6), 16) / 255 : 1 };
  }
  m = /^rgba?\(([^)]+)\)$/.exec(t);
  if (m) {
    const n = m[1].split(/[,\s/]+/).filter(Boolean).map(parseFloat);
    if (n.length >= 3 && n.every(Number.isFinite)) return { hex: `#${hex2(n[0])}${hex2(n[1])}${hex2(n[2])}`, a: n[3] ?? 1 };
  }
  return { hex: "#808080", a: 1 };
}
export const joinColor = (hex: string, a: number) => (a >= 0.999 ? hex : `${hex}${hex2(a * 255)}`);

/** The grey-and-white squares that show through a see-through colour. */
export const CHECKS = "repeating-conic-gradient(#b9b9bd 0 25%, #ffffff 0 50%) 0 0 / 8px 8px";
export const paintOver = (c: string) => `linear-gradient(${c}, ${c}), ${CHECKS}`;

const CSS = `
.cpk-sw{width:20px;height:20px;padding:0;border-radius:4px;border:1px solid rgba(128,128,128,.28);cursor:pointer;flex-shrink:0}
.cpk-sw:hover{transform:scale(1.12)}
.cpk-sw[aria-pressed=true]{outline:2px solid var(--cpk-ink);outline-offset:1px}
.cpk-grid{display:grid;grid-template-columns:repeat(10,20px);gap:5px}
.cpk-range{-webkit-appearance:none;appearance:none;flex:1;min-width:0;height:12px;border-radius:99px;cursor:pointer;margin:0}
.cpk-range::-webkit-slider-thumb{-webkit-appearance:none;width:16px;height:16px;border-radius:50%;background:var(--cpk-bg);border:2px solid var(--cpk-ink)}
.cpk-range::-moz-range-thumb{width:12px;height:12px;border-radius:50%;background:var(--cpk-bg);border:2px solid var(--cpk-ink)}
.cpk-in{height:28px;border-radius:6px;border:1px solid rgba(128,128,128,.35);background:transparent;font-size:12px;padding:0 6px;outline:none}
.cpk-in:focus{border-color:#2962ff}
`;

interface Props {
  /** the colour in use; "" means automatic */
  value: string;
  /** what "automatic" looks like */
  fallback?: string;
  onChange: (color: string) => void;
  label: string;
  /** replaces the plain colour square inside the button */
  children?: ReactNode;
  className?: string;
  style?: CSSProperties;
}

/** Is the panel this element sits on a light one? The window opens in the same tone, never white on black. */
function onLightSurface(el: HTMLElement | null): boolean {
  // the replay and its windows are always dark (some are painted with a gradient, which has no background colour to read)
  if (el?.closest(".bt-ws, .bt-modal, .ds")) return false;
  for (let n = el?.parentElement ?? null; n; n = n.parentElement) {
    const m = /^rgba?\(([^)]+)\)$/.exec(getComputedStyle(n).backgroundColor);
    if (!m) continue;
    const [r = 0, g = 0, b = 0, a = 1] = m[1].split(/[,\s/]+/).filter(Boolean).map(parseFloat);
    if (a > 0.5) return 0.299 * r + 0.587 * g + 0.114 * b > 150;
  }
  return document.documentElement.classList.contains("light-canvas");
}

export function ColorPicker({ value, fallback = "#f2f2ee", onChange, label, children, className, style }: Props) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ x: 8, y: 8 });
  const [saved, setSaved] = useState<string[]>([]);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState("");
  const [typed, setTyped] = useState<string | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const cur = splitColor(value || fallback);
  const pct = Math.round(cur.a * 100);
  const [light, setLight] = useState(false);
  const bg = light ? "#ffffff" : "#1e222d";
  const ink = light ? "#131722" : "#d1d4dc";

  const pick = (hex: string) => onChange(joinColor(hex, cur.a || 1));
  const save = () => {
    const c = /^#?[0-9a-f]{6}$/i.test(draft.trim()) ? `#${draft.trim().replace("#", "").toLowerCase()}` : cur.hex;
    const next = [...saved.filter((x) => x.toLowerCase() !== c), c].slice(-MAX_SAVED);
    setSaved(next);
    storeSaved(next);
    pick(c);
    setAdding(false);
  };
  const forget = (c: string) => {
    const next = saved.filter((x) => x !== c);
    setSaved(next);
    storeSaved(next);
  };

  // beside the button, always fully on screen
  useLayoutEffect(() => {
    if (!open || !btn.current || !pop.current) return;
    const r = btn.current.getBoundingClientRect();
    const w = pop.current.offsetWidth, h = pop.current.offsetHeight;
    const below = r.bottom + 6;
    setPos({
      x: Math.max(8, Math.min(window.innerWidth - w - 8, r.left)),
      y: below + h <= window.innerHeight - 8 ? below : Math.max(8, Math.min(r.top - h - 6, window.innerHeight - h - 8)),
    });
  }, [open, adding, saved.length]);

  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!pop.current?.contains(t) && !btn.current?.contains(t)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // only this window closes: the dialog or drawing underneath stays
      e.stopPropagation();
      setOpen(false);
    };
    window.addEventListener("pointerdown", outside, true);
    window.addEventListener("keydown", esc, true);
    return () => {
      window.removeEventListener("pointerdown", outside, true);
      window.removeEventListener("keydown", esc, true);
    };
  }, [open]);

  const vars = { "--cpk-ink": ink, "--cpk-bg": bg, "--theme-text-accent": ink, "--foreground": ink, "--theme-text-rgb": light ? "19,23,34" : "209,212,220" } as CSSProperties;

  return (
    <>
      <button
        ref={btn}
        type="button"
        aria-label={label}
        title={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        className={className}
        style={
          children
            ? style
            : { width: 30, height: 24, padding: 0, flexShrink: 0, borderRadius: 6, border: open ? "2px solid #2962ff" : "1px solid rgba(128,128,128,.4)", background: paintOver(joinColor(cur.hex, cur.a)), cursor: "pointer", ...style }
        }
        onClick={() => {
          if (!open) {
            setLight(onLightSurface(btn.current));
            setSaved(loadSaved());
            setAdding(false);
            setTyped(null);
          }
          setOpen(!open);
        }}
      >
        {children}
      </button>
      {open &&
        createPortal(
          <div
            ref={pop}
            role="dialog"
            aria-label={`${label} colours`}
            onPointerDown={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            style={{ ...vars, position: "fixed", left: pos.x, top: pos.y, zIndex: 1000, maxHeight: "calc(100vh - 16px)", overflowY: "auto", padding: 14, borderRadius: 10, background: bg, color: ink, border: `1px solid ${light ? "rgba(19,23,34,.08)" : "rgba(255,255,255,.1)"}`, boxShadow: "0 8px 30px rgba(0,0,0,.28)", pointerEvents: "auto", textAlign: "left" }}
          >
            <style>{CSS}</style>
            {[GRAYS, HUES].map((row, i) => (
              <div key={i} className="cpk-grid" style={{ marginBottom: i ? 12 : 5 }}>
                {row.map((c) => (
                  <button key={c} type="button" className="cpk-sw" aria-label={c} aria-pressed={cur.hex === c} style={{ background: c }} onClick={() => pick(c)} />
                ))}
              </div>
            ))}
            <div className="cpk-grid">
              {SHADES.map((c, i) => (
                <button key={i} type="button" className="cpk-sw" aria-label={c} aria-pressed={cur.hex === c} style={{ background: c }} onClick={() => pick(c)} />
              ))}
            </div>
            <div style={{ height: 1, margin: "12px 0", background: "rgba(128,128,128,.22)" }} />
            <div className="cpk-grid">
              {saved.map((c) => (
                <button
                  key={c}
                  type="button"
                  className="cpk-sw"
                  aria-label={`Saved ${c}`}
                  aria-pressed={cur.hex === c.toLowerCase()}
                  title={`${c} · right-click to remove`}
                  style={{ background: c }}
                  onClick={() => pick(c.toLowerCase())}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    forget(c);
                  }}
                />
              ))}
              <button
                type="button"
                aria-label="Save a colour"
                aria-expanded={adding}
                title="Save a colour"
                onClick={() => {
                  setDraft(cur.hex);
                  setAdding(!adding);
                }}
                style={{ width: 20, height: 20, padding: 0, border: 0, background: "transparent", fontSize: 20, lineHeight: "18px", cursor: "pointer" }}
              >
                +
              </button>
            </div>
            {adding && (
              <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 10 }}>
                <input
                  type="color"
                  aria-label="Choose any colour"
                  value={/^#[0-9a-f]{6}$/i.test(draft) ? draft : cur.hex}
                  onChange={(e) => {
                    setDraft(e.target.value);
                    pick(e.target.value);
                  }}
                  style={{ width: 30, height: 28, padding: 0, border: 0, background: "none", cursor: "pointer" }}
                />
                <input className="cpk-in" aria-label="Colour code" value={draft} maxLength={7} spellCheck={false} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => e.key === "Enter" && save()} style={{ width: 90 }} />
                <button type="button" onClick={save} style={{ height: 28, padding: "0 12px", borderRadius: 6, border: 0, background: "#2962ff", cursor: "pointer", fontSize: 12, fontWeight: 600, ["--theme-text-accent" as string]: "#ffffff", color: "#fff" }}>
                  Add
                </button>
              </div>
            )}
            <div style={{ marginTop: 14, fontSize: 13, opacity: 0.75 }}>Opacity</div>
            <div style={{ display: "flex", alignItems: "center", gap: 12, marginTop: 6 }}>
              <input
                type="range"
                min={0}
                max={100}
                value={pct}
                aria-label="Opacity"
                className="cpk-range"
                onChange={(e) => onChange(joinColor(cur.hex, Number(e.target.value) / 100))}
                style={{ background: `linear-gradient(90deg, ${cur.hex}00, ${cur.hex}), ${CHECKS}` }}
              />
              <span style={{ display: "inline-flex", alignItems: "center" }}>
                <input
                  className="cpk-in"
                  aria-label="Opacity percent"
                  inputMode="numeric"
                  value={typed ?? `${pct}%`}
                  onFocus={(e) => e.target.select()}
                  onChange={(e) => {
                    setTyped(e.target.value);
                    const n = parseInt(e.target.value, 10);
                    if (Number.isFinite(n)) onChange(joinColor(cur.hex, Math.max(0, Math.min(100, n)) / 100));
                  }}
                  onBlur={() => setTyped(null)}
                  style={{ width: 56, textAlign: "right" }}
                />
              </span>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
