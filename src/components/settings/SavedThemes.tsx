import { useCallback, useEffect, useState } from "react";
import { BookmarkPlus, Check, Trash2 } from "lucide-react";
import { PaletteFan } from "@/components/settings/PaletteFan";
import { toast } from "@/lib/island-toast";
import { cn } from "@/lib/utils";
import { useThemePreferences, type ThemePrefs } from "@/lib/theme-preferences";
import { applyDisplayPrefs, getDisplayPrefs, useDisplayPrefs, type DisplayPrefs } from "@/lib/display-prefs";
import { nsGet, nsSet } from "@/lib/storage";
import { supabase } from "@/integrations/supabase/client";
import { localUser } from "@/lib/current-user";

/** A saved theme = the colours/glow plus (newer saves) the whole display look: fonts, card styles, motion, tile styles. */
type PresetPrefs = ThemePrefs & { display?: DisplayPrefs };
type Preset = { id: string; name: string; prefs: PresetPrefs };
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

const TOMB = "ts:theme-presets-deleted:v1";
function tombs(): Set<string> {
  try {
    return new Set(JSON.parse(nsGet(TOMB) || "[]") as string[]);
  } catch {
    return new Set();
  }
}
const setTombs = (t: Set<string>) => nsSet(TOMB, JSON.stringify([...t].slice(-100)));
const newId = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
        const r = (Math.random() * 16) | 0;
        return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
      });

