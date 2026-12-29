import { useCallback, useSyncExternalStore } from "react";
import { supabase } from "@/integrations/supabase/client";
import { freshUser } from "@/lib/current-user";

/** Number fonts, card / tile styles and card animation. Kept on this device and saved to the account automatically. */

export type NumFontId =
  | "default" | "inter" | "manrope" | "sora" | "grotesk" | "dmmono" | "jbmono" | "plexmono" | "instrument" | "fraunces";

export const NUM_FONTS: { id: NumFontId; name: string; stack: string | null; weight: number }[] = [
  { id: "default", name: "Original", stack: null, weight: 800 },
  { id: "inter", name: "Inter", stack: '"Inter", system-ui, sans-serif', weight: 700 },
  { id: "manrope", name: "Manrope", stack: '"Manrope", "Inter", system-ui, sans-serif', weight: 700 },
  { id: "sora", name: "Sora", stack: '"Sora", "Inter", system-ui, sans-serif', weight: 600 },
  { id: "grotesk", name: "Space Grotesk", stack: '"Space Grotesk", "Inter", system-ui, sans-serif', weight: 600 },
  { id: "dmmono", name: "DM Mono", stack: '"DM Mono", ui-monospace, monospace', weight: 500 },
  { id: "jbmono", name: "JetBrains Mono", stack: '"JetBrains Mono", ui-monospace, monospace', weight: 600 },
  { id: "plexmono", name: "IBM Plex Mono", stack: '"IBM Plex Mono", ui-monospace, monospace', weight: 500 },
  { id: "instrument", name: "Instrument Serif", stack: '"Instrument Serif", "Times New Roman", serif', weight: 400 },
  { id: "fraunces", name: "Fraunces", stack: '"Fraunces", "Times New Roman", serif', weight: 600 },
];

export type PageKey = "dashboard" | "log" | "calendar" | "discipline" | "reviews" | "trade";
export const PAGES: { key: PageKey; label: string; path: string }[] = [
  { key: "dashboard", label: "Dashboard", path: "/dashboard" },
  { key: "log", label: "Log Trade", path: "/log" },
  { key: "calendar", label: "Calendar", path: "/calendar" },
  { key: "discipline", label: "Discipline", path: "/discipline" },
  { key: "reviews", label: "Reviews", path: "/reviews" },
  { key: "trade", label: "Trade details", path: "/trade" },
];

export type WinRateStyle = "classic" | "ring" | "badge" | "gauge" | "segments" | "minimal";
export const WIN_RATE_STYLES: { id: WinRateStyle; name: string; hint: string }[] = [
  { id: "classic", name: "Classic", hint: "Number card" },
  { id: "ring", name: "Ring", hint: "Progress ring" },
  { id: "badge", name: "Badge", hint: "% mark + number" },
  { id: "gauge", name: "Gauge", hint: "Dial with ticks" },
  { id: "segments", name: "Segments", hint: "Equaliser bars" },
  { id: "minimal", name: "Minimal", hint: "Type + hairline" },
];

export type ScoreStyle = "radar" | "ring" | "bars" | "dial" | "minimal";
export const SCORE_STYLES: { id: ScoreStyle; name: string; hint: string }[] = [
  { id: "ring", name: "Ring", hint: "Dial + measures" },
  { id: "radar", name: "Radar", hint: "Hexagon web" },
  { id: "bars", name: "Bars", hint: "Ranked measures" },
  { id: "dial", name: "Dial", hint: "Ticks + tiles" },
  { id: "minimal", name: "Minimal", hint: "Type + hairlines" },
];

