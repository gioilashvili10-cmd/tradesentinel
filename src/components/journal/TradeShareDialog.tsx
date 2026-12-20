import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { toast } from "@/lib/island-toast";
import type { Trade } from "@/lib/trades";
import { Copy, Download, ImagePlus, Loader2, Music, RotateCcw, Share2, Video, X } from "lucide-react";
import { traceChartLine } from "@/lib/chartTrace";
import { illustrativeLine, loadMarketLine, type TradeLine } from "@/lib/tradeLine";
import { useServerFn } from "@tanstack/react-start";
import { fetchBacktestBars } from "@/lib/backtest.functions";
import { getSession } from "@/lib/auth";
import { useSubscription } from "@/hooks/useSubscription";
import { supabase } from "@/integrations/supabase/client";
import {
  CARD_ANIM_MS,
  DEFAULT_SHARE_OPTIONS,
  RATIOS,
  buildCardSpec,
  buildPnlSpec,
  type CardBackdrop,
  type PnlCardData,
  type ShareRatio,
  type ShareTheme,
  type TradeShareOptions,
} from "@/lib/shareCard/model";
import { drawCard, releaseCardLayers, renderCardCanvas } from "@/lib/shareCard/draw";
import { pickQuality } from "@/lib/shareCard/record";
import { offlineAudioSupported, offlineSupported, renderOffline } from "@/lib/shareCard/offline";

interface Props {
  trade: Trade | null;
  /** a P&L card (a day, a week, all time) instead of one trade */
  pnl?: PnlCardData | null;
  open: boolean;
  onClose: () => void;
}

const RATIO_LIST: ShareRatio[] = ["4:5", "1:1", "9:16", "16:9"];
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

/** Export quality: what the video is rendered at. Slower computers should use Fast; it is chosen automatically from the device. */
const EXPORT_QUALITY = {
  fast: { label: "Fast", hint: "720p · 30fps — quickest, for slower computers", scale: 2 / 3, fps: 30 },
  balanced: { label: "Balanced", hint: "1080p · 30fps", scale: 1, fps: 30 },
  hd: { label: "HD", hint: "1080p · 60fps — needs a fast computer", scale: 1, fps: 60 },
} as const;
type ExportQuality = keyof typeof EXPORT_QUALITY;

function guessExportQuality(): ExportQuality {
  try {
    const cores = navigator.hardwareConcurrency || 4;
    const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8;
    if (cores <= 4 || mem <= 4) return "fast";
  } catch {
    /* ignore */
  }
  return "balanced";
}

const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));

/** Move a video to a time and wait until that frame is ready to draw. */
async function seekVideo(v: HTMLVideoElement, t: number) {
  if (v.readyState < 2) await new Promise<void>((r) => { v.onloadeddata = () => r(); setTimeout(r, 2500); });
  const dur = v.duration && Number.isFinite(v.duration) ? v.duration : 1;
  v.currentTime = Math.min(dur - 0.05, Math.max(0, t));
  await new Promise<void>((r) => { v.onseeked = () => r(); setTimeout(r, 1500); });
}

