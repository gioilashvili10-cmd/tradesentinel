/** Fresh backend, two devices and the Worker (`/api/photos`) for one test. */
import { backend, newBackend, r2Binding } from "./backend";
import { handleDownload, handleUpload } from "../../src/lib/photo-server-core";
import { photoDeps } from "../../src/lib/photo-stores.server";

export const USER = "11111111-1111-4111-8111-111111111111";
export const OTHER = "22222222-2222-4222-8222-222222222222";
export const ADMIN = "33333333-3333-4333-8333-333333333333";

function memoryStorage() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, String(v)),
    removeItem: (k: string) => void m.delete(k),
    key: (i: number) => [...m.keys()][i] ?? null,
    get length() { return m.size; },
    clear: () => m.clear(),
  };
}

export const worker = { up: true, calls: [] as string[] };

export function setup(opts: { mode?: "supabase" | "dual" | "r2"; bound?: boolean; cleanup?: boolean } = {}) {
  const g = globalThis as any;
  g.__backend = newBackend();
  g.__toasts = [];
  g.__caller = null;
  process.env.SUPABASE_URL = "http://supabase.test";
  process.env.SUPABASE_PUBLISHABLE_KEY = "publishable";
  process.env.PHOTO_STORAGE = opts.mode ?? "supabase";
  process.env.PHOTO_CLEANUP = opts.cleanup ? "on" : "";
  g.__env__ = opts.bound === false ? {} : { R2_BUCKET: r2Binding() };
  g.__devices ??= {};
  for (const d of ["a", "b"]) {
    const dev = (g.__devices[d] ??= { localStorage: memoryStorage(), images: new Map() });
    dev.localStorage.clear();
    dev.images.clear();
    dev.uid = USER;
    dev.localStorage.setItem("ts-session-v1", JSON.stringify({ userId: USER }));
  }
  worker.up = true;
  worker.calls = [];
  return backend();
}

const g = globalThis as any;
g.window = Object.assign(new EventTarget(), { localStorage: undefined });
g.document = { visibilityState: "visible", addEventListener() {}, removeEventListener() {} };
g.CustomEvent ??= class extends Event { detail: unknown; constructor(t: string, i?: any) { super(t); this.detail = i?.detail; } };
g.FileReader ??= class {
  result: string | null = null;
  error: unknown = null;
  onload?: () => void;
  onerror?: () => void;
  readAsDataURL(blob: Blob) {
    void blob.arrayBuffer().then((b) => {
      this.result = `data:${blob.type};base64,${Buffer.from(b).toString("base64")}`;
      this.onload?.();
    });
  }
};
// long timers (cleanup after load, retries) must not keep a finished test alive
const realTimeout = setTimeout;
g.setTimeout = (fn: any, ms?: number, ...args: any[]) => {
  const t: any = realTimeout(fn, ms, ...args);
  if ((ms ?? 0) >= 1000) t.unref?.();
  return t;
};
g.fetch = async (url: string, init?: RequestInit) => {
  if (!worker.up) throw new TypeError("fetch failed");
  const request = new Request(new URL(url, "http://site.test"), init);
  worker.calls.push(`${request.method} ${new URL(request.url).pathname}`);
  return request.method === "POST" ? handleUpload(request, photoDeps()) : handleDownload(request, photoDeps());
};

/** A tiny "image": real magic bytes followed by a label, so every label is a different file. */
export function png(label: string, size = 0): Uint8Array {
  const head = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  const bytes = new Uint8Array(Math.max(size, head.length + label.length));
  bytes.set(head);
  bytes.set(Buffer.from(label), head.length);
  return bytes;
}
export const dataUrl = (label: string) => `data:image/png;base64,${Buffer.from(png(label)).toString("base64")}`;
export const settle = (ms = 40) => new Promise((r) => realTimeout(r, ms));
