import type { Bar } from "../core";
import { type Field, type FCell, type FLine, type Figures, type Opts, type RunCtx, type ScriptDef, type Tz, emptyFigures, mkTz, tzTime } from "./types";

/* Port of "Quarterly Theory: True Opens" (© richardbvuwayi, MPL-2.0). News-event inputs and the author's stamp are not included. */

const LV = [
  { id: "TQO", name: "True Quadrennial Open (Quadrennial Q2)", col: "#880e4f", style: "Solid", w: 3, hist: 2, tf: 1e9, hint: "Jan 1 of a US election year. All timeframes." },
  { id: "TYO", name: "True Year Open (Yearly Q2)", col: "#9c27b0", style: "Solid", w: 3, hist: 2, tf: 10080, hint: "April open. Shown on ≤ 1W." },
  { id: "TSQO", name: "True Sub-Quarterly Open", col: "#00bcd4", style: "Dashed", w: 2, hist: 8, tf: 10080, hint: "Start of sub-quarter 2. Shown on ≤ 1W." },
  { id: "TMO", name: "True Month Open (Monthly Q2)", col: "#2962ff", style: "Dashed", w: 2, hist: 6, tf: 1440, hint: "Shown on ≤ 1D." },
  { id: "TWO", name: "True Week Open (Weekly Q2)", col: "#ff9800", style: "Solid", w: 2, hist: 12, tf: 60, hint: "Shown on ≤ 1h." },
  { id: "TDO", name: "True Day Open (Daily Q2)", col: "#4caf50", style: "Solid", w: 2, hist: 5, tf: 30, hint: "Shown on ≤ 30m." },
  { id: "TSO", name: "True Session Open (90m Q2)", col: "#ff9800", style: "Dotted", w: 1, hist: 10, tf: 15, hint: "Shown on ≤ 15m." },
  { id: "TMSO", name: "True Micro Session Open (Micro Q2)", col: "#8a8b90", style: "Dotted", w: 1, hist: 20, tf: 5, hint: "Shown on ≤ 5m." },
  { id: "TNSO", name: "True Nano Session Open (Nano Q2)", col: "#b04ac4", style: "Dotted", w: 1, hist: 20, tf: 0.999, hint: "Needs a chart below 1 minute." },
  { id: "930", name: "NY 9:30 Open", col: "#c3c2bf", style: "Solid", w: 1, hist: 5, tf: 30, hint: "Shown on ≤ 30m." },
] as const;
const STY = ["Solid", "Dashed", "Dotted"];
const POS = ["top", "middle", "bottom"], POSH = ["left", "center", "right"];

const schema: Field[] = [
  { k: "tz", label: "Timezone", type: "select", def: "New York (UTC-5/-4)", options: ["New York (UTC-5/-4)", "UTC-5 (Fixed)", "UTC-4 (Fixed)"], group: "Settings" },
  { k: "labelOffset", label: "Label offset (candles)", type: "int", def: 5, min: 0, max: 40, group: "Settings" },
  { k: "labelSize", label: "Label size (px)", type: "int", def: 10, min: 8, max: 20, group: "Settings" },
  ...LV.flatMap<Field>((l) => [
    { k: `${l.id}_on`, label: `Show ${l.id}`, type: "bool", def: true, group: l.name, hint: l.hint },
    { k: `${l.id}_col`, label: "Colour", type: "color", def: l.col, group: l.name },
    { k: `${l.id}_style`, label: "Style", type: "select", def: l.style, options: STY, group: l.name },
    { k: `${l.id}_w`, label: "Thickness", type: "int", def: l.w, min: 1, max: 6, group: l.name },
    { k: `${l.id}_hist`, label: "History (levels kept)", type: "int", def: l.hist, min: 1, max: 100, group: l.name },
  ]),
  { k: "showDash", label: "Show status dashboard", type: "bool", def: true, group: "Price status dashboard" },
  { k: "dashV", label: "Vertical position", type: "select", def: "top", options: POS, group: "Price status dashboard" },
  { k: "dashH", label: "Horizontal position", type: "select", def: "right", options: POSH, group: "Price status dashboard" },
  { k: "dashSize", label: "Text size (px)", type: "int", def: 11, min: 8, max: 18, group: "Price status dashboard" },
];

