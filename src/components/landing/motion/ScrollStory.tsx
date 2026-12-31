import { memo, useEffect, useMemo, useRef } from "react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { buildEquity, mulberry32, RISK_USD, RULE_AT } from "../equity-data";
import { reducedMotion } from "./smooth";

/**
 * The pinned story. The section is held in place for about three and a half screens of scrolling, and the scroll position
 * drives one timeline (scrub): the frame opens from a small clipped, tilted panel to full size, then the journal ledger
 * fills in, collapses into an equity curve that draws itself while the stats count up, and finally the chart turns into
 * a candle replay with a playhead. The copy on the left changes chapter in step. Everything is SAMPLE data.
 */
const W = 640, H = 400, PL = 54, PR = 18, PT = 34, PB = 46;

const CHAPTERS = [
  { n: "01", k: "Log", t: "Every trade, on the record.", d: "Entry, exit, size, R and a screenshot. It takes seconds, and it is all still there a year from now." },
  { n: "02", k: "Review", t: "Find the leak.", d: "Win rate, average R and profit factor, split by setup and session. A revenge-trading stretch is obvious the moment you see it." },
  { n: "03", k: "Replay", t: "Rehearse the edge.", d: "Step through real candles, set a stop and a target, and test an idea before it costs you a cent. Included in Realm+." },
];

const SYMS = ["MNQ", "ES", "NQ", "MES", "CL", "GC", "MNQ"];
const fmtMoney = (v: number) => (v < 0 ? "−" : "+") + "$" + Math.abs(Math.round(v)).toLocaleString("en-US");
const fmtAxis = (v: number) => (v < 0 ? "−" : "") + "$" + (Math.abs(v) >= 1000 ? (Math.abs(v) / 1000).toFixed(1) + "k" : Math.round(Math.abs(v)));

