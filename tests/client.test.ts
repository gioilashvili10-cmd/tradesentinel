// The app's own sync code running on two simulated devices, through the real /api/photos handlers.
import { test } from "node:test";
import assert from "node:assert/strict";
import { OTHER, USER, dataUrl, png, settle, setup, worker } from "./fakes/env";

const g = globalThis as any;
let n = 0;
/** A freshly started browser (module state empty; its storage is what `setup` left or the previous start wrote). */
async function start(d: "a" | "b") {
  const bundle = `./device-${d}.mjs?${++n}`; // a new query string is a new module instance
  return (await import(bundle)) as typeof import("./device");
}
type Device = Awaited<ReturnType<typeof start>>;

async function pull(dev: Device) {
  await dev.sync.pullFromCloud(USER);
  await settle();
}
const list = (dev: Device) => dev.cache.readCachedTrades() ?? [];
const newTrade = (id: string, images: string[]) => ({
  id, datetime: "2026-12-01T10:00", ticker: "NQ", direction: "Long" as const, status: "Win" as const, risked: 100, returned: 200,
  chartImage: images[0], chartImages: images.length ? images : undefined,
});
async function save(dev: Device, trades: any[]) {
  dev.cache.cacheTrades(trades);
  await dev.sync.pushTrades(trades);
  await settle();
}
const row = (db: ReturnType<typeof setup>, id: string) => db.tables.trades.find((t) => t.id === id)!;
const ref = async (db: ReturnType<typeof setup>, label: string) => {
  const { createHash } = await import("node:crypto");
  return `sb:${USER}/${createHash("sha256").update(png(label)).digest("hex").slice(0, 40)}.png`;
};
const path = (r: string) => r.slice(3);
const files = (db: ReturnType<typeof setup>) => db.buckets["trade-images"];

async function seeded(labels: string[], opts: Parameters<typeof setup>[0] = {}) {
  const db = setup(opts);
  const a = await start("a");
  await pull(a);
  await save(a, [newTrade("t1", labels.map(dataUrl))]);
  return { db, a };
}

test("a new trade's screenshots are stored as references, in order, and show on a second device", async () => {
  const { db } = await seeded(["one", "two", "three"], { mode: "dual" });
  const refs = [await ref(db, "one"), await ref(db, "two"), await ref(db, "three")];
  assert.deepEqual(row(db, "t1").chart_images, refs);
  assert.equal(row(db, "t1").chart_image, refs[0]);
  assert.equal(files(db).size, 3);
  assert.equal(db.r2.size, 3);
  assert.ok(worker.calls.includes("POST /api/photos"));
  const b = await start("b");
  await pull(b);
  assert.deepEqual(list(b)[0].chartImages, ["one", "two", "three"].map(dataUrl));
});

test("Worker down: upload and download still work straight against Supabase", async () => {
  const db = setup({ mode: "dual" });
  worker.up = false;
  const a = await start("a");
  await pull(a);
  await save(a, [newTrade("t1", [dataUrl("one")])]);
  assert.deepEqual(row(db, "t1").chart_images, [await ref(db, "one")]);
  assert.equal(files(db).size, 1);
  const b = await start("b");
  await pull(b);
  assert.deepEqual(list(b)[0].chartImages, [dataUrl("one")]);
});

test("r2 mode: the file lives in R2 only and is read back; if the Worker is down the save goes to Supabase", async () => {
  const { db, a } = await seeded(["one"], { mode: "r2" });
  assert.deepEqual([files(db).size, db.r2.size], [0, 1]);
  const b = await start("b");
  await pull(b);
  assert.deepEqual(list(b)[0].chartImages, [dataUrl("one")]);
  worker.up = false;
  await save(a, [{ ...list(a)[0], chartImages: [dataUrl("one"), dataUrl("two")] }]);
  assert.deepEqual(row(db, "t1").chart_images, [await ref(db, "one"), await ref(db, "two")]);
  assert.ok(files(db).has(path(await ref(db, "two"))));
});

