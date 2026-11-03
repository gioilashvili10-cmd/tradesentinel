// Cloud-backed auth (Supabase). Preserves the legacy synchronous Session
// surface that storage.ts and __root.tsx rely on: a JSON blob mirrored to
// the `ts-session-v1` localStorage key whose `userId` keys all per-user data.

import { supabase } from "@/integrations/supabase/client";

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
  if (s) localStorage.setItem(SESSION_KEY, JSON.stringify(s));
  else localStorage.removeItem(SESSION_KEY);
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

/** Re-fetches the user from the backend and rewrites the cached session.
 *  The profiles table name wins over auth metadata so a name saved on one
 *  device shows up on every device, even if metadata is stale. */
export async function refreshSession(): Promise<Session | null> {
  try {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) return readCachedSession();
    const next = sessionFromSupabaseUser(data.user);
    const { data: profile } = await supabase
      .from("profiles")
      .select("full_name, username, avatar_url")
      .eq("id", data.user.id)
      .maybeSingle();
    const profileName = (profile?.full_name || profile?.username || "").trim();
    if (profileName) next.fullName = profileName;
    if (profile?.avatar_url) next.avatarUrl = profile.avatar_url;
    writeCachedSession(next);
    return next;
  } catch {
    return readCachedSession();
  }
}

/** Resolves to the session, or `null` when the email must be confirmed first (a confirmation link was sent). */
export async function register(fullName: string, email: string, password: string): Promise<Session | null> {
  const cleanName = fullName.trim();
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanName) throw new Error("Full name is required.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) throw new Error("Please enter a valid email address.");
  if (password.length < 6) throw new Error("Password must be at least 6 characters.");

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
    throw new Error(error.message || "Sign-up failed. Please try again.");
  }

  if (!data.user) throw new Error("Sign-up failed. Try again.");

  // With email confirmation ON there is no session until the link in the inbox is opened.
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

/** Re-sends the signup confirmation link. */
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
        void refreshSession();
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
        if (u) void refreshSession();
        if (event === "INITIAL_SESSION") markResolved();
      }
    });
    sub = data;
  } catch (e) {
    console.error("auth listener failed", e);
  }
  return () => { try { sub?.subscription.unsubscribe(); } catch {} };
}
