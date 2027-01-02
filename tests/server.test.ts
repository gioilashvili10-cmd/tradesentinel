import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { ADMIN, OTHER, USER, png, setup, worker } from "./fakes/env";
import { client } from "./fakes/backend";
import { cleanupRefs, findReferenced, handleDownload, handleUpload, migrationStep, orphanScanStep, deleteOrphans, verifyRefsStep, purgeAccountFiles } from "../src/lib/photo-server-core";
import { folderStore, photoDeps, r2Photos } from "../src/lib/photo-stores.server";
import { adminDeleteUser } from "../src/lib/admin.functions";
import { photoOrphanDelete, photoOrphanScan, photoR2Step, photoRestoreStep, photoStorageStatus } from "../src/lib/photo-admin.functions";
import { photoCleanup } from "../src/lib/photo-cleanup.functions";
import { photoMigrationBatch } from "../src/lib/photo-migration.functions";

const hash = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");
const keyOf = (owner: string, b: Uint8Array) => `${owner}/${hash(b).slice(0, 40)}.png`;
const old = Date.now() - 30 * 86_400_000;

const post = (body: BodyInit | null, type = "image/png", token: string | null = `token:${USER}`, headers: Record<string, string> = {}) =>
  new Request("http://site.test/api/photos", { method: "POST", body, headers: { "Content-Type": type, ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers }, duplex: "half" } as any);
const get = (key: string, token: string | null = `token:${USER}`) =>
  new Request(`http://site.test/api/photos?key=${encodeURIComponent(key)}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
const upload = (bytes: Uint8Array, user = USER) => handleUpload(post(bytes as BodyInit, "image/png", `token:${user}`), photoDeps());
const bytesOf = async (res: Response) => new Uint8Array(await res.arrayBuffer());

/** A file put straight into Supabase, as the old app did. */
function seed(db: ReturnType<typeof setup>, owner: string, label: string, created = old) {
  const bytes = png(label);
  const key = keyOf(owner, bytes);
  db.buckets["trade-images"].set(key, { bytes, type: "image/png", created });
  return key;
}

test("authentication: no token or a bad token gets nothing and stores nothing", async () => {
  const db = setup({ mode: "dual" });
  for (const token of [null, "nonsense", ""]) {
    assert.equal((await handleUpload(post(png("a") as BodyInit, "image/png", token), photoDeps())).status, 401);
    assert.equal((await handleDownload(get(keyOf(USER, png("a")), token), photoDeps())).status, 401);
  }
  assert.equal(db.buckets["trade-images"].size + db.r2.size, 0);
});

test("another user's file is indistinguishable from a missing one, in R2 and in Supabase", async () => {
  const db = setup({ mode: "dual" });
  await upload(png("secret"), OTHER);
  const key = keyOf(OTHER, png("secret"));
  assert.ok(db.r2.has(key) && db.buckets["trade-images"].has(key));
  const res = await handleDownload(get(key), photoDeps());
  assert.equal(res.status, 404);
  assert.equal((await handleDownload(get(key, `token:${OTHER}`), photoDeps())).status, 200);
});

test("only exact screenshot keys are accepted (path tricks rejected)", async () => {
  setup();
  const good = keyOf(USER, png("x"));
  const bad = [
    "", "a", `${USER}/../${OTHER}/${"a".repeat(40)}.png`, `../${good}`, `/${good}`, `${good}/x`, `${USER}//${"a".repeat(40)}.png`,
    `${USER}/${"a".repeat(39)}.png`, `${USER}/${"A".repeat(40)}.png`, `${USER}/${"a".repeat(40)}.svg`, `${USER}%2F${"a".repeat(40)}.png`,
    `${USER}/${"a".repeat(40)}.png\n`, `notauuid/${"a".repeat(40)}.png`,
  ];
  for (const key of bad) assert.equal((await handleDownload(get(key), photoDeps())).status, 400, JSON.stringify(key));
});