export type CardStyle = "crystal" | "droplet" | "frost" | "glass" | "liquid" | "obsidian" | "aurora" | "quiet" | "clean" | "solid" | "outline" | "elevated" | "tinted";
export const CARD_STYLES: { id: CardStyle; name: string; hint: string }[] = [
  { id: "crystal", name: "Crystal", hint: "Frosted glass, hairline edge" },
  { id: "droplet", name: "Droplet", hint: "Clear water, bends the photo" },
  { id: "frost", name: "Frosted", hint: "Glass over your photo" },
  { id: "glass", name: "Glass", hint: "Themed glow" },
  { id: "liquid", name: "Liquid", hint: "iOS liquid glass" },
  { id: "obsidian", name: "Obsidian", hint: "Polished stone" },
  { id: "aurora", name: "Aurora", hint: "Light bleed" },
  { id: "quiet", name: "Quiet", hint: "Minimal, no lines" },
  { id: "clean", name: "Clean", hint: "Flat hairline" },
  { id: "solid", name: "Solid", hint: "Soft filled tile" },
  { id: "elevated", name: "Elevated", hint: "Lit edge, depth" },
  { id: "outline", name: "Outline", hint: "Line only" },
  { id: "tinted", name: "Tinted", hint: "Theme whisper" },
];

/** How much a card moves when the pointer is over it. "soft" is the calm default. */
export type CardMotion = "full" | "soft" | "off";
export const CARD_MOTIONS: { id: CardMotion; name: string; hint: string }[] = [
  { id: "full", name: "Full", hint: "Lifts, grows, light sweep" },
  { id: "soft", name: "Soft", hint: "A calm 1px lift" },
  { id: "off", name: "Off", hint: "Cards stay still" },
];

/** Card corner rounding in px (at full desktop size). 0 = the look's own rounding, untouched. */
export const CARD_RADIUS = { min: 8, max: 32 };
export type CardDepth = "flat" | "subtle" | "elevated";
export type Density = "compact" | "comfortable" | "spacious";

export interface DisplayPrefs {
  /** Surface of every card: themed glass (default) or flat clean. */
  cardStyle: CardStyle;
  /** Hover animation of cards. */
  cardMotion: CardMotion;
  /** Look of the Performance Score tile. */
  scoreStyle: ScoreStyle;
  /** Font used for numbers on every page that has no override. */
  numFontAll: NumFontId;
  /** Per-page override; missing = use numFontAll. */
  numFonts: Partial<Record<PageKey, NumFontId>>;
  winRateStyle: WinRateStyle;
  /** Look of the other stat tiles (Expectancy, Max Win …). */
  statStyle: WinRateStyle;
  cardRadius: number;
  /** How see-through cards are, 0 (solid) – 100 (glass). */
  cardFrost: number;
  cardDepth: CardDepth;
  /** Size of the whole interface. */
  density: Density;
  /** The two panels at the screen edges on the dashboard. */
  sideDocks: boolean;
  /** Keep every page icon visible in the top bar. */
  barOpen: boolean;
  /** Ink of the big P&L figure (losses keep the loss colour). */
  pnlInk: PnlInk;
}

export type PnlInk = "green" | "violet" | "black"; // "violet" is shown as Indigo

const KEY = "ts:display-prefs:v1";
/* Default look for everyone who has not chosen their own: solid tiles, still cards, badge win rate, segment tiles, radar score. */
const DEFAULTS: DisplayPrefs = { cardRadius: 0, cardFrost: 0, cardDepth: "subtle", density: "comfortable", sideDocks: true, barOpen: false, numFontAll: "default", numFonts: {}, winRateStyle: "badge", statStyle: "segments", cardStyle: "solid", cardMotion: "off", scoreStyle: "radar", pnlInk: "green" };
const EVT = "ts:display-prefs-change";

const fontIds = new Set(NUM_FONTS.map((f) => f.id));
const styleIds = new Set(WIN_RATE_STYLES.map((s) => s.id));
const pageKeys = new Set(PAGES.map((p) => p.key));

const within = (n: unknown, lo: number, hi: number, fallback: number) =>
  typeof n === "number" && Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : fallback;

