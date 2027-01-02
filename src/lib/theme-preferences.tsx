import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { supabase } from "@/integrations/supabase/client";
import { loadCloudDisplayPrefs } from "@/lib/display-prefs";

export type ThemePrefs = {
  uiAccent: string; // hex
  metricAccent: string; // hex
  btnAccent: string; // hex — the one loud colour: primary call-to-action buttons
  negColor: string; // hex — losses / negative values
  textColor: string; // hex — global foreground text
  bgColor: string; // hex — page background
  bgAscent: string; // hex — global gradient top color
  bgDescent: string; // hex — global gradient bottom color
  appGradient: boolean; // app-wide background gradient on/off
  neonGlow: boolean;
  /** Glow strength 0–100 (100 = original full neon). Synced to your account. */
  glowIntensity: number;
  showGrid: boolean;
  /** Performance mode: drops ambient motion + heavy blur. Local-only. */
  perfMode: boolean;
};

/* Default look: quiet black & white. Interface is a soft grey, numbers/text are near-white, losses a muted red,
   the canvas is pure black with a gentle depth gradient. People can recolour the app in Settings → Appearance. */
/** The soft "Frost" look: pale blue canvas, white cards, ink text, slate-lavender accents. The default for new accounts. */
export const FROST_LOOK: Omit<ThemePrefs, "perfMode"> = {
  uiAccent: "#8592a5",
  metricAccent: "#202a3a",
  btnAccent: "#202a3a",
  negColor: "#e5484d",
  textColor: "#202a3a",
  bgColor: "#e9eef5",
  bgAscent: "#f0f4fa",
  bgDescent: "#e1e7f0",
  appGradient: true,
  neonGlow: false,
  glowIntensity: 12,
  showGrid: false,
};
/** The earlier quiet black-and-white look, kept as a one-click option. */
export const CLASSIC_DARK_LOOK: Omit<ThemePrefs, "perfMode"> = {
  uiAccent: "#808080",
  metricAccent: "#f2f2f2",
  btnAccent: "#2fc25c",
  negColor: "#d06767",
  textColor: "#d6d6d6",
  bgColor: "#000000",
  bgAscent: "#0c0c0c",
  bgDescent: "#030303",
  appGradient: true,
  neonGlow: false,
  glowIntensity: 12,
  showGrid: false,
};
const DEFAULTS: ThemePrefs = { ...FROST_LOOK, perfMode: false };
const STORAGE_KEY = "ts:theme-prefs:v9";
/** Whose cloud look this device last confirmed. Same account + a stored look = show the app at once; otherwise wait for the cloud. */
// v2: older devices may hold a stale copy of the look (it used to be stored only when saved on THAT device), so they re-read the account once.
const OWNER_KEY = "ts:theme-owner:v2";

function lookTrusted(userId: string): boolean {
  try {
    // (an account that never saved a look has no copy to keep: the defaults are its look)
    return window.localStorage.getItem(OWNER_KEY) === userId;
  } catch {
    return false;
  }
}
/**
 * Keep this device's copy equal to the account's look. Without this the copy only changed when saving here, so a look
 * changed elsewhere made every visit open in the old colours and then swap — the flash after signing in.
 * The Performance Mode choice is only written if the person had already made one (it switches off weak-device auto-detect).
 */
function cacheLook(p: ThemePrefs) {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const had = raw ? typeof (JSON.parse(raw) as Partial<ThemePrefs>)?.perfMode === "boolean" : false;
    const { perfMode, ...rest } = p;
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(had ? { ...rest, perfMode } : rest));
  } catch {
    /* storage unavailable */
  }
}
function markLookOwner(userId: string) {
  try {
    window.localStorage.setItem(OWNER_KEY, userId);
  } catch {
    /* storage unavailable */
  }
}
function lookOwner(): string | null {
  try {
    return window.localStorage.getItem(OWNER_KEY);
  } catch {
    return null;
  }
}
/** "1" while local appearance edits have not reached the cloud yet (never let a cloud read overwrite them). */
const UNSYNCED_KEY = "ts:theme-prefs:unsynced";

function setUnsynced(on: boolean) {
  if (typeof window === "undefined") return;
  try {
    if (on) window.localStorage.setItem(UNSYNCED_KEY, "1");
    else window.localStorage.removeItem(UNSYNCED_KEY);
  } catch {
    /* storage unavailable */
  }
}
function isUnsynced(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(UNSYNCED_KEY) === "1";
  } catch {
    return false;
  }
}

