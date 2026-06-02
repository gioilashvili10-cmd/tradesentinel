// Cloud-backed auth (Supabase). Preserves the legacy synchronous Session
// surface that storage.ts and __root.tsx rely on: a JSON blob mirrored to
// the `ts-session-v1` localStorage key whose `userId` keys all per-user data.

import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable";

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

export async function register(fullName: string, email: string, password: string): Promise<Session> {
  const cleanName = fullName.trim();
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanName) throw new Error("Full name is required.");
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
      throw new Error("This email address is already in use. Please log in instead.");
    }
    if (msg.includes("weak") || msg.includes("pwned") || msg.includes("leaked")) {
      throw new Error("Password is too weak or has appeared in a known breach. Try a stronger one.");
    }
    if (msg.includes("rate") || msg.includes("limit")) {
      throw new Error("Too many sign-up attempts. Please wait a minute and try again.");
    }
    if (msg.includes("invalid") && msg.includes("email")) {
      throw new Error("That email address looks invalid. Please check and try again.");
    }
    throw new Error(error.message || "Sign-up failed. Please try again.");
  }

  if (!data.user) throw new Error("Sign-up failed. Try again.");

  // If email confirmation is required, there's no active session yet.
  if (!data.session) {
    throw new Error("Check your inbox to verify your email, then log in.");
  }

  const s = sessionFromSupabaseUser(data.user);
  writeCachedSession(s);
  return s;
}

export async function login(email: string, password: string): Promise<Session> {
  const { data, error } = await supabase.auth.signInWithPassword({
    email: email.trim().toLowerCase(),
    password,
  });
  if (error) {
    throw new Error("Invalid credentials: Incorrect email or password.");
  }
  if (!data.user) throw new Error("Login failed.");
  const s = sessionFromSupabaseUser(data.user);
  writeCachedSession(s);
  return s;
}

export async function loginWithGoogle(): Promise<void> {
  const result = await lovable.auth.signInWithOAuth("google", {
    redirect_uri: window.location.origin,
  });
  if (result.error) throw new Error(result.error.message || "Google sign-in failed.");
  // On success, the auth state listener below will populate the cached session.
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

/** Bootstraps the cached session from Supabase on app load and on any auth event. */
export function startAuthSync() {
  if (typeof window === "undefined") return () => {};
  supabase.auth
    .getSession()
    .then(({ data, error }) => {
      if (error) {
        // Corrupt token — clear and recover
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
    });

  let sub: { subscription: { unsubscribe: () => void } } | null = null;
  try {
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT" || event === "TOKEN_REFRESHED" || event === "SIGNED_IN" || event === "INITIAL_SESSION" || event === "USER_UPDATED") {
        const u = session?.user;
        writeCachedSession(u ? sessionFromSupabaseUser(u) : null);
      }
    });
    sub = data;
  } catch (e) {
    console.error("auth listener failed", e);
  }
  return () => { try { sub?.subscription.unsubscribe(); } catch {} };
}