function sanitize(raw: unknown): DisplayPrefs {
  const r = (raw ?? {}) as Partial<DisplayPrefs>;
  const numFonts: Partial<Record<PageKey, NumFontId>> = {};
  if (r.numFonts && typeof r.numFonts === "object") {
    for (const [k, v] of Object.entries(r.numFonts)) {
      if (pageKeys.has(k as PageKey) && fontIds.has(v as NumFontId)) numFonts[k as PageKey] = v as NumFontId;
    }
  }
  return {
    numFontAll: fontIds.has(r.numFontAll as NumFontId) ? (r.numFontAll as NumFontId) : DEFAULTS.numFontAll,
    numFonts,
    scoreStyle: SCORE_STYLES.some((c) => c.id === r.scoreStyle) ? (r.scoreStyle as ScoreStyle) : DEFAULTS.scoreStyle,
    cardStyle: CARD_STYLES.some((c) => c.id === r.cardStyle) ? (r.cardStyle as CardStyle) : DEFAULTS.cardStyle,
    cardMotion: CARD_MOTIONS.some((m) => m.id === r.cardMotion) ? (r.cardMotion as CardMotion) : DEFAULTS.cardMotion,
    statStyle: styleIds.has(r.statStyle as WinRateStyle) ? (r.statStyle as WinRateStyle) : DEFAULTS.statStyle,
    winRateStyle: styleIds.has(r.winRateStyle as WinRateStyle) ? (r.winRateStyle as WinRateStyle) : DEFAULTS.winRateStyle,
    pnlInk: r.pnlInk === "black" || r.pnlInk === "violet" ? r.pnlInk : DEFAULTS.pnlInk,
    cardRadius: r.cardRadius ? within(r.cardRadius, CARD_RADIUS.min, CARD_RADIUS.max, 0) : 0,
    cardFrost: within(r.cardFrost, 0, 100, DEFAULTS.cardFrost),
    cardDepth: r.cardDepth === "flat" || r.cardDepth === "elevated" ? r.cardDepth : DEFAULTS.cardDepth,
    density: DEFAULTS.density, // the size setting was removed: an old "compact" or "spacious" choice no longer applies
    sideDocks: r.sideDocks !== false,
    barOpen: r.barOpen === true,
  };
}

/** What the cloud holds for this account (JSON). Anything different from it is an unsaved change. */
const SAVED_KEY = "ts:display-saved:v1";
/** Canonical text of a look (fixed key order), so equal looks always compare equal. */
const canon = (p: DisplayPrefs) =>
  JSON.stringify({
    numFontAll: p.numFontAll,
    numFonts: Object.fromEntries(Object.entries(p.numFonts).sort(([a], [b]) => (a < b ? -1 : 1))),
    winRateStyle: p.winRateStyle,
    statStyle: p.statStyle,
    cardStyle: p.cardStyle,
    cardMotion: p.cardMotion,
    scoreStyle: p.scoreStyle,
    pnlInk: p.pnlInk,
    cardRadius: p.cardRadius,
    cardFrost: p.cardFrost,
    cardDepth: p.cardDepth,
    density: p.density,
    sideDocks: p.sideDocks,
    barOpen: p.barOpen,
  });
function loadSavedSnap(): string {
  try {
    const raw = typeof window !== "undefined" ? window.localStorage.getItem(SAVED_KEY) : null;
    if (raw) return canon(sanitize(JSON.parse(raw)));
  } catch {
    /* ignore */
  }
  return canon(DEFAULTS);
}
let savedSnap = loadSavedSnap();
function setSavedSnap(p: DisplayPrefs) {
  savedSnap = canon(p);
  try {
    window.localStorage.setItem(SAVED_KEY, JSON.stringify(p));
  } catch {
    /* ignore */
  }
}
const CLOUD_KEY = "ts_display";

let cache: DisplayPrefs | null = null;
let cacheRaw: string | null = null;

function read(): DisplayPrefs {
  if (typeof window === "undefined") return DEFAULTS;
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(KEY);
  } catch {
    /* storage unavailable */
  }
  if (cache && raw === cacheRaw) return cache;
  cacheRaw = raw;
  try {
    cache = raw ? sanitize(JSON.parse(raw)) : DEFAULTS;
  } catch {
    cache = DEFAULTS;
  }
  return cache;
}

function write(next: DisplayPrefs) {
  const raw = JSON.stringify(next);
  try {
    window.localStorage.setItem(KEY, raw);
  } catch {
    /* storage unavailable — keep in memory for this session */
  }
  cacheRaw = raw;
  cache = next;
  window.dispatchEvent(new Event(EVT));
}

function subscribe(cb: () => void) {
  window.addEventListener(EVT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVT, cb);
    window.removeEventListener("storage", cb);
  };
}

const dirtySnapshot = () => canon(read()) !== savedSnap;

