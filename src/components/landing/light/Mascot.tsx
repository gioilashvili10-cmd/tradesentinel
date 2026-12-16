import { useCallback, useEffect, useRef, useState } from "react";
import { reducedMotion } from "./hooks";

export type MascotState = "idle" | "curious" | "focused" | "happy" | "thinking" | "surprised" | "sleeping" | "celebrating";

/** The two eyes of the hero artwork, in the image's own 537×672 pixel space (the original eyes are painted out of the WebP). */
const EYES = [
  { cx: 327.8, cy: 325.6, d: "M273,285 L289,311 L303,326 L312,333 L326,340 L336,343 L356,346 L380,347 L366,332 L343,315 L322,304 Z" },
  { cx: 460.9, cy: 350.8, d: "M491,327 L451,340 L424,355 L446,362 L458,362 L464,360 L473,354 L480,346 Z" },
] as const;

type Spark = { id: number; x: number; y: number; r: number; s: number };

interface Props {
  src: string;
  alt: string;
  width: number;
  height: number;
  /** Draw the animated eyes over the artwork (only the hero artwork has its eyes removed for this). */
  eyes?: boolean;
  /** Resting expression. Hover, click and blinking layer short reactions on top of it. */
  state?: MascotState;
  /** Follow the cursor, react to hover/click and drift with the scroll. */
  interactive?: boolean;
  priority?: boolean;
  className?: string;
  label?: string;
}

const clamp = (n: number, a = -1, b = 1) => Math.min(b, Math.max(a, n));

