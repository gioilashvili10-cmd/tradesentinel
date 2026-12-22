import { useEffect, useMemo, useState } from "react";
import { Glyph, glyphId, GOAL_GLYPHS } from "@/components/Glyph";
import { createPortal } from "react-dom";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Trash2, Target, Sparkles, Plus, Zap, X, Pencil, Check } from "lucide-react";
import { GoalMark } from "@/components/GoalMark";
import type { Goal, GoalType, Timeframe } from "@/lib/goals";
import { computeGoalProgress, goalUnit, isAutoTrackable } from "@/lib/goals";
import { loadTrades, type Trade } from "@/lib/trades";
import { onAccountsChange } from "@/lib/accounts";

function formatGoalValue(n: number, type: GoalType) {
  const unit = goalUnit(type);
  if (unit === "$") return `$${Math.round(n).toLocaleString()}`;
  if (unit === "%") return `${n.toFixed(0)}%`;
  if (unit === "R") return `${n.toFixed(2)}R`;
  return String(Math.round(n));
}


const TYPES: GoalType[] = ["PnL Target", "Win Rate", "Trade Count", "Profitable Days", "Risk/Reward", "Max Drawdown", "Discipline Streak", "Custom"];
const TIMEFRAMES: Timeframe[] = ["Daily", "Weekly", "Monthly", "All-Time"];
const ICONS = GOAL_GLYPHS;

interface Props {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  goals: Goal[];
  onChange: (goals: Goal[]) => void;
}