test("type and size validation", async () => {
  const db = setup({ mode: "dual" });
  assert.equal((await handleUpload(post("<svg/>", "image/svg+xml"), photoDeps())).status, 415);
  assert.equal((await handleUpload(post("<html>", "text/html"), photoDeps())).status, 415);
  assert.equal((await handleUpload(post("<script>alert(1)</script>", "image/png"), photoDeps())).status, 415, "label does not match the content");
  assert.equal((await handleUpload(post(png("a") as BodyInit, "image/jpeg"), photoDeps())).status, 415);
  assert.equal((await handleUpload(post(new Uint8Array() as BodyInit), photoDeps())).status, 400);
  const limit = 3 * 1024 * 1024;
  assert.equal((await handleUpload(post(png("big", limit + 1) as BodyInit), photoDeps())).status, 413);
  assert.equal((await handleUpload(post(png("a") as BodyInit, "image/png", `token:${USER}`, { "content-length": String(limit + 1) }), photoDeps())).status, 413, "declared too large");
  // a body with no declared length is cut off while it streams
  let sent = 0;
  const endless = new ReadableStream({ pull(c) { sent++; c.enqueue(png("chunk", 512 * 1024)); if (sent > 100) c.close(); } });
  assert.equal((await handleUpload(post(endless), photoDeps())).status, 413);
  assert.ok(sent < 20, "stopped reading early");
  assert.equal(db.buckets["trade-images"].size + db.r2.size, 0);
  assert.equal((await handleUpload(post(png("edge", limit) as BodyInit), photoDeps())).status, 200);
});

test("the server names the file from the verified user and the real content; a duplicate is stored once", async () => {
  const db = setup({ mode: "dual" });
  const first = await (await upload(png("same"))).json();
  const second = await (await upload(png("same"))).json();
  assert.equal(first.ref, `sb:${keyOf(USER, png("same"))}`);
  assert.deepEqual(second, first);
  assert.equal(db.buckets["trade-images"].size, 1);
  assert.equal(db.r2.size, 1);
  assert.equal(db.log.filter((l) => l.startsWith("r2 put")).length, 1);
});

test("supabase mode writes Supabase only; r2 mode writes R2 only; default is supabase", async () => {
  let db = setup({ mode: "supabase" });
  await upload(png("a"));
  assert.deepEqual([db.buckets["trade-images"].size, db.r2.size], [1, 0]);
  db = setup({ mode: "r2" });
  await upload(png("a"));
  assert.deepEqual([db.buckets["trade-images"].size, db.r2.size], [0, 1]);
  db = setup();
  process.env.PHOTO_STORAGE = "R2 typo";
  assert.equal(photoDeps().mode, "supabase");
});

test("dual mode: an R2 failure still saves, a Supabase failure does not report success", async () => {
  const db = setup({ mode: "dual" });
  db.fail = (op) => (op === "r2:put" ? "R2 down" : undefined);
  assert.equal((await upload(png("a"))).status, 200);
  assert.deepEqual([db.buckets["trade-images"].size, db.r2.size], [1, 0]);
  db.fail = (op) => (op === "storage:upload" ? "Supabase down" : undefined);
  assert.equal((await upload(png("b"))).status, 502);
  assert.equal(db.r2.size, 0);
});

test("r2 mode without the bucket says so instead of losing the upload", async () => {
  const db = setup({ mode: "r2", bound: false });
  assert.equal((await upload(png("a"))).status, 503);
  assert.equal(db.buckets["trade-images"].size, 0);
});

test("reads come from R2 first and fall back to Supabase", async () => {
  const db = setup({ mode: "r2" });
  await upload(png("in-r2"));
  let res = await handleDownload(get(keyOf(USER, png("in-r2"))), photoDeps());
  assert.equal(res.headers.get("x-photo-source"), "r2");
  assert.equal(res.headers.get("content-type"), "image/png");
  assert.match(res.headers.get("cache-control")!, /private/);
  assert.deepEqual(await bytesOf(res), png("in-r2"));

  const legacy = seed(db, USER, "only-supabase");
  res = await handleDownload(get(legacy), photoDeps());
  assert.equal(res.headers.get("x-photo-source"), "supabase");
  assert.ok(db.r2.has(legacy), "copied to R2 on read");

  db.fail = (op) => (op === "r2:get" ? "R2 down" : undefined);
  res = await handleDownload(get(legacy), photoDeps());
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("x-photo-source"), "supabase");

  db.fail = () => undefined;
  assert.equal((await handleDownload(get(keyOf(USER, png("nowhere"))), photoDeps())).status, 404);
});

