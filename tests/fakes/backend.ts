/** An in-memory stand-in for Supabase (tables with owner-only rows, private buckets) and for the R2 binding. */
import { createHash } from "node:crypto";

export type Row = Record<string, any>;
type Obj = { bytes: Uint8Array; type: string; created: number };

export type Backend = {
  tables: Record<string, Row[]>;
  buckets: Record<string, Map<string, Obj>>;
  r2: Map<string, Obj & { sha256?: string }>;
  banned: Set<string>;
  /** Return an error message to make that operation fail. */
  fail: (op: string, target: string) => string | undefined;
  log: string[];
  clock: number;
};

export function newBackend(): Backend {
  return {
    tables: { trades: [], accounts: [], analyses: [], analysis_shots: [], user_kv: [], user_roles: [] },
    buckets: { "trade-images": new Map(), avatars: new Map(), "bio-media": new Map(), "social-images": new Map(), "market-data": new Map() },
    r2: new Map(),
    banned: new Set(),
    fail: () => undefined,
    log: [],
    clock: Date.now(),
  };
}

export const backend = (): Backend => (globalThis as any).__backend;

const toBytes = async (body: any): Promise<Uint8Array> =>
  body instanceof Uint8Array ? new Uint8Array(body) : new Uint8Array(await (body as Blob).arrayBuffer());

class Query {
  private filters: ((r: Row) => boolean)[] = [];
  private op: "select" | "upsert" | "update" | "delete" = "select";
  private cols: string[] | null = null;
  private opts: { count?: string; head?: boolean } = {};
  private payload: any;
  private conflict = "id";
  private sort: string | null = null;
  private from = 0;
  private to = 999; // the server hands out at most 1000 rows
  private single = false;
  constructor(private table: string, private uid: string | null) {}

  select(cols = "*", opts: { count?: string; head?: boolean } = {}) {
    this.cols = cols === "*" ? null : cols.split(",").map((c) => c.trim());
    this.opts = opts;
    return this;
  }
  eq(c: string, v: unknown) { this.filters.push((r) => r[c] === v); return this; }
  in(c: string, v: unknown[]) { this.filters.push((r) => v.includes(r[c])); return this; }
  gt(c: string, v: any) { this.filters.push((r) => r[c] > v); return this; }
  like(c: string, pattern: string) {
    const start = pattern.replace(/%$/, "");
    this.filters.push((r) => typeof r[c] === "string" && r[c].startsWith(start));
    return this;
  }
  not(c: string, how: string, v: any) {
    if (how === "is") this.filters.push((r) => r[c] !== v && r[c] !== undefined);
    else if (how === "in") {
      const list = String(v).slice(1, -1).split(",");
      this.filters.push((r) => !list.includes(r[c]));
    } else throw new Error(`fake: not ${how}`);
    return this;
  }
  overlaps(c: string, v: unknown[]) { this.filters.push((r) => (r[c] ?? []).some((x: unknown) => v.includes(x))); return this; }
  order(c: string) { this.sort = c; return this; }
  range(a: number, b: number) { this.from = a; this.to = Math.min(b, a + 999); return this; }
  limit(n: number) { this.to = this.from + n - 1; return this; }
  maybeSingle() { this.single = true; return this; }
  upsert(rows: any, opts: { onConflict?: string } = {}) { this.op = "upsert"; this.payload = Array.isArray(rows) ? rows : [rows]; this.conflict = opts.onConflict ?? "id"; return this; }
  update(values: Row) { this.op = "update"; this.payload = values; return this; }
  delete() { this.op = "delete"; return this; }

  private run(): { data: any; error: any; count?: number } {
    const db = backend();
    const failure = db.fail(`db:${this.op}`, this.table);
    if (failure) return { data: null, error: { message: failure } };
    const all = (db.tables[this.table] ??= []);
    const banned = this.uid !== null && db.banned.has(this.uid);
    const own = (r: Row) => this.uid === null || (!banned && (r.user_id === this.uid || this.table === "profiles"));
    const match = (r: Row) => own(r) && this.filters.every((f) => f(r));

    if (this.op === "upsert") {
      for (const row of this.payload as Row[]) {
        const keys = this.conflict.split(",");
        const at = all.find((r) => keys.every((k) => r[k] === row[k]));
        if (this.uid !== null && (banned || (row.user_id ?? at?.user_id) !== this.uid)) return { data: null, error: { message: "row-level security" } };
        const stamped = this.table === "trades" ? { updated_at: new Date(++db.clock).toISOString() } : {};
        if (at) Object.assign(at, structuredClone(row), stamped);
        else all.push({ ...(this.table === "analysis_shots" ? { image: null } : {}), ...structuredClone(row), ...stamped });
      }
      return { data: null, error: null };
    }
    if (this.op === "update") {
      for (const r of all.filter(match)) Object.assign(r, structuredClone(this.payload));
      return { data: null, error: null };
    }
    if (this.op === "delete") {
      const gone = all.filter(match);
      db.tables[this.table] = all.filter((r) => !gone.includes(r));
      if (this.table === "analyses") db.tables.analysis_shots = db.tables.analysis_shots.filter((s) => !gone.some((a) => a.id === s.analysis_id));
      return { data: null, error: null };
    }
    let rows = all.filter(match);
    if (this.sort) rows = [...rows].sort((a, b) => (a[this.sort!] > b[this.sort!] ? 1 : a[this.sort!] < b[this.sort!] ? -1 : 0));
    const count = rows.length;
    rows = rows.slice(this.from, this.to + 1).map((r) => structuredClone(this.cols ? Object.fromEntries(this.cols.map((c) => [c, r[c] ?? null])) : r));
    if (this.opts.head) return { data: null, error: null, count };
    return { data: this.single ? (rows[0] ?? null) : rows, error: null, count };
  }
  then<A, B>(ok: (v: any) => A, bad?: (e: unknown) => B) {
    return Promise.resolve().then(() => this.run()).then(ok, bad);
  }
}