function isHex(value: unknown): value is string {
  return typeof value === "string" && /^#[0-9A-Fa-f]{6}$/.test(value.trim());
}

function normalizePrefs(input?: Partial<ThemePrefs> | null): ThemePrefs {
  const next = { ...DEFAULTS, ...(input ?? {}) };
  return {
    uiAccent: isHex(next.uiAccent) ? next.uiAccent : DEFAULTS.uiAccent,
    metricAccent: isHex(next.metricAccent) ? next.metricAccent : DEFAULTS.metricAccent,
    btnAccent: isHex(next.btnAccent) ? next.btnAccent : DEFAULTS.btnAccent,
    negColor: isHex(next.negColor) ? next.negColor : DEFAULTS.negColor,
    textColor: isHex(next.textColor) ? next.textColor : DEFAULTS.textColor,
    bgColor: isHex(next.bgColor) ? next.bgColor : DEFAULTS.bgColor,
    bgAscent: isHex(next.bgAscent) ? next.bgAscent : DEFAULTS.bgAscent,
    bgDescent: isHex(next.bgDescent) ? next.bgDescent : DEFAULTS.bgDescent,
    appGradient: typeof next.appGradient === "boolean" ? next.appGradient : DEFAULTS.appGradient,
    neonGlow: Boolean(next.neonGlow),
    glowIntensity:
      typeof next.glowIntensity === "number" && Number.isFinite(next.glowIntensity)
        ? Math.min(100, Math.max(0, Math.round(next.glowIntensity)))
        : DEFAULTS.glowIntensity,
    showGrid: Boolean(next.showGrid),
    perfMode: Boolean(next.perfMode),
  };
}

/**
 * Signing out puts the device back into Realm Classic. A look belongs to an account: the sign-in page, and whoever signs
 * in next, must not inherit it. The account's own look comes back from the cloud when it signs in again.
 * Performance Mode stays as it is, being a choice about this computer.
 */
export function clearLocalThemePrefs() {
  cacheLook({ ...DEFAULTS, perfMode: read().perfMode });
  setUnsynced(false);
  try {
    window.localStorage.removeItem(OWNER_KEY);
  } catch {
    /* storage unavailable */
  }
}

/** True when the user has already made an explicit Performance Mode choice. */
export function hasStoredPerfPreference(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return false;
    return typeof (JSON.parse(raw) as Partial<ThemePrefs>)?.perfMode === "boolean";
  } catch {
    return false;
  }
}

function read(): ThemePrefs {
  if (typeof window === "undefined") return DEFAULTS;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULTS;
    return normalizePrefs(JSON.parse(raw) as Partial<ThemePrefs>);
  } catch {
    return DEFAULTS;
  }
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex.trim());
  if (!m) return { r: 0, g: 0, b: 0 };
  return { r: parseInt(m[1], 16), g: parseInt(m[2], 16), b: parseInt(m[3], 16) };
}

