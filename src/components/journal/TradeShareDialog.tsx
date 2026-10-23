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
import { Copy, Download, ImagePlus, Loader2, Music, RotateCcw, Share2, Upload, Video, Volume2, X } from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { fetchMarketBars } from "@/lib/market.functions";
import {
  alignSeries,
  buildChart,
  clearSeries,
  loadSeries,
  parseBarsCsv,
  saveSeries,
  tradeTimesMs,
  yahooSymbol,
  type SeriesRecord,
} from "@/lib/priceSeries";
import { getSession } from "@/lib/auth";

interface Props {
  trade: Trade | null;
  open: boolean;
  onClose: () => void;
}

const ANIM_BASE_MS = 2600;
const ANIM_CHART_MS = 5200;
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
  const animMsRef = useRef(ANIM_BASE_MS);

  // ── real price action ──
  const fetchBars = useServerFn(fetchMarketBars);
  const [series, setSeries] = useState<SeriesRecord | null>(null);
  const [seriesBusy, setSeriesBusy] = useState(false);
  const [seriesMsg, setSeriesMsg] = useState<string | null>(null);
  const [useAnyway, setUseAnyway] = useState(false);
  const csvRef = useRef<HTMLInputElement>(null);
  // ── custom backdrop (photo / video) ──
  const [bgImage, setBgImage] = useState<string | undefined>();
  const [bgVideoUrl, setBgVideoUrl] = useState<string | undefined>();
  const [bgFrame, setBgFrame] = useState<string | undefined>();
  const bgFileRef = useRef<HTMLInputElement>(null);
  const bgVideoRef = useRef<HTMLVideoElement | null>(null);
  // ── sound (music file, or the backdrop video's own audio) ──
  const [audioFile, setAudioFile] = useState<{ url: string; name: string } | undefined>();
  const [useVideoSound, setUseVideoSound] = useState(true);
  const [volume, setVolume] = useState(0.9);
  const audioFileRef = useRef<HTMLInputElement>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const soundUrl = audioFile?.url ?? (bgVideoUrl && useVideoSound ? bgVideoUrl : undefined);

  function playPreviewSound() {
    previewAudioRef.current?.pause();
    if (!soundUrl) return;
    const a = new Audio(soundUrl);
    a.volume = volume;
    previewAudioRef.current = a;
    void a.play().catch(() => {});
    window.setTimeout(() => {
      if (previewAudioRef.current === a) a.pause();
    }, animMsRef.current + 1200);
  }

  const play = useCallback(() => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / animMsRef.current);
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

  // Load saved price data for this trade; otherwise try the online source once.
  const tradeId = trade?.id;
  useEffect(() => {
    if (!open || !trade) return;
    let alive = true;
    setSeries(null);
    setSeriesMsg(null);
    setUseAnyway(false);
    void (async () => {
      const saved = await loadSeries(trade.id);
      if (!alive) return;
      if (saved) {
        setSeries(saved);
        return;
      }
      await fetchOnline(true, () => alive);
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, tradeId]);

  const times = useMemo(() => (trade ? tradeTimesMs(trade) : null), [trade]);
  const ep = trade?.entryPrice;
  const xp = trade?.exitPrice;
  const align = useMemo(() => {
    if (!series || !times || !ep || !xp) return null;
    return alignSeries(series.bars, series.interval, times, ep, xp);
  }, [series, times, ep, xp]);
  const matches = !!align && align.covered && align.entryOk && align.exitOk;
  const chart = useMemo(() => {
    if (!series || !times || !ep || !xp || !align || !align.covered) return null;
    if (!matches && !useAnyway) return null;
    return buildChart(series.bars, series.interval, times, ep, xp, align.offsetMs);
  }, [series, times, ep, xp, align, matches, useAnyway]);
  const hasChart = !!chart && options.showPriceLine;
  animMsRef.current = hasChart ? ANIM_CHART_MS : ANIM_BASE_MS;
  // Price data arrives after the dialog opens — replay so the line is seen drawing itself.
  useEffect(() => {
    if (hasChart && open) play();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasChart]);
  useEffect(() => () => previewAudioRef.current?.pause(), []);
  useEffect(() => {
    if (!open) previewAudioRef.current?.pause();
  }, [open]);

  async function fetchOnline(silent: boolean, alive: () => boolean = () => true) {
    if (!trade) return;
    const sym = yahooSymbol(trade.ticker);
    const tm = tradeTimesMs(trade);
    if (!tm || !trade.entryPrice || !trade.exitPrice) {
      if (!silent) setSeriesMsg("This trade needs entry/exit price and time to draw the price line.");
      return;
    }
    if (!sym) {
      if (!silent) setSeriesMsg(`No online source for “${trade.ticker}”. Import a CSV from your chart instead.`);
      return;
    }
    setSeriesBusy(true);
    if (!silent) setSeriesMsg(null);
    try {
      const r = await fetchBars({ data: { symbol: sym, fromMs: tm.entry - 3 * 3_600_000, toMs: tm.exit + 2 * 3_600_000 } });
      if (!alive()) return;
      if (!r.ok) {
        if (!silent)
          setSeriesMsg(
            r.error === "too_old"
              ? "Online data only covers the last ~2 months. Import a CSV from your chart for older trades."
              : "Couldn't load online data. Import a CSV from your chart instead.",
          );
        else if (r.error === "too_old") setSeriesMsg("Older than the online data window — import a CSV to add the price line.");
        return;
      }
      const rec: SeriesRecord = { bars: r.bars, source: "online", interval: r.interval, savedAt: Date.now() };
      const al = alignSeries(rec.bars, rec.interval, tm, trade.entryPrice, trade.exitPrice);
      if (!(al.covered && al.entryOk && al.exitOk)) {
        setSeriesMsg("Online prices don't match your fills (different contract or feed). Import a CSV from your own chart for an exact line.");
        return;
      }
      await saveSeries(trade.id, rec);
      if (alive()) setSeries(rec);
    } catch {
      if (!silent && alive()) setSeriesMsg("Couldn't load online data. Import a CSV from your chart instead.");
    } finally {
      if (alive()) setSeriesBusy(false);
    }
  }

  async function importCsv(file: File) {
    if (!trade) return;
    setSeriesBusy(true);
    setSeriesMsg(null);
    try {
      const { bars, interval } = parseBarsCsv(await file.text());
      const rec: SeriesRecord = { bars, source: "csv", interval, savedAt: Date.now() };
      await saveSeries(trade.id, rec);
      setSeries(rec);
      setUseAnyway(false);
    } catch (e) {
      setSeriesMsg((e as Error).message || "Couldn't read that file.");
    } finally {
      setSeriesBusy(false);
    }
  }

  function pickBackground(file: File) {
    if (bgVideoUrl) URL.revokeObjectURL(bgVideoUrl);
    setBgVideoUrl(undefined);
    setBgImage(undefined);
    const url = URL.createObjectURL(file);
    if (file.type.startsWith("video/")) {
      setBgVideoUrl(url);
      const v = document.createElement("video");
      v.src = url;
      v.muted = true;
      v.playsInline = true;
      v.preload = "auto";
      bgVideoRef.current = v;
    } else {
      bgVideoRef.current = null;
      setBgImage(url);
    }
  }
  function pickAudio(file: File) {
    if (audioFile) URL.revokeObjectURL(audioFile.url);
    setAudioFile({ url: URL.createObjectURL(file), name: file.name });
  }

  function clearBackground() {
    if (bgVideoUrl) URL.revokeObjectURL(bgVideoUrl);
    if (bgImage) URL.revokeObjectURL(bgImage);
    bgVideoRef.current = null;
    setBgVideoUrl(undefined);
    setBgImage(undefined);
    setBgFrame(undefined);
  }

  /** Seek the hidden copy of the backdrop video and return that frame as a JPEG, cropped like object-fit: cover. */
  async function grabVideoFrame(timeSec: number): Promise<string | undefined> {
    const v = bgVideoRef.current;
    if (!v) return undefined;
    if (v.readyState < 2) await new Promise<void>((r) => { v.onloadeddata = () => r(); setTimeout(r, 2500); });
    const dur = v.duration && Number.isFinite(v.duration) ? v.duration : 1;
    v.currentTime = Math.min(dur - 0.05, Math.max(0, timeSec % dur));
    await new Promise<void>((r) => { v.onseeked = () => r(); setTimeout(r, 1500); });
    const vw = v.videoWidth || 1080;
    const vh = v.videoHeight || 1920;
    const c = document.createElement("canvas");
    c.width = CW;
    c.height = CH;
    const g = c.getContext("2d");
    if (!g) return undefined;
    const k = Math.max(CW / vw, CH / vh);
    const dw = vw * k;
    const dh = vh * k;
    g.drawImage(v, (CW - dw) / 2, (CH - dh) / 2, dw, dh);
    return c.toDataURL("image/jpeg", 0.88);
  }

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
    // <video> can't be rasterised by the DOM-to-image step — swap in a still frame first.
    if (bgVideoRef.current) {
      setBgFrame(await grabVideoFrame(1));
      await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
      await new Promise<void>((r) => setTimeout(r, 40));
    }
    try {
      return await toPng(shareRef.current, {
        pixelRatio,
        cacheBust: true,
        backgroundColor: "#050708",
        width: CW,
        height: CH,
      });
    } finally {
      if (bgVideoRef.current) setBgFrame(undefined);
    }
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
    const FRAMES = Math.round((animMsRef.current / 1000) * CAPTURE_FPS);
    // Keep pixels sharp but stay inside canvas/encoder limits for 1080p+ cards.
    const SCALE = CW >= 1080 ? 1 : 1.5;

    try {
      setStatus("Rendering frames…");
      const shots: Array<ImageBitmap | HTMLImageElement> = [];
      for (let i = 0; i < FRAMES; i++) {
        setProgress(i / (FRAMES - 1));
        if (bgVideoRef.current) {
          const fr = await grabVideoFrame(i / CAPTURE_FPS);
          setBgFrame(fr);
        }
        await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
        if (bgVideoRef.current) await new Promise<void>((r) => setTimeout(r, 25));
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

      // Optional soundtrack: decode it and route it into the recording as an audio track.
      const totalSec = FRAMES / CAPTURE_FPS + HOLD_MS / 1000;
      let audioCtx: AudioContext | null = null;
      let audioSrc: AudioBufferSourceNode | null = null;
      let audioReady = false;
      let fadeGain: GainNode | null = null;
      if (soundUrl) {
        try {
          setStatus("Preparing sound…");
          audioCtx = new AudioContext();
          const buf = await audioCtx.decodeAudioData(await (await fetch(soundUrl)).arrayBuffer());
          const dest = audioCtx.createMediaStreamDestination();
          const gain = audioCtx.createGain();
          gain.gain.setValueAtTime(volume, audioCtx.currentTime);
          audioSrc = audioCtx.createBufferSource();
          audioSrc.buffer = buf;
          audioSrc.loop = !!audioFile; // music loops; a video's own sound plays once
          audioSrc.connect(gain);
          gain.connect(dest);
          const track = dest.stream.getAudioTracks()[0];
          if (track) {
            stream.addTrack(track);
            audioReady = true;
            fadeGain = gain;
          }
        } catch (err) {
          console.error(err);
          audioReady = false;
          toast.warning("Couldn't read that audio — exporting without sound.");
        }
      }

      const videoOnly = [
        "video/mp4;codecs=avc1.640028",
        "video/mp4;codecs=avc1.4D4028",
        "video/mp4;codecs=avc1.42E01E",
        "video/mp4",
        "video/webm;codecs=vp9",
        "video/webm",
      ];
      const withAudio = [
        "video/mp4;codecs=avc1.640028,mp4a.40.2",
        "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
        "video/mp4;codecs=avc1,mp4a.40.2",
        "video/webm;codecs=vp9,opus",
        "video/webm;codecs=vp8,opus",
        "video/webm",
      ];
      const mime = (audioReady ? withAudio : videoOnly).find((m) => MediaRecorder.isTypeSupported(m));
      if (!mime) throw new Error("unsupported");

      // ~0.15 bits per pixel per frame keeps 1080x1920@60 visually lossless.
      const bitrate = Math.min(
        40_000_000,
        Math.max(12_000_000, Math.round(canvas.width * canvas.height * OUT_FPS * 0.15)),
      );
      const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: bitrate, ...(audioReady ? { audioBitsPerSecond: 192_000 } : {}) });
      const chunks: BlobPart[] = [];
      rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      const done = new Promise<void>((r) => (rec.onstop = () => r()));
      rec.start();
      if (audioSrc && audioReady && audioCtx && fadeGain) {
        audioSrc.start();
        const t0 = audioCtx.currentTime;
        fadeGain.gain.setValueAtTime(volume, t0 + Math.max(0, totalSec - 0.9));
        fadeGain.gain.linearRampToValueAtTime(0, t0 + totalSec);
      }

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
      try {
        audioSrc?.stop();
        void audioCtx?.close();
      } catch {
        /* ignore */
      }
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
      setBgFrame(undefined);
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
                    chart={chart}
                    bgImage={bgImage}
                    bgVideoUrl={bgVideoUrl}
                    bgFrame={bgFrame}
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
              <div className="mb-3 flex items-center justify-between">
                <div className="text-[10px] font-semibold uppercase tracking-[0.28em] text-muted-foreground">
                  Price action
                </div>
                {series && (
                  <button
                    onClick={async () => {
                      await clearSeries(trade.id);
                      setSeries(null);
                      setSeriesMsg(null);
                    }}
                    className="text-[11px] text-muted-foreground hover:text-foreground"
                  >
                    Remove
                  </button>
                )}
              </div>
              <ToggleRow
                label="Real price line"
                hint="Animated line with exact entry & exit markers"
                checked={options.showPriceLine}
                onChange={(v) => set("showPriceLine", v)}
              />
              <div className="mt-3 rounded-lg border border-white/5 bg-black/30 px-3 py-2.5 text-[12px] leading-relaxed">
                {seriesBusy ? (
                  <span className="flex items-center gap-2 text-muted-foreground">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading price data…
                  </span>
                ) : series && align ? (
                  <div className="space-y-1">
                    <div className="text-foreground/90">
                      {series.bars.length.toLocaleString()} bars · {Math.round(series.interval / 60000)}m ·{" "}
                      {series.source === "csv" ? "your CSV" : "online"}
                    </div>
                    {!align.covered ? (
                      <div className="text-amber-400">These bars don't cover the trade's time. Import a file that includes it.</div>
                    ) : matches ? (
                      <div className="text-emerald-400">
                        ✓ Entry {ep?.toLocaleString()} and exit {xp?.toLocaleString()} found in the data
                        {align.offsetMs ? ` (clock shifted ${align.offsetMs > 0 ? "+" : ""}${align.offsetMs / 3_600_000}h)` : ""}
                      </div>
                    ) : (
                      <div className="text-amber-400">
                        {align.entryOk ? "" : "Entry price isn't inside the bars at that time. "}
                        {align.exitOk ? "" : "Exit price isn't inside the bars at that time. "}
                        {useAnyway ? (
                          "Drawing anyway — markers sit at your exact prices."
                        ) : (
                          <>
                            Check the times/contract.{" "}
                            <button className="underline" onClick={() => setUseAnyway(true)}>Use anyway</button>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                ) : (
                  <span className="text-muted-foreground">
                    No price data yet. Import a CSV from your chart (TradingView → Export chart data, 1m bars) or fetch it online.
                  </span>
                )}
                {seriesMsg && <div className="mt-1 text-amber-400">{seriesMsg}</div>}
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <Button type="button" variant="outline" size="sm" disabled={seriesBusy} onClick={() => csvRef.current?.click()} className="gap-1.5 border-border/60">
                  <Upload className="h-3.5 w-3.5" /> Import CSV
                </Button>
                <Button type="button" variant="outline" size="sm" disabled={seriesBusy} onClick={() => void fetchOnline(false)} className="gap-1.5 border-border/60">
                  Fetch online
                </Button>
                <input
                  ref={csvRef}
                  type="file"
                  accept=".csv,text/csv,text/plain"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void importCsv(f);
                    e.target.value = "";
                  }}
                />
              </div>
            </div>

            <div className="glass-card rounded-2xl p-5">
              <div className="mb-3 text-[10px] font-semibold uppercase tracking-[0.28em] text-muted-foreground">
                Background
              </div>
              <div className="flex items-center gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => bgFileRef.current?.click()} className="flex-1 gap-1.5 border-border/60">
                  <ImagePlus className="h-3.5 w-3.5" />
                  {bgImage || bgVideoUrl ? "Change photo / video" : "Upload photo / video"}
                </Button>
                {(bgImage || bgVideoUrl) && (
                  <Button type="button" variant="ghost" size="sm" onClick={clearBackground} aria-label="Remove background">
                    <X className="h-4 w-4" />
                  </Button>
                )}
                <input
                  ref={bgFileRef}
                  type="file"
                  accept="image/*,video/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) pickBackground(f);
                    e.target.value = "";
                  }}
                />
              </div>
              <p className="mt-2 text-[11px] text-muted-foreground">
                A video plays behind the card and is baked into the MP4.
              </p>
            </div>

            <div className="glass-card rounded-2xl p-5">
              <div className="mb-3 flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.28em] text-muted-foreground">
                <Volume2 className="h-3.5 w-3.5" /> Sound
              </div>
              {bgVideoUrl && !audioFile && (
                <ToggleRow
                  label="Use the video's own sound"
                  hint="Keeps the audio of your background video"
                  checked={useVideoSound}
                  onChange={setUseVideoSound}
                />
              )}
              <div className={`flex items-center gap-2 ${bgVideoUrl && !audioFile ? "mt-3" : ""}`}>
                <Button type="button" variant="outline" size="sm" onClick={() => audioFileRef.current?.click()} className="min-w-0 flex-1 gap-1.5 border-border/60">
                  <Music className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{audioFile ? audioFile.name : "Add music / audio"}</span>
                </Button>
                {audioFile && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    aria-label="Remove audio"
                    onClick={() => {
                      URL.revokeObjectURL(audioFile.url);
                      setAudioFile(undefined);
                    }}
                  >
                    <X className="h-4 w-4" />
                  </Button>
                )}
                <input
                  ref={audioFileRef}
                  type="file"
                  accept="audio/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) pickAudio(f);
                    e.target.value = "";
                  }}
                />
              </div>
              {soundUrl && (
                <div className="mt-3 rounded-lg border border-white/5 bg-black/30 px-3 py-3">
                  <div className="mb-2 flex items-center justify-between text-sm">
                    <span className="font-medium text-foreground/90">Volume</span>
                    <span className="text-[11px] text-muted-foreground">{Math.round(volume * 100)}%</span>
                  </div>
                  <Slider value={[volume * 100]} min={0} max={100} step={5} onValueChange={([v]) => setVolume(v / 100)} />
                  <p className="mt-2 text-[11px] text-muted-foreground">
                    Press Replay to hear it. The sound is mixed into the downloaded MP4 and fades out at the end.
                  </p>
                </div>
              )}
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
                  onClick={() => {
                    play();
                    playPreviewSound();
                  }}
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
