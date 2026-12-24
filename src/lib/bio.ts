// Links pages (link-in-bio): the data shape, cleaning of everything a page can hold, and the calls to Supabase.
// A page row is written by its owner, so whatever comes back is treated as untrusted: every value goes through
// normalizeBio() before it is drawn (links are http/https/mailto only, media https only, colours #rrggbb only).
import { supabase } from "@/integrations/supabase/client";
import { platformFor, type Platform } from "@/lib/platforms";

export const BIO_BUCKET = "bio-media";

export const LINK_ICONS = ["auto", "link", "journal", "chart", "chat", "x", "video", "camera", "music", "send", "live", "code", "mail", "shop", "star"] as const;
/** a generic drawing, or a platform from src/lib/platforms.ts ("p-…") */
export type LinkIcon = (typeof LINK_ICONS)[number] | `p-${string}`;

export type BioBlock =
  | { id: string; type: "link"; title: string; url: string; icon: LinkIcon; display: "button" | "icon"; hidden: boolean }
  | { id: string; type: "stats"; title: string; accountId: string | null; winRate: boolean; today: boolean; chart: boolean; hidden: boolean }
  | { id: string; type: "text"; title: string; hidden: boolean };

export const BACKGROUNDS = ["liquid", "midnight", "aurora", "ember", "paper", "image", "video"] as const;
export const PARTICLES = ["none", "snow", "stars", "embers"] as const;
export const NAME_FX = ["none", "glow", "shimmer", "rainbow"] as const;

export interface BioLook {
  bg: (typeof BACKGROUNDS)[number];
  bgUrl: string;
  dim: number;
  accent: string;
  glass: number;
  blur: number;
  radius: number;
  particles: (typeof PARTICLES)[number];
  nameFx: (typeof NAME_FX)[number];
  typewriter: boolean;
  tilt: boolean;
  trail: boolean;
  enter: boolean;
  enterText: string;
  music: string;
  showViews: boolean;
  /** Big title on the page: @username (otherwise the name). */
  atTitle: boolean;
}

export interface BioData {
  name: string;
  bio: string;
  avatar: string;
  /** Owner's time zone, so "today" on the stats widget means their day. */
  tz: string;
  blocks: BioBlock[];
  look: BioLook;
}

export interface BioStats {
  trades: number;
  winRate: number | null;
  today: number | null;
  /** Shape of the last trades' running total, scaled 0..1. Never the amounts. */
  curve: number[] | null;
}

export interface PublicBio {
  handle: string;
  published: boolean;
  views: number;
  data: BioData;
  stats: Record<string, BioStats>;
}

export const DEFAULT_LOOK: BioLook = {
  bg: "liquid", bgUrl: "", dim: 20, accent: "#8b8cf8", glass: 45, blur: 22, radius: 26,
  particles: "none", nameFx: "none", typewriter: false, tilt: true, trail: false,
  enter: false, enterText: "click to enter", music: "", showViews: true, atTitle: true,
};

export const newId = () => Math.random().toString(36).slice(2, 10);

export const cleanHandle = (s: string) => s.toLowerCase().replace(/[^a-z0-9_.-]/g, "").slice(0, 30);

export function handleProblem(h: string): string | null {
  if (h.length < 3) return "At least 3 characters";
  if (["realm", "tradesentinel", "sentinel", "admin", "administrator", "support", "official", "help", "staff", "moderator", "team", "security", "billing"].includes(h)) return "That name is reserved";
  return null;
}

// Georgian letters in Latin, so a Georgian username still makes a readable address.
const KA: Record<string, string> = Object.fromEntries(
  [..."აბგდევზთიკლმნოპჟრსტუფქღყშჩცძწჭხჯჰ"].map((c, i) => [c, "a b g d e v z t i k l m n o p zh r s t u p k gh q sh ch ts dz ts ch kh j h".split(" ")[i]]),
);

/** The page address that belongs to an account: its username (the one set in Settings), written the way a URL allows.
 *  It is not chosen here. Falls back to the email name only when the username has no letters a URL can carry. */
export function handleFor(username: string, email: string, userId: string): string {
  const id = userId.replace(/[^a-z0-9]/gi, "").slice(0, 4).toLowerCase();
  for (const raw of [username, email.split("@")[0] ?? ""]) {
    const h = cleanHandle([...raw].map((c) => KA[c] ?? c).join(""));
    if (!h) continue;
    return handleProblem(h) ? `${h}-${id}` : h; // too short or a reserved word
  }
  return `trader-${id}`;
}

/** Someone else already has that address (two accounts with the same name): the same name with a short tail. */
export const handleWithTail = (handle: string, userId: string) => `${handle.slice(0, 25)}-${userId.replace(/[^a-z0-9]/gi, "").slice(0, 4).toLowerCase()}`;

/** Moves an existing page to a new address, leaving what is on it alone. */
export async function renameMyBio(userId: string, handle: string): Promise<boolean> {
  const { error } = await db().from("bio_pages").update({ handle }).eq("user_id", userId);
  return !error;
}

