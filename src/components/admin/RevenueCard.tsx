import { useEffect, useMemo, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDownRight, ArrowUpRight, Loader2, RefreshCw } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AdmAreaChart } from "@/components/admin/AdmUi";
import { toast } from "@/lib/island-toast";
import { adminRevenue, type RevenueDay, type RevenueResult } from "@/lib/admin-revenue.functions";

const DAY = 86_400_000;
const RANGES = [
  { id: "7d", label: "Last 7 days", days: 7 },
  { id: "30d", label: "Last 30 days", days: 30 },
  { id: "90d", label: "Last 90 days", days: 90 },
  { id: "1y", label: "Last year", days: 365 },
  { id: "all", label: "All time", days: 0 },
] as const;
type RangeId = (typeof RANGES)[number]["id"];

const usd = (n: number, dec = 2) => `$${Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: dec, maximumFractionDigits: dec })}`;
const dayKey = (t: number) => new Date(t).toISOString().slice(0, 10);
const dayLabel = (k: string) => new Date(`${k}T00:00:00Z`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });

const reduced = () => {
  try { return window.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch { return false; }
};
/** Eased count-up so the hero figure glides to its new value. */
function useTween(target: number, ms = 700) {
  const [v, setV] = useState(target);
  const from = useRef(target);
  useEffect(() => {
    if (reduced()) { from.current = target; setV(target); return; }
    const a = from.current, t0 = performance.now();
    let raf = 0;
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / ms);
      const cur = a + (target - a) * (1 - Math.pow(1 - k, 3));
      from.current = cur;
      setV(cur);
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return v;
}

const money0 = (v: number) => (v >= 1000 ? `$${+(v / 1000).toFixed(1)}K` : `$${Math.round(v)}`);

/** Revenue overview: one big figure with its change, a range picker and the cumulative curve. */
export function RevenueCard() {
  const fn = useServerFn(adminRevenue);
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["admin-revenue"], queryFn: () => fn({ data: {} }), staleTime: 5 * 60_000 });
  const [range, setRange] = useState<RangeId>("30d");
  const [busy, setBusy] = useState(false);

  const data: RevenueResult | undefined = q.data;
  const pay = data?.payments.ok ? data.payments : null;

  const calc = useMemo(() => {
    if (!pay) return null;
    const map = new Map<string, RevenueDay>(pay.days.map((d) => [d.d, d]));
    const today = Date.parse(`${dayKey(Date.now())}T00:00:00Z`);
    const first = pay.days.length ? Date.parse(`${pay.days[0].d}T00:00:00Z`) : today;
    const sel = RANGES.find((r) => r.id === range)!;
    const len = sel.days || Math.max(30, Math.round((today - first) / DAY) + 1);
    const window = (end: number, n: number) =>
      Array.from({ length: n }, (_, i) => {
        const k = dayKey(end - (n - 1 - i) * DAY);
        const r = map.get(k);
        return { d: k, v: r ? r.gross - r.refunded : 0, net: r ? r.net - (r.gross ? r.refunded * (r.net / r.gross) : 0) : 0, refunded: r?.refunded ?? 0, n: r?.n ?? 0 };
      });
    const cur = window(today, len);
    const prev = window(today - len * DAY, len);
    const sum = (a: typeof cur, k: "v" | "net" | "refunded" | "n") => a.reduce((t, x) => t + x[k], 0);
    const covered = today - (2 * len - 1) * DAY >= Date.parse(`${pay.from}T00:00:00Z`) && sel.days > 0;
    const revenue = sum(cur, "v");
    const before = sum(prev, "v");
    let run = 0;
    return {
      points: cur.map((x) => ({ label: dayLabel(x.d), v: (run += x.v) })),
      revenue,
      net: sum(cur, "net"),
      refunded: sum(cur, "refunded"),
      count: sum(cur, "n"),
      delta: covered && before > 0 ? ((revenue - before) / before) * 100 : null,
    };
  }, [pay, range]);

  const hero = useTween(calc ? calc.revenue : data?.mrr.mrr ?? 0);
  const [heroInt, heroDec] = hero.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).split(".");
  const mrr = data?.mrr;

  async function refresh() {
    setBusy(true);
    try {
      qc.setQueryData(["admin-revenue"], await fn({ data: { force: true } }));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not refresh revenue.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="adm-card">
      <div className="adm-card-head">
        <h2>Revenue overview</h2>
        <div className="flex items-center gap-2">
          <button type="button" className="adm-icon-btn" onClick={() => void refresh()} disabled={busy || q.isFetching} aria-label="Refresh revenue" title="Refresh">
            <RefreshCw className={`h-3.5 w-3.5 ${busy || q.isFetching ? "animate-spin" : ""}`} />
          </button>
          {pay && (
            <Select value={range} onValueChange={(v) => setRange(v as RangeId)}>
              <SelectTrigger className="adm-select" aria-label="Range"><SelectValue /></SelectTrigger>
              <SelectContent>
                {RANGES.map((r) => <SelectItem key={r.id} value={r.id}>{r.label}</SelectItem>)}
              </SelectContent>
            </Select>
          )}
        </div>
      </div>

      {q.isLoading ? (
        <div className="flex h-56 items-center justify-center gap-2 text-sm text-[color:var(--a-mute)]"><Loader2 className="h-4 w-4 animate-spin" /> Loading revenue…</div>
      ) : q.error ? (
        <p className="text-sm text-destructive">{q.error instanceof Error ? q.error.message : "Could not load revenue."}</p>
      ) : (
        <>
          <div className="adm-big" aria-label={usd(calc ? calc.revenue : mrr?.mrr ?? 0)}>
            <b>${heroInt}<small>.{heroDec}</small></b>
            {calc && calc.delta !== null && (
              <span className={`adm-pill${calc.delta < 0 ? " is-neg" : ""}`} title="Against the period right before this one">
                {calc.delta >= 0 ? <ArrowUpRight className="h-3 w-3" /> : <ArrowDownRight className="h-3 w-3" />}
                {`${calc.delta >= 0 ? "+" : "−"}${Math.abs(calc.delta).toFixed(1)}%`}
              </span>
            )}
            {!pay && <span className="adm-pill is-flat">per month · estimate</span>}
          </div>

          {pay && calc ? (
            <AdmAreaChart label="Cumulative revenue" points={calc.points} fmtTick={money0} fmtTip={(v) => usd(v)} />
          ) : (
            <div className="adm-note">
              <b>Live payments are not available yet</b>
              <p>{data && !data.payments.ok ? data.payments.error : "No answer from Whop."}</p>
              <p>The monthly figure above is counted from your live memberships at list price.</p>
            </div>
          )}

          <div className="adm-stats">
            {calc && (
              <>
                <div><span>After Whop fees</span><b>{usd(calc.net)}</b></div>
                <div><span>Refunded</span><b>{calc.refunded > 0 ? `−${usd(calc.refunded)}` : "$0.00"}</b></div>
                <div><span>Payments</span><b>{calc.count}</b></div>
              </>
            )}
            <div><span>MRR · estimate</span><b>{usd(mrr?.mrr ?? 0)}</b></div>
            <div><span>ARR · estimate</span><b>{usd((mrr?.mrr ?? 0) * 12, 0)}</b></div>
            <div><span>Paying plans</span><b>{(mrr?.monthly ?? 0) + (mrr?.yearly ?? 0)}</b></div>
          </div>
          {pay && (pay.truncated || pay.skipped > 0) && (
            <p className="adm-fine">
              {pay.truncated && "Showing the most recent payments only. "}
              {pay.skipped > 0 && `${pay.skipped} payment${pay.skipped === 1 ? "" : "s"} in another currency were left out.`}
            </p>
          )}
        </>
      )}
    </div>
  );
}
