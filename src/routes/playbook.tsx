import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { toast } from "sonner";
import { NotebookPen, Save, Star } from "lucide-react";

export const Route = createFileRoute("/playbook")({
  head: () => ({
    meta: [
      { title: "Daily Playbook — Trade Sentinel" },
      { name: "description", content: "Daily pre-market preparation and post-market reflection journal." },
    ],
  }),
  component: PlaybookPage,
});

interface Entry {
  id: string;
  date: string; // YYYY-MM-DD
  createdAt: string;
  focus: string;
  context: string;
  mindset: number; // 0=Calm .. 10=Impatient
  lessons: string;
  didWell: string;
  discipline: number; // 1..5
}

const KEY = "trade-sentinel-playbook-v1";

function load(): Entry[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Entry[]) : [];
  } catch {
    return [];
  }
}

function save(entries: Entry[]) {
  if (typeof window === "undefined") return;
  localStorage.setItem(KEY, JSON.stringify(entries));
}

function todayKey() {
  return new Date().toISOString().slice(0, 10);
}

function PlaybookPage() {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [focus, setFocus] = useState("");
  const [context, setContext] = useState("");
  const [mindset, setMindset] = useState(3);
  const [lessons, setLessons] = useState("");
  const [didWell, setDidWell] = useState("");
  const [discipline, setDiscipline] = useState(4);

  useEffect(() => {
    setEntries(load());
  }, []);

  function reset() {
    setFocus("");
    setContext("");
    setMindset(3);
    setLessons("");
    setDidWell("");
    setDiscipline(4);
  }

  function onSave() {
    if (!focus.trim() && !lessons.trim() && !didWell.trim() && !context.trim()) {
      return toast.error("Add at least one note before saving");
    }
    const entry: Entry = {
      id: crypto.randomUUID(),
      date: todayKey(),
      createdAt: new Date().toISOString(),
      focus: focus.trim(),
      context: context.trim(),
      mindset,
      lessons: lessons.trim(),
      didWell: didWell.trim(),
      discipline,
    };
    const next = [entry, ...entries];
    setEntries(next);
    save(next);
    toast.success("Daily entry saved");
    reset();
  }

  function remove(id: string) {
    const next = entries.filter((e) => e.id !== id);
    setEntries(next);
    save(next);
  }

  return (
    <div className="relative mx-auto max-w-6xl px-6 py-8">
      <div className="mb-6 flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-primary/40 bg-primary/10 text-primary shadow-[0_0_24px_oklch(0.85_0.22_145/0.25)]">
          <NotebookPen className="h-5 w-5" />
        </div>
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">Daily Playbook</h1>
          <p className="text-xs text-muted-foreground">Pre-market prep · post-market reflection.</p>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="border-border/60 bg-card/80 p-6 backdrop-blur">
          <h2 className="text-base font-semibold text-foreground">Pre-Market Preparation</h2>
          <p className="text-xs text-muted-foreground">Set the tone before the bell.</p>
          <div className="mt-5 space-y-4">
            <div className="space-y-2">
              <Label htmlFor="focus">Today's Focus / Affirmation</Label>
              <Input id="focus" value={focus} onChange={(e) => setFocus(e.target.value)} placeholder="I trade only A+ setups." />
            </div>
            <div className="space-y-2">
              <Label htmlFor="context">Market Context Notes</Label>
              <Textarea id="context" value={context} onChange={(e) => setContext(e.target.value)} rows={4} placeholder="DXY, key levels, news risk..." />
            </div>
            <div className="space-y-2">
              <div className="flex items-baseline justify-between">
                <Label>Mindset Check</Label>
                <span className="font-mono text-xs text-foreground/80">{mindsetLabel(mindset)}</span>
              </div>
              <Slider value={[mindset]} onValueChange={(v) => setMindset(v[0])} min={0} max={10} step={1} />
              <div className="flex justify-between text-[10px] uppercase tracking-wider text-muted-foreground">
                <span>Calm</span><span>Impatient</span>
              </div>
            </div>
          </div>
        </Card>

        <Card className="border-border/60 bg-card/80 p-6 backdrop-blur">
          <h2 className="text-base font-semibold text-foreground">Post-Market Reflection</h2>
          <p className="text-xs text-muted-foreground">Close the loop. Compound the lessons.</p>
          <div className="mt-5 space-y-4">
            <div className="space-y-2">
              <Label htmlFor="lessons">Lessons Learned Today</Label>
              <Textarea id="lessons" value={lessons} onChange={(e) => setLessons(e.target.value)} rows={3} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="didWell">What I Did Well</Label>
              <Textarea id="didWell" value={didWell} onChange={(e) => setDidWell(e.target.value)} rows={3} />
            </div>
            <div className="space-y-2">
              <Label>Discipline Score</Label>
              <div className="flex items-center gap-1">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setDiscipline(n)}
                    aria-label={`${n} stars`}
                    className="p-1"
                  >
                    <Star className={`h-6 w-6 transition-colors ${n <= discipline ? "fill-primary text-primary drop-shadow-[0_0_8px_oklch(0.85_0.22_145/0.5)]" : "text-foreground/30"}`} />
                  </button>
                ))}
                <span className="ml-2 font-mono text-xs text-foreground/70">{discipline}/5</span>
              </div>
            </div>
          </div>
        </Card>
      </div>

      <div className="mt-6">
        <Button onClick={onSave} className="w-full gap-2 font-semibold sm:w-auto">
          <Save className="h-4 w-4" /> Save Daily Entry
        </Button>
      </div>

      <section className="mt-10">
        <h3 className="mb-3 text-sm font-medium uppercase tracking-wider text-muted-foreground">
          Historical Entries · {entries.length}
        </h3>
        {entries.length === 0 ? (
          <Card className="border-border/60 bg-card/40 p-8 text-center text-sm text-muted-foreground">
            Your reflections will appear here once you start journaling.
          </Card>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {entries.map((e) => (
              <Card key={e.id} className="border-border/60 bg-card/80 p-5 backdrop-blur">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-mono text-xs text-primary">{e.date}</div>
                    <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
                      {new Date(e.createdAt).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    {Array.from({ length: e.discipline }).map((_, i) => (
                      <Star key={i} className="h-3.5 w-3.5 fill-primary text-primary" />
                    ))}
                  </div>
                </div>
                {e.focus && (
                  <div className="mt-3">
                    <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Focus</div>
                    <div className="text-sm text-foreground">{e.focus}</div>
                  </div>
                )}
                {e.didWell && (
                  <div className="mt-2">
                    <div className="text-[10px] uppercase tracking-wider text-muted-foreground">What I Did Well</div>
                    <div className="text-sm text-foreground/90">{e.didWell}</div>
                  </div>
                )}
                {e.lessons && (
                  <div className="mt-2">
                    <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Lessons</div>
                    <div className="text-sm text-foreground/90">{e.lessons}</div>
                  </div>
                )}
                <div className="mt-3 flex items-center justify-between text-[11px] text-muted-foreground">
                  <span>Mindset: <span className="text-foreground/85">{mindsetLabel(e.mindset)}</span></span>
                  <button onClick={() => remove(e.id)} className="text-muted-foreground hover:text-destructive">Delete</button>
                </div>
              </Card>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function mindsetLabel(n: number) {
  if (n <= 2) return "Calm";
  if (n <= 4) return "Centered";
  if (n <= 6) return "Alert";
  if (n <= 8) return "Anxious";
  return "Impatient";
}
