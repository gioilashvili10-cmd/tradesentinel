import { useCallback, useEffect, useState } from "react";
import { BookmarkPlus, Check, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useThemePreferences, type ThemePrefs } from "@/lib/theme-preferences";
import { nsGet, nsSet } from "@/lib/storage";
import { supabase } from "@/integrations/supabase/client";

type Preset = { id: string; name: string; prefs: ThemePrefs };
const KEY = "ts:theme-presets:v1";

function loadLocal(): Preset[] {
  try {
    const raw = nsGet(KEY);
    return raw ? (JSON.parse(raw) as Preset[]) : [];
  } catch {
    return [];
  }
}

function persistLocal(next: Preset[]) {
  nsSet(KEY, JSON.stringify(next));
}

export function SavedThemes() {
  const { prefs, setPrefs } = useThemePreferences();
  const [presets, setPresets] = useState<Preset[]>([]);
  const [name, setName] = useState("");
  const [userId, setUserId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async (uid: string | null) => {
    if (!uid) {
      setPresets(loadLocal());
      return;
    }
    const { data, error } = await supabase
      .from("theme_presets")
      .select("id, name, prefs")
      .eq("user_id", uid)
      .order("created_at", { ascending: false });
    if (error) {
      console.error("theme presets load failed", error);
      setPresets(loadLocal());
      return;
    }
    const cloud = (data ?? []).map((r) => ({ id: r.id, name: r.name, prefs: r.prefs as ThemePrefs }));
    setPresets(cloud);
    persistLocal(cloud);
  }, []);

  useEffect(() => {
    let alive = true;
    supabase.auth.getUser().then(({ data }) => {
      if (!alive) return;
      const uid = data.user?.id ?? null;
      setUserId(uid);
      void refresh(uid);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, session) => {
      const uid = session?.user?.id ?? null;
      setUserId(uid);
      void refresh(uid);
    });
    return () => {
      alive = false;
      sub.subscription.unsubscribe();
    };
  }, [refresh]);

  const save = async () => {
    const n = name.trim();
    if (!n) return toast.error("Give your theme a name.");
    setBusy(true);
    try {
      const { perfMode: _p, ...rest } = prefs;
      if (userId) {
        const { data, error } = await supabase
          .from("theme_presets")
          .insert({ user_id: userId, name: n.slice(0, 30), prefs: rest })
          .select("id, name, prefs")
          .single();
        if (error) throw error;
        const next = [{ id: data.id, name: data.name, prefs: data.prefs as ThemePrefs }, ...presets].slice(0, 20);
        setPresets(next);
        persistLocal(next);
      } else {
        const next = [{ id: `${Date.now()}`, name: n.slice(0, 30), prefs: { ...prefs, ...rest } }, ...presets].slice(0, 20);
        setPresets(next);
        persistLocal(next);
      }
      setName("");
      toast.success(`Theme "${n}" saved.`);
    } catch (e) {
      console.error("theme preset save failed", e);
      toast.error("Could not save theme. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const remove = async (p: Preset) => {
    setBusy(true);
    try {
      if (userId) {
        const { error } = await supabase.from("theme_presets").delete().eq("id", p.id);
        if (error) throw error;
      }
      const next = presets.filter((x) => x.id !== p.id);
      setPresets(next);
      persistLocal(next);
      toast.success(`"${p.name}" deleted.`);
    } catch (e) {
      console.error("theme preset delete failed", e);
      toast.error("Could not delete theme. Try again.");
    } finally {
      setBusy(false);
    }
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
          onKeyDown={(e) => e.key === "Enter" && !busy && void save()}
          placeholder="Theme name"
          maxLength={30}
          className="min-h-11 flex-1 rounded-xl border border-border/60 bg-background/60 px-3 text-sm text-foreground outline-none focus:border-primary"
        />
        <button
          type="button"
          onClick={() => void save()}
          disabled={busy}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-primary/50 bg-primary/15 px-4 text-sm font-semibold text-foreground transition-all hover:bg-primary/25 disabled:opacity-50"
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
              <button type="button" onClick={() => void remove(p)} disabled={busy} aria-label={`Delete ${p.name}`} className="rounded-lg p-1.5 text-destructive hover:bg-destructive/15 disabled:opacity-50">
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
