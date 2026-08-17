import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";
import {
  ArrowDown,
  ArrowUp,
  Check,
  Plus,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import {
  buildStarterRules,
  loadDisciplineSettings,
  loadRules,
  onDisciplineChange,
  saveDisciplineSettings,
  saveRules,
  type DisciplineRule,
} from "@/lib/discipline";

export function DisciplineSection() {
  const [rules, setRules] = useState<DisciplineRule[]>([]);
  const [strictMode, setStrictMode] = useState(true);
  const [newLabel, setNewLabel] = useState("");
  const [newCritical, setNewCritical] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editLabel, setEditLabel] = useState("");

  useEffect(() => {
    const sync = () => {
      setRules(loadRules());
      setStrictMode(loadDisciplineSettings().strictMode);
    };
    sync();
    return onDisciplineChange(sync);
  }, []);

  function commit(next: DisciplineRule[]) {
    setRules(next.map((r, i) => ({ ...r, sortOrder: i })));
    saveRules(next);
  }

  function addRule() {
    const label = newLabel.trim();
    if (label.length < 3) {
      toast.error("Give the rule a clear name (3+ characters).");
      return;
    }
    commit([
      ...rules,
      {
        id: crypto.randomUUID(),
        label,
        isCritical: newCritical,
        sortOrder: rules.length,
        active: true,
        createdAt: new Date().toISOString(),
      },
    ]);
    setNewLabel("");
    setNewCritical(false);
    toast.success("Rule added");
  }

  function move(index: number, dir: -1 | 1) {
    const target = index + dir;
    if (target < 0 || target >= rules.length) return;
    const next = [...rules];
    [next[index], next[target]] = [next[target], next[index]];
    commit(next);
  }

  function saveEdit(id: string) {
    const label = editLabel.trim();
    if (label.length < 3) {
      toast.error("Rule name must be at least 3 characters.");
      return;
    }
    commit(rules.map((r) => (r.id === id ? { ...r, label } : r)));
    setEditingId(null);
    toast.success("Rule updated");
  }

  return (
    <div className="space-y-5">
      {/* Header card */}
      <section className="relative overflow-hidden rounded-2xl border border-border/60 bg-card/60 p-6 backdrop-blur">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 h-px"
          style={{
            background:
              "linear-gradient(90deg, transparent, rgba(var(--theme-ui-rgb),0.7), transparent)",
          }}
        />
        <div
          aria-hidden
          className="pointer-events-none absolute -right-24 -top-24 h-64 w-64 rounded-full"
          style={{
            background:
              "radial-gradient(closest-side, rgba(var(--theme-ui-rgb),0.16), transparent 70%)",
          }}
        />
        <div className="relative flex items-start gap-3">
          <div className="icon-halo h-11 w-11 shrink-0">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-bold tracking-tight text-foreground">
              Post-Trade Discipline Checklist
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              Write the rules you actually trade by. After every trade you tick them off — follow
              them all and your streak grows. Mark a rule <strong>Critical</strong> to make it
              non-negotiable.
            </p>
          </div>
        </div>

        <div className="relative mt-5 flex items-start justify-between gap-3 rounded-xl border border-border/60 bg-background/40 p-4">
          <div className="min-w-0">
            <Label className="text-sm font-semibold text-foreground">Strict mode</Label>
            <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
              {strictMode
                ? "Every rule must be followed for a trade to count as clean."
                : "Only Critical rules must be followed for a trade to count as clean."}
            </p>
          </div>
          <Switch
            checked={strictMode}
            onCheckedChange={(v) => {
              setStrictMode(v);
              saveDisciplineSettings({ strictMode: v });
            }}
          />
        </div>
      </section>

      {/* Rules list */}
      <section className="rounded-2xl border border-border/60 bg-card/60 p-6 backdrop-blur">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold uppercase tracking-widest text-muted-foreground">
            Your rules ({rules.length})
          </h3>
          {rules.length === 0 && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                commit(buildStarterRules());
                toast.success("Starter checklist added");
              }}
              className="gap-1.5 border-primary/40 text-primary hover:bg-primary/10"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Load starter set
            </Button>
          )}
        </div>

        {rules.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border/60 bg-background/40 p-8 text-center text-sm text-muted-foreground">
            No rules yet. Add your first one below.
          </div>
        ) : (
          <div className="space-y-2">
            {rules.map((rule, i) => (
              <div
                key={rule.id}
                className={`flex flex-wrap items-center gap-2 rounded-xl border p-3 transition-colors sm:flex-nowrap ${
                  rule.active
                    ? "border-border/60 bg-background/40"
                    : "border-border/40 bg-background/20 opacity-60"
                }`}
              >
                <div className="flex shrink-0 flex-col gap-0.5">
                  <button
                    type="button"
                    onClick={() => move(i, -1)}
                    disabled={i === 0}
                    aria-label="Move rule up"
                    className="rounded p-0.5 text-muted-foreground transition-colors hover:text-primary disabled:opacity-30"
                  >
                    <ArrowUp className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => move(i, 1)}
                    disabled={i === rules.length - 1}
                    aria-label="Move rule down"
                    className="rounded p-0.5 text-muted-foreground transition-colors hover:text-primary disabled:opacity-30"
                  >
                    <ArrowDown className="h-3 w-3" />
                  </button>
                </div>

                {editingId === rule.id ? (
                  <>
                    <Input
                      value={editLabel}
                      onChange={(e) => setEditLabel(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          saveEdit(rule.id);
                        }
                        if (e.key === "Escape") setEditingId(null);
                      }}
                      maxLength={120}
                      autoFocus
                      className="min-w-0 flex-1 bg-background/70"
                    />
                    <Button size="icon" variant="ghost" onClick={() => saveEdit(rule.id)} aria-label="Save rule" className="h-8 w-8 text-primary">
                      <Check className="h-4 w-4" />
                    </Button>
                    <Button size="icon" variant="ghost" onClick={() => setEditingId(null)} aria-label="Cancel edit" className="h-8 w-8">
                      <X className="h-4 w-4" />
                    </Button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(rule.id);
                        setEditLabel(rule.label);
                      }}
                      className="min-w-0 flex-1 text-left"
                    >
                      <span className="block truncate text-sm font-medium text-foreground">
                        {rule.label}
                      </span>
                      <span className="text-[10px] uppercase tracking-wider text-muted-foreground">
                        Tap to rename
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        commit(
                          rules.map((r) =>
                            r.id === rule.id ? { ...r, isCritical: !r.isCritical } : r,
                          ),
                        )
                      }
                      aria-pressed={rule.isCritical}
                      className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-1 text-[10px] font-bold uppercase tracking-wider transition-all ${
                        rule.isCritical
                          ? "border-destructive/50 bg-destructive/15 text-destructive"
                          : "border-border/60 bg-background/60 text-muted-foreground hover:border-destructive/40 hover:text-destructive"
                      }`}
                    >
                      <ShieldAlert className="h-3 w-3" /> Critical
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        commit(rules.map((r) => (r.id === rule.id ? { ...r, active: !r.active } : r)))
                      }
                      className="shrink-0 rounded-full border border-border/60 bg-background/60 px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground transition-colors hover:border-primary/40 hover:text-primary"
                    >
                      {rule.active ? "Active" : "Paused"}
                    </button>

                    <Button
                      size="icon"
                      variant="ghost"
                      onClick={() => {
                        commit(rules.filter((r) => r.id !== rule.id));
                        toast.success("Rule deleted");
                      }}
                      aria-label="Delete rule"
                      className="h-8 w-8 shrink-0 text-muted-foreground hover:text-destructive"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </>
                )}
              </div>
            ))}
          </div>
        )}

        {/* Add rule */}
        <div className="mt-5 border-t border-border/50 pt-5">
          <Label htmlFor="new-rule" className="text-sm font-semibold text-foreground">
            Add a rule
          </Label>
          <div className="mt-2 flex flex-col gap-2 sm:flex-row">
            <Input
              id="new-rule"
              value={newLabel}
              onChange={(e) => setNewLabel(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  addRule();
                }
              }}
              placeholder="e.g. I waited for the London open before entering"
              maxLength={120}
              className="flex-1 bg-background/70"
            />
            <button
              type="button"
              onClick={() => setNewCritical((v) => !v)}
              aria-pressed={newCritical}
              className={`inline-flex shrink-0 items-center justify-center gap-1 rounded-md border px-3 py-2 text-[11px] font-bold uppercase tracking-wider transition-all ${
                newCritical
                  ? "border-destructive/50 bg-destructive/15 text-destructive"
                  : "border-border/60 bg-background/60 text-muted-foreground hover:text-destructive"
              }`}
            >
              <ShieldAlert className="h-3.5 w-3.5" /> Critical
            </button>
            <Button onClick={addRule} className="gap-1.5 sm:min-w-[110px]">
              <Plus className="h-4 w-4" /> Add
            </Button>
          </div>
        </div>
      </section>
    </div>
  );
}