/** A link a visitor may be sent to, or "" when it isn't one. */
export function safeUrl(raw: unknown): string {
  if (typeof raw !== "string") return "";
  let s = raw.trim().slice(0, 500);
  if (!s) return "";
  if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) s = /^[^\s/@]+@[^\s/@]+\.[^\s/@]+$/.test(s) ? `mailto:${s}` : `https://${s}`;
  try {
    const u = new URL(s);
    if (u.protocol === "mailto:") return u.href;
    if ((u.protocol === "https:" || u.protocol === "http:") && u.hostname.includes(".")) return u.href;
  } catch { /* not a link */ }
  return "";
}

const isAddress = (raw: string, p: Platform) => {
  const low = raw.toLowerCase();
  return /^[a-z][a-z0-9+.-]*:/.test(low) || low.includes("/") || low.startsWith("www.") || p.hosts.some((h) => low === h || low.endsWith("." + h));
};

/** Where a link leads. For a platform link a bare username is enough: "giorgi" on Instagram → instagram.com/giorgi. */
export function linkHref(value: unknown, icon: unknown): string {
  const raw = typeof value === "string" ? value.trim() : "";
  const p = platformFor(icon);
  if (!raw || !p?.base || isAddress(raw, p)) return safeUrl(raw);
  let name = raw.replace(/^@/, "");
  if (p.key === "p-whatsapp") name = name.replace(/[\s()+-]/g, "");
  return /^[\p{L}\p{N}_.~-]{1,80}$/u.test(name) ? safeUrl(p.base + encodeURIComponent(name)) : "";
}

/** Pictures, video and music: https only. */
export function safeMedia(raw: unknown): string {
  const u = safeUrl(raw);
  return u.startsWith("https://") ? u : "";
}

const str = (v: unknown, max: number, fallback = "") => (typeof v === "string" ? v.slice(0, max) : fallback);
const bool = (v: unknown, fallback: boolean) => (typeof v === "boolean" ? v : fallback);
const num = (v: unknown, min: number, max: number, fallback: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback);
const one = <T extends string>(v: unknown, list: readonly T[], fallback: T): T => (list.includes(v as T) ? (v as T) : fallback);

/** `strict` (the public page) cleans links; the editor keeps what is being typed. */
export function normalizeBio(raw: unknown, strict = true): BioData {
  const d = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const l = (d.look && typeof d.look === "object" ? d.look : {}) as Record<string, unknown>;
  const blocks: BioBlock[] = [];
  for (const item of Array.isArray(d.blocks) ? d.blocks.slice(0, 40) : []) {
    const b = (item && typeof item === "object" ? item : {}) as Record<string, unknown>;
    const id = str(b.id, 24) || newId();
    const title = str(b.title, 80);
    const hidden = b.hidden === true;
    if (b.type === "link") {
      blocks.push({ id, type: "link", title, hidden, url: strict ? linkHref(b.url, b.icon) : str(b.url, 500), icon: platformFor(b.icon) ? (b.icon as LinkIcon) : one<LinkIcon>(b.icon, LINK_ICONS, "auto"), display: b.display === "icon" ? "icon" : "button" });
    } else if (b.type === "stats") {
      blocks.push({ id, type: "stats", title, hidden, accountId: str(b.accountId, 60) || null, winRate: b.winRate === true, today: b.today === true, chart: b.chart === true });
    } else if (b.type === "text") {
      blocks.push({ id, type: "text", title, hidden });
    }
  }
  const accent = str(l.accent, 7);
  return {
    name: str(d.name, 60),
    bio: str(d.bio, 180),
    avatar: safeMedia(d.avatar),
    tz: str(d.tz, 60, "UTC"),
    blocks,
    look: {
      bg: one(l.bg, BACKGROUNDS, DEFAULT_LOOK.bg),
      bgUrl: strict ? safeMedia(l.bgUrl) : str(l.bgUrl, 500),
      dim: num(l.dim, 0, 80, DEFAULT_LOOK.dim),
      accent: /^#[0-9a-f]{6}$/i.test(accent) ? accent : DEFAULT_LOOK.accent,
      glass: num(l.glass, 0, 100, DEFAULT_LOOK.glass),
      blur: num(l.blur, 0, 40, DEFAULT_LOOK.blur),
      radius: num(l.radius, 0, 40, DEFAULT_LOOK.radius),
      particles: one(l.particles, PARTICLES, DEFAULT_LOOK.particles),
      nameFx: one(l.nameFx, NAME_FX, DEFAULT_LOOK.nameFx),
      typewriter: bool(l.typewriter, DEFAULT_LOOK.typewriter),
      tilt: bool(l.tilt, DEFAULT_LOOK.tilt),
      trail: bool(l.trail, DEFAULT_LOOK.trail),
      enter: bool(l.enter, DEFAULT_LOOK.enter),
      enterText: str(l.enterText, 40, DEFAULT_LOOK.enterText),
      music: strict ? safeMedia(l.music) : str(l.music, 500),
      showViews: bool(l.showViews, DEFAULT_LOOK.showViews),
      atTitle: bool(l.atTitle, DEFAULT_LOOK.atTitle),
    },
  };
}

