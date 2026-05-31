import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { Activity, Mail, Lock, User, Eye, EyeOff } from "lucide-react";
import { login, register } from "@/lib/auth";
import { toast } from "sonner";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Sign In — Trade Sentinel" },
      { name: "description", content: "Sign in to your trading journal." },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const [mode, setMode] = useState<"signup" | "login">("login");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPwd, setShowPwd] = useState(false);
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      if (mode === "signup") await register(fullName, email, password);
      else await login(email, password);
      toast.success("Welcome.");
      navigate({ to: "/" });
    } catch (err) {
      toast.error((err as Error).message);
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
      <div
        className="pointer-events-none absolute inset-0 opacity-30"
        style={{ background: "radial-gradient(ellipse 800px 500px at 50% 100%, rgba(0,255,102,0.06), transparent 70%)" }}
      />

      <Card className="animate-auth-in relative w-full max-w-md border-primary/20 bg-[#0d0f0e]/90 p-8 backdrop-blur shadow-[0_0_60px_rgba(0,255,102,0.08)]">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-[14px] border border-primary/40 bg-primary/10 text-primary shadow-[0_0_24px_rgba(0,255,102,0.4)]">
            <Activity className="h-6 w-6" />
          </div>
          <div>
            <div className="text-xl font-bold tracking-tight text-foreground">Trade Sentinel</div>
            <div
              className="text-[10px] font-bold uppercase tracking-widest text-primary"
              style={{ textShadow: "0 0 10px rgba(0,255,102,0.5)" }}
            >
              ✦ Lifetime Free Access
            </div>
          </div>
        </div>

        {/* Mode toggle */}
        <div className="relative mb-6 grid grid-cols-2 rounded-md border border-border/60 bg-background/40 p-1">
          <div
            className="absolute top-1 bottom-1 w-[calc(50%-4px)] rounded-md bg-primary/15 shadow-[0_0_18px_rgba(0,255,102,0.25)] transition-transform duration-300"
            style={{ transform: `translateX(${mode === "login" ? "0" : "100%"})` }}
          />
          <button
            type="button"
            onClick={() => setMode("login")}
            className={`relative z-10 rounded-md py-2 text-xs font-semibold uppercase tracking-wider transition-colors ${mode === "login" ? "text-primary" : "text-muted-foreground"}`}
          >
            Login
          </button>
          <button
            type="button"
            onClick={() => setMode("signup")}
            className={`relative z-10 rounded-md py-2 text-xs font-semibold uppercase tracking-wider transition-colors ${mode === "signup" ? "text-primary" : "text-muted-foreground"}`}
          >
            Sign Up
          </button>
        </div>

        <form onSubmit={submit} className="space-y-4">
          {mode === "signup" && (
            <Field icon={<User className="h-4 w-4" />} label="Full Name">
              <Input
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Enter your full name"
                autoComplete="name"
                className="border-border/60 bg-background/40 focus-visible:border-primary focus-visible:ring-primary/40"
                required
              />
            </Field>
          )}
          <Field icon={<Mail className="h-4 w-4" />} label="Email">
            <Input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@trader.com"
              autoComplete="email"
              className="border-border/60 bg-background/40 focus-visible:border-primary focus-visible:ring-primary/40"
              required
            />
          </Field>
          <Field icon={<Lock className="h-4 w-4" />} label="Password">
            <div className="relative">
              <Input
                type={showPwd ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                autoComplete={mode === "signup" ? "new-password" : "current-password"}
                className="border-border/60 bg-background/40 pr-10 focus-visible:border-primary focus-visible:ring-primary/40"
                required
                minLength={6}
              />
              <button
                type="button"
                onClick={() => setShowPwd((v) => !v)}
                className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-muted-foreground transition-colors hover:text-primary"
                aria-label={showPwd ? "Hide password" : "Show password"}
                tabIndex={-1}
              >
                {showPwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </Field>

          <Button
            type="submit"
            disabled={busy}
            className="mt-2 w-full bg-primary text-primary-foreground shadow-[0_0_28px_rgba(0,255,102,0.4)] hover:bg-primary/90"
          >
            {busy ? "..." : mode === "signup" ? "Create Account" : "Sign In"}
          </Button>
        </form>

        <div className="mt-6 text-center text-[10px] uppercase tracking-widest text-muted-foreground">
          Stored locally · No cloud accounts required
        </div>
      </Card>
    </div>
  );
}

function Field({ icon, label, children }: { icon: React.ReactNode; label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label className="flex items-center gap-1.5 text-[11px] uppercase tracking-widest text-muted-foreground">
        <span className="text-primary">{icon}</span>
        {label}
      </Label>
      {children}
    </div>
  );
}
