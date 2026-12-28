import { useSyncExternalStore } from "react";
import { supabase } from "@/integrations/supabase/client";
import { getActiveUserId, syncedSet } from "./storage";

/**
 * Custom app background: a photo, an animated image, or a muted looping video.
 * The settings are mirrored to the account (kvSync, key `ts:app-bg:v1`). An uploaded file is kept in IndexedDB on this
 * device for instant start-up AND copied to the account's private storage folder, so every other device
 * downloads it once and then shows it from its own cache. Files over SYNC_MAX_MB stay on this device only.
 */

export type BgKind = "none" | "photo" | "video";
export type BgSource = "file" | "url" | "template";

/** Ready-made backgrounds shipped with the app: looping videos (public/backgrounds) and a still photo. */
export const BG_TEMPLATES = [
  { id: "cosmic-void", name: "Cosmic Void", src: "/backgrounds/cosmic-void.mp4", hd: "/backgrounds/cosmic-void-1080.mp4", poster: "/backgrounds/cosmic-void.webp" },
  { id: "dot-matrix", name: "Dot Matrix", src: "/backgrounds/dot-matrix.mp4", hd: "/backgrounds/dot-matrix-1080.mp4", poster: "/backgrounds/dot-matrix.webp" },
  { id: "storm-front", name: "Storm Front", src: "/backgrounds/storm-front.mp4", hd: "/backgrounds/storm-front-1080.mp4", poster: "/backgrounds/storm-front.webp" },
  { id: "snow", name: "Snow Panorama", src: "/landing/winter-4k.webp", hd: "/landing/winter-2k.webp", poster: "/landing/winter-1k.webp", photo: true },
] as const;
export type BgTemplateId = (typeof BG_TEMPLATES)[number]["id"];
const templateById = (id: string) => BG_TEMPLATES.find((t) => t.id === id);

/** Resolution of the built-in videos. Per device (a phone shouldn't inherit a desktop's 4K): phones and tablets start on 1080p. */
export type BgQuality = "4k" | "1080";
const QKEY = "ts:app-bg-quality:v1";
function readQuality(): BgQuality {
  try {
    const v = window.localStorage.getItem(QKEY);
    if (v === "4k" || v === "1080") return v;
  } catch { /* storage unavailable */ }
  const small = typeof window !== "undefined" && !!window.matchMedia?.("(pointer: coarse), (max-width: 900px)").matches;
  return small ? "1080" : "4k";
}

export interface AppBgPrefs {
  kind: BgKind;
  source: BgSource;
  /** Remote address when source = "url". */
  url: string;
  /** Which ready-made background when source = "template". */
  template: string;
  /** Name of the uploaded file, for display. */
  fileName: string;
  /** Identifies one uploaded file, so another device knows when its cached copy is out of date. */
  fileId: string;
  /** Darkening laid over the media, 0–90 (%). Keeps cards readable. */
  dim: number;
  /** Blur of the media in px, 0–24. */
  blur: number;
}

export const BG_LIMITS = { photoMB: 25, videoMB: 150 };
/** Largest file copied to the account (the storage service rejects bigger uploads). */
export const SYNC_MAX_MB = 45;
export type BgSync = "idle" | "uploading" | "downloading" | "synced" | "local";

const KEY = "ts:app-bg:v1";
const EVT = "ts:app-bg-change";
const DB_NAME = "ts-app-bg";
const STORE = "media";

export const BG_DEFAULTS: AppBgPrefs = { kind: "none", source: "file", url: "", template: "", fileName: "", fileId: "", dim: 45, blur: 0 };

const clamp = (n: unknown, lo: number, hi: number, fb: number) =>
  typeof n === "number" && Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : fb;

function sanitize(raw: unknown): AppBgPrefs {
  const r = (raw ?? {}) as Partial<AppBgPrefs>;
  const kind: BgKind = r.kind === "photo" || r.kind === "video" ? r.kind : "none";
  return {
    kind,
    source: r.source === "url" ? "url" : r.source === "template" && templateById(String(r.template)) ? "template" : "file",
    url: typeof r.url === "string" && /^https?:\/\//i.test(r.url) ? r.url : "",
    template: typeof r.template === "string" && templateById(r.template) ? r.template : "",
    fileName: typeof r.fileName === "string" ? r.fileName.slice(0, 120) : "",
    fileId: typeof r.fileId === "string" ? r.fileId.slice(0, 40) : "",
    dim: clamp(r.dim, 0, 90, BG_DEFAULTS.dim),
    blur: clamp(r.blur, 0, 24, BG_DEFAULTS.blur),
  };
}

let prefs: AppBgPrefs = BG_DEFAULTS;
let fileUrl = ""; // object URL of the stored file for this tab
let fileError = "";
let loaded = false;
let settled = false; // the saved background has been looked up (and its file found, if there is one)
export const isAppBgSettled = () => settled;
let syncState: BgSync = "idle";
let syncNote = "";
let quality: BgQuality = "4k";
let snapshot = { prefs, fileUrl, fileError, syncState, syncNote, quality };

