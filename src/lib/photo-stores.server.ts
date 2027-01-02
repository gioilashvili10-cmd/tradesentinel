/** The real storage behind `photo-server-core`: the R2 binding and Supabase Storage. Server only. */
import { createClient } from "@supabase/supabase-js";
import type { FolderEntry, FolderStore, PhotoDeps, R2Photos, SupabasePhotos } from "./photo-server-core";
import { photoMode } from "./photo-server-core";

export const IMAGE_BUCKET = "trade-images";

/** The `R2_BUCKET` binding (wrangler.jsonc). Nitro's Cloudflare entry puts the Worker env on `globalThis.__env__`. */
export function r2Photos(): R2Photos | null {
  const bucket = (globalThis as any).__env__?.R2_BUCKET;
  if (!bucket) return null;
  return {
    async head(key) {
      const o = await bucket.head(key);
      return o ? (o.size as number) : null;
    },
    async get(key) {
      const o = await bucket.get(key);
      return o ? (o.body as ReadableStream) : null;
    },
    async put(key, bytes, type, sha256) {
      await bucket.put(key, bytes, { httpMetadata: { contentType: type }, sha256 });
    },
    async delete(keys) {
      for (let i = 0; i < keys.length; i += 1000) await bucket.delete(keys.slice(i, i + 1000));
    },
    async list(prefix, cursor, limit = 500) {
      const page = await bucket.list({ prefix, cursor, limit });
      return {
        objects: (page.objects as any[]).map((o) => ({ key: o.key as string, size: o.size as number, uploaded: new Date(o.uploaded).getTime() })),
        cursor: page.truncated ? (page.cursor as string) : undefined,
      };
    },
  };
}

export const currentMode = () => photoMode(process.env.PHOTO_STORAGE);
export const cleanupEnabled = () => process.env.PHOTO_CLEANUP === "on";

const notFound = (e: any) => /404|not.?found/i.test(`${e?.statusCode ?? ""} ${e?.status ?? ""} ${e?.message ?? ""}`);
const duplicate = (e: any) => /409|already exists|duplicate/i.test(`${e?.statusCode ?? ""} ${e?.message ?? ""}`);

export function supabasePhotos(client: any): SupabasePhotos {
  return {
    async get(key) {
      const { data, error } = await client.storage.from(IMAGE_BUCKET).download(key);
      if (error) {
        if (notFound(error)) return null;
        // download() hides the reason in the original response
        const original = (error as any).originalError;
        if (original?.status === 400 || original?.status === 404) return null;
        throw error;
      }
      return new Uint8Array(await data.arrayBuffer());
    },
    async put(key, bytes, type) {
      const { error } = await client.storage.from(IMAGE_BUCKET).upload(key, bytes, { contentType: type, upsert: false });
      if (error && !duplicate(error)) throw error;
    },
  };
}

/** A Supabase bucket seen with the service role. */
export function folderStore(admin: any, bucket: string): FolderStore {
  return {
    async list(prefix, offset, limit): Promise<FolderEntry[]> {
      const { data, error } = await admin.storage.from(bucket).list(prefix, { offset, limit, sortBy: { column: "name", order: "asc" } });
      if (error) {
        if (/bucket not found/i.test(error.message ?? "")) return [];
        throw new Error(`${bucket}: ${error.message}`);
      }
      return (data ?? []).map((o: any) => ({
        name: o.name as string,
        folder: o.id === null,
        size: Number(o.metadata?.size ?? -1),
        created: o.created_at ? Date.parse(o.created_at) : 0,
      }));
    },
    async get(key) {
      const { data, error } = await admin.storage.from(bucket).download(key);
      return error || !data ? null : new Uint8Array(await data.arrayBuffer());
    },
    async remove(keys) {
      for (let i = 0; i < keys.length; i += 100) {
        const { error } = await admin.storage.from(bucket).remove(keys.slice(i, i + 100));
        if (error) throw new Error(`${bucket}: ${error.message}`);
      }
    },
  };
}

/** Tokens already verified by this server instance (verifying costs CPU; a session reuses the same token for ~1 h). */
const verified = new Map<string, { exp: number; sub: string }>();

function tokenExp(token: string): number {
  try {
    const p = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    return typeof p.exp === "number" ? p.exp * 1000 : 0;
  } catch {
    return 0;
  }
}

function publicClient(token?: string) {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error("SUPABASE_URL / SUPABASE_PUBLISHABLE_KEY are not set");
  return createClient(url, key, {
    ...(token ? { global: { headers: { Authorization: `Bearer ${token}` } } } : {}),
    auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
  });
}

export async function verifyToken(token: string): Promise<string | null> {
  const hit = verified.get(token);
  if (hit && hit.exp > Date.now()) return hit.sub;
  const { data, error } = await publicClient().auth.getClaims(token);
  const sub = data?.claims?.sub;
  if (error || !sub) return null;
  const exp = Math.min(tokenExp(token), Date.now() + 10 * 60_000);
  if (exp > Date.now()) {
    if (verified.size > 500) verified.clear();
    verified.set(token, { exp, sub });
  }
  return sub;
}

export const photoDeps = (): PhotoDeps => ({
  verify: verifyToken,
  mode: currentMode(),
  r2: r2Photos(),
  supabase: (token) => supabasePhotos(publicClient(token)),
});
