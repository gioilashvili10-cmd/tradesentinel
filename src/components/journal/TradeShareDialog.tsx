import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toPng } from "html-to-image";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Slider } from "@/components/ui/slider";
import { toast } from "sonner";
import { loadTrades, saveTrades, type Trade } from "@/lib/trades";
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
import { extractLayout, renderFrame, type RenderSpec } from "@/lib/shareCanvas";
import { fmtMoney } from "@/lib/format";
import { fetchMarketBars } from "@/lib/market.functions";
import { readChartScreenshot } from "@/lib/chartRead.functions";
import { buildFromShot, loadShot, looksLikePrice } from "@/lib/screenshotSeries";
import {
  alignSeries,
  buildChart,
  clearSeries,
  execPoints,
  execSummary,
  loadExecs,
  loadSeries,
  parseBarsCsv,
  pointValue,
  runningPnl,
  saveExecs,
  type Exec,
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

/** First/last fill (or the trade's own entry/exit) as times + prices. */
function computeSpan(trade: Trade, execs: Exec[]) {
  const pts = execPoints(trade, execs);
  if (pts.length > 2) {
    const first = pts[0];
    const last = pts[pts.length - 1];
    return { entry: first.t, exit: last.t, ep: first.p, xp: last.p };
  }
  const tm = tradeTimesMs(trade);
  if (!tm || !trade.entryPrice || !trade.exitPrice) return null;
  return { entry: tm.entry, exit: tm.exit, ep: trade.entryPrice, xp: trade.exitPrice };
}

export function TradeShareDialog({ trade: tradeIn, open, onClose }: Props) {
  // Entry/exit details typed into this dialog are saved to the trade and applied immediately.
  const [patch, setPatch] = useState<Partial<Trade>>({});
  const patchFor = useRef<string | undefined>(undefined);
  if (patchFor.current !== tradeIn?.id) {
    patchFor.current = tradeIn?.id;
    if (Object.keys(patch).length) setPatch({});
  }
  const trade = useMemo(() => (tradeIn ? ({ ...tradeIn, ...patch } as Trade) : null), [tradeIn, patch]);
  const [quick, setQuick] = useState({ ep: "", et: "", xp: "", xt: "" });

  const [options, setOptions] = useState<TradeShareOptions>(DEFAULT_SHARE_OPTIONS);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [progress, setProgress] = useState(1);
  const shareRef = useRef<HTMLDivElement>(null);
  const rafRef = useRef<number | null>(null);
  const animMsRef = useRef(ANIM_BASE_MS);

  // ── real price action ──
  const fetchBars = useServerFn(fetchMarketBars);
  const readShot = useServerFn(readChartScreenshot);
  const triedShot = useRef(new Set<string>());
  const [series, setSeries] = useState<SeriesRecord | null>(null);
  const [seriesBusy, setSeriesBusy] = useState(false);
  const [seriesMsg, setSeriesMsg] = useState<string | null>(null);
  const [useAnyway, setUseAnyway] = useState(false);
  const csvRef = useRef<HTMLInputElement>(null);
  // ── multiple executions (partial fills / scale-in-out) ──
  const [execs, setExecs] = useState<Exec[]>([]);
  const execsReady = useRef(false);
  const spanRef = useRef<{ entry: number; exit: number; ep: number; xp: number } | null>(null);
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
      const ex = await loadExecs(trade.id);
      if (!alive) return;
      setExecs(ex);
      execsReady.current = true;
      spanRef.current = computeSpan(trade, ex);
      const saved = await loadSeries(trade.id);
      if (!alive) return;
      const badShot = saved?.source === "screenshot" && !looksLikePrice(saved.bars);
      if (saved?.source === "screenshot" && !badShot) {
        setSeries(saved);
        setUseAnyway(true);
        return;
      }
      // the chart screenshot is the preferred source: it shows exactly what the trader saw (tried once per trade per visit)
      if ((trade.chartImages?.[0] || trade.chartImage) && !triedShot.current.has(trade.id)) {
        triedShot.current.add(trade.id);
        if (await fromScreenshot(true, () => alive)) return;
        if (!alive) return;
      }
      if (saved && !badShot) {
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

  // persist the fills (debounced)
  useEffect(() => {
    if (!execsReady.current || !tradeId) return;
    const h = window.setTimeout(() => void saveExecs(tradeId, execs), 500);
    return () => window.clearTimeout(h);
  }, [execs, tradeId]);
  useEffect(() => {
    if (!open) execsReady.current = false;
  }, [open]);

  const execPts = useMemo(() => (trade ? execPoints(trade, execs) : []), [trade, execs]);
  const multi = execPts.length > 2 || (execPts.length === 2 && series?.source === "screenshot");
  const span = useMemo(() => (trade ? computeSpan(trade, execs) : null), [trade, execs]);
  spanRef.current = span;
  const times = span ? { entry: span.entry, exit: span.exit } : null;
  const ep = span?.ep;
  const xp = span?.xp;
  const pv = useMemo(() => (trade && multi ? pointValue(trade, execPts) : undefined), [trade, multi, execPts]);
  const align = useMemo(() => {
    if (!series || !times || !ep || !xp) return null;
    return alignSeries(series.bars, series.interval, times, ep, xp);
  }, [series, times, ep, xp]);
  const matches = !!align && align.covered && align.entryOk && align.exitOk;
  const chart = useMemo(() => {
    if (!series || !times || !ep || !xp || !align || !align.covered) return null;
    if (!matches && !useAnyway) return null;
    return buildChart(
      series.bars,
      series.interval,
      times,
      ep,
      xp,
      align.offsetMs,
      multi ? execPts.map((e) => ({ ...e, t: e.t })) : undefined,
      pv,
    );
  }, [series, times?.entry, times?.exit, ep, xp, align, matches, useAnyway, multi, execPts, pv]);
  // Entry/exit just became known (typed in here) → fetch the price line right away.
  const hasSpan = !!span;
  useEffect(() => {
    if (open && hasSpan && !series) void fetchOnline(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasSpan]);
  // Fills usually reach beyond the original window — refresh online data when multi mode switches on.
  useEffect(() => {
    if (open && multi && (!series || series.source === "online") && !(align && align.covered && matches)) void fetchOnline(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [multi]);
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

  /** Draws the price action from the trade's own chart screenshot (candles traced from the picture, fills read by AI). */
  async function fromScreenshot(silent: boolean, alive: () => boolean = () => true): Promise<boolean> {
    if (!trade) return false;
    const src = trade.chartImages?.[0] || trade.chartImage;
    if (!src) {
      if (!silent) setSeriesMsg("This trade has no chart screenshot. Add one in the journal first.");
      return false;
    }
    setSeriesBusy(true);
    if (!silent) setSeriesMsg(null);
    try {
      const shot = await loadShot(src);
      const r = await readShot({ data: { image: shot.b64, mime: "image/jpeg", width: shot.width, height: shot.height } });
      if (!alive()) return false;
      if (!r.ok) {
        if (!silent || r.error === "no_key")
          setSeriesMsg(r.error === "no_key" ? "Screenshot reading is not available on the server yet." : "Couldn't read the screenshot. Try again.");
        return false;
      }
      const out = buildFromShot(trade, shot, r.read);
      if ("error" in out) {
        if (!silent) setSeriesMsg(out.error);
        return false;
      }
      const rec: SeriesRecord = { bars: out.bars, source: "screenshot", interval: out.interval, savedAt: Date.now() };
      await saveSeries(trade.id, rec);
      await saveExecs(trade.id, out.execs);
      const upd: Partial<Trade> = {};
      if (!trade.entryPrice) upd.entryPrice = out.entryPrice;
      if (!trade.exitPrice) upd.exitPrice = out.exitPrice;
      if (!trade.entryTime) upd.entryTime = out.entryTime;
      if (!trade.exitTime) upd.exitTime = out.exitTime;
      if (Object.keys(upd).length) {
        saveTrades(loadTrades().map((x) => (x.id === trade.id ? { ...x, ...upd } : x)));
        setPatch((p) => ({ ...p, ...upd }));
      }
      spanRef.current = computeSpan({ ...trade, ...upd } as Trade, out.execs);
      setExecs(out.execs);
      setSeries(rec);
      setUseAnyway(true);
      return true;
    } catch (e) {
      if (!silent && alive()) setSeriesMsg((e as Error).message || "Couldn't read the screenshot.");
      return false;
    } finally {
      if (alive()) setSeriesBusy(false);
    }
  }

  async function fetchOnline(silent: boolean, alive: () => boolean = () => true) {
    if (!trade) return;
    const sym = yahooSymbol(trade.ticker);
    const sp = spanRef.current;
    const tm = sp ? { entry: sp.entry, exit: sp.exit } : null;
    if (!tm || !sp || !sp.ep || !sp.xp) {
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
      const al = alignSeries(rec.bars, rec.interval, tm, sp.ep, sp.xp);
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
  const sum = multi ? execSummary(execPts, trade.direction === "Long") : null;
  const entryPrice = sum?.avgEntry ?? t.entryPrice;
  const exitPrice = sum?.avgExit ?? t.exitPrice;
  const size = sum?.contracts ?? t.quantity ?? t.size ?? t.contracts;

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
        const src = bgImage ?? (options.showChart ? trade.chartImages?.[0] || trade.chartImage : undefined);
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
        pnlText: (ph, run) => {
          const v = run ?? trade.returned * ph;
          if (options.hideAmount) {
            const pc = risk ? (v / risk) * 100 : 0;
            return `${pc > 0 ? "+" : ""}${pc.toFixed(1)}%`;
          }
          return fmtMoney(v);
        },
        runAt: chart?.execs
          ? (f) => {
              const t0 = chart.pts[0].t;
              const t1 = chart.pts[chart.pts.length - 1].t;
              return runningPnl(chart, t0 + f * (t1 - t0));
            }
          : undefined,
        chart,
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

      const bitrate = Math.min(40_000_000, Math.max(12_000_000, Math.round(canvas.width * canvas.height * OUT_FPS * 0.15)));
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
      await new Promise<void>((resolve) => {
        const tick = () => {
          const el = performance.now() - started;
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
              <ToggleRow
                label="Multiple executions"
                hint="Scale in / out — every fill on one animated card"
                checked={execs.length > 0}
                onChange={(on) => {
                  if (!on) return setExecs([]);
                  const long = trade.direction === "Long";
                  const q = Number(trade.quantity ?? 1) || 1;
                  const mk = (side: "B" | "S", price?: number, time?: string): Exec => ({
                    id: crypto.randomUUID(),
                    side,
                    price: price ?? 0,
                    time: time ?? "",
                    qty: q,
                  });
                  setExecs([
                    mk(long ? "B" : "S", trade.entryPrice, trade.entryTime),
                    mk(long ? "S" : "B", trade.exitPrice, trade.exitTime),
                  ]);
                }}
              />
              {execs.length > 0 && (
                <div className="mt-3 space-y-2">
                  {execs.map((e, i) => (
                    <div key={e.id} className="grid grid-cols-[34px_1fr_1fr_54px_26px] items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setExecs((l) => l.map((x, j) => (j === i ? { ...x, side: x.side === "B" ? "S" : "B" } : x)))}
                        className={`h-8 rounded-md text-xs font-extrabold ${e.side === "B" ? "bg-emerald-500/20 text-emerald-400" : "bg-red-500/20 text-red-400"}`}
                        title="Buy / Sell"
                      >
                        {e.side}
                      </button>
                      <input
                        type="time"
                        value={e.time}
                        onChange={(ev) => setExecs((l) => l.map((x, j) => (j === i ? { ...x, time: ev.target.value } : x)))}
                        className="h-8 min-w-0 rounded-md border border-white/10 bg-black/30 px-1.5 text-xs"
                      />
                      <input
                        type="number"
                        step="any"
                        placeholder="Price"
                        value={e.price || ""}
                        onChange={(ev) => setExecs((l) => l.map((x, j) => (j === i ? { ...x, price: parseFloat(ev.target.value) || 0 } : x)))}
                        className="h-8 min-w-0 rounded-md border border-white/10 bg-black/30 px-1.5 text-xs"
                      />
                      <input
                        type="number"
                        step="any"
                        placeholder="Qty"
                        value={e.qty || ""}
                        onChange={(ev) => setExecs((l) => l.map((x, j) => (j === i ? { ...x, qty: parseFloat(ev.target.value) || 0 } : x)))}
                        className="h-8 min-w-0 rounded-md border border-white/10 bg-black/30 px-1.5 text-xs"
                      />
                      <button
                        type="button"
                        aria-label="Remove fill"
                        onClick={() => setExecs((l) => l.filter((_, j) => j !== i))}
                        className="flex h-8 items-center justify-center rounded-md text-muted-foreground hover:text-foreground"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="w-full border-border/60"
                    onClick={() => {
                      const last = execs[execs.length - 1];
                      setExecs((l) => [...l, { id: crypto.randomUUID(), side: last?.side === "B" ? "S" : "B", price: 0, time: last?.time ?? "", qty: last?.qty ?? 1 }]);
                    }}
                  >
                    + Add fill
                  </Button>
                  <p className="text-[11px] leading-relaxed text-muted-foreground">
                    {execPts.length < 3
                      ? "Add at least 3 fills (time, price, size) to show them all on the chart."
                      : (() => {
                          const sm = execSummary(execPts, trade.direction === "Long");
                          return `${execPts.length} fills · avg entry ${sm.avgEntry?.toFixed(2)} · avg exit ${sm.avgExit?.toFixed(2)} · ${sm.contracts} contracts${sm.flat ? "" : " · ⚠ buys and sells don't net to flat"}. The P&L counter follows the open + closed result.`;
                        })()}
                  </p>
                </div>
              )}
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
                ) : !span ? (
                  <div className="space-y-2">
                    <div className="text-muted-foreground">
                      Market data is fetched automatically — but this trade has no entry/exit price and time saved, so I don't know which candles to
                      load. Enter them once:
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <input type="number" step="any" placeholder="Entry price" value={quick.ep} onChange={(e) => setQuick((q) => ({ ...q, ep: e.target.value }))} className="h-8 min-w-0 rounded-md border border-white/10 bg-black/30 px-2 text-xs" />
                      <input type="time" value={quick.et} onChange={(e) => setQuick((q) => ({ ...q, et: e.target.value }))} className="h-8 min-w-0 rounded-md border border-white/10 bg-black/30 px-2 text-xs" />
                      <input type="number" step="any" placeholder="Exit price" value={quick.xp} onChange={(e) => setQuick((q) => ({ ...q, xp: e.target.value }))} className="h-8 min-w-0 rounded-md border border-white/10 bg-black/30 px-2 text-xs" />
                      <input type="time" value={quick.xt} onChange={(e) => setQuick((q) => ({ ...q, xt: e.target.value }))} className="h-8 min-w-0 rounded-md border border-white/10 bg-black/30 px-2 text-xs" />
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      className="auth-cta w-full"
                      disabled={!(parseFloat(quick.ep) > 0 && parseFloat(quick.xp) > 0 && quick.et && quick.xt)}
                      onClick={() => {
                        const upd = {
                          entryPrice: parseFloat(quick.ep),
                          exitPrice: parseFloat(quick.xp),
                          entryTime: quick.et,
                          exitTime: quick.xt,
                        };
                        saveTrades(loadTrades().map((x) => (x.id === trade.id ? { ...x, ...upd } : x)));
                        setPatch((p) => ({ ...p, ...upd }));
                        setSeriesMsg(null);
                      }}
                    >
                      Save to trade &amp; load price data
                    </Button>
                  </div>
                ) : (
                  <span className="text-muted-foreground">
                    No price data yet — loading online. If it doesn't appear, import a CSV from your chart (TradingView → Export chart data, 1m bars).
                  </span>
                )}
                {seriesMsg && <div className="mt-1 text-amber-400">{seriesMsg}</div>}
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <Button type="button" size="sm" disabled={seriesBusy} onClick={() => void fromScreenshot(false)} className="col-span-2 gap-1.5">
                  {seriesBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ImagePlus className="h-3.5 w-3.5" />} Draw from chart screenshot
                </Button>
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
