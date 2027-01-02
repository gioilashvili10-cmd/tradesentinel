/**
 * Everything the server does with screenshot files. Storage, sign-in and the database are passed in, so the same code runs
 * on the Worker and in the tests.
 *
 * PHOTO_STORAGE modes:
 *   supabase (default)  write Supabase only
 *   dual                write Supabase (must succeed), then R2 (best effort)
 *   r2                  write R2 only
 * Reads always try R2 first (when the bucket is bound) and fall back to Supabase.
 */
import { MAX_PHOTO_BYTES, PHOTO_EXT, isUserId, parsePhotoKey, photoKeyFor, sha256Hex, sniffImage } from "./photo-core";

export type PhotoMode = "supabase" | "dual" | "r2";
export const photoMode = (v: unknown): PhotoMode => (v === "dual" || v === "r2" ? v : "supabase");

export interface SupabasePhotos {
  get(key: string): Promise<Uint8Array | null>;
  /** A file that is already there counts as success (the name is its content). */
  put(key: string, bytes: Uint8Array, type: string): Promise<void>;
}

export type R2Object = { key: string; size: number; uploaded: number };
export interface R2Photos {
  head(key: string): Promise<number | null>;
  get(key: string): Promise<ReadableStream | Uint8Array | null>;
  put(key: string, bytes: Uint8Array, type: string, sha256: string): Promise<void>;
  delete(keys: string[]): Promise<void>;
  list(prefix: string, cursor?: string, limit?: number): Promise<{ objects: R2Object[]; cursor?: string }>;
}

export type FolderEntry = { name: string; folder: boolean; size: number; created: number };
/** A Supabase bucket as the admin sees it. */
export interface FolderStore {
  list(prefix: string, offset: number, limit: number): Promise<FolderEntry[]>;
  get(key: string): Promise<Uint8Array | null>;
  remove(keys: string[]): Promise<void>;
}

type Log = (message: string, error?: unknown) => void;
const quiet: Log = (m, e) => console.error(m, e ?? "");

/* ---------------------------------------------------------------- writing */

export async function storePhoto(args: {
  key: string; bytes: Uint8Array; type: string; sha256: string;
  mode: PhotoMode; supabase: SupabasePhotos; r2: R2Photos | null; log?: Log;
}): Promise<void> {
  const { key, bytes, type, sha256, mode, supabase, r2, log = quiet } = args;
  const toR2 = async () => {
    if ((await r2!.head(key)) === bytes.length) return; // same name, same content: already there
    await r2!.put(key, bytes, type, sha256);
  };
  if (mode === "r2") {
    if (!r2) throw new Error("R2 bucket is not bound");
    await toR2();
    return;
  }
  await supabase.put(key, bytes, type);
  if (mode === "dual" && r2) {
    try {
      await toR2();
    } catch (e) {
      log("R2 copy failed (the file is in Supabase; the migration tool will pick it up)", e);
    }
  }
}

/* ---------------------------------------------------------------- the /api/photos route */

export type PhotoDeps = {
  verify(token: string): Promise<string | null>;
  mode: PhotoMode;
  r2: R2Photos | null;
  /** Supabase Storage acting as the signed-in user, so its own access rules still apply. */
  supabase(token: string): SupabasePhotos;
  log?: Log;
};

const reply = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

async function signedIn(request: Request, deps: PhotoDeps) {
  const auth = request.headers.get("authorization") ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  if (!token) return null;
  const userId = await deps.verify(token).catch(() => null);
  return isUserId(userId) ? { token, userId } : null;
}

/** The body, or null as soon as it is bigger than allowed (the rest is not read). */
async function readCapped(request: Request, max: number): Promise<Uint8Array | null> {
  if (Number(request.headers.get("content-length") ?? 0) > max) return null;
  if (!request.body) return new Uint8Array();
  const reader = request.body.getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel().catch(() => {});
      return null;
    }
    parts.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.byteLength;
  }
  return out;
}

