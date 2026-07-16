import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { Activity, Mail, Lock, User, Eye, EyeOff } from "lucide-react";
import { login, register, loginWithGoogle, sendPasswordReset } from "@/lib/auth";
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

function GoogleIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.4 29.3 35.5 24 35.5c-6.4 0-11.5-5.1-11.5-11.5S17.6 12.5 24 12.5c2.9 0 5.6 1.1 7.6 2.9l5.7-5.7C33.6 6.4 29 4.5 24 4.5 13.2 4.5 4.5 13.2 4.5 24S13.2 43.5 24 43.5c10.8 0 19.5-8.7 19.5-19.5 0-1.2-.1-2.3-.4-3.5z"/>
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 16.1 19 13 24 13c2.9 0 5.6 1.1 7.6 2.9l5.7-5.7C33.6 6.4 29 4.5 24 4.5c-7.4 0-13.8 4.1-17.7 10.2z"/>
      <path fill="#4CAF50" d="M24 43.5c5 0 9.5-1.8 12.9-4.9l-6-5.1c-2 1.5-4.5 2.5-6.9 2.5-5.3 0-9.7-3.1-11.3-7.5l-6.6 5.1C9.9 39.4 16.4 43.5 24 43.5z"/>
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.3-2.4 4.3-4.4 5.5l6 5.1c-.4.4 6.6-4.8 6.6-14.6 0-1.2-.1-2.3-.4-3.5z"/>
    </svg>
  );
}

