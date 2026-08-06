import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toPng } from "html-to-image";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Slider } from "@/components/ui/slider";
import { toast } from "sonner";
import type { Trade } from "@/lib/trades";
import {
  DEFAULT_SHARE_OPTIONS,
  RATIOS,
  ShareableTradeCard,
  type ShareRatio,
  type ShareTheme,
  type TradeShareOptions,
} from "./ShareableTradeCard";
import { Copy, Download, Loader2, RotateCcw, Share2, Video } from "lucide-react";
import { getSession } from "@/lib/auth";

interface Props {
  trade: Trade | null;
  open: boolean;
  onClose: () => void;
}

const ANIM_MS = 2600;
const RATIO_LIST: ShareRatio[] = ["9:16", "4:5", "1:1", "16:9"];
const THEME_LIST: Array<{ id: ShareTheme; label: string; swatch: string }> = [
  { id: "midnight", label: "Midnight", swatch: "#5ce39a" },
  { id: "emerald", label: "Emerald", swatch: "#34d399" },
  { id: "mono", label: "Mono", swatch: "#e5e5e5" },
  { id: "sunset", label: "Sunset", swatch: "#fb923c" },
];

const PREVIEW_BOUNDS: Record<ShareRatio, { w: number; h: number }> = {
  "9:16": { w: 390, h: 680 },
  "4:5": { w: 510, h: 650 },
  "1:1": { w: 620, h: 620 },
  "16:9": { w: 720, h: 440 },
};

