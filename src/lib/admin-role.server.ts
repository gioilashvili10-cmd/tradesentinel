/** True when the user holds the `admin` role. Server only: it reads the roles table with the service client. */
const cache = new Map<string, { ok: boolean; exp: number }>();

export async function isAdminUser(userId: string): Promise<boolean> {
  const hit = cache.get(userId);
  if (hit && hit.exp > Date.now()) return hit.ok;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin.from("user_roles").select("role").eq("user_id", userId).eq("role", "admin").maybeSingle();
  if (error) return false;
  const ok = Boolean(data);
  if (cache.size > 500) cache.clear();
  cache.set(userId, { ok, exp: Date.now() + 5 * 60_000 });
  return ok;
}
