import { useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";

interface Platform {
  name: string;
  tag: string;
  tagTone: "futures" | "forex" | "crypto";
  desc: string;
  /** brand tint (halo + shadow), status dot colour, app icon file */
  c2: string; dot: string;
  icon: string;
}

/** App icons live in /public/landing/platforms. c2 tints the halo and the tile shadow; dot colours the status line. */
const PLATFORMS: Platform[] = [
  { name: "Tradovate", tag: "Futures", tagTone: "futures", desc: "Journal every futures trade", c2: "#3f74de", dot: "#6f98e0", icon: "/landing/platforms/tradovate.webp" },
  { name: "Replica Copier", tag: "Futures", tagTone: "futures", desc: "Journal every copied trade", c2: "#262932", dot: "#8c8f99", icon: "/landing/platforms/replica.webp" },
  { name: "Rithmic", tag: "Futures", tagTone: "futures", desc: "Journal every futures trade", c2: "#68a866", dot: "#7fb27f", icon: "/landing/platforms/rithmic.webp" },
  { name: "TradeLocker", tag: "Forex", tagTone: "forex", desc: "Journal every forex & CFD trade", c2: "#4a443d", dot: "#a89a86", icon: "/landing/platforms/tradelocker.webp" },
  { name: "TopstepX", tag: "Futures", tagTone: "futures", desc: "Evaluation rules built in", c2: "#8d96ad", dot: "#9aa3b8", icon: "/landing/platforms/topstepx.webp" },
  { name: "MetaTrader 5", tag: "Forex", tagTone: "forex", desc: "Journal every forex & CFD trade", c2: "#2f6fb8", dot: "#6bb1ea", icon: "/landing/platforms/metatrader.webp" },
  { name: "Hyperliquid", tag: "Crypto", tagTone: "crypto", desc: "Journal every crypto perp trade", c2: "#0e3d33", dot: "#6fd9bd", icon: "/landing/platforms/hyperliquid.webp" },
];

function Card({ p }: { p: Platform }) {
  return (
    <li className="es-plat" style={{ ["--c2" as string]: p.c2, ["--dot" as string]: p.dot } as CSSProperties}>
      <span className="es-plat-halo" aria-hidden>
        <span className="es-plat-tile"><img src={p.icon} alt="" width={62} height={62} decoding="async" draggable={false} /></span>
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
      <p className="es-plats-note">Platform names and logos belong to their respective owners.</p>
    </section>
  );
}