function normalizePublic(raw: unknown): PublicBio | null {
  const r = raw as Partial<PublicBio> | null;
  if (!r || typeof r !== "object" || typeof r.handle !== "string") return null;
  return { handle: r.handle, published: !!r.published, views: Number(r.views) || 0, data: normalizeBio(r.data), stats: (r.stats && typeof r.stats === "object" ? r.stats : {}) as Record<string, BioStats> };
}

/** The published page as any visitor gets it (no session involved, so it also works while the server renders). */
export async function fetchPublicBio(handle: string): Promise<PublicBio | null> {
  const h = cleanHandle(handle);
  const url = import.meta.env.VITE_SUPABASE_URL;
  const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!h || !url || !key) return null;
  try {
    const res = await fetch(`${url}/rest/v1/rpc/get_bio_page`, {
      method: "POST",
      headers: { apikey: key, "Content-Type": "application/json" },
      body: JSON.stringify({ p_handle: h }),
      signal: AbortSignal.timeout(6000),
    });
    return res.ok ? normalizePublic(await res.json()) : null;
  } catch {
    return null;
  }
}

/* The bio_pages table is newer than the generated database types. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = () => supabase as any;

/** Same as fetchPublicBio but with the viewer's session: lets an owner open their own draft. */
export async function fetchBioSignedIn(handle: string): Promise<PublicBio | null> {
  try {
    const { data, error } = await db().rpc("get_bio_page", { p_handle: cleanHandle(handle) });
    return error ? null : normalizePublic(data);
  } catch {
    return null;
  }
}

export async function bumpBioView(handle: string): Promise<void> {
  try {
    const key = `bio:seen:${handle}`;
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, "1");
  } catch { /* storage blocked: count the view */ }
  try {
    await db().rpc("bump_bio_view", { p_handle: handle });
  } catch { /* a missed view is fine */ }
}

export interface MyBio { handle: string; published: boolean; data: BioData; views: number }

/** `ready: false` = the database part isn't set up yet (the migration has not been run). */
export async function loadMyBio(userId: string): Promise<{ ready: boolean; row: MyBio | null; error?: string }> {
  const { data, error } = await db().from("bio_pages").select("handle,published,data,views").eq("user_id", userId).maybeSingle();
  if (error) {
    const missing = error.code === "PGRST205" || error.code === "42P01" || /bio_pages/i.test(error.message ?? "");
    return { ready: !missing, row: null, error: error.message };
  }
  return { ready: true, row: data ? { handle: data.handle, published: !!data.published, views: Number(data.views) || 0, data: normalizeBio(data.data, false) } : null };
}

export async function saveMyBio(userId: string, page: { handle: string; published: boolean; data: BioData }): Promise<void> {
  const body = { handle: page.handle, published: page.published, data: page.data };
  const updated = await db().from("bio_pages").update(body).eq("user_id", userId).select("user_id");
  let error = updated.error;
  if (!error && !updated.data?.length) error = (await db().from("bio_pages").insert({ user_id: userId, ...body })).error;
  if (!error) return;
  if (error.code === "23505") throw new Error("That username is already taken");
  if (error.code === "23514") throw new Error("That username can't be used");
  if (error.code === "PGRST205" || error.code === "42P01") throw new Error("Publishing isn't set up yet");
  throw new Error(error.message || "Couldn't save");
}

export async function handleAvailable(handle: string): Promise<boolean | null> {
  const { data, error } = await db().rpc("bio_handle_available", { p_handle: handle });
  return error ? null : !!data;
}

async function shrinkImage(file: File, max: number): Promise<Blob> {
  if (file.type === "image/gif") return file; // keep the animation
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * k);
  c.height = Math.round(bmp.height * k);
  c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error("Couldn't read that picture"))), "image/webp", 0.86));
}

export async function uploadBioMedia(userId: string, file: File, kind: "avatar" | "image" | "video" | "music"): Promise<string> {
  const wanted = kind === "video" ? /^video\/(mp4|webm)$/ : kind === "music" ? /^audio\/(mpeg|mp4|ogg|wav)$/ : /^image\/(png|jpeg|webp|gif)$/;
  if (!wanted.test(file.type)) throw new Error(kind === "video" ? "Use an MP4 or WebM video" : kind === "music" ? "Use an MP3, M4A, OGG or WAV file" : "Use a PNG, JPG, WebP or GIF picture");
  const blob: Blob = kind === "avatar" ? await shrinkImage(file, 512) : kind === "image" ? await shrinkImage(file, 2400) : file;
  if (blob.size > 20 * 1024 * 1024) throw new Error("That file is over 20 MB");
  const ext = blob.type.split("/")[1].replace("mpeg", "mp3").replace("jpeg", "jpg");
  const path = `${userId}/${kind}-${Date.now()}-${newId()}.${ext}`;
  const { error } = await supabase.storage.from(BIO_BUCKET).upload(path, blob, { contentType: blob.type });
  if (error) throw new Error(/bucket not found/i.test(error.message) ? "Uploads aren't set up yet" : error.message);
  return supabase.storage.from(BIO_BUCKET).getPublicUrl(path).data.publicUrl;
}