function publish() {
  snapshot = { prefs, fileUrl, fileError, syncState, syncNote, quality };
  window.dispatchEvent(new Event(EVT));
}

function persist() {
  // syncedSet writes localStorage and tells kvSync, which mirrors the settings to the account
  try {
    syncedSet(KEY, JSON.stringify(prefs));
  } catch {
    /* storage unavailable */
  }
}

const newFileId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

/* ---- IndexedDB (single record) ---- */
function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function dbPut(blob: Blob, id: string): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(blob, "current");
    tx.objectStore(STORE).put(id, "currentId");
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
  db.close();
}
async function dbGet(): Promise<{ blob: Blob; id: string } | null> {
  const db = await openDb();
  const out = await new Promise<{ blob: Blob | null; id: string }>((resolve, reject) => {
    const st = db.transaction(STORE, "readonly").objectStore(STORE);
    const a = st.get("current");
    const b = st.get("currentId");
    let blob: Blob | null = null;
    a.onsuccess = () => { blob = (a.result as Blob | undefined) ?? null; };
    b.onsuccess = () => resolve({ blob, id: typeof b.result === "string" ? b.result : "" });
    a.onerror = b.onerror = () => reject(a.error ?? b.error);
  });
  db.close();
  return out.blob ? { blob: out.blob, id: out.id } : null;
}
async function dbClear(): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).delete("current");
      tx.objectStore(STORE).delete("currentId");
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
    db.close();
  } catch {
    /* nothing stored */
  }
}

function setFileUrl(blob: Blob | null) {
  if (fileUrl) URL.revokeObjectURL(fileUrl);
  fileUrl = blob ? URL.createObjectURL(blob) : "";
}

/* ---- the account's copy (private folder of the existing per-user storage bucket) ---- */
const BUCKET = "avatars"; // private bucket whose policies already limit every user to their own <uid>/ folder
const remotePath = (uid: string) => `${uid}/background/current`;
let seq = 0; // a newer upload / removal / download makes older ones stop

async function uploadRemote(file: Blob, kind: BgKind, id: string, mine: number) {
  const uid = getActiveUserId();
  if (!uid) { syncState = "local"; syncNote = "Sign in to keep this background on your other devices."; publish(); return; }
  if (file.size > SYNC_MAX_MB * 1024 * 1024) {
    syncState = "local";
    syncNote = `Over ${SYNC_MAX_MB} MB, so it stays on this device only. Use a smaller file to see it on your other devices.`;
    publish();
    return;
  }
  syncState = "uploading"; syncNote = ""; publish();
  try {
    const { error } = await supabase.storage.from(BUCKET).upload(remotePath(uid), file, {
      upsert: true,
      contentType: file.type || (kind === "video" ? "video/mp4" : "image/jpeg"),
      cacheControl: "3600",
    });
    if (mine !== seq) return;
    if (error) throw error;
    syncState = "synced"; syncNote = "";
    publish();
  } catch {
    if (mine !== seq) return;
    syncState = "local";
    syncNote = "Couldn’t copy it to your account right now, so it only shows on this device.";
    publish();
  }
}

async function removeRemote() {
  const uid = getActiveUserId();
  if (!uid) return;
  try { await supabase.storage.from(BUCKET).remove([remotePath(uid)]); } catch { /* nothing there */ }
}

/** Fetch the account's copy onto this device. Resolves false when there is none or it can't be reached. */
async function downloadRemote(id: string, mine: number): Promise<boolean> {
  const uid = getActiveUserId();
  if (!uid) return false;
  syncState = "downloading"; syncNote = ""; publish();
  try {
    const { data, error } = await supabase.storage.from(BUCKET).download(remotePath(uid));
    if (mine !== seq) return false;
    if (error || !data) throw error ?? new Error("empty");
    await dbPut(data, id);
    if (mine !== seq) return false;
    setFileUrl(data);
    syncState = "synced"; syncNote = "";
    publish();
    return true;
  } catch {
    if (mine !== seq) return false;
    syncState = "idle"; syncNote = "";
    publish();
    return false;
  }
}

/** Make this device's cached file match the settings: use the local copy when it is the right one, else fetch the account's. */
async function reconcile() {
  if (prefs.kind === "none" || prefs.source !== "file") {
    if (fileUrl) { setFileUrl(null); publish(); }
    return;
  }
  const mine = ++seq;
  let local: { blob: Blob; id: string } | null = null;
  try { local = await dbGet(); } catch { /* unreadable cache */ }
  if (mine !== seq) return;
  // an older build stored files without an id: treat the cached file as current
  if (local && (!prefs.fileId || !local.id || local.id === prefs.fileId)) {
    if (!fileUrl) setFileUrl(local.blob);
    publish();
    return;
  }
  if (await downloadRemote(prefs.fileId, mine)) return;
  if (mine !== seq) return;
  // the account's copy can't be reached (offline / signed out): an older cached file is better than none
  if (local) setFileUrl(local.blob);
  else setFileUrl(null); // nothing here and nothing in the account: plain background, but the setting is kept
  publish();
}