function AuthPage() {
  const [mode, setMode] = useState<"signup" | "login">("login");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPwd, setShowPwd] = useState(false);
  const [busy, setBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [forgotOpen, setForgotOpen] = useState(false);
  const [forgotEmail, setForgotEmail] = useState("");
  const [forgotBusy, setForgotBusy] = useState(false);
  const [forgotMsg, setForgotMsg] = useState<string | null>(null);
  const navigate = useNavigate();
  const glowRef = useRef<HTMLDivElement>(null);

  function handleMouseMove(e: React.MouseEvent<HTMLDivElement>) {
    const el = glowRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    el.style.setProperty("--mouse-x", `${e.clientX - rect.left}px`);
    el.style.setProperty("--mouse-y", `${e.clientY - rect.top}px`);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    if (!email.trim() || !password) {
      setErrorMsg("Please fill in all required fields.");
      return;
    }
    if (mode === "signup" && !fullName.trim()) {
      setErrorMsg("Full name is required.");
      return;
    }
    setBusy(true);
    try {
      if (mode === "signup") {
        await register(fullName, email, password);
        toast.success("Account created. Welcome.");
      } else {
        await login(email, password);
        toast.success("Welcome back.");
      }
      navigate({ to: "/dashboard" });
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function google() {
    setErrorMsg(null);
    setGoogleBusy(true);
    try {
      await loginWithGoogle();
    } catch (err) {
      setErrorMsg((err as Error).message);
      setGoogleBusy(false);
    }
  }

  return (
    <div
      ref={glowRef}
      onMouseMove={handleMouseMove}
      className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#07090c] px-4 py-10"
    >
      {/* Cyberpunk grid */}
      <div className="auth-grid-bg" />
      {/* Mouse-tracking neon glow */}
      <div className="auth-mouse-glow" />
      {/* Ambient neon aura */}
      <div
        className="auth-aura pointer-events-none absolute left-1/2 top-1/2 h-[520px] w-[520px] -translate-x-1/2 -translate-y-1/2 rounded-full blur-3xl"
        style={{ background: "radial-gradient(circle, rgba(0,255,102,0.28), rgba(0,255,102,0.05) 55%, transparent 72%)" }}
      />
      <div
        className="pointer-events-none absolute inset-0 opacity-40"
        style={{ background: "radial-gradient(ellipse 800px 500px at 50% 100%, rgba(0,255,102,0.08), transparent 70%)" }}
      />
      {/* Faint neon grid (radial-masked, on top of base grid) */}
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.06]"
        style={{
          backgroundImage:
            "linear-gradient(rgba(0,255,102,0.6) 1px, transparent 1px), linear-gradient(90deg, rgba(0,255,102,0.6) 1px, transparent 1px)",
          backgroundSize: "44px 44px",
          maskImage: "radial-gradient(ellipse 600px 400px at 50% 50%, black, transparent 75%)",
        }}
      />

      <Card className="auth-card animate-auth-in relative z-10 w-full max-w-md rounded-2xl p-8">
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
              ✦ Premium Trading Journal
            </div>
          </div>
        </div>

        {/* Mode toggle */}
        <div className="relative mb-6 grid grid-cols-2 rounded-lg border border-border/60 bg-background/40 p-1">
          <div
            className="auth-tab-slider absolute top-1 bottom-1 w-[calc(50%-4px)] rounded-md bg-primary/20 shadow-[0_0_22px_rgba(0,255,102,0.35)]"
            style={{ transform: `translateX(${mode === "login" ? "0" : "100%"})` }}
          />
          <button
            type="button"
            onClick={() => setMode("login")}
            style={{ color: mode === "login" ? "#ffffff" : "#e4e4e7" }}
            className="relative z-10 rounded-md py-2 text-xs font-semibold uppercase tracking-wider transition-colors duration-200 hover:!text-white"
          >
            Login
          </button>
          <button
            type="button"
            onClick={() => setMode("signup")}
            style={{ color: mode === "signup" ? "#ffffff" : "#e4e4e7" }}
            className="relative z-10 rounded-md py-2 text-xs font-semibold uppercase tracking-wider transition-colors duration-200 hover:!text-white"
          >
            Sign Up
          </button>
        </div>

        {/* Google */}
        <Button
          type="button"
          variant="outline"
          onClick={google}
          disabled={googleBusy || busy}
          className="mb-4 w-full justify-center gap-2 border-border/60 bg-background/40 transition-all duration-200 hover:border-primary/50 hover:bg-primary/5 hover:shadow-[0_0_22px_rgba(0,255,102,0.18)]"
        >
          {googleBusy ? <span className="auth-spinner" style={{ borderTopColor: "rgb(0,255,102)", borderColor: "rgba(0,255,102,0.25)" }} /> : <GoogleIcon className="h-4 w-4" />}
          {googleBusy ? "Redirecting…" : "Continue with Google"}
        </Button>

        <div className="mb-4 flex items-center gap-3">
          <div className="h-px flex-1 bg-border/60" />
          <span className="text-[10px] uppercase tracking-widest text-muted-foreground">or</span>
          <div className="h-px flex-1 bg-border/60" />
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="mb-4 rounded-md border border-red-500/50 bg-red-500/10 px-3 py-2 text-sm text-red-300 shadow-[0_0_18px_rgba(239,68,68,0.18)] animate-slide-in-right"
          >
            {errorMsg}
          </div>
        )}

        <form key={mode} onSubmit={submit} className="auth-cascade space-y-4">
          {mode === "signup" && (
            <Field icon={<User className="h-4 w-4" />} label="Full Name">
              <Input
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Enter your full name"
                autoComplete="name"
                className="auth-input border-border/60 bg-background/40"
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
              className="auth-input border-border/60 bg-background/40"
              required
            />
          </Field>
          <div className="auth-field space-y-1.5">
            <div className="flex items-center justify-between">
              <Label className="flex items-center gap-1.5 text-[11px] uppercase tracking-widest text-muted-foreground">
                <span className="auth-field-icon text-primary"><Lock className="h-4 w-4" /></span>
                Password
              </Label>
              {mode === "login" && (
                <button
                  type="button"
                  onClick={() => { setForgotEmail(email); setForgotMsg(null); setForgotOpen(true); }}
                  className="text-[10px] font-semibold uppercase tracking-widest text-primary/80 transition-colors hover:text-primary"
                  style={{ textShadow: "0 0 10px rgba(0,255,102,0.4)" }}
                >
                  Forgot Password?
                </button>
              )}
            </div>
            <div className="relative">
              <Input
                type={showPwd ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                autoComplete={mode === "signup" ? "new-password" : "current-password"}
                className="auth-input border-border/60 bg-background/40 pr-10"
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
          </div>

          <Button
            type="submit"
            disabled={busy}
            className="auth-cta mt-2 w-full gap-2"
          >
            {busy && <span className="auth-spinner" />}
            {busy ? "Please wait…" : mode === "signup" ? "Create Account" : "Sign In"}
          </Button>
        </form>

        {forgotOpen && (
          <div className="absolute inset-0 z-20 flex items-center justify-center rounded-[inherit] bg-[#0d0f0e]/95 p-8 backdrop-blur-sm animate-auth-in">
            <div className="w-full">
              <div className="mb-4">
                <div className="text-lg font-bold tracking-tight text-foreground">Reset your password</div>
                <p className="mt-1 text-xs text-muted-foreground">Enter your email and we'll send a secure reset link.</p>
              </div>
              {forgotMsg && (
                <div
                  role="alert"
                  className={`mb-3 rounded-md border px-3 py-2 text-sm ${
                    forgotMsg.startsWith("✓")
                      ? "border-primary/50 bg-primary/10 text-primary shadow-[0_0_18px_rgba(0,255,102,0.18)]"
                      : "border-red-500/50 bg-red-500/10 text-red-300 shadow-[0_0_18px_rgba(239,68,68,0.18)]"
                  }`}
                >
                  {forgotMsg}
                </div>
              )}
              <Field icon={<Mail className="h-4 w-4" />} label="Email">
                <Input
                  type="email"
                  value={forgotEmail}
                  onChange={(e) => setForgotEmail(e.target.value)}
                  placeholder="you@trader.com"
                  autoComplete="email"
                  className="auth-input border-border/60 bg-background/40"
                />
              </Field>
              <div className="mt-4 flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => { setForgotOpen(false); setForgotMsg(null); }}
                  disabled={forgotBusy}
                  className="flex-1 border-border/60 bg-background/40 hover:border-primary/40 hover:bg-primary/5"
                >
                  Back
                </Button>
                <Button
                  type="button"
                  disabled={forgotBusy}
                  onClick={async () => {
                    setForgotMsg(null);
                    setForgotBusy(true);
                    try {
                      await sendPasswordReset(forgotEmail);
                      setForgotMsg("✓ Check your inbox for the reset link.");
                    } catch (err) {
                      setForgotMsg((err as Error).message);
                    } finally {
                      setForgotBusy(false);
                    }
                  }}
                  className="auth-cta flex-1 gap-2"
                >
                  {forgotBusy && <span className="auth-spinner" />}
                  {forgotBusy ? "Sending…" : "Send Reset Link"}
                </Button>
              </div>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}

function Field({ icon, label, children }: { icon: React.ReactNode; label: string; children: React.ReactNode }) {
  return (
    <div className="auth-field space-y-1.5">
      <Label className="flex items-center gap-1.5 text-[11px] uppercase tracking-widest text-muted-foreground">
        <span className="auth-field-icon text-primary">{icon}</span>
        {label}
      </Label>
      {children}
    </div>
  );
}
