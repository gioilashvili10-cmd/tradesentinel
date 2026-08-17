import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Check, ShieldAlert, ShieldCheck, ShieldQuestion, X } from "lucide-react";
import type { Trade } from "@/lib/trades";
import {
  isCompliant,
  loadDisciplineSettings,
  loadRules,
  onDisciplineChange,
  reviewForTrade,
  type DisciplineRule,
  type TradeReview,
} from "@/lib/discipline";
import { PostTradeChecklist } from "./PostTradeChecklist";

export function TradeComplianceCard({
  trade,
  style,
}: {
  trade: Trade;
  style?: React.CSSProperties;
}) {
  const [version, setVersion] = useState(0);
  const [reviewing, setReviewing] = useState(false);
  useEffect(() => onDisciplineChange(() => setVersion((v) => v + 1)), []);

  const { review, rules, compliant } = useMemo(() => {
    const allRules = loadRules();
    const r: TradeReview | null = reviewForTrade(trade.id);
    const { strictMode } = loadDisciplineSettings();
    return {
      review: r,
      rules: allRules,
      compliant: r ? isCompliant(r, allRules, strictMode) : false,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trade.id, version]);

  const labelFor = (id: string) =>
    rules.find((r: DisciplineRule) => r.id === id)?.label ?? "Deleted rule";

  const tone = !review
    ? "border-border/60 bg-card/60"
    : compliant
      ? "border-primary/30 bg-primary/[0.05]"
      : "border-destructive/30 bg-destructive/[0.05]";

  return (
    <>
      <div className={`animate-fade-in rounded-xl border p-5 ${tone}`} style={style}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-2">
            {!review ? (
              <ShieldQuestion className="h-4 w-4 text-muted-foreground" />
            ) : compliant ? (
              <ShieldCheck className="h-4 w-4 text-primary" />
            ) : (
              <ShieldAlert className="h-4 w-4 text-destructive" />
            )}
            <div>
              <div className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
                Rule Compliance
              </div>
              <div
                className={`text-sm font-bold tracking-tight ${
                  !review ? "text-foreground/80" : compliant ? "text-primary" : "text-destructive"
                }`}
              >
                {!review
                  ? "Not reviewed yet"
                  : compliant
                    ? "Clean execution"
                    : `${review.brokenRuleIds.length} rule${
                        review.brokenRuleIds.length === 1 ? "" : "s"
                      } broken`}
              </div>
            </div>
          </div>
          <Button
            size="sm"
            variant="outline"
            onClick={() => setReviewing(true)}
            className="border-border/60"
          >
            {review ? "Edit review" : "Run checklist"}
          </Button>
        </div>

        {review && (
          <div className="mt-4 space-y-1.5">
            {review.brokenRuleIds.map((id) => (
              <div key={id} className="flex items-start gap-2 text-xs text-destructive">
                <X className="mt-[2px] h-3.5 w-3.5 shrink-0" />
                <span className="min-w-0">{labelFor(id)}</span>
              </div>
            ))}
            {review.followedRuleIds.map((id) => (
              <div key={id} className="flex items-start gap-2 text-xs text-foreground/70">
                <Check className="mt-[2px] h-3.5 w-3.5 shrink-0 text-primary" />
                <span className="min-w-0">{labelFor(id)}</span>
              </div>
            ))}
            {review.reflection && (
              <p className="mt-3 rounded-lg border border-border/60 bg-background/40 p-3 text-xs italic leading-relaxed text-muted-foreground">
                “{review.reflection}”
              </p>
            )}
          </div>
        )}
      </div>

      <PostTradeChecklist
        trade={reviewing ? trade : null}
        onClose={() => setReviewing(false)}
      />
    </>
  );
}
