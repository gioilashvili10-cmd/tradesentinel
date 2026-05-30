import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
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
import { Trash2 } from "lucide-react";
import type { Goal, GoalType, Timeframe } from "@/lib/goals";

const TYPES: GoalType[] = ["PnL Target", "Win Rate", "Trade Count", "Profitable Days", "Risk/Reward", "Max Drawdown", "Custom"];
const TIMEFRAMES: Timeframe[] = ["Daily", "Weekly", "Monthly", "All-Time"];
const ICONS = ["🎯", "💰", "🔥", "🏆", "⭐", "🚀", "💎", "🛡️"];

interface Props {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  goals: Goal[];
  onChange: (goals: Goal[]) => void;
}

export function GoalsModal({ open, onOpenChange, goals, onChange }: Props) {
  const [type, setType] = useState<GoalType>("Custom");
  const [title, setTitle] = useState("");
  const [target, setTarget] = useState("10");
  const [icon, setIcon] = useState("🎯");
  const [autoTrack, setAutoTrack] = useState(false);
  const [description, setDescription] = useState("");
  const [timeframe, setTimeframe] = useState<Timeframe>("Monthly");
  const [category, setCategory] = useState("Custom");

  function reset() {
    setType("Custom");
    setTitle("");
    setTarget("10");
    setIcon("🎯");
    setAutoTrack(false);
    setDescription("");
    setTimeframe("Monthly");
    setCategory("Custom");
  }

  function create() {
    if (!title.trim()) return;
    const g: Goal = {
      id: crypto.randomUUID(),
      type,
      title: title.trim(),
      target: Number(target) || 0,
      icon,
      autoTrack,
      description: description.trim() || undefined,
      timeframe,
      category,
      createdAt: new Date().toISOString(),
    };
    onChange([g, ...goals]);
    reset();
  }

  function remove(id: string) {
    onChange(goals.filter((g) => g.id !== id));
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto border-primary/20 bg-[#0B0B0F] sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <span className="text-2xl">🎯</span>
            Manage Goals
          </DialogTitle>
          <DialogDescription>
            Create and track your trading and personal development goals. Mix auto-tracked trading goals with custom manual goals.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5">
          {/* Current goals */}
          <section>
            <div className="mb-2 text-sm font-semibold text-foreground">
              Current Goals <span className="ml-1 text-muted-foreground">({goals.length})</span>
            </div>
            {goals.length === 0 ? (
              <div className="rounded-lg border border-dashed border-border/60 bg-background/40 py-6 text-center text-xs text-muted-foreground">
                <span className="mb-1 block text-2xl">🎯</span>
                No goals set yet. Create your first goal below!
              </div>
            ) : (
              <div className="space-y-1.5">
                {goals.map((g) => (
                  <div key={g.id} className="flex items-center justify-between rounded-md border border-border/60 bg-background/40 px-3 py-2 text-xs">
                    <div className="flex items-center gap-2">
                      <span className="text-base">{g.icon}</span>
                      <span className="font-semibold text-foreground">{g.title}</span>
                      <span className="rounded-full border border-border/60 px-2 py-0.5 text-[10px] text-muted-foreground">{g.type}</span>
                      <span className="rounded-full border border-border/60 px-2 py-0.5 text-[10px] text-muted-foreground">{g.timeframe}</span>
                    </div>
                    <Button size="icon" variant="ghost" onClick={() => remove(g.id)} className="h-7 w-7 text-muted-foreground hover:text-destructive">
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Create new */}
          <section className="rounded-lg border border-border/60 bg-background/30 p-4">
            <div className="mb-3 text-sm font-semibold text-foreground">Create New Goal</div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Goal Type</Label>
                <Select value={type} onValueChange={(v) => setType(v as GoalType)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {TYPES.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}
                  </SelectContent>
                </Select>
                <div className="text-[10px] text-muted-foreground">Create your own custom goal</div>
              </div>
              <div className="space-y-1.5">
                <Label>Tracking Method</Label>
                <div className="flex items-center justify-between rounded-md border border-border/60 bg-background/40 px-3 py-2">
                  <span className="text-xs">Auto-track from trades</span>
                  <Switch checked={autoTrack} onCheckedChange={setAutoTrack} />
                </div>
                <div className="text-[10px] text-muted-foreground">
                  {autoTrack ? "Progress updates automatically." : "You manually update progress."}
                </div>
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label>Goal Title</Label>
                <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Watch 10 trading videos" />
              </div>
              <div className="space-y-1.5">
                <Label>Target Value</Label>
                <Input type="number" value={target} onChange={(e) => setTarget(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label>Timeframe</Label>
                <Select value={timeframe} onValueChange={(v) => setTimeframe(v as Timeframe)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {TIMEFRAMES.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label>Icon (Optional)</Label>
                <div className="flex flex-wrap gap-1.5">
                  {ICONS.map((e) => (
                    <button
                      key={e}
                      type="button"
                      onClick={() => setIcon(e)}
                      className={`flex h-9 w-9 items-center justify-center rounded-md border text-lg ${
                        icon === e ? "border-primary bg-primary/15 shadow-[0_0_12px_rgba(0,255,102,0.3)]" : "border-border/60 bg-background/40"
                      }`}
                    >
                      {e}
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
                />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label>Category</Label>
                <Input value={category} onChange={(e) => setCategory(e.target.value)} placeholder="Custom" />
              </div>
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
              <Button onClick={create} className="bg-primary text-primary-foreground shadow-[0_0_22px_rgba(0,255,102,0.35)] hover:bg-primary/90">
                Create Goal
              </Button>
            </div>
          </section>
        </div>
      </DialogContent>
    </Dialog>
  );
}
