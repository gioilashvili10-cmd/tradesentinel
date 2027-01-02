import { client } from "./backend";
export const supabaseAdmin = new Proxy({} as any, {
  get(_, prop) {
    const real = client(() => null, true) as any;
    if (prop === "auth")
      return {
        admin: {
          async deleteUser(id: string) {
            const db = (globalThis as any).__backend;
            // like Supabase: a user who still owns Storage files cannot be deleted
            for (const bucket of Object.values(db.buckets) as Map<string, unknown>[])
              for (const key of bucket.keys()) if (key.startsWith(`${id}/`)) return { error: { message: "user owns storage objects" } };
            db.log.push(`deleted user ${id}`);
            return { error: null };
          },
        },
      };
    return real[prop];
  },
});
