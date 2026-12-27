import { useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { LogoMark } from "../../LogoMark";

interface Platform {
  name: string;
  /** shows the small "New" badge, as in the reference design */
  isNew?: boolean;
  desc: string;
  /** brand tint (halo + shadow), status dot colour, app icon file */
  c2: string; dot: string;
  /** colour of the recessed well around the icon */
  halo: string;
  icon: string;
}

/** App icons live in /public/landing/platforms. c2 tints the halo and the tile shadow; dot colours the status line. */
const PLATFORMS: Platform[] = [
  { name: "Tradovate", desc: "Journal every futures trade", c2: "#3f74de", halo: "#d7e3f2", dot: "#82a3dc", icon: "/landing/platforms/tradovate.webp?v=4" },
  { name: "Replica Copier", desc: "Journal every copied trade", c2: "#262932", halo: "#d5d6d5", dot: "#999997", icon: "/landing/platforms/replica.webp?v=4" },
  { name: "Rithmic", isNew: true, desc: "Journal every futures trade", c2: "#68a866", halo: "#dfe6d9", dot: "#98ba88", icon: "/landing/platforms/rithmic.webp?v=4" },
  { name: "TradeLocker", desc: "Journal every forex & CFD trade", c2: "#4a443d", halo: "#e7dfd4", dot: "#b7a98f", icon: "/landing/platforms/tradelocker.webp?v=4" },
  { name: "TopstepX", desc: "Evaluation rules built in", c2: "#767c92", halo: "#dfe1e9", dot: "#9aa0b4", icon: "/landing/platforms/topstepx.webp?v=4" },
  { name: "MetaTrader 5", isNew: true, desc: "Journal every forex & CFD trade", c2: "#6a8ec8", halo: "#d9e3f3", dot: "#7fa8e0", icon: "/landing/platforms/metatrader.webp?v=4" },
  { name: "Hyperliquid", desc: "Journal every crypto perp trade", c2: "#549688", halo: "#d9e8e2", dot: "#7fbcaa", icon: "/landing/platforms/hyperliquid.webp?v=4" },
];

function Card({ p }: { p: Platform }) {
  return (
    <li className="es-plat" style={{ ["--c2" as string]: p.c2, ["--dot" as string]: p.dot, ["--halo" as string]: p.halo } as CSSProperties}>
      <span className="es-plat-halo" aria-hidden>
        <span className="es-plat-tile"><img src={p.icon} alt="" width={62} height={62} decoding="async" draggable={false} /></span>
      </span>
      <span className="es-plat-body">
        <span className="es-plat-name">{p.name}{p.isNew && <em className="es-plat-new">New</em>}</span>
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
    <section id="integrations" className="es-sec es-plats" aria-labelledby="es-plats-h" data-run={run ? "1" : "0"} ref={ref}>
      <div className="es-wrap">
        <div className="es-head">
          <span className="es-plats-pill" data-rv>
            <LogoMark size={26} tone="dark" />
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
