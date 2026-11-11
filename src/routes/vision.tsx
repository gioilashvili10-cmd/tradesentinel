import { createFileRoute } from "@tanstack/react-router";
import { syncedSet } from "@/lib/storage";
import { useEffect, useMemo, useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { Telescope, Sparkles, Plus, Trash2, CheckCircle2, Circle, Target, Quote, Shuffle, CalendarClock, Flame } from "lucide-react";

export const Route = createFileRoute("/vision")({
  head: () => ({
    meta: [
      { title: "Vision Board — Trade Sentinel" },
      { name: "description", content: "Long-term trading milestones, affirmations and visualization goals." },
    ],
  }),
  component: VisionPage,
});

type Kind = "goal" | "affirmation";
interface Goal {
  id: string;
  title: string;
  description: string;
  status: "progress" | "manifested";
  createdAt: string;
  kind?: Kind;
  /** Optional target date (YYYY-MM-DD) for goals. */
  target?: string;
}

const KEY = "trade-sentinel-vision-v1";
function load(): Goal[] {
  if (typeof window === "undefined") return [];
  try { const v = JSON.parse(localStorage.getItem(KEY) || "[]"); return Array.isArray(v) ? v : []; } catch { return []; }
}
function save(goals: Goal[]) {
  if (typeof window === "undefined") return;
  try { syncedSet(KEY, JSON.stringify(goals)); } catch { /* ignore */ }
}

const STARTER = [
  "I trade my plan, not my emotions.",
  "One good trade at a time. The edge plays out over many.",
  "I protect my capital first. Profits follow discipline.",
  "I am patient. I wait for my setup and let the market come to me.",
  "A loss is the cost of doing business — I stay calm and execute the next one.",
  "I do not need to win back anything. The next trade is independent.",
];

type Filter = "all" | "goal" | "affirmation" | "manifested";

function daysLeft(target?: string): number | null {
  if (!target) return null;
  const t = new Date(target + "T23:59:59").getTime();
  return Math.ceil((t - Date.now()) / 86_400_000);
}

function VisionPage() {
  const [goals, setGoals] = useState<Goal[]>([]);
  const [kind, setKind] = useState<Kind>("goal");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [target, setTarget] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [shuffle, setShuffle] = useState(0);

  useEffect(() => { setGoals(load()); }, []);

  const kindOf = (g: Goal): Kind => g.kind ?? "goal";

  function add() {
    if (!title.trim()) return toast.error("Write something first");
    const g: Goal = {
      id: crypto.randomUUID(),
      title: title.trim(),
      description: description.trim(),
      status: "progress",
      createdAt: new Date().toISOString(),
      kind,
      ...(kind === "goal" && target ? { target } : {}),
    };
    const next = [g, ...goals];
    setGoals(next); save(next);
    setTitle(""); setDescription(""); setTarget("");
    toast.success(kind === "goal" ? "Goal added" : "Affirmation added");
  }
  function toggle(id: string) {
    const next = goals.map((g) => (g.id === id ? { ...g, status: g.status === "manifested" ? "progress" : "manifested" } : g)) as Goal[];
    setGoals(next); save(next);
  }
  function remove(id: string) {
    const next = goals.filter((g) => g.id !== id);
    setGoals(next); save(next);
  }

  const affirmations = useMemo(() => {
    const own = goals.filter((g) => kindOf(g) === "affirmation").map((g) => g.title);
    return own.length ? own : STARTER;
  }, [goals]);
  // a new line every day, the shuffle button picks another one
  const todays = useMemo(() => {
    const dayIdx = Math.floor(Date.now() / 86_400_000);
    return affirmations[(dayIdx + shuffle) % affirmations.length];
  }, [affirmations, shuffle]);

  const total = goals.length;
  const manifested = goals.filter((g) => g.status === "manifested").length;
  const goalsN = goals.filter((g) => kindOf(g) === "goal").length;
  const affN = goals.filter((g) => kindOf(g) === "affirmation").length;
  const pct = total ? Math.round((manifested / total) * 100) : 0;

  const shown = goals.filter((g) => (filter === "all" ? true : filter === "manifested" ? g.status === "manifested" : kindOf(g) === filter));
  const R = 30, C = 2 * Math.PI * R;

  return (
    <div className="relative">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[420px]" style={{ background: "radial-gradient(ellipse 60% 70% at 50% 0%, rgba(var(--theme-ui-rgb),0.14), transparent 70%)" }} />
      <div className="relative mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-primary/40 bg-primary/10 text-primary" style={{ boxShadow: "0 0 28px rgba(var(--theme-ui-rgb),calc(0.28*var(--glow)))" }}>
            <Telescope className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-foreground">Vision Board</h1>
            <p className="text-xs text-muted-foreground">Engineer the outcome. Visualize the path.</p>
          </div>
        </div>

        {/* Today's affirmation */}
        <div className="relative overflow-hidden rounded-[1.75rem] border border-primary/25 bg-gradient-to-br from-primary/[0.12] via-card/70 to-card/40 p-7 sm:p-10" style={{ boxShadow: "0 30px 90px -50px rgba(var(--theme-ui-rgb),calc(0.7*var(--glow)))" }}>
          <Quote className="absolute right-6 top-6 h-16 w-16 text-primary/10" />
          <div className="relative">
            <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.3em] text-primary/80">
              <Flame className="h-3.5 w-3.5" /> Today's affirmation
            </div>
            <p className="mt-4 max-w-3xl text-2xl font-semibold leading-snug tracking-tight text-foreground sm:text-4xl">“{todays}”</p>
            <button type="button" onClick={() => setShuffle((n) => n + 1)} className="mt-6 inline-flex items-center gap-2 rounded-full border border-foreground/10 bg-foreground/[0.05] px-4 py-1.5 text-xs font-medium text-foreground/80 transition-colors hover:border-primary/40 hover:text-primary">
              <Shuffle className="h-3.5 w-3.5" /> Another one
            </button>
          </div>
        </div>

        {/* Progress strip */}
        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Card className="dashboard-widget col-span-2 flex items-center gap-4 border-border/60 bg-card/70 p-4 backdrop-blur sm:col-span-1">
            <svg width="72" height="72" viewBox="0 0 72 72" aria-hidden>
              <circle cx="36" cy="36" r={R} fill="none" stroke="currentColor" strokeOpacity="0.12" strokeWidth="6" />
              <circle cx="36" cy="36" r={R} fill="none" stroke="rgb(var(--theme-ui-rgb))" strokeWidth="6" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - pct / 100)} transform="rotate(-90 36 36)" style={{ transition: "stroke-dashoffset .6s ease" }} />
              <text x="36" y="41" textAnchor="middle" fontSize="15" fontWeight="700" fill="currentColor">{pct}%</text>
            </svg>
            <div>
              <div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">Manifested</div>
              <div className="metric-num text-lg font-bold">{manifested} / {total}</div>
            </div>
          </Card>
          {[
            { l: "Goals", v: goalsN, i: <Target className="h-3.5 w-3.5" /> },
            { l: "Affirmations", v: affN, i: <Quote className="h-3.5 w-3.5" /> },
            { l: "In progress", v: total - manifested, i: <Circle className="h-3.5 w-3.5" /> },
          ].map((s) => (
            <Card key={s.l} className="border-border/60 bg-card/70 p-4 backdrop-blur">
              <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">{s.i}{s.l}</div>
              <div className="metric-num mt-2 text-3xl font-bold">{s.v}</div>
            </Card>
          ))}
        </div>

        {/* Composer */}
        <Card className="dashboard-widget mt-5 border-border/60 bg-card/80 p-5 backdrop-blur sm:p-6">
          <div className="mb-4 inline-flex rounded-full border border-border/60 bg-background/50 p-1">
            {([["goal", "Goal", <Target key="g" className="h-3.5 w-3.5" />], ["affirmation", "Affirmation", <Quote key="a" className="h-3.5 w-3.5" />]] as const).map(([k, l, ic]) => (
              <button key={k} type="button" onClick={() => setKind(k)} className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold transition-colors ${kind === k ? "bg-primary/20 text-primary" : "text-muted-foreground hover:text-foreground"}`}>{ic}{l}</button>
            ))}
          </div>
          <div className="grid gap-3 sm:grid-cols-[1fr_1.4fr_auto]">
            <Input value={title} onChange={(e) => setTitle(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") add(); }} aria-label="Title" placeholder={kind === "goal" ? "Pass the $200K prop challenge" : "I trade my plan, not my emotions."} />
            <Textarea rows={1} value={description} onChange={(e) => setDescription(e.target.value)} aria-label="Visualization notes" placeholder="See the result. Feel the discipline." className="min-h-10" />
            <div className="flex gap-2">
              {kind === "goal" && <Input type="date" value={target} onChange={(e) => setTarget(e.target.value)} aria-label="Target date" className="w-[150px]" />}
              <Button onClick={add} className="gap-2 font-semibold"><Plus className="h-4 w-4" /> Add</Button>
            </div>
          </div>
        </Card>

        {/* Board */}
        <section className="mt-8">
          <div className="mb-4 flex flex-wrap items-center gap-2">
            {([["all", "All"], ["goal", "Goals"], ["affirmation", "Affirmations"], ["manifested", "Manifested"]] as [Filter, string][]).map(([k, l]) => (
              <button key={k} type="button" onClick={() => setFilter(k)} className={`rounded-full border px-3.5 py-1 text-xs font-medium transition-colors ${filter === k ? "border-primary/50 bg-primary/15 text-primary" : "border-border/60 text-muted-foreground hover:text-foreground"}`}>{l}</button>
            ))}
          </div>
          {shown.length === 0 ? (
            <Card className="border-dashed border-border/60 bg-card/40 p-10 text-center text-sm text-muted-foreground">
              {total === 0 ? "Plant your first goal or affirmation above." : "Nothing here yet."}
            </Card>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {shown.map((g) => {
                const done = g.status === "manifested";
                const aff = kindOf(g) === "affirmation";
                const dl = daysLeft(g.target);
                return (
                  <Card key={g.id} className={`group relative overflow-hidden border-border/60 bg-gradient-to-br from-card/90 to-card/50 p-5 backdrop-blur transition-all hover:-translate-y-0.5 ${done ? "border-primary/40" : "hover:border-primary/30"}`} style={done ? { boxShadow: "0 0 34px rgba(var(--theme-ui-rgb),calc(0.22*var(--glow)))" } : undefined}>
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex min-w-0 items-start gap-3">
                        <span className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${aff ? "border-violet-400/30 bg-violet-500/10 text-violet-300" : "border-primary/30 bg-primary/10 text-primary"}`}>
                          {aff ? <Quote className="h-4 w-4" /> : <Target className="h-4 w-4" />}
                        </span>
                        <div className="min-w-0">
                          <div className="text-[15px] font-semibold leading-snug tracking-tight text-foreground">{g.title}</div>
                          {g.description && <p className="mt-1 text-xs leading-relaxed text-foreground/70">{g.description}</p>}
                        </div>
                      </div>
                      <button onClick={() => remove(g.id)} className="text-foreground/30 opacity-0 transition-opacity hover:text-destructive group-hover:opacity-100 max-sm:opacity-100" aria-label="Delete">
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                    <div className="mt-5 flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
                        {dl !== null && !done ? (<><CalendarClock className="h-3 w-3" />{dl > 0 ? `${dl}d left` : dl === 0 ? "today" : `${-dl}d overdue`}</>) : new Date(g.createdAt).toLocaleDateString()}
                      </span>
                      <button type="button" onClick={() => toggle(g.id)} className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-[11px] font-semibold uppercase tracking-wider transition-colors ${done ? "border-primary/50 bg-primary/15 text-primary" : "border-border/60 bg-background/60 text-foreground/75 hover:border-primary/40"}`}>
                        {done ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Circle className="h-3.5 w-3.5" />}
                        {done ? "Manifested" : "In Progress"}
                      </button>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