export function Mascot({ src, alt, width, height, eyes = false, state = "idle", interactive = true, priority = false, className = "", label }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const gaze = useRef<SVGGElement>(null);
  const [blink, setBlink] = useState(false);
  const [hover, setHover] = useState(false);
  const [popped, setPopped] = useState(false);
  const [sparks, setSparks] = useState<Spark[]>([]);
  const sparkId = useRef(0);
  const popTimer = useRef<number | undefined>(undefined);

  // transient expressions sit on top of the resting one
  const shown: MascotState = popped ? "happy" : hover && state === "idle" ? "curious" : state;

  const burst = useCallback((n: number) => {
    const next: Spark[] = Array.from({ length: n }, () => ({
      id: ++sparkId.current,
      x: 12 + Math.random() * 76,
      y: 6 + Math.random() * 52,
      r: Math.round(Math.random() * 50 - 25),
      s: 0.6 + Math.random() * 0.8,
    }));
    setSparks((cur) => [...cur, ...next].slice(-9));
    window.setTimeout(() => setSparks((cur) => cur.filter((s) => !next.some((x) => x.id === s.id))), 1100);
  }, []);

  // cursor / idle gaze, driven by one rAF loop that only runs while the mascot is on screen
  useEffect(() => {
    const el = root.current;
    if (!el || !interactive) return;
    const still = reducedMotion();
    const fine = window.matchMedia?.("(hover: hover) and (pointer: fine)").matches ?? false;
    let visible = true;
    let raf = 0;
    let lastMove = 0;
    const target = { x: 0, y: 0 };
    const cur = { x: 0, y: 0 };
    let scroll = 0;
    const timers: number[] = [];

    const frame = () => {
      raf = 0;
      if (!visible) return;
      cur.x += (target.x - cur.x) * 0.085;
      cur.y += (target.y - cur.y) * 0.085;
      const b = body.current;
      if (b) {
        b.style.setProperty("--tx", `${(cur.x * 7).toFixed(2)}px`);
        b.style.setProperty("--ty", `${(cur.y * 5 + scroll * -16).toFixed(2)}px`);
        b.style.setProperty("--rot", `${(cur.x * 2.4 + scroll * 3.2).toFixed(2)}deg`);
      }
      gaze.current?.style.setProperty("transform", `translate(${(cur.x * 9).toFixed(2)}px, ${(cur.y * 6).toFixed(2)}px)`);
      if (Math.abs(target.x - cur.x) > 0.002 || Math.abs(target.y - cur.y) > 0.002) raf = requestAnimationFrame(frame);
    };
    const kick = () => { if (!raf && visible) raf = requestAnimationFrame(frame); };

    const readScroll = () => {
      const r = el.getBoundingClientRect();
      const vh = window.innerHeight || 1;
      scroll = clamp(((r.top + r.height / 2) - vh / 2) / vh);
      kick();
    };

    const onMove = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      const cx = r.left + r.width * 0.55, cy = r.top + r.height * 0.42;
      const span = Math.max(r.width, 320);
      target.x = clamp((e.clientX - cx) / span * 1.5);
      target.y = clamp((e.clientY - cy) / span * 1.5);
      lastMove = performance.now();
      kick();
    };

    const io = new IntersectionObserver((es) => {
      visible = es.some((e) => e.isIntersecting);
      if (visible) { readScroll(); kick(); }
    }, { rootMargin: "80px" });
    io.observe(el);

    if (!still) {
      if (fine) window.addEventListener("pointermove", onMove, { passive: true });
      window.addEventListener("scroll", readScroll, { passive: true });
      readScroll();
      // small unprompted glances while the cursor is idle (or on touch screens)
      const wander = () => {
        if (visible && performance.now() - lastMove > 2200) {
          target.x = Math.random() < 0.3 ? 0 : (Math.random() - 0.5) * 0.7;
          target.y = Math.random() < 0.3 ? 0 : (Math.random() - 0.5) * 0.45;
          kick();
        }
        timers.push(window.setTimeout(wander, 1800 + Math.random() * 2800));
      };
      timers.push(window.setTimeout(wander, 1600));
    }

    // natural blinking
    const blinkLoop = () => {
      if (visible) { setBlink(true); timers.push(window.setTimeout(() => setBlink(false), 130)); if (Math.random() < 0.18) timers.push(window.setTimeout(() => { setBlink(true); timers.push(window.setTimeout(() => setBlink(false), 120)); }, 260)); }
      timers.push(window.setTimeout(blinkLoop, 2400 + Math.random() * 3200));
    };
    if (eyes) timers.push(window.setTimeout(blinkLoop, 1800));

    return () => {
      io.disconnect();
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("scroll", readScroll);
      cancelAnimationFrame(raf);
      timers.forEach(clearTimeout);
    };
  }, [interactive, eyes]);

  useEffect(() => () => window.clearTimeout(popTimer.current), []);

  const onClick = () => {
    if (!interactive) return;
    window.clearTimeout(popTimer.current);
    setPopped(true);
    burst(5);
    popTimer.current = window.setTimeout(() => setPopped(false), 1500);
  };
  const onKey = (e: React.KeyboardEvent) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onClick(); } };

  const eyeMode = blink && shown !== "sleeping" && shown !== "happy" && shown !== "celebrating" ? "blink" : shown === "celebrating" ? "happy" : shown;

  return (
    <div
      ref={root}
      className={`es-mascot ${className}`}
      data-state={shown}
      data-eye={eyeMode}
      data-hover={hover || undefined}
      data-pop={popped || undefined}
      style={{ aspectRatio: `${width} / ${height}` }}
      onPointerEnter={(e) => { if (interactive && e.pointerType === "mouse") { setHover(true); if (!popped) burst(2); } }}
      onPointerLeave={() => setHover(false)}
      onClick={onClick}
      role={interactive ? "button" : undefined}
      tabIndex={interactive ? 0 : undefined}
      onKeyDown={interactive ? onKey : undefined}
      aria-label={interactive ? (label ?? "Essence mascot. Press to say hello.") : undefined}
    >
      <div className="es-mascot-glow" aria-hidden />
      <div className="es-mascot-float">
        <div className="es-mascot-body" ref={body}>
          <img src={src} alt={interactive ? "" : alt} width={width} height={height} decoding="async" loading={priority ? "eager" : "lazy"} {...(priority ? { fetchPriority: "high" as const } : {})} draggable={false} />
          {eyes && (
            <svg className="es-eyes" viewBox={`0 0 ${width} ${height}`} aria-hidden focusable="false">
              <defs>
                <filter id="es-eye-glow" x="-60%" y="-60%" width="220%" height="220%">
                  <feGaussianBlur stdDeviation="7" result="b" />
                  <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
                </filter>
              </defs>
              <g ref={gaze} filter="url(#es-eye-glow)">
                {EYES.map((e, i) => (
                  <g key={i} className={`es-eye es-eye-${i ? "r" : "l"}`} style={{ transformOrigin: `${e.cx}px ${e.cy}px` }}>
                    <path className="es-eo" d={e.d} />
                    <path className="es-eh" d={`M${e.cx - 34},${e.cy + 12} Q${e.cx},${e.cy - 28} ${e.cx + 34},${e.cy + 12}`} />
                    <path className="es-el" d={`M${e.cx - 34},${e.cy + 4} Q${e.cx},${e.cy + 14} ${e.cx + 34},${e.cy + 4}`} />
                  </g>
                ))}
              </g>
            </svg>
          )}
          <div className="es-sparks" aria-hidden>
            {sparks.map((s) => (
              <i key={s.id} style={{ left: `${s.x}%`, top: `${s.y}%`, ["--r" as string]: `${s.r}deg`, ["--s" as string]: s.s }}>
                <svg viewBox="0 0 24 24"><path d="M12 0 C12.8 7.2 16.8 11.2 24 12 C16.8 12.8 12.8 16.8 12 24 C11.2 16.8 7.2 12.8 0 12 C7.2 11.2 11.2 7.2 12 0Z" /></svg>
              </i>
            ))}
          </div>
          <div className="es-accent" aria-hidden>
            {(shown === "curious" || shown === "thinking") && <b className="es-q">?</b>}
            {shown === "surprised" && <b className="es-ex"><u /><u /><u /></b>}
            {shown === "sleeping" && <b className="es-z"><span>z</span><span>z</span><span>z</span></b>}
            {shown === "celebrating" && <b className="es-conf"><u /><u /><u /><u /><u /></b>}
          </div>
        </div>
      </div>
      <div className="es-mascot-shadow" aria-hidden />
    </div>
  );
}
