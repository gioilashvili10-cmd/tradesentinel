import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/**
 * Admin tools for screenshot storage: copy to R2, check the copies, and clear files nothing uses.
 * Each call does one small step (Cloudflare limits the requests of one call) and returns where to continue.
 * The copy and the checks never change or delete anything in Supabase.
 */
async function load(userId: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin.from("user_roles").select("role").eq("user_id", userId).eq("role", "admin").maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("Forbidden: admin role required");
  const [core, stores] = await Promise.all([import("./photo-server-core"), import("./photo-stores.server")]);
  return { admin: supabaseAdmin as any, core, stores };
}

export const photoStorageStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { stores } = await load(context.userId);
    return { bound: !!stores.r2Photos(), mode: stores.currentMode(), cleanup: stores.cleanupEnabled() };
  });

const walkCursor = z.object({ folder: z.number().int().min(0), offset: z.number().int().min(0) });

export const photoR2Step = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ action: z.enum(["count", "copy", "verify"]), cursor: walkCursor }))
  .handler(async ({ data, context }) => {
    const { admin, core, stores } = await load(context.userId);
    return core.migrationStep({
      action: data.action,
      cursor: data.cursor,
      // each copied file costs three requests, and hashing costs CPU time (10 ms a request on the free plan)
      batch: data.action === "count" ? 100 : 5,
      source: stores.folderStore(admin, stores.IMAGE_BUCKET),
      r2: stores.r2Photos(),
    });
  });

/** Rollback help: copies R2 files back into Supabase. */
export const photoRestoreStep = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ cursor: z.string().max(2000).optional() }))
  .handler(async ({ data, context }) => {
    const { admin, core, stores } = await load(context.userId);
    const r2 = stores.r2Photos();
    if (!r2) throw new Error("The R2 bucket (R2_BUCKET) is not bound to this Worker.");
    return core.restoreStep({ cursor: data.cursor, batch: 5, r2, supabase: stores.supabasePhotos(admin) });
  });

export const photoRefsStep = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ cursor: z.object({ table: z.enum(["trades", "analysis_shots"]), after: z.union([z.literal(""), z.string().uuid()]) }) }))
  .handler(async ({ data, context }) => {
    const { admin, core, stores } = await load(context.userId);
    const r2 = stores.r2Photos();
    if (!r2) throw new Error("The R2 bucket (R2_BUCKET) is not bound to this Worker.");
    return core.verifyRefsStep({ db: admin, r2, cursor: data.cursor });
  });

const orphanCursor = z.discriminatedUnion("where", [
  z.object({ where: z.literal("supabase"), folder: z.number().int().min(0), offset: z.number().int().min(0) }),
  z.object({ where: z.literal("r2"), cursor: z.string().max(2000).optional() }),
]);

/** Lists orphan files. Deletes nothing. */
export const photoOrphanScan = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ cursor: orphanCursor }))
  .handler(async ({ data, context }) => {
    const { admin, core, stores } = await load(context.userId);
    return core.orphanScanStep({
      cursor: data.cursor,
      source: stores.folderStore(admin, stores.IMAGE_BUCKET),
      r2: stores.r2Photos(),
      referenced: (refs) => core.findReferenced(admin, refs),
    });
  });

export const photoOrphanDelete = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ keys: z.array(z.string().max(200)).min(1).max(30) }))
  .handler(async ({ data, context }) => {
    const { admin, core, stores } = await load(context.userId);
    if (!stores.cleanupEnabled()) throw new Error("Deleting is switched off. Set PHOTO_CLEANUP=on to allow it.");
    return core.deleteOrphans({
      keys: data.keys,
      referenced: (refs) => core.findReferenced(admin, refs),
      source: stores.folderStore(admin, stores.IMAGE_BUCKET),
      r2: stores.r2Photos(),
    });
  });