export const ScrollStory = memo(function ScrollStory() {
  const root = useRef<HTMLElement>(null);

  const d = useMemo(() => {
    const e = buildEquity(42, 150);
    const n = e.r.length;
    const lo = Math.min(...e.eq), hi = Math.max(...e.eq);
    const x = (i: number) => PL + (i / n) * (W - PL - PR);
    const y = (v: number) => PT + (1 - (v - lo) / (hi - lo)) * (H - PT - PB);
    const line = "M" + e.eq.map((v, i) => `${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(" L");
    const area = `${line} L${x(n).toFixed(1)} ${H - PB} L${x(0).toFixed(1)} ${H - PB} Z`;
    const ticks = [0, 1, 2, 3].map((k) => { const v = lo + ((hi - lo) * k) / 3; return { y: y(v), label: fmtAxis(v) }; });
    // candles for the replay chapter
    const rnd = mulberry32(11);
    const candles: { x: number; o: number; c: number; h: number; l: number }[] = [];
    let p = 100;
    for (let i = 0; i < 30; i++) {
      const drift = i < 12 ? -0.35 : i < 14 ? 0.2 : 0.9;
      const o = p, c = p + drift + (rnd() - 0.5) * 3.2;
      const h = Math.max(o, c) + rnd() * 1.8, l = Math.min(o, c) - rnd() * 1.8;
      candles.push({ x: 0, o, c, h, l });
      p = c;
    }
    const cmin = Math.min(...candles.map((k) => k.l)), cmax = Math.max(...candles.map((k) => k.h));
    const cy = (v: number) => PT + 14 + (1 - (v - cmin) / (cmax - cmin)) * (H - PT - PB - 28);
    const cw = (W - PL - PR) / candles.length;
    candles.forEach((k, i) => { k.x = PL + cw * (i + 0.5); });
    const entry = candles[12];
    const ledger = e.r.slice(0, 7).map((r, i) => ({ id: String(i + 1).padStart(3, "0"), sym: SYMS[i], side: i % 3 === 1 ? "Short" : "Long", r, pnl: r * RISK_USD }));
    return {
      e, n, x, y, line, area, ticks, candles, cy, cw, entry, ledger,
      band: { x1: x(36), x2: x(50) },
      rules: x(RULE_AT),
    };
  }, []);

  useEffect(() => {
    const el = root.current;
    if (!el || reducedMotion()) return;
    gsap.registerPlugin(ScrollTrigger);
    const ctx = gsap.context(() => {
      const q = gsap.utils.selector(el);
      const path = el.querySelector<SVGPathElement>(".lp-sg-line")!;
      const len = path.getTotalLength();
      const dot = q(".lp-sg-dot")[0];
      const stats = q(".lp-sg-stat b");
      const set = (sel: string, vars: gsap.TweenVars) => gsap.set(q(sel), vars);

      gsap.set(path, { strokeDasharray: len, strokeDashoffset: len });
      set(".lp-sg-area", { clipPath: "inset(0 100% 0 0)" });
      set(".lp-sg-dot", { opacity: 0 });
      set(".lp-sg-cand", { opacity: 0 });

      const { stats: s } = d.e;
      const targets = [s.win, s.avgR, s.pf, s.total];
      const fmt = [(v: number) => `${v.toFixed(1)}%`, (v: number) => `${v.toFixed(2)}R`, (v: number) => v.toFixed(2), (v: number) => fmtMoney(v)];
      const prox = { p: 0 };
      const paintStats = () => stats.forEach((n, i) => { n.textContent = fmt[i](targets[i] * prox.p); });
      paintStats();
      const follow = { p: 0 };
      const moveDot = () => {
        const pt = path.getPointAtLength(len * follow.p);
        gsap.set(dot, { attr: { cx: pt.x, cy: pt.y } });
      };

      const tl = gsap.timeline({
        defaults: { ease: "none" },
        scrollTrigger: { trigger: q(".lp-story-pin")[0], start: "top top", end: "+=360%", pin: true, scrub: 0.8, anticipatePin: 1 },
      });

      // --- opening: the frame grows out of a small, tilted, clipped panel
      tl.fromTo(q(".lp-sg-frame"), { clipPath: "inset(24% 32% 24% 32% round 36px)", scale: 0.84, rotateX: 16, rotateY: -10, opacity: 0.4 },
        { clipPath: "inset(0% 0% 0% 0% round 26px)", scale: 1, rotateX: 0, rotateY: 0, opacity: 1, duration: 1.3, ease: "power2.out" }, 0);
      tl.fromTo(q(".lp-story-head"), { opacity: 0, y: 24 }, { opacity: 1, y: 0, duration: 0.8 }, 0.2);

      // --- chapter 1: the ledger
      tl.fromTo(q(".lp-ch")[0], { opacity: 0, yPercent: 14 }, { opacity: 1, yPercent: 0, duration: 0.7 }, 0.5);
      tl.fromTo(q(".lp-sg-ledger"), { opacity: 0 }, { opacity: 1, duration: 0.3 }, 0.6);
      tl.fromTo(q(".lp-sg-row"), { opacity: 0, x: -30, filter: "blur(4px)" }, { opacity: 1, x: 0, filter: "blur(0px)", stagger: 0.2, duration: 0.5, ease: "power2.out" }, 0.8);
      tl.to(q(".lp-ch")[0], { opacity: 0, yPercent: -14, duration: 0.5 }, 3.1);

      // --- chapter 2: the ledger collapses, the curve draws, the numbers count
      tl.to(q(".lp-sg-ledger"), { opacity: 0, scale: 0.92, yPercent: -6, filter: "blur(6px)", duration: 0.7 }, 3.0);
      tl.fromTo(q(".lp-ch")[1], { opacity: 0, yPercent: 14 }, { opacity: 1, yPercent: 0, duration: 0.6 }, 3.3);
      tl.fromTo(q(".lp-sg-chart"), { opacity: 0 }, { opacity: 1, duration: 0.5 }, 3.0);
      tl.to(path, { strokeDashoffset: 0, duration: 2.6 }, 3.3);
      tl.to(q(".lp-sg-area"), { clipPath: "inset(0 0% 0 0)", duration: 2.6 }, 3.3);
      tl.set(q(".lp-sg-dot"), { opacity: 1 }, 3.3);
      tl.to(follow, { p: 1, duration: 2.6, onUpdate: moveDot }, 3.3);
      tl.fromTo(q(".lp-sg-stats"), { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.6 }, 3.4);
      tl.to(prox, { p: 1, duration: 2.6, onUpdate: paintStats }, 3.3);
      tl.fromTo(q(".lp-sg-band"), { opacity: 0 }, { opacity: 1, duration: 0.4 }, 3.3 + 2.6 * (36 / d.n));
      tl.fromTo(q(".lp-sg-rule"), { opacity: 0, y: -8 }, { opacity: 1, y: 0, duration: 0.4 }, 3.3 + 2.6 * (RULE_AT / d.n));
      tl.to(q(".lp-ch")[1], { opacity: 0, yPercent: -14, duration: 0.5 }, 6.2);

      // --- chapter 3: the curve gives way to candles and a replay playhead
      tl.to([...q(".lp-sg-line"), ...q(".lp-sg-area"), dot, ...q(".lp-sg-band"), ...q(".lp-sg-rule")], { opacity: 0.1, duration: 0.7 }, 6.2);
      tl.to(q(".lp-sg-stats"), { opacity: 0, y: 10, duration: 0.5 }, 6.2);
      tl.fromTo(q(".lp-ch")[2], { opacity: 0, yPercent: 14 }, { opacity: 1, yPercent: 0, duration: 0.6 }, 6.5);
      tl.set(q(".lp-sg-cand"), { opacity: 1 }, 6.4);
      tl.fromTo(q(".lp-sg-candle"), { opacity: 0, scaleY: 0.2, transformOrigin: "50% 50%" }, { opacity: 1, scaleY: 1, stagger: 0.04, duration: 0.4, ease: "power2.out" }, 6.5);
      tl.fromTo(q(".lp-sg-play"), { opacity: 0 }, { opacity: 1, duration: 0.3 }, 7.5);
      tl.fromTo(q(".lp-sg-head"), { x: 0 }, { x: W - PL - PR, duration: 2.2 }, 7.6);
      const crossT = (i: number) => 7.6 + 2.2 * ((d.candles[i].x - PL) / (W - PL - PR));
      tl.fromTo(q(".lp-sg-zone"), { opacity: 0, scaleX: 0.01, transformOrigin: "0% 50%" }, { opacity: 1, scaleX: 1, duration: 0.5, ease: "power2.out" }, crossT(12));
      tl.fromTo(q(".lp-sg-result"), { opacity: 0, y: 10, scale: 0.9 }, { opacity: 1, y: 0, scale: 1, duration: 0.5, ease: "back.out(2)" }, crossT(26));
      tl.to({}, { duration: 0.8 }, 9.8); // a short hold at the end

      // chapter ticks in the copy column
      tl.fromTo(q(".lp-story-bar i"), { scaleX: 0 }, { scaleX: 1, duration: 10.4 }, 0);
      const marks = [0.2, 3.3, 6.5];
      q(".lp-story-step").forEach((n, i) => {
        tl.fromTo(n, { opacity: 0.3 }, { opacity: 1, duration: 0.4 }, marks[i]);
        if (i < 2) tl.to(n, { opacity: 0.3, duration: 0.4 }, marks[i + 1] - 0.2);
      });
    }, el);
    return () => ctx.revert();
  }, [d]);

  const { e } = d;
  return (
    <section ref={root} id="story" className="lp-story" aria-label="How Realm works">
      <div className="lp-story-pin">
        <div className="lp-story-copy">
          <div className="lp-story-head lp-mono lp-faint">The loop · sample data</div>
          <div className="lp-chs">
            {CHAPTERS.map((c) => (
              <div key={c.n} className="lp-ch">
                <div className="lp-mono lp-faint lp-ch-k">{c.n} — {c.k}</div>
                <h3 className="lp-disp lp-bright">{c.t}</h3>
                <p className="lp-dim">{c.d}</p>
              </div>
            ))}
          </div>
          <div className="lp-story-steps lp-mono">
            {CHAPTERS.map((c) => <span key={c.n} className="lp-story-step">{c.n} {c.k}</span>)}
          </div>
          <div className="lp-story-bar" aria-hidden><i /></div>
        </div>

        <div className="lp-sg">
          <div className="lp-sg-frame">
            <div className="lp-sg-top lp-mono lp-faint"><span>MNQ · sample account</span><span className="lp-sg-live"><i />Sample</span></div>

            <div className="lp-sg-ledger" aria-hidden>
              <div className="lp-sg-lh lp-mono lp-faint"><span>#</span><span>Symbol</span><span>Side</span><span>R</span><span>P&amp;L</span></div>
              {d.ledger.map((r) => (
                <div key={r.id} className="lp-sg-row">
                  <span className="lp-mono lp-faint">{r.id}</span>
                  <span className="lp-bright">{r.sym}</span>
                  <span className="lp-dim">{r.side}</span>
                  <span className={r.r >= 0 ? "lp-pos" : "lp-neg"}>{r.r >= 0 ? "+" : "−"}{Math.abs(r.r).toFixed(1)}R</span>
                  <span className={r.r >= 0 ? "lp-pos" : "lp-neg"}>{fmtMoney(r.pnl)}</span>
                </div>
              ))}
            </div>

            <svg className="lp-sg-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Sample equity curve and replay candles">
              <defs>
                <linearGradient id="lp-sg-fill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor="#f1efe9" stopOpacity="0.22" />
                  <stop offset="1" stopColor="#f1efe9" stopOpacity="0" />
                </linearGradient>
              </defs>
              {d.ticks.map((t, i) => (
                <g key={i}>
                  <line x1={PL} x2={W - PR} y1={t.y} y2={t.y} className="lp-sg-grid" />
                  <text x={PL - 10} y={t.y + 3.5} textAnchor="end" className="lp-sg-axis">{t.label}</text>
                </g>
              ))}
              <g className="lp-sg-band">
                <rect x={d.band.x1} y={PT} width={d.band.x2 - d.band.x1} height={H - PT - PB} />
                <text className="lp-sg-note" x={d.band.x1 - 8} y={PT + 14} textAnchor="end">Revenge trading</text>
              </g>
              <g className="lp-sg-rule">
                <line x1={d.rules} x2={d.rules} y1={PT} y2={H - PB} className="lp-sg-ruleline" />
                <text className="lp-sg-note is-on" x={d.rules + 8} y={PT + 14}>Rules on</text>
              </g>
              <path className="lp-sg-area" d={d.area} fill="url(#lp-sg-fill)" />
              <path className="lp-sg-line" d={d.line} />
              <circle className="lp-sg-dot" r="4.5" cx={d.x(0)} cy={d.y(0)} />

              <g className="lp-sg-cand">
                {d.candles.map((k, i) => {
                  const up = k.c >= k.o;
                  return (
                    <g key={i} className={`lp-sg-candle ${up ? "is-up" : "is-dn"}`}>
                      <line x1={k.x} x2={k.x} y1={d.cy(k.h)} y2={d.cy(k.l)} />
                      <rect x={k.x - d.cw * 0.28} width={d.cw * 0.56} y={d.cy(Math.max(k.o, k.c))} height={Math.max(1.5, Math.abs(d.cy(k.o) - d.cy(k.c)))} />
                    </g>
                  );
                })}
                <g className="lp-sg-zone">
                  <rect className="lp-sg-tp" x={d.entry.x} width={W - PR - d.entry.x} y={d.cy(d.entry.c + 14)} height={d.cy(d.entry.c) - d.cy(d.entry.c + 14)} />
                  <rect className="lp-sg-sl" x={d.entry.x} width={W - PR - d.entry.x} y={d.cy(d.entry.c)} height={d.cy(d.entry.c - 6) - d.cy(d.entry.c)} />
                  <line className="lp-sg-entry" x1={d.entry.x} x2={W - PR} y1={d.cy(d.entry.c)} y2={d.cy(d.entry.c)} />
                </g>
                <g className="lp-sg-play">
                  <g className="lp-sg-head">
                    <line x1={PL} x2={PL} y1={PT} y2={H - PB} />
                    <path d={`M${PL - 5} ${PT - 7} L${PL + 5} ${PT - 7} L${PL} ${PT + 1} Z`} />
                  </g>
                </g>
                <g className="lp-sg-result">
                  <rect x={W - PR - 118} y={PT + 10} width="118" height="30" rx="15" />
                  <text x={W - PR - 59} y={PT + 29} textAnchor="middle">Target hit +2.3R</text>
                </g>
              </g>
            </svg>

            <div className="lp-sg-stats">
              {["Win rate", "Avg R", "Profit factor", "Net"].map((k, i) => (
                <div key={k} className="lp-sg-stat"><span className="lp-mono lp-faint">{k}</span><b className="lp-num">{[`${e.stats.win.toFixed(1)}%`, `${e.stats.avgR.toFixed(2)}R`, e.stats.pf.toFixed(2), fmtMoney(e.stats.total)][i]}</b></div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
});
