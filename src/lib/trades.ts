import { nsGet } from "./storage";
import { getActiveAccountId, isAllAccounts } from "./accounts";
import { pushTrades } from "./cloudSync";
import { cacheTrades, hydrateTradeImages, readCachedTrades } from "./trade-cache";

export type TradeStatus = "Win" | "Loss" | "Break-Even" | "Partials";

/**
 * Only fully decided trades (Win / Loss) count toward R:R, win rate and
 * expectancy. Break-evens and partial exits are excluded from BOTH sides.
 */
export function countsInRR(status: TradeStatus): boolean {
  return status === "Win" || status === "Loss";
}
export type Direction = "Long" | "Short";
export type Emotion = "Patient" | "FOMO" | "Anxious" | "Disciplined" | "Confident" | "Greedy";
export type Session = "London" | "New York" | "New York PM" | "Asian" | "Out of Session";

export const SESSIONS: Session[] = ["Asian", "London", "New York", "New York PM", "Out of Session"];

/**
 * Session windows in New York (Eastern) time, based on trade ENTRY time.
 * A trade always counts toward the session it was OPENED in — even if it was
 * closed after that session ended.
 */
export const SESSION_WINDOWS_ET: { session: Session; from: string; to: string; label: string }[] = [
  { session: "Asian", from: "20:00", to: "24:00", label: "20:00–00:00 ET" },
  { session: "London", from: "02:00", to: "05:00", label: "02:00–05:00 ET" },
  { session: "New York", from: "08:30", to: "11:00", label: "08:30–11:00 ET" },
  { session: "New York PM", from: "13:30", to: "16:00", label: "13:30–16:00 ET" },
];

const etTimeFmt = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

function toMinutesET(date: Date): number {
  const parts = etTimeFmt.formatToParts(date);
  const h = parseInt(parts.find((p) => p.type === "hour")?.value ?? "0", 10) % 24;
  const m = parseInt(parts.find((p) => p.type === "minute")?.value ?? "0", 10);
  return h * 60 + m;
}

/**
 * Detect the trading session from the trade ENTRY time.
 * Accepts an "HH:MM" entry time (assumed Eastern Time) or a full ISO datetime
 * (converted to ET). Falls back to "Out of Session" outside every window.
 */
export function detectSession(entryTime?: string, datetime?: string): Session {
  if (entryTime && /^\d{1,2}:\d{2}/.test(entryTime)) {
    const [h, m] = entryTime.split(":").map((v) => parseInt(v, 10));
    return sessionForMinutes(h * 60 + (m || 0));
  }
  if (datetime) {
    // datetime-local values have no timezone; treat the wall-clock time as ET.
    const m = datetime.match(/T(\d{2}):(\d{2})/);
    if (m) return sessionForMinutes(parseInt(m[1], 10) * 60 + parseInt(m[2], 10));
    const d = new Date(datetime);
    if (!Number.isNaN(d.getTime())) return sessionForMinutes(toMinutesET(d));
  }
  return "Out of Session";
}

function sessionForMinutes(mins: number): Session {
  for (const w of SESSION_WINDOWS_ET) {
    const [fh, fm] = w.from.split(":").map((v) => parseInt(v, 10));
    const [th, tm] = w.to.split(":").map((v) => parseInt(v, 10));
    const from = fh * 60 + fm;
    const to = th === 24 ? 24 * 60 : th * 60 + tm;
    if (mins >= from && mins < to) return w.session;
  }
  return "Out of Session";
}
export const PSYCH_TAGS = [
  "#ValidSetup",
  "#Disciplined",
  "#FOMO",
  "#Greed",
  "#RevengeTrade",
  "#Patience",
] as const;
export type PsychTag = (typeof PSYCH_TAGS)[number];

export const CONFLUENCES = [
  "Order Block",
  "FVG",
  "Liquidity Sweep",
  "Tape Reading",
  "BOS",
  "CHoCH",
] as const;
export type Confluence = (typeof CONFLUENCES)[number];

