import { useMemo, useState } from "react";
import { buildEquity, RULE_AT, RISK_USD } from "./equity-data";
import { useCountUp, useInView } from "./hooks";

const W = 1200, H = 480, PT = 100, PB = 44;

function smooth(pts: [number, number][]) {
  let d = `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] ?? p2;
    const t = 0.16;
    d += `C${(p1[0] + (p2[0] - p0[0]) * t).toFixed(1)},${(p1[1] + (p2[1] - p0[1]) * t).toFixed(1)} ${(p2[0] - (p3[0] - p1[0]) * t).toFixed(1)},${(p2[1] - (p3[1] - p1[1]) * t).toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`;
  }
  return d;
}
const usd = (n: number) => `${n < 0 ? "−" : ""}$${Math.abs(Math.round(n)).toLocaleString("en-US")}`;

/** The hero "instrument": an unframed equity curve that draws itself, with hover read-out and three story markers. SAMPLE data. */
export function EquityInstrument() {
  const E = useMemo(() => buildEquity(), []);
  const { ref, seen } = useInView<HTMLDivElement>(0.3);
  const [hover, setHover] = useState<number | null>(null);

  const n = E.eq.length;
  const lo = Math.min(...E.eq), hi = Math.max(...E.eq);
  const pad = (hi - lo) * 0.08;
  const X = (i: number) => (i / (n - 1)) * W;
  const Y = (v: number) => PT + (1 - (v - (lo - pad)) / (hi + pad - (lo - pad))) * (H - PT - PB);
  const pts = useMemo(() => E.eq.map((v, i) => [X(i), Y(v)] as [number, number]), [E]); // eslint-disable-line react-hooks/exhaustive-deps
  const line = useMemo(() => smooth(pts), [pts]);
  const area = `${line} L${W},${H - PB} L0,${H - PB} Z`;
  const zeroY = Y(0);

  const ticks = useMemo(() => {
    const step = hi - lo > 9000 ? 4000 : 2000;
    const out: number[] = [];
    for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) out.push(v);
    return out;
  }, [lo, hi]);

  const marks = [
    { i: E.low, k: "low", t: "Revenge-trading stretch", s: `${usd(E.eq[E.low])} · trade ${E.low}`, up: false, top: false },
    { i: RULE_AT, k: "rule", t: "Rules written down", s: `max 2 losses a day · trade ${RULE_AT}`, up: false, top: true },
    { i: E.high, k: "high", t: "Edge confirmed", s: `${usd(E.eq[E.high])} · trade ${E.high}`, up: true, top: false },
  ];

  const win = useCountUp(E.stats.win, seen, 1700, 1);
  const avg = useCountUp(E.stats.avgR, seen, 1700, 2);
  const pf = useCountUp(E.stats.pf, seen, 1700, 2);
  const ex = useCountUp(E.stats.exp, seen, 1700, 0);

  const onMove = (ev: React.PointerEvent<HTMLDivElement>) => {
    const r = ev.currentTarget.getBoundingClientRect();
    const f = (ev.clientX - r.left) / r.width;
    setHover(Math.max(0, Math.min(n - 1, Math.round(f * (n - 1)))));
  };
  const hv = hover ?? n - 1;

  return (
    <div ref={ref} className={seen ? "lp-eq is-in" : "lp-eq"}>
      <div className="lp-eq-head">
        <div>
          <div className="lp-mono lp-faint">Equity · sample account</div>
          <div className="lp-eq-big lp-disp lp-bright lp-num">{usd(E.eq[hv])}</div>
        </div>
        <div className="lp-eq-readout lp-mono lp-dim">
          <span>Trade {hv}</span>
          <span className={E.r[hv - 1] >= 0 && hv > 0 ? "lp-gold" : "lp-faint"}>{hv === 0 ? "start" : `${E.r[hv - 1] >= 0 ? "+" : "−"}${Math.abs(E.r[hv - 1]).toFixed(2)}R`}</span>
        </div>
      </div>

      <div className="lp-eq-stage" onPointerMove={onMove} onPointerLeave={() => setHover(null)}>
        <svg viewBox={`0 0 ${W} ${H}`} className="lp-eq-svg" role="img" aria-label="Sample equity curve rising after the trader writes down rules">
          <defs>
            <linearGradient id="lpEqA" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" stopColor="#d9bf8a" stopOpacity="0.20" />
              <stop offset="0.7" stopColor="#d9bf8a" stopOpacity="0.02" />
              <stop offset="1" stopColor="#d9bf8a" stopOpacity="0" />
            </linearGradient>
            <linearGradient id="lpEqL" x1="0" x2="1" y1="0" y2="0">
              <stop offset="0" stopColor="#8d8a82" />
              <stop offset={RULE_AT / (n - 1)} stopColor="#cfcac0" />
              <stop offset={Math.min(1, RULE_AT / (n - 1) + 0.12)} stopColor="#f3dfae" />
              <stop offset="1" stopColor="#fff4d8" />
            </linearGradient>
          </defs>
          {ticks.map((v) => (
            <g key={v}>
              <line x1="0" x2={W} y1={Y(v)} y2={Y(v)} className="lp-eq-grid" />
              <text x={W - 2} y={Y(v) - 8} textAnchor="end" className="lp-eq-tick" opacity={Math.abs(Y(v) - Y(E.eq[n - 1])) < 30 ? 0 : 1}>{v === 0 ? "$0" : usd(v)}</text>
            </g>
          ))}
          <line x1="0" x2={W} y1={zeroY} y2={zeroY} className="lp-eq-zero" />
          {/* the moment the rules begin */}
          <line x1={X(RULE_AT)} x2={X(RULE_AT)} y1={PT - 10} y2={H - PB} className="lp-eq-rule" />
          <path d={area} fill="url(#lpEqA)" className="lp-eq-area" />
          <path d={line} pathLength={1} fill="none" stroke="url(#lpEqL)" strokeWidth="2" strokeLinejoin="round" className="lp-eq-line" />
          {hover !== null && (
            <g>
              <line x1={X(hv)} x2={X(hv)} y1={PT - 10} y2={H - PB} className="lp-eq-cross" />
              <circle cx={X(hv)} cy={Y(E.eq[hv])} r="5" className="lp-eq-dot" />
            </g>
          )}
          <text x="0" y={H - 14} className="lp-eq-axis">Trade 0</text>
          <text x={W} y={H - 14} textAnchor="end" className="lp-eq-axis">Trade {n - 1}</text>
        </svg>

        {marks.map((m, k) => (
          <div
            key={m.k}
            className={`lp-eq-mark ${m.up ? "is-up" : ""} ${m.top ? "is-top" : ""} ${X(m.i) > W * 0.8 ? "is-right" : ""}`}
            style={{ left: `${(X(m.i) / W) * 100}%`, top: `${((m.top ? PT - 14 : Y(E.eq[m.i])) / H) * 100}%`, ["--d" as string]: `${1500 + k * 450}ms` }}
          >
            <i />
            <span className="lp-mono lp-bright">{m.t}</span>
            <small className="lp-faint">{m.s}</small>
          </div>
        ))}
      </div>

      <div className="lp-eq-stats">
        {[
          ["Win rate", `${win.toFixed(1)}%`],
          ["Average R", `${avg.toFixed(2)}R`],
          ["Profit factor", pf.toFixed(2)],
          ["Expectancy", `${usd(ex)} / trade`],
        ].map(([k, v]) => (
          <div key={k}>
            <div className="lp-mono lp-faint">{k}</div>
            <div className="lp-disp lp-bright lp-num lp-eq-stat">{v}</div>
          </div>
        ))}
      </div>
      <p className="lp-mono lp-faint lp-eq-note">Sample data for illustration · {n - 1} trades · ${RISK_USD} risk per trade</p>
    </div>
  );
}