test("copy on read happens only in dual/r2 mode and only when the content matches the name", async () => {
  let db = setup({ mode: "supabase" });
  await handleDownload(get(seed(db, USER, "a")), photoDeps());
  assert.equal(db.r2.size, 0);
  db = setup({ mode: "dual" });
  const wrong = keyOf(USER, png("expected"));
  db.buckets["trade-images"].set(wrong, { bytes: png("something else"), type: "image/png", created: old });
  assert.equal((await handleDownload(get(wrong), photoDeps())).status, 200);
  assert.equal(db.r2.size, 0);
});

test("cleanup: own folder only, anything still referenced by anyone stays, safe to repeat", async () => {
  const db = setup({ mode: "dual", cleanup: true });
  const keys = ["free", "used-by-trade", "used-in-list", "used-by-shot", "used-by-other-user"].map((l) => seed(db, USER, l));
  const theirs = seed(db, OTHER, "theirs");
  db.r2.set(keys[0], { ...db.buckets["trade-images"].get(keys[0])! });
  db.tables.trades.push(
    { id: "1", user_id: USER, chart_image: `sb:${keys[1]}`, chart_images: [] },
    { id: "2", user_id: USER, chart_image: null, chart_images: ["data:x", `sb:${keys[2]}`] },
    { id: "3", user_id: OTHER, chart_image: `sb:${keys[4]}`, chart_images: [`sb:${keys[4]}`] },
  );
  db.tables.analysis_shots.push({ id: "s", user_id: USER, image: `sb:${keys[3]}` });
  db.banned.add(USER); // row rules hide a banned user's rows from them; the check must still see them
  g.__caller = USER;
  const refs = [...keys, theirs].map((k) => `sb:${k}`);
  const res = await photoCleanup({ data: { refs: [...refs, "sb:../x", "data:abc"] } } as any);
  assert.deepEqual(res.deleted, [`sb:${keys[0]}`]);
  assert.equal(res.kept.length, 4);
  assert.deepEqual(res.rejected.sort(), [`sb:${theirs}`, "data:abc", "sb:../x"].sort());
  assert.ok(!db.buckets["trade-images"].has(keys[0]) && !db.r2.has(keys[0]));
  for (const k of [...keys.slice(1), theirs]) assert.ok(db.buckets["trade-images"].has(k), k);
  assert.deepEqual((await photoCleanup({ data: { refs: [`sb:${keys[0]}`] } } as any)).deleted, [`sb:${keys[0]}`], "running again is fine");
});

test("cleanup is off unless PHOTO_CLEANUP=on", async () => {
  const db = setup({ cleanup: false });
  const key = seed(db, USER, "a");
  g.__caller = USER;
  assert.equal((await photoCleanup({ data: { refs: [`sb:${key}`] } } as any)).disabled, true);
  assert.ok(db.buckets["trade-images"].has(key));
});

test("a failed reference check deletes nothing; a failed delete is reported for retry", async () => {
  const db = setup({ cleanup: true });
  const key = seed(db, USER, "a");
  g.__caller = USER;
  db.fail = (op, table) => (op === "db:select" && table === "analysis_shots" ? "timeout" : undefined);
  await assert.rejects(() => photoCleanup({ data: { refs: [`sb:${key}`] } } as any), /reference check/);
  assert.ok(db.buckets["trade-images"].has(key));
  db.fail = (op) => (op === "storage:remove" ? "down" : undefined);
  assert.deepEqual((await photoCleanup({ data: { refs: [`sb:${key}`] } } as any)).failed, [`sb:${key}`]);
  db.fail = () => undefined;
  assert.deepEqual((await photoCleanup({ data: { refs: [`sb:${key}`] } } as any)).deleted, [`sb:${key}`]);
});

