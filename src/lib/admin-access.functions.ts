import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const emailSchema = z.string().trim().toLowerCase().email().max(255);

export const grantLifetimePro = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ email: emailSchema }).parse(data))
  .handler(async ({ data, context }) => {
    // Verify caller is admin using the authenticated (RLS-respecting) client
    const { data: isAdmin, error: roleErr } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (roleErr) throw new Error(roleErr.message);
    if (!isAdmin) throw new Error("Forbidden: admin role required");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: profile } = await supabaseAdmin
      .from("profiles")
      .select("id")
      .ilike("email", data.email)
      .maybeSingle();

    if (profile?.id) {
      const { error } = await supabaseAdmin
        .from("profiles")
        .update({ subscription_tier: "lifetime_pro", updated_at: new Date().toISOString() })
        .eq("id", profile.id);
      if (error) throw new Error(error.message);
      return { status: "granted" as const, email: data.email };
    }

    const { error } = await supabaseAdmin
      .from("whitelist_allowed_pro")
      .upsert(
        { email: data.email, granted_by: context.userId, updated_at: new Date().toISOString() },
        { onConflict: "email" },
      );
    if (error) throw new Error(error.message);
    return { status: "whitelisted" as const, email: data.email };
  });