test("a screenshot that fails to load keeps its reference through editing and adding", async () => {
  const { db } = await seeded(["one", "two", "three"]);
  const two = await ref(db, "two");
  db.fail = (op, target) => (op === "storage:download" && target === path(two) ? "timeout" : undefined);
  const b = await start("b");
  await pull(b);
  assert.deepEqual(list(b)[0].chartImages, [dataUrl("one"), two, dataUrl("three")]);
  assert.equal(g.__devices.b.images.size, 0, "an incomplete set is not kept on the device");

  await save(b, [{ ...list(b)[0], notes: "edited" }]);
  assert.equal(row(db, "t1").notes, "edited");
  assert.deepEqual(row(db, "t1").chart_images, [await ref(db, "one"), two, await ref(db, "three")]);
  await save(b, [{ ...list(b)[0], chartImages: [...list(b)[0].chartImages!, dataUrl("four")] }]);
  assert.deepEqual(row(db, "t1").chart_images, [await ref(db, "one"), two, await ref(db, "three"), await ref(db, "four")]);

  db.fail = () => undefined;
  const again = await start("b");
  await pull(again);
  assert.deepEqual(list(again)[0].chartImages, ["one", "two", "three", "four"].map(dataUrl));
});

test("saving before the screenshots have loaded does not overwrite them", async () => {
  const { db } = await seeded(["one", "two"]);
  const b = await start("b");
  await b.sync.pullFromCloud(USER); // no waiting: the list is there, the pictures are not
  const early = { ...list(b)[0], chartImage: dataUrl("new"), chartImages: [dataUrl("new")] };
  await save(b, [early]);
  const stored = row(db, "t1").chart_images;
  for (const label of ["one", "two", "new"]) assert.ok(stored.includes(await ref(db, label)), label);
  assert.equal(stored.length, 3);
});

test("a copy taken before the screenshots arrived cannot remove them, even after they have loaded", async () => {
  const { db } = await seeded(["one", "two"]);
  const b = await start("b");
  await b.sync.pullFromCloud(USER);
  const stale = structuredClone(list(b)[0]); // taken now; a form or a page keeps holding it
  await settle(); // the pictures arrive meanwhile
  assert.equal(list(b)[0].chartImages!.length, 2);
  await save(b, [{ ...stale, chartImage: dataUrl("new"), chartImages: [dataUrl("new")] }]);
  const stored = row(db, "t1").chart_images;
  assert.equal(stored.length, 3);
  for (const label of ["one", "two", "new"]) assert.ok(stored.includes(await ref(db, label)), label);
});

test("adding and then removing screenshots in one sitting does exactly that", async () => {
  const { db, a } = await seeded(["one"]);
  await save(a, [{ ...list(a)[0], chartImages: [dataUrl("one"), dataUrl("two"), dataUrl("three")] }]);
  await save(a, [{ ...list(a)[0], chartImage: dataUrl("two"), chartImages: [dataUrl("two"), dataUrl("three")] }]);
  assert.deepEqual(row(db, "t1").chart_images, [await ref(db, "two"), await ref(db, "three")]);
  await save(a, [{ ...list(a)[0], chartImages: [dataUrl("three"), dataUrl("two")], chartImage: dataUrl("three") }]);
  assert.deepEqual(row(db, "t1").chart_images, [await ref(db, "three"), await ref(db, "two")], "order is kept as the user set it");
  const b = await start("b");
  await pull(b);
  await save(b, [{ ...list(b)[0], chartImage: dataUrl("two"), chartImages: [dataUrl("two")] }]);
  assert.deepEqual(row(db, "t1").chart_images, [await ref(db, "two")]);
});

test("a screenshot added on another device survives an edit on a device that never loaded it", async () => {
  const { db, a } = await seeded(["one"]);
  const b = await start("b");
  await pull(b);
  await save(b, [{ ...list(b)[0], chartImages: [dataUrl("one"), dataUrl("from-b")] }]);
  await save(a, [{ ...list(a)[0], chartImage: dataUrl("from-a"), chartImages: [dataUrl("from-a")] }]); // a removes "one"
  const stored = row(db, "t1").chart_images;
  assert.deepEqual([...stored].sort(), [await ref(db, "from-a"), await ref(db, "from-b")].sort());
});