/** Read the saved background once per tab. Safe to call many times. */
export async function loadAppBg(): Promise<void> {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  quality = readQuality();
  window.addEventListener("ts-kv-updated", (e) => {
    const keys = (e as CustomEvent<{ keys?: string[] }>).detail?.keys ?? [];
    if (!keys.includes(KEY)) return;
    try {
      const raw = window.localStorage.getItem(KEY);
      prefs = raw ? sanitize(JSON.parse(raw)) : BG_DEFAULTS;
    } catch { /* keep what we have */ }
    void reconcile().then(publish);
  });
  try {
    const raw = window.localStorage.getItem(KEY);
    prefs = raw ? sanitize(JSON.parse(raw)) : BG_DEFAULTS;
  } catch {
    prefs = BG_DEFAULTS;
  }
  publish();
  try {
    await reconcile();
  } finally {
    settled = true;
  }
  publish();
}

export function updateAppBg(patch: Partial<AppBgPrefs>) {
  prefs = sanitize({ ...prefs, ...patch });
  persist();
  publish();
}

const VIDEO_EXT = /\.(mp4|m4v|mov|webm|ogv)(\?|#|$)/i;

export function kindFromMime(type: string, name: string): BgKind {
  if (type.startsWith("video/") || VIDEO_EXT.test(name)) return "video";
  if (type.startsWith("image/")) return "photo";
  return "none";
}

/** Save an uploaded photo / video. Returns an error message or null. */
export async function setAppBgFile(file: File): Promise<string | null> {
  const kind = kindFromMime(file.type, file.name);
  if (kind === "none") return "Choose a photo (JPG, PNG, WebP, GIF) or a video (MP4, WebM, MOV).";
  if (/heic|heif/i.test(file.type) || /\.(heic|heif)$/i.test(file.name)) return "HEIC photos aren’t supported by browsers — export it as JPG, or use the Live Photo’s video (MOV/MP4).";
  const maxMB = kind === "video" ? BG_LIMITS.videoMB : BG_LIMITS.photoMB;
  if (file.size > maxMB * 1024 * 1024) return `That file is too large — keep ${kind === "video" ? "videos" : "photos"} under ${maxMB} MB.`;
  const id = newFileId();
  try {
    await dbPut(file, id);
  } catch {
    return "Couldn’t store the file on this device (private window or no space left).";
  }
  const mine = ++seq;
  setFileUrl(file);
  fileError = "";
  prefs = sanitize({ ...prefs, kind, source: "file", url: "", template: "", fileName: file.name, fileId: id });
  persist();
  publish();
  void uploadRemote(file, kind, id, mine); // copy to the account in the background
  return null;
}

/** Use a link to a photo or video. Returns an error message or null. */
export function setAppBgUrl(raw: string): string | null {
  const url = raw.trim();
  if (!/^https?:\/\//i.test(url)) return "Paste a full link that starts with https://";
  const kind = kindFromMime("", url) === "video" ? "video" : "photo";
  void dbClear();
  void removeRemote();
  seq++;
  setFileUrl(null);
  fileError = "";
  syncState = "idle"; syncNote = "";
  prefs = sanitize({ ...prefs, kind, source: "url", url, template: "", fileName: "", fileId: "" });
  persist();
  publish();
  return null;
}

export function setAppBgQuality(q: BgQuality) {
  quality = q;
  try { window.localStorage.setItem(QKEY, q); } catch { /* storage unavailable */ }
  publish();
}

/** Use one of the built-in backgrounds. */
export function setAppBgTemplate(id: string): string | null {
  if (!templateById(id)) return "That background isn’t available.";
  void dbClear();
  void removeRemote();
  seq++;
  setFileUrl(null);
  fileError = "";
  syncState = "idle"; syncNote = "";
  prefs = sanitize({ ...prefs, kind: "photo" in templateById(id)! ? "photo" : "video", source: "template", template: id, url: "", fileName: "", fileId: "" });
  persist();
  publish();
  return null;
}

export async function clearAppBg() {
  seq++;
  await dbClear();
  void removeRemote();
  setFileUrl(null);
  fileError = "";
  syncState = "idle"; syncNote = "";
  prefs = sanitize({ ...prefs, kind: "none", url: "", template: "", fileName: "", fileId: "" });
  persist();
  publish();
}

export function reportAppBgError(msg: string) {
  fileError = msg;
  publish();
}

const subscribe = (cb: () => void) => {
  window.addEventListener(EVT, cb);
  return () => window.removeEventListener(EVT, cb);
};
const getSnapshot = () => snapshot;
const getServerSnapshot = () => snapshot;

export function useAppBg() {
  const s = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  return {
    ...s.prefs,
    /** Address the browser should load, or "" when nothing is set. */
    src: s.prefs.kind === "none" ? "" : s.prefs.source === "url" ? s.prefs.url : s.prefs.source === "template" ? (s.quality === "1080" ? templateById(s.prefs.template)?.hd : templateById(s.prefs.template)?.src) ?? "" : s.fileUrl,
    error: s.fileError,
    quality: s.quality,
    sync: s.syncState,
    syncNote: s.syncNote,
  };
}
