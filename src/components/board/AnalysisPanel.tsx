import { useEffect, useRef, useState } from "react";
import { Camera, Check, ChevronDown, FilePlus2, FileText } from "lucide-react";
import {
  createAnalysis,
  getActiveAnalysisId,
  getAnalysis,
  loadAnalyses,
  nextAnalysisName,
  onAnalysesChange,
  setActiveAnalysis,
  STATUS_META,
} from "@/lib/analyses";

const btn =
  "flex w-full items-center justify-center gap-2 rounded-xl border border-[#3b82f6]/50 bg-[#3b82f6]/20 px-3 py-2 text-[0.8125rem] font-semibold transition-all hover:bg-[#3b82f6]/30 active:scale-[0.98]";

/**
 * "Analysis file" panel. Screenshots from the board go into ONE open analysis (like a Notion page).
 * 1) pick or create the file  2) press "Add screenshot" as many times as you like.
 */
export function AnalysisPanel({
  className,
  hasImage,
  onCapture,
}: {
  className: string;
  hasImage: boolean;
  onCapture: () => void;
}) {
  const [, bump] = useState(0);
  const [open, setOpen] = useState(false);
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => onAnalysesChange(() => bump((n) => n + 1)), []);
  useEffect(() => {
    if (naming) inputRef.current?.focus();
  }, [naming]);

  const activeId = getActiveAnalysisId();
  const active = activeId ? getAnalysis(activeId) : null;
  const list = open ? loadAnalyses().slice(0, 8) : [];

  const create = async () => {
    const a = await createAnalysis({ name: name.trim() || nextAnalysisName() });
    setActiveAnalysis(a.id);
    setNaming(false);
    setName("");
    setOpen(false);
  };

  return (
    <div className={className} onPointerDown={(e) => e.stopPropagation()}>
      <div className="px-2 pb-1 pt-0.5 text-[0.625rem] font-semibold uppercase tracking-wider opacity-55">Analysis file</div>

      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center gap-2 rounded-xl bg-foreground/[0.06] px-2.5 py-2 text-left text-[0.8125rem] font-semibold transition-colors hover:bg-foreground/[0.1]"
      >
        <FileText className="h-4 w-4 shrink-0 opacity-70" />
        <span className="min-w-0 flex-1 truncate">{active ? active.name : "No file open"}</span>
        {active && <span className="rounded-full bg-foreground/10 px-1.5 text-[0.625rem]">{active.shots.length}</span>}
        <ChevronDown className={`h-3.5 w-3.5 opacity-60 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div className="mt-1 space-y-0.5 rounded-xl bg-foreground/[0.05] p-1.5 text-[0.75rem]">
          {list.length === 0 && <div className="px-2 py-1.5 opacity-60">No analyses yet.</div>}
          {list.map((a) => (
            <button
              key={a.id}
              type="button"
              onClick={() => {
                setActiveAnalysis(a.id);
                setOpen(false);
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-foreground/[0.08]"
            >
              <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: STATUS_META[a.status].color }} />
              <span className="min-w-0 flex-1 truncate">{a.name}</span>
              <span className="opacity-50">{a.shots.length}</span>
              {a.id === activeId && <Check className="h-3.5 w-3.5" />}
            </button>
          ))}
        </div>
      )}

      {naming ? (
        <div className="mt-1.5 space-y-1.5">
          <input
            ref={inputRef}
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === "Enter") void create();
              if (e.key === "Escape") setNaming(false);
            }}
            placeholder={nextAnalysisName()}
            className="w-full rounded-lg border border-foreground/15 bg-transparent px-2.5 py-1.5 text-[0.8125rem] outline-none focus:border-[#3b82f6]/60"
          />
          <div className="flex gap-1.5">
            <button type="button" onClick={() => void create()} className={btn + " !py-1.5"}>
              Create
            </button>
            <button
              type="button"
              onClick={() => setNaming(false)}
              className="rounded-xl border border-foreground/15 px-3 text-[0.8125rem] hover:bg-foreground/[0.08]"
            >
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setNaming(true)}
          className="mt-1.5 flex w-full items-center justify-center gap-2 rounded-xl border border-foreground/15 px-3 py-1.5 text-[0.8125rem] font-medium transition-colors hover:bg-foreground/[0.08]"
        >
          <FilePlus2 className="h-4 w-4" /> New analysis
        </button>
      )}

      <button type="button" onClick={onCapture} className={btn + " mt-1.5"} title="Screenshots the latest chart image on the board (S)">
        <Camera className="h-4 w-4" /> Add screenshot
      </button>
      <div className="px-1 pb-0.5 pt-1 text-[0.625rem] leading-snug opacity-55">
        {!hasImage
          ? "Paste or drop a chart first (Ctrl+V)."
          : active
            ? `Goes into “${active.name}”. Press again for more.`
            : "No file open — a new one is created automatically."}
      </div>
    </div>
  );
}
