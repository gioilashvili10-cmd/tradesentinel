// The whiteboard on the account: one JSON file in the user's own folder of the private per-user bucket (screenshots make
// a board far too big for a settings row). IndexedDB stays the fast copy; this file is what other browsers see.
import { supabase } from "@/integrations/supabase/client";

const BUCKET = "avatars"; // its policies already limit every user to their own <uid>/ folder
const DIR = (uid: string) => `${uid}/board`;
const FILE = "board.json";

/** When the account's board was last written; null when there is none. Throws when the account can't be asked. */
export async function boardStamp(uid: string): Promise<string | null> {
  const { data, error } = await supabase.storage.from(BUCKET).list(DIR(uid), { limit: 10 });
  if (error) throw error;
  const f = data?.find((x) => x.name === FILE);
  return f ? String(f.updated_at ?? f.created_at ?? "") : null;
}

export async function downloadBoard<T>(uid: string, stamp: string): Promise<T> {
  // the stamp in the address keeps any cache from answering with an older board
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(`${DIR(uid)}/${FILE}`, 60);
  if (error || !data) throw error ?? new Error("no board");
  const res = await fetch(`${data.signedUrl}&v=${encodeURIComponent(stamp)}`, { cache: "no-store" });
  if (!res.ok) throw new Error(`board ${res.status}`);
  return (await res.json()) as T;
}

export async function uploadBoard(uid: string, board: unknown): Promise<void> {
  const { error } = await supabase.storage.from(BUCKET).upload(`${DIR(uid)}/${FILE}`, new Blob([JSON.stringify(board)], { type: "application/json" }), {
    upsert: true,
    contentType: "application/json",
    cacheControl: "0",
  });
  if (error) throw error;
}
