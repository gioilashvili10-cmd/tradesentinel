import { supabase } from "@/integrations/supabase/client";

/**
 * Trade photos live in Storage (private bucket `trade-images`, files under `<user id>/`), and the database keeps only a short
 * reference, `sb:<path>`. Inside the app a photo is still a plain `data:` string, so every screen keeps working unchanged:
 *  - saving: `externalize*` turns a `data:` photo into a Storage file (named after its content, so the same picture is stored once)
 *  - loading: `resolve*` turns an `sb:` reference back into a `data:` string
 * Old rows that still hold base64 keep working: a value that is not an `sb:` reference is passed through untouched.
 */
export const IMAGE_BUCKET = "trade-images";
const PREFIX = "sb:";

export const isStoredRef = (v: unknown): v is string => typeof v === "string" && v.startsWith(PREFIX);
const isDataUrl = (v: unknown): v is string => typeof v === "string" && v.startsWith("data:");

const EXT: Record<string, string> = { "image/webp": "webp", "image/jpeg": "jpg", "image/png": "png" };

function dataUrlToBlob(url: string): Blob {
  const comma = url.indexOf(",");
  const head = url.slice(5, comma); // e.g. image/webp;base64
  const mime = head.split(";")[0] || "image/jpeg";
  const bin = atob(url.slice(comma + 1));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

async function sha256Hex(buf: ArrayBuffer): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", buf));
  let s = "";
  for (const b of h) s += b.toString(16).padStart(2, "0");
  return s;
}

/** Uploads one `data:` photo and returns its `sb:` reference. Throws if the upload fails. */
export async function uploadDataUrl(userId: string, dataUrl: string): Promise<string> {
  const blob = dataUrlToBlob(dataUrl);
  const ext = EXT[blob.type];
  if (!ext) throw new Error(`Unsupported image type ${blob.type}`);
  const hash = (await sha256Hex(await blob.arrayBuffer())).slice(0, 40);
  const path = `${userId}/${hash}.${ext}`;
  const { error } = await supabase.storage.from(IMAGE_BUCKET).upload(path, blob, { contentType: blob.type, upsert: false });
  if (error) {
    const msg = `${(error as { statusCode?: string }).statusCode ?? ""} ${error.message ?? ""}`;
    if (!/409|already exists|duplicate/i.test(msg)) throw error;
  }
  return PREFIX + path;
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
      const { data, error } = await supabase.storage.from(IMAGE_BUCKET).download(value.slice(PREFIX.length));
      if (error || !data) {
        console.error("photo download failed", error);
        return null;
      }
      return blobToDataUrl(data);
    })();
    cache.set(value, p);
    p.then((r) => { if (r === null) cache.delete(value); });
  }
  return p;
}

export async function resolveImages(list: string[]): Promise<string[]> {
  const out = await Promise.all(list.map(resolveImage));
  return out.filter((v): v is string => !!v);
}
