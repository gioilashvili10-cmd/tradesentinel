import { useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/lib/island-toast";
import { Check, CheckCircle2, Flame, ShieldAlert, Settings2, X } from "lucide-react";
import type { Trade } from "@/lib/trades";
import {
  activeRules,
  isCompliant,
  loadDisciplineSettings,
  reviewForTrade,
  saveReview,
  type DisciplineRule,
  type TradeReview,
} from "@/lib/discipline";

interface Props {
  /** The trade being reviewed. Modal is open while this is non-null. */
  trade: Trade | null;
  onClose: () => void;
  /** Fired after a review is saved, with the resulting compliance. */
  onSaved?: (compliant: boolean) => void;
}

export function PostTradeChecklist({ trade, onClose, onSaved }: Props) {
  const open = !!trade;
  const [rules, setRules] = useState<DisciplineRule[]>([]);
  const [followed, setFollowed] = useState<Set<string>>(new Set());
  const [reflection, setReflection] = useState("");
  const [strictMode, setStrictMode] = useState(true);
  const [existing, setExisting] = useState<TradeReview | null>(null);

  useEffect(() => {
    if (!trade) return;
    const list = activeRules();
    setRules(list);
    setStrictMode(loadDisciplineSettings().strictMode);
    const prev = reviewForTrade(trade.id);
    setExisting(prev);
    setFollowed(new Set(prev?.followedRuleIds ?? []));
    setReflection(prev?.reflection ?? "");
  }, [trade]);

  const allFollowed = rules.length > 0 && rules.every((r) => followed.has(r.id));

  const preview = useMemo(() => {
    const broken = rules.filter((r) => !followed.has(r.id)).map((r) => r.id);
    const draft: TradeReview = {
      id: existing?.id ?? "preview",
      tradeId: trade?.id ?? "",
      followedRuleIds: [...followed],
      brokenRuleIds: broken,
      compliant: false,
      createdAt: new Date().toISOString(),
    };
    return {
      broken,
      compliant: isCompliant(draft, rules, strictMode),
    };
  }, [rules, followed, strictMode, existing, trade]);

  function toggle(id: string) {
    setFollowed((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function handleSave() {
    if (!trade) return;
    const brokenIds = rules.filter((r) => !followed.has(r.id)).map((r) => r.id);
    const review: TradeReview = {
      id: existing?.id ?? crypto.randomUUID(),
      tradeId: trade.id,
      followedRuleIds: rules.filter((r) => followed.has(r.id)).map((r) => r.id),
      brokenRuleIds: brokenIds,
      reflection: reflection.trim() || undefined,
      compliant: preview.compliant,
      createdAt: existing?.createdAt ?? new Date().toISOString(),
    };
    saveReview(review);
    if (preview.compliant) {
      toast.success("Clean execution logged", { description: "Your discipline streak grew." });
    } else {
      toast.info(`${brokenIds.length} rule${brokenIds.length === 1 ? "" : "s"} broken`, {
        description: "Logged honestly — that's how the data gets useful.",
      });
    }
    onSaved?.(preview.compliant);
    onClose();
  }

  if (!trade) return null;

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] w-[min(96vw,38.75rem)] max-w-none overflow-y-auto border-border/60 bg-card/95 p-0 backdrop-blur-xl sm:rounded-2xl">
        <DialogHeader className="border-b border-border/60 px-6 py-5">
          <div className="flex items-start gap-3">
            <div className="icon-halo h-11 w-11 shrink-0">
              <Flame className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <DialogTitle className="text-lg font-bold tracking-tight">
                Did you follow your rules?
              </DialogTitle>
              <p className="mt-1 text-xs text-muted-foreground">
                {trade.ticker} · {trade.direction} · {trade.status}. Answer honestly — this is what
                builds your streak and your edge report.
              </p>
            </div>
          </div>
        </DialogHeader>

        <div className="space-y-4 px-6 py-5">
          {rules.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border/60 bg-background/40 p-6 text-center">
              <p className="text-sm text-muted-foreground">
                You haven't created any rules yet.
              </p>
              <Link
                to="/discipline"
                onClick={onClose}
                className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-primary/40 bg-primary/10 px-3 py-1.5 text-xs font-semibold text-primary hover:bg-primary/20"
              >
                <Settings2 className="h-3.5 w-3.5" /> Create your checklist
              </Link>
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[0.6875rem] font-semibold uppercase tracking-widest text-muted-foreground">
                  {followed.size}/{rules.length} followed
                </span>
                <button
                  type="button"
                  onClick={() => setFollowed(new Set(rules.map((r) => r.id)))}
                  className="inline-flex items-center gap-1.5 rounded-full border border-primary/40 bg-primary/10 px-3 py-1 text-[0.6875rem] font-semibold uppercase tracking-wider text-primary transition-all hover:bg-primary/20 hover:shadow-[0_0_1.125rem_-0.375rem_rgba(var(--theme-ui-rgb),calc(0.7*var(--glow)))]"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" /> All followed
                </button>
              </div>

              <div className="space-y-2">
                {rules.map((rule, i) => {
                  const on = followed.has(rule.id);
                  return (
                    <button
                      key={rule.id}
                      type="button"
                      onClick={() => toggle(rule.id)}
                      aria-pressed={on}
                      style={{ animationDelay: `${i * 35}ms` }}
                      className={`cal-pop flex w-full items-center gap-3 rounded-xl border p-3 text-left transition-all ${
                        on
                          ? "border-primary/50 bg-primary/[0.07] shadow-[0_0_1.375rem_-0.625rem_rgba(var(--theme-ui-rgb),calc(0.8*var(--glow)))]"
                          : "border-border/60 bg-background/40 hover:border-primary/30"
                      }`}
                    >
                      <span
                        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md border transition-all ${
                          on
                            ? "border-primary bg-primary/20 text-primary"
                            : "border-border/70 bg-background/60 text-transparent"
                        }`}
                      >
                        <Check className="h-3.5 w-3.5" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span
                          className={`block text-sm font-medium ${
                            on ? "text-foreground" : "text-foreground/80"
                          }`}
                        >
                          {rule.label}
                        </span>
                        {rule.isCritical && (
                          <span className="mt-1 inline-flex items-center gap-1 rounded-full border border-destructive/40 bg-destructive/10 px-1.5 py-[1px] text-[0.5625rem] font-bold uppercase tracking-wider text-destructive">
                            <ShieldAlert className="h-2.5 w-2.5" /> Critical
                          </span>
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="space-y-2">
                <label
                  htmlFor="reflection"
                  className="text-[0.6875rem] font-semibold uppercase tracking-widest text-muted-foreground"
                >
                  Reflection (optional)
                </label>
                <Textarea
                  id="reflection"
                  rows={3}
                  maxLength={400}
                  value={reflection}
                  onChange={(e) => setReflection(e.target.value)}
                  placeholder="What was going through your head on this one?"
                />
              </div>

              <div
                className={`flex items-center gap-2 rounded-xl border p-3 text-xs ${
                  preview.compliant
                    ? "border-primary/40 bg-primary/[0.06] text-primary"
                    : "border-destructive/40 bg-destructive/[0.06] text-destructive"
                }`}
              >
                {preview.compliant ? (
                  <>
                    <Flame className="h-4 w-4 shrink-0" />
                    <span className="font-semibold">
                      Counts as a clean trade — your streak continues.
                    </span>
                  </>
                ) : (
                  <>
                    <ShieldAlert className="h-4 w-4 shrink-0" />
                    <span className="font-semibold">
                      {strictMode
                        ? "Streak will reset — one or more rules were broken."
                        : "Streak will reset — a Critical rule was broken."}
                    </span>
                  </>
                )}
              </div>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 px-6 py-4">
          <Link
            to="/discipline"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 text-[0.6875rem] font-semibold uppercase tracking-wider text-muted-foreground hover:text-primary"
          >
            <Settings2 className="h-3.5 w-3.5" /> Edit rules
          </Link>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={onClose} className="gap-1.5">
              <X className="h-3.5 w-3.5" /> Skip for now
            </Button>
            <Button
              size="sm"
              onClick={handleSave}
              disabled={rules.length === 0}
              className="gap-1.5 bg-primary text-primary-foreground shadow-[0_0_1.25rem_-0.25rem_rgba(var(--theme-ui-rgb),calc(0.5*var(--glow)))] hover:bg-primary/90"
            >
              <Check className="h-3.5 w-3.5" /> Save review
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
