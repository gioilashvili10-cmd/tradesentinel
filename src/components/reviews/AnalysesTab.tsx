import { createPortal } from "react-dom";
import { Link } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { Card } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { ArrowDown, ArrowLeft, ArrowUp, CloudOff, FilePlus2, ImagePlus, PenTool, Trash2, X } from "lucide-react";
import {
  STATUS_META,
  STATUS_ORDER,
  addShot,
  createAnalysis,
  deleteAnalysis,
  deleteShot,
  fetchShotImage,
  getActiveAnalysisId,
  moveShot,
  nextAnalysisName,
  setActiveAnalysis,
  takeOpenRequest,
  updateAnalysis,
  updateShot,
  type Analysis,
  type AnalysisStatus,
  type Bias,
  type Shot,
} from "@/lib/analyses";
import type { CloudStatus } from "@/lib/reviews";

const BIAS: Bias[] = ["Bullish", "Bearish", "Range"];

function StatusTag({ status }: { status: AnalysisStatus }) {
  const m = STATUS_META[status];
  return (
    <span
      className="inline-flex items-center gap-2 text-xs font-medium"
    >
      <i className="h-1.5 w-1.5 rounded-full" style={{ background: m.color }} />
      {m.label}
    </span>
  );
}

function useShotImage(analysisId: string, shot: Shot): string | undefined {
  const [img, setImg] = useState<string | undefined>(shot.image);
  useEffect(() => {
    let alive = true;
    if (shot.image) setImg(shot.image);
    else
      void fetchShotImage(analysisId, shot.id).then((r) => {
        if (alive && r) setImg(r);
      });
    return () => {
      alive = false;
    };
  }, [analysisId, shot.id, shot.image]);
  return img;
}

function Thumb({ a }: { a: Analysis }) {
  const first = a.shots[0];
  const img = useShotImage(a.id, first ?? { id: "", caption: "", createdAt: "" });
  if (!first) return <div className="h-12 w-20 shrink-0 rounded-lg border border-dashed border-white/15" />;
  return img ? (
    <img src={img} alt="" className="h-12 w-[76px] shrink-0 rounded-lg object-cover ring-1 ring-white/10" />
  ) : (
    <div className="h-12 w-20 shrink-0 animate-pulse rounded-lg bg-white/10" />
  );
}

