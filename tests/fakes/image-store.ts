// IndexedDB, as a map per device.
declare const __DEVICE: string;
const store = () => (globalThis as any).__devices[__DEVICE].images as Map<string, any>;
export async function readStoredImages(ids: string[]) {
  return new Map(ids.filter((id) => store().has(id)).map((id) => [id, store().get(id)]));
}
export async function writeStoredImages(entries: { id: string }[]) {
  for (const e of entries) store().set(e.id, structuredClone(e));
}
