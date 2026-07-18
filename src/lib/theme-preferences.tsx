import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

export type CanvasStyle = "matrix" | "obsidian";

export type ThemePrefs = {
  uiAccent: string; // hex, e.g. "#00ff66"
  metricAccent: string; // hex
  canvas: CanvasStyle;
  neonGlow: boolean;
};

const DEFAULTS: ThemePrefs = {
  uiAccent: "#00ff66",
  metricAccent: "#00ff66",
  canvas: "matrix",
  neonGlow: true,
};
const STORAGE_KEY = "ts:theme-prefs:v2";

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
  if (!m) return { r: 0, g: 255, b: 102 };
  return { r: parseInt(m[1], 16), g: parseInt(m[2], 16), b: parseInt(m[3], 16) };
}

function apply(prefs: ThemePrefs) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;

  root.classList.remove("canvas-matrix", "canvas-obsidian");
  root.classList.add(`canvas-${prefs.canvas}`);
  root.classList.toggle("no-glow", !prefs.neonGlow);

  const ui = hexToRgb(prefs.uiAccent);
  const mc = hexToRgb(prefs.metricAccent);
  const uiRgb = `${ui.r}, ${ui.g}, ${ui.b}`;
  const mcRgb = `${mc.r}, ${mc.g}, ${mc.b}`;

  // UI / borders accent — drives --primary, ring, sidebar, borders, chart lines
  root.style.setProperty("--theme-ui-accent", prefs.uiAccent);
  root.style.setProperty("--theme-ui-rgb", uiRgb);
  root.style.setProperty("--accent-rgb", uiRgb); // backward compat for old classes
  root.style.setProperty("--primary", prefs.uiAccent);
  root.style.setProperty("--ring", prefs.uiAccent);
  root.style.setProperty("--sidebar-primary", prefs.uiAccent);
  root.style.setProperty("--sidebar-ring", prefs.uiAccent);
  root.style.setProperty("--border", `rgba(${uiRgb}, 0.18)`);
  root.style.setProperty("--sidebar-border", `rgba(${uiRgb}, 0.18)`);

  // Metrics / typography accent — drives numbers, stats, percentages
  root.style.setProperty("--theme-metric-accent", prefs.metricAccent);
  root.style.setProperty("--theme-metric-rgb", mcRgb);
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
