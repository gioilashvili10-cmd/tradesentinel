import { useEffect, useState } from "react";
import { BookmarkPlus, Check, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useThemePreferences, type ThemePrefs } from "@/lib/theme-preferences";
import { nsGet, nsSet } from "@/lib/storage";

type Preset = { id: string; name: string; prefs: ThemePrefs };
const KEY = "ts:theme-presets:v1";

function load(): Preset[] {
  try {
    const raw = nsGet(KEY);
    return raw ? (JSON.parse(raw) as Preset[]) : [];
  } catch {
    return [];
  }
}

export function SavedThemes() {
  const { prefs, setPrefs } = useThemePreferences();
  const [presets, setPresets] = useState<Preset[]>([]);
  const [name, setName] = useState("");

  useEffect(() => setPresets(load()), []);

  const persist = (next: Preset[]) => {
    setPresets(next);
    nsSet(KEY, JSON.stringify(next));
  };

  const save = () => {
    const n = name.trim();
    if (!n) return toast.error("Give your theme a name.");
    const { perfMode: _p, ...rest } = prefs;
    persist([{ id: `${Date.now()}`, name: n.slice(0, 30), prefs: { ...prefs, ...rest } }, ...presets].slice(0, 20));
    setName("");
    toast.success(`Theme "${n}" saved.`);
  };

  const applyPreset = (p: Preset) => {
    const { perfMode: _p, ...rest } = p.prefs;
    setPrefs(rest);
    toast.success(`"${p.name}" applied — press Save Appearance to keep it.`);
  };

  return (
    <div className="space-y-3 border-t border-border/60 pt-5">
      <div className="text-sm font-semibold text-foreground">My Themes</div>
      <div className="flex gap-2">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && save()}
          placeholder="Theme name"
          maxLength={30}
          className="min-h-11 flex-1 rounded-xl border border-border/60 bg-background/60 px-3 text-sm text-foreground outline-none focus:border-primary"
        />
        <button
          type="button"
          onClick={save}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-primary/50 bg-primary/15 px-4 text-sm font-semibold text-foreground transition-all hover:bg-primary/25"
        >
          <BookmarkPlus className="h-4 w-4" /> Save Theme
        </button>
      </div>
      {presets.length === 0 ? (
        <p className="text-xs text-muted-foreground">No saved themes yet.</p>
      ) : (
        <div className="grid gap-2 sm:grid-cols-2">
          {presets.map((p) => (
            <div key={p.id} className="flex items-center gap-3 rounded-xl border border-border/60 bg-card/50 p-2.5">
              <div className="flex -space-x-1.5">
                {[p.prefs.uiAccent, p.prefs.metricAccent, p.prefs.negColor, p.prefs.bgColor].map((c, i) => (
                  <span key={i} className="h-5 w-5 rounded-full border border-border" style={{ background: c }} />
                ))}
              </div>
              <span className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">{p.name}</span>
              <button type="button" onClick={() => applyPreset(p)} aria-label={`Apply ${p.name}`} className="rounded-lg p-1.5 text-primary hover:bg-primary/15">
                <Check className="h-4 w-4" />
              </button>
              <button type="button" onClick={() => persist(presets.filter((x) => x.id !== p.id))} aria-label={`Delete ${p.name}`} className="rounded-lg p-1.5 text-destructive hover:bg-destructive/15">
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