test("reference check reads past the 1000-row page limit", async () => {
  const db = setup();
  const a = `sb:${seed(db, USER, "popular")}`;
  const b = `sb:${seed(db, USER, "last")}`;
  for (let i = 0; i < 2500; i++) db.tables.trades.push({ id: `c${i}`, user_id: USER, chart_image: a, chart_images: [] });
  db.tables.trades.push({ id: "z", user_id: USER, chart_image: b, chart_images: [] });
  const found = await findReferenced(client(() => null, true), [a, b]);
  assert.deepEqual([...found].sort(), [a, b].sort());
});

test("account deletion removes that user's files from every bucket and R2, and nobody else's", async () => {
  const db = setup({ mode: "dual" });
  for (let i = 0; i < 230; i++) seed(db, USER, `f${i}`);
  await upload(png("in-both"));
  db.buckets.avatars.set(`${USER}/avatar.png`, { bytes: png("av"), type: "image/png", created: old });
  db.buckets["social-images"].set(`${USER}/posts/deep/p.png`, { bytes: png("p"), type: "image/png", created: old });
  db.buckets["market-data"].set(`NQ_1min_2025.parquet`, { bytes: png("m"), type: "x", created: old });
  const theirs = seed(db, OTHER, "theirs");
  db.r2.set(theirs, { ...db.buckets["trade-images"].get(theirs)! });
  db.tables.user_roles.push({ user_id: ADMIN, role: "admin" });

  g.__caller = USER;
  await assert.rejects(() => adminDeleteUser({ data: { userId: OTHER } } as any), /Forbidden/);
  g.__caller = ADMIN;
  db.fail = (op) => (op === "r2:delete" ? "R2 down" : undefined);
  await assert.rejects(() => adminDeleteUser({ data: { userId: USER } } as any), /account was not deleted/);
  assert.ok(!db.log.includes(`deleted user ${USER}`));
  db.fail = () => undefined;
  await adminDeleteUser({ data: { userId: USER } } as any); // the retry finishes the job
  assert.ok(db.log.includes(`deleted user ${USER}`));
  for (const bucket of Object.values(db.buckets)) assert.ok(![...bucket.keys()].some((k) => k.startsWith(USER)));
  assert.ok(![...db.r2.keys()].some((k) => k.startsWith(USER)));
  assert.ok(db.buckets["trade-images"].has(theirs) && db.r2.has(theirs));
  assert.equal(db.buckets["market-data"].size, 1);
});

test("account deletion refuses admins and bad ids, and stops if files will not go", async () => {
  const db = setup();
  db.tables.user_roles.push({ user_id: ADMIN, role: "admin" }, { user_id: OTHER, role: "admin" });
  const key = seed(db, OTHER, "admin-file");
  g.__caller = ADMIN;
  await assert.rejects(() => adminDeleteUser({ data: { userId: OTHER } } as any), /admin/);
  assert.ok(db.buckets["trade-images"].has(key));
  await assert.rejects(() => adminDeleteUser({ data: { userId: "" } } as any));
  const admin = client(() => null, true);
  await assert.rejects(() => purgeAccountFiles("", [{ name: "trade-images", store: folderStore(admin, "trade-images") }], r2Photos()), /bad user id/);
  // a remove that silently does nothing must not loop for ever or count as done
  seed(db, USER, "stuck");
  const stuck = { ...folderStore(admin, "trade-images"), remove: async () => {} };
  await assert.rejects(() => purgeAccountFiles(USER, [{ name: "trade-images", store: stuck }], null), /could not be removed/);
});