/**
 * Strategy and timeframe live in the trade's existing `confluences` list (a nullable text[] column), so no database change is needed:
 * the strategy is the first plain entry (this is what every "Setup" label in the app already reads), the timeframe is one entry
 * tagged `tf:` (e.g. `tf:5m`).
 */
const TF_TAG = "tf:";
/** Partial exits live in the same list, one entry each: `px:<price>|<contracts>|<HH:MM in New York>` (the last two may be empty). */
const PX_TAG = "px:";
export interface PartialExit {
  price: number;
  qty?: number;
  time?: string;
}
export const TIMEFRAMES = ["15s", "30s", "1m", "2m", "3m", "5m", "15m", "30m", "1H", "2H", "4H", "Daily"] as const;
export const isTfTag = (c: string) => c.startsWith(TF_TAG);
/** An entry that is not a setup or tag of the trader's own. */
export const isMetaTag = (c: string) => isTfTag(c) || c.startsWith(PX_TAG);
export const tradeStrategy = (t: { confluences?: readonly string[] }): string | undefined => t.confluences?.find((c) => !isMetaTag(c));
export const tradeTimeframe = (t: { confluences?: readonly string[] }): string | undefined => t.confluences?.find(isTfTag)?.slice(TF_TAG.length) || undefined;
/** The tags worth showing as chips: everything except the timeframe and the partial exits. */
export const plainConfluences = (t: { confluences?: readonly string[] }): string[] => (t.confluences ?? []).filter((c) => !isMetaTag(c));
export function tradePartials(t: { confluences?: readonly string[] }): PartialExit[] {
  const out: PartialExit[] = [];
  for (const c of t.confluences ?? []) {
    if (!c.startsWith(PX_TAG)) continue;
    const [p = "", q = "", time = ""] = c.slice(PX_TAG.length).split("|");
    const price = parseFloat(p);
    const qty = parseFloat(q);
    if (Number.isFinite(price)) out.push({ price, qty: qty > 0 ? qty : undefined, time: /^\d{1,2}:\d{2}$/.test(time) ? time : undefined });
  }
  return out;
}
/** The list with its partial exits replaced by these. */
export function withPartials(existing: readonly string[] | undefined, partials: PartialExit[]): Confluence[] | undefined {
  const out = [...(existing ?? []).filter((c) => !c.startsWith(PX_TAG)), ...partials.map((p) => `${PX_TAG}${p.price}|${p.qty ?? ""}|${p.time ?? ""}`)];
  return out.length ? (out as Confluence[]) : undefined;
}
/** Rebuild the list with a new strategy and timeframe, keeping any other entries the trade already had. */
export function withStrategyTimeframe(existing: readonly string[] | undefined, strategy: string, timeframe: string): Confluence[] | undefined {
  const plain = (existing ?? []).filter((c) => !isMetaTag(c));
  const others = plain.slice(1);
  const partials = (existing ?? []).filter((c) => c.startsWith(PX_TAG));
  const out = [strategy.trim(), ...others, timeframe ? `${TF_TAG}${timeframe}` : "", ...partials].filter(Boolean);
  return out.length ? (out as Confluence[]) : undefined;
}

