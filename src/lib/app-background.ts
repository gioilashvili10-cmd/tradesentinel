import { useSyncExternalStore } from "react";

/**
 * Custom app background: a photo, an animated image, or a muted looping video.
 * Settings live in localStorage; an uploaded file lives in IndexedDB on this device (videos are too big to sync),
 * a pasted link is only remembered as text.
 */

export type BgKind = "none" | "photo" | "video";
export type BgSource = "file" | "url";

export interface AppBgPrefs {
  kind: BgKind;
  source: BgSource;
  /** Remote address when source = "url". */
  url: string;
  /** Name of the uploaded file, for display. */
  fileName: string;
  /** Darkening laid over the media, 0–90 (%). Keeps cards readable. */
  dim: number;
  /** Blur of the media in px, 0–24. */
  blur: number;
}

export const BG_LIMITS = { photoMB: 25, videoMB: 150 };

const KEY = "ts:app-bg:v1";
const EVT = "ts:app-bg-change";
const DB_NAME = "ts-app-bg";
const STORE = "media";

export const BG_DEFAULTS: AppBgPrefs = { kind: "none", source: "file", url: "", fileName: "", dim: 45, blur: 0 };

const clamp = (n: unknown, lo: number, hi: number, fb: number) =>
  typeof n === "number" && Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : fb;

function sanitize(raw: unknown): AppBgPrefs {
  const r = (raw ?? {}) as Partial<AppBgPrefs>;
  const kind: BgKind = r.kind === "photo" || r.kind === "video" ? r.kind : "none";
  return {
    kind,
    source: r.source === "url" ? "url" : "file",
    url: typeof r.url === "string" && /^https?:\/\//i.test(r.url) ? r.url : "",
    fileName: typeof r.fileName === "string" ? r.fileName.slice(0, 120) : "",
    dim: clamp(r.dim, 0, 90, BG_DEFAULTS.dim),
    blur: clamp(r.blur, 0, 24, BG_DEFAULTS.blur),
  };
}

let prefs: AppBgPrefs = BG_DEFAULTS;
let fileUrl = ""; // object URL of the stored file for this tab
let fileError = "";
let loaded = false;
let snapshot = { prefs, fileUrl, fileError };

function publish() {
  snapshot = { prefs, fileUrl, fileError };
  window.dispatchEvent(new Event(EVT));
}

function persist() {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(prefs));
  } catch {
    /* storage unavailable */
  }
}

/* ---- IndexedDB (single record) ---- */
function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function dbPut(blob: Blob): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(blob, "current");
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
  db.close();
}
async function dbGet(): Promise<Blob | null> {
  const db = await openDb();
  const blob = await new Promise<Blob | null>((resolve, reject) => {
    const req = db.transaction(STORE, "readonly").objectStore(STORE).get("current");
    req.onsuccess = () => resolve((req.result as Blob | undefined) ?? null);
    req.onerror = () => reject(req.error);
  });
  db.close();
  return blob;
}
async function dbClear(): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).delete("current");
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

/** Read the saved background once per tab. Safe to call many times. */
export async function loadAppBg(): Promise<void> {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  try {
    const raw = window.localStorage.getItem(KEY);
    prefs = raw ? sanitize(JSON.parse(raw)) : BG_DEFAULTS;
  } catch {
    prefs = BG_DEFAULTS;
  }
  if (prefs.kind !== "none" && prefs.source === "file") {
    try {
      const blob = await dbGet();
      if (blob) setFileUrl(blob);
      else {
        // the file is gone (browser cleared site data): fall back to the plain background
        prefs = { ...prefs, kind: "none" };
        persist();
      }
    } catch {
      prefs = { ...prefs, kind: "none" };
    }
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
  try {
    await dbPut(file);
  } catch {
    return "Couldn’t store the file on this device (private window or no space left).";
  }
  setFileUrl(file);
  fileError = "";
  prefs = sanitize({ ...prefs, kind, source: "file", url: "", fileName: file.name });
  persist();
  publish();
  return null;
}

/** Use a link to a photo or video. Returns an error message or null. */
export function setAppBgUrl(raw: string): string | null {
  const url = raw.trim();
  if (!/^https?:\/\//i.test(url)) return "Paste a full link that starts with https://";
  const kind = kindFromMime("", url) === "video" ? "video" : "photo";
  void dbClear();
  setFileUrl(null);
  fileError = "";
  prefs = sanitize({ ...prefs, kind, source: "url", url, fileName: "" });
  persist();
  publish();
  return null;
}

export async function clearAppBg() {
  await dbClear();
  setFileUrl(null);
  fileError = "";
  prefs = sanitize({ ...prefs, kind: "none", url: "", fileName: "" });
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
    src: s.prefs.kind === "none" ? "" : s.prefs.source === "url" ? s.prefs.url : s.fileUrl,
    error: s.fileError,
  };
}
