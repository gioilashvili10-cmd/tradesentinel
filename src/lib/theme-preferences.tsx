import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

export type AccentColor = "emerald" | "sapphire" | "amethyst";
export type CanvasStyle = "matrix" | "obsidian";

export type ThemePrefs = {
  accent: AccentColor;
  canvas: CanvasStyle;
  neonGlow: boolean;
};

const DEFAULTS: ThemePrefs = { accent: "emerald", canvas: "matrix", neonGlow: true };
const STORAGE_KEY = "ts:theme-prefs:v1";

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

function apply(prefs: ThemePrefs) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.classList.remove("theme-emerald", "theme-sapphire", "theme-amethyst");
  root.classList.add(`theme-${prefs.accent}`);
  root.classList.remove("canvas-matrix", "canvas-obsidian");
  root.classList.add(`canvas-${prefs.canvas}`);
  root.classList.toggle("no-glow", !prefs.neonGlow);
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

  // Cross-tab sync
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
