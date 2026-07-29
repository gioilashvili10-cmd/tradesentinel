import { useCallback, useEffect, useRef, useState } from "react";
import { toPng } from "html-to-image";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";
import type { Trade } from "@/lib/trades";
import { ShareableTradeCard, type TradeShareOptions } from "./ShareableTradeCard";
import { Copy, Download, Loader2, RotateCcw, Share2, Video } from "lucide-react";
import { getSession } from "@/lib/auth";

interface Props {
  trade: Trade | null;
  open: boolean;
  onClose: () => void;
}

const ANIM_MS = 2600;

export function TradeShareDialog({ trade, open, onClose }: Props) {
  const [options, setOptions] = useState<TradeShareOptions>({
    showPrices: true,
    showSize: true,
    showUsername: true,
    showLogo: true,
  });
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
    return toPng(shareRef.current, { pixelRatio, cacheBust: true, backgroundColor: "#050708" });
  };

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
        a.download = `trade-${trade.ticker}-${Date.now()}.png`;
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
      a.download = `trade-${trade.ticker}-${Date.now()}.png`;
      a.click();
      toast.success("Downloaded share card");
    } catch (e) {
      console.error(e);
      toast.error("Couldn't generate image");
    } finally {
      setBusy(false);
    }
  };

  /** Render the animation frame-by-frame, then encode it in real time via MediaRecorder. */
  const handleVideo = async () => {
    if (busy) return;
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    setBusy(true);
    const FRAMES = 30;
    const FPS = 15;
    try {
      setStatus("Rendering frames…");
      const shots: HTMLImageElement[] = [];
      for (let i = 0; i < FRAMES; i++) {
        const val = i / (FRAMES - 1);
        setProgress(val);
        await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
        const url = await toPng(shareRef.current!, { pixelRatio: 0.75, cacheBust: i === 0, backgroundColor: "#050708" });
        const img = new Image();
        img.src = url;
        await img.decode();
        shots.push(img);
        setStatus(`Rendering frames… ${Math.round(((i + 1) / FRAMES) * 100)}%`);
      }

      setStatus("Encoding video…");
      const canvas = document.createElement("canvas");
      canvas.width = 810;
      canvas.height = 1440;
      const ctx = canvas.getContext("2d")!;
      const stream = canvas.captureStream(FPS);
      const mime = ["video/mp4;codecs=avc1.42E01E", "video/mp4", "video/webm;codecs=vp9", "video/webm"].find((m) =>
        MediaRecorder.isTypeSupported(m),
      );
      if (!mime) throw new Error("unsupported");
      const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 8_000_000 });
      const chunks: BlobPart[] = [];
      rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      const done = new Promise<void>((r) => (rec.onstop = () => r()));
      rec.start();

      const draw = (img: HTMLImageElement) => ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      for (const img of shots) {
        draw(img);
        await new Promise((r) => setTimeout(r, 1000 / FPS));
      }
      // hold the final frame
      for (let i = 0; i < FPS * 2; i++) {
        draw(shots[shots.length - 1]);
        await new Promise((r) => setTimeout(r, 1000 / FPS));
      }
      rec.stop();
      await done;

      const blob = new Blob(chunks, { type: mime });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `trade-${trade.ticker}-${Date.now()}.${mime.includes("mp4") ? "mp4" : "webm"}`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      toast.success(mime.includes("mp4") ? "Downloaded HD video" : "Downloaded HD video (WebM)", {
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
      <DialogContent className="max-h-[95vh] w-[96vw] max-w-6xl overflow-y-auto border-border/60 bg-[#0B0B0F] p-0">
        <DialogHeader className="border-b border-white/5 px-6 py-4">
          <DialogTitle className="flex items-center gap-2 text-base font-semibold">
            <Share2 className="h-4 w-4 text-primary" />
            Share Trade Card
          </DialogTitle>
        </DialogHeader>

        <div className="grid gap-6 p-6 lg:grid-cols-[1fr_320px]">
          {/* Preview */}
          <div className="glass-card overflow-hidden rounded-2xl p-3">
            <div className="mb-2 text-[10px] font-semibold uppercase tracking-[0.28em] text-muted-foreground">
              Preview
            </div>
            <div className="flex justify-center">
              <div
                style={{
                  width: 378,
                  height: 672,
                  overflow: "hidden",
                  borderRadius: 14,
                  border: "1px solid rgba(255,255,255,0.06)",
                }}
              >
                <div
                  style={{
                    transform: "scale(0.35)",
                    transformOrigin: "top left",
                    width: 1080,
                    height: 1920,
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
              <div className="mb-4 text-[10px] font-semibold uppercase tracking-[0.28em] text-muted-foreground">
                Share Card Settings
              </div>
              <div className="space-y-4">
                <ToggleRow
                  label="Show Entry & Exit Prices"
                  hint="Reveal execution levels on the card"
                  checked={options.showPrices}
                  onChange={(v) => setOptions((o) => ({ ...o, showPrices: v }))}
                />
                <ToggleRow
                  label="Show Trade Size / Contracts"
                  hint="Reveal position size"
                  checked={options.showSize}
                  onChange={(v) => setOptions((o) => ({ ...o, showSize: v }))}
                />
                <ToggleRow
                  label="Show Username"
                  hint={`Show ${displayName} @${handle}`}
                  checked={options.showUsername}
                  onChange={(v) => setOptions((o) => ({ ...o, showUsername: v }))}
                />
                <ToggleRow
                  label="Show Trade Sentinel Logo"
                  hint="Branded watermark at the top"
                  checked={options.showLogo}
                  onChange={(v) => setOptions((o) => ({ ...o, showLogo: v }))}
                />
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
              <Button
                onClick={play}
                disabled={busy}
                variant="ghost"
                className="w-full justify-center gap-2 text-muted-foreground"
              >
                <RotateCcw className="h-4 w-4" />
                Replay Animation
              </Button>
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
