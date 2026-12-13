import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { toPng } from "html-to-image";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { toast } from "@/lib/island-toast";
import type { Trade } from "@/lib/trades";
import {
  DEFAULT_SHARE_OPTIONS,
  RATIOS,
  ShareableTradeCard,
  THEMES,
  type ShareRatio,
  type ShareTheme,
  type TradeShareOptions,
} from "./ShareableTradeCard";
import { Copy, Download, ImagePlus, Loader2, Music, RotateCcw, Share2, Video, X } from "lucide-react";
import { extractLayout, renderFrame, type RenderSpec } from "@/lib/shareCanvas";
import { traceChartLine } from "@/lib/chartTrace";
import { illustrativeLine, lineFrac, lineWarp, liveResult, loadMarketLine, type TradeLine } from "@/lib/tradeLine";
import { RECAP, RecapTradeCard, recapText } from "./RecapTradeCard";
import { useServerFn } from "@tanstack/react-start";
import { fetchBacktestBars } from "@/lib/backtest.functions";
import { fmtMoney } from "@/lib/format";
import { getSession } from "@/lib/auth";
import { supabase } from "@/integrations/supabase/client";

interface Props {
  trade: Trade | null;
  open: boolean;
  onClose: () => void;
}

const ANIM_BASE_MS = 2600;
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