export function luminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrastRatio(a: string, b: string): number {
  const la = luminance(a), lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/**
 * The big Daily P&L figure is painted as clipped text, so a bad colour makes it vanish. Its ink is therefore chosen by
 * real contrast against the canvas, independent of the app-wide light/dark switch (which flips at 0.45 and leaves a mid-tone
 * band where white-on-grey is weak): near-black ink when the canvas is lighter than ~0.18, bright ink otherwise. The loss
 * palette is the user's negative colour, darkened (or lightened) just enough to stay readable on that canvas (>= 3.2:1, the large-text bar: the figure is 64px+ and heavy).
 */
export function heroInkVars(bgColor: string, negColor: string): { inkLight: boolean; vars: Record<string, string> } {
  const inkLight = luminance(bgColor) <= 0.18;
  const neg = hexToRgb(negColor);
  const negHex = `#${[neg.r, neg.g, neg.b].map((n) => n.toString(16).padStart(2, "0")).join("")}`;
  const recipe = inkLight
    ? (k: number) => [
        mixHex(mixHex(negHex, "#ffffff", 0.45), "#ffffff", k),
        mixHex(mixHex(negHex, "#ffffff", 0.15), "#ffffff", k),
        mixHex(negHex, "#ffffff", k),
      ]
    : (k: number) => [
        mixHex(mixHex("#2a1a1c", negHex, 0.72), "#050203", k),
        mixHex(mixHex("#140a0b", negHex, 0.55), "#050203", k),
        mixHex(mixHex("#070304", negHex, 0.38), "#050203", k),
      ];
  let ink = recipe(0);
  for (let k = 0; k <= 0.9; k += 0.05) {
    ink = recipe(k);
    if (ink.every((c) => contrastRatio(c, bgColor) >= 3.2)) break;
  }
  // the indigo P&L ink (Appearance → P&L figure): same fall-off from a lighter top to a deep bottom, same contrast rule
  const indBase = inkLight ? ["#dcd6ff", "#ab9dff", "#7b68f2"] : ["#4b39c9", "#31209f", "#1d0f6e"];
  let ind = indBase;
  for (let k = 0; k <= 0.9; k += 0.05) {
    ind = indBase.map((c) => mixHex(c, inkLight ? "#ffffff" : "#050208", k));
    if (ind.every((c) => contrastRatio(c, bgColor) >= 3.2)) break;
  }
  // the green P&L ink (the default)
  const grnBase = inkLight ? ["#c9f3e8", "#83dcc6", "#45bfa3"] : ["#2a8c78", "#1f7161", "#155348"];
  let grn = grnBase;
  for (let k = 0; k <= 0.9; k += 0.05) {
    grn = grnBase.map((c) => mixHex(c, inkLight ? "#ffffff" : "#03100d", k));
    if (grn.every((c) => contrastRatio(c, bgColor) >= 3.2)) break;
  }
  return {
    inkLight,
    vars: { "--gp-grn-top": grn[0], "--gp-grn-mid": grn[1], "--gp-grn-bot": grn[2], "--gp-neg-top": ink[0], "--gp-neg-mid": ink[1], "--gp-neg-bot": ink[2], "--gp-ind-top": ind[0], "--gp-ind-mid": ind[1], "--gp-ind-bot": ind[2] },
  };
}

function mixHex(hex: string, withHex: string, pct: number): string {
  const a = hexToRgb(hex);
  const b = hexToRgb(withHex);
  const to = (x: number, y: number) => Math.round(x + (y - x) * pct);
  const h = (n: number) => n.toString(16).padStart(2, "0");
  return `#${h(to(a.r, b.r))}${h(to(a.g, b.g))}${h(to(a.b, b.b))}`;
}

function mix(hex: string, withHex: string, pct: number): string {
  const a = hexToRgb(hex);
  const b = hexToRgb(withHex);
  const r = Math.round(a.r + (b.r - a.r) * pct);
  const g = Math.round(a.g + (b.g - a.g) * pct);
  const bl = Math.round(a.b + (b.b - a.b) * pct);
  return `rgb(${r}, ${g}, ${bl})`;
}

/**
 * Picking a Background Color must actually change the page. The app-wide gradient (on by default) paints over the
 * canvas with its own Ascent/Descent colours, so the gradient follows the new canvas, and text / accent colours that
 * would vanish on it (light text on a light canvas and the reverse) are flipped to a readable tone.
 */
export function canvasPatch(prefs: ThemePrefs, bg: string): Partial<ThemePrefs> {
  const light = luminance(bg) > 0.45;
  const patch: Partial<ThemePrefs> = {
    bgColor: bg,
    bgAscent: light ? bg : mixHex(bg, "#ffffff", 0.047),
    bgDescent: light ? mixHex(bg, "#000000", 0.055) : mixHex(bg, "#ffffff", 0.012),
  };
  if (light) {
    if (luminance(prefs.textColor) > 0.35) patch.textColor = "#0a0a0a";
    if (luminance(prefs.uiAccent) > 0.55) patch.uiAccent = "#141414";
  } else {
    if (luminance(prefs.textColor) < 0.25) patch.textColor = CLASSIC_DARK_LOOK.textColor;
    if (luminance(prefs.uiAccent) < 0.12) patch.uiAccent = CLASSIC_DARK_LOOK.uiAccent;
  }
  return patch;
}

/**
 * A change of colours lands all at once. Left alone, everything with a hover transition (buttons, cards, the islands)
 * would fade to the new colours at its own pace, half the screen in the old theme and half in the new.
 */
function snapColours(root: HTMLElement, prefs: ThemePrefs) {
  const was = (name: string) => root.style.getPropertyValue(name);
  if (!was("--background")) return; // first paint: nothing to fade from
  const same =
    was("--background") === prefs.bgColor &&
    was("--theme-text-accent") === prefs.textColor &&
    was("--theme-ui-accent") === prefs.uiAccent &&
    was("--theme-btn-accent") === prefs.btnAccent &&
    was("--theme-metric-accent") === prefs.metricAccent;
  if (same) return;
  root.classList.add("theme-snap");
  requestAnimationFrame(() => requestAnimationFrame(() => root.classList.remove("theme-snap")));
}

function apply(prefs: ThemePrefs) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;

  snapColours(root, prefs);
  root.classList.toggle("no-glow", !prefs.neonGlow);
  root.style.setProperty("--glow", String(prefs.neonGlow ? prefs.glowIntensity / 100 : 0));
  root.classList.toggle("no-grid", !prefs.showGrid);
  // The explicit user toggle always wins over weak-device auto detection.
  root.classList.toggle("perf-lite", prefs.perfMode);
  if (!prefs.perfMode) root.classList.remove("perf-auto");

  const ui = hexToRgb(prefs.uiAccent);
  const mc = hexToRgb(prefs.metricAccent);
  const uiRgb = `${ui.r}, ${ui.g}, ${ui.b}`;
  const mcRgb = `${mc.r}, ${mc.g}, ${mc.b}`;

  root.style.setProperty("--theme-ui-accent", prefs.uiAccent);
  root.style.setProperty("--theme-ui-rgb", uiRgb);
  root.style.setProperty("--accent-rgb", uiRgb);
  root.style.setProperty("--primary", prefs.uiAccent);
  root.style.setProperty("--ring", prefs.uiAccent);
  root.style.setProperty("--sidebar-primary", prefs.uiAccent);
  root.style.setProperty("--sidebar-ring", prefs.uiAccent);
  root.style.setProperty("--border", `rgba(${uiRgb}, 0.18)`);
  root.style.setProperty("--sidebar-border", `rgba(${uiRgb}, 0.18)`);

  root.style.setProperty("--theme-metric-accent", prefs.metricAccent);
  root.style.setProperty("--theme-btn-accent", prefs.btnAccent);
  // light button colours (Ivory, Amber…) need dark lettering
  root.style.setProperty("--theme-btn-ink", luminance(prefs.btnAccent) > 0.42 ? "#0a0a0a" : "#ffffff");
  root.style.setProperty("--theme-metric-rgb", mcRgb);
  // nobody picked a "Numbers" colour: the dashboard uses its own green for gains
  root.classList.toggle("num-default", [DEFAULTS.metricAccent, "#f2f2f2"].includes(prefs.metricAccent.toLowerCase()));

  const neg = hexToRgb(prefs.negColor);
  const negRgb = `${neg.r}, ${neg.g}, ${neg.b}`;
  root.style.setProperty("--theme-neg-accent", prefs.negColor);
  root.style.setProperty("--theme-neg-rgb", negRgb);
  root.style.setProperty("--destructive", prefs.negColor);


  // Background — every surface derives from the exact chosen canvas color so
  // pure black stays pure black. Channels feed all CSS gradients/overlays.
  const bg = hexToRgb(prefs.bgColor);
  const isLight = luminance(prefs.bgColor) > 0.45;
  // On a light canvas, depth must come from darkening, not from white washes.
  const tint = isLight ? "#000000" : "#ffffff";
  const elev = hexToRgb(mixHex(prefs.bgColor, tint, 0.055));
  root.classList.toggle("light-canvas", isLight);
  const hero = heroInkVars(prefs.bgColor, prefs.negColor);
  root.classList.toggle("hero-ink-light", hero.inkLight);
  for (const [k, v] of Object.entries(hero.vars)) root.style.setProperty(k, v);
  root.style.setProperty("color-scheme", isLight ? "light" : "dark");
  root.style.setProperty("--tint-rgb", isLight ? "0, 0, 0" : "255, 255, 255");
  root.style.setProperty("--background", prefs.bgColor);
  root.style.setProperty("--bg-rgb", `${bg.r}, ${bg.g}, ${bg.b}`);
  root.style.setProperty("--bg-elev-rgb", `${elev.r}, ${elev.g}, ${elev.b}`);
  root.style.setProperty("--sidebar", mix(prefs.bgColor, tint, 0.03));
  root.style.setProperty("--card", mix(prefs.bgColor, tint, 0.06));
  root.style.setProperty("--popover", mix(prefs.bgColor, tint, 0.05));
  root.style.setProperty("--secondary", mix(prefs.bgColor, tint, 0.1));
  root.style.setProperty("--muted", mix(prefs.bgColor, tint, 0.1));
  root.style.setProperty("--input", mix(prefs.bgColor, tint, 0.12));
  root.style.setProperty("--sidebar-accent", mix(prefs.bgColor, tint, 0.1));

  // Global background gradient (ascent -> descent), applied app-wide via CSS.
  root.style.setProperty("--app-bg-ascent", prefs.bgAscent);
  root.style.setProperty("--app-bg-descent", prefs.bgDescent);
  root.classList.toggle("app-gradient", prefs.appGradient);

  // Global text color — foreground, muted-foreground (dimmed), sidebar text
  const tx = hexToRgb(prefs.textColor);
  const txRgb = `${tx.r}, ${tx.g}, ${tx.b}`;
  root.style.setProperty("--theme-text-accent", prefs.textColor);
  root.style.setProperty("--theme-text-rgb", txRgb);
  root.style.setProperty("--foreground", prefs.textColor);
  root.style.setProperty("--card-foreground", prefs.textColor);
  root.style.setProperty("--popover-foreground", prefs.textColor);
  root.style.setProperty("--sidebar-foreground", prefs.textColor);
  root.style.setProperty("--muted-foreground", `rgba(${txRgb}, 0.65)`);
  root.style.setProperty("--sidebar-accent-foreground", prefs.textColor);
}

