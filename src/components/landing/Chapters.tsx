import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { mulberry32 } from "./equity-data";

/* ----------------------------- visuals (all sample data) ----------------------------- */

const JOURNAL = [
  ["09:34", "NQ", "Long", "FVG retest", "+2.4R", "calm", true],
  ["10:12", "NQ", "Short", "Liquidity sweep", "−1.0R", "FOMO", false],
  ["11:47", "ES", "Long", "London reclaim", "+1.6R", "patient", true],
  ["13:05", "MNQ", "Long", "Revenge entry", "−1.8R", "tilt", false],
  ["14:20", "GC", "Short", "Trend pullback", "+3.1R", "calm", true],
] as const;

function VisJournal() {
  return (
    <div className="lp-v lp-v-journal">
      <div className="lp-v-cap lp-mono lp-faint"><span>Today</span><span>5 trades · +4.3R</span></div>
      {JOURNAL.map((r, i) => (
        <div key={i} className="lp-jrow" style={{ ["--i" as string]: i }}>
          <span className="lp-mono lp-faint">{r[0]}</span>
          <span className="lp-jmain">
            <b className="lp-bright">{r[1]}</b> <em className="lp-dim">{r[2]} · {r[3]}</em>
          </span>
          <span className="lp-mono lp-jtag lp-faint">{r[5]}</span>
          <span className={`lp-disp lp-num lp-jr ${r[6] ? "lp-pos" : "lp-neg"}`}>{r[4]}</span>
        </div>
      ))}
    </div>
  );
}

const BARS: [string, number][] = [
  ["London open", 0.62], ["FVG retest", 0.41], ["NY lunch", -0.18], ["Fridays after 2pm", -0.33], ["Revenge entries", -0.74],
];
function VisAnalytics() {
  return (
    <div className="lp-v lp-v-an">
      <div className="lp-v-cap lp-mono lp-faint"><span>Expectancy by setup</span><span>R per trade</span></div>
      {BARS.map(([k, v], i) => (
        <div key={k} className="lp-bar" style={{ ["--i" as string]: i }}>
          <div className="lp-bar-top"><span className="lp-dim">{k}</span><span className={`lp-mono lp-num ${v > 0 ? "lp-pos" : "lp-neg"}`}>{v > 0 ? "+" : "−"}{Math.abs(v).toFixed(2)}R</span></div>
          <div className="lp-bar-track">
            <i className={v > 0 ? "is-pos" : "is-neg"} style={{ width: `${Math.abs(v) * 50 / 0.8}%`, [v > 0 ? "left" : "right"]: "50%" }} />
          </div>
        </div>
      ))}
    </div>
  );
}

function VisReplay() {
  const c = useMemo(() => {
    const r = mulberry32(11);
    const out: { o: number; h: number; l: number; c: number }[] = [];
    let p = 170;
    for (let i = 0; i < 52; i++) {
      const drift = i < 22 ? -0.25 : i < 30 ? 0.05 : 0.62;
      const o = p;
      const cl = o + (r() - 0.48 + drift * 0.45) * 13;
      const hi = Math.max(o, cl) + r() * 8;
      const lo = Math.min(o, cl) - r() * 8;
      out.push({ o, h: hi, l: lo, c: cl });
      p = cl;
    }
    return out;
  }, []);
  const W = 560, H = 330;
  const lo = Math.min(...c.map((x) => x.l)), hi = Math.max(...c.map((x) => x.h));
  const Y = (v: number) => 24 + (1 - (v - lo) / (hi - lo)) * (H - 70);
  const cw = W / c.length;
  const entryI = 26;
  const entry = c[entryI].c;
  const candles = c.map((k, i) => {
    const x = i * cw + cw / 2;
    const up = k.c >= k.o;
    return (
      <g key={i} className={up ? "lp-cd-up" : "lp-cd-dn"}>
        <line x1={x} x2={x} y1={Y(k.h)} y2={Y(k.l)} />
        <rect x={x - cw * 0.3} width={cw * 0.6} y={Y(Math.max(k.o, k.c))} height={Math.max(1.2, Math.abs(Y(k.o) - Y(k.c)))} />
      </g>
    );
  });
  return (
    <div className="lp-v lp-v-rp">
      <div className="lp-v-cap lp-mono lp-faint"><span>Replay · MNQ · 1m</span><span>Speed 4×</span></div>
      <svg viewBox={`0 0 ${W} ${H}`} className="lp-rp-svg" aria-hidden>
        <defs>
          <clipPath id="lpRpClip"><rect x="0" y="0" width={W} height={H} className="lp-rp-clip" /></clipPath>
        </defs>
        <g className="lp-rp-ghost">{candles}</g>
        <g clipPath="url(#lpRpClip)" className="lp-rp-live">
          <rect x={entryI * cw} width={W - entryI * cw} y={Y(entry + 34)} height={Y(entry) - Y(entry + 34)} className="lp-rp-tp" />
          <rect x={entryI * cw} width={W - entryI * cw} y={Y(entry)} height={Y(entry - 16) - Y(entry)} className="lp-rp-sl" />
          <line x1={entryI * cw} x2={W} y1={Y(entry)} y2={Y(entry)} className="lp-rp-entry" />
          {candles}
          <text x={entryI * cw + 6} y={Y(entry + 34) + 14} className="lp-rp-lbl">Target</text>
          <text x={entryI * cw + 6} y={Y(entry - 16) - 6} className="lp-rp-lbl">Stop</text>
        </g>
        <line x1="0" x2="0" y1="8" y2={H - 40} className="lp-rp-head" />
      </svg>
      <div className="lp-rp-bar"><i className="lp-rp-prog" /></div>
    </div>
  );
}

