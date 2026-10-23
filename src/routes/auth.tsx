import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Activity, Mail, Lock, User, Eye, EyeOff } from "lucide-react";
import { login, register, sendPasswordReset } from "@/lib/auth";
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
    let pendingCheckout: string | null = null;
    try {
      pendingCheckout = sessionStorage.getItem("ts:postAuthCheckout");
    } catch {}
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
      if (pendingCheckout === "pro_monthly" || pendingCheckout === "pro_yearly") {
        navigate({
          to: "/checkout/$cycle",
          params: { cycle: pendingCheckout === "pro_yearly" ? "yearly" : "monthly" },
        });
        window.setTimeout(() => {
          try { sessionStorage.removeItem("ts:postAuthCheckout"); } catch {}
        }, 1000);
      } else {
        navigate({ to: mode === "signup" ? "/thank-you" : "/dashboard" });
      }
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const isSignup = mode === "signup";

  return (
    <div
      ref={glowRef}
      onMouseMove={handleMouseMove}
      className="relative grid min-h-screen overflow-hidden bg-background lg:grid-cols-[1.05fr_1fr]"
    >
      {/* ── Brand side ── */}
      <aside className="relative hidden flex-col justify-between overflow-hidden p-12 lg:flex">
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              "radial-gradient(ellipse 70% 55% at 30% 20%, rgba(var(--theme-ui-rgb),0.20), transparent 70%), radial-gradient(ellipse 60% 50% at 90% 100%, rgba(var(--theme-ui-rgb),0.10), transparent 70%)",
          }}
        />
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.07]"
          style={{
            backgroundImage:
              "linear-gradient(rgba(var(--theme-ui-rgb),0.7) 1px, transparent 1px), linear-gradient(90deg, rgba(var(--theme-ui-rgb),0.7) 1px, transparent 1px)",
            backgroundSize: "48px 48px",
            maskImage: "radial-gradient(ellipse 80% 70% at 40% 45%, black, transparent 80%)",
            WebkitMaskImage: "radial-gradient(ellipse 80% 70% at 40% 45%, black, transparent 80%)",
          }}
        />

        <div className="relative flex items-center gap-3">
          <div
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-primary/40 bg-primary/10 text-primary"
            style={{ boxShadow: "0 0 24px rgba(var(--theme-ui-rgb),calc(0.4*var(--glow)))" }}
          >
            <Activity className="h-5 w-5" />
          </div>
          <span className="text-lg font-bold tracking-tight text-foreground">Trade Sentinel</span>
        </div>

        <div className="relative">
          <h2 className="max-w-md text-4xl font-semibold leading-[1.1] tracking-tight text-foreground">
            Journal every trade.
            <br />
            <span className="text-primary" style={{ textShadow: "0 0 30px rgba(var(--theme-ui-rgb),calc(0.45*var(--glow)))" }}>
              Find your edge.
            </span>
          </h2>
          <p className="mt-4 max-w-sm text-sm leading-relaxed text-muted-foreground">
            Log trades, review your charts, track discipline — all in one calm, focused place.
          </p>

          {/* decorative equity curve */}
          <div className="relative mt-10 max-w-md">
            <svg viewBox="0 0 400 160" className="w-full" aria-hidden>
              <defs>
                <linearGradient id="auth-fill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="rgb(var(--theme-ui-rgb))" stopOpacity="0.28" />
                  <stop offset="100%" stopColor="rgb(var(--theme-ui-rgb))" stopOpacity="0" />
                </linearGradient>
              </defs>
              {[40, 80, 120].map((y) => (
                <line key={y} x1="0" x2="400" y1={y} y2={y} stroke="currentColor" strokeOpacity="0.07" strokeDasharray="3 6" />
              ))}
              <path
                d="M0 128 C 30 124, 40 100, 70 104 S 110 126, 140 96 S 190 70, 215 82 S 260 40, 290 48 S 345 20, 400 14 L400 160 L0 160 Z"
                fill="url(#auth-fill)"
              />
              <path
                d="M0 128 C 30 124, 40 100, 70 104 S 110 126, 140 96 S 190 70, 215 82 S 260 40, 290 48 S 345 20, 400 14"
                fill="none"
                stroke="rgb(var(--theme-ui-rgb))"
                strokeWidth="2.5"
                strokeLinecap="round"
                style={{ filter: "drop-shadow(0 0 6px rgba(var(--theme-ui-rgb),0.7))" }}
              />
              <circle cx="400" cy="14" r="4.5" fill="rgb(var(--theme-ui-rgb))" />
            </svg>
            <div className="mt-4 flex gap-2.5 text-xs">
              {[
                ["Win rate", "Track it"],
                ["Avg R", "Know it"],
                ["Discipline", "Build it"],
              ].map(([k, v]) => (
                <div key={k} className="flex-1 rounded-xl border border-border/50 bg-card/40 px-3.5 py-2.5 backdrop-blur-sm">
                  <div className="text-[10px] uppercase tracking-widest text-muted-foreground">{k}</div>
                  <div className="mt-0.5 text-sm font-semibold text-foreground">{v}</div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="relative text-xs text-muted-foreground">© {new Date().getFullYear()} Trade Sentinel</div>
      </aside>

      {/* ── Form side ── */}
      <main className="relative flex items-center justify-center px-5 py-12 sm:px-10">
        <div
          className="auth-aura pointer-events-none absolute left-1/2 top-1/2 h-[420px] w-[420px] -translate-x-1/2 -translate-y-1/2 rounded-full opacity-70 blur-3xl lg:hidden"
          style={{ background: "radial-gradient(circle, rgba(var(--theme-ui-rgb),0.22), transparent 70%)" }}
        />
        <div className="auth-mouse-glow" />

        <div className="animate-auth-in relative z-10 w-full max-w-[380px]">
          <div className="mb-8 flex items-center gap-2.5 lg:hidden">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-primary/40 bg-primary/10 text-primary">
              <Activity className="h-[18px] w-[18px]" />
            </div>
            <span className="text-base font-bold tracking-tight text-foreground">Trade Sentinel</span>
          </div>

          {forgotOpen ? (
            <div className="animate-auth-in">
              <h1 className="text-2xl font-semibold tracking-tight text-foreground">Reset password</h1>
              <p className="mt-1.5 text-sm text-muted-foreground">We'll email you a secure reset link.</p>
              {forgotMsg && (
                <div
                  role="alert"
                  className={`mt-5 rounded-lg border px-3 py-2 text-sm ${
                    forgotMsg.startsWith("✓")
                      ? "border-primary/50 bg-primary/10 text-primary"
                      : "border-red-500/50 bg-red-500/10 text-red-300"
                  }`}
                >
                  {forgotMsg}
                </div>
              )}
              <div className="mt-6">
                <Field icon={<Mail className="h-4 w-4" />} label="Email">
                  <Input
                    type="email"
                    value={forgotEmail}
                    onChange={(e) => setForgotEmail(e.target.value)}
                    placeholder="you@trader.com"
                    autoComplete="email"
                    className="auth-input h-11 border-border/60 bg-background/40"
                  />
                </Field>
              </div>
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
                className="auth-cta mt-5 h-11 w-full gap-2"
              >
                {forgotBusy && <span className="auth-spinner" />}
                {forgotBusy ? "Sending…" : "Send reset link"}
              </Button>
              <button
                type="button"
                onClick={() => { setForgotOpen(false); setForgotMsg(null); }}
                className="mt-5 w-full text-center text-sm text-muted-foreground transition-colors hover:text-primary"
              >
                ← Back to sign in
              </button>
            </div>
          ) : (
            <>
              <h1 className="text-[28px] font-semibold tracking-tight text-foreground">
                {isSignup ? "Create your account" : "Welcome back"}
              </h1>
              <p className="mt-1.5 text-sm text-muted-foreground">
                {isSignup ? "Start journaling in under a minute." : "Sign in to continue to your journal."}
              </p>

              {errorMsg && (
                <div
                  role="alert"
                  className="mt-5 rounded-lg border border-red-500/50 bg-red-500/10 px-3 py-2 text-sm text-red-300 animate-slide-in-right"
                >
                  {errorMsg}
                </div>
              )}

              <form key={mode} onSubmit={submit} className="auth-cascade mt-7 space-y-4">
                {isSignup && (
                  <Field icon={<User className="h-4 w-4" />} label="Full name">
                    <Input
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Your name"
                      autoComplete="name"
                      className="auth-input h-11 border-border/60 bg-background/40"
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
                    className="auth-input h-11 border-border/60 bg-background/40"
                    required
                  />
                </Field>
                <div className="auth-field space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <span className="auth-field-icon text-primary"><Lock className="h-4 w-4" /></span>
                      Password
                    </Label>
                    {!isSignup && (
                      <button
                        type="button"
                        onClick={() => { setForgotEmail(email); setForgotMsg(null); setForgotOpen(true); }}
                        className="text-xs text-muted-foreground transition-colors hover:text-primary"
                      >
                        Forgot password?
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <Input
                      type={showPwd ? "text" : "password"}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      autoComplete={isSignup ? "new-password" : "current-password"}
                      className="auth-input h-11 border-border/60 bg-background/40 pr-10"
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

                <Button type="submit" disabled={busy} className="auth-cta mt-2 h-11 w-full gap-2">
                  {busy && <span className="auth-spinner" />}
                  {busy ? "Please wait…" : isSignup ? "Create account" : "Sign in"}
                </Button>
              </form>

              <p className="mt-7 text-center text-sm text-muted-foreground">
                {isSignup ? "Already have an account?" : "New to Trade Sentinel?"}{" "}
                <button
                  type="button"
                  onClick={() => { setErrorMsg(null); setMode(isSignup ? "login" : "signup"); }}
                  className="font-semibold text-primary transition-opacity hover:opacity-80"
                >
                  {isSignup ? "Sign in" : "Create an account"}
                </button>
              </p>
            </>
          )}
        </div>
      </main>
    </div>
  );
}

function Field({ icon, label, children }: { icon: React.ReactNode; label: string; children: React.ReactNode }) {
  return (
    <div className="auth-field space-y-1.5">
      <Label className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <span className="auth-field-icon text-primary">{icon}</span>
        {label}
      </Label>
      {children}
    </div>
  );
}