export function TradeShareDialog({ trade: tradeIn, pnl = null, open, onClose }: Props) {
  const trade = tradeIn;
  // a P&L card is a wide clip by default (the trade card is portrait)
  const baseOptions = useMemo<TradeShareOptions>(() => (pnl ? { ...DEFAULT_SHARE_OPTIONS, ratio: "16:9" } : DEFAULT_SHARE_OPTIONS), [!!pnl]);

  // the verified seal next to the name: gold for the admin, blue for a lifetime plan
  const sub = useSubscription();
  const badge: "admin" | "lifetime" | null = sub.isAdmin ? "admin" : sub.isLifetime ? "lifetime" : null;
  const [options, setOptions] = useState<TradeShareOptions>(() => (pnl ? { ...DEFAULT_SHARE_OPTIONS, ratio: "16:9" } : DEFAULT_SHARE_OPTIONS));
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const statusElRef = useRef<HTMLDivElement>(null);
  // how much of a long backdrop video goes into the export (the card is a short clip: a minute of 1080p60 is slow for nothing)
  const [clipSec, setClipSec] = useState(15);
  const [exportQ, setExportQ] = useState<ExportQuality>(guessExportQuality);
  // The card is one canvas drawing: the preview, the PNG and every frame of the video come from the same code.
  const [canvasEl, setCanvasEl] = useState<HTMLCanvasElement | null>(null);
  const progressRef = useRef(1);
  const rafRef = useRef<number | null>(null);
  const specRef = useRef<ReturnType<typeof buildCardSpec> | null>(null);

  // ── custom backdrop (photo / video) ──
  const [bgImage, setBgImage] = useState<string | undefined>();
  const [bgVideoUrl, setBgVideoUrl] = useState<string | undefined>();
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
    }, CARD_ANIM_MS + 1200);
  }

  const set = useCallback(
    <K extends keyof TradeShareOptions>(key: K, value: TradeShareOptions[K]) =>
      setOptions((o) => ({ ...o, [key]: value })),
    [],
  );

  const { w: CW, h: CH } = RATIOS[options.ratio];
  // The preview never grows past the space it sits in, so on a phone the whole card fits the screen width
  const [previewBox, setPreviewBox] = useState<HTMLDivElement | null>(null);
  const [availW, setAvailW] = useState(0);
  useEffect(() => {
    if (!previewBox) return;
    const read = () => setAvailW(previewBox.clientWidth);
    read();
    const ro = new ResizeObserver(read);
    ro.observe(previewBox);
    return () => ro.disconnect();
  }, [previewBox]);
  const previewScale = useMemo(() => {
    const bounds = PREVIEW_BOUNDS[options.ratio];
    const w = availW > 0 ? Math.min(bounds.w, availW) : bounds.w;
    return Math.min(w / CW, bounds.h / CH);
  }, [CW, CH, options.ratio, availW]);
  const dpr = typeof window === "undefined" ? 1 : Math.min(2, window.devicePixelRatio || 1);
  const canvasW = Math.max(1, Math.round(CW * previewScale));
  const canvasH = Math.max(1, Math.round(CH * previewScale));

  useEffect(() => () => previewAudioRef.current?.pause(), []);
  // The chart screenshot as a data URL: a canvas that has drawn a remote image cannot be exported
  const [chartData, setChartData] = useState<string | null>(null);
  const chartUrl = trade?.chartImages?.[0] || trade?.chartImage || null;
  useEffect(() => {
    let alive = true;
    setChartData(null);
    if (!chartUrl || chartUrl.startsWith("data:")) { if (chartUrl) setChartData(chartUrl); return; }
    (async () => {
      try {
        const blob = await (await fetch(chartUrl)).blob();
        const dataUrl = await new Promise<string>((res, rej) => {
          const fr = new FileReader();
          fr.onload = () => res(String(fr.result));
          fr.onerror = () => rej(fr.error);
          fr.readAsDataURL(blob);
        });
        if (alive) setChartData(dataUrl);
      } catch {
        /* keep going without it */
      }
    })();
    return () => { alive = false; };
  }, [chartUrl]);
  // The price line: the trader's own chart screenshot first, else real 1-minute candles around the trade, else the labelled entry → exit line
  const fetchRecent = useServerFn(fetchBacktestBars);
  const [priceLine, setPriceLine] = useState<TradeLine | null>(null);
  const [marketBusy, setMarketBusy] = useState(false);
  const [traceBusy, setTraceBusy] = useState(false);
  const lineBusy = marketBusy || traceBusy;
  // the line was read off the trader's own chart screenshot: it wins over the market candles (what they see is the truth)
  const tracedRef = useRef(false);
  const [candles, setCandles] = useState<"pending" | "found" | "none">("pending");
  void candles;
  const lineId = trade ? `${trade.id}|${trade.ticker}|${trade.datetime}|${trade.entryTime}|${trade.exitTime}|${trade.entryPrice}|${trade.exitPrice}` : "";
  useEffect(() => {
    if (!open || !trade) return;
    let alive = true;
    setPriceLine(illustrativeLine(trade));
    setCandles("pending");
    setMarketBusy(true);
    (async () => {
      try {
        const { data } = await supabase.auth.getSession();
        const real = await loadMarketLine(trade, data.session?.access_token, undefined, undefined, async (symbol, range) => {
          const r = await fetchRecent({ data: { symbol, range } });
          return r.ok ? r.bars : null;
        });
        if (!alive) return;
        if (real) {
          if (!tracedRef.current) setPriceLine(real);
          setCandles("found");
        } else setCandles("none");
      } catch {
        if (alive) setCandles("none");
      } finally {
        if (alive) setMarketBusy(false);
      }
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, lineId]);
  // Read the line off the trader's own chart screenshot (every swing and swept high or low on the picture), with the buy /
  // sell arrows the chart draws placing the B and S markers.
  const traceSrc = chartData ?? chartUrl;
  useEffect(() => {
    tracedRef.current = false;
    if (!open || !trade || !traceSrc) { setTraceBusy(false); return; }
    let alive = true;
    setTraceBusy(true);
    (async () => {
      let traced: TradeLine | null = null;
      try {
        traced = await traceChartLine(traceSrc, trade, trade.entryPrice, trade.exitPrice);
      } catch {
        traced = null;
      }
      if (alive && traced) {
        tracedRef.current = true;
        setPriceLine(traced);
      }
      if (alive) setTraceBusy(false);
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, lineId, traceSrc]);
  useEffect(() => {
    if (!open) previewAudioRef.current?.pause();
  }, [open]);

  function pickBackground(file: File) {
    if (bgVideoUrl) URL.revokeObjectURL(bgVideoUrl);
    if (bgImage) URL.revokeObjectURL(bgImage);
    setBgVideoUrl(undefined);
    setBgImage(undefined);
    const url = URL.createObjectURL(file);
    if (file.type.startsWith("video/")) {
      const v = document.createElement("video");
      v.src = url;
      v.muted = true;
      v.loop = true;
      v.playsInline = true;
      v.preload = "auto";
      bgVideoRef.current = v;
      setBgVideoUrl(url);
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
  }

  // The backdrop as something the canvas can draw: the picked video or photo, else the trade's own chart screenshot
  // (but not while the price line is on: the line IS the chart then).
  const [bgEl, setBgEl] = useState<(CardBackdrop & { kind: "custom" | "video" | "chart" }) | null>(null);
  const chartBackdrop = options.showChart && !(options.showLine && priceLine) ? chartData : null;
  useEffect(() => {
    let alive = true;
    if (bgVideoUrl && bgVideoRef.current) {
      const v = bgVideoRef.current;
      const ready = () => {
        if (!alive) return;
        v.currentTime = Math.min(0.05, v.duration || 0);
        setBgEl({ el: v, w: v.videoWidth || 1080, h: v.videoHeight || 1920, kind: "video" });
      };
      if (v.readyState >= 2) ready();
      else v.addEventListener("loadeddata", ready, { once: true });
      return () => { alive = false; };
    }
    const src = bgImage ?? chartBackdrop;
    if (!src) { setBgEl(null); return; }
    const img = new Image();
    img.onload = () => alive && setBgEl({ el: img, w: img.naturalWidth, h: img.naturalHeight, kind: bgImage ? "custom" : "chart" });
    img.onerror = () => alive && setBgEl(null);
    img.src = src;
    return () => { alive = false; };
  }, [bgImage, bgVideoUrl, chartBackdrop]);

  const sess = getSession();
  const username = sess?.fullName || "Trader";
  const handle = username.toLowerCase().replace(/\s+/g, "");
  const displayName = username.toUpperCase();

  const t = (trade ?? {}) as Trade & { size?: number | string; contracts?: number };
  const entryPrice = t.entryPrice;
  const exitPrice = t.exitPrice;
  const size = t.quantity ?? t.size ?? t.contracts;

  const spec = useMemo(() => {
    const bg = bgEl ? { el: bgEl.el, w: bgEl.w, h: bgEl.h, blur: bgEl.kind === "chart" && options.blurChart } : null;
    if (pnl) return buildPnlSpec({ pnl, options, displayName, handle, badge, bg });
    if (!trade) return null;
    return buildCardSpec({
      trade,
      options,
      entryPrice,
      exitPrice,
      size,
      displayName,
      handle,
      badge,
      line: priceLine,
      bg: bgEl ? { el: bgEl.el, w: bgEl.w, h: bgEl.h, blur: bgEl.kind === "chart" && options.blurChart } : null,
    });
  }, [trade, pnl, options, entryPrice, exitPrice, size, displayName, handle, badge, priceLine, bgEl]);
  specRef.current = spec;

  const paint = useCallback(() => {
    const c = canvasEl;
    const sp = specRef.current;
    if (!c || !sp) return;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    drawCard(ctx, sp, progressRef.current, c.width / CW);
  }, [canvasEl, CW]);

  // the card is redrawn whenever anything it shows changes (this also keeps a resized canvas from going blank)
  useLayoutEffect(() => {
    paint();
  }, [paint, spec, canvasW, canvasH, dpr]);

  // A backdrop video keeps playing in the preview after the intro. A frame is drawn only when the video has a new one
  // (at most ~30 a second), so a heavy clip costs no more than playing it.
  const liveRef = useRef<{ v: HTMLVideoElement; id: number; raf: boolean } | null>(null);
  const stopLive = useCallback(() => {
    const l = liveRef.current;
    if (!l) return;
    if (l.raf) cancelAnimationFrame(l.id);
    else (l.v as HTMLVideoElement & { cancelVideoFrameCallback?: (n: number) => void }).cancelVideoFrameCallback?.(l.id);
    liveRef.current = null;
  }, []);
  const followBackdropVideo = useCallback(() => {
    stopLive();
    const v = bgVideoRef.current;
    if (!v) return;
    v.muted = true;
    v.loop = true;
    if (v.paused) void v.play().catch(() => {});
    const rv = v as HTMLVideoElement & { requestVideoFrameCallback?: (cb: () => void) => number };
    let last = 0;
    const frame = () => {
      const now = performance.now();
      if (now - last >= 30) {
        last = now;
        progressRef.current = 1;
        paint();
      }
      schedule();
    };
    const schedule = () => {
      if (rv.requestVideoFrameCallback) liveRef.current = { v, id: rv.requestVideoFrameCallback(frame), raf: false };
      else liveRef.current = { v, id: requestAnimationFrame(frame), raf: true };
    };
    schedule();
  }, [paint, stopLive]);

  const play = useCallback(() => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    stopLive();
    const v = bgVideoRef.current;
    if (v) {
      v.muted = true;
      v.currentTime = 0;
      void v.play().catch(() => {});
    }
    const start = performance.now();
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / CARD_ANIM_MS);
      progressRef.current = p;
      paint();
      if (p < 1) rafRef.current = requestAnimationFrame(tick);
      else if (specRef.current?.bg?.el === bgVideoRef.current && bgVideoRef.current) followBackdropVideo();
      else bgVideoRef.current?.pause();
    };
    progressRef.current = 0;
    rafRef.current = requestAnimationFrame(tick);
  }, [paint, stopLive, followBackdropVideo]);


  // choosing a backdrop video starts it right away in the preview
  const liveVideoEl = bgEl?.kind === "video" ? bgEl.el : null;
  useEffect(() => {
    if (open && canvasEl && liveVideoEl && !busy) play();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveVideoEl, open, canvasEl]);

  useEffect(() => {
    if (!open || !canvasEl) return;
    let alive = true;
    // wait for the webfonts so the first frames use the final type
    void (document.fonts?.ready ?? Promise.resolve()).then(() => alive && play());
    return () => {
      alive = false;
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      stopLive();
      bgVideoRef.current?.pause();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, canvasEl]);

  // one picture of the finished card (PNG / clipboard)
  const renderPng = async (): Promise<Blob> => {
    if (!specRef.current) throw new Error("no card");
    await (document.fonts?.ready ?? Promise.resolve());
    const v = bgVideoRef.current;
    if (v && specRef.current.bg?.el === v) await seekVideo(v, 1);
    const c = renderCardCanvas(specRef.current, 1, 2);
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/png"));
    if (!blob) throw new Error("no image");
    return blob;
  };

  if (!spec) return null;

  const fileBase = pnl ? `pnl-${Date.now()}` : `trade-${trade?.ticker ?? "card"}-${Date.now()}`;
  const saveBlob = (blob: Blob, name: string) => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };

  const handleCopy = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const blob = await renderPng();
      try {
        await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
        toast.success("Copied to clipboard!", { description: "Paste it into Discord, X, or anywhere." });
      } catch {
        saveBlob(blob, `${fileBase}.png`);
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
      saveBlob(await renderPng(), `${fileBase}.png`);
      toast.success("Downloaded share card");
    } catch (e) {
      console.error(e);
      toast.error("Couldn't generate image");
    } finally {
      setBusy(false);
    }
  };

  /**
   * Real-time export: the card is redrawn on a canvas every animation frame (60fps) and recorded
   * as it plays, so the download takes only as long as the animation itself.
   */
  const handleVideo = async () => {
    if (busy) return;
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    stopLive();
    setBusy(true);

    const HOLD_MS = 1200;
    const animMs = CARD_ANIM_MS;
    let audioCtx: AudioContext | null = null;
    let audioSrc: AudioBufferSourceNode | null = null;

    try {
      setStatus("Preparing…");
      await (document.fonts?.ready ?? Promise.resolve());
      const sp = specRef.current;
      if (!sp) throw new Error("no card");

      // a backdrop video plays from the start while it records
      const vid = bgVideoRef.current && sp.bg?.el === bgVideoRef.current ? bgVideoRef.current : null;
      if (vid) {
        vid.muted = true;
        vid.loop = true;
        await seekVideo(vid, 0);
      }

      // Preferred path: every frame is drawn and encoded one by one (WebCodecs) with its exact time, so nothing can be dropped and
      // the file is smooth on any computer — a slow one only takes longer. Real-time recording below is the fallback.
      const Q = EXPORT_QUALITY[exportQ];
      const OW = Math.round(CW * Q.scale);
      const OH = Math.round(CH * Q.scale);
      if ((await offlineSupported(OW, OH, Q.fps)) && (!soundUrl || (await offlineAudioSupported()))) {
        vid?.pause();
        try {
          let audio: { buffer: AudioBuffer; volume: number; loop: boolean } | null = null;
          if (soundUrl) {
            try {
              setStatus("Preparing sound…");
              const actx = new AudioContext({ sampleRate: 48000 });
              const buffer = await actx.decodeAudioData(await (await fetch(soundUrl)).arrayBuffer());
              void actx.close();
              audio = { buffer, volume, loop: !!audioFile }; // music loops; a video's own sound plays once
            } catch (err) {
              console.error(err);
              toast.warning("Couldn't read that audio — exporting without sound.");
            }
          }
          const durMs = vid && Number.isFinite(vid.duration) && vid.duration > 0 ? Math.min(clipSec * 1000, vid.duration * 1000) : 0;
          setStatus("Rendering…");
          // if no frame has been finished for 20 s the export is abandoned and the standard recorder takes over
          let beat = performance.now();
          let abandon = false;
          let stopWatch = () => {};
          const stuck = new Promise<never>((_, reject) => {
            const id = window.setInterval(() => {
              if (performance.now() - beat > 20_000) {
                abandon = true;
                window.clearInterval(id);
                reject(new Error("export stalled"));
              }
            }, 2000);
            stopWatch = () => window.clearInterval(id);
          });
          const job = renderOffline({
            spec: sp,
            width: OW,
            height: OH,
            fps: Q.fps,
            totalMs: Math.max(animMs + HOLD_MS, durMs),
            animMs,
            video: vid,
            audio,
            isCancelled: () => abandon,
            onProgress: (f) => {
              beat = performance.now();
              if (statusElRef.current) statusElRef.current.textContent = `Rendering… ${Math.round(f * 100)}%`;
            },
          });
          job.catch(() => {});
          let blob: Blob;
          try {
            blob = await Promise.race([job, stuck]);
          } finally {
            stopWatch();
          }
          saveBlob(blob, `${fileBase}.mp4`);
          toast.success(`Downloaded ${Q.fps}fps video`);
          return;
        } catch (err) {
          // never leave the person without a video: fall back to the real-time recorder below
          console.error(err);
          toast.info("Switching to the standard recorder…", { description: err instanceof Error && err.message ? err.message : undefined });
          vid?.pause();
          if (vid) await seekVideo(vid, 0);
        }
      }

      // Recording happens in real time: if this device cannot draw and encode 1080p60 fast enough the video glitches, so the
      // card is test-recorded for a moment first and the best quality that keeps up is used.
      setStatus("Checking this device…");
      const probeMime = ["video/mp4;codecs=avc1.64002A", "video/mp4", "video/webm;codecs=vp9", "video/webm"].find((m) => MediaRecorder.isTypeSupported(m));
      // a backdrop video must be playing during the test, otherwise the test never sees what decoding it costs
      if (vid) void vid.play().catch(() => {});
      // HD tests the device and steps down if needed; Fast and Balanced are used as they are
      const quality = exportQ !== "hd" ? { scale: Q.scale, fps: Q.fps } : probeMime ? await pickQuality(sp, CW, CH, probeMime, vid ? `video${sp.bg?.w}x${sp.bg?.h}` : "") : { scale: 1, fps: 60 };
      vid?.pause();
      const OUT_FPS = quality.fps;
      const SCALE = quality.scale;
      if (vid) await seekVideo(vid, 0);
      setStatus("Preparing…");

      const canvas = document.createElement("canvas");
      canvas.width = Math.round(CW * SCALE);
      canvas.height = Math.round(CH * SCALE);
      const ctx = canvas.getContext("2d", { alpha: false })!;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      // paint the finished card once up front, so the layer used after the intro is ready before the first frame
      drawCard(ctx, sp, 1, SCALE);
      drawCard(ctx, sp, 0, SCALE);

      const stream = canvas.captureStream(OUT_FPS);

      // optional soundtrack
      const vidDurMs = vid && Number.isFinite(vid.duration) && vid.duration > 0 ? Math.min(clipSec * 1000, vid.duration * 1000) : 0;
      const TOTAL_MS = Math.max(animMs + HOLD_MS, vidDurMs);
      const totalSec = TOTAL_MS / 1000;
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

      // 1080p at 60fps needs H.264 level 4.2 (0x2A); level 4.0 is too low and pushes some encoders onto a slow path.
      const videoOnly = [
        "video/mp4;codecs=avc1.64002A",
        "video/mp4;codecs=avc1.4D402A",
        "video/mp4;codecs=avc1.640028",
        "video/mp4;codecs=avc1.4D4028",
        "video/mp4;codecs=avc1.42E01E",
        "video/mp4",
        "video/webm;codecs=vp9",
        "video/webm",
      ];
      const withAudio = [
        "video/mp4;codecs=avc1.64002A,mp4a.40.2",
        "video/mp4;codecs=avc1.640028,mp4a.40.2",
        "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
        "video/mp4;codecs=avc1,mp4a.40.2",
        "video/webm;codecs=vp9,opus",
        "video/webm;codecs=vp8,opus",
        "video/webm",
      ];
      const mime = (audioReady ? withAudio : videoOnly).find((m) => MediaRecorder.isTypeSupported(m));
      if (!mime) throw new Error("unsupported");

      // ~12 Mbps is plenty for a 1080p60 social clip; the old 19–40 Mbps made the real-time encoder fall behind and stutter.
      const bitrate = Math.min(16_000_000, Math.max(8_000_000, Math.round(canvas.width * canvas.height * OUT_FPS * 0.1)));
      const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: bitrate, ...(audioReady ? { audioBitsPerSecond: 192_000 } : {}) });
      const chunks: BlobPart[] = [];
      rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      const done = new Promise<void>((r) => (rec.onstop = () => r()));

      setStatus("Recording…");
      rec.start();
      if (vid) void vid.play().catch(() => {});
      if (audioSrc && audioReady && audioCtx && fadeGain) {
        audioSrc.start();
        const t0 = audioCtx.currentTime;
        fadeGain.gain.setValueAtTime(volume, t0 + Math.max(0, totalSec - 0.9));
        fadeGain.gain.linearRampToValueAtTime(0, t0 + totalSec);
      }

      const started = performance.now();
      let lastStatus = 0;
      let due = 0;
      const FRAME_MS = 1000 / OUT_FPS;
      await new Promise<void>((resolve) => {
        const tick = () => {
          const el = performance.now() - started;
          // 120/144Hz screens call us more often than the recording can use: draw on a fixed schedule, not on every screen refresh.
          if (el < TOTAL_MS && el < due - 2) {
            requestAnimationFrame(tick);
            return;
          }
          due = el - due > FRAME_MS ? el + FRAME_MS : due + FRAME_MS;
          drawCard(ctx, sp, Math.min(1, el / animMs), SCALE);
          // the percentage goes straight into the text node: a React state update here re-rendered this whole dialog mid-recording
          if (el - lastStatus > 500) {
            lastStatus = el;
            if (statusElRef.current) statusElRef.current.textContent = `Recording… ${Math.min(100, Math.round((el / TOTAL_MS) * 100))}%`;
          }
          if (el >= TOTAL_MS) resolve();
          else requestAnimationFrame(tick);
        };
        tick();
      });

      rec.stop();
      await done;
      vid?.pause();
      try {
        audioSrc?.stop();
        void audioCtx?.close();
      } catch {
        /* ignore */
      }

      const blob = new Blob(chunks, { type: mime });
      saveBlob(blob, `${fileBase}.${mime.includes("mp4") ? "mp4" : "webm"}`);
      toast.success(mime.includes("mp4") ? "Downloaded 60fps HD video" : "Downloaded 60fps HD video (WebM)", {
        description: mime.includes("mp4") ? undefined : "Your browser doesn't support MP4 recording.",
      });
    } catch (e) {
      console.error(e);
      toast.error("Couldn't render the video", { description: e instanceof Error && e.message ? e.message : undefined });
    } finally {
      try {
        audioSrc?.stop();
        void audioCtx?.close();
      } catch {
        /* ignore */
      }
      if (specRef.current) releaseCardLayers(specRef.current);
      setStatus(null);
      setBusy(false);
      progressRef.current = 1;
      paint();
      if (specRef.current?.bg?.el && specRef.current.bg.el === bgVideoRef.current) followBackdropVideo();
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[95vh] w-[96vw] max-w-5xl overflow-y-auto border-border/60 bg-background p-0 lg:overflow-hidden">
        <DialogHeader className="border-b border-white/5 px-6 py-4">
          <DialogTitle className="flex items-center gap-2 text-base font-semibold">
            <Share2 className="h-4 w-4 text-primary" />
            {pnl ? "Share P&L Card" : "Share Trade Card"}
          </DialogTitle>
        </DialogHeader>

        <div className="grid items-start gap-4 p-4 lg:h-[calc(95vh-64px)] lg:grid-cols-[1fr_320px]">
          {/* Preview */}
          <div className="glass-card min-w-0 overflow-hidden rounded-2xl p-3 lg:self-center">
            <div className="mb-2 flex items-center justify-between gap-2">
              <div className="text-[10px] font-semibold uppercase tracking-[0.28em] text-muted-foreground">
                {options.ratio} · {CW}×{CH}
              </div>
              <div className="flex items-center gap-1">
                <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => { play(); playPreviewSound(); }} className="h-7 gap-1.5 px-2 text-xs text-muted-foreground">
                  <RotateCcw className="h-3.5 w-3.5" /> Replay
                </Button>
                <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => setOptions(baseOptions)} className="h-7 px-2 text-xs text-muted-foreground">
                  Reset
                </Button>
              </div>
            </div>
            <div ref={setPreviewBox} className="flex items-center justify-center overflow-hidden py-1">
              <canvas
                ref={setCanvasEl}
                width={Math.round(canvasW * dpr)}
                height={Math.round(canvasH * dpr)}
                style={{ width: canvasW, height: canvasH, borderRadius: 14, border: "1px solid rgba(255,255,255,0.06)", display: "block" }}
              />
            </div>
          </div>

          {/* Settings */}
          <div className="space-y-4 lg:h-full lg:overflow-y-auto lg:pr-1">
            {/* look */}
            <section className="space-y-2.5">
              <Cap>Look</Cap>
              <div className="grid grid-cols-4 gap-1 rounded-xl border border-border/60 bg-foreground/[0.03] p-1">
                {RATIO_LIST.map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => set("ratio", r)}
                    className={`rounded-lg py-1.5 text-[11px] font-semibold tabular-nums transition ${
                      options.ratio === r ? "bg-primary/15 text-primary shadow-[inset_0_0_0_1px_rgba(var(--theme-ui-rgb),0.45)]" : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2">
                {THEME_LIST.map((th) => (
                  <button
                    key={th.id}
                    type="button"
                    title={th.label}
                    aria-label={th.label}
                    aria-pressed={options.theme === th.id}
                    onClick={() => set("theme", th.id)}
                    className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg border py-1.5 text-[11px] font-medium transition ${
                      options.theme === th.id ? "border-primary/50 bg-primary/10 text-foreground" : "border-border/50 text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <span className="h-2.5 w-2.5 rounded-full" style={{ background: th.swatch, boxShadow: options.theme === th.id ? `0 0 8px ${th.swatch}` : undefined }} />
                    {th.label}
                  </button>
                ))}
              </div>
            </section>

            {/* what to show */}
            <section className="space-y-2.5">
              <Cap>Show</Cap>
              {pnl ? (
                <div className="grid grid-cols-2 gap-1.5">
                  <Chip label="Date" hint="The period's dates under the title" on={options.showDate} onChange={(v) => set("showDate", v)} />
                  <Chip label="Badge" hint="Number of accounts (or trades) under the figure" on={options.showSize} onChange={(v) => set("showSize", v)} />
                  <Chip label="Username" hint={`${displayName} @${handle}`} on={options.showUsername} onChange={(v) => set("showUsername", v)} />
                  <Chip label="Logo" hint="Essence mark at the top" on={options.showLogo} onChange={(v) => set("showLogo", v)} />
                  {pnl.pct !== null && <Chip label="% not $" hint="Show the return on the starting balance instead of the dollar amount" on={options.hideAmount} onChange={(v) => set("hideAmount", v)} />}
                </div>
              ) : (
              <div className="grid grid-cols-2 gap-1.5">
                <Chip label="Prices" hint="Entry & exit levels" on={options.showPrices} onChange={(v) => set("showPrices", v)} />
                <Chip label="Size" hint="Contracts / position size" on={options.showSize} onChange={(v) => set("showSize", v)} />
                <Chip label="Date" hint="Execution date in the header" on={options.showDate} onChange={(v) => set("showDate", v)} />
                <Chip label="Username" hint={`${displayName} @${handle}`} on={options.showUsername} onChange={(v) => set("showUsername", v)} />
                <Chip label="Logo" hint="Essence mark at the top" on={options.showLogo} onChange={(v) => set("showLogo", v)} />
                <Chip label="% not $" hint="Show return on risk instead of the dollar amount" on={options.hideAmount} onChange={(v) => set("hideAmount", v)} />
                <Chip
                  label="Price line"
                  hint={
                    !priceLine
                      ? "Needs entry and exit prices on the trade"
                      : lineBusy
                        ? "Loading the candles…"
                        : priceLine.kind === "market"
                          ? "Thin line from the real candles, with entry and exit markers"
                          : priceLine.kind === "traced"
                            ? "Thin line read off your chart screenshot (every swing and wick), with the entry and exit markers from its buy / sell arrows"
                            : "A made-up, market-like path through your entry and exit prices, labelled illustrative. Real candles need entry and exit times and a supported futures contract; a chart screenshot with buy / sell arrows works too"
                  }
                  on={options.showLine}
                  onChange={(v) => set("showLine", v)}
                />
                <Chip label="Chart" hint="Your chart screenshot as the backdrop" on={options.showChart} onChange={(v) => set("showChart", v)} />
                {options.showChart && <Chip label="Blur chart" hint="Keep the vibe, hide the levels" on={options.blurChart} onChange={(v) => set("blurChart", v)} />}
              </div>
              )}
            </section>

            {/* media */}
            <section className="space-y-2.5">
              <Cap>Backdrop &amp; sound</Cap>
              <div className="grid grid-cols-2 gap-1.5">
                <div className="flex min-w-0 items-center gap-1">
                  <Button type="button" variant="outline" size="sm" onClick={() => bgFileRef.current?.click()} className="h-9 min-w-0 flex-1 gap-1.5 border-border/60 px-2.5 text-xs" title="A video plays behind the card and is baked into the MP4">
                    <ImagePlus className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{bgImage || bgVideoUrl ? "Change" : "Photo / video"}</span>
                  </Button>
                  {(bgImage || bgVideoUrl) && (
                    <Button type="button" variant="ghost" size="icon" onClick={clearBackground} aria-label="Remove background" className="h-9 w-8 shrink-0">
                      <X className="h-3.5 w-3.5" />
                    </Button>
                  )}
                </div>
                <div className="flex min-w-0 items-center gap-1">
                  <Button type="button" variant="outline" size="sm" onClick={() => audioFileRef.current?.click()} className="h-9 min-w-0 flex-1 gap-1.5 border-border/60 px-2.5 text-xs" title="Music is mixed into the MP4 and fades out at the end">
                    <Music className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{audioFile ? audioFile.name : "Music"}</span>
                  </Button>
                  {audioFile && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label="Remove audio"
                      className="h-9 w-8 shrink-0"
                      onClick={() => {
                        URL.revokeObjectURL(audioFile.url);
                        setAudioFile(undefined);
                      }}
                    >
                      <X className="h-3.5 w-3.5" />
                    </Button>
                  )}
                </div>
                <input ref={bgFileRef} type="file" accept="image/*,video/*" className="hidden"
                  onChange={(e) => { const f = e.target.files?.[0]; if (f) pickBackground(f); e.target.value = ""; }} />
                <input ref={audioFileRef} type="file" accept="audio/*" className="hidden"
                  onChange={(e) => { const f = e.target.files?.[0]; if (f) pickAudio(f); e.target.value = ""; }} />
              </div>
              {bgVideoUrl && !audioFile && <Chip label="Use the video's sound" on={useVideoSound} onChange={setUseVideoSound} />}
              {bgVideoUrl && (
                <div className="flex items-center gap-1.5" title="How much of the backdrop video is exported. Shorter exports finish much faster.">
                  <span className="shrink-0 text-[11px] text-muted-foreground">Length</span>
                  {[10, 15, 30, 60].map((n) => (
                    <button
                      key={n}
                      type="button"
                      aria-pressed={clipSec === n}
                      onClick={() => setClipSec(n)}
                      className={`h-8 flex-1 rounded-lg border text-xs font-medium transition ${
                        clipSec === n ? "border-primary/50 bg-primary/10 text-foreground" : "border-border/50 bg-foreground/[0.02] text-muted-foreground hover:border-border hover:text-foreground"
                      }`}
                    >
                      {n}s
                    </button>
                  ))}
                </div>
              )}
              {((!pnl && options.showChart) || bgImage || bgVideoUrl) && (
                <Meter label="Backdrop dim" value={Math.round(options.dim * 100)}>
                  <Slider value={[options.dim * 100]} min={0} max={80} step={5} onValueChange={([v]) => set("dim", v / 100)} />
                </Meter>
              )}
              {soundUrl && (
                <Meter label="Volume" value={Math.round(volume * 100)}>
                  <Slider value={[volume * 100]} min={0} max={100} step={5} onValueChange={([v]) => setVolume(v / 100)} />
                </Meter>
              )}
            </section>

            {/* export */}
            <section className="space-y-2 border-t border-border/50 pt-4">
              <Button onClick={handleCopy} disabled={busy} className="auth-cta h-10 w-full justify-center gap-2">
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Copy className="h-4 w-4" />}
                Copy image
              </Button>
              <div className="grid grid-cols-2 gap-2">
                <Button onClick={handleDownload} disabled={busy} variant="outline" className="h-9 justify-center gap-1.5 border-border/60 text-xs">
                  <Download className="h-3.5 w-3.5" /> PNG
                </Button>
                <Button onClick={handleVideo} disabled={busy} variant="outline" className="h-9 justify-center gap-1.5 border-primary/40 text-xs text-primary hover:bg-primary/10" title="60fps HD video with your sound">
                  {busy && status ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Video className="h-3.5 w-3.5" />} MP4 video
                </Button>
              </div>
              <div className="flex items-center gap-1.5" title="Video quality. Pick Fast if exporting is slow or the video stutters.">
                <span className="shrink-0 text-[11px] text-muted-foreground">Video</span>
                {(Object.keys(EXPORT_QUALITY) as ExportQuality[]).map((k) => (
                  <button
                    key={k}
                    type="button"
                    disabled={busy}
                    aria-pressed={exportQ === k}
                    title={EXPORT_QUALITY[k].hint}
                    onClick={() => setExportQ(k)}
                    className={`h-8 flex-1 rounded-lg border text-xs font-medium transition ${
                      exportQ === k ? "border-primary/50 bg-primary/10 text-foreground" : "border-border/50 bg-foreground/[0.02] text-muted-foreground hover:border-border hover:text-foreground"
                    }`}
                  >
                    {EXPORT_QUALITY[k].label}
                  </button>
                ))}
              </div>
              {status && (
                <div ref={statusElRef} className="text-center text-[11px] text-muted-foreground">
                  {status}
                </div>
              )}
            </section>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Cap({ children }: { children: ReactNode }) {
  return <div className="text-[10px] font-semibold uppercase tracking-[0.24em] text-muted-foreground">{children}</div>;
}

/** One on/off choice as a compact pill. */
function Chip({ label, hint, on, onChange }: { label: string; hint?: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      type="button"
      title={hint}
      aria-pressed={on}
      onClick={() => onChange(!on)}
      className={`flex h-9 items-center gap-2 rounded-lg border px-2.5 text-left text-xs font-medium transition ${
        on ? "border-primary/50 bg-primary/10 text-foreground" : "border-border/50 bg-foreground/[0.02] text-muted-foreground hover:border-border hover:text-foreground"
      }`}
    >
      <span className={`h-1.5 w-1.5 shrink-0 rounded-full transition ${on ? "bg-primary shadow-[0_0_6px_rgb(var(--theme-ui-rgb))]" : "bg-muted-foreground/30"}`} />
      <span className="truncate">{label}</span>
    </button>
  );
}

function Meter({ label, value, children }: { label: string; value: number; children: ReactNode }) {
  return (
    <div className="space-y-2 rounded-lg border border-border/50 bg-foreground/[0.02] px-3 py-2.5">
      <div className="flex items-center justify-between text-xs">
        <span className="font-medium text-foreground/90">{label}</span>
        <span className="tabular-nums text-muted-foreground">{value}%</span>
      </div>
      {children}
    </div>
  );
}
