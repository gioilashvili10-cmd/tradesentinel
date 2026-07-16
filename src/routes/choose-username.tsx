import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { Activity, AtSign, Check } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { getSession } from "@/lib/auth";
import { toast } from "sonner";

export const Route = createFileRoute("/choose-username")({
  head: () => ({
    meta: [
      { title: "Choose Username — Trade Sentinel" },
      { name: "description", content: "Pick a username for your trading journal." },
    ],
  }),
  component: ChooseUsernamePage,
});

const USERNAME_RE = /^[a-zA-Z0-9_]{3,20}$/;

function ChooseUsernamePage() {
  const navigate = useNavigate();
  const [username, setUsername] = useState("");
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [available, setAvailable] = useState<null | boolean>(null);
  const [checking, setChecking] = useState(false);

  const session = getSession();

  useEffect(() => {
    if (!session) {
      navigate({ to: "/auth" });
    }
  }, [session, navigate]);

  // Live availability check (debounced)
  useEffect(() => {
    setAvailable(null);
    if (!USERNAME_RE.test(username)) return;
    setChecking(true);
    const t = setTimeout(async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id")
        .ilike("username", username)
        .maybeSingle();
      setChecking(false);
      if (error) return;
      setAvailable(!data || data.id === session?.userId);
    }, 350);
    return () => clearTimeout(t);
  }, [username, session?.userId]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    const clean = username.trim();
    if (!USERNAME_RE.test(clean)) {
      setErrorMsg("3–20 characters. Letters, numbers, and underscores only.");
      return;
    }
    if (available === false) {
      setErrorMsg("That username is already taken.");
      return;
    }
    if (!session) return;
    setBusy(true);
    try {
      const { error } = await supabase
        .from("profiles")
        .upsert(
          {
            id: session.userId,
            username: clean,
            email: session.email ?? null,
            full_name: session.fullName || clean,
            avatar_url: session.avatarUrl ?? null,
          },
          { onConflict: "id" },
        );
      if (error) {
        console.error("Failed to save username:", error);
        const msg = error.message.toLowerCase();
        if (msg.includes("duplicate") || msg.includes("unique")) {
          throw new Error("That username is already taken.");
        }
        throw new Error(error.message || "Database error. Please try again.");
      }
      toast.success(`Welcome, @${clean}`);
      window.dispatchEvent(new CustomEvent("username:updated"));
      navigate({ to: "/dashboard", replace: true });
    } catch (err) {
      const message = (err as Error).message;
      console.error("Failed to save username:", err);
      toast.error(message);
      setErrorMsg(message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#0a0a0c] px-4 py-10">
      <div
        className="pointer-events-none absolute inset-0 opacity-60"
        style={{ background: "radial-gradient(ellipse 600px 400px at 50% 0%, rgba(0,255,102,0.12), transparent 70%)" }}
      />
      <Card className="animate-auth-in relative w-full max-w-md border-primary/20 bg-[#0d0f0e]/90 p-8 backdrop-blur shadow-[0_0_60px_rgba(0,255,102,0.08)]">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-[14px] border border-primary/40 bg-primary/10 text-primary shadow-[0_0_24px_rgba(0,255,102,0.4)]">
            <Activity className="h-6 w-6" />
          </div>
          <div>
            <div className="text-xl font-bold tracking-tight text-foreground">One last step</div>
            <div
              className="text-[10px] font-bold uppercase tracking-widest text-primary"
              style={{ textShadow: "0 0 10px rgba(0,255,102,0.5)" }}
            >
              ✦ Choose your username
            </div>
          </div>
        </div>

        <p className="mb-5 text-sm text-muted-foreground">
          This is how you'll appear across Trade Sentinel. You can change it later in settings.
        </p>

        {errorMsg && (
          <div
            role="alert"
            className="mb-4 rounded-md border border-red-500/50 bg-red-500/10 px-3 py-2 text-sm text-red-300 shadow-[0_0_18px_rgba(239,68,68,0.18)]"
          >
            {errorMsg}
          </div>
        )}

        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-1.5">
            <Label className="flex items-center gap-1.5 text-[11px] uppercase tracking-widest text-muted-foreground">
              <span className="text-primary"><AtSign className="h-4 w-4" /></span>
              Username
            </Label>
            <div className="relative">
              <Input
                value={username}
                onChange={(e) => setUsername(e.target.value.replace(/\s/g, ""))}
                placeholder="yourhandle"
                autoComplete="off"
                autoFocus
                className="border-border/60 bg-background/40 pr-10 focus-visible:border-primary focus-visible:ring-primary/40"
                required
                minLength={3}
                maxLength={20}
              />
              {available === true && (
                <span className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-primary">
                  <Check className="h-4 w-4" />
                </span>
              )}
            </div>
            <div className="min-h-[16px] text-[11px]">
              {checking && <span className="text-muted-foreground">Checking availability…</span>}
              {!checking && available === true && (
                <span className="text-primary">✓ @{username} is available</span>
              )}
              {!checking && available === false && (
                <span className="text-red-400">That username is taken.</span>
              )}
              {!checking && available === null && username.length > 0 && !USERNAME_RE.test(username) && (
                <span className="text-muted-foreground">3–20 chars • letters, numbers, underscores</span>
              )}
            </div>
          </div>

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#07090c] px-4 py-10">
      <div
        className="auth-aura pointer-events-none absolute left-1/2 top-1/2 h-[520px] w-[520px] -translate-x-1/2 -translate-y-1/2 rounded-full blur-3xl"
        style={{ background: "radial-gradient(circle, rgba(0,255,102,0.28), rgba(0,255,102,0.05) 55%, transparent 72%)" }}
      />
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.06]"
        style={{
          backgroundImage:
            "linear-gradient(rgba(0,255,102,0.6) 1px, transparent 1px), linear-gradient(90deg, rgba(0,255,102,0.6) 1px, transparent 1px)",
          backgroundSize: "44px 44px",
          maskImage: "radial-gradient(ellipse 600px 400px at 50% 50%, black, transparent 75%)",
        }}
      />
      <Card className="auth-card animate-slide-in-right relative w-full max-w-md rounded-2xl p-8">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-[14px] border border-primary/40 bg-primary/10 text-primary shadow-[0_0_24px_rgba(0,255,102,0.4)]">
            <Activity className="h-6 w-6" />
          </div>
          <div>
            <div className="text-xl font-bold tracking-tight text-foreground">One last step</div>
            <div
              className="text-[10px] font-bold uppercase tracking-widest text-primary"
              style={{ textShadow: "0 0 10px rgba(0,255,102,0.5)" }}
            >
              ✦ Choose your username
            </div>
          </div>
        </div>

        <p className="mb-5 text-sm text-muted-foreground">
          This is how you'll appear across Trade Sentinel. You can change it later in settings.
        </p>

        {errorMsg && (
          <div
            role="alert"
            className="mb-4 rounded-md border border-red-500/50 bg-red-500/10 px-3 py-2 text-sm text-red-300 shadow-[0_0_18px_rgba(239,68,68,0.18)] animate-slide-in-right"
          >
            {errorMsg}
          </div>
        )}

        <form onSubmit={submit} className="space-y-4">
          <div className="auth-field space-y-1.5">
            <Label className="flex items-center gap-1.5 text-[11px] uppercase tracking-widest text-muted-foreground">
              <span className="auth-field-icon text-primary"><AtSign className="h-4 w-4" /></span>
              Username
            </Label>
            <div className="relative">
              <Input
                value={username}
                onChange={(e) => setUsername(e.target.value.replace(/\s/g, ""))}
                placeholder="yourhandle"
                autoComplete="off"
                autoFocus
                className="auth-input border-border/60 bg-background/40 pr-10"
                required
                minLength={3}
                maxLength={20}
              />
              {available === true && (
                <span className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-primary" style={{ textShadow: "0 0 10px rgba(0,255,102,0.7)" }}>
                  <Check className="h-4 w-4" />
                </span>
              )}
            </div>
            <div className="min-h-[16px] text-[11px]">
              {checking && <span className="text-muted-foreground">Checking availability…</span>}
              {!checking && available === true && (
                <span className="text-primary">✓ @{username} is available</span>
              )}
              {!checking && available === false && (
                <span className="text-red-400">That username is taken.</span>
              )}
              {!checking && available === null && username.length > 0 && !USERNAME_RE.test(username) && (
                <span className="text-muted-foreground">3–20 chars • letters, numbers, underscores</span>
              )}
            </div>
          </div>

          <Button
            type="submit"
            disabled={busy || available === false || !USERNAME_RE.test(username)}
            className="auth-cta mt-2 w-full gap-2"
          >
            {busy && <span className="auth-spinner" />}
            {busy ? "Saving…" : "Continue"}
          </Button>
        </form>
      </Card>
    </div>
  );
}
