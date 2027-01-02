// Persistent (IndexedDB) screenshot cache. Screenshots are large base64 blobs;
// re-downloading them on every page load was the app's #1 database cost.
// Entries are keyed by trade id and stamped with the trade's updated_at, so a
// trade edited on another device is re-fetched while unchanged ones never are.

type Imgs = { chartImage?: string; chartImages?: string[] };
/** `stored`: the database values these pictures were loaded from (references, or fingerprints of old inline photos). */
type Entry = { id: string; stamp: string; imgs: Imgs; stored?: string[] };

const DB = "ts-trade-images";
const STORE = "images";
let dbp: Promise<IDBDatabase | null> | null = null;

function open(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  if (!dbp) {
    dbp = new Promise((resolve) => {
      try {
        const req = indexedDB.open(DB, 1);
        req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: "id" });
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }
  return dbp;
}

export async function readStoredImages(ids: string[]): Promise<Map<string, Entry>> {
  const out = new Map<string, Entry>();
  const db = await open();
  if (!db || ids.length === 0) return out;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE, "readonly");
      const st = tx.objectStore(STORE);
      for (const id of ids) {
        const r = st.get(id);
        r.onsuccess = () => { if (r.result) out.set(id, r.result as Entry); };
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch { resolve(); }
  });
  return out;
}

export async function writeStoredImages(entries: Entry[]) {
  const db = await open();
  if (!db || entries.length === 0) return;
  try {
    const tx = db.transaction(STORE, "readwrite");
    const st = tx.objectStore(STORE);
    for (const e of entries) st.put(e);
  } catch { /* quota / private mode: fall back to network next time */ }
}
