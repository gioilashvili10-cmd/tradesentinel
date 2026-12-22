import { useEffect, useRef, useState } from "react";
import { ChevronUp, Pause, Play, StepForward } from "lucide-react";

/** What one replay step is worth. Playing moves the replay forward one step at a time. */
export const REPLAY_STEPS: readonly { min: number; label: string }[] = [
  { min: 1, label: "1m" },
  { min: 5, label: "5m" },
  { min: 15, label: "15m" },
  { min: 60, label: "1h" },
  { min: 240, label: "4h" },
  { min: 1440, label: "1d" },
  { min: 10080, label: "1w" },
];

/** Steps per second for the 1…10 speed slider. */
export const REPLAY_RATES = [1, 2, 3, 5, 8, 12, 20, 40, 80, 150] as const;

const POS_KEY = "bt.replayBarPos";

interface Props {
  playing: boolean;
  atEnd: boolean;
  onPlay: () => void;
  onForward: () => void;
  speed: number;
  onSpeed: (v: number) => void;
  stepMin: number;
  onStep: (m: number) => void;
  /** Short status ("Loading next period…") shown inside the bar. */
  note?: string;
}

/** Floating TradingView-style replay controls: speed slider, play / pause, step size, step forward. Drag it by the grip. */
export function ReplayBar({ playing, atEnd, onPlay, onForward, speed, onSpeed, stepMin, onStep, note }: Props) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(() => {
    try {
      const v = JSON.parse(localStorage.getItem(POS_KEY) || "null");
      if (v && typeof v.x === "number" && typeof v.y === "number") return { x: Math.max(0, Math.min(window.innerWidth - 120, v.x)), y: Math.max(0, Math.min(window.innerHeight - 50, v.y)) };
    } catch { /* storage blocked */ }
    return null;
  });
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const fix = () => setPos((p) => {
      if (!p) return p;
      const el = ref.current;
      const w = el?.offsetWidth ?? 300, h = el?.offsetHeight ?? 44;
      const x = Math.max(0, Math.min(window.innerWidth - w, p.x)), y = Math.max(0, Math.min(window.innerHeight - h, p.y));
      return x === p.x && y === p.y ? p : { x, y };
    });
    window.addEventListener("resize", fix);
    document.addEventListener("fullscreenchange", fix);
    return () => { window.removeEventListener("resize", fix); document.removeEventListener("fullscreenchange", fix); };
  }, []);

  useEffect(() => {
    if (!open) return;
    const h = (e: PointerEvent) => { if (!(e.target as HTMLElement).closest("[data-rb-step]")) setOpen(false); };
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener("pointerdown", h, true); // capture: the bar itself stops pointer events from bubbling
    window.addEventListener("keydown", k);
    return () => { window.removeEventListener("pointerdown", h, true); window.removeEventListener("keydown", k); };
  }, [open]);

  const drag = (e: React.PointerEvent) => {
    const el = ref.current;
    if (!el) return;
    e.preventDefault();
    const r = el.getBoundingClientRect();
    const dx = e.clientX - r.left, dy = e.clientY - r.top;
    let p = { x: r.left, y: r.top };
    const mv = (ev: PointerEvent) => {
      p = { x: Math.max(0, Math.min(window.innerWidth - r.width, ev.clientX - dx)), y: Math.max(0, Math.min(window.innerHeight - r.height, ev.clientY - dy)) };
      setPos(p);
    };
    const up = () => {
      window.removeEventListener("pointermove", mv);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      try { localStorage.setItem(POS_KEY, JSON.stringify(p)); } catch { /* ignore */ }
    };
    window.addEventListener("pointermove", mv);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  };

  const cur = REPLAY_STEPS.find((s) => s.min === stepMin) ?? REPLAY_STEPS[0];
  const pct = ((speed - 1) / 9) * 100;

  return (
    <div ref={ref} className="rb" style={pos ? { left: pos.x, top: pos.y } : { left: "50%", bottom: 76, transform: "translateX(-50%)" }} onPointerDown={(e) => e.stopPropagation()}>
      <style>{`
        .rb{position:fixed;z-index:80;display:flex;align-items:center;gap:0.25rem;padding:0.3125rem 0.5rem 0.3125rem 0.25rem;border-radius:0.75rem;border:1px solid rgba(255,255,255,.09);background:rgba(22,24,29,.97);box-shadow:0 0.875rem 2.5rem rgba(0,0,0,.55);color:#e8e8ea;backdrop-filter:blur(0.625rem);user-select:none}
        .rb-grip{display:inline-flex;padding:0.5rem 0.25rem;cursor:grab;color:rgba(255,255,255,.35);touch-action:none}
        .rb-grip:active{cursor:grabbing}
        .rb-slider{position:relative;width:6rem;height:1.75rem;margin:0 0.375rem 0 2px}
        .rb-slider input{position:absolute;inset:0;width:100%;height:100%;margin:0;appearance:none;-webkit-appearance:none;background:transparent;cursor:pointer}
        .rb-slider input::-webkit-slider-runnable-track{height:0.1875rem;border-radius:0.1875rem;background:linear-gradient(90deg,#f2f2ee var(--p),rgba(255,255,255,.16) var(--p))}
        .rb-slider input::-moz-range-track{height:0.1875rem;border-radius:0.1875rem;background:rgba(255,255,255,.16)}
        .rb-slider input::-moz-range-progress{height:0.1875rem;border-radius:0.1875rem;background:#f2f2ee}
        .rb-slider input::-webkit-slider-thumb{-webkit-appearance:none;width:0.8125rem;height:0.8125rem;margin-top:-0.3125rem;border-radius:50%;background:#f2f2ee;border:0;box-shadow:0 0 0 0.1875rem rgba(0,0,0,.35)}
        .rb-slider input::-moz-range-thumb{width:0.8125rem;height:0.8125rem;border-radius:50%;background:#f2f2ee;border:0}
        .rb-bub{position:absolute;top:-0.5625rem;transform:translateX(-50%);min-width:1rem;padding:0 0.25rem;height:0.9375rem;border-radius:0.3125rem;background:#f2f2ee;color:#0b0b0d;font-size:0.625rem;font-weight:700;line-height:0.9375rem;text-align:center;pointer-events:none;opacity:0;transition:opacity .15s}
        .rb-slider:hover .rb-bub,.rb-slider:focus-within .rb-bub{opacity:1}
        .rb-btn{display:inline-flex;align-items:center;justify-content:center;width:2rem;height:1.875rem;border-radius:0.5rem;color:inherit;transition:background .15s}
        .rb-btn:hover:not(:disabled){background:rgba(255,255,255,.09)}
        .rb-btn:disabled{opacity:.35;cursor:default}
        .rb-step{display:inline-flex;align-items:center;gap:0.25rem;height:1.875rem;padding:0 0.5rem 0 0.625rem;border-radius:0.5rem;font-size:0.8125rem;font-weight:500;color:inherit;transition:background .15s}
        .rb-step:hover{background:rgba(255,255,255,.09)}
        .rb-list{position:absolute;bottom:calc(100% + 0.5rem);right:2.25rem;min-width:4rem;padding:0.3125rem;border-radius:0.75rem;border:1px solid rgba(255,255,255,.09);background:rgba(22,24,29,.99);box-shadow:0 0.875rem 2.5rem rgba(0,0,0,.6);display:flex;flex-direction:column;gap:1px}
        .rb-list button{height:1.875rem;padding:0 0.75rem;border-radius:0.5rem;text-align:left;font-size:0.8125rem;color:rgba(255,255,255,.75)}
        .rb-list button:hover{background:rgba(255,255,255,.09);color:#fff}
        .rb-list button[aria-selected=true]{color:#fff;background:rgba(255,255,255,.12)}
        .rb-note{margin:0 0.375rem;font-size:0.6875rem;color:rgba(255,255,255,.5);white-space:nowrap}
        @media (max-width:520px){.rb-slider{width:4rem}}
      `}</style>
      <span className="rb-grip" onPointerDown={drag} title="Drag" aria-hidden>
        <svg width="10" height="16" viewBox="0 0 10 16" fill="currentColor"><circle cx="2" cy="3" r="1.3" /><circle cx="8" cy="3" r="1.3" /><circle cx="2" cy="8" r="1.3" /><circle cx="8" cy="8" r="1.3" /><circle cx="2" cy="13" r="1.3" /><circle cx="8" cy="13" r="1.3" /></svg>
      </span>
      <div className="rb-slider" style={{ ["--p" as string]: `${pct}%` }} title="Replay speed">
        <span className="rb-bub" style={{ left: `calc(${pct}% + ${6.5 - pct * 0.13}px)` }}>{speed}</span>
        <input type="range" min={1} max={10} step={1} value={speed} aria-label="Replay speed" onChange={(e) => onSpeed(Number(e.target.value))} onPointerUp={(e) => e.currentTarget.blur()} />
      </div>
      <button type="button" className="rb-btn" onClick={(e) => { e.currentTarget.blur(); onPlay(); }} disabled={atEnd} aria-label={playing ? "Pause" : "Play"} title="Play / Pause (Space)">
        {playing ? <Pause className="h-[1.125rem] w-[1.125rem]" /> : <Play className="h-[1.125rem] w-[1.125rem]" />}
      </button>
      <div data-rb-step style={{ position: "relative" }}>
        <button type="button" className="rb-step" onClick={(e) => { e.currentTarget.blur(); setOpen((o) => !o); }} aria-haspopup="listbox" aria-expanded={open} title="Replay step: how much time one step moves">
          {cur.label} <ChevronUp className="h-3.5 w-3.5" style={{ transition: "transform .2s", transform: open ? "none" : "rotate(180deg)" }} />
        </button>
        {open && (
          <div className="rb-list" role="listbox" aria-label="Replay step" style={{ right: 0 }}>
            {REPLAY_STEPS.map((s) => (
              <button key={s.min} type="button" role="option" aria-selected={s.min === stepMin} onClick={(e) => { e.currentTarget.blur(); onStep(s.min); setOpen(false); }}>{s.label}</button>
            ))}
          </div>
        )}
      </div>
      <button type="button" className="rb-btn" onClick={(e) => { e.currentTarget.blur(); onForward(); }} disabled={atEnd} aria-label="Step forward" title="Step forward (→)">
        <StepForward className="h-[1.125rem] w-[1.125rem]" />
      </button>
      {note && <span className="rb-note" role="status" aria-live="polite">{note}</span>}
    </div>
  );
}
