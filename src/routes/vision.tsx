import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { Sparkles, Plus, Trash2, CheckCircle2, Circle } from "lucide-react";

export const Route = createFileRoute("/vision")({
  head: () => ({
    meta: [
      { title: "Vision Board — Trade Sentinel" },
      { name: "description", content: "Long-term trading milestones, affirmations and visualization goals." },
    ],
  }),
  component: VisionPage,
});

interface Goal {
  id: string;
  title: string;
  description: string;
  status: "progress" | "manifested";
  createdAt: string;
}

const KEY = "trade-sentinel-vision-v1";
function load(): Goal[] {
  if (typeof window === "undefined") return [];
  try { return JSON.parse(localStorage.getItem(KEY) || "[]"); } catch { return []; }
}
function save(goals: Goal[]) {
  if (typeof window === "undefined") return;
  localStorage.setItem(KEY, JSON.stringify(goals));
}

function VisionPage() {
  const [goals, setGoals] = useState<Goal[]>([]);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");

  useEffect(() => { setGoals(load()); }, []);

  function add() {
    if (!title.trim()) return toast.error("Add a title");
    const g: Goal = {
      id: crypto.randomUUID(),
      title: title.trim(),
      description: description.trim(),
      status: "progress",
      createdAt: new Date().toISOString(),
    };
    const next = [g, ...goals];
    setGoals(next); save(next);
    setTitle(""); setDescription("");
    toast.success("Vision added");
  }

  function toggle(id: string) {
    const next = goals.map((g) => g.id === id ? { ...g, status: g.status === "manifested" ? "progress" : "manifested" } : g);
    setGoals(next as Goal[]); save(next as Goal[]);
  }

  function remove(id: string) {
    const next = goals.filter((g) => g.id !== id);
    setGoals(next); save(next);
  }

  return (
    <div className="relative mx-auto max-w-6xl px-6 py-8">
      <div className="mb-6 flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-primary/40 bg-primary/10 text-primary" style={{ boxShadow: "0 0 24px rgba(var(--theme-ui-rgb),calc(0.25*var(--glow)))" }}>
          <Sparkles className="h-5 w-5" />
        </div>
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">Vision Board</h1>
          <p className="text-xs text-muted-foreground">Engineer the outcome. Visualize the path.</p>
        </div>
      </div>

      <Card className="border-border/60 bg-card/80 p-6 backdrop-blur">
        <div className="grid gap-4 sm:grid-cols-[1fr_2fr_auto]">
          <div className="space-y-2">
            <Label htmlFor="title">Milestone / Affirmation</Label>
            <Input id="title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Pass $200K prop challenge" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="desc">Visualization Notes</Label>
            <Textarea id="desc" rows={2} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="See the result. Feel the discipline." />
          </div>
          <div className="flex items-end">
            <Button onClick={add} className="gap-2 font-semibold"><Plus className="h-4 w-4" /> Add Vision</Button>
          </div>
        </div>
      </Card>

      <section className="mt-8">
        <h3 className="mb-3 text-sm font-medium uppercase tracking-wider text-muted-foreground">
          Your Visions · {goals.length}
        </h3>
        {goals.length === 0 ? (
          <Card className="border-border/60 bg-card/40 p-8 text-center text-sm text-muted-foreground">
            Plant your first vision above.
          </Card>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {goals.map((g) => {
              const done = g.status === "manifested";
              return (
                <Card key={g.id} className={`group relative overflow-hidden border-border/60 bg-card/80 p-5 backdrop-blur transition-all ${done ? "border-primary/40" : ""}`} style={done ? { boxShadow: "0 0 24px rgba(var(--theme-ui-rgb),calc(0.2*var(--glow)))" } : undefined}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-base font-semibold tracking-tight text-foreground">{g.title}</div>
                      {g.description && <p className="mt-1 text-xs leading-relaxed text-foreground/75">{g.description}</p>}
                    </div>
                    <button onClick={() => remove(g.id)} className="text-foreground/40 hover:text-destructive" aria-label="Delete">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                  <div className="mt-5 flex items-center justify-between">
                    <span className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
                      {new Date(g.createdAt).toLocaleDateString()}
                    </span>
                    <button
                      type="button"
                      onClick={() => toggle(g.id)}
                      className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-[11px] font-semibold uppercase tracking-wider transition-colors ${
                        done ? "border-primary/50 bg-primary/15 text-primary" : "border-border/60 bg-background/60 text-foreground/75 hover:border-primary/40"
                      }`}
                    >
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
  );
}
