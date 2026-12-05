import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { LogoMark } from "@/components/LogoMark";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { Lock, Eye, EyeOff } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { updatePassword } from "@/lib/auth";
import { toast } from "@/lib/island-toast";

export const Route = createFileRoute("/reset-password")({
  head: () => ({
    meta: [
      { title: "Reset Password — Essence" },
      { name: "description", content: "Set a new password for your account." },
    ],
  }),
  component: ResetPasswordPage,
});

function ResetPasswordPage() {
  const [ready, setReady] = useState(false);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPwd, setShowPwd] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const navigate = useNavigate();

  // Supabase parses the recovery token from the URL hash on load and fires PASSWORD_RECOVERY.
  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY" || (event === "SIGNED_IN" && session)) {
        setReady(true);
      }
    });
    supabase.auth.getSession().then(({ data }) => {
      if (data.session) setReady(true);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    if (!ready) {
      setErrorMsg("Recovery link is still validating. Please wait a moment and try again.");
      return;
    }
    if (password.length < 6) {
      setErrorMsg("Password must be at least 6 characters.");
      return;
    }
    if (password !== confirm) {
      setErrorMsg("Passwords do not match.");
      return;
    }
    setBusy(true);
    try {
      await updatePassword(password);
      toast.success("Password updated successfully. Please sign in with your new password.");
      await supabase.auth.signOut();
      navigate({ to: "/auth" });
    } catch (err) {
      setErrorMsg((err as Error).message || "Failed to update password.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-background px-4 py-10">
      <div
        className="pointer-events-none absolute inset-0 opacity-60"
        style={{ background: "radial-gradient(ellipse 600px 400px at 50% 0%, rgba(var(--theme-ui-rgb),0.12), transparent 70%)" }}
      />
      <Card
        className="relative w-full max-w-md border-primary/20 bg-card/90 p-8 backdrop-blur"
        style={{ boxShadow: "0 0 60px rgba(var(--theme-ui-rgb),calc(0.08*var(--glow)))" }}
      >
        <div className="mb-6 flex items-center gap-3">
          <div
            className="flex h-11 w-11 items-center justify-center rounded-[14px] border border-primary/40 bg-primary/10 text-primary"
            style={{ boxShadow: "0 0 24px rgba(var(--theme-ui-rgb),calc(0.4*var(--glow)))" }}
          >
            <LogoMark className="h-6 w-6" />
          </div>
          <div>
            <div className="text-xl font-bold tracking-tight text-foreground">Set a new password</div>
            <div className="text-[10px] font-bold uppercase tracking-widest text-primary" style={{ textShadow: "0 0 10px rgba(var(--theme-ui-rgb),calc(0.5*var(--glow)))" }}>
              ✦ Secure recovery
            </div>
          </div>
        </div>

        {!ready && (
          <div className="mb-4 rounded-md border border-primary/30 bg-primary/5 px-3 py-2 text-xs text-muted-foreground">
            Validating your recovery link… you can start typing your new password now.
          </div>
        )}


        {errorMsg && (
          <div role="alert" className="mb-4 rounded-md border border-red-500/50 bg-red-500/10 px-3 py-2 text-sm text-red-300 shadow-[0_0_18px_rgba(239,68,68,0.18)]">
            {errorMsg}
          </div>
        )}

        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-1.5">
            <Label className="flex items-center gap-1.5 text-[11px] uppercase tracking-widest text-muted-foreground">
              <span className="text-primary"><Lock className="h-4 w-4" /></span>
              New Password
            </Label>
            <div className="relative">
              <Input
                type={showPwd ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                autoComplete="new-password"
                className="border-border/60 bg-background/40 pr-10 focus-visible:border-primary focus-visible:ring-primary/40"
                required
                minLength={6}
              />
              <button
                type="button"
                onClick={() => setShowPwd((v) => !v)}
                className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-muted-foreground transition-colors hover:text-primary"
                tabIndex={-1}
                aria-label={showPwd ? "Hide password" : "Show password"}
              >
                {showPwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label className="flex items-center gap-1.5 text-[11px] uppercase tracking-widest text-muted-foreground">
              <span className="text-primary"><Lock className="h-4 w-4" /></span>
              Confirm Password
            </Label>
            <Input
              type={showPwd ? "text" : "password"}
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              placeholder="••••••••"
              autoComplete="new-password"
              className="border-border/60 bg-background/40 focus-visible:border-primary focus-visible:ring-primary/40"
              required
              minLength={6}
            />
          </div>

          <Button
            type="submit"
            disabled={busy || !ready}
            className="mt-2 w-full bg-primary text-primary-foreground hover:bg-primary/90"
            style={{ boxShadow: "0 0 28px rgba(var(--theme-ui-rgb),calc(0.4*var(--glow)))" }}
          >
            {busy ? "Updating…" : "Update Password"}
          </Button>
        </form>
      </Card>
    </div>
  );
}