const RULES = ["Max two losses a day", "Risk no more than 1% a trade", "No entries in the first five minutes", "Screenshot every setup", "Review before the next session"];
function VisDiscipline() {
  return (
    <div className="lp-v lp-v-dc">
      <div className="lp-v-cap lp-mono lp-faint"><span>Pre-session checklist</span><span>5 / 5</span></div>
      {RULES.map((r, i) => (
        <div key={r} className="lp-rule" style={{ ["--i" as string]: i }}>
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden>
            <circle cx="12" cy="12" r="10.5" className="lp-rule-ring" />
            <path d="M7 12.5l3.2 3.2L17 8.8" pathLength={1} className="lp-rule-tick" />
          </svg>
          <span className="lp-dim">{r}</span>
        </div>
      ))}
      <div className="lp-streak">
        <span className="lp-mono lp-faint">Streak</span>
        <div>{Array.from({ length: 21 }, (_, i) => <i key={i} className={i === 20 ? "is-now" : ""} style={{ ["--i" as string]: i }} />)}</div>
        <span className="lp-disp lp-gold lp-num">21 days</span>
      </div>
    </div>
  );
}

function VisShare() {
  const cells = useMemo(() => {
    const r = mulberry32(5);
    return Array.from({ length: 35 }, (_, i) => {
      const off = i % 7 > 4 || i < 3 || i > 31;
      if (off) return 0;
      return Math.round((r() - 0.34) * 900);
    });
  }, []);
  const total = cells.reduce((a, b) => a + b, 0);
  return (
    <div className="lp-v lp-v-sh">
      <div className="lp-sh-head">
        <span className="lp-disp lp-bright lp-sh-month">November</span>
        <span className={`lp-disp lp-num lp-sh-total ${total >= 0 ? "lp-gold" : "lp-neg"}`}>{total >= 0 ? "+" : "−"}${Math.abs(total).toLocaleString("en-US")}</span>
      </div>
      <div className="lp-sh-grid">
        {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => <span key={i} className="lp-mono lp-faint">{d}</span>)}
        {cells.map((v, i) => (
          <b
            key={i}
            className={v === 0 ? "is-off" : v > 0 ? "is-up" : "is-dn"}
            style={{ ["--i" as string]: i, ["--a" as string]: Math.min(1, Math.abs(v) / 700).toFixed(2) }}
          >
            {v !== 0 && <small className="lp-num">{v > 0 ? "+" : "−"}{Math.abs(v)}</small>}
          </b>
        ))}
      </div>
    </div>
  );
}

/* ----------------------------- the sticky "chapters" section ----------------------------- */

type Chapter = { n: string; title: ReactNode; body: string; tag?: string; vis: ReactNode };

const CHAPTERS: Chapter[] = [
  { n: "01", title: <>Log it like a <em>professional.</em></>, body: "Entry, exit, R:R, screenshots, session and the feeling behind every trade — across futures, forex, stocks, options and crypto. Unlimited trades, unlimited accounts.", vis: <VisJournal /> },
  { n: "02", title: <>Find the <em>leak.</em></>, body: "Every setup, session and mood ranked in real R and real dollars, so what pays and what bleeds stops being a feeling.", vis: <VisAnalytics /> },
  { n: "03", title: <>Rehearse the <em>edge.</em></>, body: "Replay historical markets candle by candle, place trades with a real stop and target, and test an idea before it costs you a cent.", tag: "Pro", vis: <VisReplay /> },
  { n: "04", title: <>Hold the <em>line.</em></>, body: "Write your rules once. The checklist and the streak keep you honest on the days your discipline usually breaks.", tag: "Pro", vis: <VisDiscipline /> },
  { n: "05", title: <>Show the <em>proof.</em></>, body: "Share-ready calendar and trade cards — your month, your numbers, on a background you choose.", vis: <VisShare /> },
];

export function Chapters() {
  const [active, setActive] = useState(0);
  const refs = useRef<(HTMLDivElement | null)[]>([]);

  useEffect(() => {
    const io = new IntersectionObserver(
      (es) => {
        for (const e of es) if (e.isIntersecting) setActive(Number((e.target as HTMLElement).dataset.i));
      },
      { rootMargin: "-42% 0px -42% 0px" },
    );
    refs.current.forEach((el) => el && io.observe(el));
    return () => io.disconnect();
  }, []);

  return (
    <div className="lp-chapters">
      <div className="lp-chap-list">
        {CHAPTERS.map((c, i) => (
          <div key={c.n} data-i={i} ref={(el) => { refs.current[i] = el; }} className={`lp-chap ${active === i ? "is-active" : ""}`}>
            <div className="lp-chap-n lp-mono lp-gold">{c.n}{c.tag && <span className="lp-chap-tag">{c.tag}</span>}</div>
            <h3 className="lp-disp lp-bright">{c.title}</h3>
            <p className="lp-dim">{c.body}</p>
            <div className={`lp-stage lp-stage-m ${active === i ? "is-on" : ""}`}><div className="lp-stage-in">{c.vis}</div></div>
          </div>
        ))}
      </div>
      <div className="lp-stage-sticky" aria-hidden>
        <div className="lp-stage">
          <i className="lp-corner tl" /><i className="lp-corner tr" /><i className="lp-corner bl" /><i className="lp-corner br" />
          {CHAPTERS.map((c, i) => (
            <div key={c.n} className={`lp-stage-in ${active === i ? "is-on" : ""}`}>{c.vis}</div>
          ))}
          <div className="lp-stage-idx lp-mono lp-faint">{CHAPTERS[active].n} / 05</div>
        </div>
      </div>
    </div>
  );
}
