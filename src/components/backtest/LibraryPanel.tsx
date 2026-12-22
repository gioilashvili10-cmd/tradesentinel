import { useCallback, useEffect, useRef, useState } from "react";
import { Database, Trash2, Upload } from "lucide-react";
import { clearLibrary, importParquet, libraryIndex, parseFileName, type LibFile, type LibRoot } from "@/lib/backtest/library";
import { NwSection } from "@/components/backtest/SetupUI";

const NAMES: Record<LibRoot, string> = { es: "ES · S&P 500 (also MES)", nq: "NQ · Nasdaq-100 (also MNQ)", gc: "GC · Gold (also MGC)" };
const mb = (n: number) => (n / 1_048_576).toFixed(1) + " MB";
const day = (t: number) => new Date(t).toISOString().slice(0, 10);

/** Admin-only: keep your own 1-minute parquet files in this browser; the replay reads them before asking any provider. */
export function LibraryPanel() {
  const [files, setFiles] = useState<LibFile[]>([]);
  const [busy, setBusy] = useState<string>("");
  const [errs, setErrs] = useState<string[]>([]);
  const input = useRef<HTMLInputElement>(null);

  const refresh = useCallback(async () => setFiles(await libraryIndex(true)), []);
  useEffect(() => { void refresh(); }, [refresh]);

  const add = async (list: FileList | null) => {
    if (!list?.length) return;
    const all = Array.from(list).sort((a, b) => a.name.localeCompare(b.name));
    const bad: string[] = [];
    const todo = all.filter((f) => { if (parseFileName(f.name)) return true; bad.push(`${f.name}: name must look like es_1min_2011.parquet`); return false; });
    let next = 0, done = 0;
    setBusy(`Importing 0/${todo.length}…`);
    // several files at once: the upload to the cloud is network-bound, so this is several times faster than one by one
    await Promise.all(Array.from({ length: Math.min(4, todo.length) }, async () => {
      while (next < todo.length) {
        const f = todo[next++];
        try { await importParquet(f); } catch (e) { bad.push(`${f.name}: ${e instanceof Error ? e.message : "failed"}`); }
        setBusy(`Importing ${++done}/${todo.length}…`);
      }
    }));
    setBusy("");
    setErrs(bad);
    if (input.current) input.current.value = "";
    await refresh();
  };

  const roots = (["es", "nq", "gc"] as LibRoot[]).map((r) => ({ r, f: files.filter((x) => x.root === r) })).filter((x) => x.f.length);

  return (
    <div className="nw" style={{ marginTop: 16 }}>
      <NwSection title="My data library" aside={
        files.length > 0 ? (
          <button type="button" className="nw-link" disabled={!!busy} onClick={async () => { if (confirm("Remove the copies kept in this browser? The files saved in the cloud stay, and are downloaded again when needed.")) { await clearLibrary(); await refresh(); } }}>
            <Trash2 className="mr-1 inline h-3.5 w-3.5" />Clear this browser
          </button>
        ) : undefined
      }>
        <p className="nw-hint" style={{ marginBottom: 10 }}>
          Import your 1-minute parquet files (<code>es_1min_2011.parquet</code>, <code>nq_…</code>, <code>gc_…</code>). Each one is saved to your private cloud storage
          (admin only), so it is there on any device and after any cache clean; the replay uses it before any paid data source. Times are read as UTC.
        </p>
        <input ref={input} type="file" accept=".parquet" multiple hidden onChange={(e) => void add(e.target.files)} />
        <button type="button" className="nw-link" disabled={!!busy} onClick={() => input.current?.click()}>
          <Upload className="mr-1 inline h-4 w-4" />{busy || "Choose parquet files"}
        </button>
        {errs.length > 0 && (
          <ul className="nw-hint" style={{ marginTop: 8, color: "var(--destructive, #e5484d)" }}>
            {errs.map((e) => <li key={e}>{e}</li>)}
          </ul>
        )}
        {roots.length > 0 && (
          <div style={{ marginTop: 12, display: "grid", gap: 8 }}>
            {roots.map(({ r, f }) => (
              <div key={r} className="flex items-start gap-2 text-[0.8125rem]">
                <Database className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                <div className="min-w-0">
                  <div className="font-medium text-foreground">{NAMES[r]}</div>
                  <div className="text-muted-foreground">
                    {f.length} {f.length === 1 ? "year" : "years"} · {day(f[0].from)} → {day(f[f.length - 1].to)} · {mb(f.reduce((n, x) => n + x.size, 0))} · {f.every((x) => x.cloud) ? "saved in the cloud" : f.some((x) => x.cloud) ? "partly in the cloud" : "this browser only"}
                  </div>
                  <div className="text-muted-foreground">{f.map((x) => x.year).join(", ")}</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </NwSection>
    </div>
  );
}
