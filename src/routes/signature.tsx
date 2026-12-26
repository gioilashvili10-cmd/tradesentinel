import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Download, Film, Loader2, Pause, Play, RotateCcw, Share2, X } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { getActiveAccountId, isAllAccounts, loadAccounts } from "@/lib/accounts";
import { getSession } from "@/lib/auth";
import { loadTrades, type Trade } from "@/lib/trades";
import { buildGenome, computeSignature, filterByPeriod, METRICS, type MetricKey, type Period, type PeriodKind } from "@/lib/signature/data";
import { createComposition, DURATION, SIZES, type ComposeInput, type Composition, type Format } from "@/lib/signature/compose";
import { pngBlob, videoBlob } from "@/lib/signature/export";

export const Route = createFileRoute("/signature")({
  head: () => ({ meta: [{ title: "REALM Signature — Realm" }, { name: "robots", content: "noindex" }] }),
  component: SignaturePage,
});

const NAME_KEY = "realm:signature-name";
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const FORMATS: { id: Format; label: string }[] = [
  { id: "9:16", label: "Vertical 9:16" },
  { id: "1:1", label: "Square 1:1" },
  { id: "16:9", label: "Landscape 16:9" },
];

function useJournal() {
  const [data, setData] = useState<{ trades: Trade[]; accounts: { id: string; name: string }[]; ready: boolean }>({ trades: [], accounts: [], ready: false });
  useEffect(() => {
    const sync = () => {
      const accounts = loadAccounts();
      const ids = new Set(accounts.map((a) => a.id));
      // like the dashboard: trades of deleted accounts do not count
      setData({ trades: loadTrades().filter((t) => !!t.accountId && ids.has(t.accountId)), accounts, ready: true });
    };
    sync();
    const events = ["ts-trades-change", "ts-accounts-change", "storage"];
    events.forEach((e) => window.addEventListener(e, sync));
    return () => events.forEach((e) => window.removeEventListener(e, sync));
  }, []);
  return data;
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${on ? "border-foreground/60 bg-foreground/10" : "border-border text-muted-foreground hover:border-foreground/30"}`}
    >
      {children}
    </button>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="mb-2 text-xs font-semibold text-muted-foreground">{label}</h2>
      {children}
    </section>
  );
}

const selectCls = "h-9 rounded-lg border border-border bg-background px-2 text-sm";

function SignaturePage() {
  const { trades, accounts, ready } = useJournal();
  const now = new Date();
  const [period, setPeriod] = useState<Period>({ kind: "all", year: now.getFullYear(), month: now.getMonth(), from: "", to: "" });
  const [account, setAccount] = useState("all");
  const [shown, setShown] = useState<Set<MetricKey>>(() => new Set(METRICS.map((m) => m.key)));
  const [name, setName] = useState("");
  const [format, setFormat] = useState<Format>("9:16");
  const [playing, setPlaying] = useState(true);
  const [time, setTime] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [job, setJob] = useState<{ kind: "png" | "video"; progress: number } | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const stage = useRef<HTMLDivElement>(null);
  const comp = useRef<Composition | null>(null);
  const clock = useRef(0);
  const playingRef = useRef(true);
  const abort = useRef<AbortController | null>(null);

  useEffect(() => {
    let saved = "";
    try {
      saved = localStorage.getItem(NAME_KEY) || "";
    } catch {
      /* private mode */
    }
    setName(saved || getSession()?.fullName || "");
    const active = getActiveAccountId();
    if (active && !isAllAccounts(active)) setAccount(active);
  }, []);
  useEffect(() => {
    playingRef.current = playing;
  }, [playing]);

  const scoped = useMemo(() => (account === "all" ? trades : trades.filter((t) => t.accountId === account)), [trades, account]);
  const selected = useMemo(() => filterByPeriod(scoped, period), [scoped, period]);
  const stats = useMemo(() => computeSignature(selected), [selected]);
  const years = useMemo(() => Array.from(new Set([now.getFullYear(), ...trades.map((t) => new Date(t.datetime).getFullYear())])).sort((a, b) => b - a), [trades]);
  const periodName =
    period.kind === "all" ? "All time" : period.kind === "year" ? String(period.year) : period.kind === "month" ? `${MONTHS[period.month]} ${period.year}` : "Custom range";

  const input = useMemo<Omit<ComposeInput, "width" | "height"> | null>(
    () => (stats.trades ? { format, stats, genome: buildGenome(selected, stats), shown, name: name.trim(), periodName } : null),
    [format, stats, selected, shown, name, periodName],
  );

  // the preview: the same composition as the export, at half size
  useEffect(() => {
    if (!input) return;
    let dead = false;
    let raf = 0;
    let mine: Composition | null = null;
    setFile(null);
    setError("");
    setLoading(true);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const wait = window.setTimeout(async () => {
      try {
        const [w, h] = SIZES[input.format];
        mine = await createComposition({ ...input, width: w / 2, height: h / 2 });
        if (dead) return mine.dispose();
        comp.current = mine;
        mine.canvas.style.cssText = "width:100%;height:100%;display:block";
        stage.current?.replaceChildren(mine.canvas);
        clock.current = reduce ? DURATION : 0;
        setPlaying(!reduce);
        setLoading(false);
        let last = performance.now();
        let shownAt = -1;
        const loop = (ts: number) => {
          raf = requestAnimationFrame(loop);
          const dt = Math.min(0.05, (ts - last) / 1000);
          last = ts;
          if (document.hidden) return;
          if (playingRef.current) clock.current = Math.min(DURATION, clock.current + dt);
          // after the reveal the form keeps turning
          else if (clock.current === shownAt) return;
          mine!.render(clock.current);
          shownAt = clock.current;
          setTime(clock.current);
          if (clock.current >= DURATION && playingRef.current) setPlaying(false);
        };
        raf = requestAnimationFrame(loop);
      } catch (e) {
        console.error(e);
        if (!dead) {
          setError("Your browser could not start 3D graphics, so the signature can't be drawn here.");
          setLoading(false);
        }
      }
    }, 250);
    return () => {
      dead = true;
      window.clearTimeout(wait);
      cancelAnimationFrame(raf);
      if (mine) mine.dispose();
      comp.current = null;
    };
  }, [input]);

  useEffect(() => () => abort.current?.abort(), []);

  const replay = () => {
    clock.current = 0;
    setPlaying(true);
  };

  const save = (f: File) => {
    const url = URL.createObjectURL(f);
    const a = document.createElement("a");
    a.href = url;
    a.download = f.name;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };

  const run = async (kind: "png" | "video") => {
    if (!input || job) return;
    setPlaying(false);
    setJob({ kind, progress: 0 });
    abort.current = new AbortController();
    let full: Composition | null = null;
    try {
      const [width, height] = SIZES[input.format];
      full = await createComposition({ ...input, width, height });
      const base = `realm-signature-${input.genome.serial}-${input.format.replace(":", "x")}`;
      let out: File;
      if (kind === "png") {
        out = new File([await pngBlob(full)], `${base}.png`, { type: "image/png" });
        toast.success("PNG ready", { description: `${width}×${height}` });
      } else {
        const v = await videoBlob(full, (p) => setJob({ kind, progress: p }), abort.current.signal);
        out = new File([v.blob], `${base}.${v.ext}`, { type: v.blob.type });
        toast.success("Video ready", { description: v.note });
      }
      setFile(out);
      save(out);
    } catch (e) {
      if ((e as Error).name !== "AbortError") {
        console.error(e);
        toast.error("Export failed", { description: (e as Error).message });
      }
    } finally {
      full?.dispose();
      setJob(null);
    }
  };

  const share = async () => {
    if (!file) return;
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: "My REALM Signature" });
      } catch {
        /* the person closed the share sheet */
      }
    } else {
      save(file);
      toast("Saved to your downloads", { description: "This browser can't share files directly. Upload it from your downloads." });
    }
  };

  const toggle = (k: MetricKey) =>
    setShown((s) => {
      const next = new Set(s);
      if (next.has(k)) next.delete(k);
      else next.add(k);
      return next;
    });

  const [fw, fh] = SIZES[format];

  return (
    <div className="mx-auto w-full max-w-[1280px] px-4 py-6 sm:px-6">
      <header className="mb-5">
        <h1 className="text-2xl font-bold tracking-tight">REALM Signature</h1>
        <p className="mt-1 text-sm text-muted-foreground">A living form drawn from your own trades. The same history always gives the same shape.</p>
      </header>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0">
          <div
            className="relative mx-auto overflow-hidden rounded-2xl bg-black shadow-2xl"
            style={{ aspectRatio: `${fw} / ${fh}`, width: `min(100%, calc(76vh * ${fw / fh}))` }}
          >
            <div ref={stage} className={`absolute inset-0 ${input && !error ? "" : "hidden"}`} role="img" aria-label="Animated preview of your signature" />
            {(!input || loading || error) && (
              <div className="absolute inset-0 grid place-items-center p-6 text-center text-sm text-white/70">
                {!ready ? (
                  <Loader2 className="h-6 w-6 animate-spin" />
                ) : !input ? (
                  <p>
                    No trades in this period yet.
                    <br />
                    <Link to="/log" className="underline">
                      Log a trade
                    </Link>{" "}
                    or choose another period.
                  </p>
                ) : error ? (
                  <p>{error}</p>
                ) : (
                  <Loader2 className="h-6 w-6 animate-spin" />
                )}
              </div>
            )}
          </div>
          {input && !error && (
            <div className="mx-auto mt-3 flex max-w-[520px] items-center gap-3">
              <Button variant="outline" size="icon" aria-label={playing ? "Pause" : "Play"} onClick={() => (clock.current >= DURATION ? replay() : setPlaying((p) => !p))}>
                {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
              </Button>
              <Button variant="outline" size="icon" aria-label="Replay" onClick={replay}>
                <RotateCcw className="h-4 w-4" />
              </Button>
              <input
                type="range"
                aria-label="Timeline"
                min={0}
                max={DURATION}
                step={0.05}
                value={time}
                onChange={(e) => {
                  setPlaying(false);
                  clock.current = Number(e.target.value);
                  setTime(clock.current);
                }}
                className="min-w-0 flex-1"
              />
              <span className="w-12 text-right text-xs tabular-nums text-muted-foreground">{time.toFixed(1)}s</span>
            </div>
          )}
        </div>

        <aside className="premium-card flex h-fit flex-col gap-5 rounded-2xl p-5">
          <Field label="Period">
            <div className="flex flex-wrap gap-2">
              {(["all", "year", "month", "custom"] as PeriodKind[]).map((k) => (
                <Chip key={k} on={period.kind === k} onClick={() => setPeriod((p) => ({ ...p, kind: k }))}>
                  {k === "all" ? "All time" : k === "year" ? "Year" : k === "month" ? "Month" : "Custom"}
                </Chip>
              ))}
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              {period.kind === "month" && (
                <select aria-label="Month" className={selectCls} value={period.month} onChange={(e) => setPeriod((p) => ({ ...p, month: Number(e.target.value) }))}>
                  {MONTHS.map((m, i) => (
                    <option key={m} value={i}>
                      {m}
                    </option>
                  ))}
                </select>
              )}
              {(period.kind === "month" || period.kind === "year") && (
                <select aria-label="Year" className={selectCls} value={period.year} onChange={(e) => setPeriod((p) => ({ ...p, year: Number(e.target.value) }))}>
                  {years.map((y) => (
                    <option key={y}>{y}</option>
                  ))}
                </select>
              )}
              {period.kind === "custom" && (
                <>
                  <input type="date" aria-label="From" className={selectCls} value={period.from} onChange={(e) => setPeriod((p) => ({ ...p, from: e.target.value }))} />
                  <input type="date" aria-label="To" className={selectCls} value={period.to} onChange={(e) => setPeriod((p) => ({ ...p, to: e.target.value }))} />
                </>
              )}
            </div>
          </Field>

          {accounts.length > 1 && (
            <Field label="Account">
              <select aria-label="Account" className={`${selectCls} w-full`} value={account} onChange={(e) => setAccount(e.target.value)}>
                <option value="all">All accounts</option>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </Field>
          )}

          <Field label="Shown on your signature">
            <div className="flex flex-wrap gap-2">
              {METRICS.map((m) => (
                <Chip key={m.key} on={shown.has(m.key)} onClick={() => toggle(m.key)}>
                  {m.label}
                </Chip>
              ))}
            </div>
          </Field>

          <Field label="Public display name">
            <input
              aria-label="Public display name"
              maxLength={28}
              value={name}
              placeholder="Trader"
              onChange={(e) => {
                setName(e.target.value);
                try {
                  localStorage.setItem(NAME_KEY, e.target.value);
                } catch {
                  /* private mode */
                }
              }}
              className={`${selectCls} w-full`}
            />
          </Field>

          <Field label="Format">
            <div className="flex flex-wrap gap-2">
              {FORMATS.map((f) => (
                <Chip key={f.id} on={format === f.id} onClick={() => setFormat(f.id)}>
                  {f.label}
                </Chip>
              ))}
            </div>
          </Field>

          <div className="flex flex-col gap-2">
            {job ? (
              <div className="rounded-xl border border-border p-3">
                <div className="flex items-center justify-between text-sm font-semibold">
                  <span>{job.kind === "png" ? "Drawing image…" : `Rendering video ${Math.round(job.progress * 100)}%`}</span>
                  {job.kind === "video" && (
                    <button type="button" aria-label="Cancel export" onClick={() => abort.current?.abort()}>
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-foreground/10">
                  <div className="h-full bg-foreground" style={{ width: `${Math.max(6, job.progress * 100)}%` }} />
                </div>
                {job.kind === "video" && <p className="mt-2 text-xs text-muted-foreground">Every frame is rendered at full size. Keep this tab open.</p>}
              </div>
            ) : (
              <>
                <Button disabled={!input || !!error} onClick={() => void run("video")}>
                  <Film className="mr-2 h-4 w-4" /> Export video
                </Button>
                <Button variant="outline" disabled={!input || !!error} onClick={() => void run("png")}>
                  <Download className="mr-2 h-4 w-4" /> Export PNG
                </Button>
              </>
            )}
            {file && !job && (
              <Button variant="outline" onClick={() => void share()}>
                <Share2 className="mr-2 h-4 w-4" /> Share
              </Button>
            )}
            <p className="text-xs text-muted-foreground">Anyone you share it with sees the figures you selected, taken from the trades you logged yourself.</p>
          </div>
        </aside>
      </div>
    </div>
  );
}
