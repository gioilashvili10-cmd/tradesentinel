import { useEffect, useRef, useState, type ComponentType, type CSSProperties, type PointerEvent as RPointerEvent } from "react";
import { AtSign, BarChart3, BookOpen, Camera, Code2, Eye, Link2, Linkedin, Mail, MessageCircle, Music2, Play, Radio, Send, ShoppingBag, Slack, Star, Volume2, VolumeX } from "lucide-react";
import { LogoMark } from "@/components/LogoMark";
import { safeMedia, safeUrl, type BioData, type BioStats, type LINK_ICONS, type LinkIcon } from "@/lib/bio";
import { PLATFORMS, platformForHost, type Platform } from "@/lib/platforms";
import "./bio.css";

type Glyph = ComponentType<{ className?: string }>;

const ICONS: Record<(typeof LINK_ICONS)[number], Glyph> = {
  auto: Link2, link: Link2, journal: BookOpen, chart: BarChart3, chat: MessageCircle, x: AtSign, video: Play, camera: Camera,
  music: Music2, send: Send, live: Radio, code: Code2, mail: Mail, shop: ShoppingBag, star: Star,
};

/** One drawing per platform: its logo outline, its picture, or (when we have neither) its first letter. */
const logo = (p: Platform): Glyph => {
  if (p.img) return ({ className }) => <img src={p.img} alt="" className={className} draggable={false} />;
  if (p.path) return ({ className }) => <svg viewBox={p.box ?? "0 0 24 24"} fill="currentColor" className={className} aria-hidden><path d={p.path} /></svg>;
  if (p.key === "p-linkedin") return Linkedin;
  if (p.key === "p-slack") return Slack;
  return ({ className }) => (
    <svg viewBox="0 0 24 24" className={className} aria-hidden>
      <rect x="1.5" y="1.5" width="21" height="21" rx="6" fill="none" stroke="currentColor" strokeWidth="2" />
      <text x="12" y="16.6" textAnchor="middle" fontSize="13" fontWeight="800" fill="currentColor">{p.name[0]}</text>
    </svg>
  );
};
const LOGOS = new Map(PLATFORMS.map((p) => [p.key, logo(p)]));

/** The icon a link is drawn with: the one picked, or ("auto") worked out from the address. */
export function iconFor(icon: LinkIcon, url: string): Glyph {
  const picked = LOGOS.get(icon);
  if (picked) return picked;
  if (icon !== "auto") return ICONS[icon as keyof typeof ICONS] ?? Link2;
  const href = safeUrl(url);
  if (href.startsWith("mailto:")) return Mail;
  try {
    const host = new URL(href).hostname.replace(/^www\./, "");
    if (/(^|\.)tradesentinel\.co$/.test(host)) return BookOpen;
    const hit = platformForHost(host);
    if (hit) return LOGOS.get(hit.key)!;
  } catch { /* not a link yet */ }
  return Link2;
}

export const initials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map((p) => p[0] ?? "").join("").toUpperCase() || "?";

