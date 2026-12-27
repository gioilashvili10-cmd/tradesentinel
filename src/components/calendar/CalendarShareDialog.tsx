import { syncedSet, syncedRemove } from "@/lib/storage";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toPng } from "html-to-image";
import { Copy, Download, ImagePlus, Loader2, RotateCcw, Share2, X } from "lucide-react";
import { toast } from "@/lib/island-toast";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { LogoMark } from "@/components/LogoMark";
import { countsInRR, type Trade } from "@/lib/trades";
import { getSession } from "@/lib/auth";
import { getActiveAccountId, isAllAccounts, loadAccounts } from "@/lib/accounts";
import { NUM_FONTS, fontForPage, getDisplayPrefs } from "@/lib/display-prefs";

/* A month of trading as a share card: your own photo behind a frosted P&L calendar. Everything is drawn from the same trades as the calendar page. */

const CW = 1200; // card width in px (rendered at 2x → 2400 px wide PNG)
const DAYS = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"];
const OPT_KEY = "ts-cal-share-opts-v1";
const BG_KEY = "ts-cal-share-bg-v1";

type BgKind = "photo" | "theme" | "midnight" | "aurora" | "ember" | "graphite" | "solid" | "clear";
interface Opts {
  bg: BgKind;
  /** Photo only: how dark it is (0–100). */
  dim: number;
  /** Photo only: zoom (100–300 %), focus point (0–100 %) and blur (px). */
  zoom: number;
  posX: number;
  posY: number;
  blur: number;
  /** Plain-colour background. */
  solid: string;
  /** How solid the day tiles are: 0 = completely transparent (the background shows straight through). */
  tile: number;
  /** Photo only: how much the photo is blurred *behind* the tiles (frosted glass), 0–100. */
  frost: number;
  outline: boolean;
  /** Tint winning / losing days green / red. */
  tint: boolean;
  unit: "usd" | "r";
  week: boolean;
  handle: boolean;
  account: boolean;
  stats: boolean;
}
const DEFAULTS: Opts = { bg: "theme", dim: 52, zoom: 100, posX: 50, posY: 50, blur: 0, solid: "#0b0e10", tile: 30, frost: 40, outline: true, tint: false, unit: "usd", week: true, handle: true, account: true, stats: true };

const PRESETS: { id: Exclude<BgKind, "photo" | "solid" | "clear">; label: string; css: string }[] = [
  { id: "theme", label: "Theme", css: "radial-gradient(900px 520px at 85% -10%, rgba(var(--theme-ui-rgb, 120,200,150),0.22), transparent 60%), radial-gradient(700px 500px at 0% 110%, rgba(var(--theme-ui-rgb, 120,200,150),0.12), transparent 60%), linear-gradient(180deg,#0b0e10,#06080a)" },
  { id: "midnight", label: "Midnight", css: "radial-gradient(800px 520px at 80% 0%, rgba(70,110,255,0.32), transparent 62%), radial-gradient(700px 500px at 0% 100%, rgba(120,70,255,0.2), transparent 60%), linear-gradient(180deg,#0a0f1f,#04060d)" },
  { id: "aurora", label: "Aurora", css: "radial-gradient(900px 560px at 15% 0%, rgba(40,220,170,0.3), transparent 60%), radial-gradient(800px 560px at 100% 100%, rgba(150,80,255,0.3), transparent 60%), linear-gradient(180deg,#07130f,#06070d)" },
  { id: "ember", label: "Ember", css: "radial-gradient(900px 560px at 90% 0%, rgba(255,120,60,0.3), transparent 60%), radial-gradient(700px 500px at 0% 100%, rgba(255,60,90,0.18), transparent 60%), linear-gradient(180deg,#140b09,#080506)" },
  { id: "graphite", label: "Graphite", css: "linear-gradient(135deg,#2a2d31 0%,#15171a 55%,#0c0d0f 100%)" },
];

function loadOpts(): Opts {
  try {
    const p = JSON.parse(localStorage.getItem(OPT_KEY) || "null") as Partial<Opts> | null;
    const o = { ...DEFAULTS, ...(p ?? {}) };
    if (!p?.bg && localStorage.getItem(BG_KEY)) o.bg = "photo"; // a photo kept from earlier: use it
    return o;
  } catch {
    return DEFAULTS;
  }
}

const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

function buildWeeks(cursor: Date) {
  const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
  const last = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0);
  const start = new Date(first);
  start.setDate(first.getDate() - ((first.getDay() + 6) % 7));
  const weeks: { date: Date; inMonth: boolean }[][] = [];
  for (let w = 0; w < 6; w++) {
    const week: { date: Date; inMonth: boolean }[] = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(start);
      d.setDate(start.getDate() + w * 7 + i);
      week.push({ date: d, inMonth: d.getMonth() === cursor.getMonth() });
    }
    if (week[0].date > last) break;
    weeks.push(week);
  }
  return weeks;
}