/** True while the local look differs from what is saved to the account. */
export function useDisplayDirty() {
  return useSyncExternalStore(subscribe, dirtySnapshot, () => false);
}

let autoTimer: ReturnType<typeof setTimeout> | null = null;
/** Every change is saved to the account on its own shortly after the last edit (the Save button stays as a retry). */
function scheduleAutoSave(delay = 800) {
  if (typeof window === "undefined") return;
  if (autoTimer) clearTimeout(autoTimer);
  autoTimer = setTimeout(() => {
    autoTimer = null;
    if (!dirtySnapshot()) return;
    saveDisplayPrefs().catch((e) => {
      console.error("display prefs autosave failed", e);
      scheduleAutoSave(15_000); // try again later; the look is safe on this device meanwhile
    });
  }, delay);
}
/** Push right away (tab hidden / closing) so nothing is lost. */
export function flushDisplayPrefs() {
  if (autoTimer) {
    clearTimeout(autoTimer);
    autoTimer = null;
  }
  if (dirtySnapshot()) void saveDisplayPrefs().catch(() => scheduleAutoSave(15_000));
}

/** Store the current look on the account so every device shows it. */
export async function saveDisplayPrefs(): Promise<void> {
  const cur = read();
  const { error } = await supabase.auth.updateUser({ data: { [CLOUD_KEY]: cur } });
  if (error) throw new Error(error.message || "Could not save");
  setSavedSnap(cur);
  window.dispatchEvent(new Event(EVT));
}

/** Pull the account's saved look (unless there are unsaved local edits). */
export async function loadCloudDisplayPrefs(): Promise<void> {
  if (dirtySnapshot()) return;
  const user = await freshUser();
  if (!user) return;
  const raw = (user.user_metadata as Record<string, unknown> | undefined)?.[CLOUD_KEY];
  if (raw && typeof raw === "object") {
    const next = sanitize(raw);
    if (dirtySnapshot()) return; // edited while we were fetching
    if (canon(next) === canon(read())) {
      setSavedSnap(next);
      window.dispatchEvent(new Event(EVT));
      return;
    }
    setSavedSnap(next);
    write(next);
  } else {
    // Nothing on the account yet: whatever look this device has becomes the account's look.
    setSavedSnap(DEFAULTS);
    window.dispatchEvent(new Event(EVT));
    if (dirtySnapshot()) scheduleAutoSave(300);
  }
}

/** Forget this device's look (used on sign-out so the next account starts clean). */
export function clearLocalDisplayPrefs() {
  setSavedSnap(DEFAULTS);
  write(DEFAULTS);
}

export function useDisplayPrefs() {
  const prefs = useSyncExternalStore(subscribe, read, () => DEFAULTS);
  const update = useCallback((patch: Partial<DisplayPrefs>) => {
    const cur = read();
    write(sanitize({ ...cur, ...patch }));
    scheduleAutoSave();
  }, []);
  const setPageFont = useCallback((page: PageKey, font: NumFontId | "inherit") => {
    const cur = read();
    const numFonts = { ...cur.numFonts };
    if (font === "inherit") delete numFonts[page];
    else numFonts[page] = font;
    write(sanitize({ ...cur, numFonts }));
    scheduleAutoSave();
  }, []);
  const reset = useCallback(() => {
    write(DEFAULTS);
    scheduleAutoSave();
  }, []);
  return { prefs, update, setPageFont, reset };
}

/** The look right now (fonts, card / stat / score styles, motion) — used to snapshot it into a saved theme. */
export function getDisplayPrefs(): DisplayPrefs {
  return read();
}

/** Apply a whole saved look at once (validated) and queue it for the account. */
export function applyDisplayPrefs(next: unknown) {
  write(sanitize(next));
  scheduleAutoSave(300);
}

export function pageKeyForPath(pathname: string): PageKey | null {
  const hit = PAGES.find((p) => pathname === p.path || pathname.startsWith(p.path + "/"));
  return hit?.key ?? null;
}

export function fontForPage(prefs: DisplayPrefs, page: PageKey | null): NumFontId {
  if (!page) return "default";
  return prefs.numFonts[page] ?? prefs.numFontAll;
}