const dash = (s: string): FLine["dash"] => (s === "Dotted" ? "dotted" : s === "Dashed" ? "dashed" : "solid");
const pos2 = (v: string, h: string) => ({ top: "t", middle: "m", bottom: "b" }[v] ?? "t") + ({ left: "l", center: "c", right: "r" }[h] ?? "r");

function run(ctx: RunCtx, o: Opts): Figures {
  const out = emptyFigures();
  const all = ctx.candles;
  if (all.length < 3) return out;
  const tzMode = String(o.tz);
  const tz: Tz = mkTz(tzMode.startsWith("UTC-5") ? "UTC-5" : tzMode.startsWith("UTC-4") ? "UTC-4" : "America/New_York");
  const cs: Bar[] = all.length > 40000 ? all.slice(all.length - 40000) : all;
  const n = cs.length;
  const tfMs = ctx.tfMin * 60000;
  const tfMin = ctx.tfMin;
  const active = (id: string, lim: number) => !!o[`${id}_on`] && tfMin <= lim;
  const has: Record<string, boolean> = Object.fromEntries(LV.map((l) => [l.id, active(l.id, l.tf)]));
  const hist: Record<string, { t: number; p: number }[]> = Object.fromEntries(LV.map((l) => [l.id, []]));
  const push = (id: string, t: number, p: number) => {
    if (!has[id]) return;
    const a = hist[id];
    a.push({ t, p });
    if (a.length > o[`${id}_hist`]) a.shift();
  };

  // sub-quarter tracking
  let qNum = 0, qStart = 0, qEnd = 0, prevSq = 0;
  // monthly week counter
  let wom = 0, prevWom = 0;
  let prevF = tz.f(cs[0].t);
  let prevBlk90 = NaN, prevPos90 = NaN, prevBlk22 = NaN, prevPos22 = NaN;
  let last = { f: prevF, sq: 1, quad: 1, wom: 0, pos22: 0, pos90: 0 };

  for (let i = 0; i < n; i++) {
    const b = cs[i];
    const f = tz.f(b.t);
    const first = i === 0;
    const quad = ((((f.y - 2019) % 4) + 4) % 4) + 1;
    // TQO
    if (quad === 2 && f.mo === 1 && f.d === 1 && (first || prevF.mo !== 1 || prevF.d !== 1)) push("TQO", b.t, b.o);
    // TYO
    if (f.mo === 4 && (first || prevF.mo === 3)) push("TYO", b.t, b.o);
    // TSQO
    const qn = f.mo <= 3 ? 1 : f.mo <= 6 ? 2 : f.mo <= 9 ? 3 : 4;
    if (qn !== qNum) {
      qNum = qn;
      qStart = b.t;
      qEnd = tzTime(tz, qn === 4 ? f.y + 1 : f.y, qn === 1 ? 4 : qn === 2 ? 7 : qn === 3 ? 10 : 1, 1, 0, 0);
    }
    const dur = qEnd - qStart, pos = b.t - qStart;
    const sq = pos < dur / 4 ? 1 : pos < dur / 2 ? 2 : pos < (dur * 3) / 4 ? 3 : 4;
    if (sq === 2 && (first || prevSq !== 2)) push("TSQO", b.t, b.o);
    prevSq = sq;
    // TMO (weekly counter inside the month)
    const isWeekOpen = f.dow === 1 && f.h >= 18 && !(prevF.dow === 1 && prevF.h >= 18 && !first);
    const mon = tz.f(b.t + 86400000), cl = tz.f(b.t + 7 * 86400000);
    const isMonthOpen = isWeekOpen && mon.d === 1;
    const isFull = isWeekOpen && cl.mo === mon.mo;
    prevWom = wom;
    if (isWeekOpen && !isFull) wom = 0;
    else if (isMonthOpen) wom = 1;
    else if (isFull && wom === 0) wom = 1;
    else if (isFull && wom > 0 && wom < 4) wom += 1;
    if (wom === 2 && prevWom === 1 && isWeekOpen) push("TMO", b.t, b.o);
    // TWO / TDO / TSO
    if (f.dow === 2 && f.h === 18 && f.mi === 0) push("TWO", b.t, b.o);
    if (f.h === 0 && f.mi === 0) push("TDO", b.t, b.o);
    if ((f.h === 1 || f.h === 7 || f.h === 13 || f.h === 19) && f.mi === 30) push("TSO", b.t, b.o);
    // TMSO: first candle that starts at/after 22.5 min of each 90-minute block; TNSO: 5.625 min of each 22.5-minute block
    const wall = b.t + tz.off(b.t) * 60000;
    const secs = Math.floor(wall / 1000);
    const blk90 = Math.floor(secs / 5400), p90 = secs % 5400;
    if (p90 >= 1350 && (blk90 !== prevBlk90 || prevPos90 < 1350)) push("TMSO", b.t, b.o);
    prevBlk90 = blk90; prevPos90 = p90;
    const blk22 = Math.floor(secs / 1350), p22 = secs % 1350;
    if (p22 >= 337.5 && (blk22 !== prevBlk22 || prevPos22 < 337.5)) push("TNSO", b.t, b.o);
    prevBlk22 = blk22; prevPos22 = p22;
    // 9:30
    if (f.h === 9 && f.mi === 30) push("930", b.t, b.o);

    last = { f, sq, quad, wom, pos22: p22, pos90: p90 };
    prevF = f;
  }

  const nowT = cs[n - 1].t;
  const close = cs[n - 1].c;
  const dec = ctx.decimals;
  for (const l of LV) {
    if (!has[l.id]) continue;
    const col = o[`${l.id}_col`];
    for (const x of hist[l.id]) {
      out.lines.push({ t1: x.t - tfMs, p1: x.p, t2: nowT, p2: x.p, color: col, width: o[`${l.id}_w`], dash: dash(o[`${l.id}_style`]) });
      out.labels.push({ t: nowT + o.labelOffset * tfMs, p: x.p, text: l.id === "930" ? "9:30" : l.id, color: col, pos: "center", size: o.labelSize });
    }
  }

  if (o.showDash) {
    const f = last.f;
    const modMin = f.h * 60 + f.mi;
    const act: Record<string, boolean> = {
      TNSO: last.pos22 >= 337.5, TMSO: modMin % 90 >= 22, TSO: modMin % 360 >= 90, TDO: f.h < 18,
      TWO: !(f.dow === 1 || (f.dow === 2 && f.h < 18)), TMO: last.wom >= 2, TSQO: last.sq >= 2, TYO: f.mo >= 4, TQO: last.quad >= 2,
    };
    const order = ["TNSO", "TMSO", "TSO", "TDO", "TWO", "TMO", "TSQO", "TYO", "TQO"];
    const rows: FCell[][] = [];
    for (const id of order) {
      if (!has[id] || !hist[id].length) continue;
      const lvl = hist[id][hist[id].length - 1].p;
      const above = close >= lvl;
      rows.push([
        { text: id, color: "#9aa0a6" },
        { text: act[id] ? (above ? "Above" : "Below") : "-", color: act[id] ? (above ? "#f23645" : "#2962ff") : "#6b7078" },
      ]);
    }
    if (rows.length) out.tables.push({ pos: pos2(o.dashV, o.dashH) as any, size: o.dashSize, rows });
  }
  void dec;
  return out;
}

export const trueOpensScript: ScriptDef = {
  name: "Quarterly Theory: True Opens",
  desc: "True year / month / week / day / session opens + Above/Below dashboard · by richardbvuwayi",
  schema,
  run,
  maxTf: (o) => {
    const on = LV.filter((l) => !!o[`${l.id}_on`]);
    if (on.some((l) => l.tf >= 1e9)) return null;
    return on.length ? Math.max(...on.map((l) => l.tf)) : 0;
  },
};
