// Cloud-backed auth (Supabase). Preserves the legacy synchronous Session
// surface that storage.ts and __root.tsx rely on: a JSON blob mirrored to
// the `ts-session-v1` localStorage key whose `userId` keys all per-user data.

import { supabase } from "@/integrations/supabase/client";
import { clearLocalThemePrefs } from "@/lib/theme-preferences";
import { isAllowedSignupEmail, isDisposableEmail, DISPOSABLE_EMAIL_MESSAGE, SIGNUP_REFUSED_MESSAGE } from "@/lib/disposable-email";

export interface Session {
  userId: string;
  fullName: string;
  email: string;
  avatarUrl?: string | null;
  /** When the account was created (ISO). Lets the app tell a brand-new sign-up from a returning login. */
  createdAt?: string;
  /** True once the first-run welcome has been shown/dismissed for this account. */
  welcomed?: boolean;
  /** True once onboarding has been completed or skipped for this account. */
  onboarded?: boolean;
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

/**
 * Name and photo the user chose in Settings live under our own metadata keys (`ts_name`, `ts_avatar`) and in the
 * `profiles` row. Google/OAuth sign-in rewrites the provider keys (`full_name`, `name`, `avatar_url`, `picture`) from the
 * Google account on every login — that is what used to put the old name and photo back.
 * Priority: our own key > the profile row > whatever the provider says.
 */
function sessionFromSupabaseUser(
  user: { id: string; email?: string | null; created_at?: string | null; user_metadata?: Record<string, unknown> | null },
  profile?: { username?: string | null; full_name?: string | null; avatar_url?: string | null } | null,
): Session {
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);
  // The profile's username wins: it is the one the database keeps unique.
  const fullName =
    str(profile?.username) ||
    str(meta.ts_name) ||
    str(profile?.full_name) ||
    str(meta.full_name) ||
    str(meta.name) ||
    (user.email ? user.email.split("@")[0] : "Trader");
  // `ts_avatar === ""` is the explicit "I removed my photo" marker, so a provider picture does not come back.
  const avatarUrl =
    meta.ts_avatar === ""
      ? null
      : str(meta.ts_avatar) || str(profile?.avatar_url) || str(meta.avatar_url) || str(meta.picture) || null;
  let welcomedLocal = false;
  try {
    welcomedLocal = typeof window !== "undefined" && window.localStorage.getItem(`ts:welcomed:${user.id}`) === "1";
  } catch { /* storage blocked */ }
  let onboardedLocal = false;
  try {
    onboardedLocal = typeof window !== "undefined" && window.localStorage.getItem(`ts:onboarded:${user.id}`) === "1";
  } catch { /* storage blocked */ }
  return {
    userId: user.id,
    email: user.email ?? "",
    fullName,
    avatarUrl,
    createdAt: user.created_at ?? undefined,
    welcomed: meta.ts_welcomed === true || welcomedLocal,
    onboarded: meta.ts_onboarded === true || onboardedLocal,
  };
}

const sameSession = (a: Session | null, b: Session | null) =>
  !!a && !!b && a.userId === b.userId && a.email === b.email && a.fullName === b.fullName && (a.avatarUrl ?? null) === (b.avatarUrl ?? null) && a.createdAt === b.createdAt && !!a.welcomed === !!b.welcomed && !!a.onboarded === !!b.onboarded;

/** Make the cached session match this Supabase user, then refine it with the profile row (the saved source of truth). */
function commitUser(user: { id: string; email?: string | null; created_at?: string | null; user_metadata?: Record<string, unknown> | null }) {
  // Every auth event (token refresh, tab focus) lands here. Rebuilding from the account metadata alone would put the provider's
  // (Google) name and photo back for a moment and then swap them for the saved ones again — the name/photo flicker. So the
  // last known name/photo stands in for the profile row until the fresh row arrives.
  const prev = readCachedSession();
  const known = prev && prev.userId === user.id ? { username: prev.fullName, avatar_url: prev.avatarUrl } : null;
  const first = sessionFromSupabaseUser(user, known);
  if (!sameSession(prev, first)) writeCachedSession(first);
  // Not inside the auth callback itself: calling Supabase from there can dead-lock the client.
  setTimeout(() => {
    supabase
      .from("profiles")
      .select("username, full_name, avatar_url")
      .eq("id", user.id)
      .maybeSingle()
      .then(({ data }) => {
        if (!data) return;
        const next = sessionFromSupabaseUser(user, data);
        const cur = readCachedSession();
        if (cur && cur.userId === user.id && !sameSession(cur, next)) writeCachedSession(next);
      })
      .catch(() => {});
  }, 0);
}