export function SavedThemes() {
  const { prefs, setPrefs } = useThemePreferences();
  const { prefs: look } = useDisplayPrefs();
  const [presets, setPresets] = useState<Preset[]>(() => (typeof window === "undefined" ? [] : loadLocal()));
  const [name, setName] = useState("");
  const [userId, setUserId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  /**
   * The saved list on this device is never thrown away because a cloud read came back short or empty:
   * cloud + local are merged, and anything the cloud is missing is pushed up again.
   */
  const refresh = useCallback(async (uid: string | null) => {
    const local = loadLocal();
    if (!uid) {
      setPresets(local);
      return;
    }
    const { data, error } = await supabase
      .from("theme_presets")
      .select("id, name, prefs, created_at")
      .eq("user_id", uid)
      .order("created_at", { ascending: false });
    if (error) {
      console.error("theme presets load failed", error);
      setPresets(local);
      return;
    }
    const dead = tombs();
    const cloud = (data ?? []).filter((r) => !dead.has(r.id)).map((r) => ({ id: r.id, name: r.name, prefs: r.prefs as unknown as PresetPrefs }));
    const cloudIds = new Set(cloud.map((c) => c.id));
    const missingInCloud = local.filter((l) => !cloudIds.has(l.id) && !dead.has(l.id));
    const merged = [...cloud, ...missingInCloud].slice(0, 20);
    setPresets(merged);
    persistLocal(merged);
    if (missingInCloud.length) {
      const { error: upErr } = await supabase
        .from("theme_presets")
        .upsert(missingInCloud.map((m) => ({ id: m.id, user_id: uid, name: m.name, prefs: m.prefs as never })));
      if (upErr) console.error("theme presets re-sync failed", upErr);
    }
    // finish deletes the server never confirmed
    const stale = (data ?? []).filter((r) => dead.has(r.id)).map((r) => r.id);
    if (stale.length) await supabase.from("theme_presets").delete().in("id", stale);
  }, []);

  useEffect(() => {
    let alive = true;
    void localUser().then((user) => {
      if (!alive) return;
      const uid = user?.id ?? null;
      setUserId(uid);
      void refresh(uid);
    });
    // Only a real sign-in/out changes whose list this is; token refreshes must not reload it.
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (event !== "SIGNED_IN" && event !== "SIGNED_OUT") return;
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
      const { perfMode: _p, ...colors } = prefs;
      const rest = { ...colors, display: getDisplayPrefs() } as PresetPrefs;
      const preset: Preset = { id: newId(), name: n.slice(0, 30), prefs: rest };
      // Local first: the theme is safe on this device no matter what the network does.
      const next = [preset, ...loadLocal()].slice(0, 20);
      persistLocal(next);
      setPresets(next);
      setName("");
      if (userId) {
        const { error } = await supabase.from("theme_presets").insert({ id: preset.id, user_id: userId, name: preset.name, prefs: rest as never });
        if (error) {
          console.error("theme preset cloud save failed", error);
          toast.success(`Theme "${n}" saved on this device.`, { description: "Couldn't sync it to your account yet — it will retry." });
          return;
        }
      }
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
    const t = tombs();
    t.add(p.id);
    setTombs(t);
    const next = presets.filter((x) => x.id !== p.id);
    setPresets(next);
    persistLocal(next);
    try {
      if (userId) {
        const { error } = await supabase.from("theme_presets").delete().eq("id", p.id);
        if (!error) {
          t.delete(p.id);
          setTombs(t);
        } else console.error("theme preset delete failed", error);
      }
      toast.success(`"${p.name}" deleted.`);
    } finally {
      setBusy(false);
    }
  };

  const applyPreset = (p: Preset) => {
    const { perfMode: _p, display, ...rest } = p.prefs as PresetPrefs & { perfMode?: boolean };
    setPrefs(rest);
    if (display) applyDisplayPrefs(display); // older themes only held colours — leave the display look alone for those
    toast.success(`"${p.name}" applied and saved to your account.`, {
      description: display ? "Colours, fonts, card styles and animation." : "Colours only (saved before fonts & styles were included).",
    });
  };

  /** Whether the colours on screen are this theme's. */
  const inUse = (p: Preset) =>
    (["uiAccent", "metricAccent", "negColor", "textColor", "bgColor"] as const).every((k) => prefs[k].toLowerCase() === String(p.prefs[k]).toLowerCase()) &&
    (!p.prefs.display || p.prefs.display.pnlInk === look.pnlInk);

  return (
    <div className="space-y-3">
      <div>
        <div className="text-[0.8125rem] font-medium text-foreground">My themes</div>
        <p className="mt-0.5 text-xs text-muted-foreground">Saves your whole look: colours, glow, number fonts, card styles, tile styles and animation.</p>
      </div>
      <div className="flex gap-2">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && !busy && void save()}
          placeholder="Theme name"
          maxLength={30}
          className="min-h-11 flex-1 rounded-full border border-border/50 bg-transparent px-4 text-sm text-foreground outline-none focus:border-primary"
        />
        <button
          type="button"
          onClick={() => void save()}
          disabled={busy}
          className="inline-flex min-h-11 items-center gap-2 ap-solid rounded-full bg-foreground px-5 text-sm font-semibold transition-opacity hover:opacity-90 disabled:opacity-40"
        >
          <BookmarkPlus className="h-4 w-4" /> Save Theme
        </button>
      </div>
      {presets.length === 0 ? (
        <p className="text-xs text-muted-foreground">No saved themes yet.</p>
      ) : (
        <div className="grid gap-2.5">
          {presets.map((p) => {
            const on = inUse(p);
            return (
              <div key={p.id} className={cn("aps-tile aps-palette aps-mine", on && "is-on")}>
                <div className="aps-palette-name">
                  <span className="min-w-0 flex-1 truncate">{p.name}</span>
                  {on && <i><Check /></i>}
                  <button type="button" onClick={() => void remove(p)} disabled={busy} aria-label={`Delete ${p.name}`} className="aps-mine-del rounded-lg p-1.5 text-destructive hover:bg-destructive/15 disabled:opacity-50">
                    <Trash2 />
                  </button>
                </div>
                <PaletteFan colours={[p.prefs.uiAccent, p.prefs.metricAccent, p.prefs.negColor, p.prefs.bgColor].filter(Boolean)} />
                {/* the whole tile applies the theme; it lies over everything but the delete button */}
                <button type="button" onClick={() => applyPreset(p)} aria-label={`Apply ${p.name}`} aria-pressed={on} className="aps-mine-apply" />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
