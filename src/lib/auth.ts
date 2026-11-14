// Cloud-backed auth (Supabase). Preserves the legacy synchronous Session
// surface that storage.ts and __root.tsx rely on: a JSON blob mirrored to
// the `ts-session-v1` localStorage key whose `userId` keys all per-user data.

import { supabase } from "@/integrations/supabase/client";
import { isAllowedSignupEmail, isDisposableEmail, DISPOSABLE_EMAIL_MESSAGE, SIGNUP_REFUSED_MESSAGE } from "@/lib/disposable-email";

export interface Session {
  userId: string;
  fullName: string;
  email: string;
  avatarUrl?: string | null;
}

const SESSION_KEY = "ts-session-v1";
const EVT = "ts-auth-change";

function readCachedSession(): Session | null {
  if (typeof window === "undefined") return null;
  try {
    return JSON.parse(localStorage.getItem(SESSION_KEY) || "null");
  } catch {
    return null;
  }
}

function writeCachedSession(s: Session | null) {
  if (typeof window === "undefined") return;
  try {
    if (s) localStorage.setItem(SESSION_KEY, JSON.stringify(s));
    else localStorage.removeItem(SESSION_KEY);
  } catch { /* storage blocked: keep going, the in-memory session still works */ }
  window.dispatchEvent(new Event(EVT));
}

function sessionFromSupabaseUser(user: {
  id: string;
  email?: string | null;
  user_metadata?: Record<string, unknown> | null;
}): Session {
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  const fullName =
    (meta.full_name as string | undefined) ||
    (meta.name as string | undefined) ||
    (user.email ? user.email.split("@")[0] : "Trader");
  return {
    userId: user.id,
    email: user.email ?? "",
    fullName,
    avatarUrl: (meta.avatar_url as string | undefined) ?? null,
  };
}

/** Synchronous, cached session (last known). */
export function getSession(): Session | null {
  return readCachedSession();
}

/** Resolves to the session, or `null` when the email must be confirmed first (a confirmation link was sent). */
export async function register(fullName: string, email: string, password: string): Promise<Session | null> {
  const cleanName = fullName.trim();
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanName) throw new Error("Full name is required.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) throw new Error("Please enter a valid email address.");
  if (password.length < 6) throw new Error("Password must be at least 6 characters.");
  if (isDisposableEmail(cleanEmail)) throw new Error(DISPOSABLE_EMAIL_MESSAGE);
  if (!isAllowedSignupEmail(cleanEmail)) throw new Error(SIGNUP_REFUSED_MESSAGE);

  const { data, error } = await supabase.auth.signUp({
    email: cleanEmail,
    password,
    options: {
      data: { full_name: cleanName },
      emailRedirectTo: `${window.location.origin}/`,
    },
  });

  if (error) {
    const msg = error.message.toLowerCase();
    if (msg.includes("already") || msg.includes("registered") || msg.includes("exists") || msg.includes("user_already")) {
      // Auto-fallback: try logging in with the provided credentials
      try { return await login(cleanEmail, password); }
      catch { throw new Error("This email is already in use. Please log in instead."); }
    }
    if (msg.includes("rate") || msg.includes("limit")) {
      throw new Error("Too many sign-up attempts. Please wait a minute and try again.");
    }
    if (msg.includes("invalid") && msg.includes("email")) {
      throw new Error("Please enter a valid email address.");
    }
    // the database trigger refuses throw-away mail providers (the form already catches the common ones)
    if (msg.includes("disposable")) throw new Error(DISPOSABLE_EMAIL_MESSAGE);
    if (msg.includes("database error saving new user")) throw new Error(SIGNUP_REFUSED_MESSAGE);
    throw new Error(error.message || "Sign-up failed. Please try again.");
  }

  if (!data.user) throw new Error("Sign-up failed. Try again.");

  // With email confirmation ON, Supabase answers an already-registered address with a fake user (no identities) and no session:
  // treat it like "already registered" instead of showing a code screen for a mail that was never sent.
  if (!data.session && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
    try { return await login(cleanEmail, password); }
    catch { throw new Error("This email is already in use. Please log in instead."); }
  }

  // With email confirmation ON there is no session until the code (or link) from the inbox is used.
  if (!data.session) return null;

  const s = sessionFromSupabaseUser(data.user);
  writeCachedSession(s);
  return s;
}

export async function login(email: string, password: string): Promise<Session> {
  const cleanEmail = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    throw new Error("Please enter a valid email address.");
  }
  const { data, error } = await supabase.auth.signInWithPassword({
    email: cleanEmail,
    password,
  });
  if (error) {
    const msg = error.message.toLowerCase();
    if (msg.includes("not found") || msg.includes("no user")) {
      throw new Error("No account found with this email.");
    }
    if (msg.includes("not confirmed")) {
      throw new Error("Please confirm your email first — check your inbox for the link.");
    }
    // Supabase intentionally returns a generic "invalid credentials" — surface it as wrong password.
    throw new Error("Incorrect password. Please try again.");
  }
  if (!data.user) throw new Error("Login failed.");
  const s = sessionFromSupabaseUser(data.user);
  writeCachedSession(s);
  return s;
}

