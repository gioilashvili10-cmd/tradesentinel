// Local-only auth. Not production-grade — stores SHA-256 hashed passwords
// in localStorage. This is a client-side prototype/journal app.

import { migrateLegacyKeysTo } from "./storage";

export interface User {
  id: string;
  fullName: string;
  email: string;
  passwordHash: string;
  createdAt: string;
}

export interface Session {
  userId: string;
  fullName: string;
  email: string;
}

const USERS_KEY = "ts-auth-users-v1";
const SESSION_KEY = "ts-session-v1";
const EVT = "ts-auth-change";

const LEGACY_KEYS = [
  "trading-journal-trades-v1",
  "trading-journal-backtests-v1",
  "trading-journal-breath-count-v1",
  "trading-journal-rules-streak-v1",
  "trading-journal-tilt-until",
];

async function sha256(input: string): Promise<string> {
  const enc = new TextEncoder().encode(input);
  const buf = await crypto.subtle.digest("SHA-256", enc);
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function readUsers(): User[] {
  if (typeof window === "undefined") return [];
  try {
    return JSON.parse(localStorage.getItem(USERS_KEY) || "[]") as User[];
  } catch {
    return [];
  }
}

function writeUsers(users: User[]) {
  localStorage.setItem(USERS_KEY, JSON.stringify(users));
}

export function getSession(): Session | null {
  if (typeof window === "undefined") return null;
  try {
    return JSON.parse(localStorage.getItem(SESSION_KEY) || "null");
  } catch {
    return null;
  }
}

function setSession(s: Session | null) {
  if (s) localStorage.setItem(SESSION_KEY, JSON.stringify(s));
  else localStorage.removeItem(SESSION_KEY);
  window.dispatchEvent(new Event(EVT));
}

export async function register(fullName: string, email: string, password: string): Promise<Session> {
  const users = readUsers();
  const normalizedEmail = email.trim().toLowerCase();
  if (users.find((u) => u.email === normalizedEmail)) {
    throw new Error("An account with this email already exists.");
  }
  if (password.length < 6) throw new Error("Password must be at least 6 characters.");
  if (!fullName.trim()) throw new Error("Full name is required.");

  const isFirstUser = users.length === 0;
  const user: User = {
    id: crypto.randomUUID(),
    fullName: fullName.trim(),
    email: normalizedEmail,
    passwordHash: await sha256(password),
    createdAt: new Date().toISOString(),
  };
  users.push(user);
  writeUsers(users);

  // Migrate legacy data into the first registered user's namespace.
  if (isFirstUser) migrateLegacyKeysTo(user.id, LEGACY_KEYS);

  const session: Session = { userId: user.id, fullName: user.fullName, email: user.email };
  setSession(session);
  return session;
}

export async function login(email: string, password: string): Promise<Session> {
  const users = readUsers();
  const normalizedEmail = email.trim().toLowerCase();
  const user = users.find((u) => u.email === normalizedEmail);
  if (!user) throw new Error("No account found for this email.");
  const hash = await sha256(password);
  if (hash !== user.passwordHash) throw new Error("Incorrect password.");
  const session: Session = { userId: user.id, fullName: user.fullName, email: user.email };
  setSession(session);
  return session;
}

export function logout() {
  setSession(null);
}

export function onAuthChange(handler: () => void): () => void {
  window.addEventListener(EVT, handler);
  window.addEventListener("storage", handler);
  return () => {
    window.removeEventListener(EVT, handler);
    window.removeEventListener("storage", handler);
  };
}