/* Paint this device's saved look before React renders anything, so the very first frame already wears it. */
if (typeof window !== "undefined") {
  try {
    apply(read());
  } catch {
    /* never block start-up on a styling problem */
  }
}

function prefsFromRow(row: {
  ui_accent: string;
  metric_accent: string;
  neg_color: string;
  text_color: string;
  bg_color: string;
  bg_ascent: string | null;
  bg_descent: string | null;
  app_gradient: boolean | null;
  neon_glow: boolean;
  show_grid: boolean;
  glow_intensity?: number | null;
  btn_accent?: string | null;
}): ThemePrefs {
  return normalizePrefs({
    uiAccent: row.ui_accent,
    metricAccent: row.metric_accent,
    negColor: row.neg_color,
    textColor: row.text_color,
    bgColor: row.bg_color,
    bgAscent: row.bg_ascent ?? DEFAULTS.bgAscent,
    bgDescent: row.bg_descent ?? DEFAULTS.bgDescent,
    appGradient: typeof row.app_gradient === "boolean" ? row.app_gradient : DEFAULTS.appGradient,
    neonGlow: row.neon_glow,
    showGrid: row.show_grid,
    ...(typeof row.glow_intensity === "number" ? { glowIntensity: row.glow_intensity } : {}),
    ...(typeof row.btn_accent === "string" ? { btnAccent: row.btn_accent } : {}),
  });
}

