/**
 * Screenshots the user removed, waiting to be deleted from storage.
 *
 * A reference is queued (on the account, so any device can finish the job) before the row that used it is changed or
 * deleted. After a week the server is asked to delete the files; it keeps every file that some row still uses.
 */
import { isStoredRef } from "./photo-refs";
import { editSyncedList, readSyncedList } from "./kvSync";
import { photoCleanup } from "./photo-cleanup.functions";
import { nsGet } from "./storage";

export const CLEANUP_KEY = "ts-photo-cleanup-v1";
export const CLEANUP_GRACE_MS = 7 * 86_400_000;
const BATCH = 20;
const MAX_QUEUED = 2000;

type Entry = { id: string; at: number };

/** Never throws: losing an entry only leaves a file behind, which the admin's orphan scan finds. */
export async function queueCleanup(values: readonly (string | null | undefined)[], now = Date.now()): Promise<void> {
  const refs = [...new Set(values.filter(isStoredRef))];
  if (refs.length === 0) return;
  try {
    await editSyncedList<Entry>(CLEANUP_KEY, (list) => {
      const byId = new Map(list.map((e) => [e.id, e]));
      for (const id of refs) byId.set(id, { id, at: now });
      return [...byId.values()].slice(-MAX_QUEUED);
    });
  } catch (e) {
    console.error("could not queue photos for cleanup", e);
  }
}

let running = false;

export async function runCleanup(now = Date.now()): Promise<void> {
  if (running) return;
  running = true;
  try {
    let list = await readSyncedList<Entry>(CLEANUP_KEY);
    if (!list) {
      try {
        list = JSON.parse(nsGet(CLEANUP_KEY) || "[]") as Entry[];
      } catch {
        list = [];
      }
    }
    const due = list.filter((e) => e && isStoredRef(e.id) && now - e.at >= CLEANUP_GRACE_MS).slice(0, BATCH);
    if (due.length === 0) return;
    const res = await photoCleanup({ data: { refs: due.map((e) => e.id) } });
    if (res.disabled) return; // cleanup is switched off on the server: keep the queue
    const done = new Set([...res.deleted, ...res.kept, ...res.rejected]);
    if (done.size === 0) return;
    const asked = new Map(due.map((e) => [e.id, e.at]));
    // an entry queued again while we were away stays
    await editSyncedList<Entry>(CLEANUP_KEY, (cur) => cur.filter((e) => !(done.has(e.id) && asked.get(e.id) === e.at)));
  } catch (e) {
    console.error("photo cleanup failed, will be retried", e);
  } finally {
    running = false;
  }
}