export function TradeShareDialog({ trade: tradeIn, open, onClose }: Props) {
  const trade = tradeIn;

  const [options, setOptions] = useState<TradeShareOptions>(DEFAULT_SHARE_OPTIONS);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [progress, setProgress] = useState(1);
  const shareRef = useRef<HTMLDivElement>(null);
  const rafRef = useRef<number | null>(null);
  const animMsRef = useRef(ANIM_BASE_MS);
  // the recap lets the line (and the result along it) take its time
  animMsRef.current = options.style === "recap" ? 9000 : ANIM_BASE_MS;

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

  useEffect(() => () => previewAudioRef.current?.pause(), []);
  // The chart screenshot as a data URL too: remote images are dropped by the PNG export on some browsers (phones)
  const [chartData, setChartData] = useState<string | null>(null);
  const chartUrl = trade?.chartImages?.[0] || trade?.chartImage || null;
  useEffect(() => {
    let alive = true;
    setChartData(null);
    if (!chartUrl || chartUrl.startsWith("data:")) return;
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
        /* keep the remote URL */
      }
    })();
    return () => { alive = false; };
  }, [chartUrl]);
  // The price line: real 1-minute candles around the trade when we have them, else the labelled entry → exit line
  const fetchRecent = useServerFn(fetchBacktestBars);
  const [priceLine, setPriceLine] = useState<TradeLine | null>(null);
  const [marketBusy, setMarketBusy] = useState(false);
  const [traceBusy, setTraceBusy] = useState(false);
  const lineBusy = marketBusy || traceBusy;
  // the line was read off the trader's own chart screenshot: it wins over the market candles (what they see is the truth)
  const tracedRef = useRef(false);
  // "none" = looked, no real candles; "pending" = still looking; "found" = real candles are on the card
  const [candles, setCandles] = useState<"pending" | "found" | "none">("pending");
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
  // sell arrows the chart draws placing the B and S markers. When it reads, it is used instead of the market candles, so the
  // card shows exactly the chart the trader sees; when it does not, the market candles (or the labelled line) stay.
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
  // The profile photo, fetched once as a data URL so the PNG/MP4 export can draw it
  const [avatarData, setAvatarData] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    const stored = getSession()?.avatarUrl ?? null;
    if (!stored) { setAvatarData(null); return; }
    (async () => {
      try {
        let url = stored;
        if (!/^https?:\/\//i.test(url)) {
          const { data } = await supabase.storage.from("avatars").createSignedUrl(url, 3600);
          if (!data?.signedUrl) return;
          url = data.signedUrl;
        }
        const blob = await (await fetch(url)).blob();
        const dataUrl = await new Promise<string>((res, rej) => {
          const fr = new FileReader();
          fr.onload = () => res(String(fr.result));
          fr.onerror = () => rej(fr.error);
          fr.readAsDataURL(blob);
        });
        if (alive) setAvatarData(dataUrl);
      } catch {
        if (alive) setAvatarData(null);
      }
    })();
    return () => { alive = false; };
  }, []);
  useEffect(() => {
    if (!open) previewAudioRef.current?.pause();
  }, [open]);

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
      const opts = { pixelRatio, cacheBust: true, backgroundColor: "#050708", width: CW, height: CH };
      // First pass warms the image cache (Safari/phones skip images on the first render), second pass is the real one
      await toPng(shareRef.current, opts).catch(() => undefined);
      return await toPng(shareRef.current, opts);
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
   * Real-time export: the card is redrawn on a canvas every animation frame (60fps) and recorded
   * as it plays, so the download takes only as long as the animation itself.
   */
  const handleVideo = async () => {
    if (busy) return;
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    setBusy(true);

    const OUT_FPS = 60;
    const HOLD_MS = 1200;
    const SCALE = CW >= 1080 ? 1 : 1.5;
    const animMs = animMsRef.current;
    let audioCtx: AudioContext | null = null;
    let audioSrc: AudioBufferSourceNode | null = null;

    try {
      setStatus("Preparing…");
      setProgress(1);
      await (document.fonts?.ready ?? Promise.resolve());
      await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
      if (!shareRef.current) throw new Error("no card");
      const items = extractLayout(shareRef.current, CW);

      // backdrop: playing video, still image, or none
      let bg: { el: CanvasImageSource; w: number; h: number } | null = null;
      const vid = bgVideoRef.current;
      if (vid) {
        vid.muted = true;
        vid.loop = true;
        if (vid.readyState < 2) await new Promise<void>((r) => { vid.onloadeddata = () => r(); setTimeout(r, 3000); });
        vid.currentTime = 0;
        await new Promise<void>((r) => { vid.onseeked = () => r(); setTimeout(r, 1000); });
        bg = { el: vid, w: vid.videoWidth || 1080, h: vid.videoHeight || 1920 };
      } else {
        const src = bgImage ?? (options.showChart && !(options.showLine && priceLine) ? chartData || trade.chartImages?.[0] || trade.chartImage : undefined);
        if (src) {
          const img = new Image();
          img.src = src;
          await img.decode();
          bg = { el: img, w: img.naturalWidth, h: img.naturalHeight };
        }
      }

      const canvas = document.createElement("canvas");
      canvas.width = Math.round(CW * SCALE);
      canvas.height = Math.round(CH * SCALE);
      const ctx = canvas.getContext("2d", { alpha: false })!;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";

      const positive = trade.returned >= 0;
      const risk = trade.risked > 0 ? trade.risked : 0;
      const spec: RenderSpec = {
        W: CW,
        H: CH,
        S: SCALE,
        ratio: options.ratio,
        options,
        items,
        positive,
        long: trade.direction === "Long",
        returned: trade.returned,
        rowCount: items.filter((i) => i.g.startsWith("row-")).length,
        pnlText: (ph) => {
          const v = trade.returned * ph;
          if (options.hideAmount) {
            const pc = risk ? (v / risk) * 100 : 0;
            return `${pc > 0 ? "+" : ""}${pc.toFixed(1)}%`;
          }
          return fmtMoney(v);
        },
        line: options.showLine ? priceLine : null,
        recap:
          options.style === "recap"
            ? (() => {
                const th = THEMES[options.theme] ?? THEMES.midnight;
                const drawn = items.some((i) => i.t === "chart");
                const long = trade.direction === "Long";
                const live = (ph: number) =>
                  drawn && priceLine
                    ? liveResult(priceLine, lineFrac(ph, RECAP.lineA, RECAP.lineB, lineWarp(priceLine)), trade.returned, long)
                    : trade.returned * Math.min(1, Math.max(0, (ph - RECAP.lineA) / (RECAP.lineB - RECAP.lineA)));
                return {
                  lineA: RECAP.lineA,
                  lineB: RECAP.lineB,
                  text: (ph: number) => recapText(live(ph), risk, options.hideAmount),
                  badge: (ph: number) => ({ fill: live(ph) >= 0 ? th.pillPos : th.pillNeg, ink: th.ink }),
                };
              })()
            : undefined,
        bg,
      };
      renderFrame(ctx, spec, 0);

      const stream = canvas.captureStream(OUT_FPS);

      // optional soundtrack
      const vidDurMs = vid && Number.isFinite(vid.duration) && vid.duration > 0 ? Math.min(60_000, vid.duration * 1000) : 0;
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
      let lastDraw = -1000;
      const FRAME_MS = 1000 / OUT_FPS;
      await new Promise<void>((resolve) => {
        const tick = () => {
          const el = performance.now() - started;
          // 120/144Hz screens call us more often than the 60fps recording can use — skip the surplus draws.
          if (el < TOTAL_MS && el - lastDraw < FRAME_MS - 2) {
            requestAnimationFrame(tick);
            return;
          }
          lastDraw = el;
          renderFrame(ctx, spec, Math.min(1, el / animMs));
          if (el - lastStatus > 300) {
            lastStatus = el;
            setStatus(`Recording… ${Math.min(100, Math.round((el / TOTAL_MS) * 100))}%`);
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
      try {
        audioSrc?.stop();
        void audioCtx?.close();
      } catch {
        /* ignore */
      }
      setStatus(null);
      setBusy(false);
      setProgress(1);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[95vh] w-[96vw] max-w-5xl overflow-y-auto border-border/60 bg-background p-0 lg:overflow-hidden">
        <DialogHeader className="border-b border-white/5 px-6 py-4">
          <DialogTitle className="flex items-center gap-2 text-base font-semibold">
            <Share2 className="h-4 w-4 text-primary" />
            Share Trade Card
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
                <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => setOptions(DEFAULT_SHARE_OPTIONS)} className="h-7 px-2 text-xs text-muted-foreground">
                  Reset
                </Button>
              </div>
            </div>
            <div ref={setPreviewBox} className="flex items-center justify-center overflow-hidden py-1">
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
                  {options.style === "recap" ? (
                  <RecapTradeCard
                    ref={shareRef}
                    trade={trade}
                    entryPrice={entryPrice}
                    exitPrice={exitPrice}
                    size={size}
                    displayName={displayName}
                    handle={handle}
                    chartSrc={chartData}
                    options={options}
                    progress={progress}
                    bgImage={bgImage}
                    bgVideoUrl={bgVideoUrl}
                    bgFrame={bgFrame}
                    line={priceLine}
                  />
                  ) : (
                  <ShareableTradeCard
                    ref={shareRef}
                    trade={trade}
                    entryPrice={entryPrice}
                    exitPrice={exitPrice}
                    size={size}
                    displayName={displayName}
                    handle={handle}
                    avatarUrl={avatarData}
                    chartSrc={chartData}
                    options={options}
                    progress={progress}
                    bgImage={bgImage}
                    bgVideoUrl={bgVideoUrl}
                    bgFrame={bgFrame}
                    line={priceLine}
                  />
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Settings */}
          <div className="space-y-4 lg:h-full lg:overflow-y-auto lg:pr-1">
            {/* look */}
            <section className="space-y-2.5">
              <Cap>Look</Cap>
              <div className="grid grid-cols-2 gap-1 rounded-xl border border-border/60 bg-foreground/[0.03] p-1">
                {(["recap", "classic"] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => set("style", st)}
                    className={`rounded-lg py-1.5 text-[11px] font-semibold capitalize transition ${
                      options.style === st ? "bg-primary/15 text-primary shadow-[inset_0_0_0_1px_rgba(var(--theme-ui-rgb),0.45)]" : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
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
              <div className="grid grid-cols-2 gap-1.5">
                <Chip label="Prices" hint="Entry & exit levels" on={options.showPrices} onChange={(v) => set("showPrices", v)} />
                <Chip label="Size" hint="Contracts / position size" on={options.showSize} onChange={(v) => set("showSize", v)} />
                <Chip label="Setup tags" hint="Confluences used on this trade" on={options.showSetup} onChange={(v) => set("showSetup", v)} />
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
              {(options.showChart || bgImage || bgVideoUrl) && (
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
              {status && <div className="text-center text-[11px] text-muted-foreground">{status}</div>}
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