export async function handleUpload(request: Request, deps: PhotoDeps): Promise<Response> {
  const who = await signedIn(request, deps);
  if (!who) return reply(401, { error: "unauthorized" });
  const type = (request.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  if (!PHOTO_EXT[type]) return reply(415, { error: "unsupported_type" });
  const bytes = await readCapped(request, MAX_PHOTO_BYTES);
  if (!bytes) return reply(413, { error: "too_large" });
  if (bytes.length === 0) return reply(400, { error: "empty" });
  if (sniffImage(bytes) !== type) return reply(415, { error: "content_mismatch" });
  if (deps.mode === "r2" && !deps.r2) return reply(503, { error: "r2_unavailable" });

  // the server names the file: owner from the verified token, name from the content it actually received
  const sha256 = await sha256Hex(bytes);
  const key = photoKeyFor(who.userId, sha256, type);
  try {
    await storePhoto({ key, bytes, type, sha256, mode: deps.mode, supabase: deps.supabase(who.token), r2: deps.r2, log: deps.log });
  } catch (e) {
    (deps.log ?? quiet)("photo upload failed", e);
    return reply(502, { error: "storage_failed" });
  }
  return reply(200, { ref: `sb:${key}` });
}

export async function handleDownload(request: Request, deps: PhotoDeps): Promise<Response> {
  const who = await signedIn(request, deps);
  if (!who) return reply(401, { error: "unauthorized" });
  const key = new URL(request.url).searchParams.get("key");
  const parsed = parsePhotoKey(key);
  if (!parsed || !key) return reply(400, { error: "bad_key" });
  // someone else's key looks exactly like a missing file
  if (parsed.owner !== who.userId) return reply(404, { error: "not_found" });
  const log = deps.log ?? quiet;

  const image = (body: ReadableStream | Uint8Array, from: string) =>
    new Response(body as BodyInit, {
      headers: { "Content-Type": parsed.type, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "X-Photo-Source": from },
    });

  if (deps.r2) {
    try {
      const body = await deps.r2.get(key);
      if (body) return image(body, "r2");
    } catch (e) {
      log("R2 read failed, falling back to Supabase", e);
    }
  }
  let bytes: Uint8Array | null;
  try {
    bytes = await deps.supabase(who.token).get(key);
  } catch (e) {
    log("Supabase read failed", e);
    return reply(502, { error: "storage_failed" });
  }
  if (!bytes) return reply(404, { error: "not_found" });
  if (deps.r2 && deps.mode !== "supabase") {
    // copy on read, only when the content really matches the name
    try {
      const sha256 = await sha256Hex(bytes);
      if (sha256.startsWith(parsed.hash)) await deps.r2.put(key, bytes, parsed.type, sha256);
    } catch (e) {
      log("R2 copy on read failed", e);
    }
  }
  return image(bytes, "supabase");
}

/* ---------------------------------------------------------------- references and cleanup */

const PAGE = 1000;
const MAX_PAGES = 20;

/**
 * Which of these `sb:` references any row of any user still uses. `db` must see every row (service role): row rules hide
 * rows from some users, and a hidden row must still protect its file. Any error throws, so nothing is deleted on a guess.
 */
export async function findReferenced(db: any, refs: string[]): Promise<Set<string>> {
  const wanted = new Set(refs);
  const found = new Set<string>();
  const scan = async (table: string, column: string, how: "in" | "overlaps") => {
    let from = 0;
    for (let page = 0; page < MAX_PAGES; page++) {
      const base = db.from(table).select(column, { count: "exact" });
      const query = how === "in" ? base.in(column, refs) : base.overlaps(column, refs);
      const { data, error, count } = await query.range(from, from + PAGE - 1);
      if (error) throw new Error(`reference check (${table}.${column}): ${error.message}`);
      if (!Array.isArray(data) || typeof count !== "number") throw new Error(`reference check (${table}.${column}): no answer`);
      for (const row of data) {
        const value = (row as Record<string, unknown>)[column];
        for (const v of Array.isArray(value) ? value : [value]) if (typeof v === "string" && wanted.has(v)) found.add(v);
      }
      from += data.length;
      if (from >= count) return;
      if (data.length === 0) break;
    }
    throw new Error(`reference check (${table}.${column}): too many rows to be sure`);
  };
  if (refs.length === 0) return found;
  await scan("trades", "chart_image", "in");
  await scan("trades", "chart_images", "overlaps");
  await scan("analysis_shots", "image", "in");
  return found;
}

export type CleanupResult = { deleted: string[]; kept: string[]; rejected: string[]; failed: string[] };

/** Removes the files of references nothing uses any more. Only ever inside `userId`'s own folder. Safe to run again. */
export async function cleanupRefs(args: {
  userId: string; refs: string[];
  referenced(refs: string[]): Promise<Set<string>>;
  supabase: { remove(keys: string[]): Promise<void> };
  r2: { delete(keys: string[]): Promise<void> } | null;
  log?: Log;
}): Promise<CleanupResult> {
  const { userId, supabase, r2, log = quiet } = args;
  const out: CleanupResult = { deleted: [], kept: [], rejected: [], failed: [] };
  const own: string[] = [];
  for (const ref of new Set(args.refs)) {
    const parsed = ref.startsWith("sb:") ? parsePhotoKey(ref.slice(3)) : null;
    if (parsed && isUserId(userId) && parsed.owner === userId) own.push(ref);
    else out.rejected.push(ref);
  }
  if (own.length === 0) return out;
  const used = await args.referenced(own);
  out.kept = own.filter((r) => used.has(r));
  const free = own.filter((r) => !used.has(r));
  if (free.length === 0) return out;
  const keys = free.map((r) => r.slice(3));
  try {
    if (r2) await r2.delete(keys);
    await supabase.remove(keys);
    out.deleted = free;
  } catch (e) {
    log("cleanup failed, will be retried", e);
    out.failed = free;
  }
  return out;
}

/* ---------------------------------------------------------------- account deletion */

/** Removes every file under `prefix` of one bucket, sub folders included. Throws if anything is left. */
export async function purgeFolder(store: FolderStore, prefix: string, depth = 0): Promise<number> {
  if (!prefix || prefix === "/" || depth > 5) throw new Error("refusing to purge this folder");
  let removed = 0;
  const tried = new Set<string>();
  for (let round = 0; round < 500; round++) {
    const entries = await store.list(prefix, 0, 100);
    if (entries.length === 0) return removed;
    const files = entries.filter((e) => !e.folder).map((e) => `${prefix}/${e.name}`);
    for (const e of entries) if (e.folder) removed += await purgeFolder(store, `${prefix}/${e.name}`, depth + 1);
    if (files.some((f) => tried.has(f))) throw new Error(`files in ${prefix} could not be removed`);
    if (files.length) {
      await store.remove(files);
      files.forEach((f) => tried.add(f));
      removed += files.length;
    } else if (entries.every((e) => e.folder) && round > 0) {
      throw new Error(`folders in ${prefix} could not be emptied`);
    }
  }
  throw new Error(`too many files in ${prefix}; run the deletion again`);
}

export async function purgeAccountFiles(userId: string, buckets: { name: string; store: FolderStore }[], r2: R2Photos | null) {
  if (!isUserId(userId)) throw new Error("bad user id");
  const removed: Record<string, number> = {};
  for (const b of buckets) removed[b.name] = await purgeFolder(b.store, userId);
  if (r2) {
    removed.r2 = 0;
    for (let round = 0; ; round++) {
      if (round >= 500) throw new Error("too many files in R2; run the deletion again");
      const { objects } = await r2.list(`${userId}/`, undefined, 500);
      if (objects.length === 0) break;
      await r2.delete(objects.map((o) => o.key));
      removed.r2 += objects.length;
    }
  }
  return removed;
}

/* ---------------------------------------------------------------- admin: copy to R2 and check it */

export type WalkCursor = { folder: number; offset: number };
export type WalkResult = {
  next: WalkCursor | null;
  seen: number; copied: number; skipped: number; ok: number;
  failed: { key: string; reason: string }[];
};

/** One page of files of the source bucket (`<user>/<file>`). `null` next means the walk is over. */
async function filePage(source: FolderStore, cursor: WalkCursor, batch: number) {
  const [top] = await source.list("", cursor.folder, 1);
  if (!top) return { files: [] as (FolderEntry & { key: string })[], next: null as WalkCursor | null };
  if (!top.folder) return { files: [{ ...top, key: top.name }], next: { folder: cursor.folder + 1, offset: 0 } };
  const entries = await source.list(top.name, cursor.offset, batch);
  return {
    files: entries.map((e) => ({ ...e, key: `${top.name}/${e.name}` })),
    next: entries.length < batch ? { folder: cursor.folder + 1, offset: 0 } : { folder: cursor.folder, offset: cursor.offset + entries.length },
  };
}

/**
 * count:  how many files there are
 * copy:   put files R2 does not have yet into R2 (content checked against the name first)
 * verify: read each file back from R2 and compare its hash
 * The source bucket is only read, never changed, so every step can be repeated.
 */
export async function migrationStep(args: {
  action: "count" | "copy" | "verify"; cursor: WalkCursor; batch: number;
  source: FolderStore; r2: R2Photos | null;
}): Promise<WalkResult> {
  const { action, cursor, batch, source, r2 } = args;
  if (action !== "count" && !r2) throw new Error("The R2 bucket (R2_BUCKET) is not bound to this Worker.");
  const { files, next } = await filePage(source, cursor, batch);
  const out: WalkResult = { next, seen: 0, copied: 0, skipped: 0, ok: 0, failed: [] };
  for (const file of files) {
    out.seen++;
    const parsed = file.folder ? null : parsePhotoKey(file.key);
    if (!parsed) {
      out.failed.push({ key: file.key, reason: "not a screenshot name, left alone" });
      continue;
    }
    if (action === "count") continue;
    try {
      if (action === "verify") {
        const body = await r2!.get(file.key);
        if (!body) out.failed.push({ key: file.key, reason: "missing in R2" });
        else if (!(await sha256Hex(await new Response(body as BodyInit).arrayBuffer())).startsWith(parsed.hash))
          out.failed.push({ key: file.key, reason: "content in R2 does not match its name" });
        else out.ok++;
        continue;
      }
      const there = await r2!.head(file.key);
      if (there !== null && there === file.size) {
        out.skipped++;
        continue;
      }
      const bytes = await source.get(file.key);
      if (!bytes) {
        out.failed.push({ key: file.key, reason: "could not be read from Supabase" });
        continue;
      }
      const sha256 = await sha256Hex(bytes);
      if (!sha256.startsWith(parsed.hash)) {
        out.failed.push({ key: file.key, reason: "content does not match its name, not copied" });
        continue;
      }
      await r2!.put(file.key, bytes, parsed.type, sha256); // R2 rejects the write if the bytes do not match the hash
      out.copied++;
    } catch (e) {
      out.failed.push({ key: file.key, reason: (e as Error).message });
    }
  }
  return out;
}

/**
 * The way back: puts what is in R2 into Supabase again (files uploaded in `r2` mode are nowhere else). Needed before
 * going back to a version of the app that does not know R2. Only adds to Supabase.
 */
export async function restoreStep(args: { cursor?: string; batch: number; r2: R2Photos; supabase: SupabasePhotos }) {
  const { cursor, batch, r2, supabase } = args;
  const page = await r2.list("", cursor, batch);
  const out = { next: page.cursor ?? null, seen: 0, ok: 0, failed: [] as { key: string; reason: string }[] };
  for (const { key } of page.objects) {
    const parsed = parsePhotoKey(key);
    if (!parsed) continue; // not a screenshot
    out.seen++;
    try {
      const body = await r2.get(key);
      if (!body) throw new Error("missing in R2");
      const bytes = new Uint8Array(await new Response(body as BodyInit).arrayBuffer());
      if (!(await sha256Hex(bytes)).startsWith(parsed.hash)) throw new Error("content does not match its name, not copied");
      await supabase.put(key, bytes, parsed.type); // already there counts as done
      out.ok++;
    } catch (e) {
      out.failed.push({ key, reason: (e as Error).message });
    }
  }
  return out;
}

export type RefCursor = { table: "trades" | "analysis_shots"; after: string };

/** Checks that what the database points at is in R2 (R2 is checked directly, not just the copy list). */
export async function verifyRefsStep(args: { db: any; r2: R2Photos; cursor: RefCursor; budget?: number }) {
  const { db, r2, cursor, budget = 30 } = args;
  const column = cursor.table === "trades" ? "chart_image" : "image";
  const select = cursor.table === "trades" ? "id,chart_image,chart_images" : "id,image";
  let query = db.from(cursor.table).select(select).like(column, "sb:%").order("id").limit(6);
  if (cursor.after) query = query.gt("id", cursor.after);
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as { id: string; chart_image?: string; chart_images?: string[]; image?: string }[];
  const missing: { key: string; reason: string }[] = [];
  let checked = 0;
  let after = cursor.after;
  let cut = false;
  for (const row of rows) {
    const refs = [...new Set([row.image, row.chart_image, ...(row.chart_images ?? [])])].filter((v): v is string => typeof v === "string" && v.startsWith("sb:"));
    if (checked > 0 && checked + refs.length > budget) {
      cut = true;
      break;
    }
    for (const ref of refs) {
      checked++;
      if ((await r2.head(ref.slice(3))) === null) missing.push({ key: ref.slice(3), reason: `missing in R2 (${cursor.table} ${row.id})` });
    }
    after = row.id;
  }
  const next: RefCursor | null =
    cut || rows.length === 6 ? { table: cursor.table, after } : cursor.table === "trades" ? { table: "analysis_shots", after: "" } : null;
  return { checked, missing, next };
}

/* ---------------------------------------------------------------- admin: orphan files */

export const ORPHAN_MIN_AGE_MS = 7 * 86_400_000;

export type OrphanCursor = { where: "supabase"; folder: number; offset: number } | { where: "r2"; cursor?: string };

/** One page of the scan: files older than a week that no row of anyone points at. Deletes nothing. */
export async function orphanScanStep(args: {
  cursor: OrphanCursor; source: FolderStore; r2: R2Photos | null;
  referenced(refs: string[]): Promise<Set<string>>; now?: number; batch?: number;
}): Promise<{ scanned: number; orphans: string[]; next: OrphanCursor | null }> {
  const { cursor, source, r2, batch = 40, now = Date.now() } = args;
  let files: { key: string; created: number }[];
  let next: OrphanCursor | null;
  if (cursor.where === "supabase") {
    const page = await filePage(source, cursor, batch);
    files = page.files.filter((f) => !f.folder);
    next = page.next ? { where: "supabase", ...page.next } : r2 ? { where: "r2" } : null;
  } else {
    if (!r2) return { scanned: 0, orphans: [] as string[], next: null };
    const page = await r2.list("", cursor.cursor, batch);
    files = page.objects.map((o) => ({ key: o.key, created: o.uploaded }));
    next = page.cursor ? { where: "r2", cursor: page.cursor } : null;
  }
  // an unknown age counts as new
  const old = files.filter((f) => parsePhotoKey(f.key) && f.created > 0 && now - f.created > ORPHAN_MIN_AGE_MS);
  const used = old.length ? await args.referenced(old.map((f) => `sb:${f.key}`)) : new Set<string>();
  return { scanned: files.length, orphans: old.filter((f) => !used.has(`sb:${f.key}`)).map((f) => f.key), next };
}

/** Deletes files the admin confirmed, after checking once more that nothing points at them. */
export async function deleteOrphans(args: {
  keys: string[]; referenced(refs: string[]): Promise<Set<string>>;
  source: { remove(keys: string[]): Promise<void> }; r2: R2Photos | null;
}) {
  const keys = [...new Set(args.keys)].filter((k) => parsePhotoKey(k));
  if (keys.length === 0) return { deleted: 0, kept: 0 };
  const used = await args.referenced(keys.map((k) => `sb:${k}`));
  const free = keys.filter((k) => !used.has(`sb:${k}`));
  if (free.length) {
    if (args.r2) await args.r2.delete(free);
    await args.source.remove(free);
  }
  return { deleted: free.length, kept: keys.length - free.length };
}