export function TradeShareDialog({ trade, open, onClose }: Props) {
  const [options, setOptions] = useState<TradeShareOptions>(DEFAULT_SHARE_OPTIONS);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [progress, setProgress] = useState(1);
  const shareRef = useRef<HTMLDivElement>(null);
  const rafRef = useRef<number | null>(null);

  const play = useCallback(() => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / ANIM_MS);
      setProgress(t);
      if (t < 1) rafRef.current = requestAnimationFrame(tick);
    };
    setProgress(0);
    rafRef.current = requestAnimationFrame(tick);
  }, []);

  useEffect(() => {
    if (open) play();
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [open, play]);

  const set = useCallback(
    <K extends keyof TradeShareOptions>(key: K, value: TradeShareOptions[K]) =>
      setOptions((o) => ({ ...o, [key]: value })),
    [],
  );

  const { w: CW, h: CH } = RATIOS[options.ratio];
  const previewScale = useMemo(() => {
    const bounds = PREVIEW_BOUNDS[options.ratio];
    return Math.min(bounds.w / CW, bounds.h / CH);
  }, [CW, CH, options.ratio]);

  if (!trade) return null;

  const sess = getSession();
  const username = sess?.fullName || "Trader";
  const handle = username.toLowerCase().replace(/\s+/g, "");
  const displayName = username.toUpperCase();

  const t = trade as Trade & { size?: number | string; contracts?: number };
  const entryPrice = t.entryPrice;
  const exitPrice = t.exitPrice;
  const size = t.quantity ?? t.size ?? t.contracts;

  const settle = () => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    setProgress(1);
    return new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
  };

  const capture = async (pixelRatio = 2) => {
    if (!shareRef.current) return null;
    return toPng(shareRef.current, {
      pixelRatio,
      cacheBust: true,
      backgroundColor: "#050708",
      width: CW,
      height: CH,
    });
  };

  const fileBase = `trade-${trade.ticker}-${Date.now()}`;

  const handleCopy = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await settle();
      const dataUrl = await capture();
      if (!dataUrl) throw new Error("no image");
      const blob = await (await fetch(dataUrl)).blob();
      try {
        await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
        toast.success("Copied to clipboard!", { description: "Paste it into Discord, X, or anywhere." });
      } catch {
        const a = document.createElement("a");
        a.href = dataUrl;
        a.download = `${fileBase}.png`;
        a.click();
        toast.success("Downloaded share card");
      }
    } catch (e) {
      console.error(e);
      toast.error("Couldn't generate image");
    } finally {
      setBusy(false);
    }
  };

  const handleDownload = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await settle();
      const dataUrl = await capture();
      if (!dataUrl) throw new Error("no image");
      const a = document.createElement("a");
      a.href = dataUrl;
      a.download = `${fileBase}.png`;
      a.click();
      toast.success("Downloaded share card");
    } catch (e) {
      console.error(e);
      toast.error("Couldn't generate image");
    } finally {
      setBusy(false);
    }
  };

  /**
   * Frame-accurate export: capture unique frames at CAPTURE_FPS at full card
   * resolution, then push them into a manual-timing canvas stream at OUT_FPS
   * (each capture repeated OUT_FPS / CAPTURE_FPS times) with drift-free pacing.
   */
  const handleVideo = async () => {
    if (busy) return;
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    setBusy(true);

    const CAPTURE_FPS = 30;
    const OUT_FPS = 60;
    const REPEAT = OUT_FPS / CAPTURE_FPS;
    const HOLD_MS = 1200;
    const FRAMES = Math.round((ANIM_MS / 1000) * CAPTURE_FPS);
    // Keep pixels sharp but stay inside canvas/encoder limits for 1080p+ cards.
    const SCALE = CW >= 1080 ? 1 : 1.5;

    try {
      setStatus("Rendering frames…");
      const shots: Array<ImageBitmap | HTMLImageElement> = [];
      for (let i = 0; i < FRAMES; i++) {
        setProgress(i / (FRAMES - 1));
        await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
        const url = await toPng(shareRef.current!, {
          pixelRatio: SCALE,
          cacheBust: i === 0,
          backgroundColor: "#050708",
          width: CW,
          height: CH,
        });
        const img = new Image();
        img.src = url;
        await img.decode();
        if (typeof createImageBitmap === "function") {
          shots.push(await createImageBitmap(img));
        } else {
          shots.push(img);
        }
        setStatus(`Rendering frames… ${Math.round(((i + 1) / FRAMES) * 100)}%`);
      }

      setStatus("Encoding video…");
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(CW * SCALE);
      canvas.height = Math.round(CH * SCALE);
      const ctx = canvas.getContext("2d", { alpha: false })!;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";

      // captureStream(0) => frames are emitted only when we ask for them,
      // so playback timing can't drift or drop frames like a live 18fps grab.
      const stream = canvas.captureStream(0);
      const track = stream.getVideoTracks()[0] as MediaStreamTrack & { requestFrame?: () => void };
      const requestFrame = () => {
        if (typeof track.requestFrame === "function") track.requestFrame();
      };

      const mime = [
        "video/mp4;codecs=avc1.640028",
        "video/mp4;codecs=avc1.4D4028",
        "video/mp4;codecs=avc1.42E01E",
        "video/mp4",
        "video/webm;codecs=vp9",
        "video/webm",
      ].find((m) => MediaRecorder.isTypeSupported(m));
      if (!mime) throw new Error("unsupported");

      // ~0.15 bits per pixel per frame keeps 1080x1920@60 visually lossless.
      const bitrate = Math.min(
        40_000_000,
        Math.max(12_000_000, Math.round(canvas.width * canvas.height * OUT_FPS * 0.15)),
      );
      const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: bitrate });
      const chunks: BlobPart[] = [];
      rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      const done = new Promise<void>((r) => (rec.onstop = () => r()));
      rec.start();

      const frameMs = 1000 / OUT_FPS;
      const startedAt = performance.now();
      let emitted = 0;
      const waitFor = (target: number) =>
        new Promise<void>((resolve) => {
          const tick = () => {
            if (performance.now() - startedAt >= target) resolve();
            else requestAnimationFrame(tick);
          };
          tick();
        });

      const push = async (img: ImageBitmap | HTMLImageElement) => {
        ctx.drawImage(img as CanvasImageSource, 0, 0, canvas.width, canvas.height);
        requestFrame();
        emitted += 1;
        await waitFor(emitted * frameMs);
      };

      for (const img of shots) {
        for (let r = 0; r < REPEAT; r++) await push(img);
      }
      const last = shots[shots.length - 1];
      const holdFrames = Math.round((HOLD_MS / 1000) * OUT_FPS);
      for (let i = 0; i < holdFrames; i++) await push(last);

      rec.stop();
      await done;
      shots.forEach((s) => "close" in s && s.close());

      const blob = new Blob(chunks, { type: mime });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `${fileBase}.${mime.includes("mp4") ? "mp4" : "webm"}`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      toast.success(mime.includes("mp4") ? "Downloaded 60fps HD video" : "Downloaded 60fps HD video (WebM)", {
        description: mime.includes("mp4") ? undefined : "Your browser doesn't support MP4 recording.",
      });
    } catch (e) {
      console.error(e);
      toast.error("Couldn't render the video");
    } finally {
      setStatus(null);
      setBusy(false);
      setProgress(1);
    }
  };


  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[95vh] w-[96vw] max-w-6xl overflow-y-auto border-border/60 bg-background p-0">
        <DialogHeader className="border-b border-white/5 px-6 py-4">
          <DialogTitle className="flex items-center gap-2 text-base font-semibold">
            <Share2 className="h-4 w-4 text-primary" />
            Share Trade Card
          </DialogTitle>
        </DialogHeader>

        <div className="grid gap-6 p-6 lg:grid-cols-[1fr_340px]">
          {/* Preview */}
          <div className="glass-card min-w-0 overflow-hidden rounded-2xl p-3">
            <div className="mb-2 flex items-center justify-between">
              <div className="text-[10px] font-semibold uppercase tracking-[0.28em] text-muted-foreground">
                Preview
              </div>
              <div className="text-[10px] font-semibold uppercase tracking-[0.28em] text-muted-foreground">
                {options.ratio} · {CW}×{CH}
              </div>
            </div>
            <div className="flex min-h-[260px] items-center justify-center overflow-auto py-2">
              <div
                style={{
                  width: Math.round(CW * previewScale),
                  height: Math.round(CH * previewScale),
                  overflow: "hidden",
                  borderRadius: 14,
                  border: "1px solid rgba(255,255,255,0.06)",
                }}
              >
                <div
                  style={{
                    transform: `scale(${previewScale})`,
                    transformOrigin: "top left",
                    width: CW,
                    height: CH,
                  }}
                >
                  <ShareableTradeCard
                    ref={shareRef}
                    trade={trade}
                    entryPrice={entryPrice}
                    exitPrice={exitPrice}
                    size={size}
                    displayName={displayName}
                    handle={handle}
                    options={options}
                    progress={progress}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Settings */}
          <div className="space-y-5">
            <div className="glass-card rounded-2xl p-5">
              <div className="mb-3 text-[10px] font-semibold uppercase tracking-[0.28em] text-muted-foreground">
                Format
              </div>
              <div className="mb-4 grid grid-cols-4 gap-2">
                {RATIO_LIST.map((r) => (
                  <button
                    key={r}
                    onClick={() => set("ratio", r)}
                    className={`rounded-lg border px-2 py-2 text-[11px] font-semibold transition ${
                      options.ratio === r
                        ? "border-primary/60 bg-primary/15 text-primary"
                        : "border-white/5 bg-black/30 text-muted-foreground hover:border-primary/30"
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>
              <div className="mb-2 text-[10px] font-semibold uppercase tracking-[0.28em] text-muted-foreground">
                Theme
              </div>
              <div className="grid grid-cols-4 gap-2">
                {THEME_LIST.map((th) => (
                  <button
                    key={th.id}
                    onClick={() => set("theme", th.id)}
                    className={`flex flex-col items-center gap-1.5 rounded-lg border px-2 py-2 text-[10px] font-semibold transition ${
                      options.theme === th.id
                        ? "border-primary/60 bg-primary/15 text-primary"
                        : "border-white/5 bg-black/30 text-muted-foreground hover:border-primary/30"
                    }`}
                  >
                    <span
                      className="h-3 w-3 rounded-full"
                      style={{ background: th.swatch, boxShadow: `0 0 10px ${th.swatch}` }}
                    />
                    {th.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="glass-card rounded-2xl p-5">
              <div className="mb-4 text-[10px] font-semibold uppercase tracking-[0.28em] text-muted-foreground">
                Share Card Settings
              </div>
              <div className="space-y-3">
                <ToggleRow
                  label="Show Entry & Exit Prices"
                  hint="Reveal execution levels"
                  checked={options.showPrices}
                  onChange={(v) => set("showPrices", v)}
                />
                <ToggleRow
                  label="Show Trade Size / Contracts"
                  hint="Reveal position size"
                  checked={options.showSize}
                  onChange={(v) => set("showSize", v)}
                />
                <ToggleRow
                  label="Show Setup Tags"
                  hint="Confluences used on this trade"
                  checked={options.showSetup}
                  onChange={(v) => set("showSetup", v)}
                />
                <ToggleRow
                  label="Show Date"
                  hint="Execution date in the header"
                  checked={options.showDate}
                  onChange={(v) => set("showDate", v)}
                />
                <ToggleRow
                  label="Hide Dollar Amount"
                  hint="Show return on risk (%) instead"
                  checked={options.hideAmount}
                  onChange={(v) => set("hideAmount", v)}
                />
                <ToggleRow
                  label="Use Chart Screenshot"
                  hint="Full-bleed backdrop from your attachment"
                  checked={options.showChart}
                  onChange={(v) => set("showChart", v)}
                />
                <ToggleRow
                  label="Blur Chart"
                  hint="Keep the vibe, hide the levels"
                  checked={options.blurChart}
                  onChange={(v) => set("blurChart", v)}
                />
                <ToggleRow
                  label="Show Username"
                  hint={`Show ${displayName} @${handle}`}
                  checked={options.showUsername}
                  onChange={(v) => set("showUsername", v)}
                />
                <ToggleRow
                  label="Show Trade Sentinel Logo"
                  hint="Branded watermark at the top"
                  checked={options.showLogo}
                  onChange={(v) => set("showLogo", v)}
                />
                <div className="rounded-lg border border-white/5 bg-black/30 px-3 py-3">
                  <div className="mb-2 flex items-center justify-between">
                    <div className="text-sm font-medium text-foreground/90">Background Dim</div>
                    <div className="text-[11px] text-muted-foreground">
                      {Math.round(options.dim * 100)}%
                    </div>
                  </div>
                  <Slider
                    value={[options.dim * 100]}
                    min={0}
                    max={80}
                    step={5}
                    onValueChange={([v]) => set("dim", v / 100)}
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <Button onClick={handleCopy} disabled={busy} className="auth-cta w-full justify-center gap-2">
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Copy className="h-4 w-4" />}
                Copy Image
              </Button>
              <Button
                onClick={handleDownload}
                disabled={busy}
                variant="outline"
                className="w-full justify-center gap-2 border-border/60"
              >
                <Download className="h-4 w-4" />
                Download PNG
              </Button>
              <Button
                onClick={handleVideo}
                disabled={busy}
                variant="outline"
                className="w-full justify-center gap-2 border-primary/40 text-primary hover:bg-primary/10"
              >
                {busy && status ? <Loader2 className="h-4 w-4 animate-spin" /> : <Video className="h-4 w-4" />}
                Download MP4 (HD Video)
              </Button>
              <div className="flex gap-2">
                <Button
                  onClick={play}
                  disabled={busy}
                  variant="ghost"
                  className="flex-1 justify-center gap-2 text-muted-foreground"
                >
                  <RotateCcw className="h-4 w-4" />
                  Replay
                </Button>
                <Button
                  onClick={() => setOptions(DEFAULT_SHARE_OPTIONS)}
                  disabled={busy}
                  variant="ghost"
                  className="flex-1 justify-center text-muted-foreground"
                >
                  Reset
                </Button>
              </div>
              {status && <div className="text-center text-[11px] text-muted-foreground">{status}</div>}
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function ToggleRow({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-white/5 bg-black/30 px-3 py-2.5 transition hover:border-primary/30">
      <div className="min-w-0">
        <div className="text-sm font-medium text-foreground/90">{label}</div>
        {hint && <div className="mt-0.5 text-[11px] text-muted-foreground">{hint}</div>}
      </div>
      <Switch checked={checked} onCheckedChange={onChange} />
    </label>
  );
}
