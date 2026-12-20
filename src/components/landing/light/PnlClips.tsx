import { useCallback, useEffect, useRef, useState } from "react";
import type { CSSProperties, KeyboardEvent, PointerEvent as ReactPointerEvent } from "react";
import { ArrowRight, Pause, Play } from "lucide-react";
import { reducedMotion } from "./hooks";

interface Clip {
  id: string;
  name: string;
  tag: string;
  accent: string;
  title: string;
  body: string;
  points: string[];
  src: string;
  poster: string;
}

/** Sample clips exported from Essence's P&L share dialog. Files live in /public/landing/clips. */
const CLIPS: Clip[] = [
  {
    id: "bloom", name: "Neon Bloom", tag: "High energy", accent: "#2fd08a",
    title: "For the days you want to celebrate.",
    body: "Colour-soaked frames and a glowing green number. Loud, bright and impossible to scroll past.",
    points: ["Your P&L lit up in green on a winning day", "Date and trade count on the frame", "Your handle in the corner, every time"],
    src: "/landing/clips/bloom.mp4", poster: "/landing/clips/bloom.webp",
  },
  {
    id: "midnight", name: "Midnight", tag: "Cinematic dark", accent: "#6a74d9",
    title: "For the quiet, disciplined days.",
    body: "Deep shadows, slow light and a number that speaks softly. The process was the win, so the clip looks like it.",
    points: ["Moody, high-contrast cinematic frames", "Date and handle, nothing else in the way", "Looks right in a feed, a story or a chat"],
    src: "/landing/clips/midnight.mp4", poster: "/landing/clips/midnight.webp",
  },
  {
    id: "reel", name: "Retro Reel", tag: "Film & VHS", accent: "#e0a43a",
    title: "For traders who like a win with character.",
    body: "Tape grain, glitch cuts and a ticking timecode. A nostalgic cut that feels like it was shot, not exported.",
    points: ["Tape-deck overlay with a running timecode", "Geometric glitch transitions", "A look nobody else in the feed has"],
    src: "/landing/clips/reel.mp4", poster: "/landing/clips/reel.webp",
  },
];

const N = CLIPS.length;
const tick = <svg viewBox="0 0 16 16" aria-hidden><path d="M3.5 8.5l3 3 6-7" /></svg>;