export interface Trade {
  id: string;
  datetime: string;
  ticker: string;
  direction: Direction;
  status: TradeStatus;
  risked: number;
  returned: number;
  /** Execution levels. */
  entryPrice?: number;
  exitPrice?: number;
  /** Position size / contracts. */
  quantity?: number;
  notes?: string;
  emotion?: Emotion;
  chartImage?: string;
  /** Multiple attached chart screenshots (base64 data URLs). Preferred over chartImage. */
  chartImages?: string[];
  /**
   * True when the cloud row carries screenshots that have not been downloaded
   * yet. Images are fetched per trade on demand instead of in the list query.
   */
  hasImages?: boolean;
  /**
   * Which stored screenshots this copy of the trade was loaded with (see `photo-refs`). Saving can only remove those:
   * a screenshot this copy never had is kept.
   */
  imageKeys?: string[];
  entryTime?: string;
  exitTime?: string;
  session?: Session;
  /** Free-form psychology tags (defaults + user-added). */
  psychTags?: string[];
  chartUrl?: string;
  confluences?: Confluence[];
  accountId?: string;
  /** True if the market eventually moved in the predicted direction. */
  narrativeCorrect?: boolean;
  /** True if a news event was active around the trade entry. */
  news?: boolean;
  /** When copy-trading, the source trade id this entry mirrors. */
  copyOf?: string;
}


export interface Metrics {
  winRate: number;
  maxWin: number;
  maxLoss: number;
  avgRR: number;
  /** Average R multiple on winning trades only. */
  avgWinRR: number;
  /** Average R multiple on losing trades only (negative). */
  avgLossRR: number;
  netPnL: number;
  total: number;
  wins: number;
  losses: number;
  narrativeRate: number;
}

export function computeMetrics(trades: Trade[]): Metrics {
  const wins = trades.filter((t) => t.status === "Win");
  const losses = trades.filter((t) => t.status === "Loss");
  // Win Rate: wins / decided trades (wins + losses). Break-evens are excluded from
  // BOTH sides so this matches the Win Rate curve, calendar, session and weekday stats.
  const decided = wins.length + losses.length;
  const winRate = decided ? (wins.length / decided) * 100 : 0;

  const maxWin = trades.reduce((m, t) => Math.max(m, t.returned), 0);
  const maxLoss = trades.reduce((m, t) => Math.min(m, t.returned), 0);
  // Average R: expectancy per risk unit across DECIDED trades. Wins contribute a
  // positive multiple, losses a negative one (a full stop-out = -1R). Break-evens
  // are excluded, matching the win-rate denominator.
  const decidedWithRisk = [...wins, ...losses].filter((t) => t.risked > 0);
  const rrValues = decidedWithRisk.map((t) => t.returned / t.risked);
  const avgRR = rrValues.length ? rrValues.reduce((a, b) => a + b, 0) / rrValues.length : 0;

  const winRRValues = wins.filter((t) => t.risked > 0).map((t) => t.returned / t.risked);
  const avgWinRR = winRRValues.length
    ? winRRValues.reduce((a, b) => a + b, 0) / winRRValues.length
    : 0;

  const lossRRValues = losses.filter((t) => t.risked > 0).map((t) => t.returned / t.risked);
  const avgLossRR = lossRRValues.length
    ? lossRRValues.reduce((a, b) => a + b, 0) / lossRRValues.length
    : 0;

  const netPnL = trades.reduce((s, t) => s + t.returned, 0);
  const tagged = trades.filter((t) => typeof t.narrativeCorrect === "boolean");
  const narrativeRate = tagged.length
    ? (tagged.filter((t) => t.narrativeCorrect).length / tagged.length) * 100
    : 0;
  return {
    winRate,
    maxWin,
    maxLoss,
    avgRR,
    avgWinRR,
    avgLossRR,
    netPnL,
    total: trades.length,
    wins: wins.length,
    losses: losses.length,
    narrativeRate,
  };
}


export interface SessionStat {
  session: Session;
  count: number;
  wins: number;
  losses: number;
  winRate: number;
  netPnL: number;
}

export function computeSessionStats(trades: Trade[]): SessionStat[] {
  return SESSIONS.map((s) => {
    const list = trades.filter((t) => t.session === s);
    const closed = list.filter((t) => countsInRR(t.status));
    const wins = list.filter((t) => t.status === "Win").length;
    const losses = list.filter((t) => t.status === "Loss").length;
    return {
      session: s,
      count: list.length,
      wins,
      losses,
      winRate: closed.length ? (wins / closed.length) * 100 : 0,
      netPnL: list.reduce((sum, t) => sum + t.returned, 0),
    };
  });
}