function prefsToRow(userId: string, prefs: ThemePrefs) {
  return {
    user_id: userId,
    ui_accent: prefs.uiAccent,
    metric_accent: prefs.metricAccent,
    neg_color: prefs.negColor,
    text_color: prefs.textColor,
    bg_color: prefs.bgColor,
    bg_ascent: prefs.bgAscent,
    bg_descent: prefs.bgDescent,
    app_gradient: prefs.appGradient,
    neon_glow: prefs.neonGlow,
    show_grid: prefs.showGrid,
    glow_intensity: prefs.glowIntensity,
    btn_accent: prefs.btnAccent,
  };
}

/** Optional columns that older databases may not have yet — drop them instead of failing every save/load. */
const OPTIONAL_COLS = ["glow_intensity", "btn_accent"] as const;
const missingCols = new Set<string>();
const COLS = "ui_accent, metric_accent, neg_color, text_color, bg_color, bg_ascent, bg_descent, app_gradient, neon_glow, show_grid";

async function selectRow(userId: string): Promise<Awaited<ReturnType<typeof runSelect>>> {
  for (let i = 0; i <= OPTIONAL_COLS.length; i++) {
    const r = await runSelect(userId);
    const gone = r.error ? OPTIONAL_COLS.find((c) => !missingCols.has(c) && (r.error?.message ?? "").includes(c)) : undefined;
    if (!gone) return r;
    missingCols.add(gone);
  }
  return runSelect(userId);
}
function runSelect(userId: string) {
  const cols = [COLS, ...OPTIONAL_COLS.filter((c) => !missingCols.has(c))].join(", ");
  return supabase.from("theme_preferences").select(cols).eq("user_id", userId).maybeSingle();
}

