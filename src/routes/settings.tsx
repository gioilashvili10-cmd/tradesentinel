import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Camera, Loader2, Save, Trash2, Upload, User as UserIcon } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { getSession, onAuthChange, type Session } from "@/lib/auth";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { BillingSection } from "@/components/settings/BillingSection";
import { AppearanceSection } from "@/components/settings/AppearanceSection";
import { ArchivesSection } from "@/components/settings/ArchivesSection";
import { ProGate } from "@/components/ProGate";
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
      { title: "Settings — Velocity" },
      {
        name: "description",
        content:
          "Manage your Velocity profile, appearance theme, and billing plan from one place.",
      },
      { property: "og:title", content: "Settings — Velocity" },
      {
        property: "og:description",
        content: "Manage your profile, theme, and subscription in Velocity.",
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
      const { error: metaErr } = await supabase.auth.updateUser({ data: { avatar_url: path } });
      if (metaErr) throw metaErr;
      await supabase.from("profiles").update({ avatar_url: path }).eq("id", session!.userId);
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
      await supabase.auth.updateUser({ data: { avatar_url: null } });
      await supabase.from("profiles").update({ avatar_url: null }).eq("id", session!.userId);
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
      const { error: metaErr } = await supabase.auth.updateUser({ data: { full_name: trimmed } });
      if (metaErr) throw metaErr;
      const { error: profErr } = await supabase
        .from("profiles")
        .upsert(
          { id: session!.userId, username: trimmed, full_name: trimmed, email: session!.email },
          { onConflict: "id" },
        );
      if (profErr) throw profErr;
      toast.success("Username saved.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save username.");
    } finally {
      setNameBusy(false);
    }
  }


  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6 lg:py-12">
      <div className="mb-8">
        <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">Settings</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Manage your profile and subscription. Changes sync everywhere instantly.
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
        <TabsList className="mb-6 grid w-full grid-cols-4 gap-1 bg-white/[0.03] p-1">
          <TabsTrigger value="profile">Profile</TabsTrigger>
          <TabsTrigger value="appearance">Appearance</TabsTrigger>
          <TabsTrigger value="archives">Archives</TabsTrigger>
          <TabsTrigger value="billing">Billing</TabsTrigger>
        </TabsList>



        <TabsContent value="profile" className="mt-0">

      {/* Profile card */}
      <section className="rounded-2xl border border-border/60 bg-card/60 p-6 shadow-[0_0_0_1px_rgba(255,255,255,0.02)] backdrop-blur">
        <div className="mb-5 flex items-center gap-2">
          <UserIcon className="h-4 w-4 text-primary" />
          <h2 className="text-sm font-semibold uppercase tracking-widest text-muted-foreground">
            Profile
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
            <div className="text-sm font-semibold text-foreground">Profile photo</div>
            <div className="mt-0.5 text-xs text-muted-foreground">
              PNG, JPG, WEBP or GIF. Max 4 MB.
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
                {session.avatarUrl ? "Replace photo" : "Upload photo"}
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
                  Remove photo
                </Button>
              )}
            </div>
          </div>
        </div>

        {/* Username row */}
        <div className="pt-6">
          <Label htmlFor="username" className="text-sm font-semibold text-foreground">
            Username
          </Label>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Shown in the sidebar, header, and shared trade cards.
          </p>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-start">
            <div className="flex-1">
              <Input
                id="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Your display name"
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
              className="gap-2 sm:min-w-[150px]"
            >
              {nameBusy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Save className="h-4 w-4" />
              )}
              {nameBusy ? "Saving…" : "Save username"}
            </Button>
          </div>
        </div>

        {/* Email (read-only) */}
        <div className="mt-6 border-t border-border/50 pt-6">
          <Label className="text-sm font-semibold text-foreground">Email</Label>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Your sign-in email. Contact support to change.
          </p>
          <Input value={session.email} readOnly className="mt-3 bg-background/40 text-muted-foreground" />
        </div>
      </section>
          <div className="mt-6"><DesktopAppCard /></div>
        </TabsContent>

        <TabsContent value="appearance" className="mt-0">
          <ProGate title="Appearance studio" blurb="Colours, backgrounds, fonts, card styles and saved looks. Included in Pro and in your 7-day trial.">
            <AppearanceSection />
          </ProGate>
        </TabsContent>

        <TabsContent value="archives" className="mt-0">
          <ArchivesSection />
        </TabsContent>

        <TabsContent value="billing" className="mt-0">
          <BillingSection />
        </TabsContent>
      </Tabs>

    </div>
  );
}
