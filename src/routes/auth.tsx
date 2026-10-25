import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { LogoMark } from "@/components/LogoMark";
import { useState } from "react";
import { Eye, EyeOff, ArrowLeft } from "lucide-react";
import { SmokeBackground } from "@/components/landing/SmokeBackground";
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
    <div className="au">
      <SmokeBackground seed={4} calm={0.5} dim={0.42} />

      <header className="au-top">
        <button type="button" className="au-brand" onClick={() => navigate({ to: "/" })} aria-label="Trade Sentinel home">
          <span className="au-mark"><LogoMark className="h-4 w-4" /></span>
          Trade Sentinel
        </button>
        <button type="button" className="au-back au-mono" onClick={() => navigate({ to: "/" })}>
          <ArrowLeft className="h-3.5 w-3.5" /> Home
        </button>
      </header>

      <main className="au-card">
        {forgotOpen ? (
          <div key="forgot" className="au-in">
            <h1 className="au-title">Reset <span className="au-serif">password.</span></h1>
            <p className="au-sub">We'll email you a secure reset link.</p>
            {forgotMsg && (
              <div role="alert" className={`au-note ${forgotMsg.startsWith("✓") ? "is-ok" : "is-err"}`}>
                {forgotMsg}
              </div>
            )}
            <div className="au-form">
              <label className="au-field">
                <span className="au-label au-mono">Email</span>
                <input
                  type="email"
                  value={forgotEmail}
                  onChange={(e) => setForgotEmail(e.target.value)}
                  placeholder="you@trader.com"
                  autoComplete="email"
                  className="au-input"
                />
              </label>
              <button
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
                className="au-cta"
              >
                {forgotBusy && <span className="au-spin" />}
                {forgotBusy ? "Sending…" : "Send reset link"}
              </button>
            </div>
            <button type="button" onClick={() => { setForgotOpen(false); setForgotMsg(null); }} className="au-link au-center">
              ← Back to sign in
            </button>
          </div>
        ) : (
          <div key={mode} className="au-in">
            <h1 className="au-title">
              {isSignup ? <>Create your <span className="au-serif">account.</span></> : <>Welcome <span className="au-serif">back.</span></>}
            </h1>
            <p className="au-sub">{isSignup ? "Start journaling in under a minute." : "Sign in to continue to your journal."}</p>

            {errorMsg && <div role="alert" className="au-note is-err">{errorMsg}</div>}

            <form onSubmit={submit} className="au-form">
              {isSignup && (
                <label className="au-field">
                  <span className="au-label au-mono">Full name</span>
                  <input value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Your name" autoComplete="name" className="au-input" required />
                </label>
              )}
              <label className="au-field">
                <span className="au-label au-mono">Email</span>
                <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@trader.com" autoComplete="email" className="au-input" required />
              </label>
              <div className="au-field">
                <div className="au-label-row">
                  <label htmlFor="au-pass" className="au-label au-mono">Password</label>
                  {!isSignup && (
                    <button type="button" onClick={() => { setForgotEmail(email); setForgotMsg(null); setForgotOpen(true); }} className="au-forgot">
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="au-pass">
                  <input
                    id="au-pass"
                    type={showPwd ? "text" : "password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    autoComplete={isSignup ? "new-password" : "current-password"}
                    className="au-input"
                    required
                    minLength={6}
                  />
                  <button type="button" onClick={() => setShowPwd((v) => !v)} className="au-eye" aria-label={showPwd ? "Hide password" : "Show password"} tabIndex={-1}>
                    {showPwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <button type="submit" disabled={busy} className="au-cta">
                {busy && <span className="au-spin" />}
                {busy ? "Please wait…" : isSignup ? "Create account" : "Sign in"}
              </button>
            </form>

            <p className="au-switch">
              {isSignup ? "Already have an account?" : "New to Trade Sentinel?"}{" "}
              <button type="button" onClick={() => { setErrorMsg(null); setMode(isSignup ? "login" : "signup"); }} className="au-link">
                {isSignup ? "Sign in" : "Create an account"}
              </button>
            </p>
          </div>
        )}
      </main>

      <footer className="au-foot au-mono">© {new Date().getFullYear()} Trade Sentinel</footer>
    </div>
  );
}