async function upsertRow(userId: string, prefs: ThemePrefs) {
  for (let i = 0; i <= OPTIONAL_COLS.length; i++) {
    const row: Record<string, unknown> = { ...prefsToRow(userId, prefs) };
    for (const c of missingCols) delete row[c];
    const r = await supabase.from("theme_preferences").upsert(row as never, { onConflict: "user_id" });
    const gone = r.error ? OPTIONAL_COLS.find((c) => !missingCols.has(c) && (r.error?.message ?? "").includes(c)) : undefined;
    if (!gone) return r;
    missingCols.add(gone);
  }
  const row: Record<string, unknown> = { ...prefsToRow(userId, prefs) };
  for (const c of missingCols) delete row[c];
  return supabase.from("theme_preferences").upsert(row as never, { onConflict: "user_id" });
}

type SaveState = "idle" | "saved" | "error";

type Ctx = {
  prefs: ThemePrefs;
  setPrefs: (p: Partial<ThemePrefs>) => void;
  savePrefs: () => Promise<boolean>;
  resetToDefaults: () => Promise<void>;
  hasPendingChanges: boolean;
  isSaving: boolean;
  saveState: SaveState;
  saveError: string | null;
  /** False while this account's look is still being fetched (the loading screen stays up until then). */
  cloudReady: boolean;
};
const ThemeCtx = createContext<Ctx | null>(null);

