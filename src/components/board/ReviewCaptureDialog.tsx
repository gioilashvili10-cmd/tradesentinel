import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { NotebookPen, X } from "lucide-react";
import {
  newEntry,
  periodStartFor,
  fromKey,
  toKey,
  saveEntry,
  type Bias,
  type ReviewType,
} from "@/lib/reviews";

const BIASES: Bias[] = ["Bullish", "Bearish", "Range"];

/** Asks where a captured chart goes (daily / weekly review) and what the prediction is. */
export function ReviewCaptureDialog({ image, onClose }: { image: string; onClose: () => void }) {
  const navigate = useNavigate();
  const [type, setType] = useState<ReviewType>("daily");
  const [day, setDay] = useState(() => toKey(new Date()));
  const [title, setTitle] = useState("");
  const [bias, setBias] = useState<Bias | null>(null);
  const [prediction, setPrediction] = useState("");
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    const start = periodStartFor(type, fromKey(day));
    const entry = newEntry(type, start, { title: title.trim(), bias, prediction: prediction.trim(), image });
    const ok = await saveEntry(entry);
    setBusy(false);
    toast.success(`Added to ${type === "daily" ? "Daily" : "Weekly"} review`, {
      description: ok ? undefined : "Saved on this device — it will sync to your account later.",
      action: { label: "Open", onClick: () => void navigate({ to: "/reviews" }) },
    });
    onClose();
  }

  return (
    <div
      className="absolute inset-0 z-50 flex items-center justify-center bg-black/40 p-3 backdrop-blur-sm"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-full w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-foreground/10 bg-background text-foreground shadow-2xl md:flex-row">
        <div className="flex min-h-[160px] flex-1 items-center justify-center overflow-auto bg-foreground/[0.04] p-3 md:max-w-[55%]">
          <img src={image} alt="Captured chart" className="max-h-[60vh] max-w-full rounded-lg object-contain" />
        </div>
        <div className="flex w-full flex-col gap-3 overflow-y-auto p-4 md:w-[340px]">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <NotebookPen className="h-4 w-4" /> Add to review
            </div>
            <button type="button" aria-label="Close" onClick={onClose} className="rounded-full p-1 hover:bg-foreground/10">
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="flex rounded-full border border-foreground/10 p-0.5">
            {(["daily", "weekly"] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setType(t)}
                className={`flex-1 rounded-full py-1.5 text-xs capitalize transition ${
                  type === t ? "bg-foreground/15 font-semibold" : "opacity-60 hover:opacity-100"
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          <input
            type="date"
            value={day}
            onChange={(e) => e.target.value && setDay(e.target.value)}
            className="rounded-lg border border-foreground/10 bg-transparent px-3 py-2 text-sm"
          />
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Title — e.g. NQ 15m, London open"
            className="rounded-lg border border-foreground/10 bg-transparent px-3 py-2 text-sm"
          />
          <div className="flex gap-1.5">
            {BIASES.map((b) => (
              <button
                key={b}
                type="button"
                onClick={() => setBias(bias === b ? null : b)}
                className={`flex-1 rounded-full border px-2 py-1.5 text-xs transition ${
                  bias === b ? "border-foreground/40 bg-foreground/15 font-semibold" : "border-foreground/10 opacity-70 hover:opacity-100"
                }`}
              >
                {b}
              </button>
            ))}
          </div>
          <textarea
            value={prediction}
            onChange={(e) => setPrediction(e.target.value)}
            placeholder="My prediction — what do I expect price to do, and why?"
            rows={4}
            className="resize-none rounded-lg border border-foreground/10 bg-transparent px-3 py-2 text-sm"
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => void save()}
            className="rounded-xl bg-foreground px-4 py-2.5 text-sm font-semibold text-background transition hover:opacity-90 disabled:opacity-50"
          >
            {busy ? "Saving…" : "Save to review"}
          </button>
        </div>
      </div>
    </div>
  );
}
