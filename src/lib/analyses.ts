/**
 * Chart analyses — one "file" per analysis (Notion-style): a name, a status
 * (In progress / Correct / Incorrect / …), a date, notes, and as many screenshots as you like
 * (typically one per timeframe). Screenshots are filed here from the Whiteboard or pasted in.
 *
 * Storage: metadata in localStorage, screenshots in IndexedDB (they are big), both synced to
 * the `analyses` / `analysis_shots` tables when available.
 */
import { externalize, resolveImage } from "@/lib/photo-storage";
import { queueCleanup } from "@/lib/photo-cleanup";
import { ns, nsGet, nsSet } from "./storage";
import { supabase } from "@/integrations/supabase/client";
import { addDays, isMissingTable, setCloudStatus, toKey, userId } from "./reviews";

export type AnalysisStatus = "in_progress" | "correct" | "incorrect" | "partial" | "no_prediction";
export type Bias = "Bullish" | "Bearish" | "Range";

export interface Shot {
  id: string;
  caption: string;
  createdAt: string;
  /** Only present in memory once loaded — never stored in localStorage. */
  image?: string;
}

export interface Analysis {
  id: string;
  name: string;
  status: AnalysisStatus;
  /** YYYY-MM-DD this analysis belongs to. */
  day: string;
  bias: Bias | null;
  notes: string;
  result: string;
  shots: Shot[];
  createdAt: string;
  updatedAt: string;
}

export const STATUS_META: Record<AnalysisStatus, { label: string; color: string }> = {
  in_progress: { label: "In progress", color: "#a855f7" },
  correct: { label: "Correct", color: "#34d399" },
  incorrect: { label: "Incorrect", color: "#f87171" },
  partial: { label: "Partial", color: "#fbbf24" },
  no_prediction: { label: "No prediction", color: "#94a3b8" },
};
export const STATUS_ORDER: AnalysisStatus[] = ["in_progress", "correct", "incorrect", "partial", "no_prediction"];

const KEY = "ts-analyses-v1";
const DEL = "ts-analyses-del-v1";
const SYNCED = "ts-analysis-shots-synced-v1";
/** Screenshots removed on this device whose cloud row is not confirmed gone yet (`<analysis id>:<shot id>`). */
const REMOVED = "ts-analysis-shots-removed-v1";
/** Analyses that the cloud confirmed having (this device). */
const KNOWN = "ts-analyses-known-v1";
const ACTIVE = "ts-analysis-active-v1";
const OPEN = "ts-analysis-open-v1";
const EVT = "ts-analyses-change";

/* ------------------------------ screenshots (IndexedDB) ------------------------------ */
const IMG_DB = "ts-review-images";
const mem = new Map<string, string>();
const imgKey = (aId: string, sId: string) => `${ns("")}a:${aId}:${sId}`;

function openDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    if (typeof indexedDB === "undefined") return resolve(null);
    try {
      const req = indexedDB.open(IMG_DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore("img");
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}
async function idbPut(key: string, val: string) {
  mem.set(key, val);
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((res) => {
    const tx = db.transaction("img", "readwrite");
    tx.objectStore("img").put(val, key);
    tx.oncomplete = () => res();
    tx.onerror = () => res();
    tx.onabort = () => res();
  });
  db.close();
}
async function idbGet(key: string): Promise<string | undefined> {
  const hit = mem.get(key);
  if (hit) return hit;
  const db = await openDb();
  if (!db) return undefined;
  const val = await new Promise<string | undefined>((res) => {
    const g = db.transaction("img").objectStore("img").get(key);
    g.onsuccess = () => res(typeof g.result === "string" ? g.result : undefined);
    g.onerror = () => res(undefined);
  });
  db.close();
  if (val) mem.set(key, val);
  return val;
}
async function idbDel(key: string) {
  mem.delete(key);
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((res) => {
    const tx = db.transaction("img", "readwrite");
    tx.objectStore("img").delete(key);
    tx.oncomplete = () => res();
    tx.onerror = () => res();
  });
  db.close();
}

/* ------------------------------ local store ------------------------------ */
type Store = Record<string, Analysis>;

const stripShots = (a: Analysis): Analysis => ({ ...a, shots: a.shots.map(({ image: _i, ...s }) => (void _i, s)) });

function readStore(): Store {
  try {
    const raw = JSON.parse(nsGet(KEY) || "{}") as Store;
    return raw;
  } catch {
    return {};
  }
}
function writeStore(s: Store) {
  const slim: Store = {};
  for (const a of Object.values(s)) slim[a.id] = stripShots(a);
  try {
    nsSet(KEY, JSON.stringify(slim));
  } catch {
    /* metadata is tiny; ignore */
  }
  window.dispatchEvent(new Event(EVT));
}
const readList = (k: string): string[] => {
  try {
    return JSON.parse(nsGet(k) || "[]") as string[];
  } catch {
    return [];
  }
};
const writeList = (k: string, v: string[]) => {
  try {
    nsSet(k, JSON.stringify(v));
  } catch {
    /* ignore */
  }
};

let migrated = false;
function ensureMigrated() {
  if (migrated || typeof window === "undefined") return;
  migrated = true;
  try {
    const raw = nsGet("ts-review-entries-v1");
    if (!raw || nsGet("ts-analyses-migrated-v1")) return;
    const old = Object.values(JSON.parse(raw) as Record<string, {
      id: string; start: string; title?: string; bias?: Bias | null; prediction?: string; outcome?: string; result?: string; createdAt: string;
    }>);
    nsSet("ts-analyses-migrated-v1", "1");
    if (old.length === 0) return;
    const store = readStore();
    const byDay = new Map<string, typeof old>();
    for (const e of old) byDay.set(e.start, [...(byDay.get(e.start) ?? []), e]);
    let n = Object.keys(store).length;
    for (const [day, list] of byDay) {
      const now = new Date().toISOString();
      const id = crypto.randomUUID();
      const outcomes = new Set(list.map((e) => e.outcome));
      const status: AnalysisStatus =
        outcomes.size === 1 && outcomes.has("correct") ? "correct"
        : outcomes.size === 1 && outcomes.has("wrong") ? "incorrect"
        : outcomes.size === 1 && outcomes.has("partial") ? "partial"
        : "in_progress";
      const shots: Shot[] = list.map((e) => ({ id: e.id, caption: e.title ?? "", createdAt: e.createdAt }));
      store[id] = {
        id,
        name: `Analysis #${++n}`,
        status,
        day,
        bias: list.find((e) => e.bias)?.bias ?? null,
        notes: list.map((e) => e.prediction).filter(Boolean).join("\n\n"),
        result: list.map((e) => e.result).filter(Boolean).join("\n\n"),
        shots,
        createdAt: list[0].createdAt || now,
        updatedAt: now,
      };
      // copy legacy screenshots (old key: <ns>:<entryId>:i) to the new key
      for (const e of list) {
        void idbGet(`${ns("")}${e.id}:i`).then((img) => {
          if (img) void idbPut(imgKey(id, e.id), img);
        });
      }
    }
    writeStore(store);
  } catch {
    /* migration is best-effort */
  }
}

export function loadAnalyses(): Analysis[] {
  if (typeof window === "undefined") return [];
  ensureMigrated();
  return Object.values(readStore())
    .map((a) => ({ ...a, shots: a.shots.map((s) => ({ ...s, image: mem.get(imgKey(a.id, s.id)) })) }))
    .sort((x, y) => (x.createdAt < y.createdAt ? 1 : -1));
}
export function getAnalysis(id: string): Analysis | null {
  return loadAnalyses().find((a) => a.id === id) ?? null;
}
export function onAnalysesChange(fn: () => void): () => void {
  window.addEventListener(EVT, fn);
  return () => window.removeEventListener(EVT, fn);
}

export function nextAnalysisName(): string {
  let max = 0;
  for (const a of Object.values(readStore())) {
    const m = /^Analysis #(\d+)$/i.exec(a.name.trim());
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `Analysis #${max + 1}`;
}

/* ------------------------------ cloud ------------------------------ */
type ARow = {
  id: string; name: string; status: string; day: string; bias: string | null; notes: string; result: string;
  created_at: string; updated_at: string;
};
type SRow = { id: string; analysis_id: string; position: number; caption: string; created_at: string };

const asStatus = (s: string): AnalysisStatus => (STATUS_ORDER.includes(s as AnalysisStatus) ? (s as AnalysisStatus) : "in_progress");

/** The stored file references of these cloud rows are queued for cleanup before the rows go. */
async function queueShotFiles(uid: string, column: "id" | "analysis_id", ids: string[]) {
  const { data, error } = await supabase.from("analysis_shots").select("image").eq("user_id", uid).in(column, ids);
  if (error) return;
  await queueCleanup(((data ?? []) as { image: string | null }[]).map((r) => r.image));
}

/**
 * Deletes the cloud rows of screenshots the user removed here. Only those: a row this device does not know about belongs
 * to another device and is never touched.
 */
async function deleteRemovedShots(uid: string): Promise<void> {
  const removed = readList(REMOVED);
  if (removed.length === 0) return;
  const ids = removed.map((e) => e.slice(e.indexOf(":") + 1));
  await queueShotFiles(uid, "id", ids);
  const { error } = await supabase.from("analysis_shots").delete().eq("user_id", uid).in("id", ids);
  if (error) {
    console.error("Failed to remove screenshot", error);
    return;
  }
  writeList(REMOVED, readList(REMOVED).filter((e) => !removed.includes(e)));
}

async function pushAnalysis(a: Analysis): Promise<boolean> {
  const uid = await userId();
  if (!uid) {
    setCloudStatus("offline");
    return false;
  }
  const { error } = await supabase.from("analyses").upsert({
    id: a.id, user_id: uid, name: a.name, status: a.status, day: a.day, bias: a.bias, notes: a.notes,
    result: a.result, created_at: a.createdAt, updated_at: a.updatedAt,
  });
  if (error) {
    console.error("Failed to save analysis", error);
    setCloudStatus(isMissingTable(error) ? "missing" : "offline");
    return false;
  }
  const synced = new Set(readList(SYNCED));
  for (let i = 0; i < a.shots.length; i++) {
    const s = a.shots[i];
    const row: Record<string, unknown> = {
      id: s.id, analysis_id: a.id, user_id: uid, position: i, caption: s.caption, created_at: s.createdAt,
    };
    if (!synced.has(s.id)) {
      const img = s.image ?? (await idbGet(imgKey(a.id, s.id)));
      if (img) row.image = await externalize(uid, img);
    }
    const { error: e2 } = await supabase.from("analysis_shots").upsert(row as never);
    if (e2) {
      console.error("Failed to save screenshot", e2);
      setCloudStatus("offline");
      return false;
    }
    if (row.image) synced.add(s.id);
  }
  writeList(SYNCED, [...synced]);
  await deleteRemovedShots(uid);
  return true;
}

async function persist(a: Analysis): Promise<boolean> {
  setCloudStatus("syncing");
  const ok = await pushAnalysis(a);
  if (ok) setCloudStatus("synced");
  return ok;
}

function commit(next: Analysis): Analysis {
  const a = { ...next, updatedAt: new Date().toISOString() };
  const store = readStore();
  store[a.id] = stripShots(a);
  writeStore(store);
  return a;
}

export async function createAnalysis(init: Partial<Analysis> = {}): Promise<Analysis> {
  ensureMigrated();
  const now = new Date().toISOString();
  const a = commit({
    id: crypto.randomUUID(),
    name: nextAnalysisName(),
    status: "in_progress",
    day: toKey(new Date()),
    bias: null,
    notes: "",
    result: "",
    shots: [],
    createdAt: now,
    updatedAt: now,
    ...init,
  });
  await persist(a);
  return a;
}

/** Save changed fields (name, status, notes…). Shots are managed with the helpers below. */
export async function updateAnalysis(id: string, patch: Partial<Omit<Analysis, "id" | "shots" | "createdAt">>): Promise<void> {
  const cur = readStore()[id];
  if (!cur) return;
  const a = commit({ ...cur, ...patch });
  await persist({ ...a, shots: cur.shots });
}

export async function addShot(analysisId: string, image: string, caption = ""): Promise<Shot | null> {
  const cur = readStore()[analysisId];
  if (!cur) return null;
  const shot: Shot = { id: crypto.randomUUID(), caption, createdAt: new Date().toISOString() };
  await idbPut(imgKey(analysisId, shot.id), image);
  const a = commit({ ...cur, shots: [...cur.shots, shot] });
  await persist({ ...a, shots: [...a.shots.slice(0, -1), { ...shot, image }] });
  return { ...shot, image };
}

export async function updateShot(analysisId: string, shotId: string, patch: { caption?: string }): Promise<void> {
  const cur = readStore()[analysisId];
  if (!cur) return;
  const a = commit({ ...cur, shots: cur.shots.map((s) => (s.id === shotId ? { ...s, ...patch } : s)) });
  await persist(a);
}

export async function moveShot(analysisId: string, shotId: string, dir: -1 | 1): Promise<void> {
  const cur = readStore()[analysisId];
  if (!cur) return;
  const i = cur.shots.findIndex((s) => s.id === shotId);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= cur.shots.length) return;
  const shots = [...cur.shots];
  [shots[i], shots[j]] = [shots[j], shots[i]];
  await persist(commit({ ...cur, shots }));
}

export async function deleteShot(analysisId: string, shotId: string): Promise<void> {
  const cur = readStore()[analysisId];
  if (!cur) return;
  void idbDel(imgKey(analysisId, shotId));
  writeList(REMOVED, [...new Set([...readList(REMOVED), `${analysisId}:${shotId}`])]);
  await persist(commit({ ...cur, shots: cur.shots.filter((s) => s.id !== shotId) }));
}

export async function deleteAnalysis(id: string): Promise<void> {
  const store = readStore();
  const a = store[id];
  delete store[id];
  writeStore(store);
  a?.shots.forEach((s) => void idbDel(imgKey(id, s.id)));
  if (getActiveAnalysisId() === id) setActiveAnalysis(null);
  const uid = await userId();
  if (!uid) {
    writeList(DEL, [...new Set([...readList(DEL), id])]);
    return;
  }
  await queueShotFiles(uid, "analysis_id", [id]);
  const { error } = await supabase.from("analyses").delete().eq("id", id).eq("user_id", uid);
  if (error && !isMissingTable(error)) writeList(DEL, [...new Set([...readList(DEL), id])]);
}

export async function fetchShotImage(analysisId: string, shotId: string): Promise<string | null> {
  const local = await idbGet(imgKey(analysisId, shotId));
  if (local) return local;
  const uid = await userId();
  if (!uid) return null;
  const { data, error } = await supabase.from("analysis_shots").select("image").eq("id", shotId).eq("user_id", uid).maybeSingle();
  const stored = !error && data ? (data as { image: string | null }).image : null;
  const img = stored ? await resolveImage(stored) : null;
  if (img) {
    await idbPut(imgKey(analysisId, shotId), img);
    const synced = new Set(readList(SYNCED));
    synced.add(shotId);
    writeList(SYNCED, [...synced]);
  }
  return img;
}

export async function pullAnalysesFromCloud(): Promise<void> {
  ensureMigrated();
  const uid = await userId();
  if (!uid) return;
  const pendingDel = new Set(readList(DEL));
  if (pendingDel.size) {
    await queueShotFiles(uid, "analysis_id", [...pendingDel]);
    const { error } = await supabase.from("analyses").delete().in("id", [...pendingDel]).eq("user_id", uid);
    if (!error) {
      writeList(DEL, []);
      pendingDel.clear();
    }
  }
  await deleteRemovedShots(uid);
  const stillRemoved = new Set(readList(REMOVED).map((e) => e.slice(e.indexOf(":") + 1)));
  const [{ data: aRows, error }, { data: sRows, error: sError }] = await Promise.all([
    supabase.from("analyses").select("id,name,status,day,bias,notes,result,created_at,updated_at").eq("user_id", uid),
    supabase.from("analysis_shots").select("id,analysis_id,position,caption,created_at").eq("user_id", uid).order("position"),
  ]);
  if (error) {
    console.error("Failed to load analyses", error);
    setCloudStatus(isMissingTable(error) ? "missing" : "offline");
    return;
  }
  const shotsBy = new Map<string, Shot[]>();
  for (const r of (sRows ?? []) as SRow[]) {
    if (stillRemoved.has(r.id)) continue; // removed here, the cloud has not caught up
    shotsBy.set(r.analysis_id, [...(shotsBy.get(r.analysis_id) ?? []), { id: r.id, caption: r.caption ?? "", createdAt: r.created_at }]);
  }
  const store = readStore();
  const cloudIds = new Set<string>();
  const toPush: Analysis[] = [];
  const synced = new Set(readList(SYNCED));
  for (const r of (aRows ?? []) as ARow[]) {
    if (pendingDel.has(r.id)) continue;
    cloudIds.add(r.id);
    const c: Analysis = {
      id: r.id, name: r.name, status: asStatus(r.status), day: r.day, bias: (r.bias as Bias | null) ?? null,
      notes: r.notes ?? "", result: r.result ?? "", shots: shotsBy.get(r.id) ?? [], createdAt: r.created_at, updatedAt: r.updated_at,
    };
    const l = store[r.id];
    if (!l || new Date(c.updatedAt) > new Date(l.updatedAt)) {
      store[r.id] = c;
      c.shots.forEach((s) => synced.add(s.id)); // cloud already has these images
    } else {
      // a screenshot added on another device may be missing here even though this copy is as new: show it, keep it
      const here = new Set(l.shots.map((x) => x.id));
      const extra = c.shots.filter((x) => !here.has(x.id));
      if (extra.length) {
        store[r.id] = { ...l, shots: [...l.shots, ...extra] };
        extra.forEach((s) => synced.add(s.id));
      }
      if (new Date(c.updatedAt) < new Date(l.updatedAt)) toPush.push(store[r.id]);
    }
    // Screenshots this device has that the cloud has no row for (e.g. the account moved to a new database): forget that
    // they were "synced" so the next push uploads the images again instead of leaving them only in this browser.
    if (!sError) {
      const lc = store[r.id];
      const inCloud = new Set(c.shots.map((x) => x.id));
      const lost = (lc?.shots ?? []).filter((x) => !inCloud.has(x.id));
      if (lc && lost.length) {
        lost.forEach((x) => synced.delete(x.id));
        if (!toPush.some((p) => p.id === lc.id)) toPush.push(lc);
      }
    }
  }
  // Known to have been in the cloud and now missing = deleted on another device: remove it here instead of re-uploading it.
  // (An empty cloud list proves nothing: it could be a blocked or failed read, so then nothing is ever removed.)
  const known = new Set(cloudIds.size > 0 ? readList(KNOWN) : []);
  for (const l of Object.values(store)) {
    if (cloudIds.has(l.id)) continue;
    if (known.has(l.id)) delete store[l.id];
    else toPush.push(l);
  }
  writeList(SYNCED, [...synced]);
  writeStore(store);
  let ok = true;
  for (const a of toPush) {
    const pushed = await pushAnalysis(a);
    if (pushed) cloudIds.add(a.id);
    ok = pushed && ok;
  }
  if (cloudIds.size > 0) writeList(KNOWN, [...cloudIds]);
  if (ok) setCloudStatus("synced");
}

/* ------------------------------ active analysis (where the board files screenshots) ------------------------------ */
export function getActiveAnalysisId(): string | null {
  const id = nsGet(ACTIVE);
  return id && readStore()[id] ? id : null;
}
export function setActiveAnalysis(id: string | null) {
  try {
    if (id) nsSet(ACTIVE, id);
    else localStorage.removeItem(ns(ACTIVE));
  } catch {
    /* ignore */
  }
  window.dispatchEvent(new Event(EVT));
}
/** Ask the Reviews page to open a specific analysis on its next mount. */
export function requestOpenAnalysis(id: string) {
  try {
    nsSet(OPEN, id);
  } catch {
    /* ignore */
  }
}
export function takeOpenRequest(): string | null {
  const id = nsGet(OPEN);
  if (id) {
    try {
      localStorage.removeItem(ns(OPEN));
    } catch {
      /* ignore */
    }
  }
  return id && readStore()[id] ? id : null;
}

/** Add a screenshot to the active analysis (creating "Analysis #N" if none is active). */
/** Which analysis shot came from which board chart, so re-capturing the same chart updates it instead of stacking a copy. */
const SRC_KEY = "ts-board-shot-src-v1";
const readSrc = (): Record<string, string> => {
  try { return JSON.parse(localStorage.getItem(SRC_KEY) || "{}"); } catch { return {}; }
};
const writeSrc = (m: Record<string, string>) => { try { localStorage.setItem(SRC_KEY, JSON.stringify(m)); } catch { /* ignore */ } };

/** Swap the picture of an existing shot (keeps its place, caption and id). */
export async function replaceShotImage(analysisId: string, shotId: string, image: string): Promise<boolean> {
  const cur = readStore()[analysisId];
  if (!cur || !cur.shots.some((s) => s.id === shotId)) return false;
  const uid = await userId();
  if (uid) await queueShotFiles(uid, "id", [shotId]); // the old picture; kept if the new one turns out to be the same file
  await idbPut(imgKey(analysisId, shotId), image);
  writeList(SYNCED, readList(SYNCED).filter((x) => x !== shotId)); // force re-upload of the new picture
  const a = commit({ ...cur });
  await persist({ ...a, shots: a.shots.map((s) => (s.id === shotId ? { ...s, image } : s)) });
  return true;
}

let lastFiled: { image: string; at: number } | null = null;
let filing = false;

/**
 * Put a board screenshot into the open analysis. `sourceId` identifies the chart on the board:
 * capturing the same chart again REPLACES its earlier shot (so you never get a blank copy plus a marked-up one).
 */
export async function fileScreenshot(
  image: string,
  sourceId?: string,
): Promise<{ analysis: Analysis; shotCount: number; synced: boolean; replaced: boolean; skipped: boolean }> {
  let id = getActiveAnalysisId();
  // double-click / key-repeat guard: the very same picture within a few seconds is not added twice
  if (filing || (lastFiled && lastFiled.image === image && Date.now() - lastFiled.at < 4000)) {
    const a = id ? getAnalysis(id) : null;
    if (a) return { analysis: a, shotCount: a.shots.length, synced: true, replaced: false, skipped: true };
  }
  filing = true;
  try {
    if (!id) {
      const created = await createAnalysis();
      id = created.id;
      setActiveAnalysis(id);
    }
    const map = readSrc();
    const key = sourceId ? `${id}|${sourceId}` : "";
    const prev = key ? map[key] : undefined;
    let replaced = false;
    if (prev) replaced = await replaceShotImage(id, prev, image);
    if (!replaced) {
      const shot = await addShot(id, image);
      if (shot && key) {
        map[key] = shot.id;
        writeSrc(map);
      }
    }
    lastFiled = { image, at: Date.now() };
    const analysis = getAnalysis(id)!;
    return { analysis, shotCount: analysis.shots.length, synced: true, replaced, skipped: false };
  } finally {
    filing = false;
  }
}

/* ------------------------------ stats helpers ------------------------------ */
export function accuracyOf(list: { status: AnalysisStatus }[]): { pct: number | null; correct: number; decided: number } {
  const correct = list.filter((a) => a.status === "correct").length;
  const partial = list.filter((a) => a.status === "partial").length;
  const wrong = list.filter((a) => a.status === "incorrect").length;
  const decided = correct + partial + wrong;
  return { pct: decided ? ((correct + partial * 0.5) / decided) * 100 : null, correct, decided };
}
export const weekAgoKey = (n: number) => toKey(addDays(new Date(), -n));
