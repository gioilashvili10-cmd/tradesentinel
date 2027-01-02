import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/**
 * Deletes the signed-in user's screenshot files that no row uses any more. Off unless PHOTO_CLEANUP=on.
 * The caller can only name files in their own folder, and the reference check looks at every row of every user.
 */
export const photoCleanup = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ refs: z.array(z.string().max(200)).min(1).max(20) }))
  .handler(async ({ data, context }) => {
    const [{ cleanupRefs, findReferenced }, stores] = await Promise.all([import("./photo-server-core"), import("./photo-stores.server")]);
    if (!stores.cleanupEnabled()) return { disabled: true, deleted: [] as string[], kept: [] as string[], rejected: [] as string[], failed: [] as string[] };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const res = await cleanupRefs({
      userId: context.userId,
      refs: data.refs,
      referenced: (refs) => findReferenced(supabaseAdmin, refs),
      supabase: stores.folderStore(supabaseAdmin, stores.IMAGE_BUCKET),
      r2: stores.r2Photos(),
    });
    return { disabled: false, ...res };
  });