export function PnlClips({ signedIn, onStart }: { signedIn: boolean; onStart: () => void }) {
  const [active, setActive] = useState(0);
  const [visible, setVisible] = useState(false);
  const [paused, setPaused] = useState(false);
  const [reduced, setReduced] = useState(false);
  const secRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const tabsRef = useRef<(HTMLButtonElement | null)[]>([]);
  const vids = useRef<(HTMLVideoElement | null)[]>([]);
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const tiltFrame = useRef(0);

  const go = useCallback((i: number) => setActive(((i % N) + N) % N), []);

  // Respect reduced motion: nothing autoplays, the person starts playback themselves.
  useEffect(() => {
    const r = reducedMotion();
    setReduced(r);
    if (r) setPaused(true);
  }, []);

  // Only play while the section is actually on screen.
  useEffect(() => {
    const el = secRef.current;
    if (!el || typeof IntersectionObserver === "undefined") { setVisible(true); return; }
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { threshold: 0.3 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // One clip plays at a time. The others are reset to their poster so the side cards stay clean.
  useEffect(() => {
    vids.current.forEach((v, i) => {
      if (!v) return;
      v.muted = true;
      if (i === active) {
        v.preload = "auto";
        if (visible && !paused) {
          const p = v.play();
          if (p && typeof p.catch === "function") p.catch(() => setPaused(true));
        } else v.pause();
      } else {
        v.pause();
        if (v.currentTime > 0 || v.readyState > 0) v.load();
      }
    });
  }, [active, visible, paused]);

  // Progress under the active tab, written straight to the DOM so React does not re-render every frame.
  useEffect(() => {
    let raf = 0;
    const loop = () => {
      const v = vids.current[active];
      const t = tabsRef.current[active];
      if (v && t && v.duration) t.style.setProperty("--p", String(Math.min(1, v.currentTime / v.duration)));
      raf = requestAnimationFrame(loop);
    };
    tabsRef.current.forEach((t, i) => t?.style.setProperty("--p", "0"));
    if (visible && !paused) raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [active, visible, paused]);

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (reduced || e.pointerType !== "mouse") return;
    const el = stageRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width - 0.5) * 2;
    const y = ((e.clientY - r.top) / r.height - 0.5) * 2;
    cancelAnimationFrame(tiltFrame.current);
    tiltFrame.current = requestAnimationFrame(() => {
      el.style.setProperty("--tx", x.toFixed(3));
      el.style.setProperty("--ty", y.toFixed(3));
    });
  };
  const onPointerLeave = () => {
    const el = stageRef.current;
    if (!el) return;
    cancelAnimationFrame(tiltFrame.current);
    el.style.setProperty("--tx", "0");
    el.style.setProperty("--ty", "0");
  };
  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => { swipe.current = { x: e.clientX, y: e.clientY }; };
  const onPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    const s = swipe.current; swipe.current = null;
    if (!s) return;
    const dx = e.clientX - s.x, dy = e.clientY - s.y;
    if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.4) go(active + (dx < 0 ? 1 : -1));
  };

  const onTabKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "ArrowRight" || e.key === "ArrowDown") { e.preventDefault(); go(active + 1); tabsRef.current[(active + 1) % N]?.focus(); }
    else if (e.key === "ArrowLeft" || e.key === "ArrowUp") { e.preventDefault(); go(active - 1); tabsRef.current[(active + N - 1) % N]?.focus(); }
  };

  const clip = CLIPS[active];
  const posOf = (i: number) => { const d = (i - active + N) % N; return d === 0 ? "is-active" : d === 1 ? "is-next" : "is-prev"; };

  return (
    <section id="clips" className="es-sec es-clips" aria-labelledby="es-clips-h" ref={secRef}>
      <div className="es-wrap">
        <div className="es-head">
          <span className="es-eyebrow" data-rv><i />P&amp;L clips</span>
          <h2 id="es-clips-h" data-rv>Your best day, <em className="ser">directed.</em></h2>
          <p className="lead" data-rv>Turn any trading day into a short, cinematic clip. Your number takes centre stage, your handle stays on every frame, and it is ready to share.</p>
        </div>

        <div className="es-clips-wrap" data-rv>
          <div
            className="es-clips-stage" ref={stageRef}
            onPointerMove={onPointerMove} onPointerLeave={onPointerLeave} onPointerDown={onPointerDown} onPointerUp={onPointerUp}
          >
            {CLIPS.map((c, i) => {
              const pos = posOf(i);
              const isActive = pos === "is-active";
              return (
                <div
                  key={c.id} className={`es-clip ${pos}`} style={{ ["--acc" as string]: c.accent } as CSSProperties}
                  role={isActive ? undefined : "button"} tabIndex={isActive ? -1 : 0}
                  aria-label={isActive ? undefined : `Show the ${c.name} clip`}
                  onClick={isActive ? undefined : () => go(i)}
                  onKeyDown={isActive ? undefined : (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(i); } }}
                >
                  <div className="es-clip-bezel">
                    <div className="es-clip-screen">
                      <video
                        ref={(el) => { vids.current[i] = el; }}
                        poster={c.poster} src={c.src} muted playsInline preload="none"
                        disablePictureInPicture controlsList="nodownload noremoteplayback"
                        aria-label={`${c.name} sample P&L clip`}
                        onEnded={isActive ? () => go(active + 1) : undefined}
                      />
                    </div>
                    <span className="es-clip-led" aria-hidden />
                  </div>
                </div>
              );
            })}
          </div>
          <div className="es-clips-floor" aria-hidden />
        </div>

        <div className="es-clips-ctl" data-rv>
          <div className="es-clips-tabs" role="tablist" aria-label="Clip styles" onKeyDown={onTabKey}>
            {CLIPS.map((c, i) => (
              <button
                key={c.id} role="tab" type="button" id={`es-clip-tab-${c.id}`} aria-selected={i === active} aria-controls="es-clip-panel"
                tabIndex={i === active ? 0 : -1} className="es-clips-tab" ref={(el) => { tabsRef.current[i] = el; }}
                onClick={() => go(i)}
              >
                <span className="es-clips-dot" style={{ background: c.accent }} />{c.name}<i aria-hidden />
              </button>
            ))}
          </div>
          <button
            type="button" className="es-clips-pp" aria-pressed={paused}
            aria-label={paused ? "Play clip" : "Pause clip"} onClick={() => setPaused((p) => !p)}
          >
            {paused ? <Play size={18} fill="currentColor" /> : <Pause size={18} fill="currentColor" />}
          </button>
        </div>

        <div className="es-clips-info" id="es-clip-panel" role="tabpanel" aria-labelledby={`es-clip-tab-${clip.id}`} data-rv>
          <div className="es-clips-info-body" key={clip.id} style={{ ["--acc" as string]: clip.accent } as CSSProperties}>
            <div className="es-clips-copy">
              <span className="es-clips-tag"><i />{clip.tag}</span>
              <h3>{clip.title}</h3>
              <p>{clip.body}</p>
              <div className="es-hero-cta">
                <button className="es-btn es-btn-dark" onClick={onStart}>{signedIn ? "Open app" : "Make your first clip"} <ArrowRight size={16} /></button>
              </div>
            </div>
            <ul className="es-ticks">
              {clip.points.map((t) => <li key={t}>{tick}{t}</li>)}
            </ul>
          </div>
        </div>
        <p className="es-clips-note">Sample clips. Yours show your own numbers.</p>
      </div>
    </section>
  );
}