/** Remember that this account has seen the first-run welcome (on this device at once, and on the account so no other device shows it). */
export async function markWelcomed(userId: string): Promise<void> {
  try { window.localStorage.setItem(`ts:welcomed:${userId}`, "1"); } catch { /* storage blocked */ }
  const cur = readCachedSession();
  if (cur && cur.userId === userId && !cur.welcomed) writeCachedSession({ ...cur, welcomed: true });
  try {
    await supabase.auth.updateUser({ data: { ts_welcomed: true } });
  } catch { /* offline: the local flag still stops it from showing again here */ }
}

/** Onboarding is over (finished or skipped). It also stands in for the old first-run welcome, so both flags are set together. */
export function markOnboarded(userId: string): void {
  try {
    window.localStorage.setItem(`ts:onboarded:${userId}`, "1");
    window.localStorage.setItem(`ts:welcomed:${userId}`, "1");
  } catch { /* storage blocked */ }
  const cur = readCachedSession();
  if (cur && cur.userId === userId) writeCachedSession({ ...cur, onboarded: true, welcomed: true });
  // not awaited: a slow network must not hold the person on the last screen (the local flags already apply)
  void supabase.auth.updateUser({ data: { ts_onboarded: true, ts_welcomed: true } }).catch(() => {});
}

export const USERNAME_TAKEN = "This username is taken";

/** Asks the database whether nobody else has this name. `true` when it cannot say: the database still refuses a copy on save. */
async function usernameFree(name: string): Promise<boolean> {
  try {
    const { data, error } = await (supabase as unknown as { rpc: (fn: string, args: Record<string, string>) => PromiseLike<{ data: unknown; error: unknown }> })
      .rpc("username_available", { p_username: name });
    return error ? true : data !== false;
  } catch {
    return true;
  }
}

/** Save the username. The profile row goes first, because that is where the database refuses a name somebody else has:
 *  a refused name must not be left behind on the account. */
export async function saveDisplayName(userId: string, email: string, name: string): Promise<void> {
  const clean = name.trim().replace(/\s+/g, " ");
  if (!(await usernameFree(clean))) throw new Error(USERNAME_TAKEN);
  const refused = (e: { code?: string; message: string }) => new Error(e.code === "23505" ? USERNAME_TAKEN : e.message);
  const row = { username: clean, full_name: clean, email };
  const { data: updated, error: updErr } = await supabase.from("profiles").update(row).eq("id", userId).select("id");
  if (updErr) throw refused(updErr);
  if (!updated?.length) {
    const { error: insErr } = await supabase.from("profiles").insert({ id: userId, ...row });
    if (insErr) throw refused(insErr);
  }
  const cur = readCachedSession();
  if (cur && cur.userId === userId) writeCachedSession({ ...cur, fullName: clean });
  // Kept on the account too, so the name is right before the profile row has loaded.
  const { error: metaErr } = await supabase.auth.updateUser({ data: { full_name: clean, ts_name: clean } });
  if (metaErr) throw metaErr;
}

/** Save (or with `null`, remove) the profile photo. `path` is the storage path inside the avatars bucket. */
export async function saveAvatarPath(userId: string, path: string | null): Promise<void> {
  const { error: metaErr } = await supabase.auth.updateUser({ data: { avatar_url: path, ts_avatar: path ?? "" } });
  if (metaErr) throw metaErr;
  await supabase.from("profiles").update({ avatar_url: path }).eq("id", userId);
}

/** Synchronous, cached session (last known). */
export function getSession(): Session | null {
  return readCachedSession();
}

