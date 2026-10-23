import { useEffect, useMemo, useState } from "react";
import { Camera, ChevronDown, NotebookPen, Plus } from "lucide-react";
import {
  fromKey,
  getTarget,
  loadEntries,
  loadReviews,
  onEntriesChange,
  onTargetChange,
  periodStartFor,
  setTarget,
  targetLabel,
  toKey,
  type ReviewType,
} from "@/lib/reviews";

/**
 * "Review file" picker + one-click capture. The board always sends screenshots to the
 * active review (default: today's daily review).
 */
export function ReviewTargetPanel({
  className,
  hasImage,
  onCapture,
}: {
  className: string;
  hasImage: boolean;
  onCapture: () => void;
}) {
  const [target, setT] = useState(getTarget());
  const [open, setOpen] = useState(false);
  const [type, setType] = useState<ReviewType>("daily");
  const [day, setDay] = useState(() => toKey(new Date()));
  const [, bump] = useState(0);

  useEffect(() => {
    const offT = onTargetChange(() => setT(getTarget()));
    const offE = onEntriesChange(() => bump((n) => n + 1));
    return () => {
      offT();
      offE();
    };
  }, []);

  const count = loadEntries().filter(
    (e) => e.type === target.type && e.start === target.start,
  ).length;

  const recents = useMemo(() => {
    if (!open) return [];
    const seen = new Set<string>();
    const out: { type: ReviewType; start: string }[] = [];
    for (const e of loadEntries()) {
      const k = `${e.type}:${e.start}`;
      if (!seen.has(k)) {
        seen.add(k);
        out.push({ type: e.type, start: e.start });
      }
    }
    for (const r of loadReviews()) {
      const k = `${r.type}:${r.start}`;
      if (!seen.has(k)) {
        seen.add(k);
        out.push({ type: r.type, start: r.start });
      }
    }
    return out.slice(0, 6);
  }, [open]);

  const choose = (t: ReviewType, start: string, auto = false) => {
    setTarget({ type: t, start, auto });
    setOpen(false);
  };

  return (
    <div className={className} onPointerDown={(e) => e.stopPropagation()}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center gap-2 rounded-xl px-2.5 py-1.5 text-left text-[13px] font-semibold transition-colors hover:bg-foreground/[0.07]"
        title="Which review the screenshots go to"
      >
        <NotebookPen className="h-4 w-4 shrink-0 opacity-70" />
        <span className="min-w-0 flex-1 truncate">{targetLabel(target)}</span>
        <span className="rounded-full bg-foreground/10 px-1.5 text-[10px]">{count}</span>
        <ChevronDown className={`h-3.5 w-3.5 opacity-60 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div className="mt-1 space-y-2 rounded-xl bg-foreground/[0.05] p-2 text-[12px]">
          <button
            type="button"
            onClick={() => choose("daily", toKey(new Date()), true)}
            className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-foreground/[0.08]"
          >
            <Plus className="h-3.5 w-3.5" /> Today's daily review
          </button>
          <button
            type="button"
            onClick={() => choose("weekly", periodStartFor("weekly", new Date()))}
            className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-foreground/[0.08]"
          >
            <Plus className="h-3.5 w-3.5" /> This week's review
          </button>

          <div className="flex gap-1.5">
            <div className="flex rounded-lg bg-foreground/[0.06] p-0.5">
              {(["daily", "weekly"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setType(t)}
                  className={`rounded-md px-2 py-1 capitalize ${type === t ? "bg-background font-semibold shadow-sm" : "opacity-60"}`}
                >
                  {t}
                </button>
              ))}
            </div>
            <input
              type="date"
              value={day}
              onChange={(e) => e.target.value && setDay(e.target.value)}
              className="min-w-0 flex-1 rounded-lg border border-foreground/10 bg-transparent px-2 py-1"
            />
            <button
              type="button"
              onClick={() => choose(type, periodStartFor(type, fromKey(day)))}
              className="rounded-lg border border-[#3b82f6]/50 bg-[#3b82f6]/20 px-2.5 py-1 font-semibold hover:bg-[#3b82f6]/30"
            >
              Use
            </button>
          </div>

          {recents.length > 0 && (
            <div>
              <div className="px-1 pb-1 text-[10px] uppercase tracking-wider opacity-50">Recent</div>
              {recents.map((r) => (
                <button
                  key={`${r.type}:${r.start}`}
                  type="button"
                  onClick={() => choose(r.type, r.start)}
                  className="block w-full truncate rounded-lg px-2 py-1.5 text-left hover:bg-foreground/[0.08]"
                >
                  {targetLabel(r)}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      <button
        type="button"
        onClick={onCapture}
        className="mt-1 flex w-full items-center justify-center gap-2 rounded-xl border border-[#3b82f6]/50 bg-[#3b82f6]/20 px-3 py-2 text-[13px] font-semibold transition-all hover:bg-[#3b82f6]/30 active:scale-[0.98]"
        title="Screenshots the most recently added chart image — exactly its frame, with your drawings on top (S)"
      >
        <Camera className="h-4 w-4" /> Add to review
      </button>
      <div className="px-1 pb-0.5 pt-1 text-[10px] leading-snug opacity-55">
        {hasImage ? "Captures the latest image you dropped, exactly its frame." : "Paste or drop a chart screenshot first (Ctrl+V)."}
      </div>
    </div>
  );
}