/** Confirms the sign-up with the 6-digit code from the email and signs the person in. */
export async function verifyEmailCode(email: string, code: string): Promise<Session> {
  const token = code.replace(/\D/g, "");
  if (token.length < 6) throw new Error("Enter the verification code from the email.");
  const { data, error } = await supabase.auth.verifyOtp({ email: email.trim().toLowerCase(), token, type: "signup" });
  if (error) {
    const msg = error.message.toLowerCase();
    if (msg.includes("rate") || msg.includes("limit") || msg.includes("seconds")) {
      throw new Error("Too many attempts. Please wait a minute and try again.");
    }
    throw new Error("That code is wrong or has expired. Check the email, or request a new code.");
  }
  if (!data.user || !data.session) throw new Error("Verification failed. Please try again.");
  const s = sessionFromSupabaseUser(data.user);
  writeCachedSession(s);
  return s;
}

/** Re-sends the signup confirmation email (code + link). */
export async function resendConfirmation(email: string): Promise<void> {
  const { error } = await supabase.auth.resend({
    type: "signup",
    email: email.trim().toLowerCase(),
    options: { emailRedirectTo: `${window.location.origin}/` },
  });
  if (error) {
    const msg = error.message.toLowerCase();
    if (msg.includes("rate") || msg.includes("limit") || msg.includes("seconds")) {
      throw new Error("Please wait a minute before requesting another email.");
    }
    throw new Error("Could not resend the email. Please try again.");
  }
}

/** Sends a password recovery email via Supabase. Throws a friendly error on failure. */
export async function sendPasswordReset(email: string): Promise<void> {
  const cleanEmail = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    throw new Error("Please enter a valid email address.");
  }
  const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
    redirectTo: `${window.location.origin}/reset-password`,
  });
  if (error) {
    const msg = error.message.toLowerCase();
    if (msg.includes("rate") || msg.includes("limit")) {
      throw new Error("Too many reset attempts. Please wait a minute and try again.");
    }
    throw new Error("Could not send reset email. Please try again.");
  }
}

/** Updates the signed-in user's password (used by /reset-password after the recovery link). */
export async function updatePassword(newPassword: string): Promise<void> {
  if (newPassword.length < 6) throw new Error("Password must be at least 6 characters.");
  const { error } = await supabase.auth.updateUser({ password: newPassword });
  if (error) throw new Error(error.message || "Could not update password.");
}

export async function logout() {
  await supabase.auth.signOut();
  writeCachedSession(null);
}

export function onAuthChange(handler: () => void): () => void {
  window.addEventListener(EVT, handler);
  window.addEventListener("storage", handler);
  return () => {
    window.removeEventListener(EVT, handler);
    window.removeEventListener("storage", handler);
  };
}

/** Bootstraps the cached session from Supabase on app load and on any auth event.
 *  `onInitialResolved` fires exactly once after Supabase's first getSession() completes. */
export function startAuthSync(onInitialResolved?: () => void) {
  if (typeof window === "undefined") return () => {};
  let resolved = false;
  const markResolved = () => {
    if (resolved) return;
    resolved = true;
    try { onInitialResolved?.(); } catch {}
  };

  supabase.auth
    .getSession()
    .then(({ data, error }) => {
      if (error) {
        try { supabase.auth.signOut(); } catch {}
        writeCachedSession(null);
        return;
      }
      const u = data.session?.user;
      const cached = readCachedSession();
      if (u) {
        const next = sessionFromSupabaseUser(u);
        if (!cached || cached.userId !== next.userId) writeCachedSession(next);
      } else if (cached) {
        writeCachedSession(null);
      }
    })
    .catch(() => {
      try { supabase.auth.signOut(); } catch {}
      writeCachedSession(null);
    })
    .finally(markResolved);

  let sub: { subscription: { unsubscribe: () => void } } | null = null;
  try {
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT" || event === "TOKEN_REFRESHED" || event === "SIGNED_IN" || event === "INITIAL_SESSION" || event === "USER_UPDATED") {
        const u = session?.user;
        writeCachedSession(u ? sessionFromSupabaseUser(u) : null);
        if (event === "INITIAL_SESSION") markResolved();
      }
    });
    sub = data;
  } catch (e) {
    console.error("auth listener failed", e);
  }
  return () => { try { sub?.subscription.unsubscribe(); } catch {} };
}