export function GoalsModal({ open, onOpenChange, goals, onChange }: Props) {
  const [type, setType] = useState<GoalType>("PnL Target");
  const [title, setTitle] = useState("");
  const [target, setTarget] = useState("1000");
  const [icon, setIcon] = useState("target");
  const [autoTrack, setAutoTrack] = useState(true);
  const [description, setDescription] = useState("");
  const [timeframe, setTimeframe] = useState<Timeframe>("Monthly");
  const [category, setCategory] = useState("Custom");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [trades, setTrades] = useState<Trade[]>([]);

  useEffect(() => {
    if (!open) return;
    const sync = () => setTrades(loadTrades(true));
    sync();
    window.addEventListener("ts-trades-change", sync);
    const offAccounts = onAccountsChange(sync);
    return () => {
      window.removeEventListener("ts-trades-change", sync);
      offAccounts();
    };
  }, [open]);

  const trackable = isAutoTrackable(type);

  // Smart defaults per goal type — title placeholder + target unit hint
  const TYPE_META: Record<GoalType, { placeholder: string; target: string; icon: string }> = {
    "PnL Target": { placeholder: "Hit $1,000 profit this month", target: "1000", icon: "wallet" },
    "Win Rate": { placeholder: "Maintain 60% win rate", target: "60", icon: "trophy" },
    "Trade Count": { placeholder: "Take 40 quality setups", target: "40", icon: "target" },
    "Profitable Days": { placeholder: "15 green days", target: "15", icon: "flame" },
    "Risk/Reward": { placeholder: "Average 2R per trade", target: "2", icon: "star" },
    "Max Drawdown": { placeholder: "Cap drawdown at $500", target: "500", icon: "shield" },
    "Discipline Streak": { placeholder: "10 clean trades in a row", target: "10", icon: "spark" },
    "Custom": { placeholder: "Watch 10 trading videos", target: "10", icon: "gem" },
  };

  // Live preview of what auto-tracking would report right now
  const preview = useMemo(
    () =>
      computeGoalProgress(
        {
          id: "preview",
          type,
          title: title || "preview",
          target: Number(target) || 0,
          autoTrack: autoTrack && trackable,
          timeframe,
          createdAt: new Date().toISOString(),
        },
        trades,
      ),
    [type, target, autoTrack, trackable, timeframe, trades, title],
  );

  function handleTypeChange(next: GoalType) {
    setType(next);
    const meta = TYPE_META[next];
    setTarget(meta.target);
    setIcon(meta.icon);
    setCategory(next === "Custom" ? "Custom" : next);
    setAutoTrack(isAutoTrackable(next));
  }

  function reset() {
    setEditingId(null);
    setType("PnL Target");
    setTitle("");
    setTarget("1000");
    setIcon("wallet");
    setAutoTrack(true);
    setDescription("");
    setTimeframe("Monthly");
    setCategory("Custom");
  }

  function startEdit(g: Goal) {
    setEditingId(g.id);
    setType(g.type);
    setTitle(g.title);
    setTarget(String(g.target));
    setIcon(glyphId(g.icon, "target"));
    setAutoTrack(g.autoTrack && isAutoTrackable(g.type));
    setDescription(g.description ?? "");
    setTimeframe(g.timeframe);
    setCategory(g.category ?? "Custom");
  }


  function create() {
    if (!title.trim()) return;
    if (editingId) {
      onChange(
        goals.map((g) =>
          g.id === editingId
            ? {
                ...g,
                type,
                title: title.trim(),
                target: Number(target) || 0,
                icon,
                autoTrack: autoTrack && trackable,
                description: description.trim() || undefined,
                timeframe,
                category,
              }
            : g,
        ),
      );
      reset();
      return;
    }
    const g: Goal = {
      id: crypto.randomUUID(),
      type,
      title: title.trim(),
      target: Number(target) || 0,
      icon,
      autoTrack: autoTrack && trackable,
      description: description.trim() || undefined,
      timeframe,
      category,
      createdAt: new Date().toISOString(),
    };
    onChange([g, ...goals]);
    reset();
  }

  function setManualProgress(id: string, value: number) {
    onChange(
      goals.map((g) => (g.id === id ? { ...g, manualProgress: Math.max(0, value) } : g)),
    );
  }

  function remove(id: string) {
    if (editingId === id) reset();
    onChange(goals.filter((g) => g.id !== id));
  }

  useEffect(() => {
    if (!open) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") onOpenChange(false);
    };

    window.addEventListener("keydown", closeOnEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [open, onOpenChange]);

  if (!open) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[100] overflow-y-auto bg-background/90 p-3 backdrop-blur-xl sm:p-5"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onOpenChange(false);
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="goals-modal-title"
        aria-describedby="goals-modal-description"
        className="relative mx-auto my-0 w-full max-w-3xl overflow-hidden rounded-xl border border-primary/30 bg-card p-5 shadow-[0_0_3.75rem_rgba(var(--theme-ui-rgb),calc(0.25*var(--glow)))] sm:p-6 goals-modal-panel"
      >

        <button
          type="button"
          aria-label="Close goals modal"
          onClick={() => onOpenChange(false)}
          className="absolute right-4 top-4 z-20 flex h-8 w-8 items-center justify-center rounded-lg border border-border/60 bg-background/70 text-muted-foreground transition-all hover:border-primary/40 hover:bg-primary/10 hover:text-primary hover:shadow-[0_0_1rem_rgba(var(--theme-ui-rgb),calc(0.3*var(--glow)))]"
        >
          <X className="h-4 w-4" />
        </button>

        {/* Ambient auras */}
        <div className="pointer-events-none absolute -top-24 -right-24 h-72 w-72 rounded-full bg-primary/20 blur-3xl goals-aura" />
        <div className="pointer-events-none absolute -bottom-24 -left-24 h-72 w-72 rounded-full bg-primary/10 blur-3xl goals-aura-2" />
        <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-primary/70 to-transparent goals-scan" />
        {/* subtle grid */}
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.04]"
          style={{
            backgroundImage:
              "linear-gradient(rgba(var(--theme-ui-rgb),0.4) 1px, transparent 1px), linear-gradient(90deg, rgba(var(--theme-ui-rgb),0.4) 1px, transparent 1px)",
            backgroundSize: "1.75rem 1.75rem",
            maskImage: "radial-gradient(ellipse at center, black 40%, transparent 80%)",
          }}
        data-theme-grid />

        <div className="relative flex flex-col space-y-1.5 pr-10 text-left">
          <div className="flex items-center gap-3">
            <div className="relative flex h-12 w-12 items-center justify-center rounded-xl border border-primary/50 bg-primary/10 text-primary shadow-[0_0_1.875rem_rgba(var(--theme-ui-rgb),calc(0.5*var(--glow)))] goals-icon-halo">
              <GoalMark className="h-6 w-6" />
              <span className="absolute inset-0 rounded-xl ring-1 ring-primary/40 goals-icon-pulse" />
            </div>
            <div>
              <h2 id="goals-modal-title" className="text-xl font-bold tracking-tight bg-gradient-to-r from-white via-primary/90 to-white bg-clip-text text-transparent">
                Manage Goals
              </h2>
              <p id="goals-modal-description" className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
                <Sparkles className="h-3 w-3 text-primary/70" />
                Set targets. Track discipline. Build your edge.
              </p>
            </div>
          </div>
        </div>

        <div className="relative space-y-5">
          {/* Current goals */}
          <section>
            <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-foreground">
              <span className="h-1.5 w-1.5 rounded-full bg-primary shadow-[0_0_0.5rem_rgba(var(--theme-ui-rgb),calc(0.8*var(--glow)))] animate-pulse" />
              Current Goals
              <span className="text-muted-foreground">({goals.length})</span>
            </div>
            {goals.length === 0 ? (
              <div className="relative overflow-hidden rounded-xl border border-dashed border-primary/30 bg-gradient-to-b from-background/40 to-primary/[0.04] py-7 text-center text-xs text-muted-foreground">
                <div className="pointer-events-none absolute left-1/2 top-1/2 h-24 w-24 -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary/10 blur-2xl goals-empty-glow" />
                <Glyph value="target" className="relative mx-auto mb-2 block h-8 w-8" />
                <div className="relative">No goals set yet. Create your first goal below!</div>
              </div>
            ) : (
              <div className="space-y-1.5">
                {goals.map((g, i) => (
                  <div
                    key={g.id}
                    className={`group relative flex flex-wrap items-center justify-between gap-2 overflow-hidden rounded-md border px-3 py-2 text-xs transition-all hover:bg-background/60 hover:shadow-[0_0_1.125rem_rgba(var(--theme-ui-rgb),calc(0.15*var(--glow)))] goals-row ${
                      editingId === g.id
                        ? "border-primary/60 bg-primary/[0.07]"
                        : "border-border/60 bg-background/40 hover:border-primary/40"
                    }`}
                    style={{ animationDelay: `${i * 50}ms` }}
                  >
                    <div className="pointer-events-none absolute inset-y-0 -left-1/2 w-1/2 skew-x-12 bg-gradient-to-r from-transparent via-primary/10 to-transparent opacity-0 group-hover:opacity-100 group-hover:animate-[goalShine_1s_ease-out]" />
                    <div className="relative flex flex-wrap items-center gap-2">
                      <Glyph value={g.icon} fallback="target" className="h-[1.125rem] w-[1.125rem] shrink-0" />
                      <span className="font-semibold text-foreground">{g.title}</span>
                      <span className="rounded-full border border-border/60 px-2 py-0.5 text-[0.625rem] text-muted-foreground">{g.type}</span>
                      <span className="rounded-full border border-primary/30 bg-primary/5 px-2 py-0.5 text-[0.625rem] text-primary/80">{g.timeframe}</span>
                      <span
                        className={`flex items-center gap-1 rounded-full border px-2 py-0.5 text-[0.625rem] ${
                          g.autoTrack && isAutoTrackable(g.type)
                            ? "border-primary/40 bg-primary/10 text-primary"
                            : "border-border/60 text-muted-foreground"
                        }`}
                      >
                        {g.autoTrack && isAutoTrackable(g.type) ? (
                          <>
                            <Zap className="h-2.5 w-2.5" /> Auto
                          </>
                        ) : (
                          "Manual"
                        )}
                      </span>
                      {g.autoTrack && isAutoTrackable(g.type) && (
                        <span className="font-mono text-[0.625rem] text-foreground/80">
                          {formatGoalValue(computeGoalProgress(g, trades).current, g.type)}
                          <span className="text-muted-foreground/60"> / </span>
                          {formatGoalValue(g.target, g.type)}
                          <span className="ml-1 text-primary">
                            ({Math.round(computeGoalProgress(g, trades).pct * 100)}%)
                          </span>
                        </span>
                      )}
                    </div>
                    <div className="relative flex items-center gap-1.5">
                      {(!g.autoTrack || !isAutoTrackable(g.type)) && (

                        <div className="flex items-center gap-1 rounded-md border border-border/60 bg-background/60 px-1 py-0.5">
                          <button
                            type="button"
                            aria-label="Decrease progress"
                            onClick={() => setManualProgress(g.id, (g.manualProgress ?? 0) - 1)}
                            className="flex h-5 w-5 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary"
                          >
                            −
                          </button>
                          <input
                            type="number"
                            value={g.manualProgress ?? 0}
                            onChange={(e) => setManualProgress(g.id, Number(e.target.value) || 0)}
                            className="w-14 bg-transparent text-center font-mono text-[0.6875rem] text-foreground outline-none"
                          />
                          <span className="text-[0.625rem] text-muted-foreground">/ {g.target}</span>
                          <button
                            type="button"
                            aria-label="Increase progress"
                            onClick={() => setManualProgress(g.id, (g.manualProgress ?? 0) + 1)}
                            className="flex h-5 w-5 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary"
                          >
                            +
                          </button>
                        </div>
                      )}
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label="Edit goal"
                        onClick={() => (editingId === g.id ? reset() : startEdit(g))}
                        className="h-7 w-7 text-muted-foreground hover:bg-primary/10 hover:text-primary"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button size="icon" variant="ghost" aria-label="Delete goal" onClick={() => remove(g.id)} className="h-7 w-7 text-muted-foreground hover:text-destructive hover:bg-destructive/10 hover:shadow-[0_0_0.875rem_rgba(239,68,68,0.4)] transition-all">
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Create new */}
          <section className="relative overflow-hidden rounded-xl border border-primary/20 bg-gradient-to-b from-background/40 to-primary/[0.03] p-5 shadow-[inset_0_0_1.875rem_rgba(var(--theme-ui-rgb),calc(0.05*var(--glow)))]">
            <div className="pointer-events-none absolute -top-16 -right-16 h-40 w-40 rounded-full bg-primary/10 blur-3xl goals-aura" />
            <div className="relative mb-4 flex items-center gap-2 text-sm font-semibold text-foreground">
              {editingId ? <Pencil className="h-4 w-4 text-primary" /> : <Plus className="h-4 w-4 text-primary" />}
              {editingId ? "Edit Goal" : "Create New Goal"}
            </div>
            <div className="relative grid gap-4 sm:grid-cols-2">
              <div className="space-y-2 sm:col-span-2">
                <Label>Goal Type</Label>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {TYPES.map((t) => {
                    const active = type === t;
                    const meta = TYPE_META[t];
                    return (
                      <button
                        key={t}
                        type="button"
                        onClick={() => handleTypeChange(t)}
                        className={`group relative overflow-hidden rounded-lg border px-3 py-2.5 text-left text-xs font-semibold transition-all duration-200 hover:-translate-y-0.5 ${
                          active
                            ? "border-primary bg-primary/15 text-primary shadow-[0_0_1.25rem_rgba(var(--theme-ui-rgb),calc(0.45*var(--glow)))]"
                            : "border-border/60 bg-background/50 text-muted-foreground hover:border-primary/40 hover:text-foreground hover:shadow-[0_0_0.875rem_rgba(var(--theme-ui-rgb),calc(0.2*var(--glow)))]"
                        }`}
                      >
                        {active && (
                          <span className="pointer-events-none absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/25 to-transparent animate-[goalShine_1.2s_ease-out]" />
                        )}
                        <span className="relative flex items-center gap-1.5">
                          <Glyph value={meta.icon} className="h-4 w-4 shrink-0" />
                          <span className="truncate">{t}</span>
                        </span>
                      </button>
                    );
                  })}
                </div>
                <div className="text-[0.625rem] text-muted-foreground">
                  Selected: <span className="text-primary">{type}</span> — {TYPE_META[type].placeholder}
                </div>
              </div>
              <div className="space-y-1.5">
                <Label>Tracking Method</Label>
                <div
                  className={`flex items-center justify-between rounded-md border px-3 py-2 transition-colors ${
                    trackable
                      ? "border-border/60 bg-background/60 hover:border-primary/40"
                      : "border-border/40 bg-background/40 opacity-70"
                  }`}
                >
                  <span className="flex items-center gap-1.5 text-xs">
                    <Zap className={`h-3.5 w-3.5 transition-colors ${autoTrack && trackable ? "text-primary" : "text-muted-foreground"}`} />
                    Auto-track from trades
                  </span>
                  <Switch
                    checked={autoTrack && trackable}
                    disabled={!trackable}
                    onCheckedChange={setAutoTrack}
                  />
                </div>
                <div className="text-[0.625rem] text-muted-foreground">
                  {!trackable
                    ? "Custom goals can't be derived from trades — update progress manually."
                    : autoTrack
                      ? `Live from your ${timeframe.toLowerCase()} trades: ${formatGoalValue(preview.current, type)} / ${formatGoalValue(Number(target) || 0, type)} (${Math.round(preview.pct * 100)}%)`
                      : "You manually update progress."}
                </div>
              </div>

              <div className="space-y-1.5">
                <Label>Target Value</Label>
                <Input
                  type="number"
                  value={target}
                  onChange={(e) => setTarget(e.target.value)}
                  className="border-border/60 bg-background/60 focus-visible:border-primary/50 focus-visible:shadow-[0_0_1.125rem_rgba(var(--theme-ui-rgb),calc(0.25*var(--glow)))] font-mono transition-all"
                />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label>Goal Title</Label>
                <Input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={TYPE_META[type].placeholder}
                  className="border-border/60 bg-background/60 focus-visible:border-primary/50 focus-visible:shadow-[0_0_1.125rem_rgba(var(--theme-ui-rgb),calc(0.25*var(--glow)))] transition-all"
                />
              </div>

              <div className="space-y-1.5">
                <Label>Timeframe</Label>
                <Select value={timeframe} onValueChange={(v) => setTimeframe(v as Timeframe)}>
                  <SelectTrigger className="border-border/60 bg-background/60 hover:border-primary/40 transition-colors"><SelectValue /></SelectTrigger>
                  <SelectContent className="z-[200]">
                    {TIMEFRAMES.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label>Icon</Label>
                <div className="flex flex-wrap gap-1.5">
                  {ICONS.map((e) => (
                    <button
                      key={e}
                      type="button"
                      onClick={() => setIcon(e)}
                      aria-label={e}
                      className={`flex h-10 w-10 items-center justify-center rounded-xl border transition-all duration-200 hover:scale-105 ${
                        glyphId(icon, "target") === e
                          ? "border-primary bg-primary/15 shadow-[0_0_1.125rem_rgba(var(--theme-ui-rgb),calc(0.5*var(--glow)))] scale-110"
                          : "border-border/60 bg-background/40 hover:border-primary/40 hover:bg-primary/5"
                      }`}
                    >
                      <Glyph value={e} className="h-5 w-5" />
                    </button>
                  ))}
                </div>
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label>How will you track this?</Label>
                <Textarea
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  rows={3}
                  placeholder="e.g. Manually log each YouTube video watched"
                  className="border-border/60 bg-background/60 focus-visible:border-primary/50 focus-visible:shadow-[0_0_1.125rem_rgba(var(--theme-ui-rgb),calc(0.25*var(--glow)))] transition-all"
                />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label>Category</Label>
                <Input
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  placeholder="Custom"
                  className="border-border/60 bg-background/60 focus-visible:border-primary/50 focus-visible:shadow-[0_0_1.125rem_rgba(var(--theme-ui-rgb),calc(0.25*var(--glow)))] transition-all"
                />
              </div>
            </div>
            <div className="relative mt-5 flex justify-end gap-2">
              <Button
                variant="outline"
                onClick={() => (editingId ? reset() : onOpenChange(false))}
                className="border-border/60 hover:bg-background/60"
              >
                {editingId ? "Cancel Edit" : "Cancel"}
              </Button>
              <Button
                onClick={create}
                disabled={!title.trim()}
                className="relative overflow-hidden gap-2 bg-primary text-primary-foreground shadow-[0_0_1.75rem_rgba(var(--theme-ui-rgb),calc(0.5*var(--glow)))] hover:shadow-[0_0_2.75rem_rgba(var(--theme-ui-rgb),calc(0.75*var(--glow)))] hover:bg-primary transition-all goals-cta disabled:opacity-50 disabled:shadow-none"
              >
                <span className="pointer-events-none absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/30 to-transparent goals-cta-shine" />
                {editingId ? <Check className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
                {editingId ? "Save Changes" : "Create Goal"}
              </Button>
            </div>
          </section>
        </div>
      </div>
    </div>,
    document.body,
  );
}
