import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

export type ThemePrefs = {
  uiAccent: string; // hex
  metricAccent: string; // hex
  negColor: string; // hex — losses / negative values
  textColor: string; // hex — global foreground text
  bgColor: string; // hex — page background
  neonGlow: boolean;
  showGrid: boolean;
};

const DEFAULTS: ThemePrefs = {
  uiAccent: "#7ff2ff",
  metricAccent: "#7ff2ff",
  negColor: "#ff4d6d",
  textColor: "#f5f7fa",
  bgColor: "#08090b",
  neonGlow: true,
  showGrid: true,
};
const STORAGE_KEY = "ts:theme-prefs:v5";



function read(): ThemePrefs {
  if (typeof window === "undefined") return DEFAULTS;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULTS;
    return { ...DEFAULTS, ...(JSON.parse(raw) as Partial<ThemePrefs>) };
  } catch {
    return DEFAULTS;
  }
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex.trim());
  if (!m) return { r: 0, g: 0, b: 0 };
  return { r: parseInt(m[1], 16), g: parseInt(m[2], 16), b: parseInt(m[3], 16) };
}

function mix(hex: string, withHex: string, pct: number): string {
  const a = hexToRgb(hex);
  const b = hexToRgb(withHex);
  const r = Math.round(a.r + (b.r - a.r) * pct);
  const g = Math.round(a.g + (b.g - a.g) * pct);
  const bl = Math.round(a.b + (b.b - a.b) * pct);
  return `rgb(${r}, ${g}, ${bl})`;
}

function apply(prefs: ThemePrefs) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;

  root.classList.toggle("no-glow", !prefs.neonGlow);
  root.classList.toggle("no-grid", !prefs.showGrid);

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
  root.style.setProperty("--theme-metric-rgb", mcRgb);

  const neg = hexToRgb(prefs.negColor);
  const negRgb = `${neg.r}, ${neg.g}, ${neg.b}`;
  root.style.setProperty("--theme-neg-accent", prefs.negColor);
  root.style.setProperty("--theme-neg-rgb", negRgb);
  root.style.setProperty("--destructive", prefs.negColor);


  // Background — derive sidebar/card by mixing toward white for subtle depth
  root.style.setProperty("--background", prefs.bgColor);
  root.style.setProperty("--sidebar", mix(prefs.bgColor, "#ffffff", 0.03));
  root.style.setProperty("--card", mix(prefs.bgColor, "#ffffff", 0.06));
  root.style.setProperty("--popover", mix(prefs.bgColor, "#ffffff", 0.05));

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


type Ctx = { prefs: ThemePrefs; setPrefs: (p: Partial<ThemePrefs>) => void };
const ThemeCtx = createContext<Ctx | null>(null);

export function ThemePreferencesProvider({ children }: { children: ReactNode }) {
  const [prefs, setState] = useState<ThemePrefs>(() => read());

  useEffect(() => {
    apply(prefs);
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
    } catch {
      /* ignore */
    }
  }, [prefs]);

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) setState(read());
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  return (
    <ThemeCtx.Provider value={{ prefs, setPrefs: (p) => setState((s) => ({ ...s, ...p })) }}>
      {children}
    </ThemeCtx.Provider>
  );
}

export function useThemePreferences() {
  const ctx = useContext(ThemeCtx);
  if (!ctx) throw new Error("useThemePreferences must be used inside ThemePreferencesProvider");
  return ctx;
}
