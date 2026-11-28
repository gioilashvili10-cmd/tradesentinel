import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/**
 * One-time mover (admin only): old photos stored as base64 text in the database -> files in the private `trade-images` bucket.
 * For every row: 1) the photo is uploaded, 2) the OLD value is copied into `photo_migration_backup`, 3) only then the row is
 * pointed at the new file (`sb:<path>`). The old data is never deleted here: it stays in the backup table until the owner confirms.
 */
const BUCKET = "trade-images";
const EXT: Record<string, string> = { "image/webp": "webp", "image/jpeg": "jpg", "image/png": "png" };

async function adminClient(userId: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin.from("user_roles").select("role").eq("user_id", userId).eq("role", "admin").maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("Forbidden: admin role required");
  return supabaseAdmin as any;
}

async function uploadInline(admin: any, ownerId: string, dataUrl: string): Promise<string> {
  const comma = dataUrl.indexOf(",");
  const mime = dataUrl.slice(5, comma).split(";")[0] || "image/jpeg";
  const ext = EXT[mime];
  if (!ext) throw new Error(`Unsupported image type ${mime}`);
  const bytes = Buffer.from(dataUrl.slice(comma + 1), "base64");
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  let hex = "";
  for (const b of digest) hex += b.toString(16).padStart(2, "0");
  const path = `${ownerId}/${hex.slice(0, 40)}.${ext}`;
  const { error } = await admin.storage.from(BUCKET).upload(path, bytes, { contentType: mime, upsert: true });
  if (error) throw new Error(`upload: ${error.message}`);
  return `sb:${path}`;
}

async function backup(admin: any, tbl: string, rowId: string, column: string, value: unknown) {
  const { error } = await admin
    .from("photo_migration_backup")
    .upsert({ tbl, row_id: rowId, column_name: column, old_value: value }, { onConflict: "tbl,row_id,column_name", ignoreDuplicates: true });
  if (error) throw new Error(`backup: ${error.message}`);
}

async function remaining(admin: any) {
  const [t, s] = await Promise.all([
    admin.from("trades").select("id", { count: "exact", head: true }).like("chart_image", "data:%"),
    admin.from("analysis_shots").select("id", { count: "exact", head: true }).like("image", "data:%"),
  ]);
  return { trades: t.count ?? 0, shots: s.count ?? 0 };
}

export const photoMigrationStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const admin = await adminClient(context.userId);
    const left = await remaining(admin);
    const { count } = await admin.from("photo_migration_backup").select("id", { count: "exact", head: true });
    return { ...left, backedUp: count ?? 0 };
  });

type RowResult = { ok: boolean; error?: string };

async function moveTrade(admin: any, row: any): Promise<RowResult> {
  try {
    const list: string[] = Array.isArray(row.chart_images) && row.chart_images.length > 0 ? row.chart_images : [row.chart_image];
    // the photos of one trade upload side by side
    const next = await Promise.all(
      list.map((v) => (typeof v === "string" && v.startsWith("data:") ? uploadInline(admin, row.user_id, v) : Promise.resolve(v))),
    );
    await backup(admin, "trades", row.id, "chart_image", row.chart_image);
    await backup(admin, "trades", row.id, "chart_images", row.chart_images ?? []);
    const { error } = await admin.from("trades").update({ chart_image: next[0] ?? null, chart_images: next }).eq("id", row.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: `trade ${row.id}: ${(e as Error).message}` };
  }
}

async function moveShot(admin: any, row: any): Promise<RowResult> {
  try {
    const ref = await uploadInline(admin, row.user_id, row.image);
    await backup(admin, "analysis_shots", row.id, "image", row.image);
    const { error } = await admin.from("analysis_shots").update({ image: ref }).eq("id", row.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: `shot ${row.id}: ${(e as Error).message}` };
  }
}

/** Works for about 15 seconds per call (a few rows at a time, several in parallel) and reports what it moved; `done` = nothing left. */
export const photoMigrationBatch = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const admin = await adminClient(context.userId);
    const deadline = Date.now() + 15_000;
    let movedTrades = 0;
    let movedShots = 0;
    const errors: string[] = [];
    let done = false;

    while (Date.now() < deadline && errors.length === 0) {
      const { data: trades, error: tErr } = await admin
        .from("trades").select("id,user_id,chart_image,chart_images").like("chart_image", "data:%").limit(3);
      if (tErr) throw new Error(tErr.message);
      if (trades && trades.length > 0) {
        const res: RowResult[] = await Promise.all(trades.map((r: any) => moveTrade(admin, r)));
        for (const r of res) { if (r.ok) movedTrades++; else errors.push(r.error ?? "failed"); }
        continue;
      }
      const { data: shots, error: sErr } = await admin.from("analysis_shots").select("id,user_id,image").like("image", "data:%").limit(3);
      if (sErr) throw new Error(sErr.message);
      if (shots && shots.length > 0) {
        const res: RowResult[] = await Promise.all(shots.map((r: any) => moveShot(admin, r)));
        for (const r of res) { if (r.ok) movedShots++; else errors.push(r.error ?? "failed"); }
        continue;
      }
      done = true;
      break;
    }
    return { movedTrades, movedShots, errors, done };
  });
