import { supabase } from "@/integrations/supabase/client";
import { REF_PREFIX as PREFIX, isStoredRef, resolveList } from "./photo-refs";
import { PHOTO_EXT, sha256Hex } from "./photo-core";

/**
 * Trade photos are files under `<user id>/` (Supabase bucket `trade-images` and/or Cloudflare R2), and the database keeps
 * only a short reference, `sb:<path>`. Inside the app a photo is still a plain `data:` string, so every screen keeps working:
 *  - saving: `externalize*` turns a `data:` photo into a file (named after its content, so the same picture is stored once)
 *  - loading: `resolve*` turns an `sb:` reference back into a `data:` string
 * Old rows that still hold base64 keep working: a value that is not an `sb:` reference is passed through untouched.
 *
 * Files go through the Worker (`/api/photos`), which decides where they are stored. When the Worker does not answer, the
 * browser talks to Supabase Storage directly, as it did before the Worker existed.
 */
export const IMAGE_BUCKET = "trade-images";
export { isStoredRef };
const isDataUrl = (v: unknown): v is string => typeof v === "string" && v.startsWith("data:");

function dataUrlToBlob(url: string): Blob {
  const comma = url.indexOf(",");
  const head = url.slice(5, comma); // e.g. image/webp;base64
  const mime = head.split(";")[0] || "image/jpeg";
  const bin = atob(url.slice(comma + 1));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

/* ---- the Worker ---- */
const API = "/api/photos";
const WORKER_TIMEOUT_MS = 30_000;
/** After the Worker fails, Supabase is asked first for a minute, so a broken Worker does not slow every photo down. */
const WORKER_REST_MS = 60_000;
let workerDownUntil = 0;
const workerHealthy = () => Date.now() >= workerDownUntil;

async function workerFetch(url: string, init: RequestInit): Promise<Response | null> {
  try {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (!token) return null;
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), WORKER_TIMEOUT_MS);
    try {
      const res = await fetch(url, { ...init, headers: { ...(init.headers as Record<string, string>), Authorization: `Bearer ${token}` }, signal: stop.signal });
      // the body is read here so the time limit covers it too
      const body = await res.blob();
      if (res.status >= 500) workerDownUntil = Date.now() + WORKER_REST_MS;
      return new Response(res.status === 204 ? null : body, { status: res.status, headers: res.headers });
    } finally {
      clearTimeout(timer);
    }
  } catch (e) {
    console.warn("photo worker unreachable", e);
    workerDownUntil = Date.now() + WORKER_REST_MS;
    return null;
  }
}

/** True when the Worker stored exactly the file we expect. */
async function uploadViaWorker(blob: Blob, ref: string): Promise<boolean> {
  const res = await workerFetch(API, { method: "POST", headers: { "Content-Type": blob.type }, body: blob });
  if (!res?.ok) return false;
  const answer = (await res.json().catch(() => null)) as { ref?: unknown } | null;
  return answer?.ref === ref;
}

async function uploadDirect(path: string, blob: Blob): Promise<void> {
  const { error } = await supabase.storage.from(IMAGE_BUCKET).upload(path, blob, { contentType: blob.type, upsert: false });
  if (error) {
    const msg = `${(error as { statusCode?: string }).statusCode ?? ""} ${error.message ?? ""}`;
    if (!/409|already exists|duplicate/i.test(msg)) throw error;
  }
}

/** Uploads one `data:` photo and returns its `sb:` reference. Throws if the upload fails. */
export async function uploadDataUrl(userId: string, dataUrl: string): Promise<string> {
  const blob = dataUrlToBlob(dataUrl);
  const ext = PHOTO_EXT[blob.type];
  if (!ext) throw new Error(`Unsupported image type ${blob.type}`);
  const hash = (await sha256Hex(await blob.arrayBuffer())).slice(0, 40);
  const path = `${userId}/${hash}.${ext}`;
  const ref = PREFIX + path;
  if (workerHealthy()) {
    if (!(await uploadViaWorker(blob, ref))) await uploadDirect(path, blob);
  } else {
    try {
      await uploadDirect(path, blob);
    } catch (e) {
      if (!(await uploadViaWorker(blob, ref))) throw e;
    }
  }
  return ref;
}

async function downloadViaWorker(path: string): Promise<Blob | null> {
  const res = await workerFetch(`${API}?key=${encodeURIComponent(path)}`, { method: "GET" });
  // anything that is not a picture (an error page, say) is not the photo
  if (!res?.ok || !(res.headers.get("content-type") ?? "").startsWith("image/")) return null;
  return res.blob();
}

async function downloadDirect(path: string): Promise<Blob | null> {
  const { data, error } = await supabase.storage.from(IMAGE_BUCKET).download(path);
  if (error || !data) {
    console.error("photo download failed", error);
    return null;
  }
  return data;
}

async function download(path: string): Promise<Blob | null> {
  const [first, second] = workerHealthy() ? [downloadViaWorker, downloadDirect] : [downloadDirect, downloadViaWorker];
  return (await first(path).catch(() => null)) ?? (await second(path));
}

/** The database value for a photo: an `sb:` reference when it uploads, otherwise the original (a failed upload never loses a photo). */
export async function externalize(userId: string, value: string): Promise<string> {
  if (!isDataUrl(value)) return value;
  try {
    return await uploadDataUrl(userId, value);
  } catch (e) {
    console.error("photo upload failed, keeping it inline", e);
    return value;
  }
}

export async function externalizeList(userId: string, list: string[]): Promise<string[]> {
  const out: string[] = [];
  for (const v of list) out.push(await externalize(userId, v)); // one by one: keeps each request small
  return out;
}

const cache = new Map<string, Promise<string | null>>();

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onerror = () => reject(r.error);
    r.onload = () => resolve(r.result as string);
    r.readAsDataURL(blob);
  });
}

/** `sb:` reference -> `data:` string (cached for the session). Anything else is returned as is. Null when the file can't be read. */
export function resolveImage(value: string): Promise<string | null> {
  if (!isStoredRef(value)) return Promise.resolve(value);
  let p = cache.get(value);
  if (!p) {
    p = (async () => {
      const blob = await download(value.slice(PREFIX.length));
      return blob ? blobToDataUrl(blob) : null;
    })().catch((e) => {
      console.error("photo download failed", e);
      return null;
    });
    cache.set(value, p);
    p.then((r) => { if (r === null) cache.delete(value); });
  }
  return p;
}

/** Same length and order as `list`: a photo that cannot be read stays as its `sb:` reference, so it is never lost on save. */
export function resolveImages(list: string[]): Promise<string[]> {
  return resolveList(list, resolveImage);
}