function usd(n: number, compact = false) {
  const sign = n > 0 ? "+" : n < 0 ? "-" : "";
  const a = Math.abs(n);
  if (compact) {
    if (a >= 10000) return `${sign}$${(a / 1000).toFixed(0)}k`;
    if (a >= 1000) return `${sign}$${(a / 1000).toFixed(1)}k`;
    return `${sign}$${Math.round(a)}`;
  }
  return `${sign}$${a.toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
}
function rr(n: number) {
  const sign = n > 0 ? "+" : n < 0 ? "-" : "";
  return `${sign}${Math.abs(n).toFixed(Math.abs(n) >= 10 ? 1 : 2)}R`;
}

/** Downscale a photo to a light JPEG so it stays fast to render and small enough to remember on this device. */
async function fileToJpeg(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = () => rej(new Error("bad image"));
      i.src = url;
    });
    const k = Math.min(1, 1800 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(img.naturalWidth * k));
    c.height = Math.max(1, Math.round(img.naturalHeight * k));
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.82);
  } finally {
    URL.revokeObjectURL(url);
  }
}

interface DayInfo { pnl: number; r: number; count: number; wins: number }

export function CalendarShareDialog({
  open,
  onClose,
  cursor,
  monthTrades,
}: {
  open: boolean;
  onClose: () => void;
  cursor: Date;
  monthTrades: Trade[];
}) {
  const [opts, setOpts] = useState<Opts>(() => (typeof window === "undefined" ? DEFAULTS : loadOpts()));
  const [bg, setBg] = useState<string | null>(() => {
    if (typeof window === "undefined") return null;
    try { return localStorage.getItem(BG_KEY); } catch { return null; }
  });
  const [busy, setBusy] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.5);
  const [cardH, setCardH] = useState(720);

  const set = useCallback(<K extends keyof Opts>(k: K, v: Opts[K]) => setOpts((o) => ({ ...o, [k]: v })), []);
  useEffect(() => {
    try { syncedSet(OPT_KEY, JSON.stringify(opts)); } catch { /* private mode */ }
  }, [opts]);

  // The dialog body mounts a moment after `open` flips, so wait for it, then keep the preview fitted:
  // scale = box width / card width, and the (scaled) preview box is exactly as tall as the card (it grows with the weeks).
  useEffect(() => {
    if (!open) return;
    let raf = 0;
    let tries = 0;
    let ro: ResizeObserver | null = null;
    const attach = () => {
      const box = boxRef.current;
      const card = cardRef.current;
      if (!box || !card) {
        if (++tries < 60) raf = requestAnimationFrame(attach);
        return;
      }
      const fit = () => {
        setScale(Math.min(1, Math.max(0.2, (box.clientWidth - 2) / CW)));
        setCardH(card.offsetHeight);
      };
      fit();
      ro = new ResizeObserver(fit);
      ro.observe(box);
      ro.observe(card);
    };
    attach();
    return () => { cancelAnimationFrame(raf); ro?.disconnect(); };
  }, [open]);

  /* Frosted glass. The PNG renderer can't do backdrop-filter, so the blurred picture is baked once as an image of the whole card
     and each tile shows its own slice of it (same position as on the card). */
  const imgRef = useRef<{ src: string; el: HTMLImageElement } | null>(null);
  const [frostUrl, setFrostUrl] = useState<string | null>(null);
  const [tilePos, setTilePos] = useState<Record<string, { x: number; y: number }>>({});

  useEffect(() => {
    if (!open || opts.bg !== "photo" || !bg || opts.frost <= 0) {
      setFrostUrl(null);
      return;
    }
    let dead = false;
    const id = window.setTimeout(async () => {
      try {
        if (!imgRef.current || imgRef.current.src !== bg) {
          const el = await new Promise<HTMLImageElement>((res, rej) => {
            const i = new Image();
            i.onload = () => res(i);
            i.onerror = () => rej(new Error("img"));
            i.src = bg;
          });
          imgRef.current = { src: bg, el };
        }
        const img = imgRef.current.el;
        const H = Math.max(200, cardH);
        const f = 0.5; // half resolution is plenty for a blurred layer
        const W2 = Math.round(CW * f), H2 = Math.round(H * f);
        const c = document.createElement("canvas");
        c.width = W2; c.height = H2;
        const g = c.getContext("2d");
        if (!g) return;
        // same geometry as the visible photo: object-fit: cover + object-position, then zoom about the focus point
        const px = opts.posX / 100, py = opts.posY / 100;
        const k0 = Math.max(W2 / img.naturalWidth, H2 / img.naturalHeight);
        const dw = img.naturalWidth * k0, dh = img.naturalHeight * k0;
        const dx = (W2 - dw) * px, dy = (H2 - dh) * py;
        const z = Math.max(opts.zoom, 100) / 100 + opts.blur * 0.012;
        const ox = px * W2, oy = py * H2;
        g.save();
        g.translate(ox, oy); g.scale(z, z); g.translate(-ox, -oy);
        g.drawImage(img, dx, dy, dw, dh);
        g.restore();
        const gr = g.createLinearGradient(0, 0, 0, H2);
        gr.addColorStop(0, `rgba(4,6,8,${opts.dim / 140})`);
        gr.addColorStop(1, `rgba(4,6,8,${0.12 + opts.dim / 125})`);
        g.fillStyle = gr;
        g.fillRect(0, 0, W2, H2);
        // blur by shrinking and stretching back (works in every browser, unlike canvas filters)
        const k = 1 + opts.frost / 5;
        const sm = document.createElement("canvas");
        sm.width = Math.max(4, Math.round(W2 / k)); sm.height = Math.max(4, Math.round(H2 / k));
        const sg = sm.getContext("2d");
        if (!sg) return;
        sg.imageSmoothingQuality = "high";
        sg.drawImage(c, 0, 0, sm.width, sm.height);
        g.imageSmoothingQuality = "high";
        g.clearRect(0, 0, W2, H2);
        g.drawImage(sm, 0, 0, W2, H2);
        if (!dead) setFrostUrl(c.toDataURL("image/jpeg", 0.8));
      } catch {
        if (!dead) setFrostUrl(null);
      }
    }, 140);
    return () => { dead = true; window.clearTimeout(id); };
  }, [open, bg, opts.bg, opts.frost, opts.zoom, opts.posX, opts.posY, opts.dim, opts.blur, cardH]);

  const sess = getSession();
  const handle = (sess?.fullName || "trader").toLowerCase().replace(/[^a-z0-9_]+/g, "") || "trader";
  const accountLabel = useMemo(() => {
    if (!open) return "";
    try {
      const id = getActiveAccountId();
      if (isAllAccounts(id)) return "ALL ACCOUNTS";
      const a = loadAccounts().find((x) => x.id === id);
      return a ? a.name.toUpperCase() : "";
    } catch {
      return "";
    }
  }, [open]);

  const byDay = useMemo(() => {
    const m = new Map<string, DayInfo>();
    for (const t of monthTrades) {
      const k = dayKey(new Date(t.datetime));
      const v = m.get(k) ?? { pnl: 0, r: 0, count: 0, wins: 0 };
      v.pnl += t.returned;
      if (t.risked > 0 && countsInRR(t.status)) v.r += t.returned / t.risked;
      v.count += 1;
      if (t.returned > 0) v.wins += 1;
      m.set(k, v);
    }
    return m;
  }, [monthTrades]);

  const weeks = useMemo(() => buildWeeks(cursor), [cursor]);
  const cols = useMemo(() => (monthTrades.some((t) => { const g = new Date(t.datetime).getDay(); return g === 0 || g === 6; }) ? 7 : 5), [monthTrades]);

  // where every tile sits on the card (so it can show the matching slice of the frosted picture)
  useEffect(() => {
    if (!open || !frostUrl) return;
    const id = requestAnimationFrame(() => {
      const root = cardRef.current;
      if (!root) return;
      const next: Record<string, { x: number; y: number }> = {};
      root.querySelectorAll<HTMLElement>("[data-tile]").forEach((el) => {
        let x = 0, y = 0;
        let n: HTMLElement | null = el;
        while (n && n !== root) { x += n.offsetLeft; y += n.offsetTop; n = n.offsetParent as HTMLElement | null; }
        next[el.dataset.tile!] = { x, y };
      });
      setTilePos(next);
    });
    return () => cancelAnimationFrame(id);
  }, [open, frostUrl, cardH, cols, weeks.length, opts.week, opts.stats, opts.handle, opts.account]);


  const val = (v: { pnl: number; r: number }, compact = true) => (opts.unit === "usd" ? usd(v.pnl, compact) : rr(v.r));
  const sign = (v: { pnl: number; r: number }) => { const x = opts.unit === "usd" ? v.pnl : v.r; return x > 0.005 ? 1 : x < -0.005 ? -1 : 0; };

  const total = useMemo(() => {
    let pnl = 0, r = 0, green = 0, red = 0, wins = 0, n = 0;
    byDay.forEach((v) => { pnl += v.pnl; r += v.r; n += v.count; wins += v.wins; if (v.pnl > 0.005) green++; else if (v.pnl < -0.005) red++; });
    return { pnl, r, green, red, wins, n, days: byDay.size, dayWr: green + red ? Math.round((green / (green + red)) * 100) : null };
  }, [byDay]);

  // The typeface chosen in Settings → Appearance for the Calendar page carries over to the whole card.
  const font = useMemo(() => NUM_FONTS.find((f) => f.id === fontForPage(getDisplayPrefs(), "calendar")) ?? NUM_FONTS[0], [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const FAM = font.stack ?? 'Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif';
  const NW = font.stack ? font.weight : 700; // weight for figures
  const TW = font.stack ? Math.min(font.weight, 600) : 700; // weight for the month title
  const month = cursor.toLocaleString("en-US", { month: "long" });
  const year = cursor.getFullYear();
  const totalSign = sign(total);

  const POS = "var(--theme-metric-rgb, 120, 200, 150)";
  const NEG = "var(--theme-neg-rgb, 230, 120, 110)";
  const tone = (s: number) => (s > 0 ? `rgb(${POS})` : s < 0 ? `rgb(${NEG})` : "rgba(255,255,255,0.7)");
  const cellA = (opts.tile / 100) * 0.72; // tile opacity (0 = see-through)
  const usePhoto = opts.bg === "photo" && !!bg;
  const clearBg = opts.bg === "clear";
  const preset = PRESETS.find((p) => p.id === opts.bg) ?? PRESETS[0];
  const shadow = "0 2px 16px rgba(0,0,0,0.55)";
  // numbers: neutral white by default, soft red for losses; the colourful look is the "Tint" option
  const numTone = (sg: number) => (opts.tint ? tone(sg) : sg < 0 ? `rgb(${NEG})` : "rgba(255,255,255,0.96)");
  const tileBg = (inMonth: boolean, sg: number, traded: boolean, c2: string, pos?: { x: number; y: number }): React.CSSProperties => {
    if (!inMonth) return { background: "transparent" };
    const a = Math.min(0.85, cellA + (traded ? 0.1 : 0));
    const base = `rgba(10,13,17,${a})`;
    const top = traded && sg !== 0 && opts.tint ? `color-mix(in srgb, ${c2} 24%, ${base})` : base;
    const bottom = traded && sg !== 0 && opts.tint ? `color-mix(in srgb, ${c2} 8%, ${base})` : base;
    const layers = [`linear-gradient(180deg, ${top}, ${bottom})`];
    if (frostUrl && pos) {
      // the blurred picture, shifted so this tile shows exactly the part of the card it covers
      return {
        backgroundImage: `${layers[0]}, url(${frostUrl})`,
        backgroundSize: `auto, ${CW}px ${cardH}px`,
        backgroundPosition: `0 0, ${-pos.x - 1}px ${-pos.y - 1}px`,
        backgroundRepeat: "no-repeat",
      };
    }
    return { background: layers[0] };
  };

  async function pickPhoto(f: File) {
    try {
      const jpeg = await fileToJpeg(f);
      setBg(jpeg);
      setOpts((o) => ({ ...o, bg: "photo", zoom: 100, posX: 50, posY: 50, blur: 0 }));
      syncedSet(BG_KEY, jpeg);
      if (localStorage.getItem(BG_KEY) !== jpeg) { toast.message("Photo is used now, but couldn't be remembered on this device."); }
    } catch {
      toast.error("Couldn't read that image");
    }
  }
  function clearPhoto() {
    setBg(null);
    setOpts((o) => (o.bg === "photo" ? { ...o, bg: "theme" } : o));
    try { syncedRemove(BG_KEY); } catch { /* ignore */ }
  }

  const capture = async () => {
    const node = cardRef.current;
    if (!node) return null;
    // let fonts + the photo finish decoding so the first export is never blank
    try {
      // make sure the chosen typeface is actually loaded (in every weight the card uses) before it is drawn into the PNG
      await Promise.all([NW, TW, 600, 400].map((w) => document.fonts?.load(`${w} 24px ${FAM}`, "0123456789$+−%JanuaryMon")));
      await document.fonts?.ready;
    } catch { /* ignore */ }
    await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
    return toPng(node, { pixelRatio: 2, cacheBust: true, backgroundColor: clearBg ? undefined : "#07090a", width: CW, height: node.offsetHeight, style: { transform: "none", margin: "0" } });
  };
  const file = `pnl-calendar-${year}-${String(cursor.getMonth() + 1).padStart(2, "0")}.png`;
  const download = (url: string) => {
    const a = document.createElement("a");
    a.href = url;
    a.download = file;
    a.click();
  };
  const run = async (mode: "copy" | "save") => {
    if (busy) return;
    setBusy(true);
    try {
      const url = await capture();
      if (!url) throw new Error("no image");
      if (mode === "save") {
        download(url);
        toast.success("Downloaded calendar card");
        return;
      }
      try {
        const blob = await (await fetch(url)).blob();
        await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
        toast.success("Copied to clipboard!", { description: "Paste it into Discord, X, or anywhere." });
      } catch {
        download(url);
        toast.success("Downloaded calendar card");
      }
    } catch (e) {
      console.error(e);
      toast.error("Couldn't generate the image");
    } finally {
      setBusy(false);
    }
  };

  const hasWeekCol = opts.week;
  const gridCols = `repeat(${cols}, 1fr)${hasWeekCol ? " 150px" : ""}`;

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[95vh] w-[96vw] max-w-6xl overflow-y-auto border-border/60 bg-background p-0">
        <DialogHeader className="border-b border-white/5 px-6 py-4">
          <DialogTitle className="flex items-center gap-2 text-base font-semibold">
            <Share2 className="h-4 w-4 text-primary" /> Share P&amp;L Calendar
          </DialogTitle>
        </DialogHeader>

        <div className="grid items-start gap-4 p-4 lg:grid-cols-[1fr_20rem]">
          <div className="glass-card min-w-0 rounded-2xl p-3">
            <div className="mb-2 text-[0.625rem] font-semibold uppercase tracking-[0.28em] text-muted-foreground">Preview</div>
            <div ref={boxRef} className="w-full">
              <div
                style={{
                  width: CW * scale,
                  height: cardH * scale,
                  overflow: "hidden",
                  borderRadius: 14,
                  ...(clearBg ? { backgroundColor: "#2a2d31", backgroundImage: "conic-gradient(#3a3e44 25%, transparent 0 50%, #3a3e44 0 75%, transparent 0)", backgroundSize: "1.5rem 1.5rem" } : {}),
                }}
              >
                <div style={{ width: CW, transform: `scale(${scale})`, transformOrigin: "top left" }}>
                  <div
                    ref={cardRef}
                    data-no-numfont
                    style={{
                      position: "relative",
                      width: CW,
                      overflow: "hidden",
                      borderRadius: 40,
                      background: clearBg ? "transparent" : "#07090a",
                      color: "#fff",
                      fontFamily: FAM,
                      boxShadow: "inset 0 0 0 1px rgba(255,255,255,0.08)",
                      padding: "3.5rem 3.5rem 2.5rem",
                      boxSizing: "border-box",
                    }}
                  >
                    {/* backdrop */}
                    {usePhoto ? (
                      <>
                        <img
                          src={bg!}
                          alt=""
                          style={{
                            position: "absolute",
                            inset: 0,
                            width: "100%",
                            height: "100%",
                            objectFit: "cover",
                            objectPosition: `${opts.posX}% ${opts.posY}%`,
                            transformOrigin: `${opts.posX}% ${opts.posY}%`,
                            transform: `scale(${Math.max(opts.zoom, 100) / 100 + opts.blur * 0.012})`,
                            filter: opts.blur ? `blur(${opts.blur}px)` : undefined,
                          }}
                        />
                        <div style={{ position: "absolute", inset: 0, background: `linear-gradient(180deg, rgba(4,6,8,${opts.dim / 140}) 0%, rgba(4,6,8,${0.12 + opts.dim / 125}) 100%)` }} />
                      </>
                    ) : opts.bg === "solid" ? (
                      <div style={{ position: "absolute", inset: 0, background: opts.solid }} />
                    ) : clearBg ? null : (
                      <div style={{ position: "absolute", inset: 0, background: preset.css }} />
                    )}

                    <div style={{ position: "relative" }}>
                      {/* header: month, the result under it, a quiet caption beside it; who it is on the right */}
                      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 24 }}>
                        <div>
                          <div style={{ fontSize: "2.875rem", lineHeight: 1, fontWeight: TW, letterSpacing: "-0.03em", textShadow: shadow }}>
                            {month} <span style={{ fontWeight: Math.max(300, TW - 300), opacity: 0.5 }}>{year}</span>
                          </div>
                          <div style={{ marginTop: 14, display: "flex", alignItems: "baseline", gap: 22 }}>
                            <div style={{ fontSize: "4.5rem", lineHeight: 1, fontWeight: Math.min(NW, 600), letterSpacing: "-0.04em", color: numTone(totalSign), textShadow: "0 0.5rem 2.75rem rgba(0,0,0,0.55)" }}>
                              {opts.unit === "usd" ? usd(total.pnl) : rr(total.r)}
                            </div>
                            {opts.stats && (
                              <div style={{ fontSize: "0.9375rem", letterSpacing: "0.12em", color: "rgba(255,255,255,0.6)", fontWeight: 600, textTransform: "uppercase", textShadow: shadow, whiteSpace: "nowrap" }}>
                                {total.days} {total.days === 1 ? "day" : "days"} · {total.green} green{total.dayWr !== null ? ` · ${total.dayWr}%` : ""}
                              </div>
                            )}
                          </div>
                        </div>
                        {(opts.handle || (opts.account && accountLabel)) && (
                          <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, flexWrap: "wrap" }}>
                            {opts.handle && <Chip>@{handle}</Chip>}
                            {opts.account && accountLabel && <Chip dot>{accountLabel}</Chip>}
                          </div>
                        )}
                      </div>

                      {/* grid */}
                      <div style={{ marginTop: 34, display: "grid", gridTemplateColumns: gridCols, columnGap: 10, rowGap: 10 }}>
                        {DAYS.slice(0, cols).map((d) => (
                          <div key={d} style={{ fontSize: "0.8125rem", letterSpacing: "0.22em", color: "rgba(255,255,255,0.5)", paddingLeft: 6, fontWeight: 600, textShadow: shadow }}>{d}</div>
                        ))}
                        {hasWeekCol && <div style={{ fontSize: "0.8125rem", letterSpacing: "0.22em", color: "rgba(255,255,255,0.5)", paddingLeft: 6, fontWeight: 600, textShadow: shadow }}>WEEK</div>}

                        {weeks.filter((w) => w.slice(0, cols).some((c) => c.inMonth)).map((week, wi) => {
                          const cells = week.slice(0, cols);
                          const wk = week.reduce((a, c) => { const v = byDay.get(dayKey(c.date)); return v ? { pnl: a.pnl + v.pnl, r: a.r + v.r, n: a.n + 1, g: a.g + (v.pnl > 0.005 ? 1 : 0) } : a; }, { pnl: 0, r: 0, n: 0, g: 0 });
                          return (
                            <div key={wi} style={{ display: "contents" }}>
                              {cells.map((c) => {
                                const v = c.inMonth ? byDay.get(dayKey(c.date)) : undefined;
                                const s = v ? sign(v) : 0;
                                const c2 = v ? tone(s) : "";
                                return (
                                  <div
                                    key={c.date.toISOString()}
                                    data-tile={c.date.toISOString()}
                                    style={{
                                      height: 108,
                                      boxSizing: "border-box",
                                      borderRadius: 20,
                                      padding: "0.8125rem 0.9375rem 0.75rem",
                                      overflow: "hidden",
                                      border: c.inMonth && opts.outline ? `1px solid rgba(255,255,255,${v ? 0.16 : 0.09})` : "1px solid transparent",
                                      ...tileBg(c.inMonth, v ? s : 0, !!v, c2, tilePos[c.date.toISOString()]),
                                      opacity: c.inMonth ? 1 : 0.32,
                                      display: "flex",
                                      flexDirection: "column",
                                      justifyContent: "space-between",
                                    }}
                                  >
                                    <div style={{ fontSize: "1rem", color: "rgba(255,255,255,0.7)", fontWeight: Math.min(NW, 600), textShadow: shadow }}>{c.date.getDate()}</div>
                                    {v && (
                                      <div>
                                        <div style={{ fontSize: "1.375rem", fontWeight: Math.min(NW, 500), letterSpacing: "-0.01em", color: numTone(s), lineHeight: 1, whiteSpace: "nowrap", textShadow: shadow }}>{val(v)}</div>
                                        <div style={{ marginTop: 7, fontSize: "0.75rem", color: "rgba(255,255,255,0.58)", letterSpacing: "0.02em", textShadow: shadow }}>
                                          {v.count} trade{v.count === 1 ? "" : "s"} · {Math.round((v.wins / v.count) * 100)}%
                                        </div>
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                              {hasWeekCol && (
                                <div
                                  data-tile={`wk-${wi}`}
                                  style={{
                                    height: 108,
                                    boxSizing: "border-box",
                                    borderRadius: 20,
                                    padding: "0.8125rem 0.9375rem 0.75rem",
                                    overflow: "hidden",
                                    border: opts.outline ? `1px solid rgba(255,255,255,${wk.n ? 0.16 : 0.09})` : "1px solid transparent",
                                    ...tileBg(true, wk.n ? sign(wk) : 0, wk.n > 0, wk.n ? tone(sign(wk)) : "", tilePos[`wk-${wi}`]),
                                    display: "flex",
                                    flexDirection: "column",
                                    justifyContent: "space-between",
                                  }}
                                >
                                  <div style={{ fontSize: "0.75rem", letterSpacing: "0.14em", color: "rgba(255,255,255,0.62)", fontWeight: Math.min(NW, 600), textShadow: shadow }}>W{wi + 1}</div>
                                  {wk.n > 0 && (
                                    <div>
                                      <div style={{ fontSize: "1.375rem", fontWeight: Math.min(NW, 500), letterSpacing: "-0.01em", color: numTone(sign(wk)), lineHeight: 1, whiteSpace: "nowrap", textShadow: shadow }}>{val(wk)}</div>
                                      <div style={{ marginTop: 7, fontSize: "0.75rem", color: "rgba(255,255,255,0.58)", letterSpacing: "0.02em", textShadow: shadow }}>{wk.g}/{wk.n} green</div>
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>

                      {/* footer */}
                      <div style={{ marginTop: 28, display: "flex", alignItems: "center", justifyContent: "space-between", color: "rgba(255,255,255,0.7)" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 10, fontSize: "1.0625rem", fontWeight: 600, letterSpacing: "0.02em" }}>
                          <LogoMark size={26} tone="light" /> Realm
                        </div>
                        <div style={{ fontSize: "0.875rem", letterSpacing: "0.28em", color: "rgba(255,255,255,0.45)" }}>
                          {month.toUpperCase()} {year}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* controls */}
          <div className="space-y-4">
            <div className="glass-card rounded-2xl p-4">
              <div className="mb-3 text-[0.625rem] font-semibold uppercase tracking-[0.28em] text-muted-foreground">Background</div>
              <div className="flex flex-wrap gap-2">
                <Swatch label="Photo" active={opts.bg === "photo" && !!bg} onClick={() => (bg ? set("bg", "photo") : fileRef.current?.click())}
                  style={bg ? { backgroundImage: `url(${bg})`, backgroundSize: "cover", backgroundPosition: "center" } : { background: "rgba(255,255,255,0.06)" }}>
                  {!bg && <ImagePlus className="h-4 w-4" />}
                </Swatch>
                {PRESETS.map((p) => (
                  <Swatch key={p.id} label={p.label} active={opts.bg === p.id} onClick={() => set("bg", p.id)} style={{ background: p.css, backgroundSize: "cover" }} />
                ))}
                <label title="Solid colour" className={`relative h-9 w-9 cursor-pointer overflow-hidden rounded-lg border transition ${opts.bg === "solid" ? "border-primary ring-2 ring-primary/40" : "border-white/15 hover:border-white/40"}`} style={{ background: opts.solid }}>
                  <input type="color" value={opts.solid} aria-label="Solid colour" className="absolute inset-0 h-full w-full cursor-pointer opacity-0" onChange={(e) => setOpts((o) => ({ ...o, solid: e.target.value, bg: "solid" }))} />
                </label>
                <Swatch label="Transparent" active={clearBg} onClick={() => set("bg", "clear")}
                  style={{ backgroundColor: "#2a2d31", backgroundImage: "conic-gradient(#4a4f57 25%, transparent 0 50%, #4a4f57 0 75%, transparent 0)", backgroundSize: "0.625rem 0.625rem" }} />
              </div>
              {clearBg && <p className="mt-2 text-[0.6875rem] text-muted-foreground">See-through PNG — drop it onto your own design.</p>}
              <div className="mt-3 flex items-center gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => fileRef.current?.click()} className="flex-1 gap-1.5 border-border/60">
                  <ImagePlus className="h-3.5 w-3.5" /> {bg ? "Change photo" : "Upload photo"}
                </Button>
                {bg && (
                  <Button type="button" variant="ghost" size="sm" onClick={clearPhoto} aria-label="Remove photo">
                    <X className="h-4 w-4" />
                  </Button>
                )}
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void pickPhoto(f);
                    e.target.value = "";
                  }}
                />
              </div>
              {usePhoto && (
                <details className="group mt-3 rounded-lg border border-border/50 bg-foreground/[0.02]">
                  <summary className="flex cursor-pointer list-none items-center justify-between px-3 py-2 text-xs font-medium text-muted-foreground transition hover:text-foreground">
                    Adjust photo <span className="text-[0.625rem] transition group-open:rotate-180">▾</span>
                  </summary>
                  <div className="grid grid-cols-2 gap-x-4 gap-y-3 px-3 pb-3 pt-1">
                    <Labeled label="Darkness" value={opts.dim}>
                      <Slider value={[opts.dim]} min={0} max={100} step={1} onValueChange={(v) => set("dim", v[0])} />
                    </Labeled>
                    <Labeled label="Zoom" value={opts.zoom}>
                      <Slider value={[opts.zoom]} min={100} max={300} step={1} onValueChange={(v) => set("zoom", v[0])} />
                    </Labeled>
                    <Labeled label="Left ↔ right" value={opts.posX}>
                      <Slider value={[opts.posX]} min={0} max={100} step={1} onValueChange={(v) => set("posX", v[0])} />
                    </Labeled>
                    <Labeled label="Up ↕ down" value={opts.posY}>
                      <Slider value={[opts.posY]} min={0} max={100} step={1} onValueChange={(v) => set("posY", v[0])} />
                    </Labeled>
                    <Labeled label="Frost behind tiles" value={opts.frost}>
                      <Slider value={[opts.frost]} min={0} max={100} step={1} onValueChange={(v) => set("frost", v[0])} />
                    </Labeled>
                    <Labeled label="Blur photo" value={opts.blur}>
                      <Slider value={[opts.blur]} min={0} max={24} step={1} onValueChange={(v) => set("blur", v[0])} />
                    </Labeled>
                  </div>
                </details>
              )}
            </div>

            <div className="glass-card space-y-3 rounded-2xl p-4">
              <div className="flex items-center justify-between">
                <div className="text-[0.625rem] font-semibold uppercase tracking-[0.28em] text-muted-foreground">Show</div>
                <button type="button" onClick={() => setOpts(DEFAULTS)} className="flex items-center gap-1 text-[0.6875rem] text-muted-foreground transition hover:text-foreground">
                  <RotateCcw className="h-3 w-3" /> Reset
                </button>
              </div>
              <div className="inline-flex w-full rounded-full border border-border/60 bg-background/60 p-1" title="R multiples share your results without revealing account size">
                {([["usd", "$ Dollars"], ["r", "R multiples"]] as const).map(([k, l]) => (
                  <button key={k} type="button" onClick={() => set("unit", k)} className={`flex-1 rounded-full px-3 py-1.5 text-xs font-medium transition ${opts.unit === k ? "bg-primary/15 text-primary" : "text-muted-foreground hover:text-foreground"}`}>
                    {l}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <Pill label="Weekly totals" on={opts.week} onChange={(v) => set("week", v)} />
                <Pill label="Month stats" on={opts.stats} onChange={(v) => set("stats", v)} />
                <Pill label={`@${handle}`} on={opts.handle} onChange={(v) => set("handle", v)} />
                <Pill label={accountLabel ? `Account · ${accountLabel}` : "Account name"} on={opts.account} onChange={(v) => set("account", v)} />
                <Pill label="Tile outline" on={opts.outline} onChange={(v) => set("outline", v)} />
                <Pill label="Win / loss colour" on={opts.tint} onChange={(v) => set("tint", v)} />
              </div>
              <Labeled label="Tile opacity (0 = see-through)" value={opts.tile}>
                <Slider value={[opts.tile]} min={0} max={100} step={1} onValueChange={(v) => set("tile", v[0])} />
              </Labeled>
            </div>

            <div className="grid grid-cols-[1fr_auto] gap-2">
              <Button onClick={() => void run("copy")} disabled={busy} className="auth-cta h-10 justify-center gap-2">
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Copy className="h-4 w-4" />} Copy image
              </Button>
              <Button onClick={() => void run("save")} disabled={busy} variant="outline" className="h-10 justify-center gap-1.5 border-border/60">
                <Download className="h-4 w-4" /> PNG
              </Button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Swatch({ label, active, onClick, style, children }: { label: string; active: boolean; onClick: () => void; style: React.CSSProperties; children?: React.ReactNode }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active}
      onClick={onClick}
      className={`grid h-9 w-9 place-items-center overflow-hidden rounded-lg border text-muted-foreground transition ${active ? "border-primary ring-2 ring-primary/40" : "border-white/15 hover:border-white/40"}`}
      style={style}
    >
      {children}
    </button>
  );
}
function Chip({ children, dot }: { children: React.ReactNode; dot?: boolean }) {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 8, padding: "0.5625rem 1rem", borderRadius: 999, background: "rgba(8,10,12,0.55)", border: "1px solid rgba(255,255,255,0.16)", fontSize: "0.9375rem", letterSpacing: "0.08em", fontWeight: 600, color: "rgba(255,255,255,0.88)" }}>
      {dot && <i style={{ width: 7, height: 7, borderRadius: 99, background: "rgb(var(--theme-ui-rgb, 120,200,150))" }} />}
      {children}
    </span>
  );
}
function Labeled({ label, value, children }: { label: string; value: number; children: React.ReactNode }) {
  return (
    <div>
      <div className="mb-2 flex items-center justify-between text-[0.6875rem] text-muted-foreground"><span>{label}</span><span className="tabular-nums">{value}</span></div>
      {children}
    </div>
  );
}
function Pill({ label, on, onChange }: { label: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={() => onChange(!on)}
      className={`flex h-9 items-center gap-2 rounded-lg border px-2.5 text-left text-xs font-medium transition ${
        on ? "border-primary/50 bg-primary/10 text-foreground" : "border-border/50 bg-foreground/[0.02] text-muted-foreground hover:border-border hover:text-foreground"
      }`}
    >
      <span className={`h-1.5 w-1.5 shrink-0 rounded-full transition ${on ? "bg-primary shadow-[0_0_0.375rem_rgb(var(--theme-ui-rgb))]" : "bg-muted-foreground/30"}`} />
      <span className="truncate">{label}</span>
    </button>
  );
}