test("if the stored list cannot be read, nothing is written over it", async () => {
  const { db, a } = await seeded(["one", "two"]);
  db.fail = (op, table) => (op === "db:select" && table === "trades" ? "timeout" : undefined);
  await save(a, [{ ...list(a)[0], chartImages: [dataUrl("three")], chartImage: dataUrl("three") }]);
  assert.deepEqual(row(db, "t1").chart_images, [await ref(db, "one"), await ref(db, "two")]);
  assert.ok(g.__toasts.some((t: string) => /retried/.test(t)));
});

test("removing one screenshot removes exactly that one and queues its file", async () => {
  const { db, a } = await seeded(["one", "two", "three"], { mode: "dual", cleanup: true });
  await save(a, [{ ...list(a)[0], chartImage: dataUrl("one"), chartImages: [dataUrl("one"), dataUrl("three")] }]);
  assert.deepEqual(row(db, "t1").chart_images, [await ref(db, "one"), await ref(db, "three")]);
  const two = await ref(db, "two");
  const queued = JSON.parse(db.tables.user_kv.find((r) => r.key === "ts-photo-cleanup-v1")!.value);
  assert.deepEqual(queued.map((e: any) => e.id), [two]);

  await a.cleanup.runCleanup();
  assert.ok(files(db).has(path(two)), "nothing is deleted within a week");
  await a.cleanup.runCleanup(Date.now() + 8 * 86_400_000);
  assert.ok(!files(db).has(path(two)) && !db.r2.has(path(two)));
  assert.equal(files(db).size, 2);
  assert.deepEqual(JSON.parse(db.tables.user_kv.find((r) => r.key === "ts-photo-cleanup-v1")!.value), []);
});

test("removing every screenshot is saved, and stays removed after a restart", async () => {
  const { db, a } = await seeded(["one", "two"]);
  await save(a, [{ ...list(a)[0], chartImage: undefined, chartImages: [] }]);
  assert.deepEqual(row(db, "t1").chart_images, []);
  assert.equal(row(db, "t1").chart_image, null);
  assert.ok(!list(a)[0].chartImage && !list(a)[0].chartImages?.length);
  const b = await start("b");
  await pull(b);
  assert.ok(!list(b)[0].chartImage && !list(b)[0].chartImages?.length);
});

test("a save that does not mention screenshots never clears them", async () => {
  const { db, a } = await seeded(["one"]);
  await save(a, [{ ...list(a)[0], chartImage: undefined, chartImages: undefined, notes: "text only" }]);
  assert.deepEqual(row(db, "t1").chart_images, [await ref(db, "one")]);
});

test("deleting a trade deletes its file later, but not one a copy still uses", async () => {
  const { db, a } = await seeded(["shared", "own"], { cleanup: true });
  const [shared, own] = [await ref(db, "shared"), await ref(db, "own")];
  await save(a, [list(a)[0], newTrade("t2", [dataUrl("shared")])]);
  await save(a, [list(a).find((t) => t.id === "t2")!]);
  assert.equal(db.tables.trades.length, 1);
  await a.cleanup.runCleanup(Date.now() + 8 * 86_400_000);
  assert.ok(files(db).has(path(shared)), "still used by the copy");
  assert.ok(!files(db).has(path(own)));
});

test("with cleanup switched off the queue is kept", async () => {
  const { db, a } = await seeded(["one"], { cleanup: false });
  await save(a, []);
  await a.cleanup.runCleanup(Date.now() + 8 * 86_400_000);
  assert.equal(files(db).size, 1);
  assert.equal(JSON.parse(db.tables.user_kv.find((r) => r.key === "ts-photo-cleanup-v1")!.value).length, 1);
});

test("old inline (base64) screenshots still load and survive an edit", async () => {
  const db = setup();
  db.tables.trades.push({ id: "t1", user_id: USER, ticker: "NQ", direction: "Long", status: "Win", datetime: "2026-01-01T10:00:00Z", risked: 1, returned: 2, chart_image: dataUrl("legacy"), chart_images: [], updated_at: "1" });
  const a = await start("a");
  await pull(a);
  assert.equal(list(a)[0].chartImage, dataUrl("legacy"));
  await save(a, [{ ...list(a)[0], notes: "x" }]);
  assert.ok([dataUrl("legacy"), await ref(db, "legacy")].includes(row(db, "t1").chart_image));
});