async function walk(action: "count" | "copy" | "verify", batch = 3, from = { folder: 0, offset: 0 }, steps = Infinity) {
  const total = { seen: 0, copied: 0, skipped: 0, ok: 0, failed: [] as string[] };
  let cursor: { folder: number; offset: number } | null = from;
  const admin = client(() => null, true);
  while (cursor && steps-- > 0) {
    const r: Awaited<ReturnType<typeof migrationStep>> = await migrationStep({ action, cursor, batch, source: folderStore(admin, "trade-images"), r2: r2Photos() });
    total.seen += r.seen; total.copied += r.copied; total.skipped += r.skipped; total.ok += r.ok;
    total.failed.push(...r.failed.map((f) => `${f.key}: ${f.reason}`));
    cursor = r.next;
  }
  return { ...total, next: cursor };
}

test("migration: interrupted, resumed, repeated, verified; Supabase is never changed", async () => {
  const db = setup();
  for (let i = 0; i < 8; i++) seed(db, USER, `u${i}`);
  for (let i = 0; i < 6; i++) seed(db, OTHER, `o${i}`);
  const before = [...db.buckets["trade-images"].keys()].sort();
  assert.equal((await walk("count")).seen, 14);

  const part = await walk("copy", 3, { folder: 0, offset: 0 }, 2);
  assert.equal(part.copied, 6);
  assert.ok(part.next);
  const rest = await walk("copy", 3, part.next!);
  assert.equal(part.copied + rest.copied, 14);
  assert.equal(db.r2.size, 14);

  const again = await walk("copy", 3);
  assert.deepEqual([again.copied, again.skipped], [0, 14]);
  const check = await walk("verify");
  assert.deepEqual([check.ok, check.failed.length], [14, 0]);
  assert.deepEqual([...db.buckets["trade-images"].keys()].sort(), before);

  // damage one copy, lose another
  const [one, two] = before;
  db.r2.get(one)!.bytes = png("corrupted");
  db.r2.delete(two);
  const bad = await walk("verify");
  assert.equal(bad.failed.length, 2);
  assert.match(bad.failed.join(), /does not match[\s\S]*|missing in R2/);
  await walk("copy");
  assert.equal((await walk("verify")).ok, 14);
});

test("migration reports failures and leaves bad files out", async () => {
  const db = setup();
  const good = seed(db, USER, "good");
  const broken = keyOf(USER, png("expected"));
  db.buckets["trade-images"].set(broken, { bytes: png("other"), type: "image/png", created: old });
  db.buckets["trade-images"].set(`${USER}/notes.txt`, { bytes: png("n"), type: "text/plain", created: old });
  const flaky = seed(db, USER, "flaky");
  db.fail = (op, key) => (op === "storage:download" && key === flaky ? "network" : undefined);
  const r = await walk("copy", 10);
  assert.equal(r.copied, 1);
  assert.equal(r.failed.length, 3);
  assert.ok(db.r2.has(good) && !db.r2.has(broken));
  db.fail = () => undefined;
  assert.equal((await walk("copy", 10)).copied, 1);
});

test("rollback: files that exist only in R2 are copied back to Supabase", async () => {
  const db = setup({ mode: "r2" });
  for (const l of ["a", "b", "c"]) await upload(png(l));
  db.tables.user_roles.push({ user_id: ADMIN, role: "admin" });
  assert.equal(db.buckets["trade-images"].size, 0);
  g.__caller = USER;
  await assert.rejects(() => photoRestoreStep({ data: {} } as any), /Forbidden/);
  g.__caller = ADMIN;
  for (let round = 0; round < 2; round++) {
    const r = await photoRestoreStep({ data: {} } as any);
    assert.deepEqual([r.ok, r.failed.length, r.next], [3, 0, null]);
  }
  assert.equal(db.buckets["trade-images"].size, 3);
  assert.equal(db.r2.size, 3);
});

