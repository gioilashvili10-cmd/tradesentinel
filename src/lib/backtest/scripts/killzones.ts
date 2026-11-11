import type { Bar } from "../core";
import { type Field, type FBox, type FCell, type FLabel, type FLine, type Figures, type Opts, type RunCtx, type ScriptDef, type Tz, emptyFigures, inSession, mkTz, parseSession, rgba, TF_LIMITS } from "./types";

/* Port of "ICT Killzones & Pivots [TFO]" (© tradeforopp, MPL-2.0) to the backtest chart. */

const KZ = [
  { id: "asia", on: true, txt: "Asia", ses: "2000-0000", col: "#2962ff", h: "AS.H", l: "AS.L" },
  { id: "london", on: true, txt: "London", ses: "0200-0500", col: "#f23645", h: "LO.H", l: "LO.L" },
  { id: "nyam", on: true, txt: "NY AM", ses: "0930-1100", col: "#089981", h: "NYAM.H", l: "NYAM.L" },
  { id: "nylu", on: true, txt: "NY Lunch", ses: "1200-1300", col: "#ffeb3b", h: "NYL.H", l: "NYL.L" },
  { id: "nypm", on: true, txt: "NY PM", ses: "1330-1600", col: "#9c27b0", h: "NYPM.H", l: "NYPM.L" },
] as const;
const HZ = [
  ["True Day Open", "0000-0001", true], ["06:00", "0600-0601", false], ["10:00", "1000-1001", false], ["14:00", "1400-1401", false],
  ["00:00", "0000-0001", false], ["00:00", "0000-0001", false], ["00:00", "0000-0001", false], ["00:00", "0000-0001", false],
] as const;
const VT = [["0000-0001", false], ["0800-0801", false], ["1000-1001", false], ["1200-1201", false]] as const;
const STY = ["Solid", "Dotted", "Dashed"];
const POS = ["Top Right", "Top Left", "Top Center", "Middle Right", "Middle Left", "Middle Center", "Bottom Right", "Bottom Left", "Bottom Center"];

