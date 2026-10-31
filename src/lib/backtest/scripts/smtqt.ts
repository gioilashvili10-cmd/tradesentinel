import type { Bar } from "../core";
import { type Field, type FCell, type FLabel, type FLine, type Figures, type Opts, type RunCtx, type ScriptDef, emptyFigures, mkTz } from "./types";

/* Port of "SMT Quarterly Theory (Daye)" to the backtest chart. */

const NC = 7, D = 3, P = 200, KS = 5, MAXSEP = 60;
const CYC = ["Nano", "Micro", "90M", "DC", "WC", "MC", "YC"];
const CYC_LEN = [337.5, 1350, 5400, 21600, 86400, 604800, 7776000];
const CYC_TOL = [675, 2700, 10800, 43200, 345600, 1814400, 15552000];
const STY = ["Dotted", "Dashed", "Solid"];
const ASSETS: [string, string, string][] = [["A", "MES=F", "#f23645"], ["B", "MYM=F", "#f23645"], ["C", "M2K=F", "#f23645"]];

const schema: Field[] = [
  ...ASSETS.flatMap<Field>(([id, sym], i) => [
    { k: `on${id}`, label: `Asset ${i + 1} — enabled`, type: "bool", def: true, group: `Asset ${i + 1}` },
    { k: `sym${id}`, label: "Instrument", type: "symbol", def: sym, group: `Asset ${i + 1}`, hint: "Load it together with your chart instrument on the setup screen (extra instruments)." },
    { k: `bear${id}`, label: "Bearish line colour", type: "color", def: "#f23645", group: `Asset ${i + 1}` },
    { k: `bull${id}`, label: "Bullish line colour", type: "color", def: "#089981", group: `Asset ${i + 1}` },
    { k: `stl${id}`, label: "Line style", type: "select", def: "Dotted", options: STY, group: `Asset ${i + 1}` },
    { k: `wdt${id}`, label: "Line width", type: "int", def: 1, min: 1, max: 8, group: `Asset ${i + 1}` },
  ]),
  { k: "useNano", label: "Nano — 5.625 min quarters (chart 1m or lower)", type: "bool", def: true, group: "Cycles" },
  { k: "useMicro", label: "Micro — 22.5 min quarters (chart 5m or lower)", type: "bool", def: true, group: "Cycles" },
  { k: "use90", label: "90M — 90 min quarters", type: "bool", def: true, group: "Cycles" },
  { k: "useDC", label: "DC — 6 h quarters: Asia / London / NY AM / NY PM", type: "bool", def: true, group: "Cycles" },
  { k: "useWC", label: "WC — day quarters Mon / Tue / Wed / Thu", type: "bool", def: true, group: "Cycles" },
  { k: "useFri", label: "WC — Friday is a quarter too", type: "bool", def: true, group: "Cycles" },
  { k: "useMC", label: "MC — week quarters (1st–4th Monday)", type: "bool", def: false, group: "Cycles" },
  { k: "useYC", label: "YC — 3 month quarters", type: "bool", def: false, group: "Cycles" },
  { k: "wStep", label: "Line width + per higher cycle", type: "int", def: 0, min: 0, max: 3, group: "Cycles" },
  { k: "wSS", label: "Line width + for SSMT", type: "int", def: 0, min: 0, max: 3, group: "Cycles" },
  { k: "wStrong", label: "Line width + for strongest SSMT (Q4→Q1)", type: "int", def: 0, min: 0, max: 3, group: "Cycles" },

  { k: "modeIn", label: "Signal timing", type: "select", def: "Instant (every tick)", options: ["Instant (every tick)", "On bar close"], group: "Detection" },
  { k: "showRev", label: "Also flag when the OTHER market sweeps and this chart does not", type: "bool", def: true, group: "Detection" },
  { k: "rmFail", label: "Delete FAILED SMT (the lagging market also swept)", type: "bool", def: true, group: "Detection" },
  { k: "followEnd", label: "Line end follows the newest extreme while valid", type: "bool", def: true, group: "Detection" },
  { k: "depthIn", label: "Compare with the previous N quarters", type: "int", def: 3, min: 1, max: 3, group: "Detection" },
  { k: "nearestOnly", label: "Only the nearest previous quarter that diverges", type: "bool", def: false, group: "Detection" },
  { k: "deadRule", label: "Skip older levels already taken out by a nearer quarter", type: "bool", def: true, group: "Detection" },
  { k: "showSS", label: "Show SSMT (sequential Q1→Q2, Q2→Q3, Q3→Q4, Q4→Q1)", type: "bool", def: true, group: "Detection" },
  { k: "showPlain", label: "Show ordinary SMT (any other pair of quarters)", type: "bool", def: true, group: "Detection" },
  { k: "strongOnly", label: "Only the strongest SSMT (Q4→Q1)", type: "bool", def: false, group: "Detection" },
  { k: "plainCyc", label: "Ordinary SMT label also shows the cycle", type: "bool", def: false, group: "Detection" },
  { k: "failForever", label: "Check for failure until the level is taken", type: "bool", def: true, group: "Detection" },
  { k: "monQ", label: "…or stop checking after N more quarters", type: "int", def: 2, min: 0, max: 6, group: "Detection" },
  { k: "capPer", label: "Keep at most N latest SMT per cycle (0 = no limit)", type: "int", def: 6, min: 0, max: 40, group: "Detection" },
  { k: "rangeMode", label: "Show SMT", type: "select", def: "Last N candles", options: ["Last N candles", "All loaded data"], group: "Detection" },
  { k: "lastBars", label: "Last N candles", type: "int", def: 1000, min: 1, max: 20000, group: "Detection" },

  { k: "useSw", label: "Also show ordinary swing SMT (not tied to quarters)", type: "bool", def: true, group: "Swing SMT" },
  { k: "swL", label: "Swing: candles on the left", type: "int", def: 4, min: 1, max: 20, group: "Swing SMT" },
  { k: "swR", label: "Swing: candles on the right", type: "int", def: 4, min: 1, max: 20, group: "Swing SMT" },
  { k: "swK", label: "Recent swings checked per side", type: "int", def: 2, min: 1, max: 5, group: "Swing SMT" },
  { k: "swAge", label: "Max swing age (candles)", type: "int", def: 150, min: 10, max: 5000, group: "Swing SMT" },
  { k: "swPad", label: "Other markets: extra candles to the left", type: "int", def: 2, min: 0, max: 10, group: "Swing SMT" },
  { k: "capSw", label: "Keep at most N latest swing SMT", type: "int", def: 6, min: 0, max: 40, group: "Swing SMT" },

  { k: "showLine", label: "Show lines", type: "bool", def: true, group: "Display" },
  { k: "showLbl", label: "Show labels", type: "bool", def: true, group: "Display" },
  { k: "mergeLbl", label: "Merge labels that are close together", type: "bool", def: true, group: "Display" },
  { k: "mergeBars", label: "Merge labels closer than N candles", type: "int", def: 5, min: 0, max: 50, group: "Display" },
  { k: "lblSize", label: "Label size (px)", type: "int", def: 11, min: 8, max: 20, group: "Display" },
  { k: "lblBear", label: "Bearish label colour", type: "color", def: "#f23645", group: "Display" },
  { k: "lblBull", label: "Bullish label colour", type: "color", def: "#089981", group: "Display" },
  { k: "showSepDC", label: "Draw quarter start lines: DC", type: "bool", def: false, group: "Display" },
  { k: "showSep90", label: "Draw quarter start lines: 90M", type: "bool", def: false, group: "Display" },
  { k: "showTbl", label: "Show info table", type: "bool", def: true, group: "Display" },
];