test("database references are checked against R2 itself", async () => {
  const db = setup();
  const here = seed(db, USER, "here");
  const gone = seed(db, USER, "gone");
  db.r2.set(here, { ...db.buckets["trade-images"].get(here)! });
  for (let i = 0; i < 20; i++) db.tables.trades.push({ id: `t${String(i).padStart(2, "0")}`, user_id: USER, chart_image: `sb:${here}`, chart_images: [`sb:${here}`] });
  db.tables.trades.push({ id: "t99", user_id: USER, chart_image: `sb:${here}`, chart_images: [`sb:${here}`, `sb:${gone}`] });
  db.tables.analysis_shots.push({ id: "a1", user_id: USER, image: `sb:${gone}` });
  let cursor: any = { table: "trades", after: "" };
  let checked = 0;
  const missing: string[] = [];
  while (cursor) {
    const r: Awaited<ReturnType<typeof verifyRefsStep>> = await verifyRefsStep({ db: client(() => null, true), r2: r2Photos()!, cursor });
    checked += r.checked;
    missing.push(...r.missing.map((m) => m.reason));
    cursor = r.next;
  }
  assert.equal(checked, 23);
  assert.equal(missing.length, 2);
});

test("orphan scan lists only old unused files; deleting re-checks and needs PHOTO_CLEANUP", async () => {
  const db = setup({ cleanup: false });
  const orphan = seed(db, USER, "orphan");
  const fresh = seed(db, USER, "fresh", Date.now() - 3_600_000);
  const used = seed(db, USER, "used");
  const r2Only = keyOf(OTHER, png("r2-only"));
  db.r2.set(r2Only, { bytes: png("r2-only"), type: "image/png", created: old });
  db.tables.trades.push({ id: "1", user_id: USER, chart_image: `sb:${used}`, chart_images: [] });
  db.tables.user_roles.push({ user_id: ADMIN, role: "admin" });

  g.__caller = USER;
  await assert.rejects(() => photoOrphanScan({ data: { cursor: { where: "supabase", folder: 0, offset: 0 } } } as any), /Forbidden/);
  await assert.rejects(() => photoStorageStatus(), /Forbidden/);
  await assert.rejects(() => photoR2Step({ data: { action: "copy", cursor: { folder: 0, offset: 0 } } } as any), /Forbidden/);
  g.__caller = ADMIN;
  let cursor: any = { where: "supabase", folder: 0, offset: 0 };
  const found: string[] = [];
  while (cursor) {
    const r: any = await photoOrphanScan({ data: { cursor } } as any);
    found.push(...r.orphans);
    cursor = r.next;
  }
  assert.deepEqual(found.sort(), [orphan, r2Only].sort());
  assert.equal(db.buckets["trade-images"].size, 3, "a scan deletes nothing");
  await assert.rejects(() => photoOrphanDelete({ data: { keys: found } } as any), /switched off/);

  process.env.PHOTO_CLEANUP = "on";
  db.tables.analysis_shots.push({ id: "late", user_id: OTHER, image: `sb:${r2Only}` }); // used again since the scan
  assert.deepEqual(await photoOrphanDelete({ data: { keys: [...found, "../etc"] } } as any), { deleted: 1, kept: 1 });
  assert.ok(!db.buckets["trade-images"].has(orphan) && db.r2.has(r2Only));
  assert.ok(db.buckets["trade-images"].has(fresh) && db.buckets["trade-images"].has(used));
});

test("the old inline-photo mover follows the storage mode", async () => {
  for (const mode of ["supabase", "dual", "r2"] as const) {
    const db = setup({ mode });
    db.tables.user_roles.push({ user_id: ADMIN, role: "admin" });
    db.tables.photo_migration_backup = [];
    db.tables.trades.push({ id: "t", user_id: USER, chart_image: `data:image/png;base64,${Buffer.from(png("inline")).toString("base64")}`, chart_images: [] });
    g.__caller = ADMIN;
    const r = await photoMigrationBatch();
    assert.equal(r.errors.length, 0, r.errors.join());
    assert.equal(db.tables.trades[0].chart_image, `sb:${keyOf(USER, png("inline"))}`);
    assert.equal(db.buckets["trade-images"].size, mode === "r2" ? 0 : 1, mode);
    assert.equal(db.r2.size, mode === "supabase" ? 0 : 1, mode);
  }
});

const g = globalThis as any;
void worker; void cleanupRefs; void orphanScanStep; void deleteOrphans;
