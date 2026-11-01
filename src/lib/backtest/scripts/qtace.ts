import { type Field, type FBox, type FLabel, type Figures, type FRow, type Opts, type RunCtx, type ScriptDef, emptyFigures, mkTz, rgba } from "./types";

/*
 * "Quarterly Theory by Ace" — Daye's quarterly cycles drawn as rows of A / M / D / X boxes.
 * Written from the public description of the idea (own implementation, not a copy of anyone's code).
 *
 *   Yearly   four 3-month quarters (Q2 = April, the True Open)
 *   Monthly  starts on the first Monday, one week per quarter
 *   Weekly   Mon / Tue / Wed / Thu, Tuesday is the True Open (Friday and the Sunday sliver are ignored)
 *   Daily    18:00 NY, four 6 h quarters: Asia, London (True Open 00:00), NY AM, NY PM
 *   90 min   every daily quarter split into four 90 minute blocks
 *   Micro    every 90 minute block split into four 22.5 minute quarters
 */

const H = 3600000, DAY = 86400000;
const NAMES = ["Yearly", "Monthly", "Weekly", "Daily", "90 Min", "Micro"] as const; // longest first
const PLACES = ["Bottom pane", "Top pane", "On price — above", "On price — below"];
const SIZES = ["Small", "Normal", "Large"];

const schema: Field[] = [
  { k: "place", label: "Plot type", type: "select", def: "Bottom pane", options: PLACES, group: "Display", hint: "Separate strip at the bottom / top, or next to the visible candles." },
  { k: "size", label: "Plot size", type: "select", def: "Normal", options: SIZES, group: "Display" },
  { k: "showLabels", label: "Show labels (legend)", type: "bool", def: true, group: "Display" },
  { k: "hist", label: "Historical cycles", type: "bool", def: true, group: "Display" },
  { k: "histN", label: "How many previous cycles", type: "int", def: 6, min: 1, max: 60, group: "Display" },
  { k: "forward", label: "Plot forward (unfinished quarters)", type: "bool", def: true, group: "Display" },
  { k: "trueOpen", label: "Mark the True Open (second quarter)", type: "bool", def: true, group: "Display" },
  { k: "trueOpenLine", label: "Draw True Open price line (current cycles)", type: "bool", def: false, group: "Display" },
  { k: "tz", label: "Timezone", type: "select", def: "America/New_York", options: ["America/New_York", "UTC-5", "UTC-4"], group: "Display" },
  ...NAMES.map<Field>((n) => ({ k: `on_${n}`, label: `${n} cycle`, type: "bool", def: true, group: "Cycles" })),
  ...NAMES.map<Field>((n) => ({ k: `x_${n}`, label: `${n}: start the cycle at X (X A M D)`, type: "bool", def: false, group: "Cycles", hint: "A manual, subjective shift — Daye sometimes starts a cycle at X." })),
  { k: "colA", label: "A — Accumulation", type: "color", def: "#2962ff", group: "Colours" },
  { k: "colM", label: "M — Manipulation", type: "color", def: "#ff9800", group: "Colours" },
  { k: "colD", label: "D — Distribution", type: "color", def: "#26a69a", group: "Colours" },
  { k: "colX", label: "X — Reversal / continuation", type: "color", def: "#ef5350", group: "Colours" },
  { k: "fillTr", label: "Box transparency", type: "int", def: 55, min: 0, max: 100, group: "Colours" },
  { k: "border", label: "Border colour", type: "color", def: "#ffffff", group: "Colours" },
  { k: "borderTr", label: "Border transparency", type: "int", def: 70, min: 0, max: 100, group: "Colours" },
  { k: "textCol", label: "Text colour", type: "color", def: "#ffffff", group: "Colours" },
];

interface Q { t1: number; t2: number; k: number }
interface Cyc { start: number; end: number; qs: Q[] }