function bucketApi(name: string, uid: string | null) {
  const db = backend();
  const bucket = (db.buckets[name] ??= new Map());
  const owns = (path: string) => uid === null || path.startsWith(`${uid}/`);
  return {
    async upload(path: string, body: any, opts: { contentType?: string; upsert?: boolean } = {}) {
      const failure = db.fail("storage:upload", path);
      if (failure) return { data: null, error: { statusCode: "500", message: failure } };
      if (!owns(path)) return { data: null, error: { statusCode: "403", message: "row-level security" } };
      if (bucket.has(path) && !opts.upsert) return { data: null, error: { statusCode: "409", message: "The resource already exists" } };
      bucket.set(path, { bytes: await toBytes(body), type: opts.contentType ?? "", created: db.clock });
      db.log.push(`supabase put ${path}`);
      return { data: { path }, error: null };
    },
    async download(path: string) {
      const failure = db.fail("storage:download", path);
      if (failure) return { data: null, error: { status: 500, message: failure } };
      const o = bucket.get(path);
      if (!o || !owns(path)) return { data: null, error: { status: 400, statusCode: "404", message: "Object not found" } };
      return { data: new Blob([o.bytes as BlobPart], { type: o.type }), error: null };
    },
    async remove(paths: string[]) {
      const failure = db.fail("storage:remove", paths[0] ?? "");
      if (failure) return { data: null, error: { message: failure } };
      for (const p of paths) if (owns(p)) bucket.delete(p);
      return { data: [], error: null };
    },
    async list(prefix: string, opts: { offset?: number; limit?: number } = {}) {
      const failure = db.fail("storage:list", prefix);
      if (failure) return { data: null, error: { message: failure } };
      const base = prefix ? `${prefix}/` : "";
      const seen = new Map<string, any>();
      for (const [path, o] of bucket) {
        if (!path.startsWith(base) || !owns(path)) continue;
        const [head, ...rest] = path.slice(base.length).split("/");
        seen.set(head, rest.length ? { name: head, id: null, metadata: null, created_at: null } : { name: head, id: path, metadata: { size: o.bytes.length }, created_at: new Date(o.created).toISOString() });
      }
      const all = [...seen.values()].sort((a, b) => a.name.localeCompare(b.name));
      const from = opts.offset ?? 0;
      return { data: all.slice(from, from + (opts.limit ?? 100)), error: null };
    },
  };
}

/** A client acting as `uid` (row rules apply), or with the service role when `uid` is null. */
export function client(uid: () => string | null, service = false) {
  const who = () => (service ? null : (uid() ?? "anonymous"));
  const channel: any = { on: () => channel, subscribe: () => channel, unsubscribe: () => {} };
  return {
    from: (table: string) => new Query(table, who()),
    storage: { from: (name: string) => bucketApi(name, who()) },
    channel: () => channel,
    auth: {
      async getSession() {
        const id = uid();
        return { data: { session: id ? { access_token: `token:${id}`, user: { id } } : null } };
      },
      async getClaims(token: string) {
        return token.startsWith("token:") ? { data: { claims: { sub: token.slice(6) } }, error: null } : { data: null, error: { message: "bad token" } };
      },
    },
  };
}

/** The Workers R2 binding, including its refusal of a write whose bytes do not match the given hash. */
export function r2Binding() {
  const db = backend();
  const check = (op: string, key: string) => {
    const failure = db.fail(op, key);
    if (failure) throw new Error(failure);
  };
  return {
    async head(key: string) {
      check("r2:head", key);
      const o = db.r2.get(key);
      return o ? { key, size: o.bytes.length } : null;
    },
    async get(key: string) {
      check("r2:get", key);
      const o = db.r2.get(key);
      return o ? { body: new Response(o.bytes as BodyInit).body, httpMetadata: { contentType: o.type } } : null;
    },
    async put(key: string, bytes: Uint8Array, opts: any) {
      check("r2:put", key);
      if (opts?.sha256 && createHash("sha256").update(bytes).digest("hex") !== opts.sha256) throw new Error("checksum mismatch");
      db.r2.set(key, { bytes: new Uint8Array(bytes), type: opts?.httpMetadata?.contentType ?? "", created: db.clock });
      db.log.push(`r2 put ${key}`);
    },
    async delete(keys: string | string[]) {
      const list = Array.isArray(keys) ? keys : [keys];
      check("r2:delete", list[0] ?? "");
      for (const k of list) db.r2.delete(k);
    },
    async list({ prefix = "", cursor, limit = 1000 }: { prefix?: string; cursor?: string; limit?: number }) {
      check("r2:list", prefix);
      const keys = [...db.r2.keys()].filter((k) => k.startsWith(prefix) && (!cursor || k > cursor)).sort();
      const part = keys.slice(0, limit);
      return {
        objects: part.map((k) => ({ key: k, size: db.r2.get(k)!.bytes.length, uploaded: new Date(db.r2.get(k)!.created) })),
        truncated: keys.length > part.length,
        cursor: part[part.length - 1],
      };
    },
  };
}