const money = (n: number) => `${n < 0 ? "-" : "+"}$${Math.abs(n).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;

const calm = () => typeof window !== "undefined" && (window.matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.classList.contains("perf-lite"));

function Spark({ points }: { points: number[] }) {
  if (points.length < 2) return null;
  const xy = points.map((p, i) => `${((i / (points.length - 1)) * 100).toFixed(2)},${(28 - p * 24).toFixed(2)}`);
  return (
    <svg className="bio-spark" viewBox="0 0 100 32" preserveAspectRatio="none" aria-hidden>
      <path className="bio-spark-fill" d={`M0,32 L${xy.join(" L")} L100,32 Z`} />
      <polyline className="bio-spark-line" points={xy.join(" ")} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/** Snow / stars / embers, plus the sparkle that follows the pointer. */
function Particles({ kind, trail, accent }: { kind: string; trail: boolean; accent: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const host = canvas?.parentElement;
    if (!canvas || !host || calm()) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    let w = 0, h = 0, raf = 0, last = performance.now();
    type P = { x: number; y: number; vx: number; vy: number; r: number; a: number; life: number };
    let base: P[] = [];
    const sparks: P[] = [];
    const rnd = (a: number, b: number) => a + Math.random() * (b - a);
    const size = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      w = canvas.clientWidth; h = canvas.clientHeight;
      canvas.width = w * dpr; canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const count = kind === "none" ? 0 : Math.min(140, Math.round((w * h) / 9000));
      base = Array.from({ length: count }, () => ({
        x: rnd(0, w), y: rnd(0, h), r: rnd(0.6, kind === "stars" ? 1.6 : 2.4), a: rnd(0.25, 0.9), life: rnd(0, Math.PI * 2),
        vx: kind === "stars" ? 0 : rnd(-10, 10), vy: kind === "snow" ? rnd(18, 46) : kind === "embers" ? -rnd(14, 42) : 0,
      }));
    };
    const draw = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      ctx.clearRect(0, 0, w, h);
      for (const p of base) {
        p.x += p.vx * dt; p.y += p.vy * dt; p.life += dt;
        if (p.y > h + 4) p.y = -4; if (p.y < -4) p.y = h + 4;
        if (p.x > w + 4) p.x = -4; if (p.x < -4) p.x = w + 4;
        ctx.globalAlpha = kind === "stars" ? p.a * (0.55 + 0.45 * Math.sin(p.life * 2)) : p.a;
        ctx.fillStyle = kind === "embers" ? accent : "#fff";
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.2832); ctx.fill();
      }
      for (let i = sparks.length - 1; i >= 0; i--) {
        const s = sparks[i];
        s.life -= dt; s.x += s.vx * dt; s.y += s.vy * dt;
        if (s.life <= 0) { sparks.splice(i, 1); continue; }
        ctx.globalAlpha = Math.min(1, s.life * 1.6);
        ctx.fillStyle = accent;
        ctx.beginPath(); ctx.arc(s.x, s.y, s.r * s.life * 1.4, 0, 6.2832); ctx.fill();
      }
      ctx.globalAlpha = 1;
      raf = requestAnimationFrame(draw);
    };
    const move = (e: PointerEvent) => {
      const box = canvas.getBoundingClientRect();
      for (let i = 0; i < 2 && sparks.length < 90; i++) sparks.push({ x: e.clientX - box.left, y: e.clientY - box.top, vx: rnd(-26, 26), vy: rnd(-10, 40), r: rnd(1.2, 2.8), a: 1, life: rnd(0.35, 0.75) });
    };
    const ro = new ResizeObserver(size);
    ro.observe(canvas);
    size();
    if (trail) host.addEventListener("pointermove", move);
    raf = requestAnimationFrame(draw);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); host.removeEventListener("pointermove", move); };
  }, [kind, trail, accent]);
  if (kind === "none" && !trail) return null;
  return <canvas ref={ref} className="bio-particles" aria-hidden />;
}

function Typewriter({ text }: { text: string }) {
  const [n, setN] = useState(text.length);
  useEffect(() => {
    if (calm() || !text) { setN(text.length); return; }
    let i = 0, dir = 1, wait = 0;
    setN(0);
    const id = window.setInterval(() => {
      if (wait > 0) { wait--; return; }
      i += dir;
      setN(i);
      if (i >= text.length) { dir = -1; wait = 40; }
      else if (i <= 0) { dir = 1; wait = 6; }
    }, 65);
    return () => window.clearInterval(id);
  }, [text]);
  return <><span aria-hidden>{text.slice(0, n)}<i className="bio-caret" /></span><span className="bio-sr">{text}</span></>;
}

export interface BioViewProps {
  data: BioData;
  handle: string;
  stats?: Record<string, BioStats>;
  views?: number;
  /** "page" = the real thing (entry screen, music); "preview" = inside the editor. */
  mode?: "page" | "preview";
}

export function BioView({ data, handle, stats = {}, views, mode = "page" }: BioViewProps) {
  const { look } = data;
  const page = mode === "page";
  const music = safeMedia(look.music);
  const media = safeMedia(look.bgUrl);
  const [entered, setEntered] = useState(!(page && look.enter));
  const [muted, setMuted] = useState(false);
  const [playing, setPlaying] = useState(false);
  const audio = useRef<HTMLAudioElement>(null);
  const card = useRef<HTMLDivElement>(null);

  useEffect(() => { setEntered(!(page && look.enter)); }, [page, look.enter]);

  const play = () => {
    const a = audio.current;
    if (!a) return;
    a.volume = 0.5;
    a.play().then(() => setPlaying(true)).catch(() => setPlaying(false));
  };

  const tilt = (e: RPointerEvent) => {
    const el = card.current;
    if (!el || !look.tilt || e.pointerType !== "mouse" || calm()) return;
    const b = el.getBoundingClientRect();
    const x = (e.clientX - b.left) / b.width - 0.5;
    const y = (e.clientY - b.top) / b.height - 0.5;
    el.style.transform = `perspective(900px) rotateY(${(x * 7).toFixed(2)}deg) rotateX(${(-y * 7).toFixed(2)}deg)`;
  };
  const untilt = () => { if (card.current) card.current.style.transform = ""; };

  const visible = data.blocks.filter((b) => !b.hidden);
  const socials = visible.filter((b) => b.type === "link" && b.display === "icon" && safeUrl(b.url));
  // visitors never get a button that goes nowhere; the editor still shows it while the address is being typed
  const rows = visible.filter((b) => (b.type === "link" ? b.display === "button" && b.title.trim() && (!page || safeUrl(b.url)) : true));
  const vars = {
    "--bio-accent": look.accent,
    "--bio-glass": String(look.glass / 100),
    "--bio-blur": `${look.blur}px`,
    "--bio-radius": `${look.radius}px`,
    "--bio-dim": String(look.dim / 100),
  } as CSSProperties;

  return (
    <div className={`bio-page is-${mode} bg-${look.bg}`} style={vars}>
      <div className="bio-bg" aria-hidden>
        {look.bg === "image" && media ? <img src={media} alt="" /> : null}
        {look.bg === "video" && media ? <video key={media} src={media} autoPlay muted loop playsInline /> : null}
        {look.bg === "liquid" || look.bg === "aurora" || look.bg === "ember" ? <><i /><i /><i /></> : null}
        <span className="bio-dim" />
      </div>
      <Particles kind={look.particles} trail={look.trail && page} accent={look.accent} />

      <div className="bio-scroll">
        <div ref={card} className="bio-card" onPointerMove={tilt} onPointerLeave={untilt}>
          <div className="bio-avatar">
            {data.avatar ? <img src={data.avatar} alt="" referrerPolicy="no-referrer" /> : <span>{initials(data.name)}</span>}
          </div>
          <h1 className={`bio-name fx-${look.nameFx}`}>{look.atTitle && handle ? `@${handle}` : data.name || "Your name"}</h1>
          {data.bio ? <p className="bio-bio">{look.typewriter ? <Typewriter text={data.bio} /> : data.bio}</p> : null}

          {socials.length > 0 && (
            <div className="bio-socials">
              {socials.map((b) => {
                if (b.type !== "link") return null;
                const Icon = iconFor(b.icon, b.url);
                return (
                  <a key={b.id} className="bio-social" href={safeUrl(b.url)} target="_blank" rel="noopener noreferrer nofollow ugc" aria-label={b.title || "Link"} title={b.title}>
                    <Icon className="bio-i" />
                  </a>
                );
              })}
            </div>
          )}

          <div className="bio-rows">
            {rows.map((b) => {
              if (b.type === "text") return b.title.trim() ? <h2 key={b.id} className="bio-heading">{b.title}</h2> : null;
              if (b.type === "stats") {
                const s = stats[b.id];
                return (
                  <div key={b.id} className="bio-stats">
                    <div className="bio-stats-text">
                      <strong>{b.title || "Trading stats"}</strong>
                      <span>
                        {b.winRate && <em>Win rate: <b>{s?.winRate != null ? `${Number(s.winRate).toFixed(1)}%` : "—"}</b></em>}
                        {b.today && <em>Today: <b className={s?.today != null && Number(s.today) < 0 ? "is-neg" : "is-pos"}>{s?.today != null ? money(Number(s.today)) : "—"}</b></em>}
                        {!b.winRate && !b.today && <em>{s ? `${s.trades} trades logged` : "—"}</em>}
                      </span>
                    </div>
                    {b.chart && s?.curve && <Spark points={s.curve.map(Number)} />}
                  </div>
                );
              }
              const href = safeUrl(b.url);
              const Icon = iconFor(b.icon, b.url);
              return (
                <a key={b.id} className="bio-link" href={href || undefined} target="_blank" rel="noopener noreferrer nofollow ugc">
                  <Icon className="bio-i" />
                  <span>{b.title}</span>
                </a>
              );
            })}
          </div>

          <div className="bio-foot">
            {look.showViews && views != null && <span className="bio-views"><Eye className="bio-i" /> {views.toLocaleString("en-US")}</span>}
            <a href="/" className="bio-powered"><LogoMark tone={look.bg === "paper" ? "dark" : "light"} className="bio-logo" /> Powered by Realm</a>
          </div>
        </div>
      </div>

      {page && music ? (
        <>
          <audio ref={audio} src={music} loop preload="none" />
          <button
            type="button"
            className="bio-sound"
            aria-label={playing && !muted ? "Mute music" : "Play music"}
            onClick={() => {
              const a = audio.current;
              if (!a) return;
              if (!playing) { a.muted = false; setMuted(false); play(); return; }
              a.muted = !a.muted;
              setMuted(a.muted);
            }}
          >
            {playing && !muted ? <Volume2 className="bio-i" /> : <VolumeX className="bio-i" />}
          </button>
        </>
      ) : null}

      {!entered && (
        <button type="button" className="bio-enter" onClick={() => { setEntered(true); play(); }}>
          <span>{look.enterText || "click to enter"}</span>
        </button>
      )}
    </div>
  );
}