const schema: Field[] = [
  { k: "maxDays", label: "Session drawing limit", type: "int", def: 3, min: 1, max: 60, group: "Settings", hint: "Only this many drawings are kept for each drawing type." },
  { k: "tfLimit", label: "Hide on charts above", type: "select", def: "30", options: Object.keys(TF_LIMITS), group: "Settings", hint: "Minutes (240 = 4h, D = daily)." },
  { k: "tz", label: "Timezone", type: "select", def: "America/New_York", options: ["America/New_York", "UTC-5", "UTC-4"], group: "Settings" },
  { k: "lblSize", label: "Label size (px)", type: "int", def: 11, min: 8, max: 20, group: "Settings" },
  { k: "txtColor", label: "Text colour", type: "color", def: "#e6e6e6", group: "Settings" },
  { k: "useCutoff", label: "Drawing cutoff time", type: "bool", def: false, group: "Settings" },
  { k: "cutoff", label: "Cutoff session", type: "session", def: "1800-1801", group: "Settings" },

  { k: "showKz", label: "Show killzone boxes", type: "bool", def: true, group: "Killzones" },
  { k: "showKzText", label: "Display text", type: "bool", def: true, group: "Killzones" },
  ...KZ.flatMap<Field>((z) => [
    { k: `${z.id}_on`, label: `${z.txt} — on`, type: "bool", def: z.on, group: "Killzones" },
    { k: `${z.id}_txt`, label: `${z.txt} — name`, type: "text", def: z.txt, group: "Killzones" },
    { k: `${z.id}_ses`, label: `${z.txt} — session`, type: "session", def: z.ses, group: "Killzones" },
    { k: `${z.id}_col`, label: `${z.txt} — colour`, type: "color", def: z.col, group: "Killzones" },
  ]),
  { k: "boxTr", label: "Box transparency", type: "int", def: 70, min: 0, max: 100, group: "Killzones" },
  { k: "textTr", label: "Text transparency", type: "int", def: 50, min: 0, max: 100, group: "Killzones" },

  { k: "showPivots", label: "Show pivots", type: "bool", def: true, group: "Killzone pivots" },
  { k: "showMid", label: "Show pivot midpoints", type: "bool", def: false, group: "Killzone pivots" },
  { k: "stopMid", label: "Stop midpoints once mitigated", type: "bool", def: true, group: "Killzone pivots" },
  { k: "showLabels", label: "Show pivot labels", type: "bool", def: true, group: "Killzone pivots" },
  { k: "labelPrice", label: "Labels show price", type: "bool", def: false, group: "Killzone pivots" },
  { k: "labelRight", label: "Labels on the right side", type: "bool", def: false, group: "Killzone pivots" },
  { k: "extPivots", label: "Extend pivots", type: "select", def: "Until Mitigated", options: ["Until Mitigated", "Past Mitigation"], group: "Killzone pivots" },
  { k: "extWhich", label: "…from which sessions", type: "select", def: "Most Recent", options: ["Most Recent", "All"], group: "Killzone pivots" },
  ...KZ.flatMap<Field>((z) => [
    { k: `${z.id}_h`, label: `${z.txt} — high label`, type: "text", def: z.h, group: "Killzone pivots" },
    { k: `${z.id}_l`, label: `${z.txt} — low label`, type: "text", def: z.l, group: "Killzone pivots" },
  ]),
  { k: "kzpStyle", label: "Pivot style", type: "select", def: "Solid", options: STY, group: "Killzone pivots" },
  { k: "kzpWidth", label: "Pivot width", type: "int", def: 1, min: 1, max: 6, group: "Killzone pivots" },
  { k: "kzmStyle", label: "Midpoint style", type: "select", def: "Dotted", options: STY, group: "Killzone pivots" },
  { k: "kzmWidth", label: "Midpoint width", type: "int", def: 1, min: 1, max: 6, group: "Killzone pivots" },

  { k: "showRange", label: "Show killzone range table", type: "bool", def: false, group: "Killzone range" },
  { k: "showAvg", label: "Show average", type: "bool", def: true, group: "Killzone range" },
  { k: "avgLen", label: "Average length", type: "int", def: 5, min: 1, max: 50, group: "Killzone range" },
  { k: "rangePos", label: "Table position", type: "select", def: "Top Right", options: POS, group: "Killzone range" },
  { k: "rangeSize", label: "Table text (px)", type: "int", def: 11, min: 8, max: 18, group: "Killzone range" },

  { k: "sepUnlimited", label: "Unlimited", type: "bool", def: false, group: "Day · Week · Month" },
  { k: "dOpen", label: "D open", type: "bool", def: false, group: "Day · Week · Month" },
  { k: "dHL", label: "D previous high/low", type: "bool", def: false, group: "Day · Week · Month" },
  { k: "dSep", label: "D separators", type: "bool", def: false, group: "Day · Week · Month" },
  { k: "dCol", label: "D colour", type: "color", def: "#2962ff", group: "Day · Week · Month" },
  { k: "wOpen", label: "W open", type: "bool", def: false, group: "Day · Week · Month" },
  { k: "wHL", label: "W previous high/low", type: "bool", def: false, group: "Day · Week · Month" },
  { k: "wSep", label: "W separators", type: "bool", def: false, group: "Day · Week · Month" },
  { k: "wCol", label: "W colour", type: "color", def: "#089981", group: "Day · Week · Month" },
  { k: "mOpen", label: "M open", type: "bool", def: false, group: "Day · Week · Month" },
  { k: "mHL", label: "M previous high/low", type: "bool", def: false, group: "Day · Week · Month" },
  { k: "mSep", label: "M separators", type: "bool", def: false, group: "Day · Week · Month" },
  { k: "mCol", label: "M colour", type: "color", def: "#f23645", group: "Day · Week · Month" },
  { k: "htfStyle", label: "Style", type: "select", def: "Solid", options: STY, group: "Day · Week · Month" },
  { k: "htfWidth", label: "Width", type: "int", def: 1, min: 1, max: 6, group: "Day · Week · Month" },
  { k: "dow", label: "Day of week labels", type: "bool", def: true, group: "Day · Week · Month" },
  { k: "dowY", label: "Labels at", type: "select", def: "Bottom", options: ["Top", "Bottom"], group: "Day · Week · Month" },
  { k: "dowX", label: "Labels placed at", type: "select", def: "Midnight", options: ["Midnight", "Midday"], group: "Day · Week · Month" },
  { k: "dowWknd", label: "Hide weekend labels", type: "bool", def: true, group: "Day · Week · Month" },

  { k: "openUnlimited", label: "Unlimited", type: "bool", def: false, group: "Opening prices" },
  ...HZ.flatMap<Field>(([txt, ses, on], i) => [
    { k: `h${i}_on`, label: `Line ${i + 1} — on`, type: "bool", def: on, group: "Opening prices" },
    { k: `h${i}_txt`, label: `Line ${i + 1} — text`, type: "text", def: txt, group: "Opening prices" },
    { k: `h${i}_ses`, label: `Line ${i + 1} — session`, type: "session", def: ses, group: "Opening prices" },
    { k: `h${i}_col`, label: `Line ${i + 1} — colour`, type: "color", def: "#d1d4dc", group: "Opening prices" },
  ]),
  { k: "hzStyle", label: "Style", type: "select", def: "Dotted", options: STY, group: "Opening prices" },
  { k: "hzWidth", label: "Width", type: "int", def: 1, min: 1, max: 6, group: "Opening prices" },

  { k: "vUnlimited", label: "Unlimited", type: "bool", def: false, group: "Timestamps" },
  ...VT.flatMap<Field>(([ses, on], i) => [
    { k: `v${i}_on`, label: `Timestamp ${i + 1} — on`, type: "bool", def: on, group: "Timestamps" },
    { k: `v${i}_ses`, label: `Timestamp ${i + 1} — session`, type: "session", def: ses, group: "Timestamps" },
    { k: `v${i}_col`, label: `Timestamp ${i + 1} — colour`, type: "color", def: "#d1d4dc", group: "Timestamps" },
  ]),
  { k: "vlStyle", label: "Style", type: "select", def: "Dotted", options: STY, group: "Timestamps" },
  { k: "vlWidth", label: "Width", type: "int", def: 1, min: 1, max: 6, group: "Timestamps" },
];

