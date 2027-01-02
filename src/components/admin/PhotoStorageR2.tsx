import { useCallback, useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { HardDrive, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { photoOrphanDelete, photoOrphanScan, photoR2Step, photoRefsStep, photoRestoreStep, photoStorageStatus } from "@/lib/photo-admin.functions";
import type { OrphanCursor, RefCursor, WalkCursor } from "@/lib/photo-server-core";

type Job = "copy" | "verify" | "scan" | "delete" | "back";
type Problem = { key: string; reason: string };
type Tally = { total: number; seen: number; copied: number; skipped: number; ok: number; failed: number };
const EMPTY: Tally = { total: 0, seen: 0, copied: 0, skipped: 0, ok: 0, failed: 0 };
/** Where a stopped or interrupted copy continues from (this browser). Starting over is also safe: copied files are skipped. */
const RESUME = "ts-admin-r2-copy-v1";

const readResume = (): { cursor: WalkCursor; tally: Tally } | null => {
  try {
    return JSON.parse(localStorage.getItem(RESUME) || "null");
  } catch {
    return null;
  }
};
const writeResume = (v: { cursor: WalkCursor; tally: Tally } | null) => {
  try {
    if (v) localStorage.setItem(RESUME, JSON.stringify(v));
    else localStorage.removeItem(RESUME);
  } catch {
    /* ignore */
  }
};

/** Admin: copies screenshot files to Cloudflare R2, checks them, and clears files nothing uses. */
export function PhotoStorageR2() {
  const statusFn = useServerFn(photoStorageStatus);
  const stepFn = useServerFn(photoR2Step);
  const refsFn = useServerFn(photoRefsStep);
  const scanFn = useServerFn(photoOrphanScan);
  const deleteFn = useServerFn(photoOrphanDelete);
  const restoreFn = useServerFn(photoRestoreStep);
  const [status, setStatus] = useState<{ bound: boolean; mode: string; cleanup: boolean } | null>(null);
  const [job, setJob] = useState<Job | null>(null);
  const [tally, setTally] = useState<Tally>(EMPTY);
  const [problems, setProblems] = useState<Problem[]>([]);
  const [orphans, setOrphans] = useState<string[] | null>(null);
  const [message, setMessage] = useState("");
  const [fatal, setFatal] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [canResume, setCanResume] = useState(false);
  const stop = useRef(false);

  const load = useCallback(async () => {
    try {
      setStatus(await statusFn());
    } catch (e) {
      setFatal((e as Error).message);
    }
  }, [statusFn]);
  useEffect(() => {
    void load();
    setCanResume(!!readResume());
  }, [load]);

  /** A dropped connection or a slow step is retried; every step can be repeated safely. */
  async function retrying<T>(call: () => Promise<T>): Promise<T> {
    for (let failures = 0; ; ) {
      try {
        const r = await call();
        setFatal("");
        return r;
      } catch (e) {
        if (++failures >= 5 || stop.current) throw e;
        setFatal(`Connection hiccup, retrying… (${(e as Error).message})`);
        await new Promise((res) => setTimeout(res, 1500 * failures));
      }
    }
  }

  async function begin(kind: Job, work: () => Promise<void>) {
    stop.current = false;
    setJob(kind);
    setFatal("");
    setMessage("");
    setProblems([]);
    setConfirming(false);
    try {
      await work();
    } catch (e) {
      setFatal((e as Error).message);
    } finally {
      setJob(null);
    }
  }

  const note = (found: Problem[]) => found.length && setProblems((p) => [...p, ...found].slice(-30));

  async function countFiles() {
    let cursor: WalkCursor | null = { folder: 0, offset: 0 };
    let total = 0;
    while (cursor && !stop.current) {
      const at: WalkCursor = cursor;
      const r = await retrying(() => stepFn({ data: { action: "count", cursor: at } }));
      total += r.seen;
      cursor = r.next;
      setTally((t) => ({ ...t, total }));
    }
    return total;
  }

  const copy = (resume: boolean) =>
    begin("copy", async () => {
      const saved = resume ? readResume() : null;
      let t: Tally = saved?.tally ?? { ...EMPTY };
      setTally(t);
      if (!saved) t = { ...t, total: await countFiles() };
      let cursor: WalkCursor | null = saved?.cursor ?? { folder: 0, offset: 0 };
      while (cursor && !stop.current) {
        const at: WalkCursor = cursor;
        const r = await retrying(() => stepFn({ data: { action: "copy", cursor: at } }));
        t = { ...t, seen: t.seen + r.seen, copied: t.copied + r.copied, skipped: t.skipped + r.skipped, failed: t.failed + r.failed.length };
        cursor = r.next;
        setTally(t);
        note(r.failed);
        writeResume(cursor ? { cursor, tally: t } : null);
        setCanResume(!!cursor);
      }
      setMessage(cursor ? "Stopped. Continue resumes from here." : "Copy finished. Run Check to compare every file.");
    });

  const verify = () =>
    begin("verify", async () => {
      let t: Tally = { ...EMPTY };
      setTally(t);
      t = { ...t, total: await countFiles() };
      let cursor: WalkCursor | null = { folder: 0, offset: 0 };
      while (cursor && !stop.current) {
        const at: WalkCursor = cursor;
        const r = await retrying(() => stepFn({ data: { action: "verify", cursor: at } }));
        t = { ...t, seen: t.seen + r.seen, ok: t.ok + r.ok, failed: t.failed + r.failed.length };
        cursor = r.next;
        setTally(t);
        note(r.failed);
      }
      let refs: RefCursor | null = { table: "trades", after: "" };
      let checked = 0;
      let missing = 0;
      while (refs && !stop.current) {
        const at: RefCursor = refs;
        const r = await retrying(() => refsFn({ data: { cursor: at } }));
        checked += r.checked;
        missing += r.missing.length;
        refs = r.next;
        note(r.missing);
        setMessage(`Database references checked: ${checked}, missing in R2: ${missing}`);
      }
      if (!stop.current)
        setMessage(
          t.failed === 0 && missing === 0
            ? `All good: ${t.ok} files match and ${checked} database references are in R2.`
            : `Check found problems: ${t.failed} files, ${missing} missing references. Run Copy again, then Check.`,
        );
    });

  const scan = () =>
    begin("scan", async () => {
      setOrphans(null);
      const found = new Set<string>();
      let scanned = 0;
      let cursor: OrphanCursor | null = { where: "supabase", folder: 0, offset: 0 };
      while (cursor && !stop.current) {
        const at: OrphanCursor = cursor;
        const r: Awaited<ReturnType<typeof scanFn>> = await retrying(() => scanFn({ data: { cursor: at } }));
        scanned += r.scanned;
        r.orphans.forEach((k) => found.add(k));
        cursor = r.next;
        setMessage(`Scanned ${scanned} files, ${found.size} unused so far…`);
      }
      setOrphans([...found]);
      setMessage(`${stop.current ? "Stopped early. " : ""}Scanned ${scanned} files: ${found.size} are older than a week and used by nothing. Nothing was deleted.`);
    });

  const remove = () =>
    begin("delete", async () => {
      const keys = orphans ?? [];
      let deleted = 0;
      let kept = 0;
      for (let i = 0; i < keys.length && !stop.current; i += 20) {
        const r = await retrying(() => deleteFn({ data: { keys: keys.slice(i, i + 20) } }));
        deleted += r.deleted;
        kept += r.kept;
        setMessage(`Deleted ${deleted} of ${keys.length}…`);
      }
      setOrphans(null);
      setMessage(`Deleted ${deleted} unused files${kept ? `, kept ${kept} that are used again` : ""}.`);
    });

  const copyBack = () =>
    begin("back", async () => {
      let cursor: string | undefined;
      let done = 0;
      let failed = 0;
      do {
        const at = cursor;
        const r: Awaited<ReturnType<typeof restoreFn>> = await retrying(() => restoreFn({ data: { cursor: at } }));
        done += r.ok;
        failed += r.failed.length;
        note(r.failed);
        cursor = r.next ?? undefined;
        setMessage(`Copied back to Supabase: ${done}, failed: ${failed}`);
      } while (cursor && !stop.current);
      setMessage(`${stop.current ? "Stopped. " : ""}${done} files are in Supabase${failed ? `, ${failed} failed` : ""}.`);
    });

  const busy = job !== null;
  const remaining = Math.max(0, tally.total - tally.seen);
  return (
    <Card className="border-border/60 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="grid h-9 w-9 place-items-center rounded-lg border border-border/60 text-muted-foreground"><HardDrive className="h-4 w-4" /></div>
          <div>
            <div className="text-sm font-medium">Screenshot files in R2</div>
            <div className="text-xs text-muted-foreground">
              {status
                ? `Mode: ${status.mode} · bucket ${status.bound ? "connected" : "not connected"} · deleting unused files ${status.cleanup ? "on" : "off"}`
                : fatal ? "Could not read the status." : "Checking…"}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {busy && <Button size="sm" variant="outline" className="h-8" onClick={() => { stop.current = true; }}>Stop</Button>}
          {canResume && !busy && <Button size="sm" variant="outline" className="h-8" onClick={() => void copy(true)} disabled={!status?.bound}>Continue copy</Button>}
          <Button size="sm" className="h-8" onClick={() => void copy(false)} disabled={busy || !status?.bound}>
            {job === "copy" && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}Copy to R2
          </Button>
          <Button size="sm" variant="outline" className="h-8" onClick={() => void verify()} disabled={busy || !status?.bound}>
            {job === "verify" && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}Check
          </Button>
          <Button size="sm" variant="outline" className="h-8" onClick={() => void scan()} disabled={busy || !status}>
            {job === "scan" && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}Find unused
          </Button>
          <Button size="sm" variant="ghost" className="h-8" onClick={() => void copyBack()} disabled={busy || !status?.bound} title="Only needed before going back to a version without R2">
            {job === "back" && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}Copy back to Supabase
          </Button>
        </div>
      </div>
      {(tally.total > 0 || tally.seen > 0) && (
        <p className="mt-3 text-xs text-muted-foreground tabular-nums">
          Files {tally.seen} of {tally.total} · copied {tally.copied} · already there {tally.skipped} · checked ok {tally.ok} · failed {tally.failed} · remaining {remaining}
        </p>
      )}
      {message && <p className="mt-2 break-words text-xs">{message}</p>}
      {orphans && orphans.length > 0 && (
        <div className="mt-3 space-y-2">
          <ul className="max-h-40 overflow-y-auto text-xs text-muted-foreground">{orphans.map((k) => <li key={k} className="break-all">{k}</li>)}</ul>
          {status?.cleanup ? (
            <Button size="sm" variant="destructive" className="h-8" disabled={busy} onClick={() => (confirming ? void remove() : setConfirming(true))}>
              {confirming ? `Yes, delete ${orphans.length} files for good` : `Delete ${orphans.length} unused files…`}
            </Button>
          ) : (
            <p className="text-xs text-muted-foreground">Deleting is switched off (set PHOTO_CLEANUP=on to allow it).</p>
          )}
        </div>
      )}
      {fatal && <p className="mt-3 break-words text-xs text-destructive">{fatal}</p>}
      {problems.length > 0 && <ul className="mt-3 max-h-48 space-y-1 overflow-y-auto text-xs text-destructive">{problems.map((p, i) => <li key={i} className="break-all">{p.key}: {p.reason}</li>)}</ul>}
    </Card>
  );
}