export function AnalysesTab({ analyses, cloud }: { analyses: Analysis[]; cloud: CloudStatus }) {
  const [openId, setOpenId] = useState<string | null>(() => takeOpenRequest());
  const [filter, setFilter] = useState<AnalysisStatus | "all">("all");
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState("");

  const open = openId ? analyses.find((a) => a.id === openId) ?? null : null;

  const list = useMemo(() => (filter === "all" ? analyses : analyses.filter((a) => a.status === filter)), [analyses, filter]);

  const create = async () => {
    const a = await createAnalysis({ name: name.trim() || nextAnalysisName() });
    setActiveAnalysis(a.id);
    setNaming(false);
    setName("");
    setOpenId(a.id);
  };

  const cloudNote =
    cloud === "missing" ? (
      <span className="flex items-center gap-1.5 text-xs text-amber-400">
        <CloudOff className="h-3.5 w-3.5" /> Saved on this device only — cloud tables not set up yet
      </span>
    ) : cloud === "offline" ? (
      <span className="flex items-center gap-1.5 text-xs text-amber-400">
        <CloudOff className="h-3.5 w-3.5" /> Saved on this device — will sync when online
      </span>
    ) : null;

  if (open) return <AnalysisDoc a={open} onBack={() => setOpenId(null)} note={cloudNote} />;

  return (
    <Card className="dashboard-widget p-0">
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
        <div className="flex flex-wrap gap-1.5 text-xs">
          {(["all", ...STATUS_ORDER] as const).map((f) => {
            const n = f === "all" ? analyses.length : analyses.filter((a) => a.status === f).length;
            return (
              <button
                key={f}
                onClick={() => setFilter(f)}
                className={`rounded-full border px-3.5 py-1 transition ${filter === f ? "border-white/30 bg-white/[0.1] font-semibold" : "border-transparent opacity-60 hover:opacity-100"}`}
              >
                {f === "all" ? "All" : STATUS_META[f].label} <span className="opacity-60">{n}</span>
              </button>
            );
          })}
        </div>
        {naming ? (
          <div className="flex items-center gap-2">
            <input
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void create();
                if (e.key === "Escape") setNaming(false);
              }}
              placeholder={nextAnalysisName()}
              className="w-48 rounded-lg border border-white/20 bg-transparent px-3 py-1.5 text-sm outline-none focus:border-white/50"
            />
            <button onClick={() => void create()} className="rounded-lg border border-white/30 bg-white/15 px-3 py-1.5 text-sm font-semibold hover:bg-white/25">
              Create
            </button>
            <button onClick={() => setNaming(false)} className="rounded-full p-1.5 hover:bg-white/10" aria-label="Cancel">
              <X className="h-4 w-4" />
            </button>
          </div>
        ) : (
          <button
            onClick={() => setNaming(true)}
            className="flex items-center gap-2 rounded-full border border-white/25 bg-white/[0.07] px-4 py-1.5 text-sm font-semibold transition hover:bg-white/[0.14]"
          >
            <FilePlus2 className="h-4 w-4" /> New analysis
          </button>
        )}
      </div>

      <div className="hidden grid-cols-[1fr_130px_110px_90px_70px] gap-3 border-y border-white/[0.07] px-5 py-2.5 text-[10px] font-medium uppercase tracking-[0.22em] opacity-50 md:grid">
        <span>Name</span>
        <span>Status</span>
        <span>Date</span>
        <span>Bias</span>
        <span className="text-right">Shots</span>
      </div>

      {list.length === 0 ? (
        <p className="px-5 py-10 text-center text-sm opacity-60">
          {analyses.length === 0
            ? "No analyses yet. Press “New analysis”, give it a name, then add screenshots here or from the Whiteboard."
            : "Nothing with that status."}
        </p>
      ) : (
        <ul>
          {list.map((a) => (
            <li key={a.id}>
              <button
                onClick={() => setOpenId(a.id)}
                className="group grid w-full grid-cols-[auto_1fr] items-center gap-3 border-b border-white/[0.05] px-5 py-3.5 text-left transition hover:bg-white/[0.035] md:grid-cols-[1fr_130px_110px_90px_70px]"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <Thumb a={a} />
                  <span className="truncate text-[14px] font-semibold tracking-tight">{a.name}</span>
                </div>
                <div className="col-span-2 flex items-center gap-3 md:contents">
                  <span>
                    <StatusTag status={a.status} />
                  </span>
                  <span className="text-xs opacity-70">
                    {new Date(a.day + "T00:00:00").toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}
                  </span>
                  <span className="text-xs opacity-70">{a.bias ?? "—"}</span>
                  <span className="text-right text-xs tabular-nums opacity-70 md:text-right">{a.shots.length}</span>
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}
      {cloudNote && <div className="px-5 py-3">{cloudNote}</div>}
    </Card>
  );
}

function AnalysisDoc({ a, onBack, note }: { a: Analysis; onBack: () => void; note: React.ReactNode }) {
  const [zoom, setZoom] = useState<string | null>(null);
  const [form, setForm] = useState({ name: a.name, notes: a.notes, result: a.result });
  const dirty = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const formRef = useRef(form);
  formRef.current = form;
  const fileRef = useRef<HTMLInputElement>(null);
  const idRef = useRef(a.id);
  idRef.current = a.id;
  const active = getActiveAnalysisId() === a.id;

  const flush = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (dirty.current) {
      dirty.current = false;
      const f = formRef.current;
      void updateAnalysis(idRef.current, { name: f.name.trim() || a.name, notes: f.notes, result: f.result });
    }
  };
  useEffect(() => () => flush(), []); // eslint-disable-line react-hooks/exhaustive-deps

  const edit = (patch: Partial<typeof form>) => {
    const next = { ...formRef.current, ...patch };
    formRef.current = next;
    setForm(next);
    dirty.current = true;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(flush, 800);
  };

  const addFiles = async (files: File[]) => {
    for (const f of files) {
      const img = await compressImage(f);
      if (img) await addShot(a.id, img);
    }
  };

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "TEXTAREA" || t.tagName === "INPUT")) return;
      const fs = Array.from(e.clipboardData?.files ?? []).filter((x) => x.type.startsWith("image/"));
      if (fs.length) {
        e.preventDefault();
        void addFiles(fs);
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [a.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!zoom) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setZoom(null); // Lightbox also closes on backdrop click
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [zoom]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button onClick={() => { flush(); onBack(); }} className="flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm hover:bg-white/10">
          <ArrowLeft className="h-4 w-4" /> All analyses
        </button>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setActiveAnalysis(active ? null : a.id)}
            className={`rounded-full border px-3 py-1.5 text-xs transition ${active ? "border-emerald-400/50 bg-emerald-400/15 text-emerald-300" : "border-white/15 hover:bg-white/10"}`}
            title="Whiteboard screenshots go into the open file"
          >
            {active ? "Whiteboard saves here ✓" : "Save whiteboard shots here"}
          </button>
          <Link to="/board" className="flex items-center gap-1.5 rounded-full border border-white/15 px-3 py-1.5 text-xs hover:bg-white/10">
            <PenTool className="h-3.5 w-3.5" /> Open board
          </Link>
          <button
            onClick={() => {
              if (window.confirm(`Delete "${a.name}" and its ${a.shots.length} screenshot(s)?`)) {
                void deleteAnalysis(a.id);
                onBack();
              }
            }}
            className="rounded-full p-2 opacity-70 hover:bg-white/10 hover:opacity-100"
            aria-label="Delete analysis"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </div>

      <Card className="dashboard-widget overflow-hidden p-0">
        <div className="relative border-b border-white/[0.07] px-5 pb-6 pt-7 sm:px-8" style={{ background: `radial-gradient(120% 140% at 0% 0%, ${STATUS_META[a.status].color}26, transparent 60%)` }}>
          <div className="mb-2 text-[10px] font-semibold uppercase tracking-[0.28em] opacity-50">Market analysis</div>
          <input
            value={form.name}
            onChange={(e) => edit({ name: e.target.value })}
            onBlur={flush}
            aria-label="Analysis name"
            className="w-full bg-transparent text-3xl font-bold tracking-tight outline-none placeholder:opacity-40 sm:text-4xl"
            placeholder="Untitled analysis"
          />
          <div className="mt-5 grid gap-3 sm:grid-cols-3">
            <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3.5">
              <div className="mb-2 text-[10px] font-semibold uppercase tracking-[0.18em] opacity-55">Status</div>
              <div className="flex flex-wrap gap-1.5">
                {STATUS_ORDER.map((st) => {
                  const m = STATUS_META[st];
                  const on = a.status === st;
                  return (
                    <button
                      key={st}
                      onClick={() => void updateAnalysis(a.id, { status: st })}
                      className="rounded-full border px-2.5 py-1 text-[11px] font-medium transition hover:opacity-100"
                      style={on ? { background: `${m.color}2e`, borderColor: m.color, color: m.color, boxShadow: `0 0 14px -4px ${m.color}` } : { borderColor: "rgba(255,255,255,0.12)", opacity: 0.65 }}
                    >
                      {m.label}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3.5">
              <div className="mb-2 text-[10px] font-semibold uppercase tracking-[0.18em] opacity-55">Date</div>
              <input
                type="date"
                value={a.day}
                onChange={(e) => e.target.value && void updateAnalysis(a.id, { day: e.target.value })}
                className="w-full rounded-lg border border-white/10 bg-black/20 px-2.5 py-1.5 text-sm"
              />
            </div>
            <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3.5">
              <div className="mb-2 text-[10px] font-semibold uppercase tracking-[0.18em] opacity-55">Bias</div>
              <div className="flex gap-1.5">
                {BIAS.map((b) => {
                  const on = a.bias === b;
                  const c = b === "Bullish" ? "#34d399" : b === "Bearish" ? "#f87171" : "#fbbf24";
                  return (
                    <button
                      key={b}
                      onClick={() => void updateAnalysis(a.id, { bias: on ? null : b })}
                      className="flex-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition hover:opacity-100"
                      style={on ? { background: `${c}26`, borderColor: c, color: c, boxShadow: `0 0 14px -4px ${c}` } : { borderColor: "rgba(255,255,255,0.12)", opacity: 0.65 }}
                    >
                      {b}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        <div className="space-y-7 px-5 py-6 sm:px-8 sm:py-8">
        <div>
          <label className="mb-2 block text-[11px] font-semibold uppercase tracking-[0.18em] opacity-60">My prediction / notes</label>
          <Textarea value={form.notes} onChange={(e) => edit({ notes: e.target.value })} onBlur={flush} rows={5} placeholder="Weekly bias, daily levels, what I expect to happen…" />
        </div>

        <div>
          <div className="mb-2 flex items-center justify-between">
            <div className="text-[11px] font-semibold uppercase tracking-[0.18em] opacity-60">
              Screenshots <span className="font-normal opacity-60">· {a.shots.length}</span>
            </div>
            <button onClick={() => fileRef.current?.click()} className="flex items-center gap-1.5 rounded-full border border-white/15 px-3 py-1.5 text-xs hover:bg-white/10">
              <ImagePlus className="h-3.5 w-3.5" /> Add screenshot
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(e) => {
                void addFiles(Array.from(e.target.files ?? []));
                e.target.value = "";
              }}
            />
          </div>
          {a.shots.length === 0 ? (
            <p className="rounded-xl border border-dashed border-white/15 p-8 text-center text-xs opacity-60">
              Paste screenshots here (Ctrl+V), use “Add screenshot”, or send them from the Whiteboard — they all stack in this one file.
            </p>
          ) : (
            <div className="grid gap-5 lg:grid-cols-2">
              {a.shots.map((s, i) => (
                <ShotBlock key={s.id} a={a} s={s} first={i === 0} last={i === a.shots.length - 1} onZoom={setZoom} />
              ))}
            </div>
          )}
        </div>

        <div>
          <label className="mb-2 block text-[11px] font-semibold uppercase tracking-[0.18em] opacity-60">What actually happened</label>
          <Textarea value={form.result} onChange={(e) => edit({ result: e.target.value })} onBlur={flush} rows={3} placeholder="Result, and what you learned…" />
        </div>
        <div className="min-h-5">{note}</div>
        </div>
      </Card>

      {zoom && <Lightbox src={zoom} onClose={() => setZoom(null)} />}
    </div>
  );
}

/** Click the backdrop (or press Esc) to close; click the picture to zoom in, click again to zoom out. */
function Lightbox({ src, onClose }: { src: string; onClose: () => void }) {
  const [big, setBig] = useState(false);
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, []);
  return createPortal(
    <div
      className="fixed inset-0 z-[300] overflow-auto bg-black/85 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <button type="button" className="fixed right-4 top-4 z-10 rounded-full bg-white/10 p-2 hover:bg-white/20" aria-label="Close" onClick={onClose}>
        <X className="h-5 w-5" />
      </button>
      <div className={big ? "flex min-h-full min-w-full items-start justify-center p-4" : "flex h-full w-full items-center justify-center p-4"}>
        <img
          src={src}
          alt="Chart"
          onClick={(e) => { e.stopPropagation(); setBig((v) => !v); }}
          draggable={false}
          className={`rounded-lg shadow-2xl ${big ? "max-w-none cursor-zoom-out" : "max-h-full max-w-full cursor-zoom-in object-contain"}`}
          style={big ? { width: "auto", maxWidth: "none", minWidth: "170%" } : undefined}
        />
      </div>
    </div>,
    document.body,
  );
}

function ShotBlock({ a, s, first, last, onZoom }: { a: Analysis; s: Shot; first: boolean; last: boolean; onZoom: (src: string) => void }) {
  const img = useShotImage(a.id, s);
  const [cap, setCap] = useState(s.caption);
  useEffect(() => setCap(s.caption), [s.caption]);
  const ib = "rounded-full p-1.5 opacity-60 hover:bg-white/10 hover:opacity-100 disabled:opacity-20";
  return (
    <div className="group">
      <button type="button" onClick={() => img && onZoom(img)} className="relative block w-full overflow-hidden rounded-2xl border border-white/10 bg-black/20 shadow-[0_18px_50px_-30px_rgba(0,0,0,0.9)] transition hover:border-white/25">
        {img ? <img src={img} alt={s.caption || "Chart"} className="max-h-[440px] w-full object-contain" /> : <div className="h-48 animate-pulse bg-white/5" />}
      </button>
      <div className="mt-1.5 flex items-center gap-1">
        <input
          value={cap}
          onChange={(e) => setCap(e.target.value)}
          onBlur={() => cap !== s.caption && void updateShot(a.id, s.id, { caption: cap })}
          placeholder="Caption (Weekly, Daily, 4H…)"
          className="min-w-0 flex-1 bg-transparent px-1 text-xs outline-none placeholder:opacity-40"
        />
        <button className={ib} disabled={first} onClick={() => void moveShot(a.id, s.id, -1)} aria-label="Move up"><ArrowUp className="h-3.5 w-3.5" /></button>
        <button className={ib} disabled={last} onClick={() => void moveShot(a.id, s.id, 1)} aria-label="Move down"><ArrowDown className="h-3.5 w-3.5" /></button>
        <button className={ib} onClick={() => window.confirm("Remove this screenshot?") && void deleteShot(a.id, s.id)} aria-label="Remove screenshot"><Trash2 className="h-3.5 w-3.5" /></button>
      </div>
    </div>
  );
}

/** Downscale + re-encode an uploaded screenshot so it stays small enough to sync. */
async function compressImage(file: File): Promise<string | null> {
  try {
    const url = URL.createObjectURL(file);
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = rej;
      i.src = url;
    });
    URL.revokeObjectURL(url);
    const k = Math.min(1, 1600 / Math.max(img.width, img.height));
    const c = document.createElement("canvas");
    c.width = Math.round(img.width * k);
    c.height = Math.round(img.height * k);
    c.getContext("2d")?.drawImage(img, 0, 0, c.width, c.height);
    let out = c.toDataURL("image/webp", 0.8);
    if (!out.startsWith("data:image/webp")) out = c.toDataURL("image/jpeg", 0.8);
    return out;
  } catch {
    return null;
  }
}