const styleOf = (s: string): FLine["dash"] => (s === "Solid" ? "solid" : s === "Dashed" ? "dashed" : "dotted");
const shortName = (sym: string) => sym.replace(/=F$/, "1!");
const fqn = (c: number, q: number) => (c === 3 ? ["", "Asia", "London", "NY AM", "NY PM"][q] : c === 4 ? ["", "Mon", "Tue", "Wed", "Thu", "Fri"][q] : c === 5 ? `W${q}` : `Q${q}`);
const nz = (x: number) => (Number.isFinite(x) ? x : 0);

interface Ln { t1: number; p1: number; t2: number; p2: number; col: string; sty: FLine["dash"]; w: number }

function run(ctx: RunCtx, o: Opts): Figures {
  const out = emptyFigures();
  const all = ctx.candles;
  const nAll = all.length;
  if (nAll < 10) return out;
  const tz = mkTz("America/New_York");
  const tfS = ctx.tfMin * 60;
  const s0 = o.rangeMode === "All loaded data" ? Math.max(0, nAll - 30000) : Math.max(0, nAll - o.lastBars - 2500);
  const cs: Bar[] = s0 ? all.slice(s0) : all;
  const n = cs.length;
  const lastAbs = nAll - 1;

  /* ---- companions */
  const syms = [o.symA, o.symB, o.symC] as string[];
  const ons = [o.onA, o.onB, o.onC] as boolean[];
  const maps = syms.map((s) => {
    const c = s === ctx.symbol ? null : ctx.getCandles(s);
    return c ? new Map(c.map((b) => [b.t, b] as const)) : null;
  });
  const selfX = syms.map((s) => s === ctx.symbol);
  const onArr = [0, 1, 2].map((a) => ons[a] && !selfX[a]);
  const nameArr = syms.map(shortName);
  const bearArr = [o.bearA, o.bearB, o.bearC], bullArr = [o.bullA, o.bullB, o.bullC];
  const stlArr = [o.stlA, o.stlB, o.stlC].map(styleOf), wdtArr = [o.wdtA, o.wdtB, o.wdtC] as number[];
  const effN = onArr.filter(Boolean).length;
  const H: number[][] = [[], [], [], []], L: number[][] = [[], [], [], []];
  for (let i = 0; i < n; i++) {
    H[0].push(cs[i].h); L[0].push(cs[i].l);
    for (let a = 0; a < 3; a++) {
      const b = maps[a]?.get(cs[i].t);
      H[a + 1].push(b ? b.h : NaN);
      L[a + 1].push(b ? b.l : NaN);
    }
  }
  const fNames = (mk: number) => {
    let s = "";
    if (effN > 1) {
      for (let a = 0; a < 3; a++) if (Math.floor(mk / (1 << a)) % 2 === 1) s += (s ? ", " : "") + nameArr[a];
      if (s) s = " · " + s;
    }
    return s;
  };

  const cycOn = [o.useNano && tfS * 2 <= 337.5, o.useMicro && tfS * 2 <= 1350, o.use90 && tfS * 2 <= 5400, o.useDC && tfS * 2 <= 21600, o.useWC && tfS * 2 <= 86400, o.useMC && tfS * 2 <= 604800, o.useYC && tfS * 2 <= 7776000];

  /* ---- state */
  const qKey = new Array<number>(NC).fill(-1), qCur = new Array<number>(NC).fill(0), vCnt = new Array<number>(NC).fill(0), hCnt = new Array<number>(NC).fill(0);
  const curAdj = new Array<boolean>(NC).fill(false), lastAct = new Array<number>(NC).fill(0), qStartT = new Array<number>(NC).fill(0);
  const cHi = new Array<number>(NC * 4).fill(NaN), cLo = new Array<number>(NC * 4).fill(NaN), cHt = new Array<number>(NC * 4).fill(0), cLt = new Array<number>(NC * 4).fill(0);
  const pHi = new Array<number>(NC * D * 4).fill(NaN), pLo = new Array<number>(NC * D * 4).fill(NaN), pHt = new Array<number>(NC * D * 4).fill(0), pLt = new Array<number>(NC * D * 4).fill(0);
  const pQn = new Array<number>(NC * D).fill(0);
  const stS = new Array<number>(NC * D * 6).fill(0);
  const rAct = new Array<number>(P).fill(0), rSeq = new Array<number>(P).fill(0), rCyc = new Array<number>(P).fill(0), rSd = new Array<number>(P).fill(0), rAst = new Array<number>(P).fill(0), rPri = new Array<number>(P).fill(0);
  const rTag = new Array<string>(P).fill("");
  const rLvC = new Array<number>(P).fill(NaN), rLvA = new Array<number>(P).fill(NaN), rExC = new Array<number>(P).fill(NaN), rExA = new Array<number>(P).fill(NaN);
  const rQK = new Array<number>(P).fill(0), rExpT = new Array<number>(P).fill(0), rEndT = new Array<number>(P).fill(0), rEndP = new Array<number>(P).fill(NaN), rSi = new Array<number>(P).fill(-1);
  const rLn: (Ln | null)[] = new Array(P).fill(null);
  let seqNo = 0;
  const sepLn: number[] = [];
  const cycLines = (c: number) => { let k = 0; for (let r = 0; r < P; r++) if (rCyc[r] === c && (rAct[r] === 1 || rAct[r] === 2)) k++; return k; };
  void cycLines;
  const wT = new Array<number>(2 * KS).fill(0), wI = new Array<number>(2 * KS).fill(0), wP = new Array<number>(2 * KS).fill(NaN), wEC = new Array<number>(2 * KS).fill(NaN), wECT = new Array<number>(2 * KS).fill(0);
  const wLv = new Array<number>(2 * KS * 3).fill(NaN), wEA = new Array<number>(2 * KS * 3).fill(NaN), wDn = new Array<number>(2 * KS * 3).fill(1);
  const wCnt = [0, 0];

  const chartMs = tfS * 1000;
  const swWin = o.swL + o.swR + 1 + o.swPad;
  const hiAt = (arr: number[], i: number, len: number) => { let m = NaN; for (let j = Math.max(0, i - len + 1); j <= i; j++) if (Number.isFinite(arr[j]) && (!Number.isFinite(m) || arr[j] > m)) m = arr[j]; return m; };
  const loAt = (arr: number[], i: number, len: number) => { let m = NaN; for (let j = Math.max(0, i - len + 1); j <= i; j++) if (Number.isFinite(arr[j]) && (!Number.isFinite(m) || arr[j] < m)) m = arr[j]; return m; };
  const pivHigh = (i: number) => {
    const c = i - o.swR;
    if (c - o.swL < 0) return NaN;
    const v = H[0][c];
    for (let j = c - o.swL; j < c; j++) if (H[0][j] > v) return NaN;
    for (let j = c + 1; j <= i; j++) if (H[0][j] >= v) return NaN;
    return v;
  };
  const pivLow = (i: number) => {
    const c = i - o.swR;
    if (c - o.swL < 0) return NaN;
    const v = L[0][c];
    for (let j = c - o.swL; j < c; j++) if (L[0][j] < v) return NaN;
    for (let j = c + 1; j <= i; j++) if (L[0][j] <= v) return NaN;
    return v;
  };

  const freeSlot = () => {
    let r = -1;
    for (let q = 0; q < P; q++) if (r < 0 && (rAct[q] === 0 || rAct[q] === 3)) r = q;
    if (r < 0) {
      let oldS = 2e9;
      for (let q = 0; q < P; q++) if (rSeq[q] < oldS) { oldS = rSeq[q]; r = q; }
      rLn[r] = null;
    }
    return r;
  };
  const capCycle = (cyc: number, cap: number) => {
    if (cap <= 0) return;
    let cnt = 0, oldest = -1, oldS = 2e9;
    for (let r = 0; r < P; r++) {
      const st = rAct[r];
      if (rCyc[r] === cyc && (st === 1 || st === 2)) { cnt++; if (rSeq[r] < oldS) { oldS = rSeq[r]; oldest = r; } }
    }
    if (cnt > cap && oldest >= 0) { rLn[oldest] = null; rAct[oldest] = 3; }
  };

  for (let i = 0; i < n; i++) {
    const b = cs[i];
    const time = b.t;
    const isLive = o.modeIn === "Instant (every tick)" || i < n - 1;
    const inWin = o.rangeMode === "All loaded data" || s0 + i > lastAbs - o.lastBars;
    const high = b.h, low = b.l;

    /* cycle position of this candle */
    const f = tz.f(time);
    const s18 = (f.h * 3600 + f.mi * 60 + f.s - 64800 + 86400) % 86400;
    const dsh = time + 21600000;
    const fd = tz.f(dsh);
    const dw = fd.dow;
    const wcQ = dw >= 2 && dw <= 5 ? dw - 1 : dw === 6 && o.useFri ? 5 : 0;
    const wcK = fd.y * 10000 + fd.mo * 100 + fd.d;
    const dsm = (dw + 5) % 7;
    const noonT = dsh - (fd.h * 3600 + fd.mi * 60 + fd.s) * 1000 + 43200000;
    const monT = noonT - dsm * 86400000;
    const fm = tz.f(monT);
    const mcW = Math.floor((fm.d - 1) / 7) + 1;
    const mcQ = mcW <= 4 ? mcW : 0;
    const mcK = fm.y * 1000 + fm.mo * 10 + mcW;
    const ycQ = Math.floor((f.mo - 1) / 3) + 1;
    const ycK = f.y * 10 + ycQ;
    const keyArr = [wcK * 1000 + Math.floor(s18 / 337.5), wcK * 1000 + Math.floor(s18 / 1350), wcK * 1000 + Math.floor(s18 / 5400), wcK * 1000 + Math.floor(s18 / 21600), wcK, mcK, ycK];
    const qnArr = [Math.floor((s18 % 1350) / 337.5) + 1, Math.floor((s18 % 5400) / 1350) + 1, Math.floor((s18 % 21600) / 5400) + 1, Math.floor(s18 / 21600) + 1, wcQ, mcQ, ycQ];

    /* A) quarter roll-over + running high / low */
    for (let c = 0; c < NC; c++) {
      if (!cycOn[c]) continue;
      const key = keyArr[c], qn = qnArr[c];
      if (key !== qKey[c]) {
        if (qCur[c] > 0 && qKey[c] !== -1) {
          for (let k = D - 1; k >= 1; k--) {
            for (let q = 0; q < 4; q++) {
              const ds = (c * D + k) * 4 + q, sr = (c * D + k - 1) * 4 + q;
              pHi[ds] = pHi[sr]; pLo[ds] = pLo[sr]; pHt[ds] = pHt[sr]; pLt[ds] = pLt[sr];
            }
            pQn[c * D + k] = pQn[c * D + k - 1];
          }
          for (let q = 0; q < 4; q++) {
            const ds = c * D * 4 + q, ix = c * 4 + q;
            pHi[ds] = cHi[ix]; pLo[ds] = cLo[ix]; pHt[ds] = cHt[ix]; pLt[ds] = cLt[ix];
          }
          pQn[c * D] = qCur[c];
          hCnt[c] = curAdj[c] ? Math.min(hCnt[c] + 1, D) : 1;
        }
        if (qn > 0) {
          const adjNew = lastAct[c] > 0 && time - lastAct[c] <= CYC_TOL[c] * 1000;
          curAdj[c] = adjNew;
          vCnt[c] = adjNew ? hCnt[c] : 0;
        } else { curAdj[c] = false; vCnt[c] = 0; }
        qKey[c] = key; qCur[c] = qn; qStartT[c] = time;
        for (let q = 0; q < 4; q++) { const ix = c * 4 + q; cHi[ix] = H[q][i]; cLo[ix] = L[q][i]; cHt[ix] = time; cLt[ix] = time; }
        for (let q = 0; q < D * 6; q++) stS[c * D * 6 + q] = 0;
        if (((c === 3 && o.showSepDC) || (c === 2 && o.showSep90)) && inWin) { sepLn.push(time); if (sepLn.length > MAXSEP) sepLn.shift(); }
      } else if (qn > 0) {
        for (let q = 0; q < 4; q++) {
          const ix = c * 4 + q, hv = H[q][i], lv = L[q][i];
          if (Number.isFinite(hv) && (!Number.isFinite(cHi[ix]) || hv > cHi[ix])) { cHi[ix] = hv; cHt[ix] = time; }
          if (Number.isFinite(lv) && (!Number.isFinite(cLo[ix]) || lv < cLo[ix])) { cLo[ix] = lv; cLt[ix] = time; }
        }
      }
      if (qn > 0) lastAct[c] = time;
    }

    /* B) new SMT between the current quarter and a previous quarter */
    if (isLive && inWin) {
      for (let c = 0; c < NC; c++) {
        const dmax = Math.min(vCnt[c], o.depthIn);
        if (!(cycOn[c] && qCur[c] > 0 && dmax > 0)) continue;
        const lw = o.wStep * (c <= 1 ? 0 : c - 1);
        const nf = new Array<boolean>(6).fill(false);
        for (let s = 0; s < 2; s++) {
          const cCh = s === 0 ? cHi[c * 4] : cLo[c * 4], cChT = s === 0 ? cHt[c * 4] : cLt[c * 4];
          for (let k = 0; k < dmax; k++) {
            const pb = (c * D + k) * 4;
            const pCh = s === 0 ? pHi[pb] : pLo[pb];
            const pChT = s === 0 ? pHt[pb] : pLt[pb];
            const sweptC = s === 0 ? cCh > pCh : cCh < pCh;
            const pq = pQn[c * D + k];
            const isSS = k === 0;
            const strong = isSS && pq === (c === 4 && o.useFri ? 5 : 4) && qCur[c] === 1;
            const allowK = (isSS ? o.showSS : o.showPlain) && (!o.strongOnly || strong);
            const tagK = isSS ? `${CYC[c]} SSMT ${fqn(c, pq)}→${fqn(c, qCur[c])}${strong ? " ★" : ""}` : o.plainCyc ? `${CYC[c]} SMT` : "SMT";
            const lwK = lw + (isSS ? o.wSS : 0) + (strong ? o.wStrong : 0);
            let deadC = false;
            if (o.deadRule && k >= 1) for (let k2 = 0; k2 < k; k2++) { const b2 = (c * D + k2) * 4; const e2 = s === 0 ? pHi[b2] : pLo[b2]; if (s === 0 ? e2 > pCh : e2 < pCh) deadC = true; }
            for (let a = 1; a <= 3; a++) {
              const ix = pb + a;
              const pXa = s === 0 ? pHi[ix] : pLo[ix];
              const cXa = s === 0 ? cHi[c * 4 + a] : cLo[c * 4 + a];
              const sweptA = s === 0 ? cXa > pXa : cXa < pXa;
              const si = ((c * D + k) * 2 + s) * 3 + (a - 1);
              const nfi = s * 3 + (a - 1);
              let deadA = false;
              if (o.deadRule && k >= 1) for (let k2 = 0; k2 < k; k2++) { const e2 = s === 0 ? pHi[(c * D + k2) * 4 + a] : pLo[(c * D + k2) * 4 + a]; if (s === 0 ? e2 > pXa : e2 < pXa) deadA = true; }
              if (stS[si] === 0) {
                if (allowK && onArr[a - 1] && Number.isFinite(pXa) && Number.isFinite(cXa) && !(deadC || deadA) && !(o.nearestOnly && !isSS && nf[nfi])) {
                  const typ = sweptC && !sweptA ? 1 : o.showRev && sweptA && !sweptC ? 2 : 0;
                  if (typ > 0) {
                    stS[si] = 1;
                    const r = freeSlot();
                    seqNo += 1;
                    rAct[r] = 1; rSeq[r] = seqNo; rCyc[r] = c; rSd[r] = s; rAst[r] = a; rPri[r] = c * 4 + (strong ? 3 : isSS ? 2 : 1); rTag[r] = tagK;
                    rLvC[r] = pCh; rLvA[r] = pXa; rExC[r] = cCh; rExA[r] = cXa; rQK[r] = qKey[c];
                    rExpT[r] = o.failForever ? 4e15 : qStartT[c] + CYC_LEN[c] * 1000 * (o.monQ + 1);
                    rEndT[r] = cChT; rEndP[r] = cCh; rSi[r] = si;
                    rLn[r] = o.showLine ? { t1: pChT, p1: pCh, t2: cChT, p2: cCh, col: s === 0 ? bearArr[a - 1] : bullArr[a - 1], sty: stlArr[a - 1], w: wdtArr[a - 1] + lwK } : null;
                    capCycle(c, o.capPer);
                  }
                }
              }
              if (stS[si] === 1) nf[nfi] = true;
            }
          }
        }
      }
    }

    /* E) swing SMT */
    if (o.useSw) {
      const eHv = hiAt(H[0], i, o.swR), eLv = loAt(L[0], i, o.swR);
      let eHidx = i, eLidx = i;
      for (let j = Math.max(0, i - o.swR + 1); j <= i; j++) { if (H[0][j] >= H[0][eHidx]) eHidx = j; if (L[0][j] <= L[0][eLidx]) eLidx = j; }
      for (let s = 0; s < 2; s++) {
        const bs = s * KS;
        let cnt = wCnt[s];
        for (let j = 0; j < cnt; j++) {
          const p = bs + j;
          if (s === 0 ? high > wEC[p] : low < wEC[p]) { wEC[p] = s === 0 ? high : low; wECT[p] = time; }
          for (let a = 0; a < 3; a++) {
            const xv = s === 0 ? H[a + 1][i] : L[a + 1][i];
            const ix = p * 3 + a, xe = wEA[ix];
            if (Number.isFinite(xv) && (!Number.isFinite(xe) || (s === 0 ? xv > xe : xv < xe))) wEA[ix] = xv;
          }
        }
        const newP = s === 0 ? pivHigh(i) : pivLow(i);
        if (Number.isFinite(newP)) {
          const tp = Math.min(cnt, o.swK - 1);
          for (let j = tp; j >= 1; j--) {
            const qd = bs + j, qs = bs + j - 1;
            wT[qd] = wT[qs]; wI[qd] = wI[qs]; wP[qd] = wP[qs]; wEC[qd] = wEC[qs]; wECT[qd] = wECT[qs];
            for (let a = 0; a < 3; a++) { wLv[qd * 3 + a] = wLv[qs * 3 + a]; wEA[qd * 3 + a] = wEA[qs * 3 + a]; wDn[qd * 3 + a] = wDn[qs * 3 + a]; }
          }
          wT[bs] = cs[i - o.swR].t; wI[bs] = s0 + i - o.swR; wP[bs] = newP;
          wEC[bs] = s === 0 ? eHv : eLv;
          wECT[bs] = cs[s === 0 ? eHidx : eLidx].t;
          for (let a = 0; a < 3; a++) {
            const lvN = s === 0 ? hiAt(H[a + 1], i, swWin) : loAt(L[a + 1], i, swWin);
            wLv[bs * 3 + a] = lvN; wEA[bs * 3 + a] = lvN;
            wDn[bs * 3 + a] = !Number.isFinite(lvN) || !onArr[a] ? 1 : 0;
          }
          cnt = Math.min(cnt + 1, o.swK);
          wCnt[s] = cnt;
        }
        if (cnt > 0 && isLive && inWin) {
          for (let j = 0; j < cnt; j++) {
            const p = bs + j;
            if (s0 + i - wI[p] > o.swAge) continue;
            const pP = wP[p], cC = wEC[p];
            const sweptC = s === 0 ? cC > pP : cC < pP;
            for (let a = 0; a < 3; a++) {
              const ix = p * 3 + a;
              if (wDn[ix] !== 0) continue;
              const lvA = wLv[ix], eA = wEA[ix];
              const sweptA = s === 0 ? eA > lvA : eA < lvA;
              const typ = sweptC && !sweptA ? 1 : o.showRev && sweptA && !sweptC ? 2 : 0;
              if (typ > 0) {
                wDn[ix] = 2;
                const rr = freeSlot();
                seqNo += 1;
                rAct[rr] = 1; rSeq[rr] = seqNo; rCyc[rr] = NC; rSd[rr] = s; rAst[rr] = a + 1; rPri[rr] = 0; rTag[rr] = "SMT";
                rLvC[rr] = pP; rLvA[rr] = lvA; rExC[rr] = cC; rExA[rr] = eA; rQK[rr] = wT[p];
                rExpT[rr] = o.failForever ? 4e15 : time + o.swAge * chartMs;
                rEndT[rr] = wECT[p]; rEndP[rr] = cC; rSi[rr] = -1;
                rLn[rr] = o.showLine ? { t1: wT[p], p1: pP, t2: wECT[p], p2: cC, col: s === 0 ? bearArr[a] : bullArr[a], sty: stlArr[a], w: wdtArr[a] } : null;
                capCycle(NC, o.capSw);
              } else if (sweptC && sweptA) wDn[ix] = 1;
            }
          }
        }
      }
    }

    /* C) keep checking every drawn SMT: failed -> deleted */
    if (isLive) {
      for (let r = 0; r < P; r++) {
        if (rAct[r] !== 1) continue;
        const c = rCyc[r], s = rSd[r], a = rAst[r];
        const hvC = s === 0 ? high : low;
        const hvA = s === 0 ? H[a][i] : L[a][i];
        if (s === 0) {
          if (hvC > rExC[r]) rExC[r] = hvC;
          if (Number.isFinite(hvA) && (!Number.isFinite(rExA[r]) || hvA > rExA[r])) rExA[r] = hvA;
        } else {
          if (hvC < rExC[r]) rExC[r] = hvC;
          if (Number.isFinite(hvA) && (!Number.isFinite(rExA[r]) || hvA < rExA[r])) rExA[r] = hvA;
        }
        const exC = rExC[r], exA = rExA[r], lvC = rLvC[r], lvA = rLvA[r];
        const sweptC = s === 0 ? exC > lvC : exC < lvC;
        const sweptA = s === 0 ? exA > lvA : exA < lvA;
        const isSw = c === NC;
        const sameQ = !isSw && qKey[c] === rQK[r];
        if (sweptC && sweptA) {
          if (sameQ && rSi[r] >= 0) stS[rSi[r]] = 2;
          if (o.rmFail) { rLn[r] = null; rAct[r] = 3; } else rAct[r] = 2;
        } else {
          if (isSw || o.followEnd) {
            if (s === 0 ? high > rEndP[r] : low < rEndP[r]) {
              rEndP[r] = s === 0 ? high : low; rEndT[r] = time;
              const ln = rLn[r];
              if (ln) { ln.t2 = time; ln.p2 = s === 0 ? high : low; }
            }
          }
          if (sameQ) {
            const cChN = s === 0 ? cHi[c * 4] : cLo[c * 4], cChNT = s === 0 ? cHt[c * 4] : cLt[c * 4];
            const ln = rLn[r];
            if (ln) { ln.t2 = cChNT; ln.p2 = cChN; }
            rEndT[r] = cChNT; rEndP[r] = cChN;
          }
          if (time > rExpT[r]) rAct[r] = 2;
        }
      }
    }
  }

  /* lines */
  for (const ln of rLn) if (ln) out.lines.push({ t1: ln.t1, p1: ln.p1, t2: ln.t2, p2: ln.p2, color: ln.col, width: ln.w, dash: ln.sty });
  for (const t of sepLn) out.lines.push({ t1: t, p1: 0, t2: t, p2: 0, color: "rgba(150,150,150,0.45)", width: 1, dash: "dotted", vertical: true });

  /* D) labels: nearby SMT merged into one label */
  if (o.showLbl) {
    const gS: number[] = [], gT0: number[] = [], gAT: number[] = [], gAP: number[] = [];
    const lG: number[] = [], lTag: string[] = [], lMk: number[] = [];
    for (let pr = 27; pr >= 0; pr--) {
      for (let r = 0; r < P; r++) {
        const st = rAct[r];
        if (!((st === 1 || st === 2) && rPri[r] === pr)) continue;
        const s = rSd[r], t = rEndT[r], p = rEndP[r];
        let g = -1;
        if (o.mergeLbl) for (let g2 = 0; g2 < gS.length; g2++) if (g < 0 && gS[g2] === s && Math.abs(gT0[g2] - t) <= o.mergeBars * chartMs) g = g2;
        if (g < 0) { g = gS.length; gS.push(s); gT0.push(t); gAT.push(t); gAP.push(p); }
        else if (s === 0 ? p > gAP[g] : p < gAP[g]) { gAT[g] = t; gAP[g] = p; }
        const tag = rTag[r], bv = 1 << (rAst[r] - 1);
        let l = -1;
        for (let l2 = 0; l2 < lG.length; l2++) if (l < 0 && lG[l2] === g && lTag[l2] === tag) l = l2;
        if (l < 0) { l = lG.length; lG.push(g); lTag.push(tag); lMk.push(0); }
        if (Math.floor(lMk[l] / bv) % 2 === 0) lMk[l] += bv;
      }
    }
    for (let g = 0; g < gS.length; g++) {
      const lines: string[] = [];
      for (let l = 0; l < lG.length; l++) if (lG[l] === g) lines.push(lTag[l] + fNames(lMk[l]));
      const bear = gS[g] === 0;
      const txt = bear ? [...lines, "▼"].join("\n") : ["▲", ...lines].join("\n");
      out.labels.push({ t: gAT[g], p: gAP[g], text: txt, color: bear ? o.lblBear : o.lblBull, pos: bear ? "up" : "down", size: o.lblSize } as FLabel);
    }
  }

  /* info table */
  if (o.showTbl) {
    const last = cs.length - 1, f = tz.f(cs[last].t);
    const s18 = (f.h * 3600 + f.mi * 60 + f.s - 64800 + 86400) % 86400;
    const dsh = cs[last].t + 21600000, fd = tz.f(dsh), dw = fd.dow;
    const qNow = [Math.floor((s18 % 1350) / 337.5) + 1, Math.floor((s18 % 5400) / 1350) + 1, Math.floor((s18 % 21600) / 5400) + 1, Math.floor(s18 / 21600) + 1, dw >= 2 && dw <= 5 ? dw - 1 : dw === 6 && o.useFri ? 5 : 0, qCur[5], qCur[6]];
    const W = "#e6e6e6", G = "#8a8f98";
    const rows: FCell[][] = [[{ text: "NY time", color: W }, { text: `${["", "Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][f.dow]} ${String(f.h).padStart(2, "0")}:${String(f.mi).padStart(2, "0")}`, color: W }, { text: "prev Q", color: G }]];
    for (let c = 0; c < NC; c++) {
      const on = cycOn[c], q = qNow[c];
      rows.push([{ text: CYC[c], color: W }, { text: on ? (q > 0 ? `Q${q} ${fqn(c, q)}` : "not a quarter") : "off (chart TF / switch)", color: on && q > 0 ? "#00e676" : G }, { text: on ? String(vCnt[c]) : "-", color: G }]);
    }
    const cntA = [0, 0, 0, 0];
    let cntSw = 0;
    for (let r = 0; r < P; r++) if (rAct[r] === 1 || rAct[r] === 2) { cntA[rAst[r]]++; if (rCyc[r] === NC) cntSw++; }
    for (let a = 0; a < 3; a++) {
      const en = ons[a], slf = selfX[a], hasD = Number.isFinite(H[a + 1][last]);
      rows.push([{ text: nameArr[a], color: W }, { text: !en ? "off" : slf ? "= chart (skipped)" : hasD ? "data ok" : "NO DATA", color: !en || slf ? G : hasD ? "#00e676" : "#f23645" }, { text: String(cntA[a + 1]), color: G }]);
    }
    rows.push([{ text: "SMT now", color: W }, { text: String(cntA[1] + cntA[2] + cntA[3]), color: W }, { text: "", color: G }]);
    rows.push([{ text: "Swing SMT", color: W }, { text: o.useSw ? `${cntSw} now` : "off", color: W }, { text: "", color: G }]);
    out.tables.push({ pos: "br", size: 10, rows });
  }
  void nz;
  return out;
}

export const smtQtScript: ScriptDef = {
  name: "SMT Quarterly Theory (Daye)",
  desc: "SMT / SSMT between quarters vs MES, MYM, M2K + swing SMT",
  schema,
  needs: (o) => [o.symA, o.symB, o.symC].filter(Boolean),
  run,
};
