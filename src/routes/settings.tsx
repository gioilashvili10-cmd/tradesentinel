import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Camera, Loader2, Save, Trash2, Upload, User as UserIcon } from "lucide-react";
import { toast } from "@/lib/island-toast";
import { supabase } from "@/integrations/supabase/client";
import { getSession, onAuthChange, saveAvatarPath, saveDisplayName, type Session } from "@/lib/auth";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { BillingSection } from "@/components/settings/BillingSection";
import { AppearanceWindow } from "@/components/settings/AppearanceStudio";
import { ArchivesSection } from "@/components/settings/ArchivesSection";
import { ProGate } from "@/components/ProGate";
import { useLang, LANGS } from "@/lib/i18n";
import { DesktopAppCard } from "@/components/settings/DesktopAppCard";

export const Route = createFileRoute("/settings")({
  validateSearch: (s: Record<string, unknown>) => {
    const v = s.tab as string;
    return {
      tab: v === "billing" || v === "appearance" || v === "archives" ? v : "profile",
    };
  },

  head: () => ({
    meta: [
      { title: "Settings — Realm" },
      {
        name: "description",
        content:
          "Manage your Realm profile, appearance theme, and billing plan from one place.",
      },
      { property: "og:title", content: "Settings — Realm" },
      {
        property: "og:description",
        content: "Manage your profile, theme, and subscription in Realm.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: SettingsPage,
});


const SIGNED_URL_TTL = 60 * 60 * 24 * 365;

function initials(name?: string, email?: string) {
  const src = (name || email || "T").trim();
  return (
    src
      .split(/[\s@._-]+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((s) => s[0]?.toUpperCase())
      .join("") || "U"
  );
}

async function signedUrlFor(path: string): Promise<string | null> {
  const { data, error } = await supabase.storage
    .from("avatars")
    .createSignedUrl(path, SIGNED_URL_TTL);
  if (error) return null;
  return data?.signedUrl ?? null;
}

function SettingsPage() {
  const { t, lang, setLang } = useLang();
  const navigate = useNavigate();
  const { tab } = Route.useSearch();
  const [session, setSession] = useState<Session | null>(getSession());
  const [displayUrl, setDisplayUrl] = useState<string | null>(null);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [username, setUsername] = useState(session?.fullName ?? "");
  const [nameBusy, setNameBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const off = onAuthChange(() => {
      const s = getSession();
      setSession(s);
      setUsername((prev) => (prev.trim() ? prev : s?.fullName ?? ""));
    });
    return off;
  }, []);

  useEffect(() => {
    if (!session) {
      navigate({ to: "/auth", replace: true });
    }
  }, [session, navigate]);

  useEffect(() => {
    let alive = true;
    const stored = session?.avatarUrl ?? null;
    if (!stored) { setDisplayUrl(null); return; }
    if (/^https?:\/\//i.test(stored)) { setDisplayUrl(stored); return; }
    void signedUrlFor(stored).then((u) => { if (alive) setDisplayUrl(u); });
    return () => { alive = false; };
  }, [session?.avatarUrl, session?.userId]);

  if (!session) return null;

  const trimmed = username.trim();
  const validName = trimmed.length >= 2 && trimmed.length <= 40;
  const dirty = trimmed !== (session.fullName ?? "").trim();

  async function handleFile(file: File) {
    if (!file.type.startsWith("image/")) { toast.error("Please choose an image file."); return; }
    if (file.size > 4 * 1024 * 1024) { toast.error("Image must be under 4 MB."); return; }
    setAvatarBusy(true);
    try {
      const ext = (file.name.split(".").pop() || "png").toLowerCase().replace(/[^a-z0-9]/g, "") || "png";
      const path = `${session!.userId}/avatar.${ext}`;
      const { error: upErr } = await supabase.storage
        .from("avatars")
        .upload(path, file, { upsert: true, contentType: file.type, cacheControl: "3600" });
      if (upErr) throw upErr;
      await saveAvatarPath(session!.userId, path);
      const fresh = await signedUrlFor(path);
      setDisplayUrl(fresh);
      toast.success("Profile photo updated.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Upload failed.");
    } finally {
      setAvatarBusy(false);
    }
  }

  async function handleRemove() {
    setAvatarBusy(true);
    try {
      const stored = session!.avatarUrl ?? "";
      if (stored && !/^https?:\/\//i.test(stored)) {
        await supabase.storage.from("avatars").remove([stored]);
      }
      await saveAvatarPath(session!.userId, null);
      setDisplayUrl(null);
      toast.success("Profile photo removed.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not remove.");
    } finally {
      setAvatarBusy(false);
    }
  }

  async function handleSaveUsername() {
    if (!validName) { toast.error("Username must be 2–40 characters."); return; }
    if (!dirty) return;
    setNameBusy(true);
    try {
      await saveDisplayName(session!.userId, session!.email, trimmed);
      toast.success(t("Username saved."));
    } catch (e) {
      toast.error(e instanceof Error ? t(e.message) : "Could not save username.");
    } finally {
      setNameBusy(false);
    }
  }


  return (
    <div className="mx-auto w-full max-w-[92.5rem] px-4 py-8 sm:px-6 lg:px-10 lg:py-12">
      <div className="mb-8">
        <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">{t("Settings")}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {t("Manage your profile and subscription. Changes sync everywhere instantly.")}
        </p>
      </div>

      <Tabs
        defaultValue={tab}
        onValueChange={(v) =>
          navigate({
            to: "/settings",
            search: { tab: v as "profile" | "billing" | "appearance" | "archives" },
            replace: true,
          })
        }
        className="w-full"
      >
        <TabsList className="mb-8 flex h-auto w-full items-end justify-start gap-8 rounded-none border-b border-white/[0.08] bg-transparent p-0">
          {(["profile", "appearance", "archives", "billing"] as const).map((v) => (
            <TabsTrigger
              key={v}
              value={v}
              className="ap-tab relative -mb-px h-11 px-0.5 text-[0.84375rem] font-medium capitalize tracking-tight"
            >
              {t(v)}
            </TabsTrigger>
          ))}
        </TabsList>



        <TabsContent value="profile" className="mt-0 max-w-3xl">

      {/* Profile card */}
      <section className="rounded-2xl border border-border/60 bg-card/60 p-6 shadow-[0_0_0_1px_rgba(255,255,255,0.02)] backdrop-blur">
        <div className="mb-5 flex items-center gap-2">
          <UserIcon className="h-4 w-4 text-primary" />
          <h2 className="text-sm font-semibold uppercase tracking-widest text-muted-foreground">
            {t("Profile")}
          </h2>
        </div>

        {/* Avatar row */}
        <div className="flex flex-col items-start gap-5 border-b border-border/50 pb-6 sm:flex-row sm:items-center">
          <div className="relative">
            <Avatar className="h-20 w-20 ring-2 ring-primary/30">
              {displayUrl && <AvatarImage src={displayUrl} alt={session.fullName} />}
              <AvatarFallback className="bg-primary/10 text-xl font-bold tracking-tight text-primary">
                {initials(session.fullName, session.email)}
              </AvatarFallback>
            </Avatar>
            {avatarBusy && (
              <span className="absolute inset-0 flex items-center justify-center rounded-full bg-background/70">
                <Loader2 className="h-5 w-5 animate-spin text-primary" />
              </span>
            )}
          </div>

          <div className="flex-1">
            <div className="text-sm font-semibold text-foreground">{t("Profile photo")}</div>
            <div className="mt-0.5 text-xs text-muted-foreground">
              {t("PNG, JPG, WEBP or GIF. Max 4 MB.")}
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <input
                ref={fileRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleFile(f);
                  e.target.value = "";
                }}
              />
              <Button
                type="button"
                size="sm"
                onClick={() => fileRef.current?.click()}
                disabled={avatarBusy}
                className="gap-2"
              >
                {session.avatarUrl ? <Upload className="h-4 w-4" /> : <Camera className="h-4 w-4" />}
                {session.avatarUrl ? t("Replace photo") : t("Upload photo")}
              </Button>
              {session.avatarUrl && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => void handleRemove()}
                  disabled={avatarBusy}
                  className="gap-2 text-destructive hover:text-destructive"
                >
                  <Trash2 className="h-4 w-4" />
                  {t("Remove photo")}
                </Button>
              )}
            </div>
          </div>
        </div>

        {/* Username row */}
        <div className="pt-6">
          <Label htmlFor="username" className="text-sm font-semibold text-foreground">
            {t("Username")}
          </Label>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {t("Shown in the sidebar, header, and shared trade cards.")}
          </p>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-start">
            <div className="flex-1">
              <Input
                id="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder={t("Your display name")}
                maxLength={40}
                autoComplete="off"
                className="bg-background/70"
              />
              {!validName && trimmed.length > 0 && (
                <p className="mt-1.5 text-xs text-destructive">
                  Must be between 2 and 40 characters.
                </p>
              )}
              {trimmed.length === 0 && (
                <p className="mt-1.5 text-xs text-destructive">Username cannot be empty.</p>
              )}
            </div>
            <Button
              type="button"
              onClick={() => void handleSaveUsername()}
              disabled={!validName || !dirty || nameBusy}
              className="gap-2 sm:min-w-[9.375rem]"
            >
              {nameBusy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Save className="h-4 w-4" />
              )}
              {nameBusy ? t("Saving…") : t("Save username")}
            </Button>
          </div>
        </div>

        {/* Email (read-only) */}
        <div className="mt-6 border-t border-border/50 pt-6">
          <Label className="text-sm font-semibold text-foreground">{t("Email")}</Label>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {t("Your sign-in email. Contact support to change.")}
          </p>
          <Input value={session.email} readOnly className="mt-3 bg-background/40 text-muted-foreground" />
        </div>
      </section>
      <section className="mt-6 rounded-2xl border border-border/60 bg-card/60 p-6 backdrop-blur">
        <h2 className="text-sm font-semibold uppercase tracking-widest text-muted-foreground">{t("Language")}</h2>
        <p className="mt-2 text-xs text-muted-foreground">{t("Choose the language of the interface. Some parts are still being translated and stay in English for now.")}</p>
        <div className="mt-4 grid grid-cols-3 gap-2" role="radiogroup" aria-label={t("Language")}>
          {LANGS.map((l) => (
            <button
              key={l.id}
              type="button"
              role="radio"
              aria-checked={lang === l.id}
              onClick={() => setLang(l.id)}
              className={`rounded-xl border px-3 py-3 text-sm font-medium transition-all active:scale-[0.97] ${lang === l.id ? "border-primary/50 bg-primary/10 text-foreground" : "border-border/60 text-muted-foreground hover:border-foreground/25 hover:text-foreground"}`}
            >
              {l.native}
            </button>
          ))}
        </div>
      </section>
      <section className="mt-6 rounded-2xl border border-border/60 bg-card/60 p-6 backdrop-blur">
        <h2 className="text-sm font-semibold uppercase tracking-widest text-muted-foreground">{t("Onboarding")}</h2>
        <p className="mt-2 text-xs text-muted-foreground">{t("Go through the setup questions again and update your answers.")}</p>
        <Button asChild variant="outline" size="sm" className="mt-4">
          <Link to="/onboarding" search={{ restart: true }}>{t("Restart onboarding")}</Link>
        </Button>
      </section>
          <div className="mt-6"><DesktopAppCard /></div>
        </TabsContent>

        <TabsContent value="appearance" className="mt-0">
          <ProGate title="Appearance studio" blurb="Colours, backgrounds, fonts, card styles and saved looks. Included in Pro.">
            <div className="aps aps-page"><AppearanceWindow /></div>
          </ProGate>
        </TabsContent>

        <TabsContent value="archives" className="mt-0 max-w-3xl">
          <ArchivesSection />
        </TabsContent>

        <TabsContent value="billing" className="mt-0 max-w-3xl">
          <BillingSection />
        </TabsContent>
      </Tabs>

    </div>
  );
}