const KEY = "trading-journal-trades-v1";

const LEGACY_SESSIONS = new Set(["Overlap"]);

/**
 * Trades logged before the ET session rework can carry retired labels such as
 * "Overlap". Those values match no current session bucket, so they vanish from
 * the Session Breakdown and render an unstyled badge. Re-derive them from the
 * trade's entry time on read.
 */
function normalizeSession(t: Trade): Trade {
  const s = t.session as string | undefined;
  if (!s) return { ...t, session: detectSession(t.entryTime, t.datetime) };
  if (!LEGACY_SESSIONS.has(s) && SESSIONS.includes(s as Session)) return t;
  return { ...t, session: detectSession(t.entryTime, t.datetime) };
}

/** Load all trades for the active user. If filterByActiveAccount=true, scoped to active account. */
export function loadTrades(filterByActiveAccount = false): Trade[] {
  if (typeof window === "undefined") return [];
  try {
    // Prefer the in-memory mirror (always current within the session); fall
    // back to localStorage on fresh page loads.
    const parsed = readCachedTrades() ?? (() => {
      const raw = nsGet(KEY);
      return raw ? (JSON.parse(raw) as Trade[]) : [];
    })();
    // Defensive de-dupe: if the same trade id appears twice (partial-close
    // sync bug, storage race, imports, etc.) the calendar and metric
    // aggregations would double-count. Keep the last-written copy.
    const byId = new Map<string, Trade>();
    for (const t of parsed) {
      if (!t || !t.id) continue;
      byId.set(t.id, t);
    }
    const all = hydrateTradeImages(Array.from(byId.values())).map(normalizeSession);
    if (!filterByActiveAccount) return all;
    const active = getActiveAccountId();
    if (!active || isAllAccounts(active)) return all;
    return all.filter((t) => t.accountId === active);
  } catch {
    return [];
  }
}

/** Strategy names already used in the journal, most used first (suggestions for the Strategy field). */
export function knownStrategies(limit = 12): string[] {
  const n = new Map<string, number>();
  try {
    for (const t of loadTrades()) {
      const s = tradeStrategy(t);
      if (s) n.set(s, (n.get(s) ?? 0) + 1);
    }
  } catch { /* no trades yet */ }
  return [...n.entries()].sort((a, b) => b[1] - a[1]).slice(0, limit).map(([s]) => s);
}

export function saveTrades(trades: Trade[]) {
  if (typeof window === "undefined") return;
  // Cache first (never throws), then always push to the cloud even if the
  // local cache write had to degrade. Cloud is the source of truth.
  const cached = cacheTrades(trades);
  try {
    void pushTrades(trades);
  } catch (e) {
    console.error("Failed to sync trades", e);
  }
  window.dispatchEvent(new Event("ts-trades-change"));
  if (!cached) {
    console.warn("Local trade cache unavailable — relying on cloud sync");
  }
}

export function fileToCompressedBase64(file: File, maxDim = 1600, quality = 0.8): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error);
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Invalid image"));
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.round(img.width * scale);
        const h = Math.round(img.height * scale);
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) return reject(new Error("Canvas unsupported"));
        ctx.drawImage(img, 0, 0, w, h);
        // WebP is about a third smaller than JPEG at the same look; browsers that cannot encode it fall back to JPEG.
        let out = canvas.toDataURL("image/webp", quality);
        if (!out.startsWith("data:image/webp")) out = canvas.toDataURL("image/jpeg", quality);
        resolve(out);
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  });
}

export function traderRank(total: number): { label: string; tier: "initiate" | "executor" | "invader" } {
  if (total >= 51) return { label: "Matrix Invader Mode", tier: "invader" };
  if (total >= 11) return { label: "Disciplined Executor", tier: "executor" };
  return { label: "Initiate Rank", tier: "initiate" };
}
