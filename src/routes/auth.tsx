import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { LogoMark } from "@/components/LogoMark";
import { useEffect, useState } from "react";
import { usePostHog } from "@posthog/react";
import { Eye, EyeOff, ArrowLeft, Mail, ExternalLink } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable";
import { SmokeBackground } from "@/components/landing/SmokeBackground";
import { login, register, resendConfirmation, sendPasswordReset, verifyEmailCode } from "@/lib/auth";
import { toast } from "sonner";

export const Route = createFileRoute("/auth")({
  head: () => ({
    links: [{ rel: "canonical", href: "https://tradesentinel.co/auth" }],
    meta: [
      { property: "og:type", content: "website" },
      { property: "og:url", content: "https://tradesentinel.co/auth" },
      { name: "twitter:card", content: "summary_large_image" },
      { property: "og:title", content: "Sign In — Velocity" },
      { property: "og:description", content: "Sign in to your trading journal." },
      { title: "Sign In — Velocity" },
      { name: "description", content: "Sign in to your trading journal." },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const posthog = usePostHog();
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
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const [resendMsg, setResendMsg] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [codeBusy, setCodeBusy] = useState(false);
  useEffect(() => {
    if (cooldown <= 0) return;
    const id = window.setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => window.clearTimeout(id);
  }, [cooldown]);
  const [forgotMsg, setForgotMsg] = useState<string | null>(null);
  const navigate = useNavigate();
  useEffect(() => {
    try {
      const msg = sessionStorage.getItem("ts:oauth-failed");
      if (msg) {
        sessionStorage.removeItem("ts:oauth-failed");
        setErrorMsg(`Google sign-in didn't complete (${msg}). Please use email instead.`);
      }
    } catch {}
  }, []);

  async function googleSignIn() {
    setErrorMsg(null);
    setBusy(true);
    const origin = window.location.origin;
    try { sessionStorage.setItem("ts:oauth-return", "1"); } catch {}
    // 1) Supabase's own Google provider — only if the project actually has it switched on
    //    (otherwise Supabase would show a raw JSON error page).
    let directErr = "";
    let googleEnabled = false;
    try {
      const url = import.meta.env.VITE_SUPABASE_URL as string;
      const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string;
      const r = await fetch(`${url}/auth/v1/settings`, { headers: { apikey: key } });
      const j = (await r.json()) as { external?: { google?: boolean } };
      googleEnabled = Boolean(j?.external?.google);
    } catch {
      googleEnabled = false;
    }
    if (googleEnabled) {
      try {
        const { data, error } = await supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo: origin } });
        if (error) throw error;
        if (data?.url) { window.location.assign(data.url); return; }
        directErr = "no redirect url";
      } catch (err) {
        directErr = (err as Error).message || "unknown error";
      }
    } else {
      directErr = "Google provider is not enabled for this project";
    }
    // 2) Lovable's managed Google sign-in
    try {
      try { sessionStorage.setItem("ts:oauth-direct-err", directErr); } catch {}
      const res = await lovable.auth.signInWithOAuth("google", { redirect_uri: origin });
      if (res && "redirected" in res && res.redirected) return; // browser is leaving
      const e = (res as { error?: Error }).error;
      if (!e) { navigate({ to: "/dashboard" }); return; }
      directErr = `${directErr}; ${e.message}`;
    } catch (err) {
      directErr = `${directErr}; ${(err as Error).message}`;
    }
    setErrorMsg(`Google sign-in isn't available right now (${directErr}). Please use email instead.`);
    try { sessionStorage.removeItem("ts:oauth-return"); } catch {}
    setBusy(false);
  }

  function goAfterAuth(pendingCheckout: string | null, isNew: boolean) {
    if (pendingCheckout === "pro_monthly" || pendingCheckout === "pro_yearly") {
      navigate({
        to: "/checkout/$cycle",
        params: { cycle: pendingCheckout === "pro_yearly" ? "yearly" : "monthly" },
      });
      window.setTimeout(() => {
        try { sessionStorage.removeItem("ts:postAuthCheckout"); } catch {}
      }, 1000);
    } else {
      navigate({ to: isNew ? "/thank-you" : "/dashboard" });
    }
  }

  async function submitCode(e: React.FormEvent) {
    e.preventDefault();
    if (!sentTo || codeBusy) return;
    setResendMsg(null);
    setCodeBusy(true);
    try {
      await verifyEmailCode(sentTo, code);
      posthog.capture("account_registered", { authentication_method: "password" });
      posthog.capture("email_verified");
      toast.success("Email verified. Welcome.");
      let pending: string | null = null;
      try { pending = sessionStorage.getItem("ts:postAuthCheckout"); } catch {}
      goAfterAuth(pending, true);
    } catch (err) {
      setResendMsg((err as Error).message);
    } finally {
      setCodeBusy(false);
    }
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
        const created = await register(fullName, email, password);
        if (!created) {
          setSentTo(email.trim().toLowerCase());
          setCode("");
          setResendMsg(null);
          setCooldown(30);
          setPassword("");
          return;
        }
        posthog.capture("account_registered", { authentication_method: "password" });
        toast.success("Account created. Welcome.");
      } else {
        await login(email, password);
        posthog.capture("user_logged_in", { authentication_method: "password" });
        toast.success("Welcome back.");
      }
      goAfterAuth(pendingCheckout, mode === "signup");
    } catch (err) {
      const m = (err as Error).message;
      // Signed up earlier but never entered the code: send a fresh one and open the code screen.
      if (mode === "login" && m.toLowerCase().includes("confirm your email first")) {
        try { await resendConfirmation(email); } catch { /* cooldown: the previous code is still valid */ }
        setSentTo(email.trim().toLowerCase());
        setCode("");
        setResendMsg(null);
        setCooldown(30);
        setPassword("");
        return;
      }
      setErrorMsg(m);
    } finally {
      setBusy(false);
    }
  }

  const isSignup = mode === "signup";

  return (
    <div className="au">
      <SmokeBackground seed={4} calm={0.5} dim={0.42} />

      <header className="au-top">
        <button type="button" className="au-brand" onClick={() => navigate({ to: "/" })} aria-label="Velocity home">
          <span className="au-mark"><LogoMark className="h-[22px] w-[22px]" /></span>
          Velocity
        </button>
        <button type="button" className="au-back au-mono" onClick={() => navigate({ to: "/" })}>
          <ArrowLeft className="h-3.5 w-3.5" /> Home
        </button>
      </header>

      <main className="au-card">
        {sentTo ? (
          <div key="sent" className="au-in au-sent">
            <div className="au-sent-icon" aria-hidden="true">
              <span className="au-sent-ring" />
              <Mail className="h-6 w-6" strokeWidth={1.5} />
            </div>
            <h1 className="au-title">Enter your code.</h1>
            <p className="au-sub">We sent a verification code to</p>
            <div className="au-chip au-mono">{sentTo}</div>
            <form onSubmit={submitCode} className="au-form" style={{ marginTop: 22 }}>
              <label className="au-field">
                <span className="au-label au-mono">Verification code</span>
                <input
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 10))}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  autoFocus
                  placeholder="······"
                  aria-label="Verification code"
                  className="au-input au-code"
                />
              </label>
              <button type="submit" disabled={codeBusy || code.length < 6} className="au-cta">
                {codeBusy && <span className="au-spin" />}
                {codeBusy ? "Verifying…" : "Verify & continue"}
              </button>
            </form>
            <p className="au-switch" style={{ marginTop: 14, fontSize: 12, opacity: 0.7 }}>
              The email also contains a confirmation link — either one works. Check spam too.
            </p>
            {/@(gmail|googlemail)\.com$/.test(sentTo) && (
              <a href="https://mail.google.com" target="_blank" rel="noopener noreferrer" className="au-cta au-cta-a">
                Open Gmail <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
            <button
              type="button"
              disabled={cooldown > 0}
              className="au-google"
              onClick={async () => {
                setResendMsg(null);
                try {
                  await resendConfirmation(sentTo);
                  setResendMsg("✓ New code sent. Check spam too.");
                  setCooldown(30);
                } catch (err) {
                  setResendMsg((err as Error).message);
                }
              }}
            >
              {cooldown > 0 ? `Resend code in ${cooldown}s` : "Resend code"}
            </button>
            {resendMsg && <div role="status" className={`au-note ${resendMsg.startsWith("✓") ? "is-ok" : "is-err"}`}>{resendMsg}</div>}
            <p className="au-switch">
              Wrong address?{" "}
              <button type="button" className="au-link" onClick={() => { setSentTo(null); setMode("signup"); }}>
                Use a different email
              </button>
            </p>
            <p className="au-switch" style={{ marginTop: 10 }}>
              Already verified?{" "}
              <button type="button" className="au-link" onClick={() => { setSentTo(null); setMode("login"); }}>
                Sign in
              </button>
            </p>
          </div>
        ) : forgotOpen ? (
          <div key="forgot" className="au-in">
            <h1 className="au-title">Reset password.</h1>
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
                    posthog.capture("password_reset_requested");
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
              {isSignup ? "Create your account." : "Welcome back."}
            </h1>
            <p className="au-sub">{isSignup ? "Start journaling in under a minute." : "Sign in to continue to your journal."}</p>

            {errorMsg && <div role="alert" className="au-note is-err">{errorMsg}</div>}

            <button type="button" onClick={googleSignIn} disabled={busy} className="au-google">
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                <path fill="#EA4335" d="M12 10.2v3.9h5.5c-.2 1.3-1.6 3.8-5.5 3.8-3.3 0-6-2.7-6-6.1s2.7-6.1 6-6.1c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.4 14.6 2.4 12 2.4 6.7 2.4 2.4 6.7 2.4 12s4.3 9.6 9.6 9.6c5.5 0 9.2-3.9 9.2-9.4 0-.6-.1-1.1-.2-1.6H12z" />
              </svg>
              Continue with Google
            </button>
            <div className="au-or au-mono"><span>or</span></div>

            <form onSubmit={submit} className="au-form">
              {isSignup && (
                <label className="au-field">
                  <span className="au-label au-mono">Full name</span>
                  <input value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Your name" autoComplete="name" className="au-input" required />
                </label>
              )}
              <label className="au-field">
                <span className="au-label au-mono">Email</span>
                <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@gmail.com" autoComplete="email" className="au-input" required />
                {isSignup && <span style={{ fontSize: 11.5, lineHeight: 1.5, opacity: 0.55 }}>Gmail, Outlook, iCloud, Yahoo, Proton or a school address. Another domain? Use “Continue with Google”.</span>}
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

            {isSignup && (
              <p className="au-switch" style={{ fontSize: 12, lineHeight: 1.55, opacity: 0.75 }}>
                By creating an account you agree to our{" "}
                <a href="/terms" target="_blank" rel="noreferrer" className="au-link">Terms of Service</a> and{" "}
                <a href="/privacy" target="_blank" rel="noreferrer" className="au-link">Privacy Notice</a>.
              </p>
            )}

            <p className="au-switch">
              {isSignup ? "Already have an account?" : "New to Velocity?"}{" "}
              <button type="button" onClick={() => { setErrorMsg(null); setMode(isSignup ? "login" : "signup"); }} className="au-link">
                {isSignup ? "Sign in" : "Create an account"}
              </button>
            </p>
          </div>
        )}
      </main>

      <footer className="au-foot au-mono">© {new Date().getFullYear()} Velocity</footer>
    </div>
  );
}
