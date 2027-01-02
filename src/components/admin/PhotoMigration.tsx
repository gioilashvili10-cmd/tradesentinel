import { useCallback, useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, ImageDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { photoMigrationBatch, photoMigrationStatus } from "@/lib/photo-migration.functions";
import { PhotoStorageR2 } from "./PhotoStorageR2";

/** The photo tools: old inline photos into file storage, then file storage into R2. */
export function PhotoMigration() {
  return (
    <div className="space-y-4">
      <InlinePhotoMover />
      <PhotoStorageR2 />
    </div>
  );
}

/** Admin: moves old base64 photos to Storage, a few rows at a time. Nothing is deleted; the old values are kept in a backup table. */
function InlinePhotoMover() {
  const statusFn = useServerFn(photoMigrationStatus);
  const batchFn = useServerFn(photoMigrationBatch);
  const [state, setState] = useState<{ trades: number; shots: number; backedUp: number } | null>(null);
  const [running, setRunning] = useState(false);
  const [moved, setMoved] = useState(0);
  const [errors, setErrors] = useState<string[]>([]);
  const [fatal, setFatal] = useState("");
  const stop = useRef(false);

  const load = useCallback(async () => {
    try {
      setState(await statusFn());
      setFatal("");
    } catch (e) {
      setFatal((e as Error).message);
    }
  }, [statusFn]);
  useEffect(() => { void load(); }, [load]);

  async function run() {
    stop.current = false;
    setRunning(true);
    setErrors([]);
    setFatal("");
    let failures = 0;
    try {
      for (let guard = 0; guard < 5000 && !stop.current; guard++) {
        let r: Awaited<ReturnType<typeof batchFn>>;
        try {
          r = await batchFn();
          failures = 0;
        } catch (e) {
          // a dropped connection or a slow call: wait a moment and try again (nothing is lost, every row is its own step)
          if (++failures >= 6) throw e;
          setFatal(`Connection hiccup, retrying… (${(e as Error).message})`);
          await new Promise((res) => setTimeout(res, 1500 * failures));
          continue;
        }
        setFatal("");
        setMoved((m) => m + r.movedTrades + r.movedShots);
        setState((s) => s && { ...s, trades: Math.max(0, s.trades - r.movedTrades), shots: Math.max(0, s.shots - r.movedShots) });
        if (r.errors.length) { setErrors((e) => [...e, ...r.errors].slice(-8)); break; }
        if (r.done) break;
      }
    } catch (e) {
      setFatal((e as Error).message);
    } finally {
      setRunning(false);
      void load();
    }
  }

  const left = state ? state.trades + state.shots : null;
  return (
    <Card className="border-border/60 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="grid h-9 w-9 place-items-center rounded-lg border border-border/60 text-muted-foreground"><ImageDown className="h-4 w-4" /></div>
          <div>
            <div className="text-sm font-medium">Photos to Storage</div>
            <div className="text-xs text-muted-foreground">
              {state
                ? left === 0
                  ? `All moved. ${state.backedUp} old values kept in the backup table.`
                  : `${state.trades} trades and ${state.shots} screenshots still stored inside the database.`
                : fatal ? "Could not read the status." : "Checking…"}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {running && <Button size="sm" variant="outline" className="h-8" onClick={() => { stop.current = true; }}>Stop</Button>}
          <Button size="sm" className="h-8" onClick={() => void run()} disabled={running || left === 0 || !state}>
            {running ? <><Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />Moving… {moved}</> : "Move photos"}
          </Button>
        </div>
      </div>
      {fatal && <p className="mt-3 break-words text-xs text-destructive">{fatal}</p>}
      {errors.length > 0 && <ul className="mt-3 space-y-1 text-xs text-destructive">{errors.map((e, i) => <li key={i} className="break-words">{e}</li>)}</ul>}
    </Card>
  );
}
