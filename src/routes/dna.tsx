import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { Download, Fingerprint } from "lucide-react";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { loadTrades, type Trade } from "@/lib/trades";
import { fmtMoney } from "@/lib/format";

export const Route = createFileRoute("/dna")({
  head: () => ({
    meta: [
      { title: "Trading DNA — Trade Sentinel" },
      { name: "description", content: "Your trading fingerprint: when you win, when you bleed." },
    ],
  }),
  component: DnaPage,
});

/** Entry time of a trade as minutes since midnight (New York time, like every other time in the journal). */
function minutesOf(t: Trade): number | null {
  const m = /(\d{1,2}):(\d{2})/.exec(t.entryTime ?? "") ?? /T(\d{2}):(\d{2})/.exec(t.datetime ?? "");
  return m ? (Number(m[1]) % 24) * 60 + Number(m[2]) : null;
}

const PERSONA: Record<string, { name: string; line: string }> = {
  Asian: { name: "Night Walker", line: "You hunt while the world sleeps." },
  London: { name: "London Sniper", line: "Early, patient, precise." },
  "New York": { name: "Open Hunter", line: "You live for the opening bell." },
  "New York PM": { name: "Closing Bell", line: "You trade the afternoon turn." },
  "Out of Session": { name: "Off-Hours Wolf", line: "You trade when nobody watches." },
};

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function DnaPage() {
  const [trades, setTrades] = useState<Trade[]>([]);
  const [col, setCol] = useState({ win: "rgb(120,230,170)", loss: "rgb(255,110,110)" });
  const svgRef = useRef<SVGSVGElement>(null);

  useEffect(() => {
    const load = () => setTrades(loadTrades(true));
    load();
    window.addEventListener("ts-trades-change", load);
    const cs = getComputedStyle(document.documentElement);
    const rgb = (v: string, fb: string) => {
      const x = cs.getPropertyValue(v).trim();
      return x ? `rgb(${x})` : fb;
    };
    setCol({ win: rgb("--theme-ui-rgb", "rgb(120,230,170)"), loss: rgb("--theme-neg-rgb", "rgb(255,110,110)") });
    return () => window.removeEventListener("ts-trades-change", load);
  }, []);

  const d = useMemo(() => {
    const pts = trades
      .map((t) => ({ t, m: minutesOf(t) }))
      .filter((x): x is { t: Trade; m: number } => x.m !== null);
    const maxAbs = Math.max(1, ...pts.map((p) => Math.abs(p.t.returned)));
    const hours = Array.from({ length: 24 }, (_, h) => ({ h, net: 0, n: 0 }));
    for (const p of pts) {
      const h = hours[Math.floor(p.m / 60)];
      h.net += p.t.returned;
      h.n += 1;
    }
    const active = hours.filter((h) => h.n > 0);
    const best = active.length ? active.reduce((a, b) => (b.net > a.net ? b : a)) : null;
    const worst = active.length ? active.reduce((a, b) => (b.net < a.net ? b : a)) : null;
    const dayNet = new Array(7).fill(0), dayN = new Array(7).fill(0);
    for (const t of trades) {
      const dow = new Date(t.datetime).getDay();
      if (Number.isFinite(dow)) { dayNet[dow] += t.returned; dayN[dow] += 1; }
    }
    const dayIdx = dayN.map((n, i) => (n ? i : -1)).filter((i) => i >= 0);
    const bestDay = dayIdx.length ? dayIdx.reduce((a, b) => (dayNet[b] > dayNet[a] ? b : a)) : null;
    const sess: Record<string, number> = {};
    for (const t of trades) if (t.session) sess[t.session] = (sess[t.session] ?? 0) + 1;
    const top = Object.entries(sess).sort((a, b) => b[1] - a[1])[0]?.[0];
    const decided = trades.filter((t) => t.status === "Win" || t.status === "Loss");
    const wr = decided.length ? (decided.filter((t) => t.status === "Win").length / decided.length) * 100 : 0;
    return { pts, maxAbs, hours, best, worst, bestDay, dayNet, persona: top ? PERSONA[top] : null, net: trades.reduce((s, t) => s + t.returned, 0), wr };
  }, [trades]);

  const C = 280, R0 = 150;
  const ang = (m: number) => (m / 1440) * Math.PI * 2 - Math.PI / 2;
  const pt = (m: number, r: number) => [C + r * Math.cos(ang(m)), C + r * Math.sin(ang(m))] as const;
  const maxHour = Math.max(1, ...d.hours.map((h) => Math.abs(h.net)));

  const download = () => {
    const svg = svgRef.current;
    if (!svg) return;
    const xml = new XMLSerializer().serializeToString(svg);
    const img = new Image();
    img.onload = () => {
      const c = document.createElement("canvas");
      c.width = 1680; c.height = 1680;
      const g = c.getContext("2d");
      if (!g) return;
      g.fillStyle = "#050505";
      g.fillRect(0, 0, c.width, c.height);
      g.drawImage(img, 0, 0, c.width, c.height);
      c.toBlob((b) => {
        if (!b) return;
        const a = document.createElement("a");
        a.href = URL.createObjectURL(b);
        a.download = "trading-dna.png";
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      });
    };
    img.onerror = () => toast.error("Couldn't export the image");
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(xml);
  };

  const hourLabel = (h: number) => `${String(h).padStart(2, "0")}:00`;

  return (
    <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/[0.05]"><Fingerprint className="h-5 w-5" /></div>
          <div>
            <h1 className="text-lg font-semibold tracking-tight">Trading DNA</h1>
            <p className="text-[12px] text-muted-foreground">Every trade, placed on the clock. Wins grow outward, losses cut inward.</p>
          </div>
        </div>
        <Button size="sm" variant="outline" onClick={download} disabled={!d.pts.length} className="rounded-full">
          <Download className="h-4 w-4" /> Save image
        </Button>
      </div>

      {d.pts.length === 0 ? (
        <Card className="dashboard-widget p-10 text-center text-[13px] text-muted-foreground">Log a few trades with an entry time and your DNA appears here.</Card>
      ) : (
        <div className="grid items-center gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
          <Card className="dashboard-widget relative overflow-hidden p-2 sm:p-4">
            <svg ref={svgRef} viewBox="0 0 560 560" xmlns="http://www.w3.org/2000/svg" className="mx-auto block h-auto w-full max-w-[620px]">
              <defs>
                <radialGradient id="dnaGlow" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor={d.net >= 0 ? col.win : col.loss} stopOpacity="0.22" />
                  <stop offset="100%" stopColor="#000" stopOpacity="0" />
                </radialGradient>
              </defs>
              <rect width="560" height="560" fill="#060606" rx="28" />
              <circle cx={C} cy={C} r={250} fill="url(#dnaGlow)" />
              {/* hour heat ring */}
              {d.hours.map((h) => {
                if (!h.n) return null;
                const a0 = h.h * 60, a1 = h.h * 60 + 58;
                const [x0, y0] = pt(a0, 250), [x1, y1] = pt(a1, 250);
                return (
                  <path key={h.h} d={`M${x0} ${y0} A250 250 0 0 1 ${x1} ${y1}`} fill="none" stroke={h.net >= 0 ? col.win : col.loss}
                    strokeOpacity={0.25 + 0.75 * (Math.abs(h.net) / maxHour)} strokeWidth="8" strokeLinecap="butt" />
                );
              })}
              {/* guide rings */}
              {[R0 - 70, R0, R0 + 70].map((r, i) => (
                <circle key={r} cx={C} cy={C} r={r} fill="none" stroke="#fff" strokeOpacity={i === 1 ? 0.22 : 0.07} strokeDasharray={i === 1 ? "0" : "2 5"} />
              ))}
              {/* hour ticks + labels */}
              {Array.from({ length: 24 }, (_, h) => {
                const [x0, y0] = pt(h * 60, 236), [x1, y1] = pt(h * 60, h % 6 === 0 ? 226 : 231);
                return <line key={h} x1={x0} y1={y0} x2={x1} y2={y1} stroke="#fff" strokeOpacity={h % 6 === 0 ? 0.55 : 0.2} />;
              })}
              {[0, 6, 12, 18].map((h) => {
                const [x, y] = pt(h * 60, 212);
                return <text key={h} x={x} y={y} textAnchor="middle" dominantBaseline="central" fontSize="11" fill="#fff" fillOpacity="0.55" fontFamily="ui-monospace,monospace">{String(h).padStart(2, "0")}</text>;
              })}
              {/* trades */}
              {d.pts.map(({ t, m }) => {
                const len = 14 + 62 * (Math.abs(t.returned) / d.maxAbs);
                const win = t.returned >= 0;
                const [x0, y0] = pt(m, R0);
                const [x1, y1] = pt(m, win ? R0 + len : R0 - len);
                return <line key={t.id} x1={x0} y1={y0} x2={x1} y2={y1} stroke={win ? col.win : col.loss} strokeWidth="3" strokeLinecap="round" strokeOpacity="0.85" />;
              })}
              {/* centre */}
              <text x={C} y={C - 26} textAnchor="middle" fontSize="10" letterSpacing="4" fill="#fff" fillOpacity="0.5">NET RESULT</text>
              <text x={C} y={C + 6} textAnchor="middle" fontSize="34" fontWeight="800" fill={d.net >= 0 ? col.win : col.loss}>{fmtMoney(d.net)}</text>
              <text x={C} y={C + 32} textAnchor="middle" fontSize="12" fill="#fff" fillOpacity="0.6">{d.pts.length} trades · {d.wr.toFixed(0)}% win rate</text>
              <text x={C} y={C + 52} textAnchor="middle" fontSize="9" letterSpacing="3" fill="#fff" fillOpacity="0.35">TRADE SENTINEL · DNA</text>
            </svg>
          </Card>

          <div className="space-y-3">
            {d.persona && (
              <Card className="dashboard-widget p-5">
                <div className="text-[10px] font-semibold uppercase tracking-[0.3em] text-muted-foreground">Your archetype</div>
                <div className="mt-2 text-2xl font-extrabold tracking-tight">{d.persona.name}</div>
                <div className="mt-1 text-[12.5px] text-muted-foreground">{d.persona.line}</div>
              </Card>
            )}
            <Fact label="Edge hour" value={d.best ? hourLabel(d.best.h) : "—"} sub={d.best ? `${fmtMoney(d.best.net)} · ${d.best.n} trades` : ""} tone="win" />
            <Fact label="Danger hour" value={d.worst && d.worst.net < 0 ? hourLabel(d.worst.h) : "—"} sub={d.worst && d.worst.net < 0 ? `${fmtMoney(d.worst.net)} · ${d.worst.n} trades` : "No losing hour"} tone="loss" />
            <Fact label="Best weekday" value={d.bestDay !== null ? DAYS[d.bestDay] : "—"} sub={d.bestDay !== null ? fmtMoney(d.dayNet[d.bestDay]) : ""} />
          </div>
        </div>
      )}
    </div>
  );
}

function Fact({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: "win" | "loss" }) {
  return (
    <Card className="dashboard-widget flex items-center justify-between gap-3 px-5 py-4">
      <div>
        <div className="text-[10px] font-semibold uppercase tracking-[0.25em] text-muted-foreground">{label}</div>
        <div className="mt-1 text-xl font-bold tracking-tight">{value}</div>
      </div>
      <div className={`text-right text-[12px] ${tone === "win" ? "text-primary" : tone === "loss" ? "text-destructive" : "text-muted-foreground"}`}>{sub}</div>
    </Card>
  );
}
