import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { X, Plus, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { CONFLUENCES, SESSIONS, type Confluence, type Direction, type Session } from "@/lib/trades";
import { STRATEGY_EMOJIS, type Strategy } from "@/lib/strategies";

interface Props {
  strategy?: Strategy;
  open: boolean;
  onClose: () => void;
  onSave: (s: Omit<Strategy, "id" | "createdAt" | "updatedAt" | "active">) => void;
  onUpdate?: (s: Strategy) => void;
}

export function StrategyForm({ strategy, open, onClose, onSave, onUpdate }: Props) {
  const isEdit = !!strategy;
  const [name, setName] = useState("");
  const [icon, setIcon] = useState<string>("🎯");
  const [ticker, setTicker] = useState("");
  const [direction, setDirection] = useState<Direction>("Long");
  const [session, setSession] = useState<Session>("London");
  const [defaultRisk, setDefaultRisk] = useState("");
  const [defaultRR, setDefaultRR] = useState("");
  const [confluences, setConfluences] = useState<Confluence[]>([]);
  const [tags, setTags] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState("");
  const [notes, setNotes] = useState("");
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);

  useEffect(() => {
    if (!strategy) {
      setName("");
      setIcon("🎯");
      setTicker("");
      setDirection("Long");
      setSession("London");
      setDefaultRisk("");
      setDefaultRR("");
      setConfluences([]);
      setTags([]);
      setTagInput("");
      setNotes("");
      return;
    }
    setName(strategy.name);
    setIcon(strategy.icon ?? "🎯");
    setTicker(strategy.ticker ?? "");
    setDirection(strategy.direction ?? "Long");
    setSession(strategy.session ?? "London");
    setDefaultRisk(strategy.defaultRisk ? String(strategy.defaultRisk) : "");
    setDefaultRR(strategy.defaultRR ? String(strategy.defaultRR) : "");
    setConfluences(strategy.confluences ?? []);
    setTags(strategy.tags ?? []);
    setNotes(strategy.notes ?? "");
  }, [strategy, open]);

  function toggleConfluence(c: Confluence) {
    setConfluences((prev) =>
      prev.includes(c) ? prev.filter((x) => x !== c) : [...prev, c],
    );
  }

  function addTag() {
    const raw = tagInput.trim();
    if (!raw) return;
    const formatted = raw.startsWith("#") ? raw : `#${raw}`;
    if (tags.includes(formatted)) {
      setTagInput("");
      return;
    }
    setTags((prev) => [...prev, formatted]);
    setTagInput("");
  }

  function removeTag(tag: string) {
    setTags((prev) => prev.filter((t) => t !== tag));
  }

  function submit() {
    if (!name.trim()) return toast.error("Strategy name is required");
    const payload = {
      name: name.trim(),
      icon,
      ticker: ticker.trim().toUpperCase() || undefined,
      direction,
      session,
      defaultRisk: defaultRisk ? Number(defaultRisk) : undefined,
      defaultRR: defaultRR ? Number(defaultRR) : undefined,
      confluences: confluences.length ? confluences : undefined,
      tags: tags.length ? tags : undefined,
      notes: notes.trim() || undefined,
    };
    if (isEdit && strategy && onUpdate) {
      onUpdate({ ...strategy, ...payload });
    } else {
      onSave(payload);
    }
    onClose();
  }

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto border-border/60 bg-card">
        <DialogHeader>
          <DialogTitle className="text-foreground">
            {isEdit ? "Edit Strategy" : "Add New Strategy"}
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4 pt-2">
          {/* Name + Icon */}
          <div className="flex items-center gap-3">
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowEmojiPicker(!showEmojiPicker)}
                className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10 text-2xl ring-1 ring-primary/20 transition-transform hover:scale-105"
                style={{ boxShadow: "0 0 18px rgba(var(--theme-ui-rgb),0.15)" }}
              >
                {icon}
              </button>
              {showEmojiPicker && (
                <div className="absolute left-0 top-full z-50 mt-2 w-56 rounded-xl border border-border/60 bg-card p-3 shadow-xl">
                  <div className="grid grid-cols-6 gap-1.5">
                    {STRATEGY_EMOJIS.map((e) => (
                      <button
                        key={e}
                        type="button"
                        onClick={() => {
                          setIcon(e);
                          setShowEmojiPicker(false);
                        }}
                        className="flex h-8 w-8 items-center justify-center rounded-md text-lg hover:bg-primary/10"
                      >
                        {e}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
            <div className="flex-1 space-y-1.5">
              <Label htmlFor="strategy-name">Strategy Name</Label>
              <Input
                id="strategy-name"
                placeholder="e.g. ES FVG Breakout"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={40}
              />
            </div>
          </div>

          {/* Ticker + Direction + Session */}
          <div className="grid grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="ticker">Ticker</Label>
              <Input
                id="ticker"
                placeholder="ES, NQ..."
                value={ticker}
                onChange={(e) => setTicker(e.target.value.toUpperCase())}
                maxLength={12}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Direction</Label>
              <Select value={direction} onValueChange={(v) => setDirection(v as Direction)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Long">Long</SelectItem>
                  <SelectItem value="Short">Short</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Session</Label>
              <Select value={session} onValueChange={(v) => setSession(v as Session)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>

                  {SESSIONS.map((s) => (
                    <SelectItem key={s} value={s}>
                      {s}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Defaults */}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="defaultRisk">Default Risk ($)</Label>
              <Input
                id="defaultRisk"
                type="number"
                inputMode="decimal"
                step="0.01"
                placeholder="100"
                value={defaultRisk}
                onChange={(e) => setDefaultRisk(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="defaultRR">Target R:R</Label>
              <Input
                id="defaultRR"
                type="number"
                inputMode="decimal"
                step="0.01"
                placeholder="2.0"
                value={defaultRR}
                onChange={(e) => setDefaultRR(e.target.value)}
              />
            </div>
          </div>

          {/* Confluences */}
          <div className="space-y-2">
            <Label>Confluences</Label>
            <div className="flex flex-wrap gap-2">
              {CONFLUENCES.map((c) => {
                const active = confluences.includes(c);
                return (
                  <button
                    key={c}
                    type="button"
                    onClick={() => toggleConfluence(c)}
                    className={`rounded-full border px-3 py-1 text-[11px] font-medium transition-colors ${
                      active
                        ? "border-primary bg-primary/15 text-primary shadow-[0_0_10px_rgba(var(--theme-ui-rgb),0.25)]"
                        : "border-border bg-muted/40 text-foreground/70 hover:border-primary/40 hover:text-foreground"
                    }`}
                  >
                    {c}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Tags */}
          <div className="space-y-2">
            <Label>Tags</Label>
            <div className="flex flex-wrap gap-2">
              {tags.map((tag) => (
                <span
                  key={tag}
                  className="inline-flex items-center gap-1 rounded-full border border-primary bg-primary/15 px-3 py-1 text-[11px] font-medium text-primary"
                >
                  {tag}
                  <button
                    type="button"
                    onClick={() => removeTag(tag)}
                    className="ml-0.5 inline-flex h-3.5 w-3.5 items-center justify-center rounded-full text-primary/70 hover:text-primary"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
            <div className="flex gap-2">
              <Input
                value={tagInput}
                onChange={(e) => setTagInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addTag();
                  }
                }}
                placeholder="Add tag (e.g. Scalp)"
                maxLength={24}
                className="flex-1"
              />
              <Button type="button" variant="outline" onClick={addTag} className="gap-1">
                <Plus className="h-3.5 w-3.5" /> Add
              </Button>
            </div>
          </div>

          {/* Notes */}
          <div className="space-y-1.5">
            <Label htmlFor="notes">Setup Notes</Label>
            <Textarea
              id="notes"
              placeholder="Entry criteria, invalidation, management rules..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={3}
              maxLength={500}
            />
          </div>
        </div>

        <div className="mt-5 flex gap-2">
          <Button variant="outline" className="flex-1" onClick={onClose}>
            Cancel
          </Button>
          <Button className="flex-1 gap-2" onClick={submit}>
            <Sparkles className="h-4 w-4" />
            {isEdit ? "Save Changes" : "Create Strategy"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