export function ThemePreferencesProvider({ children, userId }: { children: ReactNode; userId?: string | null }) {
  const [prefs, setState] = useState<ThemePrefs>(() => read());
  const [savedPrefs, setSavedPrefs] = useState<ThemePrefs | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [saveError, setSaveError] = useState<string | null>(null);
  const prefsRef = useRef(prefs);
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const displayLoadedFor = useRef<string | null>(null);
  const retriesRef = useRef(0);
  const loadRef = useRef<() => Promise<void>>(async () => {});
  // Derived (not an effect), so there is no frame between "signed in" and "look not ready yet".
  // The app is only shown once the saved look (colours, fonts, card styles) has been read from the account — even when
  // this device has a copy, because the account may hold a newer one and the swap after the first paint is what looked broken.
  // A device that already confirmed this account's look shows the app at once (the cloud copy is still read in the
  // background and swapped in if another device changed it). Only a device that has never seen this account waits.
  const cloudReady = !userId || loadedFor === userId || lookTrusted(userId);
  // Never keep someone waiting on a slow network: after a moment, show the app with what this device has.
  useEffect(() => {
    if (!userId || cloudReady) return;
    // Generous on purpose: waiting behind the loading screen is better than showing the default colours and then
    // recolouring the whole app a moment later (that swap is exactly what looked broken after signing in).
    const t = window.setTimeout(() => setLoadedFor(userId), 6000);
    return () => window.clearTimeout(t);
  }, [userId, cloudReady]);
  // True from the moment the user edits a color until that edit has been saved.
  // While true, a cloud refresh (tab focus, minimize/restore) must NOT overwrite the edit.
  const userEditedRef = useRef(false);
  const savingRef = useRef(false);
  const savePrefsRef = useRef<() => Promise<unknown>>(async () => {});
  // Bumped on every local edit/save. A cloud read that began before the bump is stale and must be dropped.
  const seqRef = useRef(0);
  // Wall-clock of the last local change; cloud reads right after it are ignored (replication lag).
  const lastLocalChangeRef = useRef(0);
  // A save was requested while another was in flight — run once more afterwards with the newest values.
  const resaveRef = useRef(false);

  useEffect(() => {
    prefsRef.current = prefs;
  }, [prefs]);

  // Layout effect: new colours are on the page before the browser paints them.
  useLayoutEffect(() => {
    apply(prefs);
  }, [prefs]);

  const loadCloudPrefs = useCallback(async () => {
    const isTrusted = () => !!userId && lookTrusted(userId);
    if (!userId) {
      setSavedPrefs(read());
      return;
    }

    const seqAtStart = seqRef.current;
    const firstLoad = displayLoadedFor.current !== userId;
    displayLoadedFor.current = userId;
    // Fonts / card styles live in a second store — fetch them together so the first screen has everything.
    const [{ data, error }] = await Promise.all([selectRow(userId), firstLoad ? loadCloudDisplayPrefs().catch(() => undefined) : Promise.resolve()]);
    // Right after signing in the first read can fail (token not attached yet, network hiccup). Retry quietly while the
    // loading screen is still up, instead of releasing the app with the default look and swapping colours in later.
    if (error && retriesRef.current < 3 && !isTrusted()) {
      retriesRef.current += 1;
      window.setTimeout(() => void loadRef.current(), 700 * retriesRef.current);
      return;
    }
    retriesRef.current = 0;
    setLoadedFor(userId);
    if (!error) {
      // edits another account left unsent on this device are not this account's to receive
      const owner = lookOwner();
      if (owner && owner !== userId) setUnsynced(false);
      markLookOwner(userId);
    }

    if (error) {
      console.error("theme preferences load failed", error);
      setSaveState("error");
      setSaveError("Could not load saved theme.");
      setSavedPrefs(prefsRef.current);
      return;
    }

    // Local edits that have not reached the cloud always win over a cloud read.
    // Without this, minimizing/restoring the browser reloaded the OLD cloud colors
    // over what the user had just picked.
    if (userEditedRef.current || savingRef.current) return;
    // Anything saved/edited after this read started (or very recently) is newer than what we just fetched.
    if (seqRef.current !== seqAtStart) return;
    if (Date.now() - lastLocalChangeRef.current < 60_000) return;
    if (isUnsynced()) {
      void savePrefsRef.current();
      return;
    }

    if (data) {
      const next = { ...prefsFromRow(data as unknown as Parameters<typeof prefsFromRow>[0]), perfMode: prefsRef.current.perfMode };
      if (typeof (data as unknown as { glow_intensity?: number | null }).glow_intensity !== "number") next.glowIntensity = prefsRef.current.glowIntensity;
      setState(next);
      cacheLook(next);
      setSavedPrefs(next);
      setSaveState("saved");
      setSaveError(null);
    } else {
      // This account has never picked a look, so it wears Realm Classic, not whatever this device was last dressed in.
      // (An empty answer only counts once the request really went out as this account.)
      const { data: auth } = await supabase.auth.getSession();
      if (auth.session?.user.id !== userId || seqRef.current !== seqAtStart) return;
      const next = { ...DEFAULTS, perfMode: prefsRef.current.perfMode };
      setState(next);
      cacheLook(next);
      setSavedPrefs(next);
      setSaveState("idle");
      setSaveError(null);
    }
  }, [userId]);

  useEffect(() => {
    loadRef.current = loadCloudPrefs;
    retriesRef.current = 0;
    void loadCloudPrefs();
  }, [loadCloudPrefs]);

  useEffect(() => {
    if (!userId) return;
    const onFocus = () => {
      if (document.visibilityState === "visible") void loadCloudPrefs();
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, [loadCloudPrefs, userId]);

  // Live sync between devices: push from realtime when available, plus a gentle poll as a safety net.
  useEffect(() => {
    if (!userId) return;
    let channel: ReturnType<typeof supabase.channel> | null = null;
    try {
      channel = supabase
        .channel(`ts-theme-${userId}-${Math.random().toString(36).slice(2, 8)}`)
        .on("postgres_changes", { event: "*", schema: "public", table: "theme_preferences", filter: `user_id=eq.${userId}` }, () => {
          void loadCloudPrefs();
        })
        .subscribe();
    } catch {
      /* realtime unavailable — polling still works */
    }
    const poll = window.setInterval(() => {
      if (document.visibilityState === "visible") void loadCloudPrefs();
    }, 180_000);
    return () => {
      window.clearInterval(poll);
      try {
        if (channel) void supabase.removeChannel(channel);
      } catch {
        /* ignore */
      }
    };
  }, [loadCloudPrefs, userId]);

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) setState(read());
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const hasPendingChanges = useMemo(
    () => JSON.stringify(prefs) !== JSON.stringify(savedPrefs ?? DEFAULTS),
    [prefs, savedPrefs],
  );

  const savePrefs = useCallback(async () => {
    if (savingRef.current) {
      resaveRef.current = true;
      return true;
    }
    const next = normalizePrefs(prefsRef.current);
    userEditedRef.current = false;
    seqRef.current += 1;
    lastLocalChangeRef.current = Date.now();
    savingRef.current = true;
    setIsSaving(true);
    setSaveState("idle");
    setSaveError(null);
    try {
      if (typeof window !== "undefined") {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      }
      setUnsynced(true);
      if (userId) {
        const { error } = await upsertRow(userId, next);
        if (error) throw error;
      }
      // Only mark clean if nothing newer was picked while this save was in flight.
      if (!userEditedRef.current && !resaveRef.current) setUnsynced(false);
      // Keep whatever the user picked while this save was in flight.
      setState((cur) => (userEditedRef.current ? cur : next));
      setSavedPrefs(next);
      setSaveState("saved");
      return true;
    } catch (error) {
      console.error("theme preferences save failed", error);
      setSaveState("error");
      setSaveError("Theme save failed. Try again.");
      return false;
    } finally {
      savingRef.current = false;
      setIsSaving(false);
      if (resaveRef.current) {
        resaveRef.current = false;
        void savePrefsRef.current();
      }
    }
  }, [userId]);

  useEffect(() => {
    savePrefsRef.current = savePrefs;
  }, [savePrefs]);

  const setPrefs = useCallback((p: Partial<ThemePrefs>) => {
    userEditedRef.current = true;
    seqRef.current += 1;
    lastLocalChangeRef.current = Date.now();
    setSaveState("idle");
    setSaveError(null);
    setState((s) => normalizePrefs({ ...s, ...p }));
  }, []);

  const resetToDefaults = useCallback(async () => {
    const next = normalizePrefs({ ...DEFAULTS, perfMode: prefsRef.current.perfMode });
    userEditedRef.current = false;
    seqRef.current += 1;
    lastLocalChangeRef.current = Date.now();
    savingRef.current = true;
    setIsSaving(true);
    setSaveState("idle");
    setSaveError(null);
    try {
      if (typeof window !== "undefined") {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      }
      setUnsynced(true);
      if (userId) {
        const { error } = await upsertRow(userId, next);
        if (error) throw error;
      }
      setUnsynced(false);
      setState(next);
      setSavedPrefs(next);
      setSaveState("saved");
    } catch (error) {
      console.error("theme preferences reset failed", error);
      setSaveState("error");
      setSaveError("Reset failed. Try again.");
    } finally {
      savingRef.current = false;
      setIsSaving(false);
    }
  }, [userId]);

  // Auto-save: colors persist on their own a moment after the last change, and
  // immediately when the tab is hidden/minimized. The "Save Appearance" button
  // still works, but forgetting it no longer loses the edit.
  useEffect(() => {
    if (!userEditedRef.current) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
    } catch {
      /* storage unavailable */
    }
    setUnsynced(true);
    const t = window.setTimeout(() => {
      void savePrefsRef.current();
    }, 800);
    return () => window.clearTimeout(t);
  }, [prefs]);

  useEffect(() => {
    const flush = () => {
      if (document.visibilityState === "hidden" && userEditedRef.current) void savePrefsRef.current();
    };
    document.addEventListener("visibilitychange", flush);
    window.addEventListener("pagehide", flush);
    return () => {
      document.removeEventListener("visibilitychange", flush);
      window.removeEventListener("pagehide", flush);
    };
  }, []);

  return (
    <ThemeCtx.Provider value={{ prefs, setPrefs, savePrefs, resetToDefaults, hasPendingChanges, isSaving, saveState, saveError, cloudReady }}>
      {children}
    </ThemeCtx.Provider>
  );
}

export function useThemePreferences() {
  const ctx = useContext(ThemeCtx);
  if (!ctx) throw new Error("useThemePreferences must be used inside ThemePreferencesProvider");
  return ctx;
}

/** Current glow multiplier 0–1 (0 when neon glow is off). For SVG filters that CSS vars can't reach. */
export function useGlowK(): number {
  const { prefs } = useThemePreferences();
  return prefs.neonGlow ? prefs.glowIntensity / 100 : 0;
}
