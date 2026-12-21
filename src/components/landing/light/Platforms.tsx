import { useEffect, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";

interface Platform {
  name: string;
  tag: string;
  tagTone: "futures" | "forex" | "crypto";
  desc: string;
  /** tile colours: light top-left, base bottom-right, status dot */
  c1: string; c2: string; dot: string;
  glyph: ReactNode;
}

const W = { fill: "none", stroke: "#fff", strokeLinecap: "round", strokeLinejoin: "round" } as const;

/** Original glyphs drawn for this page, in the soft 3D tile style. Swap in official marks if you have the licence. */
const PLATFORMS: Platform[] = [
  {
    name: "Tradovate", tag: "Futures", tagTone: "futures", desc: "Journal every futures trade",
    c1: "#79a6f4", c2: "#3f74de", dot: "#6f98e0",
    glyph: (<g fill="#fff"><path d="M5 9h15l-7.5 8z" /><path d="M20 9h15l-7.5 8z" opacity=".8" /><path d="M12.5 17h15L20 9z" opacity=".9" /><path d="M14 18.5h12L20 26z" opacity=".95" /><path d="M16.6 27h6.8L20 34z" opacity=".78" /></g>),
  },
  {
    name: "Replica Copier", tag: "Futures", tagTone: "futures", desc: "Journal every copied trade",
    c1: "#5b6070", c2: "#262932", dot: "#8c8f99",
    glyph: (<g {...W} strokeWidth="4.2"><rect x="5.5" y="13" width="17" height="10.5" rx="5.2" transform="rotate(-35 20 20)" /><rect x="17.5" y="16.5" width="17" height="10.5" rx="5.2" transform="rotate(-35 20 20)" /></g>),
  },
  {
    name: "Rithmic", tag: "Futures", tagTone: "futures", desc: "Journal every futures trade",
    c1: "#a9d6a4", c2: "#68a866", dot: "#7fb27f",
    glyph: (<g {...W} strokeWidth="3.4"><rect x="8" y="8" width="24" height="24" rx="6.5" /><path d="M15.5 24.5 26 14M18 14h8v8" strokeWidth="3.8" /></g>),
  },
  {
    name: "TradeLocker", tag: "Forex", tagTone: "forex", desc: "Journal every forex & CFD trade",
    c1: "#8c8277", c2: "#4a443d", dot: "#a89a86",
    glyph: (<g {...W} strokeWidth="3.6"><path d="M10 15v-4a2 2 0 0 1 2-2h4M24 9h4a2 2 0 0 1 2 2v4M30 25v4a2 2 0 0 1-2 2h-4M16 31h-4a2 2 0 0 1-2-2v-4" /><path d="M15 20h10" /></g>),
  },
  {
    name: "TopstepX", tag: "Futures", tagTone: "futures", desc: "Evaluation rules built in",
    c1: "#ffffff", c2: "#d9dde8", dot: "#9aa3b8",
    glyph: (<g fill="#0f1014"><path d="M9 6h6.2l4.8 9 4.8-9H31l-8 14.4L31 34h-6.2L20 25.6 15.2 34H9l8-13.6z" transform="translate(0 -3.5) scale(1 .78) translate(0 5)" /><text x="20" y="35.2" fontSize="6" fontWeight="800" textAnchor="middle" letterSpacing="-.2" fontFamily="'Arial Narrow', Arial, sans-serif">TOPSTEP</text></g>),
  },
  {
    name: "MetaTrader 5", tag: "Forex", tagTone: "forex", desc: "Journal every forex & CFD trade",
    c1: "#6aa8e8", c2: "#1f5ea8", dot: "#6bb1ea",
    glyph: (<g {...W} strokeWidth="3.8"><path d="M8 29l6-15 6 11 6-11 6 15" /><circle cx="33" cy="10" r="2.2" fill="#fff" stroke="none" /></g>),
  },
  {
    name: "Hyperliquid", tag: "Crypto", tagTone: "crypto", desc: "Journal every crypto perp trade",
    c1: "#2f8c78", c2: "#0e3d33", dot: "#6fd9bd",
    glyph: (<path fill="#8ff3d6" d="M5 20c0-6.5 4.5-10 9-9 3 .7 4.4 3.4 6 3.4s3-2.7 6-3.4c4.5-1 9 2.5 9 9s-4.5 10-9 9c-3-.7-4.4-3.4-6-3.4s-3 2.7-6 3.4c-4.5 1-9-2.5-9-9z" />),
  },
];

function Card({ p }: { p: Platform }) {
  return (
    <li className="es-plat" style={{ ["--c1" as string]: p.c1, ["--c2" as string]: p.c2, ["--dot" as string]: p.dot } as CSSProperties}>
      <span className="es-plat-halo" aria-hidden>
        <span className="es-plat-tile"><svg viewBox="0 0 40 40" width="40" height="40">{p.glyph}</svg></span>
      </span>
      <span className="es-plat-body">
        <span className="es-plat-name">{p.name}<em className={`es-plat-tag is-${p.tagTone}`}>{p.tag}</em></span>
        <span className="es-plat-meta"><i />Journal-ready<b>•</b>Free</span>
        <span className="es-plat-desc">{p.desc}</span>
      </span>
    </li>
  );
}

function Row({ items, seconds, label }: { items: Platform[]; seconds: number; label: string }) {
  return (
    <div className="es-plat-row" style={{ ["--t" as string]: `${seconds}s` } as CSSProperties}>
      <div className="es-plat-track">
        <ul className="es-plat-list" aria-label={label}>{items.map((p) => <Card key={p.name} p={p} />)}</ul>
        <ul className="es-plat-list" aria-hidden>{items.map((p) => <Card key={p.name} p={p} />)}</ul>
      </div>
    </div>
  );
}

/** "Works with" strip: two endless rows of platform cards drifting right to left. Pauses on hover and while off screen. */
export function Platforms() {
  const ref = useRef<HTMLElement>(null);
  const [run, setRun] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") { setRun(true); return; }
    const io = new IntersectionObserver(([e]) => setRun(e.isIntersecting), { rootMargin: "120px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  const second = [...PLATFORMS.slice(3), ...PLATFORMS.slice(0, 3)];
  return (
    <section className="es-sec es-plats" aria-labelledby="es-plats-h" data-run={run ? "1" : "0"} ref={ref}>
      <div className="es-wrap">
        <div className="es-head">
          <span className="es-plats-pill" data-rv>
            <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden>
              <defs><linearGradient id="es-pill-g" x1="4" y1="3" x2="19" y2="21" gradientUnits="userSpaceOnUse"><stop offset="0" stopColor="#4a4b52" /><stop offset=".55" stopColor="#1b1c20" /><stop offset="1" stopColor="#08080a" /></linearGradient></defs>
              <path d="M5 5.2 19.4 11.4 9.1 19.2Z" fill="url(#es-pill-g)" stroke="url(#es-pill-g)" strokeWidth="3.4" strokeLinejoin="round" />
              <path d="M6.4 6.9 12 9.3" stroke="#fff" strokeOpacity=".42" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
            Realm Integrations
          </span>
          <h2 id="es-plats-h" data-rv>Trade anywhere. Journal it <em className="ser">here.</em></h2>
          <p className="lead" data-rv>Futures, forex or crypto, on any platform or prop firm. Every trade lands in one clear journal.</p>
        </div>
      </div>
      <div className="es-plat-rows" data-rv>
        <Row items={PLATFORMS} seconds={58} label="Supported platforms" />
        <Row items={second} seconds={74} label="More supported platforms" />
      </div>
      <p className="es-plats-note">Platform names belong to their owners. The tiles are illustrations.</p>
    </section>
  );
}
