import { useRef, useState } from "react";
import { ImagePlus, Link2, Trash2, Film, Image as ImageIcon, MonitorPlay, Loader2 } from "lucide-react";
import { Slider } from "@/components/ui/slider";
import { BG_LIMITS, BG_TEMPLATES, SYNC_MAX_MB, clearAppBg, setAppBgFile, setAppBgQuality, setAppBgTemplate, setAppBgUrl, updateAppBg, useAppBg } from "@/lib/app-background";
import { cn } from "@/lib/utils";

/** Settings → Appearance → Custom background: photo, animated image, or a muted looping video. */
export function BackgroundMediaSection() {
  const bg = useAppBg();
  const input = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [link, setLink] = useState("");
  const active = bg.kind !== "none" && !!bg.src;

  const pick = async (file: File | undefined | null) => {
    if (!file) return;
    setBusy(true); setMsg("");
    const err = await setAppBgFile(file);
    setBusy(false);
    if (err) setMsg(err);
  };

  return (
    <div className="relative overflow-hidden rounded-2xl border border-border/60 bg-black/30 p-5">
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-px" style={{ background: "linear-gradient(90deg, transparent, rgba(var(--theme-ui-rgb), 0.6), transparent)" }} />
      <div className="space-y-4">
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg border" style={{ borderColor: "rgba(var(--theme-ui-rgb), 0.4)", background: "rgba(var(--theme-ui-rgb), 0.12)", color: "var(--theme-ui-accent)" }}>
            <MonitorPlay className="h-4 w-4" />
          </span>
          <h3 className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">Custom Background</h3>
          <span className="ml-auto inline-flex items-center gap-1.5 rounded-full border border-border/60 px-2 py-0.5 text-[10px] uppercase tracking-wider text-muted-foreground">
            {(bg.sync === "uploading" || bg.sync === "downloading") && <Loader2 className="h-3 w-3 animate-spin" />}
            {bg.sync === "uploading" ? "Syncing…" : bg.sync === "downloading" ? "Fetching…" : bg.sync === "local" ? "This device" : bg.source === "url" ? "Link" : bg.source === "template" ? "Template" : "All devices"}
          </span>
        </div>
        <p className="text-xs text-muted-foreground">
          Put your own photo, live photo, or looping video (silent) behind the whole app. It replaces the gradient while it’s on.
        </p>

        {/* ready-made backgrounds */}
        <div>
          <div className="mb-2 flex items-center justify-between gap-3">
            <span className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">Templates</span>
            <div role="radiogroup" aria-label="Video quality" className="inline-flex rounded-full border border-border/60 p-0.5 text-[10.5px] font-medium">
              {(["4k", "1080"] as const).map((q) => (
                <button key={q} type="button" role="radio" aria-checked={bg.quality === q} onClick={() => setAppBgQuality(q)}
                  className={cn("rounded-full px-3 py-1 tracking-wide transition-colors", bg.quality === q ? "bg-white/12 text-foreground" : "text-muted-foreground hover:text-foreground")}>
                  {q === "4k" ? "4K" : "1080p"}
                </button>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-3 gap-2.5">
            {BG_TEMPLATES.map((t) => {
              const on = bg.source === "template" && bg.template === t.id && bg.kind !== "none";
              return (
                <button key={t.id} type="button" aria-pressed={on} onClick={() => { setMsg(""); setAppBgTemplate(t.id); }}
                  className={cn("group relative aspect-video overflow-hidden rounded-xl border bg-black text-left transition-all duration-300 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-foreground/50",
                    on ? "border-transparent ring-1 ring-[rgba(var(--theme-ui-rgb),0.9)] shadow-[0_0_24px_-8px_rgba(var(--theme-ui-rgb),0.7)]" : "border-border/60 hover:border-foreground/40")}>
                  <img src={t.poster} alt="" loading="lazy" draggable={false} className="h-full w-full object-cover opacity-80 transition-all duration-500 group-hover:scale-[1.04] group-hover:opacity-100" />
                  <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 to-transparent px-2.5 pb-1.5 pt-6 text-[11px] font-medium tracking-wide text-[rgba(255,255,255,.85)]">{t.name}</span>
                  {on && <span aria-hidden className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-[rgb(var(--theme-ui-rgb))] shadow-[0_0_8px_rgba(var(--theme-ui-rgb),0.9)]" />}
                </button>
              );
            })}
          </div>
          <p className="mt-2 text-[11px] text-muted-foreground/80">4K looks sharpest on big screens. If it stutters or your device is slow, switch to 1080p. This is saved per device.</p>
        </div>

        {/* current / drop zone */}
        <div
          onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => { e.preventDefault(); setDrag(false); void pick(e.dataTransfer.files?.[0]); }}
          className={cn("relative overflow-hidden rounded-xl border border-dashed transition-colors", drag ? "border-foreground/60 bg-white/5" : "border-border/70 bg-black/30")}
        >
          {active ? (
            <div className="relative aspect-[16/7] w-full bg-black">
              {bg.kind === "video" ? (
                <video key={bg.src} src={bg.src} muted loop autoPlay playsInline className="h-full w-full object-cover" style={{ filter: bg.blur ? `blur(${bg.blur / 3}px)` : undefined }} />
              ) : (
                <img key={bg.src} src={bg.src} alt="" className="h-full w-full object-cover" style={{ filter: bg.blur ? `blur(${bg.blur / 3}px)` : undefined }} />
              )}
              <div className="absolute inset-0" style={{ background: `rgba(var(--bg-rgb), ${bg.dim / 100})` }} />
              <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-2 bg-gradient-to-t from-black/80 to-transparent px-3 pb-2 pt-8 text-[11px] text-white/80">
                <span className="flex min-w-0 items-center gap-1.5">
                  {bg.kind === "video" ? <Film className="h-3.5 w-3.5 shrink-0" /> : <ImageIcon className="h-3.5 w-3.5 shrink-0" />}
                  <span className="truncate">{bg.source === "url" ? bg.url : bg.source === "template" ? BG_TEMPLATES.find((t) => t.id === bg.template)?.name ?? "Template" : bg.fileName || (bg.kind === "video" ? "Video" : "Photo")}</span>
                </span>
              </div>
            </div>
          ) : (
            <button type="button" onClick={() => input.current?.click()} className="flex w-full flex-col items-center gap-2 px-4 py-9 text-center">
              {busy ? <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /> : <ImagePlus className="h-5 w-5 text-muted-foreground" />}
              <span className="text-sm font-medium text-foreground">Drop a photo or video here</span>
              <span className="text-xs text-muted-foreground">JPG · PNG · WebP · GIF · MP4 · WebM · MOV — or click to browse</span>
            </button>
          )}
        </div>

        <input ref={input} type="file" accept="image/*,video/*,.mov,.m4v" className="hidden"
          onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ""; }} />

        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => input.current?.click()} disabled={busy}
            className="inline-flex items-center gap-2 rounded-full border border-border/70 bg-white/5 px-4 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-white/10 disabled:opacity-50">
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ImagePlus className="h-3.5 w-3.5" />}
            {active ? "Replace" : "Upload"}
          </button>
          {active && (
            <button type="button" onClick={() => { void clearAppBg(); setMsg(""); }}
              className="inline-flex items-center gap-2 rounded-full border border-border/70 px-4 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground">
              <Trash2 className="h-3.5 w-3.5" /> Remove
            </button>
          )}
        </div>

        {/* link */}
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); const err = setAppBgUrl(link); setMsg(err ?? ""); if (!err) setLink(""); }}>
          <div className="relative min-w-0 flex-1">
            <Link2 className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <input value={link} onChange={(e) => setLink(e.target.value)} placeholder="…or paste a link to a photo / video (https://…)"
              className="h-9 w-full rounded-lg border border-border/70 bg-black/30 pl-9 pr-3 text-xs text-foreground outline-none placeholder:text-muted-foreground/70 focus:border-foreground/40" />
          </div>
          <button type="submit" disabled={!link.trim()} className="h-9 rounded-lg border border-border/70 bg-white/5 px-4 text-xs font-medium text-foreground transition-colors hover:bg-white/10 disabled:opacity-40">Use</button>
        </form>

        {bg.syncNote && !msg && !bg.error && <p className="text-xs text-muted-foreground">{bg.syncNote}</p>}
        {(msg || bg.error) && <p className="text-xs text-[rgb(var(--theme-neg-rgb))]">{msg || bg.error}</p>}

        {/* tuning */}
        <div className={cn("grid gap-5 sm:grid-cols-2", !active && "pointer-events-none opacity-40")}>
          <div>
            <div className="flex items-baseline justify-between text-xs"><span className="font-medium text-foreground">Darkness</span><span className="tabular-nums text-muted-foreground">{bg.dim}%</span></div>
            <Slider className="mt-3" min={0} max={90} step={1} value={[bg.dim]} aria-label="Background darkness" onValueChange={(v) => updateAppBg({ dim: v[0] ?? 0 })} />
            <p className="mt-2 text-[11px] text-muted-foreground">Higher keeps numbers easy to read.</p>
          </div>
          <div>
            <div className="flex items-baseline justify-between text-xs"><span className="font-medium text-foreground">Blur</span><span className="tabular-nums text-muted-foreground">{bg.blur}px</span></div>
            <Slider className="mt-3" min={0} max={24} step={1} value={[bg.blur]} aria-label="Background blur" onValueChange={(v) => updateAppBg({ blur: v[0] ?? 0 })} />
            <p className="mt-2 text-[11px] text-muted-foreground">Softens busy pictures.</p>
          </div>
        </div>

        <p className="text-[11px] leading-relaxed text-muted-foreground/80">
          Videos play silently on a loop and pause in Performance Mode. Your background follows your account: it’s copied to your private storage and every device you sign in on downloads it once (up to {SYNC_MAX_MB} MB; bigger files, up to {BG_LIMITS.photoMB} MB for photos and {BG_LIMITS.videoMB} MB for videos, stay on this device). Live Photos: export the clip as MOV/MP4.
        </p>
      </div>
    </div>
  );
}
