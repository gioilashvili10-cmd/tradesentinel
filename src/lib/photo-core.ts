/**
 * Rules for screenshot files, shared by the browser and the Worker. No imports, so they can be tested on their own.
 *
 * A file is named after its content: `<owner id>/<first 40 hex of its SHA-256>.<ext>`. The database keeps `sb:<that key>`,
 * whichever storage (Supabase or R2) holds the bytes, so moving storage never touches the database.
 */

export const MAX_PHOTO_BYTES = 3 * 1024 * 1024;
export const PHOTO_EXT: Record<string, string> = { "image/webp": "webp", "image/jpeg": "jpg", "image/png": "png" };
const TYPE_BY_EXT: Record<string, string> = { webp: "image/webp", jpg: "image/jpeg", png: "image/png" };

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const KEY_RE = new RegExp(`^(${UUID})/([0-9a-f]{40})\\.(webp|jpg|png)$`);
const UUID_RE = new RegExp(`^${UUID}$`);

export const isUserId = (v: unknown): v is string => typeof v === "string" && UUID_RE.test(v);

/** The parts of a storage key, or null for anything that is not exactly a screenshot key (path tricks included). */
export function parsePhotoKey(key: unknown): { owner: string; hash: string; ext: string; type: string } | null {
  if (typeof key !== "string") return null;
  const m = KEY_RE.exec(key);
  return m ? { owner: m[1], hash: m[2], ext: m[3], type: TYPE_BY_EXT[m[3]] } : null;
}

export const photoKeyFor = (owner: string, sha256: string, type: string): string => `${owner}/${sha256.slice(0, 40)}.${PHOTO_EXT[type]}`;

/** What the first bytes say the file is, whatever its label claims. */
export function sniffImage(b: Uint8Array): "image/png" | "image/jpeg" | "image/webp" | null {
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a)
    return "image/png";
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length >= 12 && String.fromCharCode(b[0], b[1], b[2], b[3]) === "RIFF" && String.fromCharCode(b[8], b[9], b[10], b[11]) === "WEBP")
    return "image/webp";
  return null;
}

export async function sha256Hex(bytes: Uint8Array | ArrayBuffer): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes as BufferSource));
  let s = "";
  for (const b of h) s += b.toString(16).padStart(2, "0");
  return s;
}