test("an upload that fails everywhere keeps the picture inline instead of losing it", async () => {
  const db = setup();
  db.fail = (op) => (op === "storage:upload" ? "down" : undefined);
  const a = await start("a");
  await pull(a);
  await save(a, [newTrade("t1", [dataUrl("one")])]);
  assert.deepEqual(row(db, "t1").chart_images, [dataUrl("one")]);
});

test("another account on this device cannot reach the first account's files", async () => {
  const { db } = await seeded(["one"], { mode: "dual" });
  g.__devices.b.uid = OTHER;
  g.__devices.b.localStorage.setItem("ts-session-v1", JSON.stringify({ userId: OTHER }));
  const b = await start("b");
  assert.equal(await b.photos.resolveImage(await ref(db, "one")), null);
});

/* -------------------------------------------------------------- analyses */

const shots = (db: ReturnType<typeof setup>) => db.tables.analysis_shots;

test("a device with an older copy does not delete another device's analysis screenshot", async () => {
  const db = setup();
  const a = await start("a");
  const made = await a.analyses.createAnalysis({ name: "A1" });
  await a.analyses.addShot(made.id, dataUrl("first"));
  const b = await start("b");
  await b.analyses.pullAnalysesFromCloud();
  await a.analyses.addShot(made.id, dataUrl("second"));
  await b.analyses.updateAnalysis(made.id, { notes: "from b" });
  assert.equal(shots(db).length, 2);
  await b.analyses.pullAnalysesFromCloud();
  assert.equal(b.analyses.getAnalysis(made.id)!.shots.length, 2, "and it shows up there");
});

test("removing an analysis screenshot reaches the cloud and other devices, then its file is cleaned", async () => {
  const db = setup({ cleanup: true });
  const a = await start("a");
  const made = await a.analyses.createAnalysis({ name: "A1" });
  const one = await a.analyses.addShot(made.id, dataUrl("first"));
  await a.analyses.addShot(made.id, dataUrl("second"));
  const b = await start("b");
  await b.analyses.pullAnalysesFromCloud();
  await settle(5);
  await a.analyses.deleteShot(made.id, one!.id);
  assert.equal(shots(db).length, 1);
  await b.analyses.pullAnalysesFromCloud();
  assert.equal(b.analyses.getAnalysis(made.id)!.shots.length, 1);
  await a.cleanup.runCleanup(Date.now() + 8 * 86_400_000);
  assert.ok(!files(db).has(path(await ref(db, "first"))));
  assert.ok(files(db).has(path(await ref(db, "second"))));
});

test("a removal that could not reach the cloud is retried and does not come back", async () => {
  const db = setup();
  const a = await start("a");
  const made = await a.analyses.createAnalysis({ name: "A1" });
  const one = await a.analyses.addShot(made.id, dataUrl("first"));
  db.fail = (op, table) => (op === "db:delete" && table === "analysis_shots" ? "offline" : undefined);
  await a.analyses.deleteShot(made.id, one!.id);
  await a.analyses.pullAnalysesFromCloud();
  assert.equal(a.analyses.getAnalysis(made.id)!.shots.length, 0);
  assert.equal(shots(db).length, 1);
  db.fail = () => undefined;
  await a.analyses.pullAnalysesFromCloud();
  assert.equal(shots(db).length, 0);
});

test("deleting a whole analysis queues its files; replacing a picture queues the old one", async () => {
  const db = setup({ cleanup: true });
  const a = await start("a");
  const made = await a.analyses.createAnalysis({ name: "A1" });
  const shot = await a.analyses.addShot(made.id, dataUrl("before"));
  await a.analyses.replaceShotImage(made.id, shot!.id, dataUrl("after"));
  assert.equal(shots(db)[0].image, await ref(db, "after"));
  await a.cleanup.runCleanup(Date.now() + 8 * 86_400_000);
  assert.ok(!files(db).has(path(await ref(db, "before"))) && files(db).has(path(await ref(db, "after"))));
  await a.analyses.deleteAnalysis(made.id);
  await a.cleanup.runCleanup(Date.now() + 9 * 86_400_000);
  assert.equal(files(db).size, 0);
});