/** Resolves to the session, or `null` when the email must be confirmed first (a confirmation link was sent). */
export async function register(fullName: string, email: string, password: string): Promise<Session | null> {
  const cleanName = fullName.trim().replace(/\s+/g, " ");
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanName) throw new Error("Username is required.");
  if (cleanName.length < 2 || cleanName.length > 40) throw new Error("Username must be 2–40 characters.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) throw new Error("Please enter a valid email address.");
  if (password.length < 6) throw new Error("Password must be at least 6 characters.");
  if (isDisposableEmail(cleanEmail)) throw new Error(DISPOSABLE_EMAIL_MESSAGE);
  if (!isAllowedSignupEmail(cleanEmail)) throw new Error(SIGNUP_REFUSED_MESSAGE);
  if (!(await usernameFree(cleanName))) {
    // Someone re-registering their own account is signed in rather than told their own name is taken.
    try { return await login(cleanEmail, password); }
    catch { throw new Error(USERNAME_TAKEN); }
  }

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
  // A stuck request must never leave the button spinning forever.
  const stuck = new Promise<never>((_, rej) => setTimeout(() => rej(new Error("This is taking too long. Check your connection and try again, or request a new reset link.")), 20000));
  const { error } = await Promise.race([supabase.auth.updateUser({ password: newPassword }), stuck]);
  if (error) {
    const m = (error.message || "").toLowerCase();
    if (m.includes("same") && m.includes("password")) throw new Error("Choose a password you have not used before.");
    if (m.includes("session") || m.includes("jwt") || m.includes("expired")) throw new Error("This reset link has expired. Request a new one from the sign-in page.");
    throw new Error(error.message || "Could not update password.");
  }
}

// From the moment "Sign out" is pressed until the sign-in page has loaded, the app on screen is left exactly as it is
// (under a cover). Reacting to the vanishing session rebuilt the current page signed-out for a moment (flicker), and a
// client-side redirect started loading just as the full reload cut it off ("This page didn't load").
let leaving = false;

/** A plain DOM cover, not part of React, so nothing happening underneath (re-renders, even an error) can show through. */
function coverForSignOut() {
  if (typeof document === "undefined") return;
  const cover = document.createElement("div");
  cover.setAttribute("role", "status");
  cover.setAttribute("aria-label", "Signing out");
  cover.style.cssText = "position:fixed;inset:0;z-index:2147483647;display:grid;place-items:center;background:var(--background,#0b0b0c);color:var(--foreground,#f5f5f4)";
  const ring = document.createElement("span");
  ring.style.cssText = "width:28px;height:28px;border-radius:50%;border:2px solid currentColor;border-right-color:transparent;opacity:.55";
  cover.appendChild(ring);
  document.body.appendChild(cover);
  ring.animate?.([{ transform: "rotate(0deg)" }, { transform: "rotate(360deg)" }], { duration: 700, iterations: Infinity });
  // "Back" can restore this frozen page from the browser's memory: load it fresh instead.
  window.addEventListener("pageshow", (e) => { if (e.persisted) window.location.reload(); });
}

export async function logout() {
  if (leaving) return;
  leaving = true;
  coverForSignOut();
  const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
  // Ask Supabase to end the session, but never let a slow or stuck request keep the user signed in.
  try {
    await Promise.race([supabase.auth.signOut(), wait(3000)]);
  } catch { /* handled below */ }
  // Whatever happened above, remove the saved session from this browser so it can't come back on reload.
  try {
    for (const k of Object.keys(localStorage)) {
      if (k.startsWith("sb-") && k.endsWith("-auth-token")) localStorage.removeItem(k);
    }
  } catch { /* storage blocked */ }
  writeCachedSession(null);
  // back to Realm Classic, so the next account here does not inherit this one's colours
  clearLocalThemePrefs();
  // A clean page load drops every in-memory leftover of the old session.
  if (typeof window !== "undefined") window.location.replace("/auth");
}

export function onAuthChange(handler: () => void): () => void {
  const listener = () => { if (!leaving) handler(); };
  window.addEventListener(EVT, listener);
  window.addEventListener("storage", listener);
  return () => {
    window.removeEventListener(EVT, listener);
    window.removeEventListener("storage", listener);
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
        commitUser(u);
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
        if (u) commitUser(u);
        else writeCachedSession(null);
        if (event === "INITIAL_SESSION") markResolved();
      }
    });
    sub = data;
  } catch (e) {
    console.error("auth listener failed", e);
  }
  return () => { try { sub?.subscription.unsubscribe(); } catch {} };
}