function run(ctx: RunCtx, o: Opts): Figures {
  const out = emptyFigures();
  const cs = ctx.candles;
  if (cs.length < 3) return out;
  const tz = mkTz(String(o.tz));
  const nowT = cs[cs.length - 1].t;
  const tfMs = ctx.tfMin * 60000;
  const wallOf = (t: number) => t + tz.off(t) * 60000;
  const fromWall = (w: number) => { const g = w - tz.off(w) * 60000; return w - tz.off(g) * 60000; };
  const w = wallOf(nowT);
  const histN = o.hist ? o.histN : 0;
  const fixed = (unit: number, qLen: number, base: number): Cyc[] => {
    const idx = Math.floor((w - base) / unit);
    const arr: Cyc[] = [];
    for (let j = histN; j >= 0; j--) {
      const s = (idx - j) * unit + base;
      arr.push({ start: fromWall(s), end: fromWall(s + unit), qs: [0, 1, 2, 3].map((k) => ({ t1: fromWall(s + k * qLen), t2: fromWall(s + (k + 1) * qLen), k })) });
    }
    return arr;
  };
  const tdOf = (ww: number) => Math.floor((ww + 6 * H) / DAY); // trading day number (day starts 18:00 the evening before)
  const dow0 = (td: number) => (((td + 4) % 7) + 7) % 7; // 0 = Sunday
  const weekly = (): Cyc[] => {
    let td = tdOf(w);
    const d = dow0(td);
    // Friday / Saturday trading dates: the week is over, plan the next one
    const mon = td - ((d + 6) % 7);
    // Friday / Saturday: the Mon-Thu cycle is over — keep it and also plot the next week ahead
    const heads = d === 5 || d === 6 ? [mon, mon + 7] : [mon];
    const arr: Cyc[] = [];
    for (let j = histN; j >= 0; j--) {
      const m0 = heads[0] - j * 7;
      const s = m0 * DAY - 6 * H;
      arr.push({ start: fromWall(s), end: fromWall(s + 4 * DAY), qs: [0, 1, 2, 3].map((k) => ({ t1: fromWall(s + k * DAY), t2: fromWall(s + (k + 1) * DAY), k })) });
    }
    if (heads.length > 1) {
      const s = heads[1] * DAY - 6 * H;
      arr.push({ start: fromWall(s), end: fromWall(s + 4 * DAY), qs: [0, 1, 2, 3].map((k) => ({ t1: fromWall(s + k * DAY), t2: fromWall(s + (k + 1) * DAY), k })) });
    }
    td = 0;
    return arr;
  };
  const firstMonday = (y: number, m: number) => {
    const dn = Math.floor(Date.UTC(y, m, 1) / DAY);
    return dn + ((1 - dow0(dn) + 7) % 7);
  };
  const monthly = (): Cyc[] => {
    const nd = new Date(tdOf(w) * DAY);
    let y = nd.getUTCFullYear(), m = nd.getUTCMonth();
    const startOf = (yy: number, mm: number) => firstMonday(yy, mm) * DAY - 6 * H;
    if (w < startOf(y, m)) { m -= 1; if (m < 0) { m = 11; y -= 1; } }
    if (w >= startOf(y, m) + 28 * DAY) { m += 1; if (m > 11) { m = 0; y += 1; } }
    const arr: Cyc[] = [];
    for (let j = histN; j >= 0; j--) {
      let yy = y, mm = m - j;
      while (mm < 0) { mm += 12; yy -= 1; }
      const s = startOf(yy, mm);
      arr.push({ start: fromWall(s), end: fromWall(s + 28 * DAY), qs: [0, 1, 2, 3].map((k) => ({ t1: fromWall(s + k * 7 * DAY), t2: fromWall(s + (k + 1) * 7 * DAY), k })) });
    }
    return arr;
  };
  const yearly = (): Cyc[] => {
    const y = new Date(w).getUTCFullYear();
    const arr: Cyc[] = [];
    for (let j = Math.min(histN, 6); j >= 0; j--) {
      const yy = y - j;
      arr.push({ start: fromWall(Date.UTC(yy, 0, 1)), end: fromWall(Date.UTC(yy + 1, 0, 1)), qs: [0, 1, 2, 3].map((k) => ({ t1: fromWall(Date.UTC(yy, k * 3, 1)), t2: fromWall(Date.UTC(yy, k * 3 + 3, 1)), k })) });
    }
    return arr;
  };
  const build: Record<(typeof NAMES)[number], { cycles: () => Cyc[]; qMs: number }> = {
    Yearly: { cycles: yearly, qMs: 91 * DAY },
    Monthly: { cycles: monthly, qMs: 7 * DAY },
    Weekly: { cycles: weekly, qMs: DAY },
    Daily: { cycles: () => fixed(DAY, 6 * H, 18 * H), qMs: 6 * H },
    "90 Min": { cycles: () => fixed(6 * H, 90 * 60000, 0), qMs: 90 * 60000 },
    Micro: { cycles: () => fixed(90 * 60000, 22.5 * 60000, 0), qMs: 22.5 * 60000 },
  };

  const rowsOn = NAMES.filter((n) => o[`on_${n}`] && build[n].qMs >= tfMs * 1.5);
  const rowH = o.size === "Small" ? 13 : o.size === "Large" ? 22 : 17;
  const gap = 2;
  const place = String(o.place);
  const pl: FRow["place"] = place === "Top pane" ? "top" : place === "On price — above" ? "above" : place === "On price — below" ? "below" : "bottom";
  const priceSide = pl === "above" || pl === "below";
  const px = rowsOn.length * (rowH + gap) + 10;
  out.reserve = { top: pl === "top" || pl === "above" ? px : 0, bottom: pl === "bottom" || pl === "below" ? px : 0 };
  const colors = [o.colA, o.colM, o.colD, o.colX];
  const letters = ["A", "M", "D", "X"];

  rowsOn.forEach((name, ri) => {
    // edge rows: longest cycle sits at the edge (index 0); price rows: shortest cycle is nearest the candles (index 0)
    const index = priceSide ? rowsOn.length - 1 - ri : ri;
    const row: FRow = { place: pl, index, h: rowH };
    const shift = o[`x_${name}`] ? 3 : 0; // X A M D
    const cycles = build[name].cycles();
    const cur = cycles[cycles.length - 1];
    for (const c of cycles) {
      for (const q of c.qs) {
        if (!o.forward && q.t1 > nowT) continue;
        const ph = (q.k + shift) % 4;
        const active = nowT >= q.t1 && nowT < q.t2;
        const isTrue = o.trueOpen && ph === 1;
        out.boxes.push({
          t1: q.t1, t2: o.forward ? q.t2 : Math.min(q.t2, nowT + tfMs), hi: 0, lo: 0, row,
          fill: rgba(colors[ph], active ? Math.max(0, o.fillTr - 25) : o.fillTr),
          border: active ? rgba(o.border, Math.max(0, o.borderTr - 55)) : rgba(o.border, o.borderTr),
          borderWidth: active ? 1.6 : 1,
          text: isTrue ? `${letters[ph]} · TO` : letters[ph],
          textColor: o.textCol,
        });
      }
    }
    if (o.trueOpenLine && cur) {
      const q = cur.qs[(1 - shift + 4) % 4];
      if (q && q.t1 <= nowT) {
        const bar = cs.find((b) => b.t >= q.t1);
        if (bar) out.lines.push({ t1: bar.t, p1: bar.o, t2: nowT, p2: bar.o, color: colors[1], width: 1, dash: "dashed" });
      }
    }
    if (o.showLabels) {
      out.labels.push({ t: 0, p: 0, text: name, color: o.textCol, pos: "right", size: 10, row, sx: 6 } as FLabel);
    }
  });
  return out;
}

export const qtAceScript: ScriptDef = {
  name: "Quarterly Theory by Ace",
  desc: "Daye's quarterly cycles as A · M · D · X rows: Yearly → Micro, forward plotted, True Open marked",
  schema,
  run,
};
void ({} as FBox);