const dash = (s: string): FLine["dash"] => (s === "Dotted" ? "dotted" : s === "Dashed" ? "dashed" : "solid");
const WK = ["", "SUNDAY", "MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY"];

interface Rec {
  t0: number; right: number; top: number; bottom: number;
  hiT: number; hi: number; hiX2: number; hiValid: boolean; hiLabT: number; hiLabBroken: boolean;
  loT: number; lo: number; loX2: number; loValid: boolean; loLabT: number; loLabBroken: boolean;
  mid: number; midT: number; mdX2: number; mdValid: boolean;
}
interface Hz { t0: number; open: number; x2: number; co: boolean }

function run(ctx: RunCtx, o: Opts): Figures {
  const out = emptyFigures();
  const all = ctx.candles;
  if (all.length < 3 || ctx.tfMin > (TF_LIMITS[o.tfLimit] ?? 30)) return out;
  const tz: Tz = mkTz(String(o.tz));
  const start = Math.max(0, all.length - 30000);
  const cs: Bar[] = start ? all.slice(start) : all;
  const n = cs.length;
  const tfMs = ctx.tfMin * 60000;
  const dec = ctx.decimals;
  const txtCol: string = o.txtColor;
  const maxDays = Math.max(1, o.maxDays | 0);
  const F = cs.map((b) => tz.f(b.t));
  const cutoff = parseSession(o.cutoff);

  /* ------------------------------------------------ killzones */
  type Z = { id: string; ses: [number, number]; col: string; txt: string; hTxt: string; lTxt: string; recs: Rec[]; ranges: number[]; curRange: number };
  const zs: Z[] = KZ.filter((z) => o[`${z.id}_on`]).map((z) => ({ id: z.id, ses: parseSession(o[`${z.id}_ses`]), col: o[`${z.id}_col`], txt: o[`${z.id}_txt`], hTxt: o[`${z.id}_h`], lTxt: o[`${z.id}_l`], recs: [], ranges: [], curRange: 0 }));
  const extCurrent = o.extWhich === "Most Recent";
  const extPast = o.extPivots === "Past Mitigation";
  const fmtP = (p: number) => p.toFixed(dec);
  const labTxt = (base: string, p: number) => (o.labelPrice ? `${base} (${fmtP(p)})` : base);

  for (let i = 0; i < n; i++) {
    const b = cs[i];
    const coNow = o.useCutoff && inSession(cutoff, F[i].mod);
    for (const z of zs) {
      const t = inSession(z.ses, F[i].mod);
      const tPrev = i > 0 && inSession(z.ses, F[i - 1].mod);
      if (t && !tPrev) {
        z.recs.unshift({ t0: b.t, right: b.t, top: b.h, bottom: b.l, hiT: b.t, hi: b.h, hiX2: b.t, hiValid: true, hiLabT: b.t, hiLabBroken: false, loT: b.t, lo: b.l, loX2: b.t, loValid: true, loLabT: b.t, loLabBroken: false, mid: (b.h + b.l) / 2, midT: b.t, mdX2: b.t, mdValid: true });
        if (z.recs.length > maxDays) z.recs.pop();
      }
      if (t && z.recs.length) {
        const r = z.recs[0];
        r.right = b.t;
        r.top = Math.max(r.top, b.h);
        r.bottom = Math.min(r.bottom, b.l);
        z.curRange = r.top - r.bottom;
        if (o.showPivots) {
          r.hiX2 = b.t;
          if (b.h > r.hi) { r.hi = b.h; r.hiT = b.t; r.hiLabT = b.t; }
          r.loX2 = b.t;
          if (b.l < r.lo) { r.lo = b.l; r.loT = b.t; r.loLabT = b.t; }
          if (o.labelRight) { r.hiLabT = b.t; r.loLabT = b.t; }
          if (o.showMid) { r.mdX2 = b.t; r.mid = (r.hi + r.lo) / 2; r.midT = b.t; }
        }
      }
      if (!t && z.recs.length) {
        if (tPrev) {
          z.ranges.unshift(z.curRange);
          if (z.ranges.length > o.avgLen) z.ranges.pop();
        }
        if (o.showPivots) {
          for (let k = 0; k < z.recs.length; k++) {
            if (extCurrent && k > 0) break;
            const r = z.recs[k];
            if (extPast || r.hiValid) {
              r.hiX2 = b.t;
              if (o.labelRight) r.hiLabT = b.t;
            }
            if (r.hiValid && b.h > r.hi) { r.hiValid = false; r.hiLabBroken = true; } else if (coNow) r.hiValid = false;
            if (extPast || r.loValid) {
              r.loX2 = b.t;
              if (o.labelRight) r.loLabT = b.t;
            }
            if (r.loValid && b.l < r.lo) { r.loValid = false; r.loLabBroken = true; } else if (coNow) r.loValid = false;
            if (o.showMid) {
              if (o.stopMid ? r.mdValid : true) {
                r.mdX2 = b.t;
                if (r.mdValid && b.l <= r.mid && b.h >= r.mid) r.mdValid = false;
              }
            }
          }
        }
      }
    }
  }
  for (const z of zs) {
    for (const r of z.recs) {
      if (o.showKz) out.boxes.push({ t1: r.t0, t2: r.right + tfMs, hi: r.top, lo: r.bottom, fill: rgba(z.col, o.boxTr), border: rgba(z.col, o.boxTr), text: o.showKzText ? z.txt : undefined, textColor: rgba(z.col, o.textTr) });
      if (o.showPivots) {
        out.lines.push({ t1: r.hiT, p1: r.hi, t2: r.hiX2, p2: r.hi, color: z.col, width: o.kzpWidth, dash: dash(o.kzpStyle) });
        out.lines.push({ t1: r.loT, p1: r.lo, t2: r.loX2, p2: r.lo, color: z.col, width: o.kzpWidth, dash: dash(o.kzpStyle) });
        if (o.showMid) out.lines.push({ t1: r.t0, p1: r.mid, t2: r.mdX2, p2: r.mid, color: z.col, width: o.kzmWidth, dash: dash(o.kzmStyle) });
        if (o.showLabels) {
          const right = o.labelRight;
          out.labels.push({ t: r.hiLabT, p: r.hi, text: labTxt(z.hTxt, r.hi), color: txtCol, pos: right && !r.hiLabBroken ? "right" : "up", size: o.lblSize });
          out.labels.push({ t: r.loLabT, p: r.lo, text: labTxt(z.lTxt, r.lo), color: txtCol, pos: right && !r.loLabBroken ? "right" : "down", size: o.lblSize });
        }
      }
    }
  }

  /* ------------------------------------------------ range table */
  if (o.showRange && zs.length) {
    const rows: FCell[][] = [[{ text: "Killzone", color: txtCol }, { text: "Range", color: txtCol }, ...(o.showAvg ? [{ text: `Avg (${Math.min(...zs.map((z) => z.ranges.length).filter((x) => x > 0), 99)})`, color: txtCol }] : [])]];
    const last = F[n - 1];
    for (const z of zs) {
      const live = inSession(z.ses, last.mod);
      const avg = z.ranges.length ? z.ranges.reduce((a, c) => a + c, 0) / z.ranges.length : NaN;
      rows.push([{ text: z.txt, color: txtCol, bg: rgba(z.col, o.boxTr) }, { text: fmtP(z.curRange), color: txtCol, bg: live ? rgba(z.col, o.boxTr) : undefined }, ...(o.showAvg ? [{ text: Number.isFinite(avg) ? fmtP(avg) : "–", color: txtCol }] : [])]);
    }
    const map: Record<string, any> = { "Top Right": "tr", "Top Left": "tl", "Top Center": "tc", "Middle Right": "mr", "Middle Left": "ml", "Middle Center": "mc", "Bottom Right": "br", "Bottom Left": "bl", "Bottom Center": "bc" };
    out.tables.push({ pos: map[o.rangePos] ?? "tr", size: o.rangeSize, rows });
  }

  /* ------------------------------------------------ day / week / month */
  const nowT = cs[n - 1].t;
  const tradeDay = (t: number) => Math.floor((t + tz.off(t) * 60000 + 6 * 3600000) / 86400000);
  const keys = {
    D: (t: number) => tradeDay(t),
    W: (t: number) => Math.floor((tradeDay(t) + 3) / 7),
    M: (t: number) => {
      const x = new Date(tradeDay(t) * 86400000);
      return x.getUTCFullYear() * 12 + x.getUTCMonth();
    },
  };
  const periods: { tf: "D" | "W" | "M"; open: boolean; hl: boolean; sep: boolean; col: string }[] = [
    { tf: "D", open: o.dOpen, hl: o.dHL, sep: o.dSep, col: o.dCol },
    { tf: "W", open: o.wOpen, hl: o.wHL, sep: o.wSep, col: o.wCol },
    { tf: "M", open: o.mOpen, hl: o.mHL, sep: o.mSep, col: o.mCol },
  ];
  const lim = o.sepUnlimited ? 1e9 : maxDays;
  for (const p of periods) {
    if (!(p.open || p.hl || p.sep)) continue;
    let key = NaN, ph = NaN, pl = NaN, h = NaN, l = NaN, op = NaN;
    const opens: { t: number; p: number }[] = [];
    const hls: { t: number; ph: number; pl: number }[] = [];
    const seps: number[] = [];
    for (let i = 0; i < n; i++) {
      const b = cs[i];
      const k = keys[p.tf](b.t);
      if (k !== key) {
        ph = h; pl = l;
        op = b.o; h = b.h; l = b.l;
        key = k;
        if (i > 0) seps.push(b.t);
        opens.push({ t: b.t, p: op });
        hls.push({ t: b.t, ph, pl });
      } else { h = Math.max(h, b.h); l = Math.min(l, b.l); }
    }
    const take = <T,>(a: T[]) => a.slice(Math.max(0, a.length - lim));
    const stl = dash(o.htfStyle);
    if (p.sep) for (const t of take(seps)) out.lines.push({ t1: t, p1: 0, t2: t, p2: 0, color: p.col, width: o.htfWidth, dash: stl, vertical: true });
    if (p.open) for (const x of take(opens)) {
      out.lines.push({ t1: x.t, p1: x.p, t2: nowT, p2: x.p, color: p.col, width: o.htfWidth, dash: stl });
      out.labels.push({ t: nowT, p: x.p, text: `${p.tf} OPEN`, color: txtCol, pos: "right", size: o.lblSize });
    }
    if (p.hl) for (const x of take(hls)) {
      if (!Number.isFinite(x.ph)) continue;
      out.lines.push({ t1: x.t, p1: x.ph, t2: nowT, p2: x.ph, color: p.col, width: o.htfWidth, dash: stl });
      out.lines.push({ t1: x.t, p1: x.pl, t2: nowT, p2: x.pl, color: p.col, width: o.htfWidth, dash: stl });
      out.labels.push({ t: nowT, p: x.ph, text: `P${p.tf}H`, color: txtCol, pos: "right", size: o.lblSize });
      out.labels.push({ t: nowT, p: x.pl, text: `P${p.tf}L`, color: txtCol, pos: "right", size: o.lblSize });
    }
  }
  if (o.dow && ctx.tfMin < 1440) {
    let prev = -1;
    const shift = o.dowX === "Midday" ? 12 * 3600000 : 0;
    for (let i = 0; i < n; i++) {
      const f = tz.f(cs[i].t - shift);
      const nd = prev !== -1 && f.dow !== prev;
      prev = f.dow;
      if (!nd) continue;
      if (o.dowWknd && (f.dow === 1 || f.dow === 7)) continue;
      out.labels.push({ t: cs[i].t, p: 0, text: WK[f.dow], color: txtCol, pos: "center", size: o.lblSize, anchor: o.dowY === "Top" ? "top" : "bottom" });
    }
  }

  /* ------------------------------------------------ opening prices + timestamps */
  const hLim = o.openUnlimited ? 1e9 : maxDays;
  for (let s = 0; s < HZ.length; s++) {
    if (!o[`h${s}_on`]) continue;
    const ses = parseSession(o[`h${s}_ses`]);
    const arr: Hz[] = [];
    for (let i = 0; i < n; i++) {
      const t = inSession(ses, F[i].mod);
      const tPrev = i > 0 && inSession(ses, F[i - 1].mod);
      if (t && !tPrev) {
        arr.unshift({ t0: cs[i].t, open: cs[i].o, x2: cs[i].t, co: false });
        if (arr.length > hLim) arr.pop();
      }
      if (!t && arr.length && !arr[0].co) {
        arr[0].x2 = cs[i].t;
        if (o.useCutoff && inSession(cutoff, F[i].mod)) arr[0].co = true;
      }
    }
    for (const z of arr) {
      out.lines.push({ t1: z.t0, p1: z.open, t2: z.x2, p2: z.open, color: o[`h${s}_col`], width: o.hzWidth, dash: dash(o.hzStyle) });
      out.labels.push({ t: z.x2, p: z.open, text: o[`h${s}_txt`], color: txtCol, pos: "right", size: o.lblSize });
    }
  }
  const vLim = o.vUnlimited ? 1e9 : maxDays;
  for (let s = 0; s < VT.length; s++) {
    if (!o[`v${s}_on`]) continue;
    const ses = parseSession(o[`v${s}_ses`]);
    const ts: number[] = [];
    for (let i = 1; i < n; i++) if (inSession(ses, F[i].mod) && !inSession(ses, F[i - 1].mod)) ts.unshift(cs[i].t);
    for (const t of ts.slice(0, vLim)) out.lines.push({ t1: t, p1: 0, t2: t, p2: 0, color: o[`v${s}_col`], width: o.vlWidth, dash: dash(o.vlStyle), vertical: true });
  }
  return out;
}

export const killzonesScript: ScriptDef = {
  name: "ICT Killzones & Pivots",
  desc: "Killzone boxes, session pivots, D/W/M opens, opening prices · by tradeforopp",
  schema,
  run,
  maxTf: (o) => TF_LIMITS[o.tfLimit as string] ?? 30,
};
